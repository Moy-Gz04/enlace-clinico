/* Reglas de escritura por colección. Cada función recibe al usuario,
   el documento que ya existe (o null) y lo que manda el cliente, y devuelve
   el documento final que se guarda. Si algo no está permitido, lanza un
   Error con el mensaje que verá el usuario. El cliente nunca decide permisos. */
import { docsDe, docGet } from "./db.js";
import { conflicto, firmar, limpiar, limpiarTexto, randHex, aleatorio, durCita, esFecha, esHora, hoy } from "./util.js";

export class Rechazo extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const no = (msg, status = 403) => { throw new Rechazo(msg, status); };
const esAdmin = u => u.rol === "admin";
const esRecep = u => u.rol === "recepcion";
/* ¿el consultorio tiene el plan con secretaria propia? */
export async function tieneRecepcionPropia(doctorId) {
  const doc = doctorId ? await docGet("doctores", doctorId) : null; if (!doc) return false;
  const plan = await docGet("planes", doc.plan);
  return !!plan?.limites?.recepcionPropia;
}
async function exigirRecepcion(u, doctorId) {
  if (u.doctorId !== doctorId) no("Esto no pertenece a tu consultorio.");
  if (!await tieneRecepcionPropia(doctorId)) no("Tu consultorio no tiene el plan Administración.");
}
const tam = (o) => JSON.stringify(o).length;
const solo = (obj, claves) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => claves.includes(k)));

/* ---------------- doctores ---------------- */
const CAMPOS_MEDICO_DOCTOR = ["horario", "ausencias", "bloqueos", "descripcion", "servicios", "foto", "banner", "certificados"];
function sanearDoctor(d) {
  const out = { ...d };
  for (const k of ["nombre", "especialidad", "consultorio", "direccion", "email", "telefono", "cedula", "plan", "estado", "color"]) if (k in out) out[k] = limpiar(out[k], 160);
  if ("descripcion" in out) out.descripcion = limpiarTexto(out.descripcion, 900);
  if ("servicios" in out) out.servicios = (Array.isArray(out.servicios) ? out.servicios : []).map(s => limpiar(s, 40)).filter(Boolean).slice(0, 10);
  if ("certificados" in out) out.certificados = (Array.isArray(out.certificados) ? out.certificados : []).slice(0, 20).map(c => ({ ...c, nombre: limpiar(c.nombre, 90), institucion: limpiar(c.institucion, 90), anio: limpiar(c.anio, 4), tipo: c.tipo === "pdf" ? "pdf" : "img" }));
  for (const k of ["foto", "banner"]) if (out[k] && !/^data:image\/(jpeg|png|webp);base64,/.test(out[k])) delete out[k];
  for (const c of out.certificados || []) if (!/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(c.data || "")) no("Archivo de certificado no válido.", 400);
  if ("costoConsulta" in out) out.costoConsulta = Math.max(0, Number(out.costoConsulta) || 0);
  if ("cuota" in out) out.cuota = Math.max(0, Number(out.cuota) || 0);
  return out;
}
async function reglaDoctores(u, previo, nuevo, id) {
  if (esAdmin(u)) {
    const d = sanearDoctor({ ...nuevo, id });
    d.salaToken = previo?.salaToken || randHex(12);   // enlace de la sala de espera: no se adivina ni se cambia desde el cliente
    if (!d.nombre || d.nombre.length < 3) no("El nombre del médico es obligatorio.", 400);
    if (tam(d) > 9_000_000) no("El perfil es demasiado grande (fotos o certificados).", 413);
    return d;
  }
  if (esRecep(u)) {
    // la secretaria solo ajusta la disponibilidad del médico de su consultorio
    if (!previo) no("Solo la administración de Assistant registra médicos.");
    await exigirRecepcion(u, id);
    return sanearDoctor({ ...previo, ...solo(nuevo, ["horario", "ausencias", "bloqueos"]), id });
  }
  if (u.doctorId !== id || !previo) no("Solo puedes modificar tu propio perfil.");
  const d = sanearDoctor({ ...previo, ...solo(nuevo, CAMPOS_MEDICO_DOCTOR), id });
  if (tam(d) > 9_000_000) no("Tu perfil es demasiado grande. Quita algún certificado o usa imágenes más ligeras.", 413);
  return d;
}

/* ---------------- citas ---------------- */
const CAMPOS_MEDICO_CITA = ["estado", "motivoCancelacion", "canceladaPor", "cancelada", "avisoPendiente", "actualizado", "fecha", "hora"];
/* Campos que solo cambia el servidor (consulta, ticket, avisos automáticos): una copia vieja no los pisa */
const CAMPOS_SERVIDOR_CITA = ["usado", "enConsulta", "consulta", "consultaInicio", "folioTemporal", "aviso10", "token", "creado", "creadoPor"];
async function reglaCitas(u, previo, nuevo, id) {
  let c;
  if (esAdmin(u) || esRecep(u)) {
    if (esRecep(u)) { if (previo) await exigirRecepcion(u, previo.doctorId); await exigirRecepcion(u, nuevo.doctorId); }
    c = { ...(previo || {}), ...nuevo, id };
    for (const k of CAMPOS_SERVIDOR_CITA) { if (previo && k in previo) c[k] = previo[k]; else delete c[k]; }
    // la receta solo pasa de "por enviar" a "enviada", nunca al revés
    if (previo && "recetaPendiente" in previo) c.recetaPendiente = !!previo.recetaPendiente && nuevo.recetaPendiente !== false; else delete c.recetaPendiente;
    if (previo?.estado === "atendida") c.estado = "atendida";
    else if (c.estado === "atendida" && esRecep(u)) no("Solo el médico marca una cita como atendida.");
    if (!previo) { c.token = randHex(8); c.creadoPor = u.usuario; c.creado = new Date().toISOString(); }
  } else {
    if (!previo || previo.doctorId !== u.doctorId) no("Esta cita no pertenece a tu consultorio.");
    const cambios = solo(nuevo, CAMPOS_MEDICO_CITA);
    if (previo.estado === "atendida" && cambios.estado && cambios.estado !== "atendida") no("Esta cita ya fue atendida.", 409);
    if (cambios.estado && !["atendida", "cancelada", previo.estado].includes(cambios.estado)) no("No puedes cambiar la cita a ese estado.");
    if (previo.usado && (cambios.fecha || cambios.hora) && (cambios.fecha !== previo.fecha || cambios.hora !== previo.hora)) no("Esta cita ya pasó a consulta; no se puede cambiar de hora.");
    if (cambios.estado === "cancelada" && previo.estado !== "cancelada" && limpiar(cambios.motivoCancelacion, 200).length < 5) no("Escribe el motivo de la cancelación.", 400);
    c = { ...previo, ...cambios, id };
    if (c.estado === "cancelada" && previo.estado !== "cancelada") { c.motivoCancelacion = limpiar(c.motivoCancelacion, 200); c.canceladaPor = u.usuario; c.cancelada = new Date().toISOString(); c.avisoPendiente = true; c.avisoTipo = "cancelada"; }
    // el médico movió la hora: la recepción debe avisar al paciente y mandarle su ticket nuevo
    else if (c.estado === "confirmada" && (c.fecha !== previo.fecha || c.hora !== previo.hora)) { c.avisoPendiente = true; c.avisoTipo = "cambio"; c.horaAnterior = `${previo.fecha} ${previo.hora}`; }
  }
  const doc = await docGet("doctores", c.doctorId);
  if (!doc) no("El médico de la cita no existe.", 400);
  if (!esFecha(c.fecha) || !esHora(c.hora)) no("Fecha u hora no válida.", 400);
  c.paciente = { nombre: limpiar(c.paciente?.nombre, 90), telefono: limpiar(c.paciente?.telefono, 20), edad: limpiar(c.paciente?.edad, 3), motivo: limpiar(c.paciente?.motivo, 90) };
  if (c.paciente.nombre.length < 3) no("El nombre del paciente es obligatorio.", 400);
  c.notas = limpiarTexto(c.notas, 600);
  if (c.pacienteId) { const p = await docGet("pacientes", String(c.pacienteId)); if (!p || p.doctorId !== c.doctorId) delete c.pacienteId; }
  c.duracion = durCita(c, doc);
  if (!["confirmada", "atendida", "cancelada"].includes(c.estado)) c.estado = "confirmada";
  const todas = await docsDe("citas", "doctorId", c.doctorId);
  // límites del plan del médico (los mismos que muestra la app, ahora también en el servidor)
  const plan = await docGet("planes", doc.plan), L = plan?.limites || {};
  if (!previo) {
    if (doc.estado === "pausada") no("La suscripción de este médico está pausada.", 409);
    if (plan?.prueba) {
      if (doc.pruebaHasta && doc.pruebaHasta < hoy()) no("La prueba gratis terminó. Elige un plan para seguir recibiendo citas.", 409);
      if (L.citasMes && todas.filter(o => o.estado !== "cancelada" && (!doc.pruebaInicio || (o.creado || "") >= doc.pruebaInicio)).length >= L.citasMes) no(`Se alcanzó el límite de ${L.citasMes} citas de la prueba gratis.`, 409);
    } else if (L.citasMes && todas.filter(o => o.estado !== "cancelada" && o.fecha.slice(0, 7) === c.fecha.slice(0, 7)).length >= L.citasMes) no(`El plan ${plan.nombre} incluye ${L.citasMes} citas al mes y ya se alcanzaron.`, 409);
  } else if ((previo.fecha !== c.fecha || previo.hora !== c.hora) && L.reagendar === false) no(`Reagendar no está incluido en el plan ${plan?.nombre || "actual"}.`, 409);
  // folio único
  if (!c.folio || (await docsDe("citas", "folio", c.folio)).some(o => o.id !== id)) {
    const d = new Date(); c.folio = `EC-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-${aleatorio(5)}`;
  }
  // el horario solo se valida cuando la cita queda (o vuelve a quedar) confirmada en un horario nuevo
  const cambiaHorario = !previo || previo.fecha !== c.fecha || previo.hora !== c.hora || (previo.estado !== "confirmada" && c.estado === "confirmada");
  if (c.estado === "confirmada" && cambiaHorario) {
    const motivo = conflicto(doc, c.fecha, c.hora, todas, id, c.duracion);
    if (motivo) no(motivo, 409);
    if (previo && (previo.fecha !== c.fecha || previo.hora !== c.hora)) { c.token = randHex(8); delete c.aviso10; delete c.folioTemporal; }   // reagendar invalida el ticket anterior y reinicia el recordatorio
  }
  if (!c.token) c.token = randHex(8);
  c.firma = firmar(c);
  return c;
}

/* ---------------- planes ---------------- */
async function reglaPlanes(u, previo, nuevo, id) {
  if (!esAdmin(u)) no("Solo la recepción puede modificar los planes.");
  const p = { ...nuevo, id };
  p.nombre = limpiar(p.nombre, 40); if (p.nombre.length < 2) no("El plan necesita nombre.", 400);
  p.lema = limpiar(p.lema, 110);
  p.precio = Math.max(0, Number(p.precio) || 0);
  p.incluye = (p.incluye || []).map(t => limpiar(t, 90)).filter(Boolean).slice(0, 12);
  p.excluye = (p.excluye || []).map(t => limpiar(t, 90)).filter(Boolean).slice(0, 12);
  return p;
}

/* ---------------- solicitudes de cambio de plan ---------------- */
async function reglaSolicitudes(u, previo, nuevo, id) {
  if (esAdmin(u)) return { ...(previo || {}), ...nuevo, id };
  if (esRecep(u)) no("Solo el médico puede solicitar un cambio de plan.");
  if (previo) no("Tu recepción revisará tu solicitud.");
  if (nuevo.doctorId !== u.doctorId) no("Solo puedes solicitar cambios para tu propio plan.");
  const plan = await docGet("planes", nuevo.a); if (!plan || plan.activo === false) no("Ese plan no está disponible.", 400);
  const pendientes = (await docsDe("solicitudes", "doctorId", u.doctorId)).filter(s => s.estado === "pendiente");
  if (pendientes.length) no("Ya tienes una solicitud pendiente.", 409);
  return { id, doctorId: u.doctorId, de: limpiar(nuevo.de, 40), a: plan.id, nota: limpiarTexto(nuevo.nota, 240), estado: "pendiente", fecha: new Date().toISOString() };
}

/* ---------------- mensajes ---------------- */
async function reglaMensajes(u, previo, nuevo, id) {
  if (esRecep(u)) no("Los mensajes con Assistant son del médico.");
  if (previo) {
    // un mensaje ya enviado solo cambia su marca de "leído" por quien lo recibe
    const m = { ...previo };
    if (esAdmin(u) && previo.de === "medico" && nuevo.leidoAdmin) { m.leidoAdmin = true; m.leidoAdminEn = new Date().toISOString(); }
    if (!esAdmin(u) && previo.conv === u.doctorId && previo.de === "admin" && nuevo.leidoMedico) { m.leidoMedico = true; m.leidoMedicoEn = new Date().toISOString(); }
    return m;
  }
  const conv = esAdmin(u) ? nuevo.conv : u.doctorId;
  if (!await docGet("doctores", conv)) no("La conversación no existe.", 400);
  const texto = limpiarTexto(nuevo.texto, 1000);
  let citaId = null;
  if (nuevo.citaId) { const c = await docGet("citas", nuevo.citaId); if (!c || c.doctorId !== conv) no("Esa cita no pertenece a esta conversación.", 400); citaId = c.id; }
  if (!texto && !citaId) no("El mensaje está vacío.", 400);
  return { id, conv, de: esAdmin(u) ? "admin" : "medico", autor: u.usuario, texto, citaId, aviso: esAdmin(u) && !!nuevo.aviso,
    fecha: new Date().toISOString(), leidoAdmin: esAdmin(u), leidoMedico: !esAdmin(u) };
}

/* ---------------- pacientes (expediente) ----------------
   Los registra la secretaria del consultorio; el médico puede completar
   antecedentes y notas clínicas; Assistant (admin) puede verlos y corregirlos. */
async function reglaPacientes(u, previo, nuevo, id) {
  const doctorId = previo?.doctorId || nuevo.doctorId;
  if (esRecep(u)) await exigirRecepcion(u, doctorId);
  else if (!esAdmin(u)) { if (u.doctorId !== doctorId) no("Este paciente no pertenece a tu consultorio."); if (!await tieneRecepcionPropia(doctorId)) no("El expediente es parte del plan Administración."); }
  if (!await docGet("doctores", doctorId)) no("El médico no existe.", 400);
  const p = { ...(previo || {}), ...nuevo, id, doctorId };
  p.nombre = limpiar(p.nombre, 90); if (p.nombre.length < 3) no("El nombre del paciente es obligatorio.", 400);
  p.telefono = limpiar(p.telefono, 20); p.correo = limpiar(p.correo, 80);
  p.nacimiento = esFecha(p.nacimiento) ? p.nacimiento : "";
  p.sexo = ["F", "M", "O"].includes(p.sexo) ? p.sexo : "";
  p.sangre = limpiar(p.sangre, 4);
  for (const k of ["alergias", "antecedentes", "medicamentos"]) p[k] = limpiarTexto(p[k], 600);
  p.notas = limpiarTexto(p.notas, 1500);
  if (!previo) { p.creado = new Date().toISOString(); p.creadoPor = u.usuario; }
  else { p.creado = previo.creado; p.creadoPor = previo.creadoPor; }
  p.actualizado = new Date().toISOString();
  return p;
}

/* ---------------- cobros (caja del consultorio) ----------------
   Solo la secretaria registra cobros. Un cobro no se borra: se anula con motivo. */
const METODOS = ["efectivo", "tarjeta", "transferencia"];
async function reglaCobros(u, previo, nuevo, id) {
  if (!esRecep(u) && !esAdmin(u)) no("Solo la recepción del consultorio registra cobros.");
  const doctorId = previo?.doctorId || nuevo.doctorId;
  if (esRecep(u)) await exigirRecepcion(u, doctorId);
  if (previo) {
    if (previo.anulado) no("Este cobro ya fue anulado.", 409);
    if (!nuevo.anulado) no("Un cobro registrado no se modifica; anúlalo y regístralo de nuevo.", 409);
    const motivo = limpiar(nuevo.motivoAnulacion, 160); if (motivo.length < 5) no("Escribe el motivo de la anulación.", 400);
    return { ...previo, anulado: true, motivoAnulacion: motivo, anuladoPor: u.usuario, anuladoEn: new Date().toISOString() };
  }
  if (!await docGet("doctores", doctorId)) no("El médico no existe.", 400);
  const monto = Math.round((Number(nuevo.monto) || 0) * 100) / 100;
  if (!(monto > 0) || monto > 1_000_000) no("Escribe un monto válido.", 400);
  if (!METODOS.includes(nuevo.metodo)) no("Elige la forma de pago.", 400);
  let citaId = null, pacienteId = null, paciente = limpiar(nuevo.paciente, 90);
  if (nuevo.citaId) {
    const c = await docGet("citas", String(nuevo.citaId)); if (!c || c.doctorId !== doctorId) no("Esa cita no es de este consultorio.", 400);
    if ((await docsDe("cobros", "citaId", c.id)).some(o => !o.anulado)) no("Esa cita ya tiene un cobro registrado.", 409);
    citaId = c.id; paciente = c.paciente?.nombre || paciente; pacienteId = c.pacienteId || null;
  }
  if (nuevo.pacienteId && !pacienteId) { const p = await docGet("pacientes", String(nuevo.pacienteId)); if (p && p.doctorId === doctorId) { pacienteId = p.id; paciente = paciente || p.nombre; } }
  if (paciente.length < 3) no("Indica a qué paciente corresponde el cobro.", 400);
  return { id, doctorId, citaId, pacienteId, paciente, concepto: limpiar(nuevo.concepto, 90) || "Consulta", monto, metodo: nuevo.metodo,
    referencia: limpiar(nuevo.referencia, 40), fecha: new Date().toISOString(), dia: hoy(), cobradoPor: u.usuario, anulado: false };
}

/* ---------------- pagos de la mensualidad (médico → Assistant) ----------------
   Solo Assistant los registra, siempre con evidencia (foto del efectivo o comprobante
   de la transferencia). No se borran ni se editan: se anulan con motivo. */
const METODOS_PAGO = ["efectivo", "transferencia"];
async function reglaPagos(u, previo, nuevo, id) {
  if (!esAdmin(u)) no("Solo Assistant registra los pagos de la mensualidad.");
  if (previo) {
    if (previo.anulado) no("Este pago ya fue anulado.", 409);
    if (!nuevo.anulado) no("Un pago registrado no se modifica; anúlalo y regístralo de nuevo.", 409);
    const motivo = limpiar(nuevo.motivoAnulacion, 160); if (motivo.length < 5) no("Escribe el motivo de la anulación.", 400);
    return { ...previo, anulado: true, motivoAnulacion: motivo, anuladoPor: u.usuario, anuladoEn: new Date().toISOString() };
  }
  const doc = await docGet("doctores", String(nuevo.doctorId || "")); if (!doc) no("El médico no existe.", 400);
  const monto = Math.round((Number(nuevo.monto) || 0) * 100) / 100;
  if (!(monto > 0) || monto > 1_000_000) no("Escribe un monto válido.", 400);
  if (!METODOS_PAGO.includes(nuevo.metodo)) no("Elige si fue en efectivo o por transferencia.", 400);
  if (!esFecha(nuevo.fechaPago) || nuevo.fechaPago > hoy()) no("La fecha de pago no es válida.", 400);
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(nuevo.evidencia || "")) no(nuevo.metodo === "efectivo" ? "Agrega la foto del efectivo." : "Agrega el comprobante de la transferencia.", 400);
  if (nuevo.evidencia.length > 2_500_000) no("La imagen es demasiado pesada.", 400);
  return { id, doctorId: doc.id, medico: doc.nombre, folio: "PG-" + aleatorio(6), monto, metodo: nuevo.metodo, fechaPago: nuevo.fechaPago,
    referencia: limpiar(nuevo.referencia, 40), nota: limpiar(nuevo.nota, 160), evidencia: nuevo.evidencia,
    periodoHasta: esFecha(nuevo.periodoHasta) ? nuevo.periodoHasta : null, periodoAnterior: esFecha(nuevo.periodoAnterior) ? nuevo.periodoAnterior : null, plan: limpiar(doc.plan, 40),
    registrado: new Date().toISOString(), registradoPor: u.usuario, anulado: false };
}

/* ---------------- configuración general (datos bancarios) ---------------- */
async function reglaConfig(u, previo, nuevo, id) {
  if (!esAdmin(u)) no("Solo la recepción puede cambiar la configuración.");
  if (id !== "general") no("Configuración no válida.", 400);
  const b = nuevo.banco || {};
  return { id, banco: { banco: limpiar(b.banco, 40), titular: limpiar(b.titular, 80), clabe: limpiar(b.clabe, 18).replace(/\D/g, ""), cuenta: limpiar(b.cuenta, 20), tarjeta: limpiar(b.tarjeta, 19), concepto: limpiar(b.concepto, 80) } };
}

export const REGLAS = { doctores: reglaDoctores, citas: reglaCitas, planes: reglaPlanes, solicitudes: reglaSolicitudes, mensajes: reglaMensajes, config: reglaConfig, pacientes: reglaPacientes, cobros: reglaCobros, pagos: reglaPagos };

export function puedeBorrar(u, col, previo) {
  if (esAdmin(u)) return true;
  if (col === "solicitudes" && u.rol === "medico" && previo?.doctorId === u.doctorId && previo.estado === "pendiente") return true;
  return false;
}
