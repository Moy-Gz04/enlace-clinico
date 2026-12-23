/* Suscripción «Mi rutina propia»: el socio de un gimnasio paga desde la app y arma sus propias rutinas.
   Este cobro es de la PLATAFORMA (Assistant), no del gimnasio:
   - se cobra con la cuenta de Mercado Pago de la plataforma (MP_TOKEN_PLATAFORMA en .env), no con la del gimnasio;
   - queda en st_suscripciones, aparte de las compras del gimnasio: no suma a sus ingresos, reportes ni caja;
   - el precio y la vigencia los pone Assistant (st_plataforma/rutina-propia), no el gimnasio.
   El pago se acredita con lo que Mercado Pago responde al consultarlo con el token de la plataforma (no con lo que diga el navegador);
   la referencia «mp-<id>» evita acreditarlo dos veces. El socio tiene acceso mientras la suscripción esté vigente. */
import { docGet, docPut, docsDe, bitacora } from "./db.js";
import { Rechazo } from "./rules.js";
import { limpiar, randHex, hoy, addDays } from "./util.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };
const API = () => (process.env.MP_API || "https://api.mercadopago.com").replace(/\/$/, "");
export const MARCA_PROPIA = "svc-propia";   // el mismo marcador que ya usa studio-rutinas.js para esta suscripción
const PREDETERMINADA = { activo: true, nombre: "Mi rutina propia", precio: 49, vigenciaDias: 30,
  descripcion: "Arma tus propias rutinas: tú eliges los días, los ejercicios, las series y los descansos, y llevas tu progreso." };

/* Token de la plataforma. Con MP_API apuntando a un simulador (pruebas locales) basta un token de mentira. */
const tokenPlataforma = () => process.env.MP_TOKEN_PLATAFORMA || (process.env.MP_API ? "TEST-simulado-plataforma-0000000000" : "");
export const cobroDisponible = () => !!tokenPlataforma();

async function mp(ruta, { metodo = "GET", cuerpo } = {}) {
  let r;
  try {
    r = await fetch(API() + ruta, { method: metodo, signal: AbortSignal.timeout(15000), body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { Authorization: `Bearer ${tokenPlataforma()}`, "Content-Type": "application/json", ...(metodo === "POST" ? { "X-Idempotency-Key": randHex(12) } : {}) } });
  } catch { no("No pudimos comunicarnos con Mercado Pago. Intenta de nuevo en un momento.", 502); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) no(r.status === 401 || r.status === 403 ? "Mercado Pago no aceptó el token de la plataforma." : (j.message || "Mercado Pago no pudo procesar la solicitud."), 502);
  return j;
}

/* ---------- oferta: lo que cuesta y dura la suscripción (la edita Assistant) ---------- */
export async function ofertaPropia() {
  const o = { ...PREDETERMINADA, ...((await docGet("st_plataforma", "rutina-propia")) || {}) };
  return { activo: o.activo !== false, nombre: o.nombre, precio: Number(o.precio) || 0, vigenciaDias: Number(o.vigenciaDias) || 30, descripcion: o.descripcion, disponible: cobroDisponible() };
}
export async function guardarOfertaPropia(b, quien) {
  const previo = await ofertaPropia(), activo = b.activo !== false;
  const precio = Math.round(Math.max(0, Number(b.precio ?? previo.precio) || 0) * 100) / 100;
  if (activo && !(precio > 0)) no("Ponle un precio para venderla.");
  const o = { id: "rutina-propia", activo, nombre: limpiar(b.nombre, 40) || previo.nombre, precio, vigenciaDias: Math.min(365, Math.max(1, Math.round(Number(b.vigenciaDias ?? previo.vigenciaDias)) || 30)),
    descripcion: limpiar(b.descripcion, 200) || previo.descripcion };
  await docPut("st_plataforma", "rutina-propia", o);
  await bitacora(quien, "Suscripción de rutina propia actualizada", `${activo ? "$" + precio : "apagada"} · ${o.vigenciaDias} días`);
  return ofertaPropia();
}

/* ---------- suscripciones de un gimnasio ---------- */
export const suscripcionesDe = studioId => docsDe("st_suscripciones", "studioId", studioId);
/* Las suscripciones se miran como compras con el marcador del servicio, para que studio-rutinas.js las trate igual que antes.
   Solo sirven para dar acceso: nunca se guardan en st_compras ni se suman al dinero del gimnasio. */
export const comoCompras = subs => subs.filter(s => !s.anulada).map(s => ({ id: s.id, studioId: s.studioId, socioId: s.socioId, rutinaId: MARCA_PROPIA, nombre: s.nombre, inicio: s.inicio, vence: s.vence, anulada: false, plataforma: true }));
export const conSuscripciones = (compras, subs) => [...compras, ...comoCompras(subs)];

/* ---------- cobrar ---------- */
export async function crearCobroPropia({ studio, cuenta, volver, origenes, apiPublica }) {
  const oferta = await ofertaPropia();
  if (!oferta.activo) no("Esta suscripción no está disponible por ahora.", 409);
  if (!oferta.disponible) no("El pago en la app todavía no está disponible. Avísale a recepción.", 409);
  let base;
  try { const u = new URL(String(volver || "")); if (origenes.includes(u.origin)) base = u; } catch { /* se usa el origen permitido */ }
  base ||= new URL("/socio", origenes[0]);
  base.search = ""; base.hash = ""; base.searchParams.set("s", studio.slug); base.searchParams.set("plat", "1");   // plat=1: el portal confirma este pago con la plataforma
  const volverA = estado => { const u = new URL(base); u.searchParams.set("pago", estado); return u.href; };
  const pref = await mp("/checkout/preferences", { metodo: "POST", cuerpo: {
    items: [{ id: "rutina-propia", title: `${oferta.nombre} · ${studio.nombre}`.slice(0, 120), quantity: 1, unit_price: oferta.precio, currency_id: "MXN" }],
    payer: { email: cuenta.email },
    external_reference: `plat|${studio.id}|${cuenta.socio_id}|propia`,
    back_urls: { success: volverA("ok"), pending: volverA("pendiente"), failure: volverA("fallo") },
    ...(base.protocol === "https:" ? { auto_return: "approved" } : {}),
    ...(apiPublica?.startsWith("https://") ? { notification_url: `${apiPublica.replace(/\/$/, "")}/api/plataforma/mp` } : {}),
    statement_descriptor: "RUTINA PROPIA",
  } });
  const url = process.env.MP_TOKEN_PLATAFORMA?.startsWith("TEST-") ? (pref.sandbox_init_point || pref.init_point) : pref.init_point;
  if (!url) no("Mercado Pago no devolvió la liga de pago. Intenta de nuevo.", 502);
  return { url, suscripcion: { nombre: oferta.nombre, precio: oferta.precio } };
}

/* Consulta el pago y, si está aprobado, activa la suscripción (una sola vez por pago). Va dentro de enFila(`studio:<id>`). */
export async function acreditarPropia({ paymentId, socioId = null, enFila }) {
  const id = String(paymentId || "").replace(/\D/g, "").slice(0, 20);
  if (!id) no("No encontramos ese pago.");
  if (!cobroDisponible()) no("El pago en la app no está disponible.", 409);
  const pago = await mp(`/v1/payments/${id}`);
  const [marca, sid, soc, tipo] = String(pago.external_reference || "").split("|");
  if (marca !== "plat" || tipo !== "propia") no("Ese pago no es de una suscripción de rutina propia.", 400);
  if (socioId && soc !== socioId) no("Ese pago no corresponde a tu cuenta.", 403);
  if (pago.status !== "approved") return { estado: pago.status === "in_process" || pago.status === "pending" ? "pendiente" : "rechazado", suscripcion: null };
  return enFila(`studio:${sid}`, async () => {
    const studio = await docGet("studios", sid), socio = await docGet("st_socios", soc);
    if (!studio || !socio || socio.studioId !== sid) no("El socio de este pago ya no existe. Guarda tu folio de pago " + id + " y avísanos.", 409);
    const ref = `mp-${id}`, suyas = (await suscripcionesDe(sid)).filter(s => s.socioId === soc);
    const previa = suyas.find(s => s.referencia === ref);
    if (previa) return { estado: "aprobado", suscripcion: previa, nueva: false };
    const oferta = await ofertaPropia();
    if (Number(pago.transaction_amount) + 0.001 < oferta.precio) no("El monto pagado no cubre la suscripción. Guarda tu folio de pago " + id + " y avísanos.", 409);
    // si todavía tiene una vigente, la nueva empieza al día siguiente de que termine: no pierde los días que ya pagó
    const t = hoy(), vigente = suyas.filter(s => !s.anulada && s.vence >= t).sort((a, b) => b.vence.localeCompare(a.vence))[0];
    const inicio = vigente ? addDays(vigente.vence, 1) : t;
    const s = { id: "sus-" + randHex(6), studioId: sid, socioId: soc, socio: socio.nombre, tipo: "propia", nombre: oferta.nombre, precio: Number(pago.transaction_amount), inicio, vence: addDays(inicio, oferta.vigenciaDias - 1),
      referencia: ref, metodo: "tarjeta", creado: new Date().toISOString(), anulada: false };
    await docPut("st_suscripciones", s.id, s);
    await bitacora(`socio:${soc}`, "Suscripción de rutina propia pagada (plataforma)", `${studio.nombre} · ${socio.nombre} · $${s.precio} · pago ${id}`);
    return { estado: "aprobado", suscripcion: s, nueva: true };
  });
}

/* ---------- rutas ---------- */
export function registrarSuscripcionPortal(app, { autSocio, envolver, enFila, origenes, apiPublica, limitar }) {
  const soloGimnasio = (req, res, next) => req.studio?.giro === "gimnasio" ? next() : res.status(409).json({ error: "Esto es solo para gimnasios." });
  app.post("/api/socio/rutina-propia/pagar", autSocio, soloGimnasio, envolver(async (req, res) => {
    limitar(`pagar|${req.cuenta.id}`);
    res.json(await crearCobroPropia({ studio: req.studio, cuenta: req.cuenta, volver: (req.body || {}).volver, origenes, apiPublica }));
  }));
  /* Al volver de Mercado Pago el portal pregunta si ya se acreditó */
  app.post("/api/socio/rutina-propia/verificar", autSocio, soloGimnasio, envolver(async (req, res) => {
    const r = await acreditarPropia({ paymentId: (req.body || {}).paymentId, socioId: req.cuenta.socio_id, enFila });
    res.json({ estado: r.estado, paquete: r.suscripcion?.nombre || null });
  }));
  /* Aviso de Mercado Pago (solo con la API en una liga https pública). No se confía en lo que trae: se consulta el pago. */
  app.post("/api/plataforma/mp", envolver(async (req, res) => {
    const pid = req.body?.data?.id || req.query["data.id"] || (req.query.topic === "payment" ? req.query.id : null);
    const esPago = !req.body?.type || req.body.type === "payment" || req.query.topic === "payment";
    if (!pid || !esPago || !cobroDisponible()) return res.json({ ok: true });
    try { await acreditarPropia({ paymentId: pid, enFila }); } catch (e) { if (!(e instanceof Rechazo)) throw e; }
    res.json({ ok: true });
  }));
}

/* Assistant: precio de la suscripción y lo que ha cobrado la plataforma con ella */
export function registrarSuscripcionAdmin(app, { auth, envolver }) {
  const soloAdmin = (req, res, next) => req.u.rol === "admin" ? next() : res.status(403).json({ error: "Solo Assistant puede hacer esto." });
  app.get("/api/plataforma/rutina-propia", auth, soloAdmin, envolver(async (req, res) => {
    const subs = (await docsDe("st_suscripciones")).filter(s => !s.anulada), t = hoy();
    const studios = new Map((await docsDe("studios")).map(s => [s.id, s.nombre]));
    res.json({ oferta: await ofertaPropia(), cobradoTotal: subs.reduce((n, s) => n + (Number(s.precio) || 0), 0), vigentes: subs.filter(s => s.vence >= t && s.inicio <= t).length,
      recientes: subs.sort((a, b) => b.creado.localeCompare(a.creado)).slice(0, 20).map(s => ({ id: s.id, studio: studios.get(s.studioId) || s.studioId, socio: s.socio, precio: s.precio, inicio: s.inicio, vence: s.vence })) });
  }));
  app.put("/api/plataforma/rutina-propia", auth, soloAdmin, envolver(async (req, res) => {
    res.json({ oferta: await guardarOfertaPropia(req.body?.data || {}, req.u.usuario) });
  }));
}
