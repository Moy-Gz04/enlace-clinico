/* Cobro de paquetes con tarjeta en el portal de socios, con Mercado Pago (Checkout Pro).
   Cada studio conecta SU cuenta de Mercado Pago pegando su Access Token: el dinero cae directo a esa cuenta
   (y de ahí a su banco); Assistant nunca toca el dinero ni ve números de tarjeta, todo se captura en la página de Mercado Pago.
   - El token se guarda cifrado (AES-256-GCM) en la colección st_cobros y nunca se manda al navegador.
   - El pago se acredita con lo que Mercado Pago responde al consultarlo con el token del studio (no con lo que diga el navegador),
     se comprueba que sea de ese studio, de ese socio y que alcance el precio, y una referencia «mp-<id>» evita acreditarlo dos veces.
   - Llega por dos caminos: al volver el socio a su portal (verificar) y por aviso de Mercado Pago (webhook, solo con liga https pública).
   MP_API permite apuntar a un servidor de pruebas; por defecto es la API real. */
import crypto from "node:crypto";
import { docGet, docPut, docDel, docsDe, bitacora } from "./db.js";
import { Rechazo } from "./rules.js";
import * as R from "./studio-reglas.js";
import { aplicarPago } from "./studio-barberia.js";
import { limpiar, randHex } from "./util.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };
const API = () => (process.env.MP_API || "https://api.mercadopago.com").replace(/\/$/, "");
const TOKEN_RE = /^(APP_USR|TEST)-[A-Za-z0-9_-]{20,}$/;

const llave = () => crypto.createHash("sha256").update("cobros|" + process.env.JWT_SECRET).digest();
const cifrar = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", llave(), iv); const b = Buffer.concat([c.update(t, "utf8"), c.final()]); return [iv, c.getAuthTag(), b].map(x => x.toString("base64")).join("."); };
const abrir = s => { try { const [iv, tag, b] = String(s).split(".").map(x => Buffer.from(x, "base64")); const d = crypto.createDecipheriv("aes-256-gcm", llave(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(b), d.final()]).toString("utf8"); } catch { return null; } };

async function mp(token, ruta, { metodo = "GET", cuerpo } = {}) {
  let r;
  try {
    r = await fetch(API() + ruta, { method: metodo, signal: AbortSignal.timeout(15000), body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(metodo === "POST" ? { "X-Idempotency-Key": randHex(12) } : {}) } });
  } catch { no("No pudimos comunicarnos con Mercado Pago. Intenta de nuevo en un momento.", 502); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) no("Mercado Pago no aceptó el token de este studio. Vuelve a conectarlo en «Mi studio».", 502);
    no(j.message || "Mercado Pago no pudo procesar la solicitud.", r.status === 404 ? 404 : 502);
  }
  return j;
}

/* ---------- conexión del studio ---------- */
export async function estadoCobros(studioId) {
  const d = await docGet("st_cobros", studioId);
  return d ? { conectado: true, cuenta: d.cuenta || "", modo: d.modo, desde: d.creado } : { conectado: false };
}
export async function conectarCobros(studio, token, quien) {
  token = String(token || "").trim();
  if (!TOKEN_RE.test(token)) no("Ese no parece un Access Token de Mercado Pago. Empieza con APP_USR- (cobros reales) o TEST- (pruebas).");
  const yo = await mp(token, "/users/me");
  const doc = { id: studio.id, studioId: studio.id, proveedor: "mercadopago", token: cifrar(token), modo: token.startsWith("TEST-") ? "pruebas" : "real",
    cuenta: limpiar(yo.nickname || yo.email || String(yo.id || ""), 80), creado: new Date().toISOString() };
  await docPut("st_cobros", studio.id, doc);
  await bitacora(quien, "Cobros con tarjeta conectados", `${studio.nombre} · Mercado Pago ${doc.modo}`);
  return { conectado: true, cuenta: doc.cuenta, modo: doc.modo, desde: doc.creado };
}
export async function desconectarCobros(studio, quien) {
  const d = await docGet("st_cobros", studio.id);
  if (!d) return;
  await docDel("st_cobros", studio.id, d);
  await bitacora(quien, "Cobros con tarjeta desconectados", studio.nombre);
}
async function tokenDe(studioId) {
  const d = await docGet("st_cobros", studioId);
  const t = d && abrir(d.token);
  return t ? { token: t, modo: d.modo } : null;
}
export const cobrosActivos = async studioId => !!(await docGet("st_cobros", studioId));

/* ---------- cobrar un paquete ---------- */
/* Crea el cobro en Mercado Pago y devuelve la liga a la que se manda al socio */
export async function crearCobro({ studio, cuenta, paqueteId, volver, origenes, apiPublica }) {
  const cfg = await tokenDe(studio.id);
  if (!cfg) no("Este studio todavía no recibe pagos con tarjeta. Paga en recepción.", 409);
  const paquete = await docGet("st_paquetes", String(paqueteId || ""));
  if (!paquete || paquete.studioId !== studio.id || paquete.activo === false) no("Ese paquete no está a la venta.", 404);
  if (!(Number(paquete.precio) > 0)) no("Ese paquete no tiene precio. Paga en recepción.", 409);
  let base;
  try { const u = new URL(String(volver || "")); if (origenes.includes(u.origin)) base = u; } catch { /* se usa el origen permitido */ }
  base ||= new URL("/socio", origenes[0]);
  base.search = ""; base.hash = ""; base.searchParams.set("s", studio.slug);
  const volverA = estado => { const u = new URL(base); u.searchParams.set("pago", estado); return u.href; };
  const https = base.protocol === "https:";
  const pref = await mp(cfg.token, "/checkout/preferences", { metodo: "POST", cuerpo: {
    items: [{ id: paquete.id, title: `${paquete.nombre} · ${studio.nombre}`.slice(0, 120), quantity: 1, unit_price: Number(paquete.precio), currency_id: "MXN" }],
    payer: { email: cuenta.email },
    external_reference: `${studio.id}|${cuenta.socio_id}|${paquete.id}`,
    back_urls: { success: volverA("ok"), pending: volverA("pendiente"), failure: volverA("fallo") },
    ...(https ? { auto_return: "approved" } : {}),
    ...(apiPublica?.startsWith("https://") ? { notification_url: `${apiPublica.replace(/\/$/, "")}/api/socio/mp/${encodeURIComponent(studio.id)}` } : {}),
    statement_descriptor: limpiar(studio.nombre, 22),
  } });
  const url = cfg.modo === "pruebas" ? (pref.sandbox_init_point || pref.init_point) : pref.init_point;
  if (!url) no("Mercado Pago no devolvió la liga de pago. Intenta de nuevo.", 502);
  return { url, modo: cfg.modo, paquete: { nombre: paquete.nombre, precio: paquete.precio } };
}

/* ---------- cobrar una cita de barbería ---------- */
/* Igual que un paquete, pero lo que se cobra es el precio de una cita ya agendada. La referencia lleva «cita:<id>». */
export async function crearCobroCita({ studio, cuenta, citaId, volver, origenes, apiPublica }) {
  const cfg = await tokenDe(studio.id);
  if (!cfg) no("Esta barbería todavía no recibe pagos con tarjeta. Paga en el local.", 409);
  const cita = await docGet("st_citas", String(citaId || ""));
  if (!cita || cita.studioId !== studio.id || cita.socioId !== cuenta.socio_id) no("Esa cita no existe.", 404);
  if (cita.estado !== "reservada") no("Esa cita ya no está pendiente.", 409);
  if (cita.pago) no("Esa cita ya está pagada.", 409);
  if (R.yaEmpezo(cita.fecha, cita.hora)) no("Esa cita ya empezó. Paga en el local.", 409);
  if (!(Number(cita.precio) > 0)) no("Esa cita no tiene precio. Paga en el local.", 409);
  let base;
  try { const u = new URL(String(volver || "")); if (origenes.includes(u.origin)) base = u; } catch { /* se usa el origen permitido */ }
  base ||= new URL("/socio", origenes[0]);
  base.search = ""; base.hash = ""; base.searchParams.set("s", studio.slug);
  const volverA = estado => { const u = new URL(base); u.searchParams.set("pago", estado); return u.href; };
  const pref = await mp(cfg.token, "/checkout/preferences", { metodo: "POST", cuerpo: {
    items: [{ id: cita.id, title: `${cita.servicio} · ${studio.nombre}`.slice(0, 120), quantity: 1, unit_price: Number(cita.precio), currency_id: "MXN" }],
    payer: { email: cuenta.email },
    external_reference: `${studio.id}|${cuenta.socio_id}|cita:${cita.id}`,
    back_urls: { success: volverA("ok"), pending: volverA("pendiente"), failure: volverA("fallo") },
    ...(base.protocol === "https:" ? { auto_return: "approved" } : {}),
    ...(apiPublica?.startsWith("https://") ? { notification_url: `${apiPublica.replace(/\/$/, "")}/api/socio/mp/${encodeURIComponent(studio.id)}` } : {}),
    statement_descriptor: limpiar(studio.nombre, 22),
  } });
  const url = cfg.modo === "pruebas" ? (pref.sandbox_init_point || pref.init_point) : pref.init_point;
  if (!url) no("Mercado Pago no devolvió la liga de pago. Intenta de nuevo.", 502);
  return { url, modo: cfg.modo, cita: { servicio: cita.servicio, precio: cita.precio } };
}

/* Un pago aprobado de una cita: se anota en la cita una sola vez (la referencia «mp-<id>» evita contarlo dos veces).
   Si la cita se canceló mientras pagaba, el pago queda marcado «por devolver». */
async function acreditarCita({ studio, soc, citaId, pago, id }) {
  const ref = `mp-${id}`;
  const cita = await docGet("st_citas", citaId);
  if (!cita || cita.studioId !== studio.id || cita.socioId !== soc) no("La cita de este pago ya no existe. Habla con la barbería con tu folio de pago " + id + ".", 409);
  if (cita.pago?.referencia === ref || (cita.pagosAnulados || []).some(p => p.referencia === ref)) return { estado: "aprobado", compra: null, cita, nueva: false };
  if (cita.pago) no("Esa cita ya estaba pagada. Habla con la barbería con tu folio de pago " + id + " para que te devuelvan este cobro.", 409);
  if (Number(pago.transaction_amount) + 0.001 < Number(cita.precio)) no("El monto pagado no cubre la cita. Habla con la barbería con tu folio de pago " + id + ".", 409);
  aplicarPago(cita, { metodo: "tarjeta", monto: Number(pago.transaction_amount), referencia: ref, por: "portal-mercadopago" });
  await docPut("st_citas", cita.id, cita);
  await bitacora(`socio:${soc}`, "Cita pagada con tarjeta", `${studio.nombre} · ${cita.folio} · $${cita.pago.monto} · pago ${id}${cita.pago.porDevolver ? " · cita cancelada: devolver" : ""}`);
  return { estado: "aprobado", compra: null, cita, nueva: true };
}

/* Consulta el pago a Mercado Pago y, si está aprobado, carga el paquete (una sola vez por pago) */
export async function acreditarPago({ studio, paymentId, socioId = null, enFila }) {
  const id = String(paymentId || "").replace(/\D/g, "").slice(0, 20);
  if (!id) no("No encontramos ese pago.");
  const cfg = await tokenDe(studio.id);
  if (!cfg) no("Este studio no tiene cobros con tarjeta.", 409);
  const pago = await mp(cfg.token, `/v1/payments/${id}`);
  const [sid, soc, paq] = String(pago.external_reference || "").split("|");
  if (sid !== studio.id || (socioId && soc !== socioId)) no("Ese pago no corresponde a tu cuenta.", 403);
  if (pago.status !== "approved") return { estado: pago.status === "in_process" || pago.status === "pending" ? "pendiente" : "rechazado", compra: null };
  return enFila(`studio:${studio.id}`, async () => {
    if (String(paq || "").startsWith("cita:")) return acreditarCita({ studio, soc, citaId: paq.slice(5), pago, id });
    const ref = `mp-${id}`;
    const previa =(await docsDe("st_compras", "studioId", studio.id)).find(c => c.referencia === ref);
    if (previa) return { estado: "aprobado", compra: previa, nueva: false };
    const paquete = await docGet("st_paquetes", paq);
    if (!paquete || paquete.studioId !== studio.id) no("El paquete de este pago ya no existe. Habla con recepción con tu folio de pago " + id + ".", 409);
    if (Number(pago.transaction_amount) + 0.001 < Number(paquete.precio)) no("El monto pagado no cubre el paquete. Habla con recepción con tu folio de pago " + id + ".", 409);
    const compra = await R.venderPaquete({ studioId: studio.id, socioId: soc, paqueteId: paq, metodo: "tarjeta", referencia: ref, quien: "portal-mercadopago" });
    await bitacora(`socio:${soc}`, "Paquete pagado con tarjeta", `${studio.nombre} · ${compra.nombre} · $${compra.precio} · pago ${id}`);
    return { estado: "aprobado", compra, nueva: true };
  });
}
