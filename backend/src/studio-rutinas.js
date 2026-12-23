/* Rutinas de gimnasio: el gym arma rutinas (días y ejercicios) y el socio las lleva desde el portal:
   perfil, rutina del día, registro de series y pesos, medidas del cuerpo y su progreso.
   Tres tipos de rutina (campo `acceso`):
   - "todos"    incluida con la membresía: la ve todo socio con membresía vigente.
   - "asignada" solo la ve quien el gym eligió (rutina personalizada).
   - "premium"  con precio: se compra con tarjeta desde el portal o en recepción. Cada rutina premium tiene
                su paquete (id pq-<rutina>, con `rutinaId`) para reutilizar el cobro de Mercado Pago, las ventas y las anulaciones.
                Quien la compra la tiene mientras dure la vigencia de esa compra.
   Colecciones: st_rutinas (plantillas), st_perfiles (una por socio: objetivo, asignadas, rutina activa) y st_progreso
   (sesiones entrenadas y medidas). Todo es del studio (studioId) y se borra con él. */
import { docGet, docPut, docDel, docsDe, bitacora } from "./db.js";
import { Rechazo } from "./rules.js";
import { limpiar, limpiarTexto, randHex, hoy, addDays } from "./util.js";
import * as R from "./studio-reglas.js";
import * as P from "./studio-planes.js";
import { ofertaPropia, suscripcionesDe, conSuscripciones } from "./studio-suscripcion.js";

const no =(msg, status = 400) => { throw new Rechazo(msg, status); };
const ahora = () => new Date().toISOString();
const entero = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const decimal = (v, min, max) => { const n = Number(String(v ?? "").replace(",", ".")); return v !== "" && v != null && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null; };
/* posición válida dentro de una lista (o -1): no se «arregla» un número fuera de rango */
const posicion = (v, largo) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n < largo ? n : -1; };
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
export const NIVELES = ["principiante", "intermedio", "avanzado"];
export const ACCESOS = ["todos", "asignada", "premium"];
const MAX_DIAS = 7, MAX_EJERCICIOS = 15;
const ID_RE = /^[A-Za-z0-9_-]{3,40}$/;
/* Grupos musculares (sirven para sustituir un ejercicio por otro del mismo músculo y para armar una rutina libre) */
export const MUSCULOS = ["pecho", "espalda", "hombro", "posterior", "biceps", "triceps", "cuadriceps", "femoral", "gluteo", "abductor", "pantorrilla", "abdomen"];
/* Clave estable de un ejercicio para sus preferencias (unidad, nota, descanso): sin acentos ni mayúsculas */
export const claveEj = v => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
const e1rm = (kg, reps) => (Number(kg) || 0) * (1 + (Number(reps) || 0) / 30);

/* ---------- personalidad del socio ----------
   Cada socio se arma su perfil dentro del portal: apodo, avatar, personalidad (cómo entrena), su color y una frase.
   Solo se guardan claves de estas listas (el dibujo de cada una vive en el portal), nunca texto libre salvo apodo y frase. */
export const AVATARES = ["leon", "lobo", "aguila", "toro", "tigre", "fenix", "tiburon", "dragon", "oso", "gorila", "rayo", "corona"];
export const PERSONALIDADES = ["bestia", "constante", "estratega", "competidor", "zen", "madrugador", "nocturno", "social"];
export const COLORES_SOCIO = ["#E5484D", "#F76B15", "#F5A524", "#30A46C", "#12A594", "#0090FF", "#6E56CF", "#E93D82"];

/* ---------- dos formas de llevar una rutina ----------
   personalizado: el socio paga en el gimnasio y el entrenador le arma una rutina solo para él (rutinas con `paraSocioId`).
   propia:        el socio paga una suscripción en la app y arma sus propias rutinas (rutinas con `duenoSocioId`).
   Cada servicio vive como un paquete (pq-svc-<tipo>, con `rutinaId` marcador) para reutilizar la venta en recepción, el cobro con
   tarjeta y las anulaciones; el marcador además evita que cuente como membresía. */
export const SERVICIOS = {
  personalizado: { nombre: "Entrenamiento personalizado", marca: "svc-personalizado" },
  propia: { nombre: "Mi rutina propia", marca: "svc-propia" },
};
export const paqueteServicio = (tipo, studioId) => `pq-svc-${tipo}-${studioId}`;   // el id lleva el studio: cada gimnasio tiene los suyos
const MAX_PROPIAS = 6, MAX_PERSONALES = 10;

/* ---------------- reglas de la rutina ---------------- */
function limpiarDias(v) {
  const si = x => x === true || x === 1 || x === "1" || x === "true";
  const dias = (Array.isArray(v) ? v : []).slice(0, MAX_DIAS).map((d, i) => ({
    nombre: limpiar(d?.nombre, 40) || `Día ${i + 1}`,
    /* día de la semana en que toca (0 = domingo … 6 = sábado); sin él, los días van en rotación */
    semana: d?.semana !== "" && d?.semana != null && Number.isInteger(Number(d.semana)) && Number(d.semana) >= 0 && Number(d.semana) <= 6 ? Number(d.semana) : null,
    cardio: limpiar(d?.cardio, 60),
    ejercicios: (Array.isArray(d?.ejercicios) ? d.ejercicios : []).slice(0, MAX_EJERCICIOS).map(e => ({
      nombre: limpiar(e?.nombre, 60),
      series: entero(e?.series, 1, 10, 3),
      reps: limpiar(e?.reps, 12) || "10",
      descanso: entero(e?.descanso, 0, 600, 60),
      nota: limpiar(e?.nota, 120),
      inc: decimal(e?.inc, 0, 20) ?? 2.5,                       // cuántos kilos sube cuando completa todas las series
      musculo: MUSCULOS.includes(e?.musculo) ? e.musculo : "",
      base: si(e?.base),                                          // ejercicio básico (pesado)
      tiempo: si(e?.tiempo),                                      // se mide en segundos, no en repeticiones
    })).filter(e => e.nombre),
  })).filter(d => d.ejercicios.length);
  if (!dias.length) no("Agrega al menos un día con un ejercicio.");
  return dias;
}

/* `privada` (solo lo manda el servidor): { acceso, paraSocioId } o { acceso: "propia", duenoSocioId } */
export function reglaRutina(previo, nuevo, id, studioId, privada = null) {
  if (previo && previo.studioId !== studioId) no("Esa rutina no es de tu studio.", 403);
  if (previo?.duenoSocioId && !privada) no("Esa rutina es privada del socio.", 403);
  const r = {
    ...(previo || { creado: ahora() }), id, studioId,
    nombre: limpiar(nuevo.nombre, 60), objetivo: limpiar(nuevo.objetivo, 60), descripcion: limpiarTexto(nuevo.descripcion, 400),
    nivel: NIVELES.includes(nuevo.nivel) ? nuevo.nivel : "principiante",
    acceso: ACCESOS.includes(nuevo.acceso) ? nuevo.acceso : "todos",
    dias: limpiarDias(nuevo.dias), activa: nuevo.activa !== false,
  };
  /* mesociclo de 5 semanas (RIR 3 → 0-1 y descarga): opcional, arranca en la fecha que diga la rutina */
  r.mesociclo = nuevo.mesociclo === true || nuevo.mesociclo === "1";
  r.mesoInicio = FECHA_RE.test(String(nuevo.mesoInicio || "")) ? nuevo.mesoInicio : (previo?.mesoInicio || hoy());
  if (privada) Object.assign(r, privada);
  else if (previo?.paraSocioId) r.acceso = "asignada";
  if (r.nombre.length < 3) no("Escribe el nombre de la rutina.");
  r.precio = Math.round(Math.max(0, Number(nuevo.precio) || 0) * 100) / 100;
  r.vigenciaDias = entero(nuevo.vigenciaDias, 1, 730, 90);
  if (r.acceso === "premium" && !(r.precio > 0)) no("Una rutina de pago necesita su precio.");
  if (r.acceso !== "premium") r.precio = 0;
  r.actualizado = ahora();
  return r;
}

/* La rutina premium vive también como paquete: así el cobro, la venta en recepción y las anulaciones ya funcionan. */
export const paqueteDe = rutinaId => "pq-" + rutinaId;
/* El id del paquete sale del id de la rutina (que elige el gimnasio): se comprueba que el paquete sea de esta rutina y de este studio antes de tocarlo. */
async function revisarPaquete(r) {
  const previo = await docGet("st_paquetes", paqueteDe(r.id));
  if (previo && (previo.studioId !== r.studioId || previo.rutinaId !== r.id)) no("Ese identificador no está disponible.", 403);
  return previo;
}
async function sincronizarPaquete(r) {
  const id = paqueteDe(r.id), previo = await revisarPaquete(r);
  if (r.acceso !== "premium") {
    if (previo && previo.activo !== false) await docPut("st_paquetes", id, { ...previo, activo: false });
    return;
  }
  await docPut("st_paquetes", id, { ...(previo || {}), id, studioId: r.studioId, nombre: r.nombre, clases: 0, dias: [], vigenciaDias: r.vigenciaDias, precio: r.precio, activo: r.activa !== false, rutinaId: r.id });
}

/* ---------------- acceso del socio ---------------- */
/* ¿Tiene membresía vigente? Las compras de rutinas no cuentan como membresía. */
export const membresiaVigente = (socioId, compras, t = hoy()) => compras.some(c => c.socioId === socioId && !c.rutinaId && !c.anulada && c.inicio <= t && c.vence >= t);
const compraVigente = (socioId, rutinaId, compras, t) => compras.filter(c => c.socioId === socioId && c.rutinaId === rutinaId && !c.anulada && c.inicio <= t && c.vence >= t).sort((a, b) => b.vence.localeCompare(a.vence))[0];

/* ¿Tiene vigente ese servicio (suscripción de rutina propia o entrenamiento personalizado)? */
export const servicioVigente = (socioId, tipo, compras, t = hoy()) => !!compraVigente(socioId, SERVICIOS[tipo].marca, compras, t);

/* → "personal" (armada por el gym solo para él), "propia" (la armó él con su suscripción), "gym" (asignada por el gym),
   "incluida", "comprada" o null si no la puede ver. Las rutinas privadas nunca las ve otro socio. */
export function origenAcceso(rutina, perfil, socioId, compras, t = hoy()) {
  if (!rutina || rutina.activa === false) return null;
  if (rutina.duenoSocioId) return rutina.duenoSocioId === socioId && servicioVigente(socioId, "propia", compras, t) ? "propia" : null;
  if (rutina.paraSocioId) return rutina.paraSocioId === socioId ? "personal" : null;
  const asignada = (perfil?.asignadas || []).some(a => a.rutinaId === rutina.id);
  if (asignada) return "gym";
  if (rutina.acceso === "todos" && membresiaVigente(socioId, compras, t)) return "incluida";
  if (rutina.acceso === "premium" && compraVigente(socioId, rutina.id, compras, t)) return "comprada";
  return null;
}

const perfilVacio = (studioId, socioId) => ({ id: socioId, studioId, socioId, objetivo: "", estatura: null, nivel: "", notas: "", activa: null, asignadas: [], unidades: {}, notasEj: {}, descansos: {}, apodo: "", avatar: "", personalidad: "", color: "", lema: "" });
const perfilDe = async (studioId, socioId) => { const p = await docGet("st_perfiles", socioId); return p && p.studioId === studioId ? p : perfilVacio(studioId, socioId); };
const publicaYo = p => ({ apodo: p.apodo || "", avatar: p.avatar || "", personalidad: p.personalidad || "", color: p.color || "", lema: p.lema || "" });
/* Cómo se ve el socio en su portal (sirve aunque el plan del gimnasio no tenga rutinas) */
export const personalizacionDe = async (studio, socioId) => publicaYo(await perfilDe(studio.id, socioId));

const volumenDe = ejercicios => Math.round(ejercicios.reduce((v, e) => e.tiempo ? v : v + e.series.reduce((a, x) => a + (x.kg || 0) * x.reps, 0), 0));
const publicaSesion = s => ({ id: s.id, fecha: s.fecha, rutinaId: s.rutinaId, rutina: s.rutina, dia: s.dia, ejercicios: s.ejercicios, nota: s.nota || "",
  inicio: s.inicio || null, fin: s.fin || null, dur: s.dur || null, cardio: !!s.cardio, vol: volumenDe(s.ejercicios) });
const publicaMedida = m => ({ id: m.id, fecha: m.fecha, peso: m.peso ?? null, grasa: m.grasa ?? null, cintura: m.cintura ?? null, nota: m.nota || "" });
const porFechaDesc = (a, b) => (b.fecha + (b.creado || "")).localeCompare(a.fecha + (a.creado || ""));

async function progresoDe(studioId, socioId) {
  const todo = (await docsDe("st_progreso", "socioId", socioId)).filter(x => x.studioId === studioId).sort(porFechaDesc);
  return { sesiones: todo.filter(x => x.tipo === "sesion"), medidas: todo.filter(x => x.tipo === "medida") };
}

/* Su constancia: días distintos en que vino o entrenó (una entrada en recepción o una sesión anotada) y semanas seguidas.
   La racha no se pierde mientras la semana en curso siga abierta: cuenta hacia atrás desde esta semana, o desde la anterior si aún no ha venido. */
const lunesDe = f => addDays(f, -((new Date(`${f}T12:00:00`).getDay() + 6) % 7));
export function constancia(fechas, t = hoy()) {
  const dias = [...new Set(fechas)].sort(), semanas = new Set(dias.map(lunesDe));
  let w = lunesDe(t), racha = 0;
  if (!semanas.has(w)) w = addDays(w, -7);
  while (semanas.has(w)) { racha++; w = addDays(w, -7); }
  return { mes: dias.filter(f => f.slice(0, 7) === t.slice(0, 7)).length, total: dias.length, semanas: racha };
}
export async function actividadSocio(studio, socioId, entradas) {
  const { sesiones } = await progresoDe(studio.id, socioId);
  return constancia([...entradas.map(e => e.fecha), ...sesiones.map(s => s.fecha)]);
}

/* Lo que ve el socio en el portal */
export async function rutinasDelSocio(studio, socio, comprasGym) {
  const t = hoy(), [perfil, rutinas, paquetes, { sesiones, medidas }, subs, oferta] = await Promise.all([
    perfilDe(studio.id, socio.id), docsDe("st_rutinas", "studioId", studio.id), docsDe("st_paquetes", "studioId", studio.id), progresoDe(studio.id, socio.id),
    suscripcionesDe(studio.id), ofertaPropia()]);
  const compras = conSuscripciones(comprasGym, subs);   // la suscripción de rutina propia es de la plataforma: da acceso, pero no es una compra del gimnasio
  const mias = [], tienda = [], propias = [];
  for (const r of rutinas.sort((a, b) => a.nombre.localeCompare(b.nombre))) {
    if (r.duenoSocioId === socio.id) propias.push({ id: r.id, nombre: r.nombre, objetivo: r.objetivo, nivel: r.nivel, descripcion: r.descripcion, dias: r.dias, mesociclo: !!r.mesociclo, mesoInicio: r.mesoInicio || null });
    const origen = origenAcceso(r, perfil, socio.id, compras, t);
    if (origen) {
      const c = origen === "comprada" ? compraVigente(socio.id, r.id, compras, t) : null;
      mias.push({ id: r.id, nombre: r.nombre, objetivo: r.objetivo, nivel: r.nivel, descripcion: r.descripcion, dias: r.dias, mesociclo: !!r.mesociclo, mesoInicio: r.mesoInicio || null, origen, vence: c?.vence || null, nota: (perfil.asignadas.find(a => a.rutinaId === r.id) || {}).nota || "" });
    } else if (r.acceso === "premium" && r.activa !== false) {
      const p = paquetes.find(x => x.id === paqueteDe(r.id));
      if (p && p.activo !== false && p.precio > 0) tienda.push({ id: r.id, paqueteId: p.id, nombre: r.nombre, objetivo: r.objetivo, nivel: r.nivel, descripcion: r.descripcion, nDias: r.dias.length, nEjercicios: r.dias.reduce((n, d) => n + d.ejercicios.length, 0), diasNombres: r.dias.map(d => d.nombre), precio: p.precio, vigenciaDias: p.vigenciaDias });
    }
  }
  const lunes = addDays(t, -((new Date(`${t}T12:00:00`).getDay() + 6) % 7));
  /* Los dos servicios: se muestran si el gimnasio los tiene a la venta o si el socio aún tiene uno vigente */
  const servicios = {};
  for (const [tipo, def] of Object.entries(SERVICIOS)) {
    const c = compraVigente(socio.id, def.marca, compras, t);
    if (tipo === "propia") {
      /* se paga en la app y el cobro es de la plataforma: el precio y los días los pone Assistant, no el gimnasio */
      const venta = oferta.activo && oferta.precio > 0;
      servicios[tipo] = venta || c ? { paqueteId: null, nombre: oferta.nombre, descripcion: oferta.descripcion, precio: oferta.precio, vigenciaDias: oferta.vigenciaDias, aLaVenta: venta, disponible: oferta.disponible, plataforma: true, vence: c?.vence || null } : null;
      continue;
    }
    const p = paquetes.find(x => x.id === paqueteServicio(tipo, studio.id)), venta = !!p && p.activo !== false && p.precio > 0;
    servicios[tipo] = venta || c ? { paqueteId: p?.id || null, nombre: p?.nombre || def.nombre, descripcion: p?.descripcion || "", precio: p?.precio || 0, vigenciaDias: p?.vigenciaDias || 30, aLaVenta: venta, vence: c?.vence || null } : null;
  }
  return {
    perfil: { objetivo: perfil.objetivo, estatura: perfil.estatura, nivel: perfil.nivel, notas: perfil.notas },
    prefs: { unidades: perfil.unidades || {}, notas: perfil.notasEj || {}, descansos: perfil.descansos || {} },
    activaId: mias.some(m => m.id === perfil.activa) ? perfil.activa : (mias[0]?.id || null),
    membresia: membresiaVigente(socio.id, compras, t),
    mias, tienda, servicios, propias, maxPropias: MAX_PROPIAS,
    sesiones: sesiones.slice(0, 60).map(publicaSesion),
    medidas: medidas.slice(0, 40).map(publicaMedida),
    resumen: { semana: sesiones.filter(s => s.fecha >= lunes).length, mes: sesiones.filter(s => s.fecha.slice(0, 7) === t.slice(0, 7)).length, total: sesiones.length },
  };
}

/* ---------------- portal: rutas del socio ---------------- */
export function registrarRutinasPortal(app, { autSocio, envolver, enFila, avisarStudio }) {
  const soloGym = async (req, res, next) => {
    try {
      if (!R.esGimnasio(req.studio)) return res.status(409).json({ error: "Las rutinas son solo para gimnasios." });
      /* El portal ya exige el módulo «portal». Rutinas del gimnasio y suscripción propia no dependen del módulo «rutinas»:
         con su suscripción (que cobra la plataforma) el socio lleva su rutina en cualquier gimnasio con portal. */
      next();
    } catch (e) { next(e); }
  };
  const soloGimnasio = (req, res, next) => R.esGimnasio(req.studio) ? next() : res.status(409).json({ error: "Esto es solo para gimnasios." });
  const aut = [autSocio, soloGym];
  const comprasDe = async studioId => conSuscripciones(await docsDe("st_compras", "studioId", studioId), await suscripcionesDe(studioId));

  app.post("/api/socio/perfil", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    const p = await enFila(`studio:${studio.id}`, async () => {
      const previo = await perfilDe(studio.id, cuenta.socio_id);
      const nuevo = { ...previo, objetivo: limpiar(b.objetivo, 80), nivel: NIVELES.includes(b.nivel) ? b.nivel : "", notas: limpiarTexto(b.notas, 300),
        estatura: null };
      if (b.estatura !== "" && b.estatura != null) {
        const n = Number(b.estatura);
        if (!Number.isFinite(n) || n < 100 || n > 250) no("La estatura va en centímetros (100 a 250).");
        nuevo.estatura = Math.round(n);
      }
      await docPut("st_perfiles", nuevo.id, nuevo);
      return nuevo;
    });
    res.json({ perfil: { objetivo: p.objetivo, estatura: p.estatura, nivel: p.nivel, notas: p.notas } });
  }));

  /* Personalizar el perfil: avatar, apodo, personalidad, color y frase. Sirve en cualquier plan de gimnasio con portal. */
  app.post("/api/socio/personalizar", autSocio, soloGimnasio, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    const elegir = (v, lista) => lista.includes(v) ? v : "";
    const p = await enFila(`studio:${studio.id}`, async () => {
      const previo = await perfilDe(studio.id, cuenta.socio_id);
      const nuevo = { ...previo, apodo: limpiar(b.apodo, 20), avatar: elegir(b.avatar, AVATARES), personalidad: elegir(b.personalidad, PERSONALIDADES),
        color: elegir(String(b.color || "").toUpperCase(), COLORES_SOCIO), lema: limpiar(b.lema, 60) };
      await docPut("st_perfiles", nuevo.id, nuevo);
      return nuevo;
    });
    res.json({ yo: publicaYo(p) });
  }));

  /* Rutinas propias: con la suscripción vigente, el socio arma las suyas (hasta MAX_PROPIAS). Nadie más las ve. */
  app.put("/api/socio/mis-rutinas/:id", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, id = String(req.params.id);
    if (!ID_RE.test(id)) no("No encontrado.", 404);
    const r = await enFila(`studio:${studio.id}`, async () => {
      if (!servicioVigente(cuenta.socio_id, "propia", await comprasDe(studio.id))) no("Para armar tus rutinas necesitas tu suscripción de rutina propia vigente.", 403);
      const previo = await docGet("st_rutinas", id);
      if (previo && (previo.studioId !== studio.id || previo.duenoSocioId !== cuenta.socio_id)) no("Esa rutina no es tuya.", 403);
      if (!previo && (await docsDe("st_rutinas", "studioId", studio.id)).filter(x => x.duenoSocioId === cuenta.socio_id).length >= MAX_PROPIAS) no(`Puedes tener hasta ${MAX_PROPIAS} rutinas propias. Borra una para armar otra.`, 409);
      const nueva = reglaRutina(previo, req.body?.data || {}, id, studio.id, { acceso: "propia", duenoSocioId: cuenta.socio_id });
      nueva.precio = 0; nueva.activa = true;
      await docPut("st_rutinas", id, nueva);
      return nueva;
    });
    res.json({ id: r.id });
  }));

  app.delete("/api/socio/mis-rutinas/:id", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, id = String(req.params.id);
    await enFila(`studio:${studio.id}`, async () => {
      const r = await docGet("st_rutinas", id);
      if (!r) return;
      if (r.studioId !== studio.id || r.duenoSocioId !== cuenta.socio_id) no("Esa rutina no es tuya.", 403);
      const perfil = await perfilDe(studio.id, cuenta.socio_id);
      if (perfil.activa === id) await docPut("st_perfiles", perfil.id, { ...perfil, activa: null });
      await docDel("st_rutinas", id, r);
    });
    res.json({ ok: true });
  }));

  app.post("/api/socio/rutina/activar", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, rutinaId = String((req.body || {}).rutinaId || "");
    await enFila(`studio:${studio.id}`, async () => {
      const [perfil, compras] = [await perfilDe(studio.id, cuenta.socio_id), await comprasDe(studio.id)];
      const r = await docGet("st_rutinas", rutinaId);
      if (!r || r.studioId !== studio.id || !origenAcceso(r, perfil, cuenta.socio_id, compras)) no("Esa rutina no está disponible para ti.", 403);
      await docPut("st_perfiles", perfil.id, { ...perfil, activa: r.id });
    });
    res.json({ ok: true });
  }));

  /* Una sesión entrenada. Cada ejercicio viene por su posición en el día de la rutina (`i`) o con nombre propio
     (uno que cambió por otro, `sub` = el que sustituyó, o uno que agregó ese día). Los récords se calculan aquí con el historial del socio:
     una serie es récord si su 1RM estimado (kg × (1 + reps/30)) supera todo lo que ese ejercicio llevaba. */
  app.post("/api/socio/progreso/sesion", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {}, t = hoy();
    const [perfil, compras, r] = [await perfilDe(studio.id, cuenta.socio_id), await comprasDe(studio.id), await docGet("st_rutinas", String(b.rutinaId || ""))];
    if (!r || r.studioId !== studio.id || !origenAcceso(r, perfil, cuenta.socio_id, compras)) no("Esa rutina no está disponible para ti.", 403);
    const dia = r.dias[posicion(b.dia, r.dias.length)]; if (!dia) no("Ese día no existe en la rutina.");
    const fecha = FECHA_RE.test(String(b.fecha || "")) ? b.fecha : t;
    if (fecha > t || fecha < addDays(t, -7)) no("Solo puedes anotar entrenamientos de los últimos 7 días.");
    const previas = (await docsDe("st_progreso", "socioId", cuenta.socio_id)).filter(x => x.studioId === studio.id && x.tipo === "sesion");
    const mejor = new Map();
    for (const p of previas) for (const e of p.ejercicios) if (!e.tiempo) for (const x of e.series) if (x.kg > 0) { const k = claveEj(e.nombre); mejor.set(k, Math.max(mejor.get(k) || 0, e1rm(x.kg, x.reps))); }
    const ejercicios = [], prs = [];
    for (const x of (Array.isArray(b.ejercicios) ? b.ejercicios : []).slice(0, MAX_EJERCICIOS + 5)) {
      const orig = dia.ejercicios[posicion(x?.i, dia.ejercicios.length)], nombre = limpiar(x?.nombre, 60) || orig?.nombre || ""; if (!nombre) continue;
      const tiempo = x?.nombre ? x?.tiempo === true : !!orig?.tiempo;
      const series = (Array.isArray(x.series) ? x.series : []).slice(0, 15).map(s => ({ reps: entero(s?.reps, 0, tiempo ? 3600 : 500, 0), kg: decimal(s?.kg ?? 0, 0, 1000) ?? 0 })).filter(s => s.reps > 0);
      if (!series.length) continue;
      const e = { nombre, series }; if (tiempo) e.tiempo = true; if (x?.sub) e.sub = limpiar(x.sub, 60);
      if (!tiempo) {
        const k = claveEj(nombre), antes = mejor.get(k) || 0, cargadas = series.filter(s => s.kg > 0), top = cargadas.sort((a, c) => e1rm(c.kg, c.reps) - e1rm(a.kg, a.reps))[0];
        if (top && antes && e1rm(top.kg, top.reps) > antes + 1e-9) { top.pr = true; prs.push({ nombre, kg: top.kg, reps: top.reps }); }
        if (top) mejor.set(k, Math.max(antes, e1rm(top.kg, top.reps)));
      }
      ejercicios.push(e);
    }
    if (!ejercicios.length) no("Anota al menos una serie con sus repeticiones.");
    const hechasHoy = previas.filter(x => x.fecha === fecha).length;
    if (hechasHoy >= 6) no("Ya anotaste varias sesiones ese día.", 429);
    /* duración: solo si vienen horas creíbles (modo entreno); una sesión anotada a mano no lleva */
    const inicio = Number(b.inicio), fin = Number(b.fin), ya = Date.now();
    const horasOk = Number.isFinite(inicio) && Number.isFinite(fin) && fin > inicio && fin <= ya + 120000 && inicio >= ya - 12 * 3600e3 && fin - inicio <= 8 * 3600e3;
    const s = { id: "pro-" + randHex(6), studioId: studio.id, socioId: cuenta.socio_id, tipo: "sesion", fecha, rutinaId: r.id, rutina: r.nombre, dia: limpiar(b.titulo, 60) || dia.nombre, ejercicios, nota: limpiar(b.nota, 160), creado: ahora(),
      ...(horasOk ? { inicio: Math.round(inicio), fin: Math.round(fin), dur: Math.max(1, Math.round((fin - inicio) / 60000)) } : {}), cardio: b.cardio === true };
    await docPut("st_progreso", s.id, s);
    res.json({ sesion: publicaSesion(s), prs });
  }));

  /* Preferencias por ejercicio: unidad (kg o lb), nota personal y descanso. Una por llamada; las claves salen del nombre del ejercicio. */
  app.post("/api/socio/preferencias", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {}, k = claveEj(b.clave);
    if (!k) no("Falta el ejercicio.");
    const campo = { unidad: "unidades", nota: "notasEj", descanso: "descansos" }[b.tipo]; if (!campo) no("Esa preferencia no existe.");
    const p = await enFila(`studio:${studio.id}`, async () => {
      const previo = await perfilDe(studio.id, cuenta.socio_id), mapa = { ...(previo[campo] || {}) };
      if (b.tipo === "unidad") { if (b.valor === "lb") mapa[k] = "lb"; else delete mapa[k]; }
      else if (b.tipo === "nota") { const v = limpiar(b.valor, 140); if (v) mapa[k] = v; else delete mapa[k]; }
      else { const v = entero(b.valor, 30, 360, 0); if (v) mapa[k] = v; else delete mapa[k]; }
      if (Object.keys(mapa).length > 150) no("Ya guardaste demasiadas preferencias.", 409);
      const nuevo = { ...previo, [campo]: mapa };
      await docPut("st_perfiles", nuevo.id, nuevo);
      return nuevo;
    });
    res.json({ prefs: { unidades: p.unidades || {}, notas: p.notasEj || {}, descansos: p.descansos || {} } });
  }));

  app.post("/api/socio/progreso/medida", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {}, t = hoy();
    const m = { peso: decimal(b.peso, 20, 400), grasa: decimal(b.grasa, 2, 70), cintura: decimal(b.cintura, 30, 250) };
    if (m.peso === null && m.grasa === null && m.cintura === null) no("Anota tu peso, tu % de grasa o tu cintura (con números válidos).");
    const fecha = FECHA_RE.test(String(b.fecha || "")) ? b.fecha : t;
    if (fecha > t || fecha < addDays(t, -60)) no("La fecha de la medida no es válida.");
    const doc = { id: "pro-" + randHex(6), studioId: studio.id, socioId: cuenta.socio_id, tipo: "medida", fecha, ...m, nota: limpiar(b.nota, 120), creado: ahora() };
    await docPut("st_progreso", doc.id, doc);
    res.json({ medida: publicaMedida(doc) });
  }));

  app.post("/api/socio/progreso/:id/borrar", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, x = await docGet("st_progreso", String(req.params.id));
    if (!x || x.studioId !== studio.id || x.socioId !== cuenta.socio_id) no("Ese registro no existe.", 404);
    await docDel("st_progreso", x.id, x);
    res.json({ ok: true });
  }));
}

/* ---------------- panel del studio ---------------- */
export function registrarRutinasPanel(app, { auth, envolver, enFila, deStudio, studioDe }) {
  const exigirGym = async req => { const s = await studioDe(req); if (!R.esGimnasio(s)) no("Las rutinas son solo para gimnasios.", 409); await P.exigirModulo(s, "rutinas"); return s; };

  app.put("/api/studio/rutinas/:id", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), id = String(req.params.id);
    if (!ID_RE.test(id) || id.startsWith("svc-")) no("No encontrado.", 404);   // «svc-» está reservado para los servicios de entrenamiento
    const data = await enFila(`studio:${studio.id}`, async () => {
      const previo = await docGet("st_rutinas", id);
      const r = reglaRutina(previo, req.body?.data || {}, id, studio.id);
      if (r.acceso === "premium") await P.exigirModulo(studio, "paquetes");   // se vende como paquete
      await revisarPaquete(r);   // antes de guardar nada: que el paquete no sea de otro
      await docPut("st_rutinas", id, r);
      await sincronizarPaquete(r);
      return r;
    });
    await bitacora(req.u.usuario, "Rutina guardada", `${studio.nombre} · ${data.nombre}`);
    res.json({ data });
  }));

  app.delete("/api/studio/rutinas/:id", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), id = String(req.params.id);
    await enFila(`studio:${studio.id}`, async () => {
      const r = await docGet("st_rutinas", id);
      if (!r) return;
      if (r.studioId !== studio.id) no("Esa rutina no es de tu studio.", 403);
      if (r.duenoSocioId) no("Esa rutina es privada del socio: solo él puede borrarla.", 403);
      if ((await docsDe("st_compras", "paqueteId", paqueteDe(id))).length) no("Esta rutina ya se vendió. Desactívala en lugar de eliminarla.", 409);
      const pq = await docGet("st_paquetes", paqueteDe(id)); if (pq && pq.studioId === studio.id && pq.rutinaId === id) await docDel("st_paquetes", pq.id, pq);
      for (const p of (await docsDe("st_perfiles", "studioId", studio.id)).filter(x => x.activa === id || x.asignadas?.some(a => a.rutinaId === id)))
        await docPut("st_perfiles", p.id, { ...p, activa: p.activa === id ? null : p.activa, asignadas: p.asignadas.filter(a => a.rutinaId !== id) });
      await docDel("st_rutinas", id, r);
    });
    res.json({ ok: true });
  }));

  /* Asignar (o quitar) una rutina a un socio: queda en su perfil y la ve en el portal sin pagar */
  app.post("/api/studio/socios/:id/rutinas", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), b = req.body || {}, socioId = String(req.params.id);
    const perfil = await enFila(`studio:${studio.id}`, async () => {
      const socio = await docGet("st_socios", socioId); if (!socio || socio.studioId !== studio.id) no("El socio no existe.", 404);
      const r = await docGet("st_rutinas", String(b.rutinaId || "")); if (!r || r.studioId !== studio.id) no("Esa rutina no existe.", 404);
      const p = await perfilDe(studio.id, socioId), resto = p.asignadas.filter(a => a.rutinaId !== r.id);
      const nuevo = { ...p, asignadas: b.quitar === true ? resto : [...resto, { rutinaId: r.id, nota: limpiar(b.nota, 160), desde: hoy() }].slice(-20) };
      if (b.quitar === true && nuevo.activa === r.id) nuevo.activa = null;
      await docPut("st_perfiles", nuevo.id, nuevo);
      return nuevo;
    });
    res.json({ asignadas: perfil.asignadas });
  }));

  /* Rutina armada solo para un socio (entrenamiento personalizado). Solo la ve él; crear o editar es lo mismo (PUT). */
  app.put("/api/studio/socios/:id/rutinas-personales/:rid", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), socioId = String(req.params.id), rid = String(req.params.rid);
    if (!ID_RE.test(rid)) no("No encontrado.", 404);
    const data = await enFila(`studio:${studio.id}`, async () => {
      const socio = await docGet("st_socios", socioId); if (!socio || socio.studioId !== studio.id) no("El socio no existe.", 404);
      const previo = await docGet("st_rutinas", rid);
      if (previo && (previo.studioId !== studio.id || previo.paraSocioId !== socioId)) no("Esa rutina no es de este socio.", 403);
      if (!previo && (await docsDe("st_rutinas", "studioId", studio.id)).filter(x => x.paraSocioId === socioId).length >= MAX_PERSONALES) no(`Ya tiene ${MAX_PERSONALES} rutinas personales. Borra una para armar otra.`, 409);
      const r = reglaRutina(previo, req.body?.data || {}, rid, studio.id, { acceso: "asignada", paraSocioId: socioId });
      r.precio = 0;
      await docPut("st_rutinas", rid, r);
      return r;
    });
    await bitacora(req.u.usuario, "Rutina personal guardada", `${studio.nombre} · ${data.nombre}`);
    res.json({ data });
  }));

  /* Los dos servicios de entrenamiento: precio, vigencia y si están a la venta */
  app.put("/api/studio/servicios/:tipo", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), tipo = String(req.params.tipo), def = SERVICIOS[tipo];
    if (!def) no("No encontrado.", 404);
    if (tipo === "propia") no("La rutina propia se paga en la app y la cobra la plataforma: el gimnasio no le pone precio.", 409);
    await P.exigirModulo(studio, "paquetes");
    const b = req.body?.data || {}, activo = b.activo !== false, precio = Math.round(Math.max(0, Number(b.precio) || 0) * 100) / 100;
    if (activo && !(precio > 0)) no("Ponle un precio para venderlo.");
    const id = paqueteServicio(tipo, studio.id);
    const pq = await enFila(`studio:${studio.id}`, async () => {
      const previo = await docGet("st_paquetes", id);
      if (previo && previo.studioId !== studio.id) no("Ese servicio no es de tu studio.", 403);
      const nuevo = { ...(previo || {}), id, studioId: studio.id, nombre: limpiar(b.nombre, 40) || previo?.nombre || def.nombre, clases: 0, dias: [], vigenciaDias: entero(b.vigenciaDias, 1, 365, tipo === "propia" ? 30 : 90),
        precio, activo, rutinaId: def.marca, servicio: tipo, descripcion: limpiarTexto(b.descripcion, 200) };
      await docPut("st_paquetes", id, nuevo);
      return nuevo;
    });
    await bitacora(req.u.usuario, "Servicio de entrenamiento guardado", `${studio.nombre} · ${pq.nombre} · ${activo ? "$" + precio : "apagado"}`);
    res.json({ data: pq });
  }));

  /* El progreso de un socio, para el entrenador */
  app.get("/api/studio/socios/:id/progreso", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigirGym(req), socioId = String(req.params.id);
    const socio = await docGet("st_socios", socioId); if (!socio || socio.studioId !== studio.id) no("El socio no existe.", 404);
    const [perfil, { sesiones, medidas }, rutinas] = [await perfilDe(studio.id, socioId), await progresoDe(studio.id, socioId), await docsDe("st_rutinas", "studioId", studio.id)];
    res.json({ perfil: { objetivo: perfil.objetivo, estatura: perfil.estatura, nivel: perfil.nivel, notas: perfil.notas, asignadas: perfil.asignadas }, yo: publicaYo(perfil),
      propias: rutinas.filter(r => r.duenoSocioId === socioId).map(r => ({ id: r.id, nombre: r.nombre, dias: r.dias.length })),
      sesiones: sesiones.slice(0, 30).map(publicaSesion), medidas: medidas.slice(0, 30).map(publicaMedida) });
  }));
}

/* Lo que el panel carga con el estado del studio (solo gimnasios) */
export async function datosPanel(studio) {
  if (!R.esGimnasio(studio)) return {};
  const [rutinas, perfiles, subs] = await Promise.all([docsDe("st_rutinas", "studioId", studio.id), docsDe("st_perfiles", "studioId", studio.id), suscripcionesDe(studio.id)]);
  /* Las rutinas que arma un socio con su suscripción son privadas: el panel no las lista */
  return { rutinas: rutinas.filter(r => !r.duenoSocioId).sort((a, b) => a.nombre.localeCompare(b.nombre)), perfiles: perfiles.map(p => ({ socioId: p.socioId, asignadas: p.asignadas || [], objetivo: p.objetivo || "", ...publicaYo(p) })),
    /* suscripciones «rutina propia» de sus socios: solo fechas, sin dinero (ese cobro es de la plataforma) */
    suscripciones: subs.filter(s => !s.anulada).map(s => ({ socioId: s.socioId, inicio: s.inicio, vence: s.vence })) };
}
