/* Portal de socios (socio.html): cada socio entra con su correo y contraseña, o con Google, y ve su saldo,
   reserva, cancela y descarga su ticket. Es la misma lógica de studio-reglas.js que usan el panel y el bot,
   así que cupo, saldo y política de cancelación se respetan igual en los tres.
   Las cuentas de socio viven aparte de `usuarios` (personal): su token lleva t:"socio" y no sirve en el panel.
   Quien llega nuevo se registra solo (nombre, WhatsApp, correo y contraseña, o Google) y recibe su número de
   socio al momento. Quien ya fue registrado en recepción se identifica con su número y los últimos 4 dígitos
   de su teléfono (la misma comprobación del bot de WhatsApp) para no crear un segundo registro.
   Pago con tarjeta: si el studio conectó su Mercado Pago (studio-cobros.js), el socio compra su paquete desde aquí;
   si no, el saldo lo sigue cargando recepción. */
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import QRCode from "qrcode";
import { q, docGet, docPut, docDel, docsDe, bitacora } from "./db.js";
import { Rechazo } from "./rules.js";
import * as R from "./studio-reglas.js";
import { planDeStudio, tieneModulo, bloqueoStudio, revisarTope } from "./studio-planes.js";
import { verificarGoogle, clienteGooglePublico } from "./google-login.js";
import { limpiar, validarPassword, randHex, hoy } from "./util.js";
import { cobrosActivos, crearCobro, crearCobroCita, acreditarPago } from "./studio-cobros.js";
import { barberiaDelSocio, registrarBarberiaPortal } from "./studio-barberia.js";
import { rutinasDelSocio, registrarRutinasPortal, personalizacionDe, actividadSocio } from "./studio-rutinas.js";
import { registrarSuscripcionPortal } from "./studio-suscripcion.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const HASH_FALSO = bcrypt.hashSync("no-existe-" + randHex(8), 12);
const SIN_PORTAL = "Este portal no está disponible por ahora.";

/* ---------- intentos fallidos (en memoria y respaldados en la base: un reinicio ya no libera los bloqueos) ---------- */
const intentos = new Map();
/* respaldo en la base: se escribe sin esperar (si falla, el contador en memoria sigue valiendo) */
const guardarIntento = (clave, f) => q(`INSERT INTO portal_intentos (clave, n, hasta) VALUES ($1,$2,$3) ON CONFLICT (clave) DO UPDATE SET n=EXCLUDED.n, hasta=EXCLUDED.hasta, actualizado=now()`, [clave, f.n, f.hasta]).catch(() => {});
const olvidarIntento = clave => { intentos.delete(clave); q(`DELETE FROM portal_intentos WHERE clave=$1`, [clave]).catch(() => {}); };
function revisarBloqueo(clave) {
  const f = intentos.get(clave);
  if (f?.hasta > Date.now()) no(`Demasiados intentos. Espera ${Math.ceil((f.hasta - Date.now()) / 60000)} min e inténtalo de nuevo.`, 429);
}
function anotarFallo(clave, max, minutos) {
  if (intentos.size > 5000) {   // se sacan primero los más viejos que no estén bloqueados (antes se borraba todo y se liberaban los bloqueos)
    let sobran = 1000;
    for (const [k, v] of intentos) { if (sobran <= 0) break; if (!(v.hasta > Date.now())) { intentos.delete(k); sobran--; } }
  }
  const f = intentos.get(clave);
  if (f?.hasta > Date.now()) return;   // un bloqueo activo nunca se borra: una petición que ya venía en camino no lo reinicia
  const n = (f?.hasta ? 0 : f?.n || 0) + 1;
  const nuevo = n >= max ? { n: 0, hasta: Date.now() + minutos * 60000 } : { n, hasta: 0 };
  intentos.set(clave, nuevo);
  guardarIntento(clave, nuevo);
}
/* Se anota el intento ANTES de consultar (así una ráfaga en paralelo no esquiva el tope) y, si el dato era correcto, se devuelve:
   el wifi de un gimnasio lo comparten muchos socios y los aciertos no deben gastar los intentos del equipo. */
function devolverIntento(clave) {
  const f = intentos.get(clave);
  if (!f || f.hasta > Date.now() || !(f.n > 0)) return;
  const nuevo = { n: f.n - 1, hasta: 0 };
  intentos.set(clave, nuevo);
  guardarIntento(clave, nuevo);
}

/* ---------- studio y sesión ---------- */
async function studioPorSlug(slug) {
  const clave = limpiar(slug, 40).toLowerCase();
  if (!clave) return null;
  return (await q(`SELECT data FROM docs WHERE col='studios' AND data->>'slug'=$1`, [clave])).rows[0]?.data || null;
}
/* El portal solo abre si el plan del studio lo incluye y el studio no está pausado ni con pago vencido */
async function portalAbierto(studio) {
  if (!studio || studio.estado === "pausada") return false;
  if (!tieneModulo(await planDeStudio(studio), "portal")) return false;
  return !(await bloqueoStudio(studio));
}
async function studioConPortal(slug) {
  const studio = await studioPorSlug(slug);
  if (!(await portalAbierto(studio))) no(SIN_PORTAL, 404);
  return studio;
}

const firmarToken = c => jwt.sign({ sub: c.id, t: "socio", v: c.sesion_ver }, process.env.JWT_SECRET, { expiresIn: "30d" });
async function cuentaDeToken(req) {
  try {
    const p = jwt.verify((req.headers.authorization || "").replace(/^Bearer /, ""), process.env.JWT_SECRET);
    if (p.t !== "socio") return null;
    const c = (await q(`SELECT * FROM socio_cuentas WHERE id=$1`, [p.sub])).rows[0];
    return c && c.activo && c.sesion_ver === p.v ? c : null;
  } catch { return null; }
}

export async function registrarPortalSocios(app, { envolver, enFila, enviarPush, limiteLogin, origenes = [], apiPublica = "" }) {
  await q(`CREATE TABLE IF NOT EXISTS socio_cuentas (
    id TEXT PRIMARY KEY, studio_id TEXT NOT NULL, socio_id TEXT NOT NULL UNIQUE, email TEXT NOT NULL,
    hash TEXT, google_sub TEXT, activo BOOLEAN NOT NULL DEFAULT TRUE, sesion_ver INT NOT NULL DEFAULT 1,
    creado TIMESTAMPTZ NOT NULL DEFAULT now(), ultimo_acceso TIMESTAMPTZ)`);
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS socio_cuentas_email ON socio_cuentas (studio_id, lower(email))`);
  await q(`CREATE UNIQUE INDEX IF NOT EXISTS socio_cuentas_google ON socio_cuentas (studio_id, google_sub) WHERE google_sub IS NOT NULL`);
  await q(`CREATE TABLE IF NOT EXISTS portal_intentos (clave TEXT PRIMARY KEY, n INT NOT NULL DEFAULT 0, hasta BIGINT NOT NULL DEFAULT 0, actualizado TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await q(`DELETE FROM portal_intentos WHERE hasta < $1 AND n = 0`, [Date.now()]);
  for (const r of (await q(`SELECT clave, n, hasta FROM portal_intentos`)).rows) intentos.set(r.clave, { n: Number(r.n), hasta: Number(r.hasta) });

  const avisarStudio = async (studioId, aviso) => {
    const ids = (await q(`SELECT id FROM usuarios WHERE studio_id=$1 AND rol='studio' AND activo`, [studioId])).rows.map(x => x.id);
    if (ids.length) enviarPush({ usuarioIds: ids }, aviso).catch(() => {});
  };

  /* quien dice ser socio debe coincidir con lo que recepción registró */
  async function socioVerificado(studio, numero, ultimos4, ip) {
    const n = R.leerNumeroSocio(numero)?.numero, d = String(ultimos4 || "").replace(/\D/g, "");
    const porEquipo = `ip|${ip}|${studio.id}`, porSocio = `socio|${studio.id}|${n}`;
    revisarBloqueo(porEquipo); revisarBloqueo(porSocio);
    anotarFallo(porEquipo, 6, 15); anotarFallo(porSocio, 6, 30);   // se reserva el intento antes de cualquier await
    const socio = n ? (await docsDe("st_socios", "studioId", studio.id)).find(s => s.numero === n) : null;
    if (!socio || !socio.telefono || d.length !== 4 || socio.telefono.slice(-4) !== d)
      no("El número de socio o los últimos 4 dígitos no coinciden. Si no los recuerdas, pídelos en recepción.", 401);
    devolverIntento(porEquipo); devolverIntento(porSocio);   // acertó: el intento no cuenta
    return socio;
  }

  async function crearCuenta(studio, socio, { email, hash = null, googleSub = null }) {
    if ((await q(`SELECT 1 FROM socio_cuentas WHERE socio_id=$1`, [socio.id])).rowCount) no("Ese socio ya tiene su cuenta. Inicia sesión con tu correo o con Google.", 409);
    const c = { id: "sc-" + randHex(8), studio_id: studio.id, socio_id: socio.id, email, hash, google_sub: googleSub };
    try { await q(`INSERT INTO socio_cuentas (id, studio_id, socio_id, email, hash, google_sub, ultimo_acceso) VALUES ($1,$2,$3,$4,$5,$6, now())`, [c.id, c.studio_id, c.socio_id, c.email, c.hash, c.google_sub]); }
    catch (e) { if (e.code === "23505") no("Ese correo ya está en uso en este studio.", 409); throw e; }
    if (!socio.correo) await enFila(`studio:${studio.id}`, () => docPut("st_socios", socio.id, { ...socio, correo: email }));
    await bitacora(`socio:${socio.numero}`, "Cuenta de portal creada", `${studio.nombre} · ${R.etiquetaSocio(socio.numero)}${googleSub ? " · con Google" : ""}`);
    return (await q(`SELECT * FROM socio_cuentas WHERE id=$1`, [c.id])).rows[0];
  }
  /* Alta sin recepción: se crea el socio (con su número) y su cuenta de un solo paso.
     Queda sin paquete; recepción le carga el saldo cuando pague. */
  async function altaNueva(studio, { nombre, telefono, email, hash = null, googleSub = null }) {
    nombre = limpiar(nombre, 90).replace(/\s+/g, " ");
    if (nombre.length < 5 || nombre.split(" ").length < 2) no("Escribe tu nombre y apellido.");
    const tel = R.telMx(telefono);
    if (tel.length !== 10) no("Escribe tu WhatsApp a 10 dígitos.");
    if ((await q(`SELECT 1 FROM socio_cuentas WHERE studio_id=$1 AND lower(email)=$2`, [studio.id, email])).rowCount) no("Ese correo ya tiene cuenta en este studio. Inicia sesión.", 409);
    const socio = await enFila(`studio:${studio.id}`, async () => {
      if ((await docsDe("st_socios", "studioId", studio.id)).some(s => s.telefono === tel)) no("Ese teléfono ya está registrado en el studio. Si ya eres socio, usa «Ya tengo mi número de socio».", 409);
      await revisarTope("st_socios", null, { id: "nuevo" }, studio);
      return R.nuevoSocio({ studioId: studio.id, nombre: nombre.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" "), telefono: tel, correo: email, via: "portal" });
    });
    let cuenta;
    try { cuenta = await crearCuenta(studio, socio, { email, hash, googleSub }); }
    catch (e) { await docDel("st_socios", socio.id, socio); throw e; }   // no dejar un socio sin cuenta si algo falló
    avisarStudio(studio.id, { titulo: "Nuevo socio desde el portal", texto: `${socio.nombre} · ${R.etiquetaSocio(socio.numero)}`, vista: "st_socios" });
    return { cuenta, numero: R.etiquetaSocio(socio.numero) };
  }
  const entrada = async (c, extra = {}) => { await q(`UPDATE socio_cuentas SET ultimo_acceso=now() WHERE id=$1`, [c.id]); return { token: firmarToken(c), ...extra }; };

  /* ---------- lo público: qué studio es y cómo entrar ---------- */
  app.get("/api/socio/studio", envolver(async (req, res) => {
    const s = await studioConPortal(req.query.s);
    res.json({ nombre: s.nombre, giro: s.giro, direccion: s.direccion || "", telefono: s.telefono || "", paleta: s.paleta || null, marca: s.marca || null, google: clienteGooglePublico() });
  }));

  app.post("/api/socio/registro", limiteLogin, envolver(async (req, res) => {
    const b = req.body || {}, studio = await studioConPortal(b.s);
    const email = limpiar(b.email, 80).toLowerCase();
    if (!EMAIL_RE.test(email)) no("Escribe un correo válido.");
    const v = validarPassword(String(b.password || "")); if (v) no(v);
    const hash = await bcrypt.hash(String(b.password), 12);
    // «nuevo»: se da de alta sola, sin recepción. Si no, es alguien que recepción ya registró y se identifica con su número.
    if (b.nuevo === true) {
      const { cuenta, numero } = await altaNueva(studio, { nombre: b.nombre, telefono: b.telefono, email, hash });
      return res.json(await entrada(cuenta, { numero }));
    }
    const socio = await socioVerificado(studio, b.numero, b.ultimos4, req.ip);
    const cuenta = await crearCuenta(studio, socio, { email, hash });
    avisarStudio(studio.id, { titulo: "Una socia abrió su cuenta del portal", texto: `${socio.nombre} · ${R.etiquetaSocio(socio.numero)}`, vista: "st_socios" });
    res.json(await entrada(cuenta));
  }));

  app.post("/api/socio/login", limiteLogin, envolver(async (req, res) => {
    const b = req.body || {}, studio = await studioConPortal(b.s);
    const email = limpiar(b.email, 80).toLowerCase(), password = String(b.password || "").slice(0, 128);
    if (!email || !password) no("Escribe tu correo y tu contraseña.");
    const llave = `login|${req.ip}|${studio.id}|${email}`;
    revisarBloqueo(llave);
    anotarFallo(llave, 5, 5);   // se reserva el intento antes de consultar y de comparar la contraseña: una ráfaga en paralelo no esquiva el tope
    const c = (await q(`SELECT * FROM socio_cuentas WHERE studio_id=$1 AND lower(email)=$2`, [studio.id, email])).rows[0];
    const ok = await bcrypt.compare(password, c?.hash || HASH_FALSO);   // mismo tiempo exista o no la cuenta
    if (!c || !c.activo || !ok) no("Correo o contraseña incorrectos.", 401);
    olvidarIntento(llave);
    res.json(await entrada(c));
  }));

  /* Con Google: si ya hay cuenta ligada entra; si hay una con ese correo se liga sola (Google ya verificó el correo);
     si es la primera vez, pide número de socio + 4 dígitos. Con sesión abierta, sirve para ligar Google a la cuenta actual. */
  app.post("/api/socio/google", limiteLogin, envolver(async (req, res) => {
    const b = req.body || {}, studio = await studioConPortal(b.s);
    const g = await verificarGoogle(b.credential);
    const ligada = await cuentaDeToken(req);
    let c = (await q(`SELECT * FROM socio_cuentas WHERE studio_id=$1 AND google_sub=$2`, [studio.id, g.sub])).rows[0];
    if (ligada && ligada.studio_id === studio.id) {
      if (c && c.id !== ligada.id) no("Esa cuenta de Google ya está ligada a otro socio.", 409);
      await q(`UPDATE socio_cuentas SET google_sub=$2 WHERE id=$1`, [ligada.id, g.sub]);
      return res.json({ ok: true });
    }
    /* El correo de una cuenta con contraseña no está verificado: cualquiera pudo registrarlo con el correo de otra persona.
       Por eso Google no se liga solo a esa cuenta; hay que entrar con la contraseña y ligarlo desde «Mi cuenta». */
    if (!c) {
      const porCorreo = (await q(`SELECT * FROM socio_cuentas WHERE studio_id=$1 AND lower(email)=$2`, [studio.id, g.email])).rows[0];
      // nunca se entra a una cuenta solo por coincidir el correo: la que ya tiene Google entra por su `sub` (arriba)
      if (porCorreo) no("Ya hay una cuenta con ese correo. Entra con tu contraseña y liga Google desde «Mi cuenta», o pide ayuda en recepción.", 409);
    }
    let extra = {};
    if (!c) {
      if (b.nuevo && typeof b.nuevo === "object") {
        const alta = await altaNueva(studio, { nombre: b.nuevo.nombre || g.nombre, telefono: b.nuevo.telefono, email: g.email, googleSub: g.sub });
        c = alta.cuenta; extra = { numero: alta.numero };
      } else if (b.numero) c = await crearCuenta(studio, await socioVerificado(studio, b.numero, b.ultimos4, req.ip), { email: g.email, googleSub: g.sub });
      else return res.json({ necesitaVinculo: true, email: g.email, nombre: g.nombre });
    }
    if (!c.activo) no("Esta cuenta está desactivada. Habla con recepción.", 403);
    res.json(await entrada(c, extra));
  }));

  /* ---------- con sesión ---------- */
  async function autSocio(req, res, next) {
    try {
      const c = await cuentaDeToken(req);
      if (!c) return res.status(401).json({ error: "Tu sesión terminó. Vuelve a entrar." });
      const studio = await docGet("studios", c.studio_id);
      if (!(await portalAbierto(studio))) return res.status(403).json({ error: SIN_PORTAL });
      req.cuenta = c; req.studio = studio;
      next();
    } catch (e) { next(e); }
  }
  const cantidad = n => n === Infinity ? null : n;

  async function estado(studio, cuenta) {
    const [d, pol] = [await R.datosStudio(studio.id), R.politicaDe(studio)];
    const socio = d.socios.find(s => s.id === cuenta.socio_id);
    if (!socio) no("Tu registro de socio ya no existe. Habla con recepción.", 404);
    const saldo = R.saldoSocio(socio.id, d.compras, d.reservas), t = hoy();
    const mias = d.reservas.filter(r => r.socioId === socio.id);
    const publica = r => ({ id: r.id, folio: r.folio, clase: r.clase, coach: r.coach, fecha: r.fecha, hora: r.hora, estado: r.estado, cancelable: r.estado === "reservada" && !R.yaEmpezo(r.fecha, r.hora), aTiempo: r.estado === "reservada" && R.cancelaATiempo(r, studio) });
    const propias = new Set(mias.filter(r => R.OCUPA_LUGAR.includes(r.estado)).map(r => `${r.claseId}|${r.fecha}`));
    return {
      studio: { nombre: studio.nombre, telefono: studio.telefono || "", direccion: studio.direccion || "", paleta: studio.paleta || null, marca: studio.marca || null, google: clienteGooglePublico(), acceso: R.esGimnasio(studio), barberia: R.esBarberia(studio) },
      ...(R.esGimnasio(studio) ? { yo: await personalizacionDe(studio, socio.id), actividad: await actividadSocio(studio, socio.id, d.entradas.filter(e => e.socioId === socio.id)) } : {}),
      entradas: d.entradas.filter(e => e.socioId === socio.id).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 8).map(e => ({ fecha: e.fecha, hora: e.hora })),
      politica: { horasCancelar: pol.horasCancelar, diasAnticipacion: pol.diasAnticipacion },
      pagos: { tarjeta: await cobrosActivos(studio.id) },
      socio: { nombre: socio.nombre, numero: R.etiquetaSocio(socio.numero), telefono: socio.telefono || "", correo: cuenta.email, conGoogle: !!cuenta.google_sub, conPassword: !!cuenta.hash },
      saldo: { clases: saldo.ilimitado ? null : saldo.clases, ilimitado: !!saldo.ilimitado, vence: saldo.vence || null },
      paquetes: d.compras.filter(c => c.socioId === socio.id && !c.anulada && !c.rutinaId && c.vence >= t)
        .map(c => ({ id: c.id, nombre: c.nombre, inicio: c.inicio, vence: c.vence, clases: c.clases || null, restantes: cantidad(R.restantes(c, d.reservas)), soloDias: R.textoDias(c.dias) })).sort((a, b) => a.vence.localeCompare(b.vence)),
      proximas: mias.filter(r => r.estado === "reservada" && !R.yaEmpezo(r.fecha, r.hora)).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).map(publica),
      historial: mias.filter(r => r.estado !== "reservada" || R.yaEmpezo(r.fecha, r.hora)).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 8).map(publica),
      ...(R.esBarberia(studio) ? await barberiaDelSocio(studio, socio) : {}),   // barbería: servicios, barberos y sus citas
      sesiones: R.esGimnasio(studio) || R.esBarberia(studio) ? [] : R.sesiones(d.clases, d.reservas, t, pol.diasAnticipacion + 1).map(s => ({ claseId: s.clase.id, clase: s.clase.nombre, coach: s.clase.coach || "", sala: s.clase.sala || "", fecha: s.fecha, hora: s.hora, duracion: s.clase.duracion, cupo: s.clase.cupo, libres: s.libres, yaReservada: propias.has(`${s.clase.id}|${s.fecha}`) })),
      ...(R.esGimnasio(studio) ? { rutinas: await rutinasDelSocio(studio, socio, d.compras) } : {}),   // en todo gimnasio con portal: la suscripción «rutina propia» la cobra la plataforma
      catalogo: d.paquetes.filter(p => p.activo !== false && !p.rutinaId).sort((a, b) => a.precio - b.precio).map(p => ({ id: p.id, nombre: p.nombre, clases: p.clases || null, vigenciaDias: p.vigenciaDias, precio: p.precio, soloDias: R.textoDias(p.dias) })),
    };
  }
  app.get("/api/socio/yo", autSocio, envolver(async (req, res) => res.json(await estado(req.studio, req.cuenta))));
  registrarRutinasPortal(app, { autSocio, envolver, enFila, avisarStudio });   // perfil, rutinas y progreso del gimnasio
  registrarSuscripcionPortal(app, { autSocio, envolver, enFila, origenes, apiPublica, limitar: llave => { revisarBloqueo(llave); anotarFallo(llave, 12, 10); } });   // suscripción de rutina propia: cobro de la plataforma
  registrarBarberiaPortal(app, { autSocio, envolver, enFila, avisarStudio });   // citas de la barbería: horas libres, agendar y cancelar

  app.post("/api/socio/reservar", autSocio, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    const r = await enFila(`studio:${studio.id}`, () => R.reservar({ studioId: studio.id, claseId: b.claseId, fecha: b.fecha, socioId: cuenta.socio_id, via: "portal", quien: "portal" }));
    avisarStudio(studio.id, { titulo: "Nueva reserva desde el portal", texto: `${r.reserva.socio} · ${r.reserva.clase} ${r.reserva.fecha} ${r.reserva.hora}`, vista: "st_agenda" });
    res.json({ folio: r.reserva.folio, restantes: cantidad(r.restantes) });
  }));

  app.post("/api/socio/reservas/:id/cancelar", autSocio, envolver(async (req, res) => {
    const { studio, cuenta } = req;
    const r = await enFila(`studio:${studio.id}`, async () => {
      const previa = await docGet("st_reservas", String(req.params.id));
      if (!previa || previa.studioId !== studio.id || previa.socioId !== cuenta.socio_id) no("Esa reserva no existe.", 404);
      return R.cancelarReserva(previa.id, { studioId: studio.id, quien: "portal", motivo: "Cancelada por el socio desde el portal" });
    });
    avisarStudio(studio.id, { titulo: "Reserva cancelada desde el portal", texto: `${r.socio} · ${r.clase} ${r.fecha} ${r.hora}`, vista: "st_agenda" });
    res.json({ devuelta: !!r.devuelta });
  }));

  /* ---------- pagar un paquete con tarjeta (Mercado Pago) ---------- */
  app.post("/api/socio/pagar", autSocio, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    const llave = `pagar|${cuenta.id}`; revisarBloqueo(llave); anotarFallo(llave, 12, 10);   // tope de intentos por socio
    res.json(await crearCobro({ studio, cuenta, paqueteId: b.paqueteId, volver: b.volver, origenes, apiPublica }));
  }));
  /* pagar una cita de barbería con tarjeta: mismo cobro, pero de lo que cuesta esa cita */
  app.post("/api/socio/citas/:id/pagar", autSocio, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    if (!R.esBarberia(studio)) no("Las citas son solo para barberías.", 409);
    const llave = `pagar|${cuenta.id}`; revisarBloqueo(llave); anotarFallo(llave, 12, 10);
    res.json(await crearCobroCita({ studio, cuenta, citaId: req.params.id, volver: b.volver, origenes, apiPublica }));
  }));
  /* lo que se le avisa a recepción cuando entra un pago (de un paquete o de una cita) */
  const avisoDePago = r => r.cita ? { titulo: "Cita pagada con tarjeta", texto: `${r.cita.socio} · ${r.cita.servicio} ${r.cita.fecha} ${r.cita.hora} · $${r.cita.pago?.monto}`, vista: "st_agenda" }
    : { titulo: "Paquete pagado con tarjeta", texto: `${r.compra.socio} · ${r.compra.nombre} · $${r.compra.precio}`, vista: "st_socios" };
  /* Al volver de Mercado Pago el portal pregunta si ya se acreditó (el aviso de Mercado Pago puede tardar o no llegar a un equipo local) */
  app.post("/api/socio/pagar/verificar", autSocio, envolver(async (req, res) => {
    const { studio, cuenta } = req;
    const r = await acreditarPago({ studio, paymentId: (req.body || {}).paymentId, socioId: cuenta.socio_id, enFila });
    if (r.nueva) avisarStudio(studio.id, avisoDePago(r));
    res.json({ estado: r.estado, paquete: r.compra?.nombre || null, cita: r.cita ? { servicio: r.cita.servicio, fecha: r.cita.fecha, hora: r.cita.hora } : null });
  }));
  /* Aviso de Mercado Pago (solo funciona con la API en una liga https pública). No se confía en lo que trae: se consulta el pago con el token del studio. */
  app.post("/api/socio/mp/:studioId", envolver(async (req, res) => {
    const studio = await docGet("studios", String(req.params.studioId || ""));
    const pid = req.body?.data?.id || req.query["data.id"] || (req.query.topic === "payment" ? req.query.id : null);
    const esPago = !req.body?.type || req.body.type === "payment" || req.query.topic === "payment";
    if (!studio || !pid || !esPago || !(await cobrosActivos(studio.id))) return res.json({ ok: true });
    try {
      const r = await acreditarPago({ studio, paymentId: pid, enFila });
      if (r.nueva) avisarStudio(studio.id, avisoDePago(r));
    } catch (e) { if (!(e instanceof Rechazo)) throw e; }
    res.json({ ok: true });
  }));

  app.get("/api/socio/reservas/:id/ticket", autSocio, envolver(async (req, res) => {
    const r = await docGet("st_reservas", String(req.params.id));
    if (!r || r.studioId !== req.studio.id || r.socioId !== req.cuenta.socio_id || r.estado !== "reservada") no("Esa reserva no existe.", 404);
    const qr = await QRCode.toDataURL(`ST1.${r.folio}.${r.token}`, { errorCorrectionLevel: "M", margin: 2, width: 480, color: { dark: "#10242A", light: "#FFFFFF" } });
    res.json({ qr, folio: r.folio, clase: r.clase, coach: r.coach, fecha: r.fecha, hora: r.hora });
  }));
}
