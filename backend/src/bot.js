/* Bot de WhatsApp: agenda citas en Assistant con las mismas reglas que la recepción.
   n8n recibe el mensaje (Evolution API / Meta) y llama a POST /api/bot/mensaje con X-Bot-Token.
   La conversación vive aquí (tabla bot_conv); la cita se guarda con REGLAS.citas, así que valida
   horario del médico, choques, ausencias, bloqueos, límites del plan y pausa por falta de pago. */
import { q, docsDe, docGet, docPut } from "./db.js";
import { REGLAS, Rechazo } from "./rules.js";
import { hora12 } from "./avisos.js";
import QRCode from "qrcode";
import { hoy, addDays, fromYmd, hhmm, conflicto, rangoDelDia, enAusencia, limpiar, igualSeguro, randHex } from "./util.js";

const USUARIO_BOT = { rol: "admin", usuario: "whatsapp", id: "bot-whatsapp" };
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaBonita = f => { const d = fromYmd(f); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
const MENU = "Responde con un número:\n1️⃣ Agendar una cita\n2️⃣ Ver mis citas\n3️⃣ Cancelar una cita\n4️⃣ Recibir mi ticket";
const VOLVER = "\n\n(0 para volver al menú)";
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

const b64url = t => Buffer.from(t, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function qrTexto(c, doc) {
  const datos = { f: c.folio, p: c.paciente?.nombre || "", m: doc?.nombre || "", e: doc?.especialidad || "", c: doc?.consultorio || "", d: c.fecha, h: c.hora, t: c.token };
  return `EC1.${b64url(JSON.stringify(datos))}.${(c.firma || "").slice(0, 16)}`;
}
async function ticket(c, encabezado = "🎫 *Tu ticket de cita*") {
  const doc = await docGet("doctores", c.doctorId);
  const png = await QRCode.toBuffer(qrTexto(c, doc), { errorCorrectionLevel: "M", margin: 3, width: 720, color: { dark: "#10242A", light: "#FFFFFF" } });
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
      if (!meds.length) return ir("menu", {}, `Por ahora no hay agenda disponible. 🙏\n\n${MENU}`);
      if (meds.length === 1) return ofrecerDias(meds[0].id);
      return ir("medico", { medicos: meds.map(m => m.id) }, "¿Con qué médico quieres tu cita?\n\n" + meds.map((m, i) => `${i + 1}. ${m.nombre}${m.especialidad ? ` · ${m.especialidad}` : ""}`).join("\n") + VOLVER);
    };
    const ofrecerDias = async (doctorId, extra = "") => {
      const doc = await docGet("doctores", doctorId);
      const dias = doc ? await diasLibres(doc) : [];
      if (!dias.length) return ir("menu", {}, `${extra}No hay horarios libres en las próximas semanas. 🙏\n\n${MENU}`);
      return ir("dia", { doctorId, dias: dias.map(d => d.fecha) }, `${extra}📅 *${doc.nombre}*${doc.consultorio ? `\n${doc.consultorio}` : ""}\n\n¿Qué día te acomoda?\n\n` + dias.map((d, i) => `${i + 1}. ${fechaBonita(d.fecha)} (${d.libres} horario${d.libres === 1 ? "" : "s"})`).join("\n") + VOLVER);
    };
    const ofrecerHoras = async (doctorId, fecha) => {
      const doc = await docGet("doctores", doctorId);
      const horas = horasLibres(doc, fecha, await docsDe("citas", "doctorId", doctorId)).slice(0, MAX_HORAS);
      if (!horas.length) return ofrecerDias(doctorId, "Ese día ya se llenó. ");
      return ir("hora", { doctorId, fecha, horas }, `🕐 Horarios libres el *${fechaBonita(fecha)}*:\n\n` + horas.map((h, i) => `${i + 1}. ${hora12(h)}`).join("\n") + VOLVER);
    };

    if (estado === "nuevo" || ["hola", "menu", "inicio", "0", "buenas", "buenos dias", "buenas tardes", "buenas noches"].includes(t)) {
      await ir("menu", {}, `¡Hola! 👋 Soy el asistente de citas de *Assistant*.\n\n${MENU}`);
    } else if (estado === "menu") {
      if (num === 1) await ofrecerMedicos();
      else if (num === 2) {
        const cs = await misCitas(waId);
        resp = cs.length ? "📋 Tus próximas citas:\n\n" + (await Promise.all(cs.map(async c => `• ${fechaBonita(c.fecha)}, ${hora12(c.hora)} · ${(await docGet("doctores", c.doctorId))?.nombre || ""}\n  Folio ${c.folio}`))).join("\n") + `\n\n${MENU}` : `No tienes citas próximas.\n\n${MENU}`;
      } else if (num === 3) {
        const cs = await misCitas(waId);
        if (!cs.length) resp = `No tienes citas para cancelar.\n\n${MENU}`;
        else await ir("cancelar", { citas: cs.map(c => c.id) }, "¿Cuál quieres cancelar?\n\n" + cs.map((c, i) => `${i + 1}. ${fechaBonita(c.fecha)}, ${hora12(c.hora)} · folio ${c.folio}`).join("\n") + VOLVER);
      } else if (num === 4) {
        const cs = await misCitas(waId);
        if (!cs.length) resp = `No tienes citas próximas.\n\n${MENU}`;
        else if (cs.length === 1) { imagen = await ticket(cs[0]); resp = imagen.caption; }
        else await ir("ticket", { citas: cs.map(c => c.id) }, "¿De qué cita quieres tu ticket?\n\n" + cs.map((c, i) => `${i + 1}. ${fechaBonita(c.fecha)}, ${hora12(c.hora)} · folio ${c.folio}`).join("\n") + VOLVER);
      } else resp = `No entendí tu respuesta. 🙂\n\n${MENU}`;
    } else if (estado === "ticket") {
      const ids = datos.citas || [];
      const c = num >= 1 && num <= ids.length ? await docGet("citas", ids[num - 1]) : null;
      if (c && c.waId === waId && c.estado === "confirmada") { imagen = await ticket(c); await ir("menu", {}, imagen.caption); }
      else resp = "Responde con el número de la cita." + VOLVER;
    } else if (estado === "medico") {
      const ids = datos.medicos || [];
      if (num >= 1 && num <= ids.length) await ofrecerDias(ids[num - 1]); else resp = "Responde con el número del médico." + VOLVER;
    } else if (estado === "dia") {
      const dias = datos.dias || [];
      if (num >= 1 && num <= dias.length) await ofrecerHoras(datos.doctorId, dias[num - 1]); else resp = "Responde con el número del día." + VOLVER;
    } else if (estado === "hora") {
      const horas = datos.horas || [];
      if (num >= 1 && num <= horas.length) await ir("nombre", { ...datos, hora: horas[num - 1] }, `Elegiste *${fechaBonita(datos.fecha)}, ${hora12(horas[num - 1])}*.\n\n👤 ¿Cuál es el *nombre completo del paciente*?`);
      else resp = "Responde con el número del horario." + VOLVER;
    } else if (estado === "nombre") {
      const nombre = original.replace(/\s+/g, " ").slice(0, 90);
      if (nombre.length < 3 || /^\d+$/.test(nombre)) resp = "Escribe el nombre completo del paciente, por favor.";
      else await ir("edad", { ...datos, nombre }, "🎂 ¿Qué *edad* tiene el paciente?\n(Escribe solo el número, o *omitir*)");
    } else if (estado === "edad") {
      if (t === "omitir") await ir("motivo", { ...datos, edad: "" }, "📝 ¿Cuál es el *motivo de la consulta*?\n(Por ejemplo: revisión general, dolor de garganta… o *omitir*)");
      else if (/^\d{1,3}$/.test(t) && Number(t) <= 120) await ir("motivo", { ...datos, edad: t }, "📝 ¿Cuál es el *motivo de la consulta*?\n(Por ejemplo: revisión general, dolor de garganta… o *omitir*)");
      else resp = "Escribe la edad solo con números (por ejemplo 34), o *omitir*.";
    } else if (estado === "motivo") {
      const motivo = t === "omitir" ? "" : original.slice(0, 90);
      const doc = await docGet("doctores", datos.doctorId);
      await ir("confirmar", { ...datos, motivo }, `Revisa tu cita:\n\n👨‍⚕️ ${doc?.nombre || ""}\n📅 ${fechaBonita(datos.fecha)}, ${hora12(datos.hora)}\n👤 ${datos.nombre}${datos.edad ? `, ${datos.edad} años` : ""}\n📝 ${motivo || "Consulta"}\n📱 ${telMx(waId)}\n\n1️⃣ Confirmar\n2️⃣ Elegir otro horario\n0️⃣ Cancelar`);
    } else if (estado === "confirmar") {
      if (num === 2) await ofrecerDias(datos.doctorId);
      else if (num === 1) {
        const id = "cit-" + randHex(6);
        const cuerpo = { id, doctorId: datos.doctorId, fecha: datos.fecha, hora: datos.hora, estado: "confirmada", canal: "whatsapp", waId,
          paciente: { nombre: datos.nombre, telefono: telMx(waId), edad: datos.edad || "", motivo: datos.motivo || "" }, notas: "Agendada por WhatsApp" };
        try {
          const cita = await enFila(`citas:${datos.doctorId}`, async () => {
            const c = await REGLAS.citas(USUARIO_BOT, null, cuerpo, id);
            c.creadoPor = "whatsapp";
            await docPut("citas", id, c); return c;
          });
          imagen = await ticket(cita, "✅ *¡Cita confirmada!* Este es tu ticket:");
          const doc = await docGet("doctores", cita.doctorId);
          await ir("menu", {}, `✅ *¡Cita confirmada!*\n\n👨‍⚕️ ${doc?.nombre || ""}\n📅 ${fechaBonita(cita.fecha)}, ${hora12(cita.hora)}\n👤 ${cita.paciente.nombre}\n🔖 Folio *${cita.folio}*${doc?.consultorio ? `\n📍 ${doc.consultorio}${doc.direccion ? `, ${doc.direccion}` : ""}` : ""}\n\nLlega 10 minutos antes. Escribe *menú* si necesitas algo más.`);
          enviarPush({ doctorId: cita.doctorId }, { titulo: "Nueva cita por WhatsApp", texto: `${cita.paciente.nombre} · ${cita.fecha.split("-").reverse().join("/")} ${hora12(cita.hora)}`, vista: "agenda", etiqueta: "cita-" + id }).catch(() => {});
        } catch (e) {
          if (!(e instanceof Rechazo)) throw e;
          if (e.status === 409 && /Choca|pasó|ausente|no atiende|Fuera del horario|no disponible/.test(e.message)) await ofrecerDias(datos.doctorId, "😕 Ese horario ya no está disponible. ");
          else await ir("menu", {}, `No se pudo agendar: ${e.message}\n\n${MENU}`);
        }
      } else resp = "Responde 1 para confirmar, 2 para elegir otro horario o 0 para cancelar.";
    } else if (estado === "cancelar") {
      const ids = datos.citas || [];
      if (num >= 1 && num <= ids.length) {
        const id = ids[num - 1];
        try {
          const c = await enFila(`citas:${(await docGet("citas", id))?.doctorId}`, async () => {
            const previo = await docGet("citas", id);
            if (!previo || previo.waId !== waId || previo.estado !== "confirmada") throw new Rechazo("Esa cita ya no se puede cancelar.", 409);
            const nuevo = { ...previo, estado: "cancelada", motivoCancelacion: "Cancelada por el paciente vía WhatsApp", canceladaPor: "whatsapp", cancelada: new Date().toISOString() };
            const final = await REGLAS.citas(USUARIO_BOT, previo, nuevo, id);
            await docPut("citas", id, final); return final;
          });
          await ir("menu", {}, `Tu cita del *${fechaBonita(c.fecha)}, ${hora12(c.hora)}* quedó cancelada.\n\n${MENU}`);
          destinoRecepcion(c.doctorId).then(dest => enviarPush(dest, { titulo: "Cita cancelada por WhatsApp", texto: `${c.paciente?.nombre} · ${c.fecha.split("-").reverse().join("/")} ${hora12(c.hora)}`, vista: "agenda" })).catch(() => {});
        } catch (e) {
          if (!(e instanceof Rechazo)) throw e;
          await ir("menu", {}, `${e.message}\n\n${MENU}`);
        }
      } else resp = "Responde con el número de la cita." + VOLVER;
    } else await ir("menu", {}, MENU);

    await guardarConv(waId, estado, datos);
    // con imagen, el texto viaja como pie de foto (WhatsApp lo muestra junto al QR)
    res.json({ respuesta: resp, imagen });
  }));
}
