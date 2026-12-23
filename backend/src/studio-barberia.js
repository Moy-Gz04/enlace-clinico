/* Giro Barbería: agenda de citas y cobro de cada una.
   Una barbería no tiene clases ni paquetes: el cliente agenda un servicio (corte, barba…) con un barbero a una hora libre
   y paga la cita en el local (efectivo, tarjeta, transferencia) o, con el plan Portal, con tarjeta desde su celular (Mercado Pago).
   Qué se guarda y dónde:
   - st_maestros   los barberos (con su `horario`: días, entrada, salida y comida; ver limpiarHorario en studio-reglas.js)
   - st_servicios  lo que se vende: nombre, duración y precio
   - st_socios     los clientes (mismo registro y número que un socio de studio)
   - st_citas      una cita: cliente, servicio, barbero, fecha y hora; el precio y la duración se copian para que cambiar el
                   servicio después no altere lo ya agendado. `pago` es null hasta que se cobra.
   Estados de una cita: reservada (ocupa la hora) · atendida · falto (ambas ocupan la hora) · cancelada (la libera).
   Quien agenda decide solo la hora que quiere: el servidor recalcula las horas libres y rechaza una que ya no lo esté.
   Toda escritura debe correr dentro de enFila(`studio:<id>`) para que dos clientes no tomen la misma hora a la vez. */
import { docsDe, docGet, docPut, docDel, bitacora } from "./db.js";
import { Rechazo } from "./rules.js";
import { hoy, addDays, minutos, hhmm, minutoActualMx, esFecha, esHora, limpiar, limpiarTexto, randHex, aleatorio } from "./util.js";
import * as R from "./studio-reglas.js";
import * as P from "./studio-planes.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };
const ahora = () => new Date().toISOString();
const dinero = n => `$${Number(n).toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;
export const OCUPA_CITA = ["reservada", "atendida", "falto"];
export const ESTADOS_CITA = ["reservada", "atendida", "falto", "cancelada"];
const DIAS_PANEL = 90;   // hasta cuántos días adelante puede agendar recepción (el cliente, los de la política del negocio)
const durDe = c => Number(c.duracion) || 30;
const traslapa = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

/* ---------------- horas libres ---------------- */
/* Horas en que un barbero puede empezar un servicio de `dur` minutos ese día.
   Las horas arrancan en su hora de entrada y avanzan de intervalo en intervalo; no se ofrece una que choque con su comida,
   con otra cita o con el pasado. Recepción (`panel`) puede agendar en la hora que está corriendo; el cliente, solo hacia adelante. */
function horasDeBarbero(b, fecha, dur, intervalo, citasDelDia, { panel = false, exceptoId = null } = {}) {
  const h = b.horario;
  if (!h || b.activo === false || !(h.dias || []).includes(R.diaSemana(fecha))) return [];
  const ini = minutos(h.desde), fin = minutos(h.hasta), ahoraMin = minutoActualMx(), esHoy = fecha === hoy();
  const suyas = citasDelDia.filter(c => c.barberoId === b.id && c.id !== exceptoId && OCUPA_CITA.includes(c.estado));
  const out = [];
  for (let m = ini; m + dur <= fin; m += intervalo) {
    if (esHoy && (panel ? m + intervalo <= ahoraMin : m <= ahoraMin)) continue;
    if (h.comidaDesde && traslapa(m, m + dur, minutos(h.comidaDesde), minutos(h.comidaHasta))) continue;
    if (suyas.some(c => traslapa(m, m + dur, minutos(c.hora), minutos(c.hora) + durDe(c)))) continue;
    out.push(hhmm(m));
  }
  return out;
}

/* → { servicio, horas: [{ hora: "10:30", barberos: [{ id, nombre }] }] } con las horas libres de ese día (de todos los barberos o de uno) */
export async function disponibilidad({ studio, servicioId, fecha, barberoId = "", panel = false, exceptoId = null }) {
  if (!esFecha(fecha)) no("Elige un día.");
  const t = hoy(), pol = R.politicaDe(studio), tope = panel ? DIAS_PANEL : pol.diasAnticipacion;
  if (fecha < t) no("Ese día ya pasó.", 409);
  if (fecha > addDays(t, tope)) no(`Se puede agendar con máximo ${tope} días de anticipación.`, 409);
  const servicio = await docGet("st_servicios", String(servicioId || ""));
  if (!servicio || servicio.studioId !== studio.id || servicio.activo === false) no("Ese servicio no está disponible.", 404);
  let barberos = (await docsDe("st_maestros", "studioId", studio.id)).filter(b => b.activo !== false && b.horario);
  if (barberoId) { barberos = barberos.filter(b => b.id === barberoId); if (!barberos.length) no("Ese barbero no está disponible.", 404); }
  const citas = (await docsDe("st_citas", "studioId", studio.id)).filter(c => c.fecha === fecha);
  const porHora = new Map();
  for (const b of barberos.sort((x, y) => x.nombre.localeCompare(y.nombre)))
    for (const hora of horasDeBarbero(b, fecha, durDe(servicio), pol.intervaloCita, citas, { panel, exceptoId }))
      (porHora.get(hora) || porHora.set(hora, []).get(hora)).push({ id: b.id, nombre: b.nombre });
  return { servicio, horas: [...porHora].sort(([a], [b]) => a.localeCompare(b)).map(([hora, bs]) => ({ hora, barberos: bs })) };
}

const nuevoFolio = () => { const d = new Date(); return `BA-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-${aleatorio(5)}`; };

/* ---------------- agendar ---------------- */
export async function agendarCita({ studioId, socioId, servicioId, barberoId = "", fecha, hora, via = "panel", quien, nota = "" }) {
  const studio = await docGet("studios", studioId);
  if (!studio) no("La barbería no existe.", 404);
  if (studio.estado === "pausada") no("Esta barbería no está tomando citas por ahora.", 409);
  if (!R.esBarberia(studio)) no("Las citas son solo para barberías.", 409);
  if (!esHora(hora)) no("Elige una hora.");
  const socio = await docGet("st_socios", String(socioId || ""));
  if (!socio || socio.studioId !== studioId) no("El cliente no existe.", 404);
  const panel = via === "panel", pol = R.politicaDe(studio);
  const { servicio, horas } = await disponibilidad({ studio, servicioId, fecha, barberoId, panel });
  const libre = horas.find(h => h.hora === hora);
  if (!libre) no(barberoId ? "Esa hora ya no está libre con ese barbero. Elige otra." : "Esa hora ya no está libre. Elige otra.", 409);
  const delDia = (await docsDe("st_citas", "studioId", studioId)).filter(c => c.fecha === fecha);
  const ini = minutos(hora), fin = ini + durDe(servicio);
  const choca = delDia.find(c => c.socioId === socio.id && OCUPA_CITA.includes(c.estado) && traslapa(ini, fin, minutos(c.hora), minutos(c.hora) + durDe(c)));
  if (choca) no(`${socio.nombre} ya tiene una cita a las ${choca.hora} que se empalma con esa hora.`, 409);
  if (via !== "panel") {
    const abiertas = (await docsDe("st_citas", "socioId", socio.id)).filter(c => c.estado === "reservada" && !R.yaEmpezo(c.fecha, c.hora)).length;
    if (abiertas >= pol.maxCitas) no(`Ya tienes ${abiertas} cita${abiertas === 1 ? "" : "s"} agendada${abiertas === 1 ? "" : "s"}. Cancela o espera a que pase una para agendar otra.`, 409);
  }
  // sin barbero elegido se asigna al que tenga menos citas ese día, para repartir el trabajo
  const carga = id => delDia.filter(c => c.barberoId === id && OCUPA_CITA.includes(c.estado)).length;
  const barbero = barberoId ? libre.barberos[0] : [...libre.barberos].sort((a, b) => carga(a.id) - carga(b.id) || a.nombre.localeCompare(b.nombre))[0];
  const todas = await docsDe("st_citas", "studioId", studioId);
  let folio = nuevoFolio();
  while (todas.some(c => c.folio === folio)) folio = nuevoFolio();
  const c = { id: "cit-" + randHex(6), studioId, folio, token: randHex(6), socioId: socio.id, socio: socio.nombre, telefono: socio.telefono || "",
    servicioId: servicio.id, servicio: servicio.nombre, duracion: durDe(servicio), precio: servicio.precio,
    barberoId: barbero.id, barbero: barbero.nombre, fecha, hora, estado: "reservada", pago: null,
    nota: limpiarTexto(nota, 160), via: ["portal", "whatsapp"].includes(via) ? via : "panel", creado: ahora(), creadoPor: quien };
  await docPut("st_citas", c.id, c);
  return c;
}

async function citaDe(id, studioId) {
  const c = await docGet("st_citas", String(id || ""));
  if (!c || c.studioId !== studioId) no("Esa cita no existe.", 404);
  return c;
}

/* ---------------- mover (reprogramar) ---------------- */
export async function moverCita(id, { studioId, fecha, hora, barberoId = "", quien }) {
  const c = await citaDe(id, studioId);
  if (c.estado !== "reservada") no("Solo se puede mover una cita que sigue pendiente.", 409);
  const studio = await docGet("studios", studioId);
  if (!esHora(hora)) no("Elige una hora.");
  const { horas } = await disponibilidad({ studio, servicioId: c.servicioId, fecha, barberoId: barberoId || "", panel: true, exceptoId: c.id });
  const libre = horas.find(h => h.hora === hora);
  if (!libre) no("Esa hora ya no está libre. Elige otra.", 409);
  const ini = minutos(hora), fin = ini + durDe(c);
  const choca = (await docsDe("st_citas", "socioId", c.socioId)).find(x => x.id !== c.id && x.fecha === fecha && OCUPA_CITA.includes(x.estado) && traslapa(ini, fin, minutos(x.hora), minutos(x.hora) + durDe(x)));
  if (choca) no(`${c.socio} ya tiene una cita a las ${choca.hora} que se empalma con esa hora.`, 409);
  // si no se pidió un barbero, se queda con el suyo cuando está libre; si no, con el primero que lo esté
  const barbero = libre.barberos.find(b => b.id === (barberoId || c.barberoId)) || (barberoId ? null : libre.barberos[0]);
  if (!barbero) no("Ese barbero no tiene libre esa hora.", 409);
  const antes = `${c.fecha} ${c.hora} con ${c.barbero}`;
  Object.assign(c, { fecha, hora, barberoId: barbero.id, barbero: barbero.nombre, movidaPor: quien, movidaEn: ahora(), movidaDe: antes });
  await docPut("st_citas", c.id, c);
  return c;
}

/* ---------------- cancelar ---------------- */
/* Recepción cancela cuando quiera; el cliente, solo con la anticipación de la política y si todavía no pagó (una cita pagada
   con tarjeta se cancela en la barbería, porque el reembolso lo decide el dueño). */
export async function cancelarCita(id, { studioId, quien, motivo = "", via = "panel" }) {
  const c = await citaDe(id, studioId);
  if (c.estado === "cancelada") no("Esa cita ya estaba cancelada.", 409);
  if (c.estado !== "reservada") no("Esa cita ya quedó registrada como atendida o como falta.", 409);
  const studio = await docGet("studios", studioId);
  if (via !== "panel") {
    if (R.yaEmpezo(c.fecha, c.hora)) no("Esa cita ya empezó.", 409);
    if (c.pago) no("Esa cita ya está pagada. Para cancelarla o moverla, habla con la barbería.", 409);
    const horas = R.politicaDe(studio).horasCancelar;
    if (!R.cancelaATiempo(c, studio)) no(`Faltan menos de ${horas} h para tu cita. Para cancelar, llama a la barbería${studio?.telefono ? ` al ${studio.telefono}` : ""}.`, 409);
  }
  Object.assign(c, { estado: "cancelada", cancelada: ahora(), canceladaPor: quien, motivo: limpiar(motivo, 160) });
  if (c.pago) c.pago.porDevolver = true;   // pagó por adelantado: queda anotado que hay que devolverle
  await docPut("st_citas", c.id, c);
  return c;
}

/* ---------------- asistencia ---------------- */
export async function marcarCita(id, { studioId, estado, quien }) {
  if (!["atendida", "falto", "reservada"].includes(estado)) no("Estado no válido.");
  const c = await citaDe(id, studioId);
  if (c.estado === "cancelada") no("Esa cita está cancelada.", 409);
  if (estado !== "reservada" && c.fecha > hoy()) no("La cita se marca el mismo día en que se atiende.", 409);
  if (estado === "falto" && c.pago) no("Esa cita ya está pagada: si el cliente no vino, anula el pago o márcala como atendida.", 409);
  Object.assign(c, { estado, marcadaPor: quien, marcadaEn: ahora() });
  await docPut("st_citas", c.id, c);
  return c;
}

/* ---------------- cobro ---------------- */
/* Anota el pago en la cita. Lo usan el cobro en el local y el pago con tarjeta del portal (studio-cobros.js). */
export function aplicarPago(c, { metodo, monto, referencia = "", por }) {
  c.pago = { monto, metodo, referencia: limpiar(referencia, 40), fecha: ahora(), dia: hoy(), por, folio: "PG-" + aleatorio(6) };
  if (c.estado === "cancelada") c.pago.porDevolver = true;
  return c;
}
export async function cobrarCita(id, { studioId, metodo, monto, referencia, quien }) {
  const c = await citaDe(id, studioId);
  if (c.estado === "cancelada") no("Esa cita está cancelada.", 409);
  if (c.pago) no("Esa cita ya está cobrada.", 409);
  if (!R.METODOS.includes(metodo)) no("Elige la forma de pago.");
  const m = Math.round(Number(monto === "" || monto == null ? c.precio : monto) * 100) / 100;
  if (!(m > 0) || m > 100000) no("Escribe el monto cobrado.");
  aplicarPago(c, { metodo, monto: m, referencia, por: quien });
  // cobrar es señal de que ya se atendió, salvo que se pague por adelantado una cita futura
  if (c.estado === "reservada" && c.fecha <= hoy()) Object.assign(c, { estado: "atendida", marcadaPor: quien, marcadaEn: ahora() });
  await docPut("st_citas", c.id, c);
  return c;
}
/* El cobro no se borra: se anula con motivo y queda en el historial de la cita */
export async function anularPagoCita(id, { studioId, motivo, quien }) {
  const c = await citaDe(id, studioId);
  if (!c.pago) no("Esa cita no tiene un cobro registrado.", 409);
  motivo = limpiar(motivo, 160);
  if (motivo.length < 5) no("Escribe el motivo de la anulación.");
  c.pagosAnulados = [...(c.pagosAnulados || []), { ...c.pago, anuladoPor: quien, anuladoEn: ahora(), motivoAnulacion: motivo }];
  c.pago = null;
  await docPut("st_citas", c.id, c);
  return c;
}
/* La devolución de una cita cancelada ya pagada se hace por fuera (efectivo o desde Mercado Pago): aquí solo se deja constancia */
export async function marcarDevuelto(id, { studioId, quien }) {
  const c = await citaDe(id, studioId);
  if (!c.pago?.porDevolver) no("Esa cita no tiene una devolución pendiente.", 409);
  /* Ya no es dinero de la barbería: pasa al historial de pagos anulados (igual que al anular un cobro), así los reportes,
     el total del día y lo que «ha pagado» el cliente no cuentan un dinero que ya se devolvió. */
  c.pagosAnulados = [...(c.pagosAnulados || []), { ...c.pago, porDevolver: false, devuelto: true, devueltoPor: quien, devueltoEn: ahora(), anuladoPor: quien, anuladoEn: ahora(), motivoAnulacion: "Devuelto al cliente (cita cancelada)" }];
  c.pago = null;
  await docPut("st_citas", c.id, c);
  return c;
}

/* ---------------- lo que carga el panel y lo que ve el cliente ---------------- */
export async function datosPanel(studio, desde) {
  if (!R.esBarberia(studio)) return {};
  const [servicios, citas] = await Promise.all([docsDe("st_servicios", "studioId", studio.id), docsDe("st_citas", "studioId", studio.id)]);
  return { servicios: servicios.sort((a, b) => a.nombre.localeCompare(b.nombre)), citas: citas.filter(c => c.fecha >= desde || (c.pago?.porDevolver)) };
}

const publicaCita = (c, studio) => ({ id: c.id, folio: c.folio, servicio: c.servicio, barbero: c.barbero, fecha: c.fecha, hora: c.hora, duracion: durDe(c), precio: c.precio, estado: c.estado,
  pagada: !!c.pago && !c.pago.porDevolver, metodoPago: c.pago?.metodo || null, porDevolver: !!c.pago?.porDevolver,
  cancelable: c.estado === "reservada" && !R.yaEmpezo(c.fecha, c.hora) && !c.pago && R.cancelaATiempo(c, studio) });

export async function barberiaDelSocio(studio, socio) {
  const [servicios, barberos, citas] = await Promise.all([docsDe("st_servicios", "studioId", studio.id), docsDe("st_maestros", "studioId", studio.id), docsDe("st_citas", "socioId", socio.id)]);
  const mias = citas.filter(c => c.studioId === studio.id), pol = R.politicaDe(studio);
  const vigente = c => c.estado === "reservada" && !R.yaEmpezo(c.fecha, c.hora);
  return { barberia: {
    servicios: servicios.filter(s => s.activo !== false).sort((a, b) => a.precio - b.precio || a.nombre.localeCompare(b.nombre)).map(s => ({ id: s.id, nombre: s.nombre, duracion: s.duracion, precio: s.precio, descripcion: s.descripcion || "" })),
    barberos: barberos.filter(b => b.activo !== false && b.horario).sort((a, b) => a.nombre.localeCompare(b.nombre)).map(b => ({ id: b.id, nombre: b.nombre, especialidad: b.disciplinas || "" })),
    proximas: mias.filter(vigente).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).map(c => publicaCita(c, studio)),
    historial: mias.filter(c => !vigente(c)).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 10).map(c => publicaCita(c, studio)),
    horasCancelar: pol.horasCancelar, diasAnticipacion: pol.diasAnticipacion,
  } };
}

/* ---------------- panel: rutas de recepción ---------------- */
export function registrarBarberiaPanel(app, { auth, envolver, enFila, deStudio, studioDe }) {
  const exigir = async req => { const s = await studioDe(req); if (!R.esBarberia(s)) no("Las citas son solo para barberías.", 409); await P.exigirModulo(s, "citas"); return s; };

  app.get("/api/studio/citas/disponibilidad", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req), q = req.query;
    res.json(await disponibilidad({ studio, servicioId: q.servicioId, fecha: String(q.fecha || ""), barberoId: String(q.barberoId || ""), panel: true, exceptoId: q.exceptoId ? String(q.exceptoId) : null }));
  }));

  /* Agendar a un cliente que ya existe, o a uno nuevo que acaba de llegar (se registra en el mismo paso) */
  app.post("/api/studio/citas", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req), b = req.body || {};
    const cita = await enFila(`studio:${studio.id}`, async () => {
      let nuevo = null, socioId = b.socioId;
      if (!socioId && b.nuevoCliente) {
        const id = "soc-" + randHex(6);
        nuevo = await R.reglaSocio(req.u, null, { nombre: b.nuevoCliente.nombre, telefono: b.nuevoCliente.telefono }, id, studio.id);
        await P.revisarTope("st_socios", null, nuevo, studio);
        await docPut("st_socios", id, nuevo);
        socioId = id;
      }
      try { return await agendarCita({ studioId: studio.id, socioId, servicioId: b.servicioId, barberoId: b.barberoId || "", fecha: b.fecha, hora: b.hora, via: "panel", quien: req.u.usuario, nota: b.nota }); }
      catch (e) { if (nuevo) await docDel("st_socios", nuevo.id, nuevo); throw e; }   // no dejar un cliente nuevo sin cita si la hora ya se ocupó
    });
    await bitacora(req.u.usuario, "Cita agendada", `${cita.folio} · ${cita.socio} · ${cita.servicio} ${cita.fecha} ${cita.hora} con ${cita.barbero}`);
    res.json({ data: cita });
  }));

  app.post("/api/studio/citas/:id/mover", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req), b = req.body || {};
    const c = await enFila(`studio:${studio.id}`, () => moverCita(req.params.id, { studioId: studio.id, fecha: b.fecha, hora: b.hora, barberoId: b.barberoId || "", quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Cita movida", `${c.folio} · ${c.socio} · de ${c.movidaDe} a ${c.fecha} ${c.hora}`);
    res.json({ data: c });
  }));
  app.post("/api/studio/citas/:id/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req);
    const c = await enFila(`studio:${studio.id}`, () => cancelarCita(req.params.id, { studioId: studio.id, quien: req.u.usuario, motivo: req.body?.motivo }));
    await bitacora(req.u.usuario, "Cita cancelada", `${c.folio} · ${c.socio}${c.pago?.porDevolver ? " · pago por devolver" : ""}`);
    res.json({ data: c });
  }));
  app.post("/api/studio/citas/:id/estado", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req);
    res.json({ data: await enFila(`studio:${studio.id}`, () => marcarCita(req.params.id, { studioId: studio.id, estado: req.body?.estado, quien: req.u.usuario })) });
  }));
  app.post("/api/studio/citas/:id/cobrar", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req), b = req.body || {};
    const c = await enFila(`studio:${studio.id}`, () => cobrarCita(req.params.id, { studioId: studio.id, metodo: b.metodo, monto: b.monto, referencia: b.referencia, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Cita cobrada", `${c.folio} · ${c.socio} · ${dinero(c.pago.monto)} · ${c.pago.metodo}`);
    res.json({ data: c });
  }));
  app.post("/api/studio/citas/:id/pago/anular", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req);
    const c = await enFila(`studio:${studio.id}`, () => anularPagoCita(req.params.id, { studioId: studio.id, motivo: req.body?.motivo, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Cobro de cita anulado", `${c.folio} · ${c.pagosAnulados.at(-1).motivoAnulacion}`);
    res.json({ data: c });
  }));
  app.post("/api/studio/citas/:id/devuelto", auth, deStudio, envolver(async (req, res) => {
    const studio = await exigir(req);
    const c = await enFila(`studio:${studio.id}`, () => marcarDevuelto(req.params.id, { studioId: studio.id, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Devolución de cita registrada", `${c.folio} · ${c.socio} · ${dinero(c.pagosAnulados.at(-1).monto)}`);
    res.json({ data: c });
  }));
}

/* ---------------- portal: rutas del cliente ---------------- */
export function registrarBarberiaPortal(app, { autSocio, envolver, enFila, avisarStudio }) {
  const soloBarberia = async (req, res, next) => {
    try {
      if (!R.esBarberia(req.studio)) return res.status(409).json({ error: "Las citas son solo para barberías." });
      if (!P.tieneModulo(await P.planDeStudio(req.studio), "citas")) return res.status(403).json({ error: "Las citas no vienen en el plan de esta barbería." });
      next();
    } catch (e) { next(e); }
  };
  const aut = [autSocio, soloBarberia];

  app.get("/api/socio/citas/disponibilidad", ...aut, envolver(async (req, res) => {
    const q = req.query, r = await disponibilidad({ studio: req.studio, servicioId: q.servicioId, fecha: String(q.fecha || ""), barberoId: String(q.barberoId || "") });
    res.json({ horas: r.horas });
  }));

  app.post("/api/socio/citas", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req, b = req.body || {};
    const c = await enFila(`studio:${studio.id}`, () => agendarCita({ studioId: studio.id, socioId: cuenta.socio_id, servicioId: b.servicioId, barberoId: b.barberoId || "", fecha: b.fecha, hora: b.hora, via: "portal", quien: "portal" }));
    avisarStudio(studio.id, { titulo: "Nueva cita desde el portal", texto: `${c.socio} · ${c.servicio} ${c.fecha} ${c.hora} con ${c.barbero}`, vista: "st_agenda" });
    res.json({ cita: publicaCita(c, studio) });
  }));

  app.post("/api/socio/citas/:id/cancelar", ...aut, envolver(async (req, res) => {
    const { studio, cuenta } = req;
    const c = await enFila(`studio:${studio.id}`, async () => {
      const previa = await docGet("st_citas", String(req.params.id));
      if (!previa || previa.studioId !== studio.id || previa.socioId !== cuenta.socio_id) no("Esa cita no existe.", 404);
      return cancelarCita(previa.id, { studioId: studio.id, quien: "portal", motivo: "Cancelada por el cliente desde el portal", via: "portal" });
    });
    avisarStudio(studio.id, { titulo: "Cita cancelada desde el portal", texto: `${c.socio} · ${c.servicio} ${c.fecha} ${c.hora}`, vista: "st_agenda" });
    res.json({ ok: true });
  }));
}
