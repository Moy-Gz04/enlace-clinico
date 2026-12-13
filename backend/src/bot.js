/* Bot de WhatsApp: agenda citas en Assistant con las mismas reglas que la recepción.
   n8n recibe el mensaje (Evolution API / Meta) y llama a POST /api/bot/mensaje con X-Bot-Token.
   La conversación vive aquí (tabla bot_conv); la cita se guarda con REGLAS.citas, así que valida
   horario del médico, choques, ausencias, bloqueos, límites del plan y pausa por falta de pago. */
import { q, docsDe, docGet, docPut } from "./db.js";
import { REGLAS, Rechazo } from "./rules.js";
import { hora12 } from "./avisos.js";
import QRCode from "qrcode";
import { ticketPng, qrTexto } from "./ticket.js";
import { hoy, addDays, fromYmd, hhmm, conflicto, rangoDelDia, enAusencia, limpiar, igualSeguro, randHex } from "./util.js";

const USUARIO_BOT = { rol: "admin", usuario: "whatsapp", id: "bot-whatsapp" };
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_L = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaBonita = f => { const d = fromYmd(f); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
const fechaLarga = f => { const d = fromYmd(f), h = hoy(); const pre = f === h ? "hoy, " : f === addDays(h, 1) ? "mañana, " : ""; return `${pre}${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES_L[d.getMonth()]}`; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const MENU = "¿Qué quieres hacer? Escribe el *número* o la *palabra*:\n\n1️⃣ *Agendar* una cita nueva\n2️⃣ *Mis citas* — ver las que tienes\n3️⃣ *Cancelar* una cita\n4️⃣ *Ticket* — recibir tu ticket con QR\n\nℹ️ Escribe *ayuda* cuando quieras.";
const VOLVER = "\n\n↩️ Escribe *0* para volver al menú.";
const AYUDA = "ℹ️ *Cómo usar este chat*\n\n• Responde con el *número* de la opción que quieras.\n• También entiendo estas palabras:\n   *agendar* · *mis citas* · *cancelar* · *ticket* · *menú*\n• Para cancelar rápido, escribe el *folio* de tu cita (ej. EC-2612-ABC12).\n• *0* te regresa al menú desde cualquier paso.\n\n";
const MAX_HORAS = 15, DIAS_BUSQUEDA = 21;

/* Número de WhatsApp → 10 dígitos de México (5216671234567 / 526671234567 → 6671234567) */
const telMx = t => { const d = String(t || "").replace(/\D/g, ""); return /^521?\d{10}$/.test(d) ? d.slice(-10) : d.slice(0, 20); };

async function medicosDisponibles() {
  return (await docsDe("doctores")).filter(d => d.estado !== "pausada" && d.horario && !d.ejemplo)
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

/* Días con al menos un horario libre y las horas libres de un día */
function horasLibres(doc, fecha, citas) {
  const r = rangoDelDia(doc, fecha); if (!r || enAusencia(doc, fecha)) return [];
  const libres = [];
  for (let m = r.inicio; m + r.dur <= r.fin; m += r.dur) { const h = hhmm(m); if (!conflicto(doc, fecha, h, citas, null, r.dur)) libres.push(h); }
  return libres;
}
async function diasLibres(doc, max = 6) {
  const citas = await docsDe("citas", "doctorId", doc.id), out = [];
  for (let i = 0; i < DIAS_BUSQUEDA && out.length < max; i++) {
    const f = addDays(hoy(), i), libres = horasLibres(doc, f, citas);
    if (libres.length) out.push({ fecha: f, libres: libres.length });
  }
  return out;
}
async function misCitas(waId) {
  const t = hoy();
  return (await docsDe("citas", "waId", waId)).filter(c => c.estado === "confirmada" && c.fecha >= t)
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

async function tarjeta(c, n = null) {
  const doc = await docGet("doctores", c.doctorId);
  return `${n ? `*${n}.* ` : ""}📅 *${cap(fechaLarga(c.fecha))}* · 🕐 *${hora12(c.hora)}*\n` +
    `👨‍⚕️ ${doc?.nombre || "Médico"}${doc?.especialidad ? ` · ${doc.especialidad}` : ""}\n` +
    `👤 Paciente: ${c.paciente?.nombre || "—"}\n` +
    `📝 Motivo: ${c.paciente?.motivo || "Consulta"}\n` +
    (doc?.consultorio ? `📍 ${doc.consultorio}${doc.direccion ? `, ${doc.direccion}` : ""}\n` : "") +
    `🔖 Folio: ${c.folio}`;
}

async function ticket(c, encabezado = "🎫 *Tu ticket de cita*") {
  const doc = await docGet("doctores", c.doctorId);
  let png;
  try { png = await ticketPng(c, doc); }   // el mismo ticket que descarga la app
  catch (e) { console.error("ticket PNG:", e.message); png = await QRCode.toBuffer(qrTexto(c, doc), { errorCorrectionLevel: "M", margin: 3, width: 720, color: { dark: "#10242A", light: "#FFFFFF" } }); }
  const caption = `${encabezado}\n\n👨‍⚕️ ${doc?.nombre || ""}${doc?.especialidad ? ` · ${doc.especialidad}` : ""}\n📅 ${fechaBonita(c.fecha)}, ${hora12(c.hora)}\n👤 ${c.paciente?.nombre}\n🔖 Folio *${c.folio}*${doc?.consultorio ? `\n📍 ${doc.consultorio}${doc.direccion ? `, ${doc.direccion}` : ""}` : ""}\n\nMuestra este código QR en la recepción al llegar. Llega 10 minutos antes.`;
  return { base64: png.toString("base64"), mimetype: "image/png", fileName: `Ticket ${c.folio}.png`, caption };
}

async function leerConv(waId) {
  const r = await q(`SELECT estado, datos FROM bot_conv WHERE wa_id=$1 AND actualizado > now() - interval '2 hours'`, [waId]);
  return r.rows[0] || { estado: "nuevo", datos: {} };
}
const guardarConv = (waId, estado, datos) => q(`INSERT INTO bot_conv (wa_id, estado, datos, actualizado) VALUES ($1,$2,$3,now())
  ON CONFLICT (wa_id) DO UPDATE SET estado=EXCLUDED.estado, datos=EXCLUDED.datos, actualizado=now()`, [waId, estado, datos]);

export async function registrarBot(app, { envolver, enFila, enviarPush, destinoRecepcion }) {
  await q(`CREATE TABLE IF NOT EXISTS bot_conv (wa_id TEXT PRIMARY KEY, estado TEXT NOT NULL, datos JSONB NOT NULL DEFAULT '{}', actualizado TIMESTAMPTZ NOT NULL DEFAULT now())`);

  const soloBot = (req, res, next) => {
    const tk = process.env.BOT_TOKEN;
    if (!tk || !igualSeguro(String(req.get("x-bot-token") || ""), tk)) return res.status(401).json({ error: "No autorizado." });
    next();
  };

  app.post("/api/bot/mensaje", soloBot, envolver(async (req, res) => {
    const waId = String(req.body?.telefono || "").replace(/\D/g, "").slice(0, 20);
    const original = limpiar(req.body?.texto, 300);
    if (!waId || !original) return res.json({ respuesta: null });
    const t = original.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    const num = /^\d{1,2}$/.test(t) ? Number(t) : null;
    let { estado, datos } = await leerConv(waId);
    let resp = "", imagen = null;
    const ir = async (e, d, texto) => { estado = e; datos = d; resp = texto; };

    const ofrecerMedicos = async () => {
      const meds = await medicosDisponibles();
      if (!meds.length) return ir("menu", {}, `😕 Por ahora no hay agenda disponible. Intenta más tarde.\n\n${MENU}`);
      if (meds.length === 1) return ofrecerDias(meds[0].id);
      return ir("medico", { medicos: meds.map(m => m.id) }, "🩺 *Agendar cita — paso 1 de 5*\n¿Con qué médico quieres tu cita?\n\n" + meds.map((m, i) => `*${i + 1}.* ${m.nombre}${m.especialidad ? `\n     ${m.especialidad}` : ""}${m.consultorio ? ` · ${m.consultorio}` : ""}`).join("\n") + "\n\nResponde con el número del médico." + VOLVER);
    };
    const ofrecerDias = async (doctorId, extra = "") => {
      const doc = await docGet("doctores", doctorId);
      const dias = doc ? await diasLibres(doc) : [];
      if (!dias.length) return ir("menu", {}, `${extra}😕 ${doc?.nombre || "El médico"} no tiene horarios libres en las próximas semanas.\n\n${MENU}`);
      return ir("dia", { doctorId, dias: dias.map(d => d.fecha) }, `${extra}📅 *Agendar cita — paso 2 de 5*\n👨‍⚕️ ${doc.nombre}${doc.especialidad ? ` · ${doc.especialidad}` : ""}\n\n¿Qué día te acomoda?\n\n` + dias.map((d, i) => `*${i + 1}.* ${cap(fechaLarga(d.fecha))} — ${d.libres} horario${d.libres === 1 ? "" : "s"} libre${d.libres === 1 ? "" : "s"}`).join("\n") + "\n\nResponde con el número del día." + VOLVER);
    };
    const ofrecerHoras = async (doctorId, fecha) => {
      const doc = await docGet("doctores", doctorId);
      const horas = horasLibres(doc, fecha, await docsDe("citas", "doctorId", doctorId)).slice(0, MAX_HORAS);
      if (!horas.length) return ofrecerDias(doctorId, "😕 Ese día ya se llenó.\n\n");
      return ir("hora", { doctorId, fecha, horas }, `🕐 *Agendar cita — paso 3 de 5*\nHorarios libres el *${fechaLarga(fecha)}*:\n\n` + horas.map((h, i) => `*${i + 1}.* ${hora12(h)}`).join("\n") + "\n\nResponde con el número de la hora.\n🔙 Escribe *dias* para elegir otro día." + VOLVER);
    };
    const listarCitas = async (accion) => {
      const cs = await misCitas(waId);
      if (!cs.length) return ir("menu", {}, `📭 No tienes citas próximas agendadas con este número.\n\n${MENU}`);
      const tarjetas = (await Promise.all(cs.map((c, i) => tarjeta(c, cs.length > 1 || accion !== "ver" ? i + 1 : null)))).join("\n\n");
      if (accion === "ver") return ir("menu", {}, `📋 *Tus próximas citas (${cs.length})*\n\n${tarjetas}\n\n${MENU}`);
      if (accion === "cancelar") return ir("cancelar", { citas: cs.map(c => c.id) }, `❌ *Cancelar una cita*\nEstas son tus citas próximas:\n\n${tarjetas}\n\n¿Cuál ya no necesitas? Responde con su *número*.` + VOLVER);
      if (cs.length === 1) { imagen = await ticket(cs[0]); return ir("menu", {}, imagen.caption); }
      return ir("ticket", { citas: cs.map(c => c.id) }, `🎫 *Recibir ticket*\n\n${tarjetas}\n\n¿De qué cita quieres tu ticket? Responde con su *número*.` + VOLVER);
    };
    const pedirConfirmCancel = async (c) => ir("confirmarCancel", { citaId: c.id }, `⚠️ *¿Seguro que quieres cancelar esta cita?*\n\n${await tarjeta(c)}\n\n1️⃣ *Sí*, cancelarla\n2️⃣ *No*, conservarla`);

    // comandos que funcionan en cualquier momento
    const CMD = { hola: "menu", menu: "menu", inicio: "menu", "0": "menu", buenas: "menu", "buenos dias": "menu", "buenas tardes": "menu", "buenas noches": "menu",
      ayuda: "ayuda", "?": "ayuda", agendar: "agendar", "nueva cita": "agendar", "agendar cita": "agendar", "mis citas": "ver", "ver mis citas": "ver", "ver citas": "ver",
      cancelar: "cancelar", "cancelar cita": "cancelar", ticket: "ticket", "mi ticket": "ticket", "recibir ticket": "ticket" };
    const folio = original.toUpperCase().match(/\bEC-\d{4}-[A-Z0-9]{5}\b/);
    const enCaptura = ["nombre", "motivo"].includes(estado);   // aquí el texto libre es la respuesta, no un comando
    const cmd = CMD[t] && !(enCaptura && !["0", "menu", "hola", "inicio", "ayuda", "?"].includes(t)) ? CMD[t] : null;

    if (estado === "nuevo" && !cmd) await ir("menu", {}, `¡Hola! 👋 Soy el asistente de citas de *Assistant*.\nTe ayudo a agendar, consultar o cancelar tus citas.\n\n${MENU}`);
    else if (cmd === "menu") await ir("menu", {}, `${estado === "nuevo" ? "¡Hola! 👋 Soy el asistente de citas de *Assistant*.\nTe ayudo a agendar, consultar o cancelar tus citas.\n\n" : "🏠 *Menú principal*\n\n"}${MENU}`);
    else if (cmd === "ayuda") resp = AYUDA + (["menu", "nuevo"].includes(estado) ? MENU : "↪️ *Seguimos donde ibas:* responde a la última pregunta 🙂");   // no se pierde el avance
    else if (cmd === "agendar" || (estado === "menu" && num === 1)) await ofrecerMedicos();
    else if (cmd === "ver" || (estado === "menu" && num === 2)) await listarCitas("ver");
    else if (cmd === "cancelar" || (estado === "menu" && num === 3)) await listarCitas("cancelar");
    else if (cmd === "ticket" || (estado === "menu" && num === 4)) await listarCitas("ticket");
    else if (folio && !enCaptura) {
      const c = (await docsDe("citas", "folio", folio[0]))[0];
      if (c && c.waId === waId && c.estado === "confirmada" && c.fecha >= hoy()) await pedirConfirmCancel(c);
      else resp = `No encontré una cita activa con el folio *${folio[0]}* en este número.\n\n${MENU}`;
    } else if (estado === "menu") resp = `🤔 No entendí tu mensaje.\n\n${MENU}`;
    else if (estado === "ticket") {
      const ids = datos.citas || [];
      const c = num >= 1 && num <= ids.length ? await docGet("citas", ids[num - 1]) : null;
      if (c && c.waId === waId && c.estado === "confirmada") { imagen = await ticket(c); await ir("menu", {}, imagen.caption); }
      else resp = `Responde con el número de la cita (del 1 al ${ids.length}).` + VOLVER;
    } else if (estado === "medico") {
      const ids = datos.medicos || [];
      if (num >= 1 && num <= ids.length) await ofrecerDias(ids[num - 1]); else resp = `Responde con el número del médico (del 1 al ${ids.length}).` + VOLVER;
    } else if (estado === "dia") {
      const dias = datos.dias || [];
      if (num >= 1 && num <= dias.length) await ofrecerHoras(datos.doctorId, dias[num - 1]); else resp = `Responde con el número del día (del 1 al ${dias.length}).` + VOLVER;
    } else if (estado === "hora") {
      const horas = datos.horas || [];
      if (t === "dias" || t === "días" || t === "otro dia") await ofrecerDias(datos.doctorId);
      else if (num >= 1 && num <= horas.length) await ir("nombre", { ...datos, hora: horas[num - 1] }, `✅ Elegiste *${fechaLarga(datos.fecha)}, ${hora12(horas[num - 1])}*.\n\n👤 *Agendar cita — paso 4 de 5*\n¿Cuál es el *nombre completo del paciente*?\n(La persona que va a consulta)`);
      else resp = `Responde con el número de la hora (del 1 al ${horas.length}), o *dias* para cambiar de día.` + VOLVER;
    } else if (estado === "nombre") {
      const nombre = original.replace(/\s+/g, " ").slice(0, 90);
      if (nombre.length < 3 || /^\d+$/.test(nombre)) resp = "✍️ Escribe el *nombre completo* del paciente, por favor (por ejemplo: María López Hernández).";
      else await ir("edad", { ...datos, nombre }, `👍 Gracias.\n\n🎂 ¿Qué *edad* tiene ${nombre.split(" ")[0]}?\nEscribe solo el número (ej. 34), o *omitir*.`);
    } else if (estado === "edad") {
      const sig = "📝 *Agendar cita — paso 5 de 5*\n¿Cuál es el *motivo de la consulta*?\nPor ejemplo: revisión general, dolor de garganta, limpieza dental…\nO escribe *omitir*.";
      if (t === "omitir") await ir("motivo", { ...datos, edad: "" }, sig);
      else if (/^\d{1,3}$/.test(t) && Number(t) <= 120) await ir("motivo", { ...datos, edad: t }, sig);
      else resp = "Escribe la edad solo con números (por ejemplo *34*), o *omitir*.";
    } else if (estado === "motivo") {
      const motivo = t === "omitir" ? "" : original.slice(0, 90);
      const doc = await docGet("doctores", datos.doctorId);
      await ir("confirmar", { ...datos, motivo }, `🔎 *Revisa que todo esté bien:*\n\n📅 ${cap(fechaLarga(datos.fecha))} · 🕐 ${hora12(datos.hora)}\n👨‍⚕️ ${doc?.nombre || ""}${doc?.especialidad ? ` · ${doc.especialidad}` : ""}\n👤 ${datos.nombre}${datos.edad ? `, ${datos.edad} años` : ""}\n📝 ${motivo || "Consulta"}\n📱 ${telMx(waId)}${doc?.consultorio ? `\n📍 ${doc.consultorio}` : ""}\n\n1️⃣ *Confirmar* la cita\n2️⃣ Elegir *otro horario*\n0️⃣ *No agendar* y volver al menú`);
    } else if (estado === "confirmar") {
      if (num === 2) await ofrecerDias(datos.doctorId);
      else if (num === 1 || ["si", "sí", "confirmar", "confirmo"].includes(t)) {
        const id = "cit-" + randHex(6);
        const cuerpo = { id, doctorId: datos.doctorId, fecha: datos.fecha, hora: datos.hora, estado: "confirmada", canal: "whatsapp", waId,
          paciente: { nombre: datos.nombre, telefono: telMx(waId), edad: datos.edad || "", motivo: datos.motivo || "" }, notas: "" };
        try {
          const cita = await enFila(`citas:${datos.doctorId}`, async () => {
            const c = await REGLAS.citas(USUARIO_BOT, null, cuerpo, id);
            c.creadoPor = "whatsapp";
            await docPut("citas", id, c); return c;
          });
          imagen = await ticket(cita, "✅ *¡Listo, tu cita quedó confirmada!*\nEste es tu ticket: muéstralo en la recepción al llegar.");
          await ir("menu", {}, imagen.caption);
          enviarPush({ doctorId: cita.doctorId }, { titulo: "Nueva cita por WhatsApp", texto: `${cita.paciente.nombre} · ${cita.fecha.split("-").reverse().join("/")} ${hora12(cita.hora)}`, vista: "agenda", etiqueta: "cita-" + id }).catch(() => {});
        } catch (e) {
          if (!(e instanceof Rechazo)) throw e;
          if (e.status === 409 && /Choca|pasó|ausente|no atiende|Fuera del horario|no disponible/.test(e.message)) await ofrecerDias(datos.doctorId, "😕 Alguien acaba de ocupar ese horario. Elige otro:\n\n");
          else await ir("menu", {}, `😕 No se pudo agendar: ${e.message}\n\n${MENU}`);
        }
      } else resp = "Responde *1* para confirmar, *2* para elegir otro horario o *0* para volver al menú.";
    } else if (estado === "cancelar") {
      const ids = datos.citas || [];
      const c = num >= 1 && num <= ids.length ? await docGet("citas", ids[num - 1]) : null;
      if (c && c.waId === waId && c.estado === "confirmada") await pedirConfirmCancel(c);
      else resp = `Responde con el número de la cita que quieres cancelar (del 1 al ${ids.length}).` + VOLVER;
    } else if (estado === "confirmarCancel") {
      if (num === 2 || t === "no") await ir("menu", {}, `👌 Perfecto, tu cita sigue en pie.\n\n${MENU}`);
      else if (num === 1 || t === "si" || t === "sí") {
        const id = datos.citaId;
        try {
          const c = await enFila(`citas:${(await docGet("citas", id))?.doctorId}`, async () => {
            const previo = await docGet("citas", id);
            if (!previo || previo.waId !== waId || previo.estado !== "confirmada") throw new Rechazo("Esa cita ya no se puede cancelar (quizá ya estaba cancelada o atendida).", 409);
            const nuevo = { ...previo, estado: "cancelada", motivoCancelacion: "Cancelada por el paciente vía WhatsApp", canceladaPor: "whatsapp", cancelada: new Date().toISOString() };
            const final = await REGLAS.citas(USUARIO_BOT, previo, nuevo, id);
            await docPut("citas", id, final); return final;
          });
          const doc = await docGet("doctores", c.doctorId);
          await ir("menu", {}, `✅ *Cita cancelada*\n\nCancelamos tu cita del *${fechaLarga(c.fecha)}, ${hora12(c.hora)}* con ${doc?.nombre || "el médico"} (folio ${c.folio}). Ya avisamos al consultorio.\n\n¿Quieres agendar en otra fecha? Escribe *agendar* o *1*.\n\n${MENU}`);
          destinoRecepcion(c.doctorId).then(dest => enviarPush(dest, { titulo: "Cita cancelada por WhatsApp", texto: `${c.paciente?.nombre} · ${c.fecha.split("-").reverse().join("/")} ${hora12(c.hora)}`, vista: "agenda" })).catch(() => {});
        } catch (e) {
          if (!(e instanceof Rechazo)) throw e;
          await ir("menu", {}, `😕 ${e.message}\n\n${MENU}`);
        }
      } else resp = "Responde *1* para cancelarla o *2* para conservarla.";
    } else await ir("menu", {}, MENU);

    await guardarConv(waId, estado, datos);
    // con imagen, el texto viaja como pie de foto (WhatsApp lo muestra junto al QR)
    res.json({ respuesta: resp, imagen });
  }));
}
