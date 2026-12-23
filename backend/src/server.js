/* =====================================================================
   API de Enlace Clínico
   - Autenticación con contraseña cifrada (bcrypt) y JWT de 8 horas.
   - Cada petición vuelve a leer al usuario: si se desactiva o cambia su
     contraseña, sus sesiones dejan de servir al momento.
   - El servidor decide qué ve y qué puede cambiar cada rol (rules.js).
   - Los tickets se firman con TICKET_SECRET, que nunca sale del servidor.
   ===================================================================== */
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { q, crearEsquema, docsDe, docGet, docPut, docDel, bitacora, version, tocar, alcanceDe } from "./db.js";
import { REGLAS, puedeBorrar, Rechazo, tieneRecepcionPropia } from "./rules.js";
import { PLAN_ADMINISTRACION } from "./seed.js";
import { sembrar } from "./seed.js";
import { iniciarPush, iniciarAvisos, clavePublica, enviarPush, bloqueoPorPago, hora12 } from "./avisos.js";
import { registrarBot } from "./bot.js";
import { registrarMenu } from "./menu.js";
import { registrarStudio } from "./studio.js";
import { registrarSuscripcionAdmin } from "./studio-suscripcion.js";
import { asegurarPlanesStudio, bloqueoStudio } from "./studio-planes.js";
import { numerarSocios, asegurarSlugs } from "./studio-reglas.js";
import { registrarPortalSocios } from "./portal-socios.js";
import { registrarBotStudio } from "./bot-studio.js";
import { randHex, validarPassword, passwordTemporal, firmaTexto, igualSeguro, limpiar, limpiarTexto, firmar, aleatorio, hoy } from "./util.js";

for (const k of ["DATABASE_URL", "JWT_SECRET", "TICKET_SECRET"]) {
  if (!process.env[k]) { console.error(`Falta la variable de entorno ${k}`); process.exit(1); }
}
const ORIGENES = (process.env.CORS_ORIGIN || "https://assistant.nouve.mx").split(",").map(s => s.trim());
const COLECCIONES = ["doctores", "citas", "planes", "solicitudes", "mensajes", "config", "pacientes", "cobros", "pagos"];
const USUARIO_RE = /^[a-z0-9._-]{4,32}$/;

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: (o, cb) => cb(null, !o || ORIGENES.includes(o)), methods: ["GET", "POST", "PUT", "DELETE"], allowedHeaders: ["Content-Type", "Authorization"], exposedHeaders: ["X-Token"], maxAge: 600 }));
app.use(express.json({ limit: "12mb" }));
app.use("/api", (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });   // nada de lo privado queda guardado en cachés del navegador o de proxys
app.use("/api", rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
const limiteLogin = rateLimit({ windowMs: 15 * 60_000, limit: 25, standardHeaders: true, legacyHeaders: false, message: { error: "Demasiados intentos. Espera unos minutos." } });

const envolver = fn => (req, res) => fn(req, res).catch(e => {
  if (e instanceof Rechazo) return res.status(e.status).json({ error: e.message });
  console.error(e); res.status(500).json({ error: "Ocurrió un error en el servidor. Intenta de nuevo." });
});
const publico = u => ({ id: u.id, usuario: u.usuario, rol: u.rol, doctorId: u.doctor_id, studioId: u.studio_id || null, nombre: u.nombre, debeCambiar: u.debe_cambiar });
/* "Recuérdame": la sesión aguanta 30 días (claim r); sin él, 8 h */
const firmarToken = (u, recordar = false) => jwt.sign({ sub: u.id, v: u.sesion_ver, ...(recordar ? { r: 1 } : {}) }, process.env.JWT_SECRET, { expiresIn: recordar ? "30d" : "8h" });

/* ¿El consultorio sigue con acceso? (pausa, pago vencido, plan sin secretaria). Se revisa en cada
   petición, no solo al entrar; el resultado se guarda 1 minuto y se borra cuando cambia un médico. */
const cacheAcceso = new Map();
async function bloqueoConsultorio(u) {
  if (u.rol === "studio") {
    const k = "studio:" + u.studio_id, c = cacheAcceso.get(k);
    if (c && c.hasta > Date.now()) return c.motivo;
    const s = u.studio_id ? await docGet("studios", u.studio_id) : null;
    const motivo = (await bloqueoStudio(s))?.texto || "";
    cacheAcceso.set(k, { motivo, hasta: Date.now() + 60_000 });
    return motivo;
  }
  if (u.rol !== "medico" && u.rol !== "recepcion") return "";
  const k = u.rol + ":" + u.doctor_id, c = cacheAcceso.get(k);
  if (c && c.hasta > Date.now()) return c.motivo;
  const doc = await docGet("doctores", u.doctor_id);
  let motivo = !doc ? "Tu consultorio ya no está registrado en Assistant." : bloqueoPorPago(doc)?.texto || "";
  if (!motivo && u.rol === "recepcion" && !(await tieneRecepcionPropia(u.doctor_id))) motivo = "Tu consultorio ya no tiene el plan Administración.";
  cacheAcceso.set(k, { motivo, hasta: Date.now() + 60_000 });
  return motivo;
}
async function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || "").replace(/^Bearer /, "");
    const p = jwt.verify(t, process.env.JWT_SECRET);
    const r = await q(`SELECT * FROM usuarios WHERE id=$1`, [p.sub]);
    const u = r.rows[0];
    if (!u || !u.activo || u.sesion_ver !== p.v) return res.status(401).json({ error: "Tu sesión terminó. Vuelve a entrar." });
    const motivo = await bloqueoConsultorio(u);
    if (motivo) return res.status(401).json({ error: motivo, codigo: "bloqueo" });
    // sesión deslizante: mientras se use, el token se renueva cada hora (la inactividad la controla la app)
    if (Date.now() / 1000 - (p.iat || 0) > 3600) res.set("X-Token", firmarToken(u, !!p.r));
    req.u = { id: u.id, usuario: u.usuario, rol: u.rol, doctorId: u.doctor_id, studioId: u.studio_id || null, debeCambiar: u.debe_cambiar, recordar: !!p.r };
    // con contraseña temporal solo se permite cambiarla
    if (u.debe_cambiar && !req.originalUrl.startsWith("/api/auth/")) return res.status(403).json({ error: "Primero cambia tu contraseña temporal." });
    next();
  } catch { res.status(401).json({ error: "Tu sesión terminó. Vuelve a entrar." }); }
}
/* ¿a quién avisar de lo que pasa en un consultorio? a su secretaria si tiene plan Administración; si no, a Assistant */
async function destinoRecepcion(doctorId) {
  if (await tieneRecepcionPropia(doctorId)) {
    const ids = (await q(`SELECT id FROM usuarios WHERE doctor_id=$1 AND rol='recepcion' AND activo`, [doctorId])).rows.map(x => x.id);
    if (ids.length) return { usuarioIds: ids };
  }
  return { rol: "admin" };
}
const soloAdmin = (req, res, next) => req.u.rol === "admin" ? next() : res.status(403).json({ error: "Solo la recepción puede hacer esto." });

app.get("/", (req, res) => res.json({ servicio: "Enlace Clínico API", estado: "ok" }));
app.get("/api/salud", envolver(async (req, res) => { await q("SELECT 1"); res.json({ ok: true }); }));

/* ---------------- autenticación ---------------- */
const HASH_FALSO = bcrypt.hashSync("no-existe-" + randHex(8), 12);
/* Intentos fallidos por equipo (IP) y usuario: quien se equivoca desde otro lugar no bloquea al dueño de la cuenta */
const fallos = new Map();
app.post("/api/auth/login", limiteLogin, envolver(async (req, res) => {
  const usuario = limpiar(req.body?.usuario, 32).toLowerCase(), password = String(req.body?.password || "").slice(0, 128);
  if (!usuario || !password) return res.status(400).json({ error: "Escribe tu usuario y contraseña." });
  const llave = `${req.ip}|${usuario}`, f = fallos.get(llave);
  if (f?.hasta > Date.now()) return res.status(423).json({ error: `Demasiados intentos desde este equipo. Intenta en ${Math.ceil((f.hasta - Date.now()) / 60000)} min.` });
  const u = (await q(`SELECT * FROM usuarios WHERE usuario=$1`, [usuario])).rows[0];
  const ok = await bcrypt.compare(password, u?.hash || HASH_FALSO);   // mismo tiempo exista o no el usuario
  if (!u || !u.activo || !ok) {
    const n = (f?.hasta ? 0 : f?.n || 0) + 1;
    if (fallos.size > 5000) fallos.clear();
    fallos.set(llave, n >= 5 ? { n: 0, hasta: Date.now() + 5 * 60000 } : { n, hasta: 0 });
    // si lo escrito no tiene forma de usuario (p. ej. alguien tecleó su contraseña en ese campo) no se guarda en la bitácora
    await bitacora(USUARIO_RE.test(usuario) ? usuario : "(formato inválido)", "Intento de acceso fallido", !u ? "Usuario inexistente" : n >= 5 ? `Equipo bloqueado 5 min (${req.ip})` : "");
    return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
  }
  fallos.delete(llave);
  if (u.rol === "recepcion" && !(await tieneRecepcionPropia(u.doctor_id))) {
    await bitacora(u.usuario, "Acceso negado", "El consultorio ya no tiene el plan Administración");
    return res.status(403).json({ error: "Tu consultorio ya no tiene el plan Administración. Pide al médico que lo renueve con Assistant." });
  }
  if (u.rol === "studio") {
    const b = await bloqueoStudio(u.studio_id ? await docGet("studios", u.studio_id) : null);
    if (b) {
      await bitacora(u.usuario, b.pago ? "Acceso negado por falta de pago" : "Acceso negado", b.titulo);
      if (!b.pago) return res.status(403).json({ error: b.texto });
      const cfg = await docGet("config", "general");
      return res.status(402).json({ error: b.texto, codigo: "pago", titulo: b.titulo, banco: cfg?.banco || null });
    }
  }
  if (u.rol === "medico" || u.rol === "recepcion") {
    const bloqueo = bloqueoPorPago(await docGet("doctores", u.doctor_id));
    if (bloqueo) {
      await bitacora(u.usuario, "Acceso negado por falta de pago", bloqueo.titulo);
      const cfg = await docGet("config", "general");
      return res.status(402).json({ error: bloqueo.texto, codigo: "pago", titulo: bloqueo.titulo, banco: cfg?.banco || null });
    }
  }
  await q(`UPDATE usuarios SET intentos=0, bloqueo_hasta=NULL, ultimo_acceso=now() WHERE id=$1`, [u.id]);
  const recordar = req.body?.recordar === true;
  await bitacora(u.usuario, "Inicio de sesión", recordar ? "Recuérdame (30 días)" : "");
  res.json({ token: firmarToken(u, recordar), usuario: publico(u) });
}));
app.get("/api/auth/yo", auth, envolver(async (req, res) => {
  const u = (await q(`SELECT * FROM usuarios WHERE id=$1`, [req.u.id])).rows[0];
  res.json({ usuario: publico(u) });
}));
app.post("/api/auth/password", auth, envolver(async (req, res) => {
  const u = (await q(`SELECT * FROM usuarios WHERE id=$1`, [req.u.id])).rows[0];
  const nueva = String(req.body?.nueva || "");
  if (!u.debe_cambiar && !(await bcrypt.compare(String(req.body?.actual || ""), u.hash))) return res.status(400).json({ error: "La contraseña actual no es correcta." });
  const v = validarPassword(nueva); if (v) return res.status(400).json({ error: v });
  if (await bcrypt.compare(nueva, u.hash)) return res.status(400).json({ error: "La nueva contraseña debe ser distinta a la anterior." });
  const r = (await q(`UPDATE usuarios SET hash=$2, debe_cambiar=FALSE, sesion_ver=sesion_ver+1 WHERE id=$1 RETURNING *`, [u.id, await bcrypt.hash(nueva, 12)])).rows[0];
  await bitacora(u.usuario, "Cambio de contraseña");
  res.json({ token: firmarToken(r, req.u.recordar), usuario: publico(r) });   // las demás sesiones quedan cerradas
}));

/* ---------------- estado: todo lo que el usuario puede ver ---------------- */
app.get("/api/version", auth, envolver(async (req, res) => res.json({ version: await version(req.u) })));
app.get("/api/estado", auth, envolver(async (req, res) => {
  // el personal de un studio no ve nada de los consultorios; su panel usa /api/studio/estado
  if (req.u.rol === "studio") return res.json({ version: await version(req.u), doctores: [], citas: [], planes: [], solicitudes: [], mensajes: [], pacientes: [], cobros: [], pagos: [], config: [], usuarios: [], bitacora: [] });
  const adm = req.u.rol === "admin", rec = req.u.rol === "recepcion", did = req.u.doctorId;
  const [doctores, citas, planes, solicitudes, mensajes, pacientes, cobros, pagos] = await Promise.all([
    adm ? docsDe("doctores") : docsDe("doctores", "id", did),
    adm ? docsDe("citas") : docsDe("citas", "doctorId", did),
    docsDe("planes"),
    adm ? docsDe("solicitudes") : rec ? [] : docsDe("solicitudes", "doctorId", did),
    adm ? docsDe("mensajes") : rec ? [] : docsDe("mensajes", "conv", did),
    adm ? docsDe("pacientes") : docsDe("pacientes", "doctorId", did),
    adm ? docsDe("cobros") : docsDe("cobros", "doctorId", did),
    adm ? docsDe("pagos") : rec ? [] : docsDe("pagos", "doctorId", did),
  ]);
  const out = { version: await version(req.u), doctores, citas, planes, solicitudes, mensajes, pacientes, cobros, pagos, config: rec ? [] : await docsDe("config"), usuarios: [], bitacora: [] };
  if (adm) {
    out.usuarios = (await q(`SELECT id,usuario,rol,doctor_id,nombre,activo,debe_cambiar,ultimo_acceso,creado FROM usuarios ORDER BY usuario`)).rows
      .map(u => ({ id: u.id, usuario: u.usuario, rol: u.rol, doctorId: u.doctor_id, nombre: u.nombre, activo: u.activo, debeCambiar: u.debe_cambiar, ultimoAcceso: u.ultimo_acceso, creado: u.creado }));
    out.bitacora = (await q(`SELECT fecha,usuario,accion,detalle FROM bitacora ORDER BY id DESC LIMIT 300`)).rows;
  }
  res.json(out);
}));

/* ---------------- escritura de documentos ---------------- */
/* Escrituras en fila: las citas y cobros de un mismo consultorio se guardan de una en una, para que
   dos personas no ocupen la misma hora ni cobren la misma cita al mismo tiempo. (Un solo servidor en Render.) */
const filas = new Map();
function enFila(llave, fn) {
  const p = (filas.get(llave) || Promise.resolve()).then(fn, fn), fin = p.catch(() => {});
  filas.set(llave, fin); fin.then(() => { if (filas.get(llave) === fin) filas.delete(llave); });
  return p;
}
const CON_REVISION = ["doctores", "citas", "planes", "solicitudes", "pacientes"];
app.put("/api/docs/:col/:id", auth, envolver(async (req, res) => {
  const { col, id } = req.params;
  if (req.u.rol === "studio" || !COLECCIONES.includes(col) || !/^[A-Za-z0-9_-]{3,40}$/.test(id)) return res.status(404).json({ error: "No encontrado." });
  const cuerpo = req.body?.data || {};
  const llave = col === "citas" || col === "cobros" || col === "pagos" ? `${col}:${String(cuerpo.doctorId || id)}` : `${col}:${id}`;
  const { previo, data } = await enFila(llave, async () => {
    const previo = await docGet(col, id);
    // control de versión: si alguien más guardó después de que se abrió esta copia, no se pisa su cambio
    if (previo?._rev && CON_REVISION.includes(col) && cuerpo._rev !== previo._rev) throw new Rechazo("Alguien más cambió esta información mientras la editabas. Ya se actualizó en pantalla: revisa y vuelve a intentarlo.", 409);
    const data = await REGLAS[col](req.u, previo, cuerpo, id);
    await docPut(col, id, data);
    return { previo, data };
  });
  if (col === "doctores") cacheAcceso.clear();
  res.json({ data });
  // avisos push (después de responder, sin hacer esperar al usuario)
  if (!previo && col === "mensajes") {
    const nombre = data.de === "admin" ? null : (await docGet("doctores", data.conv))?.nombre;
    const aviso = { titulo: data.de === "admin" ? (data.aviso ? "Aviso de tu recepción" : "Nuevo mensaje de tu recepción") : `Mensaje de ${nombre || "un médico"}`, texto: (data.texto || "Cita compartida").slice(0, 120), vista: "mensajes", etiqueta: "msg-" + data.conv };
    enviarPush(data.de === "admin" ? { doctorId: data.conv } : { rol: "admin" }, aviso);
  }
  if (!previo && col === "citas") enviarPush({ doctorId: data.doctorId }, { titulo: "Nueva cita agendada", texto: `${data.paciente?.nombre} · ${data.fecha.split("-").reverse().join("/")} ${hora12(data.hora)}`, vista: "agenda", etiqueta: "cita-" + id });
  if (previo && col === "citas" && req.u.rol === "medico" && data.avisoTipo === "cambio" && (previo.fecha !== data.fecha || previo.hora !== data.hora)) enviarPush(await destinoRecepcion(data.doctorId), { titulo: "El médico cambió la hora de una cita", texto: `${data.paciente?.nombre} · ahora ${data.fecha.split("-").reverse().join("/")} ${hora12(data.hora)}. Avísale y mándale su ticket nuevo.`, vista: "panel" });
  if (previo && col === "citas" && previo.estado !== "cancelada" && data.estado === "cancelada" && req.u.rol === "medico") enviarPush(await destinoRecepcion(data.doctorId), { titulo: "Cita cancelada por el médico", texto: `${data.paciente?.nombre} · motivo: ${data.motivoCancelacion}`, vista: "panel" });
  if (!previo && col === "solicitudes") enviarPush({ rol: "admin" }, { titulo: "Solicitud de cambio de plan", texto: "Un médico quiere cambiar de plan.", vista: "planes" });
}));
app.delete("/api/docs/:col/:id", auth, envolver(async (req, res) => {
  const { col, id } = req.params;
  if (req.u.rol === "studio" || !COLECCIONES.includes(col)) return res.status(404).json({ error: "No encontrado." });
  const previo = await docGet(col, id); if (!previo) return res.json({ ok: true });
  if (!puedeBorrar(req.u, col, previo)) return res.status(403).json({ error: "No puedes eliminar esto." });
  if (col === "doctores") {
    const futuras = (await docsDe("citas", "doctorId", id)).filter(c => c.estado === "confirmada" && c.fecha >= new Date().toISOString().slice(0, 10));
    if (futuras.length) return res.status(409).json({ error: `Tiene ${futuras.length} citas próximas. Cancélalas o reagéndalas primero.` });
    // se borra todo lo del consultorio para no dejar datos sueltos: cuentas, avisos push, citas, pacientes, cobros y mensajes
    const cuentas = (await q(`SELECT id FROM usuarios WHERE doctor_id=$1`, [id])).rows.map(x => x.id);
    if (cuentas.length) await q(`DELETE FROM push_subs WHERE usuario_id = ANY($1)`, [cuentas]);
    await q(`DELETE FROM usuarios WHERE doctor_id=$1`, [id]);
    const r1 = await q(`DELETE FROM docs WHERE col IN ('citas','pacientes','cobros','solicitudes','pagos') AND data->>'doctorId'=$1`, [id]);
    const r2 = await q(`DELETE FROM docs WHERE col='mensajes' AND data->>'conv'=$1`, [id]);
    await bitacora(req.u.usuario, "Médico eliminado con su historial", `${previo.nombre} · ${cuentas.length} cuentas · ${r1.rowCount + r2.rowCount} registros`);
    cacheAcceso.clear();
  }
  await docDel(col, id, previo);
  res.json({ ok: true });
}));
/* La app anota acciones del usuario, pero no puede hacerse pasar por eventos que solo registra el servidor */
const ACCIONES_SERVIDOR = /^(inicio de sesi|intento de acceso|acceso |cambio de contrase|contrase.a restablecida|cuenta de m.dico creada|verificaci.n de ticket|folio temporal|paciente pas. a consulta|consulta finalizada|datos de prueba|m.dico eliminado con)/i;
const limiteBitacora = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, keyGenerator: req => req.headers.authorization || req.ip });
app.post("/api/bitacora", limiteBitacora, auth, envolver(async (req, res) => {
  const accion = limpiar(req.body?.accion, 120);
  if (!accion || ACCIONES_SERVIDOR.test(accion)) return res.status(400).json({ error: "Acción no válida." });
  await bitacora(req.u.usuario, accion, limpiar(req.body?.detalle, 300));
  res.json({ ok: true });
}));

/* ---------------- cuentas de médicos y de secretarias (solo Assistant) ---------------- */
app.post("/api/usuarios", auth, soloAdmin, envolver(async (req, res) => {
  const usuario = limpiar(req.body?.usuario, 32).toLowerCase(), password = String(req.body?.password || ""), doctorId = String(req.body?.doctorId || "");
  const rol = req.body?.rol === "recepcion" ? "recepcion" : "medico", nombre = limpiar(req.body?.nombre, 80);
  if (!USUARIO_RE.test(usuario)) return res.status(400).json({ error: "Usuario inválido: 4 a 32 caracteres (a-z, 0-9, . _ -)." });
  const v = validarPassword(password); if (v) return res.status(400).json({ error: "Contraseña temporal: " + v });
  if (!await docGet("doctores", doctorId)) return res.status(400).json({ error: "El médico no existe." });
  if ((await q(`SELECT 1 FROM usuarios WHERE usuario=$1`, [usuario])).rowCount) return res.status(409).json({ error: "Ese usuario ya existe." });
  if (rol === "medico" && (await q(`SELECT 1 FROM usuarios WHERE doctor_id=$1 AND rol='medico'`, [doctorId])).rowCount) return res.status(409).json({ error: "Ese médico ya tiene una cuenta." });
  if (rol === "recepcion") {
    if (!(await tieneRecepcionPropia(doctorId))) return res.status(400).json({ error: "Primero cambia al médico al plan Administración." });
    if (nombre.length < 3) return res.status(400).json({ error: "Escribe el nombre de la secretaria." });
    if ((await q(`SELECT count(*)::int n FROM usuarios WHERE doctor_id=$1 AND rol='recepcion'`, [doctorId])).rows[0].n >= 3) return res.status(409).json({ error: "El consultorio ya tiene 3 cuentas de recepción." });
  }
  await q(`INSERT INTO usuarios (id,usuario,rol,doctor_id,nombre,hash,debe_cambiar) VALUES ($1,$2,$3,$4,$5,$6,TRUE)`, ["usr-" + randHex(6), usuario, rol, doctorId, nombre || null, await bcrypt.hash(password, 12)]);
  await bitacora(req.u.usuario, rol === "medico" ? "Cuenta de médico creada" : "Cuenta de secretaria creada", `@${usuario}`); await tocar();
  res.json({ ok: true });
}));
app.post("/api/usuarios/:id/reset", auth, soloAdmin, envolver(async (req, res) => {
  const tmp = passwordTemporal();
  const r = await q(`UPDATE usuarios SET hash=$2, debe_cambiar=TRUE, intentos=0, bloqueo_hasta=NULL, sesion_ver=sesion_ver+1 WHERE id=$1 AND rol IN ('medico','recepcion','studio') RETURNING usuario`, [req.params.id, await bcrypt.hash(tmp, 12)]);
  if (!r.rowCount) return res.status(404).json({ error: "Cuenta no encontrada." });
  await bitacora(req.u.usuario, "Contraseña restablecida", `@${r.rows[0].usuario}`); await tocar();
  res.json({ usuario: r.rows[0].usuario, password: tmp });
}));
app.put("/api/usuarios/:id", auth, soloAdmin, envolver(async (req, res) => {
  const r = await q(`UPDATE usuarios SET activo=$2, sesion_ver=sesion_ver+1 WHERE id=$1 AND rol IN ('medico','recepcion','studio') RETURNING usuario, activo`, [req.params.id, !!req.body?.activo]);
  if (!r.rowCount) return res.status(404).json({ error: "Cuenta no encontrada." });
  await bitacora(req.u.usuario, r.rows[0].activo ? "Acceso reactivado" : "Acceso desactivado", `@${r.rows[0].usuario}`); await tocar();
  res.json({ ok: true });
}));

/* ---------------- administradores del sistema: perfil con foto y banner ---------------- */
const perfilAdmin = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, bio: u.bio || "", foto: u.foto || null, banner: u.banner || null, insignias: u.insignias || [], ultimoAcceso: u.ultimo_acceso, creado: u.creado });
app.get("/api/admins", auth, soloAdmin, envolver(async (req, res) => {
  const r = await q(`SELECT id,usuario,nombre,bio,foto,banner,insignias,ultimo_acceso,creado FROM usuarios WHERE rol='admin' AND activo ORDER BY creado`);
  res.json({ admins: r.rows.map(perfilAdmin) });
}));
const IMG_OK = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
app.put("/api/admins/yo", auth, soloAdmin, envolver(async (req, res) => {
  const b = req.body || {}, campos = [], vals = [req.u.id], cambios = [];
  const poner = (col, v, etiqueta) => { vals.push(v); campos.push(`${col}=$${vals.length}`); cambios.push(etiqueta); };
  if (b.nombre !== undefined) { const n = limpiar(b.nombre, 60); if (n.length < 3) return res.status(400).json({ error: "Escribe tu nombre (mínimo 3 letras)." }); poner("nombre", n, "nombre"); }
  if (b.bio !== undefined) poner("bio", limpiarTexto(b.bio, 160) || null, "descripción");
  for (const [k, max, et] of [["foto", 400_000, "foto de perfil"], ["banner", 1_500_000, "banner"]]) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === "") { poner(k, null, `quitó ${et}`); continue; }
    const v = String(b[k]);
    if (!IMG_OK.test(v)) return res.status(400).json({ error: "La imagen no es válida. Usa JPG, PNG o WEBP." });
    if (v.length > max) return res.status(413).json({ error: "La imagen es muy pesada." });
    poner(k, v, et);
  }
  if (!campos.length) return res.status(400).json({ error: "No hay cambios." });
  const r = (await q(`UPDATE usuarios SET ${campos.join(", ")} WHERE id=$1 AND rol='admin' RETURNING *`, vals)).rows[0];
  if (!r) return res.status(404).json({ error: "Cuenta no encontrada." });
  await bitacora(req.u.usuario, "Perfil actualizado", cambios.join(", "));
  res.json({ admin: perfilAdmin(r), usuario: publico(r) });
}));

/* ---------------- verificación de tickets ---------------- */
app.post("/api/verificar", auth, envolver(async (req, res) => {
  const t = String(req.body?.codigo || "").trim().slice(0, 800);
  let folio = t.toUpperCase(), token = null, frag = null, datos = null;
  if (t.startsWith("EC1.")) { const [, cuerpo, f] = t.split("."); try { datos = JSON.parse(Buffer.from(cuerpo.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); folio = datos.f; token = datos.t; frag = f; } catch { return res.json({ tipo: "bad", titulo: "Código no reconocido", texto: "Este QR no es un ticket de Enlace Clínico." }); } }
  else if (t.startsWith("ENLACE-CLINICO|")) [, folio, token, frag] = t.split("|");
  let temporal = null;
  if (/^T-[A-Z0-9]{6}$/i.test(folio || "")) {
    temporal = (await q(`SELECT data FROM docs WHERE col='citas' AND data->'folioTemporal'->>'codigo'=$1`, [String(folio).toUpperCase()])).rows[0]?.data || null;
    if (!temporal) return res.json({ tipo: "bad", titulo: "Folio temporal no encontrado", texto: "Revisa el código; los folios temporales empiezan con T-.", folio });
    if (new Date(temporal.folioTemporal.expira) < new Date()) return res.json({ tipo: "bad", titulo: "Folio temporal vencido", texto: "Los folios temporales duran 1 hora. Pide a la recepción uno nuevo.", folio });
  }
  const c = temporal || (await docsDe("citas", "folio", String(folio || "").toUpperCase()))[0];
  await bitacora(req.u.usuario, "Verificación de ticket", folio);
  if (!c) return res.json({ tipo: "bad", titulo: "Ticket no encontrado", texto: "No hay ninguna cita con ese folio. Puede ser falso o haberse reagendado.", folio });
  if (req.u.rol !== "admin" && c.doctorId !== req.u.doctorId) return res.json({ tipo: "bad", titulo: "Ticket de otro consultorio", texto: "Este ticket no corresponde a tus citas.", folio });
  const doc = await docGet("doctores", c.doctorId);
  const cita = { id: c.id, folio: c.folio, paciente: c.paciente?.nombre, medico: doc?.nombre, fecha: c.fecha, hora: c.hora, estado: c.estado, usado: !!c.usado, enConsulta: !!c.enConsulta };
  if (c.usado && !c.enConsulta && c.estado !== "atendida") return res.json({ tipo: "bad", titulo: "Ticket ya utilizado", texto: "Este ticket ya se usó para pasar a consulta.", cita });
  if (!igualSeguro(firmar(c), c.firma || "")) return res.json({ tipo: "bad", titulo: "Ticket alterado", texto: "Los datos de esta cita ya no coinciden con su firma original.", cita });
  if (!temporal && token && (!igualSeguro(token, c.token) || !String(c.firma).startsWith(frag || "-"))) return res.json({ tipo: "bad", titulo: "Código no válido", texto: "El QR no corresponde a este folio; puede ser una copia modificada o un ticket anterior a un reagendado.", cita });
  if (!temporal && datos && (datos.p !== c.paciente?.nombre || datos.d !== c.fecha || datos.h !== c.hora)) return res.json({ tipo: "bad", titulo: "Datos alterados", texto: "El nombre, la fecha o la hora del QR no coinciden con la cita registrada.", cita });
  if (c.estado === "cancelada") return res.json({ tipo: "bad", titulo: "Cita cancelada", texto: "El ticket es auténtico, pero esta cita fue cancelada.", cita });
  if (c.estado === "atendida") return res.json({ tipo: "bad", titulo: "Ticket ya utilizado", texto: "Esta cita ya fue atendida.", cita });
  const vence = temporal ? new Date(temporal.folioTemporal.expira).toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" }) : "";
  res.json({ tipo: "ok", titulo: "Ticket auténtico", texto: temporal ? `Folio temporal válido hasta las ${vence}.` : token ? "La firma del código coincide con la cita registrada." : "Verificado por folio.", cita });
}));

/* ---------------- notificaciones push ---------------- */
app.get("/api/push/clave", auth, (req, res) => res.json({ clave: clavePublica() }));
app.post("/api/push/suscribir", auth, envolver(async (req, res) => {
  const sub = req.body?.suscripcion;
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh) return res.status(400).json({ error: "Suscripción no válida." });
  await q(`INSERT INTO push_subs (endpoint, usuario_id, data) VALUES ($1,$2,$3) ON CONFLICT (endpoint) DO UPDATE SET usuario_id=EXCLUDED.usuario_id, data=EXCLUDED.data`, [sub.endpoint, req.u.id, sub]);
  res.json({ ok: true });
}));
app.post("/api/push/baja", auth, envolver(async (req, res) => { await q(`DELETE FROM push_subs WHERE endpoint=$1 AND usuario_id=$2`, [String(req.body?.endpoint || ""), req.u.id]); res.json({ ok: true }); }));
app.post("/api/push/prueba", auth, envolver(async (req, res) => { await enviarPush({ usuarioIds: [req.u.id] }, { titulo: "Notificaciones activadas", texto: "Así te avisaremos de citas y mensajes nuevos." }); res.json({ ok: true }); }));

/* ---------------- consulta (solo el médico de la cita) ---------------- */
app.post("/api/citas/:id/consulta", auth, envolver(async (req, res) => {
  const c = await docGet("citas", req.params.id);
  if (!c || req.u.rol !== "medico" || c.doctorId !== req.u.doctorId) return res.status(403).json({ error: "Esta cita no pertenece a tu consultorio." });
  const accion = req.body?.accion;
  if (accion === "iniciar") {
    if (c.estado !== "confirmada") return res.status(409).json({ error: c.estado === "atendida" ? "Esta cita ya fue atendida." : "Esta cita está cancelada." });
    if (c.usado && !c.enConsulta) return res.status(409).json({ error: "Este ticket ya fue utilizado." });
    Object.assign(c, { usado: true, enConsulta: true, consultaInicio: c.consultaInicio || new Date().toISOString() });
  } else if (accion === "finalizar") {
    if (!c.enConsulta) return res.status(409).json({ error: "Primero pasa al paciente a consulta." });
    const resumen = limpiarTexto(req.body?.resumen, 3000), receta = limpiarTexto(req.body?.receta, 3000);
    if (resumen.length < 5) return res.status(400).json({ error: "Escribe el resumen de la consulta." });
    Object.assign(c, { estado: "atendida", enConsulta: false, consulta: { resumen, receta, fecha: new Date().toISOString(), medico: req.u.usuario }, recetaPendiente: true });
    enviarPush(await destinoRecepcion(c.doctorId), { titulo: "Consulta terminada", texto: `Receta de ${c.paciente?.nombre} lista para enviar.`, vista: "panel" });
  } else return res.status(400).json({ error: "Acción no válida." });
  await docPut("citas", c.id, c);
  await bitacora(req.u.usuario, accion === "iniciar" ? "Paciente pasó a consulta" : "Consulta finalizada", `${c.folio} · ${c.paciente?.nombre}`);
  res.json({ data: c });
}));

/* ---------------- folio temporal (1 hora) ---------------- */
app.post("/api/citas/:id/folio-temporal", auth, envolver(async (req, res) => {
  const c = await docGet("citas", req.params.id);
  if (!c) return res.status(404).json({ error: "Cita no encontrada." });
  if (req.u.rol !== "admin" && !(req.u.rol === "recepcion" && c.doctorId === req.u.doctorId)) return res.status(403).json({ error: "Solo la recepción puede hacer esto." });
  if (c.estado !== "confirmada" || c.usado) return res.status(409).json({ error: "Solo se genera para citas confirmadas que aún no pasan a consulta." });
  c.folioTemporal = { codigo: "T-" + aleatorio(6), expira: new Date(Date.now() + 3600_000).toISOString() };
  await docPut("citas", c.id, c);
  await bitacora(req.u.usuario, "Folio temporal generado", `${c.folio} -> ${c.folioTemporal.codigo}`);
  res.json({ data: c });
}));

/* ---------------- sala de espera pública (sin login) ---------------- */
const limiteSala = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: true, legacyHeaders: false });
app.get("/api/sala/:clave", limiteSala, envolver(async (req, res) => {
  const clave = String(req.params.clave).slice(0, 40);
  const doc = /^[a-f0-9]{24}$/.test(clave) ? (await docsDe("doctores", "salaToken", clave))[0] : null;   // solo con el código del enlace, no con el id del médico
  if (!doc) return res.status(404).json({ error: "Sala no encontrada." });
  const citas = (await docsDe("citas", "doctorId", doc.id)).filter(c => c.fecha === hoy()).sort((a, b) => a.hora.localeCompare(b.hora));
  const ini = n => String(n || "").split(/\s+/).filter(Boolean).slice(0, 3).map(x => x[0].toUpperCase() + ".").join("");
  const turnos = citas.map((c, i) => ({ turno: String(i + 1).padStart(2, "0"), iniciales: ini(c.paciente?.nombre), hora: c.hora,
    estado: c.estado === "cancelada" ? "cancelado" : c.estado === "atendida" ? "atendido" : c.enConsulta ? "consulta" : "espera" }));
  res.set("Cache-Control", "no-store");
  res.json({ medico: { nombre: doc.nombre, especialidad: doc.especialidad, consultorio: doc.consultorio, foto: doc.foto || null }, fecha: hoy(), turnos });
}));

/* ---------------- bot de WhatsApp (n8n + Evolution API) ---------------- */
await registrarBot(app, { envolver, enFila, enviarPush, destinoRecepcion });
registrarMenu(app, { auth, soloAdmin, envolver, bitacora, q, firmarToken, publico });

/* ---------------- giro Studio: panel y bot de WhatsApp ---------------- */
registrarStudio(app, { auth, envolver, enFila, enviarPush, limpiarAcceso: () => cacheAcceso.clear() });
registrarSuscripcionAdmin(app, { auth, envolver });   // Assistant: precio y cobros de la suscripción «rutina propia» (cobro de la plataforma)
await registrarBotStudio(app, { envolver, enFila, enviarPush, origenes: ORIGENES, apiPublica: process.env.PUBLIC_API_URL || "" });
/* El portal tiene su propio tope: en el wifi de un studio muchos socios salen con la misma IP y no deben gastar los intentos del personal.
   Contra adivinar contraseñas o números de socio ya hay bloqueos por cuenta y por socio dentro del portal. */
const limiteSocios = rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, message: { error: "Demasiados intentos. Espera unos minutos." } });
await registrarPortalSocios(app, { envolver, enFila, enviarPush, limiteLogin: limiteSocios, origenes: ORIGENES, apiPublica: process.env.PUBLIC_API_URL || "" });

/* ---------------- datos de prueba ---------------- */


app.use((req, res) => res.status(404).json({ error: "No encontrado." }));

const PUERTO = process.env.PORT || 4600;
await crearEsquema();
if (!(await q(`SELECT 1 FROM usuarios LIMIT 1`)).rowCount) { console.log("Base vacía: cargando datos de prueba"); await sembrar(); }
if (!(await docGet("config", "general"))) await docPut("config", "general", { id: "general", banco: { banco: "BBVA México", titular: "Assistant Servicios de Recepción, S.A.S. de C.V.", clabe: "012180001234567891", cuenta: "0123456789", tarjeta: "4152 3138 0000 0000", concepto: "Mensualidad y tu nombre" } });
if (!(await docGet("planes", PLAN_ADMINISTRACION.id))) await docPut("planes", PLAN_ADMINISTRACION.id, PLAN_ADMINISTRACION);
await asegurarPlanesStudio();
await numerarSocios();
await asegurarSlugs();
for (const d of await docsDe("doctores")) if (!d.salaToken) await docPut("doctores", d.id, { ...d, salaToken: randHex(12) });
await iniciarPush();
iniciarAvisos();
app.listen(PUERTO, () => console.log(`Enlace Clínico API en el puerto ${PUERTO}`));
