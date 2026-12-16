/* Giro Studio (pilates, cycling, box, yoga…).
   A diferencia de un consultorio, una clase tiene cupo para varios socios y cada
   reserva gasta una clase del paquete que el socio compró. Estas reglas las usan
   el panel y el bot de WhatsApp por igual: el cliente nunca decide cupo ni saldo.

   Estados de una reserva:
   - reservada  ocupa lugar y gasta clase
   - asistio    llegó a la clase (ocupa lugar, gasta clase)
   - falto      no llegó (ocupa lugar, gasta clase)
   - cancelada  canceló a tiempo o el studio canceló la clase: la clase regresa al paquete
   - tarde      canceló fuera de tiempo: libera el lugar, pero la clase se pierde */
import { docsDe, docGet, docPut } from "./db.js";
import { Rechazo } from "./rules.js";
import { hoy, addDays, fromYmd, minutos, minutoActualMx, esFecha, esHora, limpiar, limpiarTexto, aleatorio, randHex } from "./util.js";
import { aplicarPlan } from "./studio-planes.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };
const solo = (obj, claves) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => claves.includes(k)));
const entero = (v, min, max, def) => {
  if (v === "" || v === null || v === undefined) return def;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const ahora = () => new Date().toISOString();

export const GIROS = ["pilates", "cycling", "box", "yoga", "funcional", "barre", "otro"];
export const METODOS = ["efectivo", "tarjeta", "transferencia"];
export const OCUPA_LUGAR = ["reservada", "asistio", "falto"];
const GASTA_CLASE = ["reservada", "asistio", "falto", "tarde"];
export const COLECCIONES_STUDIO = ["st_clases", "st_socios", "st_paquetes", "st_compras", "st_reservas", "st_maestros", "st_solicitudes"];

/* 5217711234567 / 527711234567 / "771 123 4567" → 7711234567 */
export const telMx = t => { const d = String(t || "").replace(/\D/g, ""); return d.length > 10 && d.startsWith("52") ? d.slice(-10) : d.slice(0, 15); };

export const politicaDe = s => ({
  horasCancelar: entero(s?.politica?.horasCancelar, 0, 72, 12),
  diasAnticipacion: entero(s?.politica?.diasAnticipacion, 1, 60, 14),
});

export async function datosStudio(studioId) {
  const [clases, socios, paquetes, compras, reservas, maestros, solicitudes] = await Promise.all(COLECCIONES_STUDIO.map(c => docsDe(c, "studioId", studioId)));
  return { clases, socios, paquetes, compras, reservas, maestros, solicitudes };
}

/* ---------------- saldo de paquetes ---------------- */
const consumidas = (compra, reservas) => reservas.filter(r => r.compraId === compra.id && GASTA_CLASE.includes(r.estado)).length;
/* Clases que le quedan a una compra (Infinity si es ilimitada) */
export const restantes = (compra, reservas) => compra.clases ? Math.max(0, compra.clases - consumidas(compra, reservas)) : Infinity;

/* Compras con las que se puede pagar una clase en esa fecha; primero la que vence antes */
export function comprasUsables(socioId, compras, reservas, fecha) {
  return compras.filter(c => c.socioId === socioId && !c.anulada && c.inicio <= fecha && c.vence >= fecha && restantes(c, reservas) > 0)
    .sort((a, b) => a.vence.localeCompare(b.vence) || (a.clases ? 0 : 1) - (b.clases ? 0 : 1));
}
export function saldoSocio(socioId, compras, reservas) {
  let clases = 0, ilimitado = false, vence = null;
  for (const c of compras) {
    if (c.socioId !== socioId || c.anulada || c.vence < hoy()) continue;
    const r = restantes(c, reservas); if (!r) continue;
    if (r === Infinity) ilimitado = true; else clases += r;
    if (!vence || c.vence < vence) vence = c.vence;
  }
  return { clases, ilimitado, vence };
}

/* ---------------- sesiones (una clase en una fecha) ---------------- */
export const diaSemana = f => fromYmd(f).getDay();
export const claseCancelada = (clase, fecha) => (clase.canceladas || []).find(x => x.fecha === fecha) || null;
export const haySesion = (clase, fecha) => clase.activa !== false && (clase.dias || []).includes(diaSemana(fecha)) && !claseCancelada(clase, fecha);
export const yaEmpezo = (fecha, hora) => fecha < hoy() || (fecha === hoy() && minutos(hora) <= minutoActualMx());
export const ocupados = (reservas, claseId, fecha) => reservas.filter(r => r.claseId === claseId && r.fecha === fecha && OCUPA_LUGAR.includes(r.estado)).length;

export function sesiones(clases, reservas, desde, dias) {
  const out = [];
  for (let i = 0; i < dias; i++) {
    const f = addDays(desde, i);
    for (const c of clases) if (haySesion(c, f) && !yaEmpezo(f, c.hora)) out.push({ clase: c, fecha: f, hora: c.hora, libres: Math.max(0, c.cupo - ocupados(reservas, c.id, f)) });
  }
  return out.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}
/* Minutos que faltan para que empiece la clase (negativo si ya empezó) */
export function minutosParaClase(r) {
  const dias = Math.round((fromYmd(r.fecha) - fromYmd(hoy())) / 864e5);
  return dias * 1440 + minutos(r.hora) - minutoActualMx();
}
export const cancelaATiempo = (r, studio) => minutosParaClase(r) >= politicaDe(studio).horasCancelar * 60;

const fechaTexto = f => fromYmd(f).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
const nuevoFolio = (pre) => { const d = new Date(); return `${pre}-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-${aleatorio(5)}`; };

/* ---------------- reservar ----------------
   Quien llama debe hacerlo dentro de enFila(`studio:<id>`) para que dos reservas
   no tomen el último lugar al mismo tiempo. */
export async function reservar({ studioId, claseId, fecha, socioId, via, quien }) {
  const studio = await docGet("studios", studioId);
  if (!studio) no("El studio no existe.", 404);
  if (studio.estado === "pausada") no("Este studio no está tomando reservas por ahora.", 409);
  const clase = await docGet("st_clases", String(claseId || ""));
  if (!clase || clase.studioId !== studioId) no("Esa clase no existe.", 404);
  if (!esFecha(fecha)) no("Fecha no válida.");
  if (clase.activa === false) no("Esa clase ya no está en el horario.", 409);
  if (!(clase.dias || []).includes(diaSemana(fecha))) no(`${clase.nombre} no se da ese día.`, 409);
  const cancelada = claseCancelada(clase, fecha);
  if (cancelada) no(`Esa clase se canceló${cancelada.motivo ? ` (${cancelada.motivo})` : ""}.`, 409);
  if (yaEmpezo(fecha, clase.hora)) no("Esa clase ya empezó.", 409);
  const pol = politicaDe(studio);
  if (fecha > addDays(hoy(), pol.diasAnticipacion)) no(`Se puede reservar con máximo ${pol.diasAnticipacion} días de anticipación.`, 409);

  const socio = await docGet("st_socios", String(socioId || ""));
  if (!socio || socio.studioId !== studioId) no("El socio no existe.", 404);
  const [compras, reservas] = await Promise.all([docsDe("st_compras", "studioId", studioId), docsDe("st_reservas", "studioId", studioId)]);
  if (reservas.some(r => r.claseId === clase.id && r.fecha === fecha && r.socioId === socio.id && OCUPA_LUGAR.includes(r.estado))) no(`${socio.nombre} ya tiene lugar en esa clase.`, 409);
  if (ocupados(reservas, clase.id, fecha) >= clase.cupo) no("La clase ya está llena.", 409);
  const compra = comprasUsables(socio.id, compras, reservas, fecha)[0];
  if (!compra) no(`${socio.nombre} no tiene clases disponibles para el ${fechaTexto(fecha)}.`, 409);

  let folio = nuevoFolio("ST");
  while (reservas.some(r => r.folio === folio)) folio = nuevoFolio("ST");
  const r = { id: "res-" + randHex(6), studioId, claseId: clase.id, fecha, hora: clase.hora, duracion: clase.duracion,
    clase: clase.nombre, coach: clase.coach || "", socioId: socio.id, socio: socio.nombre, compraId: compra.id,
    estado: "reservada", folio, token: randHex(6), via: via === "whatsapp" ? "whatsapp" : "panel", creado: ahora(), creadoPor: quien };
  await docPut("st_reservas", r.id, r);
  return { reserva: r, compra, restantes: restantes(compra, [...reservas, r]) };
}

/* devolver: null = lo decide la política; true/false = lo decide el studio */
export async function cancelarReserva(id, { studioId, quien, devolver = null, motivo = "" }) {
  const r = await docGet("st_reservas", String(id || ""));
  if (!r || r.studioId !== studioId) no("Esa reserva no existe.", 404);
  if (r.estado === "cancelada" || r.estado === "tarde") no("Esa reserva ya estaba cancelada.", 409);
  if (r.estado !== "reservada") no("Esa clase ya quedó registrada como tomada.", 409);
  if (yaEmpezo(r.fecha, r.hora)) no("La clase ya empezó; regístrala como falta.", 409);
  const studio = await docGet("studios", studioId);
  const regresa = devolver === null ? cancelaATiempo(r, studio) : !!devolver;
  Object.assign(r, { estado: regresa ? "cancelada" : "tarde", devuelta: regresa, cancelada: ahora(), canceladaPor: quien, motivo: limpiar(motivo, 160) });
  await docPut("st_reservas", r.id, r);
  return r;
}

export async function marcarAsistencia(id, { studioId, estado, quien }) {
  if (!["asistio", "falto", "reservada"].includes(estado)) no("Estado no válido.");
  const r = await docGet("st_reservas", String(id || ""));
  if (!r || r.studioId !== studioId) no("Esa reserva no existe.", 404);
  if (!OCUPA_LUGAR.includes(r.estado)) no("Esa reserva está cancelada.", 409);
  if (estado !== "reservada" && r.fecha > hoy()) no("La asistencia se registra el día de la clase.", 409);
  Object.assign(r, { estado, asistenciaPor: quien, asistenciaEn: ahora() });
  await docPut("st_reservas", r.id, r);
  return r;
}

/* Llegada con el QR del ticket (ST1.<folio>.<token>) o con el folio escrito */
export async function checkin(codigo, { studioId, quien }) {
  const t = String(codigo || "").trim().slice(0, 120);
  let folio = t.toUpperCase(), token = null;
  if (/^ST1\./i.test(t)) [, folio, token] = t.split(".");
  const r = (await docsDe("st_reservas", "folio", String(folio || "").toUpperCase())).find(x => x.studioId === studioId);
  if (!r) no("No hay ninguna reserva con ese folio en este studio.", 404);
  if (token && token !== r.token) no("El código no corresponde a esa reserva.", 409);
  if (r.estado === "asistio") no(`${r.socio} ya registró su llegada.`, 409);
  if (!OCUPA_LUGAR.includes(r.estado)) no("Esa reserva está cancelada.", 409);
  if (r.fecha !== hoy()) no(`Esa reserva es para el ${fechaTexto(r.fecha)}.`, 409);
  Object.assign(r, { estado: "asistio", asistenciaPor: quien, asistenciaEn: ahora() });
  await docPut("st_reservas", r.id, r);
  return r;
}

/* El studio cancela una sesión: todas sus reservas se cancelan y la clase regresa al paquete */
export async function cancelarSesion({ studioId, claseId, fecha, motivo, quien }) {
  const clase = await docGet("st_clases", String(claseId || ""));
  if (!clase || clase.studioId !== studioId) no("Esa clase no existe.", 404);
  if (!esFecha(fecha) || !haySesion(clase, fecha)) no("Esa clase no se da ese día.", 409);
  if (yaEmpezo(fecha, clase.hora)) no("Esa clase ya empezó.", 409);
  motivo = limpiar(motivo, 120);
  if (motivo.length < 5) no("Escribe el motivo de la cancelación.");
  clase.canceladas = [...(clase.canceladas || []).filter(x => x.fecha >= hoy()), { fecha, motivo, por: quien, en: ahora() }];
  await docPut("st_clases", clase.id, clase);
  const afectadas = (await docsDe("st_reservas", "claseId", clase.id)).filter(r => r.fecha === fecha && r.estado === "reservada");
  for (const r of afectadas) {
    Object.assign(r, { estado: "cancelada", devuelta: true, cancelada: ahora(), canceladaPor: quien, motivo: `Clase cancelada por el studio: ${motivo}` });
    await docPut("st_reservas", r.id, r);
  }
  return { clase, afectadas };
}

/* ---------------- venta de paquetes ---------------- */
export async function venderPaquete({ studioId, socioId, paqueteId, metodo, referencia, inicio, quien }) {
  const socio = await docGet("st_socios", String(socioId || ""));
  if (!socio || socio.studioId !== studioId) no("El socio no existe.", 404);
  const p = await docGet("st_paquetes", String(paqueteId || ""));
  if (!p || p.studioId !== studioId) no("Ese paquete no existe.", 404);
  if (p.activo === false) no("Ese paquete ya no está a la venta.", 409);
  if (!METODOS.includes(metodo)) no("Elige la forma de pago.");
  inicio = esFecha(inicio) ? inicio : hoy();
  if (inicio < addDays(hoy(), -30) || inicio > addDays(hoy(), 30)) no("La fecha de inicio debe estar dentro de los próximos o últimos 30 días.");
  const c = { id: "cmp-" + randHex(6), studioId, socioId: socio.id, socio: socio.nombre, paqueteId: p.id, nombre: p.nombre,
    clases: p.clases, precio: p.precio, metodo, referencia: limpiar(referencia, 40), inicio, vence: addDays(inicio, p.vigenciaDias - 1),
    folio: "PQ-" + aleatorio(6), fecha: ahora(), dia: hoy(), vendidoPor: quien, anulada: false };
  await docPut("st_compras", c.id, c);
  return c;
}
/* Una venta no se borra ni se edita: se anula con motivo. Las clases ya reservadas con ella se respetan. */
export async function anularCompra(id, { studioId, motivo, quien }) {
  const c = await docGet("st_compras", String(id || ""));
  if (!c || c.studioId !== studioId) no("Esa venta no existe.", 404);
  if (c.anulada) no("Esa venta ya estaba anulada.", 409);
  motivo = limpiar(motivo, 160);
  if (motivo.length < 5) no("Escribe el motivo de la anulación.");
  Object.assign(c, { anulada: true, motivoAnulacion: motivo, anuladaPor: quien, anuladaEn: ahora() });
  await docPut("st_compras", c.id, c);
  return c;
}

/* ---------------- reglas de escritura ---------------- */
const aSlug = s => limpiar(s, 40).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/* Colores del studio: sin paleta se usa el terracota de Studio. Se guarda el acento en hex. */
export const PALETAS = ["terracota", "salvia", "oceano", "ciruela", "grafito", "rosa", "mostaza", "propia"];
function limpiarPaleta(p) {
  if (!p || typeof p !== "object") return null;
  const preset = PALETAS.includes(p.preset) ? p.preset : null;
  if (!preset || preset === "terracota") return null;
  const acento = /^#[0-9a-f]{6}$/i.test(p.acento || "") ? p.acento.toUpperCase() : null;
  if (!acento) no("El color no es válido. Usa un color como #1F6F5C.");
  return { preset, acento };
}

/* Assistant registra el studio, su plan y su línea de WhatsApp; el studio solo ajusta sus datos de contacto, su política y sus colores */
export async function reglaStudio(u, previo, nuevo, id) {
  const esAdmin = u.rol === "admin";
  if (!esAdmin && (!previo || u.studioId !== id)) no("Solo puedes modificar tu propio studio.", 403);
  const s = esAdmin ? { ...(previo || {}), ...solo(nuevo, ["nombre", "giro", "telefono", "direccion", "descripcion", "politica", "estado", "botClave", "plan", "paleta"]), id }
    : { ...previo, ...solo(nuevo, ["telefono", "direccion", "descripcion", "politica", "paleta"]), id };
  s.paleta = limpiarPaleta(s.paleta);
  if (esAdmin && (!previo || nuevo.plan !== previo.plan)) {
    const plan = await docGet("st_planes", String(nuevo.plan || "st-prueba"));
    if (!plan) no("Ese plan no existe.", 400);
    aplicarPlan(s, plan);
  }
  s.nombre = limpiar(s.nombre, 80);
  if (s.nombre.length < 3) no("Escribe el nombre del studio.");
  s.giro = GIROS.includes(s.giro) ? s.giro : "otro";
  s.telefono = limpiar(s.telefono, 20);
  s.direccion = limpiar(s.direccion, 160);
  s.descripcion = limpiarTexto(s.descripcion, 400);
  s.estado = s.estado === "pausada" ? "pausada" : "activa";
  s.cuota = Math.max(0, Number(s.cuota) || 0);
  s.pagos = Array.isArray(previo?.pagos) ? previo.pagos : [];
  s.politica = politicaDe(s);
  if (esAdmin) {
    s.botClave = aSlug(s.botClave);
    if (s.botClave && (await docsDe("studios", "botClave", s.botClave)).some(x => x.id !== id)) no("Esa clave de WhatsApp ya la usa otro studio.", 409);
  } else s.botClave = previo.botClave || "";
  s.creado = previo?.creado || ahora();
  return s;
}

const futurasActivas = async (claseId) => (await docsDe("st_reservas", "claseId", claseId)).filter(r => r.estado === "reservada" && !yaEmpezo(r.fecha, r.hora));

export async function reglaClase(u, previo, nuevo, id, studioId) {
  if (previo && previo.studioId !== studioId) no("Esa clase no es de tu studio.", 403);
  const c = { ...(previo || {}), ...solo(nuevo, ["nombre", "maestroId", "sala", "dias", "hora", "duracion", "cupo", "activa"]), id, studioId };
  c.nombre = limpiar(c.nombre, 40);
  if (c.nombre.length < 2) no("Escribe el nombre de la clase.");
  /* El nombre del maestro se copia a la clase (coach) para que el bot y las reservas lo muestren sin otra consulta */
  c.maestroId = limpiar(c.maestroId, 40) || null;
  if (c.maestroId) {
    const m = await docGet("st_maestros", c.maestroId);
    if (!m || m.studioId !== studioId) no("Ese maestro no es de tu studio.");
    if (m.activo === false && c.maestroId !== previo?.maestroId) no(`${m.nombre} está inactivo; actívalo o elige a otro maestro.`);
    c.coach = m.nombre;
  } else c.coach = "";
  c.sala = limpiar(c.sala, 40);
  c.dias = [...new Set((Array.isArray(c.dias) ? c.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
  if (!c.dias.length) no("Elige al menos un día.");
  if (!esHora(c.hora)) no("Escribe la hora de la clase.");
  c.duracion = entero(c.duracion, 15, 240, 50);
  c.cupo = entero(c.cupo, 1, 200, 10);
  c.activa = c.activa !== false;
  c.canceladas = previo?.canceladas || [];
  if (previo) {
    const futuras = await futurasActivas(id);
    const afectadas = futuras.filter(r => r.hora !== c.hora || !c.dias.includes(diaSemana(r.fecha)) || !c.activa);
    if (afectadas.length) no(`Hay ${afectadas.length} reserva${afectadas.length > 1 ? "s" : ""} próxima${afectadas.length > 1 ? "s" : ""} que no cabría${afectadas.length > 1 ? "n" : ""} con ese cambio. Cancela esas sesiones primero o crea una clase nueva.`, 409);
    const porFecha = {};
    for (const r of futuras) porFecha[r.fecha] = (porFecha[r.fecha] || 0) + 1;
    const max = Math.max(0, ...Object.values(porFecha));
    if (max > c.cupo) no(`Una sesión próxima ya tiene ${max} reservas; el cupo no puede quedar en ${c.cupo}.`, 409);
  } else c.creado = ahora();
  return c;
}

export async function reglaSocio(u, previo, nuevo, id, studioId) {
  if (previo && previo.studioId !== studioId) no("Ese socio no es de tu studio.", 403);
  const s = { ...(previo || {}), ...solo(nuevo, ["nombre", "telefono", "correo", "notas"]), id, studioId };
  s.nombre = limpiar(s.nombre, 90);
  if (s.nombre.length < 3) no("Escribe el nombre del socio.");
  s.telefono = telMx(s.telefono);
  if (s.telefono && s.telefono.length !== 10) no("El teléfono debe tener 10 dígitos.");
  if (s.telefono) {
    const otro = (await docsDe("st_socios", "telefono", s.telefono)).find(x => x.studioId === studioId && x.id !== id);
    if (otro) no(`Ese teléfono ya es de ${otro.nombre}.`, 409);
  }
  s.correo = limpiar(s.correo, 80);
  s.notas = limpiarTexto(s.notas, 400);
  if (!previo) { s.creado = ahora(); s.via = "panel"; }
  return s;
}

export async function reglaPaquete(u, previo, nuevo, id, studioId) {
  if (previo && previo.studioId !== studioId) no("Ese paquete no es de tu studio.", 403);
  const p = { ...(previo || {}), ...solo(nuevo, ["nombre", "clases", "vigenciaDias", "precio", "activo"]), id, studioId };
  p.nombre = limpiar(p.nombre, 40);
  if (p.nombre.length < 2) no("Escribe el nombre del paquete.");
  p.clases = entero(p.clases, 0, 500, 1);
  p.vigenciaDias = entero(p.vigenciaDias, 1, 365, 30);
  p.precio = Math.round(Math.max(0, Number(p.precio) || 0) * 100) / 100;
  p.activo = p.activo !== false;
  return p;
}

export async function reglaMaestro(u, previo, nuevo, id, studioId) {
  if (previo && previo.studioId !== studioId) no("Ese maestro no es de tu studio.", 403);
  const m = { ...(previo || {}), ...solo(nuevo, ["nombre", "telefono", "correo", "disciplinas", "bio", "activo"]), id, studioId };
  m.nombre = limpiar(m.nombre, 60);
  if (m.nombre.length < 3) no("Escribe el nombre del maestro.");
  m.telefono = telMx(m.telefono);
  if (m.telefono && m.telefono.length !== 10) no("El teléfono debe tener 10 dígitos.");
  m.correo = limpiar(m.correo, 80);
  m.disciplinas = limpiar(m.disciplinas, 80);
  m.bio = limpiarTexto(m.bio, 300);
  m.activo = m.activo !== false;
  if (!previo) m.creado = ahora();
  return m;
}

export const REGLAS_STUDIO = { st_clases: reglaClase, st_socios: reglaSocio, st_paquetes: reglaPaquete, st_maestros: reglaMaestro };

/* Lo que ya tiene historial no se borra: se desactiva */
export async function revisarBorrado(col, previo) {
  if (col === "st_clases" && (await docsDe("st_reservas", "claseId", previo.id)).length) no("Esta clase ya tiene reservas. Desactívala en lugar de eliminarla.", 409);
  if (col === "st_maestros") {
    const n = (await docsDe("st_clases", "maestroId", previo.id)).length;
    if (n) no(`Da ${n} clase${n > 1 ? "s" : ""}. Asígnale${n > 1 ? "s" : ""} otro maestro o desactívalo en lugar de eliminarlo.`, 409);
  }
  if (col === "st_paquetes" && (await docsDe("st_compras", "paqueteId", previo.id)).length) no("Este paquete ya se vendió. Desactívalo en lugar de eliminarlo.", 409);
  if (col === "st_socios" && ((await docsDe("st_compras", "socioId", previo.id)).length || (await docsDe("st_reservas", "socioId", previo.id)).length)) no("Este socio ya tiene compras o reservas, así que su historial se conserva.", 409);
}
