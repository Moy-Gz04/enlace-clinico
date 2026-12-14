/* Bot de WhatsApp: agenda citas en Assistant con las mismas reglas que la recepción.
   n8n recibe el mensaje (Evolution API / Meta) y llama a POST /api/bot/mensaje con X-Bot-Token.
   La conversación vive aquí (tabla bot_conv); la cita se guarda con REGLAS.citas, así que valida
   horario del médico, choques, ausencias, bloqueos, límites del plan y pausa por falta de pago.
   El paciente escribe con sus palabras ("quiero cita con la pediatra el martes en la tarde"):
   bot-entender.js saca médico, día, hora, sí/no…; si no entiende y hay ANTHROPIC_API_KEY, Claude
   interpreta la frase. Los números de las listas siguen funcionando. */
import { q, docsDe, docGet, docPut } from "./db.js";
import { REGLAS, Rechazo } from "./rules.js";
import { hora12 } from "./avisos.js";
import QRCode from "qrcode";
import { ticketPng, qrTexto } from "./ticket.js";
import { hoy, addDays, fromYmd, hhmm, minutos, conflicto, rangoDelDia, enAusencia, limpiar, igualSeguro, randHex } from "./util.js";
import { entender, fecha as sacarFecha, hora as sacarHora, nombre as sacarNombre, edad as sacarEdad, interpretarConClaude, hayClaude } from "./bot-entender.js";

const USUARIO_BOT = { rol: "admin", usuario: "whatsapp", id: "bot-whatsapp" };
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_L = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaBonita = f => { const d = fromYmd(f); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
const fechaLarga = f => { const d = fromYmd(f), h = hoy(); const pre = f === h ? "hoy, " : f === addDays(h, 1) ? "mañana, " : ""; return `${pre}${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES_L[d.getMonth()]}`; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
/* "el viernes 18 de diciembre" / "hoy, lunes 14…" — y con "de": "del viernes…" / "de hoy, lunes…" */
const elDia = f => (f === hoy() || f === addDays(hoy(), 1) ? "" : "el ") + fechaLarga(f);
const delDia = f => (f === hoy() || f === addDays(hoy(), 1) ? "de " : "del ") + fechaLarga(f);
const punto = s => /[.!?]$/.test(s) ? s : s + ".";
const primerNombre = s => cap(String(s || "").trim().split(" ")[0].toLowerCase());
const MAX_HORAS = 12, DIAS_BUSQUEDA = 21;
const FRANJAS = { manana: [0, 12 * 60], tarde: [12 * 60, 19 * 60], noche: [19 * 60, 24 * 60] };
const FRANJA_TXT = { manana: "en la mañana", tarde: "en la tarde", noche: "en la noche" };

const MENU = "Cuéntame con tus palabras qué necesitas, por ejemplo:\n" +
  "• _Quiero una cita con la pediatra el martes en la tarde_\n• _¿Cuándo es mi cita?_\n• _Necesito cambiar mi cita_\n\n" +
  "O responde con un número:\n1️⃣ Agendar · 2️⃣ Mis citas · 3️⃣ Cambiar · 4️⃣ Cancelar · 5️⃣ Ticket";
const AYUDA = "Claro 🙂 Puedes escribirme como le escribirías a la recepción:\n\n" +
  "• _Quiero cita con el dentista mañana a las 5_\n• _¿A qué hora es mi cita?_\n• _Cámbiame la cita al jueves_\n• _Ya no voy a poder ir_\n• _Mándame mi ticket_\n• _¿Cuánto cuesta la consulta?_ o _¿Dónde está el consultorio?_\n\n" +
  "Si tienes el folio de tu cita (ej. EC-2612-ABC12), también me lo puedes mandar. Escribe *0* para empezar de nuevo.";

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
async function diasLibres(doc, max = 6, citas = null) {
  citas = citas || await docsDe("citas", "doctorId", doc.id);
  const out = [];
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
/* El último paciente que agendó desde este número, para no volver a pedir sus datos */
async function ultimoPaciente(waId) {
  const cs = (await docsDe("citas", "waId", waId)).filter(c => c.paciente?.nombre)
    .sort((a, b) => String(b.creado || b.fecha + b.hora).localeCompare(String(a.creado || a.fecha + a.hora)));
  return cs[0] ? { nombre: cs[0].paciente.nombre, edad: cs[0].paciente.edad || "" } : null;
}

function horarioTexto(doc) {
  const h = doc?.horario; if (!h) return "";
  const grupos = new Map();
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    if (!(h.dias || []).includes(d)) continue;
    const r = h.horas?.[d] || { inicio: h.inicio, fin: h.fin };
    const k = `${hora12(r.inicio)} a ${hora12(r.fin)}`;
    grupos.set(k, [...(grupos.get(k) || []), DIAS_L[d]]);
  }
  return [...grupos].map(([k, ds]) => `${ds.length > 1 ? ds.slice(0, -1).join(", ") + " y " + ds.at(-1) : ds[0]}, de ${k}`).join("; ");
}
const lineaMedico = m => `${m.nombre}${m.especialidad ? ` · ${m.especialidad}` : ""}`;
/* ¿Por qué sí o no cabe una cita? libre | dia (no atiende ese día o está ausente) | fuera (fuera de su horario) | ocupado | paso */
function estadoHorario(doc, fecha, hora, citas) {
  const r = rangoDelDia(doc, fecha);
  if (!r || enAusencia(doc, fecha)) return "dia";
  if (!hora) return horasLibres(doc, fecha, citas).length ? "libre" : "ocupado";
  const m = minutos(hora);
  if (m < r.inicio || m + r.dur > r.fin) return "fuera";
  const motivo = conflicto(doc, fecha, hora, citas, null, r.dur);
  return !motivo ? "libre" : /pasó/.test(motivo) ? "paso" : "ocupado";
}
const rangoTexto = (doc, fecha) => { const r = rangoDelDia(doc, fecha); return r ? `de ${hora12(hhmm(r.inicio))} a ${hora12(hhmm(r.fin))}` : ""; };

async function tarjeta(c, n = null) {
  const doc = await docGet("doctores", c.doctorId);
  return `${n ? `*${n}.* ` : ""}📅 *${cap(fechaLarga(c.fecha))}* a las *${hora12(c.hora)}*\n` +
    `👨‍⚕️ ${doc ? lineaMedico(doc) : "Médico"}\n` +
    `👤 ${c.paciente?.nombre || "—"}${c.paciente?.motivo ? ` · ${c.paciente.motivo}` : ""}\n` +
    (doc?.consultorio ? `📍 ${doc.consultorio}${doc.direccion ? `, ${doc.direccion}` : ""}\n` : "") +
    `🔖 Folio ${c.folio}`;
}

async function ticket(c, encabezado = "🎫 Aquí está tu ticket") {
  const doc = await docGet("doctores", c.doctorId);
  let png;
  try { png = await ticketPng(c, doc); }   // el mismo ticket que descarga la app
  catch (e) { console.error("ticket PNG:", e.message); png = await QRCode.toBuffer(qrTexto(c, doc), { errorCorrectionLevel: "M", margin: 3, width: 720, color: { dark: "#10242A", light: "#FFFFFF" } }); }
  const caption = `${encabezado}\n\n👨‍⚕️ ${doc ? lineaMedico(doc) : ""}\n📅 ${cap(fechaBonita(c.fecha))}, ${hora12(c.hora)}\n👤 ${c.paciente?.nombre}\n🔖 Folio *${c.folio}*${doc?.consultorio ? `\n📍 ${doc.consultorio}${doc.direccion ? `, ${doc.direccion}` : ""}` : ""}\n\nMuéstralo en la recepción al llegar; te recomendamos llegar 10 minutos antes 🙂`;
  return { base64: png.toString("base64"), mimetype: "image/png", fileName: `Ticket ${c.folio}.png`, caption };
}

async function leerConv(waId) {
  const r = await q(`SELECT estado, datos FROM bot_conv WHERE wa_id=$1 AND actualizado > now() - interval '2 hours'`, [waId]);
  return r.rows[0] || { estado: "nuevo", datos: {} };
}
const guardarConv = (waId, estado, datos) => q(`INSERT INTO bot_conv (wa_id, estado, datos, actualizado) VALUES ($1,$2,$3,now())
  ON CONFLICT (wa_id) DO UPDATE SET estado=EXCLUDED.estado, datos=EXCLUDED.datos, actualizado=now()`, [waId, estado, datos]);

const PASOS_AGENDA = ["medico", "dia", "hora", "quien", "nombre", "edad", "motivo", "confirmar"];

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
    const perfil = limpiar(req.body?.nombre || req.body?.pushName, 40);   // nombre de WhatsApp, si n8n lo manda
    if (!waId || !original) return res.json({ respuesta: null });
    let { estado, datos } = await leerConv(waId);
    let resp = "", imagen = null;
    const ir = async (e, d, texto) => { estado = e; datos = { ...d, pregunta: texto.slice(-500) }; resp = texto; };
    const meds = await medicosDisponibles();

    /* ---------- agendar: llena lo que falta, en orden, sin volver a preguntar lo que ya dijo ---------- */
    const avanzar = async (d, pre = "") => {
      d = { ...d }; delete d.medicos; delete d.dias; delete d.horas; delete d.citas;
      if (!d.doctorId) {
        if (!meds.length) return ir("menu", {}, `${pre}Por ahora no hay agenda disponible 😕. Escríbeme más tarde y con gusto te ayudo.`);
        if (meds.length === 1) d.doctorId = meds[0].id;
        else {
          let lista = meds.map(m => ({ m, nota: "" })), intro = `${pre}¿Con quién te gustaría tu cita?`;
          if (d.fecha) {
            const pedido = `*${elDia(d.fecha)}${d.hora ? ` a las ${hora12(d.hora)}` : ""}*`;
            const NOTA = { libre: d.hora ? "✅ tiene ese horario" : "✅ tiene lugar", dia: "no atiende ese día", fuera: "no atiende a esa hora", ocupado: d.hora ? "ya está ocupado a esa hora" : "ya no tiene lugar", paso: "esa hora ya pasó" };
            lista = await Promise.all(meds.map(async m => { const e = estadoHorario(m, d.fecha, d.hora, await docsDe("citas", "doctorId", m.id)); return { m, e, nota: ` — ${NOTA[e]}` }; }));
            lista.sort((a, b) => (a.e === "libre" ? 0 : 1) - (b.e === "libre" ? 0 : 1));
            const n = lista.filter(x => x.e === "libre").length;
            intro = `${pre}Claro, para ${pedido} 👍 ${n ? "¿Con quién la quieres?" : "Nadie tiene justo ese horario 😕, pero elige al médico y te doy lo más cercano:"}`;
          }
          return ir("medico", { ...d, medicos: lista.map(x => x.m.id) }, `${intro}\n\n` +
            lista.map((x, i) => `*${i + 1}.* ${lineaMedico(x.m)}${x.nota}`).join("\n") + "\n\nDime el número, el nombre o la especialidad.");
        }
      }
      const doc = await docGet("doctores", d.doctorId);
      if (!doc || !meds.some(m => m.id === doc.id)) { delete d.doctorId; return meds.length ? avanzar(d, `${pre}Ese médico no tiene agenda por ahora. `) : ir("menu", {}, `${pre}Por ahora no hay agenda disponible 😕.`); }
      const citas = await docsDe("citas", "doctorId", doc.id);

      if (!d.fecha && d.franja === "pronto") { const p = await diasLibres(doc, 1, citas); if (p.length) d.fecha = p[0].fecha; }
      if (d.fecha && !horasLibres(doc, d.fecha, citas).length) {
        pre += `${doc.nombre} ${rangoDelDia(doc, d.fecha) && !enAusencia(doc, d.fecha) ? "ya no tiene espacio" : "no da consulta"} ${elDia(d.fecha)} 😕. `;
        d.sugerencia = await otrosConHorario(doc, d.fecha, d.hora);
        d.quiereFecha = d.fecha; d.quiere = d.hora || d.quiere;
        delete d.fecha; delete d.hora;
      }
      if (!d.fecha) {
        const dias = await diasLibres(doc, 6, citas);
        if (!dias.length) return ir("menu", { sugerir: null }, `${pre}${doc.nombre} no tiene horarios libres en las próximas tres semanas 😕. ¿Te ayudo con algo más?`);
        const sug = d.sugerencia || ""; delete d.sugerencia;
        return ir("dia", { ...d, dias: dias.map(x => x.fecha) }, `${pre}${pre ? "Estos" : `Con ${doc.nombre}, estos`} son los días con lugar:\n\n` +
          dias.map((x, i) => `*${i + 1}.* ${cap(fechaLarga(x.fecha))}`).join("\n") + "\n\n¿Cuál te acomoda? Puedes decirme el número o el día (ej. _el martes_)." + sug);
      }

      let libres = horasLibres(doc, d.fecha, citas);
      let ops = null;
      if (d.hora && !libres.includes(d.hora)) {
        const m = minutos(d.hora);
        ops = [...libres].sort((a, b) => Math.abs(minutos(a) - m) - Math.abs(minutos(b) - m)).slice(0, 4).sort();
        const e = estadoHorario(doc, d.fecha, d.hora, citas);
        const porque = e === "fuera" ? `${doc.nombre} atiende ${elDia(d.fecha)} ${rangoTexto(doc, d.fecha)}, así que a las ${hora12(d.hora)} no es posible.`
          : e === "paso" ? `Las ${hora12(d.hora)} de hoy ya pasaron.`
          : `A las ${hora12(d.hora)} ${doc.nombre} ya tiene ocupado.`;
        pre += `${porque} Lo más cercano que tengo:`;
        d.quiere = d.hora; d.sugerencia = await otrosConHorario(doc, d.fecha, d.hora);
        delete d.hora;
      }
      if (!d.hora && d.franja === "pronto" && !ops) d.hora = libres[0];
      if (!d.hora) {
        if (!ops && FRANJAS[d.franja]) {
          const [a, b] = FRANJAS[d.franja], f = libres.filter(h => minutos(h) >= a && minutos(h) < b);
          if (f.length) ops = f; else pre += `${cap(FRANJA_TXT[d.franja])} ya no hay lugar ese día, pero tengo estos:`;
        }
        ops = (ops || libres).slice(0, MAX_HORAS);
        const intro = /:\s*$/.test(pre) ? `${pre.trim()}\n\n` : `${pre}Para *${elDia(d.fecha)}* tengo estos horarios:\n\n`;
        const sug = d.sugerencia || ""; delete d.sugerencia;
        return ir("hora", { ...d, horas: ops }, intro + ops.map((h, i) => `*${i + 1}.* ${hora12(h)}`).join("\n") +
          "\n\n¿Cuál prefieres? Dime el número o la hora (ej. _a las 11_). Si quieres otro día, dímelo." + sug);
      }
      delete d.franja; delete d.quiere; delete d.quiereFecha;
      const cuando = `*${elDia(d.fecha)} a las ${hora12(d.hora)}* con ${doc.nombre}`;

      if (!d.nombre) {
        if (d.conocido && !d.preguntado) return ir("quien", { ...d, preguntado: true }, `${pre}¡Perfecto! Te aparto ${cuando} ✨\n\n¿La cita es para *${d.conocido.nombre}*?`);
        return ir("nombre", d, `${pre}${d.preguntado ? "Claro." : `¡Perfecto! Te aparto ${cuando} ✨`}\n\n¿A nombre de quién la registro? Escríbeme el *nombre completo* del paciente.`);
      }
      if (d.edad === undefined) return ir("edad", d, `${pre}Gracias. ¿Qué edad tiene ${primerNombre(d.nombre)}? (si prefieres no decirlo, escribe _omitir_)`);
      if (d.motivo === undefined) return ir("motivo", d, `${pre}Y cuéntame brevemente, ¿cuál es el motivo de la consulta? (ej. _revisión, dolor de garganta, limpieza_). Si prefieres no decirlo, escribe _omitir_.`);
      return ir("confirmar", d, `${pre}Así quedaría tu cita:\n\n📅 ${cap(fechaLarga(d.fecha))} a las ${hora12(d.hora)}\n👨‍⚕️ ${lineaMedico(doc)}\n👤 ${d.nombre}${d.edad ? `, ${d.edad}${/mes/.test(d.edad) ? "" : " años"}` : ""}\n📝 ${d.motivo || "Consulta"}` +
        `${doc.consultorio ? `\n📍 ${doc.consultorio}` : ""}${d.reemplaza ? "\n\n_Tu cita anterior se cancelará al confirmar esta._" : ""}\n\n¿La confirmo? Responde *sí*, o dime qué quieres cambiar (día, hora, nombre…).`);
    };

    /* Otros médicos que sí tienen ese día (y hora) libre, para sugerirlos */
    const otrosConHorario = async (doc, fecha, hora) => {
      const otros = [];
      for (const m of meds) if (m.id !== doc.id && estadoHorario(m, fecha, hora, await docsDe("citas", "doctorId", m.id)) === "libre") otros.push(m);
      if (!otros.length) return "";
      return `\n\n💡 Si necesitas justo ${hora ? "ese horario" : "ese día"}, ${otros.map(m => `*${m.nombre}*`).join(" o ")} sí ${otros.length > 1 ? "tienen" : "tiene"} lugar: escríbeme _con ${otros[0].nombre}_.`;
    };
    const empezarAgenda = async (E, extra = {}) => {
      const d = { ...extra };
      if (E.medico) d.doctorId = E.medico.id;
      if (E.fecha) d.fecha = E.fecha;
      if (E.hora) d.hora = E.hora;
      if (E.franja) d.franja = E.franja;
      if (E.nombre) d.nombre = E.nombre;
      if (E.edad) d.edad = E.edad;
      if (E.motivo) d.motivo = E.motivo;
      if (!d.nombre && !d.conocido) { const p = await ultimoPaciente(waId); if (p) d.conocido = p; }
      return avanzar(d);
    };
    /* Correcciones dentro del flujo: "mejor el jueves", "a las 5", "con el dentista" */
    const aplicar = (d, E) => {
      let cambio = false;
      if (E.medico && E.medico.id !== d.doctorId && (E.medicoFuerte || !d.doctorId)) { d.doctorId = E.medico.id; if (d.quiereFecha && !E.fecha) d.fecha = d.quiereFecha; if (d.quiere && !E.hora) d.hora = d.quiere; cambio = true; }
      if (E.fecha && E.fecha !== d.fecha) { d.fecha = E.fecha; delete d.hora; cambio = true; }
      if (E.hora && E.hora !== d.hora) { d.hora = E.hora; cambio = true; }
      if (E.franja && !E.hora) { d.franja = E.franja; delete d.hora; cambio = true; }
      // datos del paciente dichos antes de tiempo ("es para mi hija Sofía, 7 años"): se guardan sin preguntar otra vez
      if (E.nombre && !d.nombre) { d.nombre = E.nombre; d.preguntado = true; cambio = true; }
      if (E.edad && d.edad === undefined) { d.edad = E.edad; cambio = true; }
      return cambio;
    };

    const listarCitas = async (accion, E = null) => {
      let cs = await misCitas(waId);
      // "cancela la del dentista" / "el ticket de la del jueves": si eso deja una sola, se va directo
      if (E && cs.length > 1) {
        const f = cs.filter(c => (!E.medico || c.doctorId === E.medico.id) && (!E.fecha || c.fecha === E.fecha));
        if (f.length && f.length < cs.length) cs = f;
      }
      if (!cs.length) return ir("menu", { sugerir: "agendar" }, accion === "ver" || accion === "ticket"
        ? "No encuentro citas próximas con este número 🤔. ¿Quieres que te agende una?"
        : "No encuentro citas próximas con este número 🤔. Si la agendaron desde otro teléfono, mándame el folio. ¿O quieres agendar una nueva?");
      if (accion === "ver") {
        const tarjetas = (await Promise.all(cs.map((c, i) => tarjeta(c, cs.length > 1 ? i + 1 : null)))).join("\n\n");
        return ir("menu", {}, `${cs.length === 1 ? "Tienes esta cita:" : `Tienes ${cs.length} citas próximas:`}\n\n${tarjetas}\n\n¿Necesitas algo más? Puedo mandarte el ticket, cambiarla o cancelarla.`);
      }
      if (cs.length === 1) {
        if (accion === "ticket") { imagen = await ticket(cs[0]); return ir("menu", {}, imagen.caption); }
        if (accion === "cancelar") return pedirConfirmCancel(cs[0]);
        return empezarCambio(cs[0]);
      }
      const tarjetas = (await Promise.all(cs.map((c, i) => tarjeta(c, i + 1)))).join("\n\n");
      const pregunta = { ticket: "¿De cuál quieres el ticket?", cancelar: "¿Cuál quieres cancelar?", cambiar: "¿Cuál quieres cambiar?" }[accion];
      return ir(accion, { citas: cs.map(c => c.id) }, `Tienes ${cs.length} citas próximas:\n\n${tarjetas}\n\n${pregunta} Dime el número.`);
    };
    const empezarCambio = async (c, E = null) => {
      const d = { doctorId: c.doctorId, nombre: c.paciente?.nombre, edad: c.paciente?.edad || "", motivo: c.paciente?.motivo || "", reemplaza: c.id };
      if (E) aplicar(d, E);
      return avanzar(d, `Va, cambiemos tu cita ${delDia(c.fecha)} a las ${hora12(c.hora)} 🔄\n\n`);
    };
    const pedirConfirmCancel = async (c) => ir("confirmarCancel", { citaId: c.id }, `¿Seguro que quieres cancelar esta cita?\n\n${await tarjeta(c)}\n\nResponde *sí* para cancelarla o *no* para conservarla. Si prefieres, también puedo *cambiarla* a otro día.`);

    const infoMedico = (tipo, E) => {
      const doc = (E.medico || meds.find(m => m.id === datos.doctorId) || (meds.length === 1 ? meds[0] : null));
      const de = m => {
        if (tipo === "costo") return m.costoConsulta ? `La consulta con ${m.nombre} cuesta *$${Number(m.costoConsulta).toLocaleString("es-MX")} MXN*.` : `El costo de la consulta con ${m.nombre} te lo confirman en el consultorio.`;
        if (tipo === "ubicacion") return m.consultorio || m.direccion ? `${m.nombre} atiende en 📍 *${[m.consultorio, m.direccion].filter(Boolean).join(", ")}*.` : `Aún no tengo la dirección de ${m.nombre}; te la confirman en el consultorio.`;
        return punto(`${m.nombre} atiende ${horarioTexto(m) || "con horario por confirmar"}`);
      };
      if (doc) return de(doc);
      if (!meds.length) return "Por ahora no tengo médicos con agenda disponible.";
      return meds.map(m => `• ${de(m)}`).join("\n");
    };

    const agendarYa = async () => {
      const id = "cit-" + randHex(6);
      const cuerpo = { id, doctorId: datos.doctorId, fecha: datos.fecha, hora: datos.hora, estado: "confirmada", canal: "whatsapp", waId,
        paciente: { nombre: datos.nombre, telefono: telMx(waId), edad: datos.edad || "", motivo: datos.motivo || "" }, notas: datos.reemplaza ? "Reprogramada por WhatsApp" : "" };
      try {
        const cita = await enFila(`citas:${datos.doctorId}`, async () => {
          const c = await REGLAS.citas(USUARIO_BOT, null, cuerpo, id);
          c.creadoPor = "whatsapp";
          await docPut("citas", id, c); return c;
        });
        let anterior = null;
        if (datos.reemplaza) anterior = await cancelarCita(datos.reemplaza, "Reprogramada por el paciente vía WhatsApp").catch(e => { console.error("bot: no se canceló la cita anterior:", e.message); return null; });
        imagen = await ticket(cita, `✅ ¡Listo${perfil ? `, ${primerNombre(perfil)}` : ""}! Tu cita quedó confirmada${anterior ? " y la anterior ya quedó cancelada" : ""}.`);
        await ir("menu", {}, imagen.caption);
        enviarPush({ doctorId: cita.doctorId }, { titulo: datos.reemplaza ? "Cita reprogramada por WhatsApp" : "Nueva cita por WhatsApp", texto: `${cita.paciente.nombre} · ${cita.fecha.split("-").reverse().join("/")} ${hora12(cita.hora)}`, vista: "agenda", etiqueta: "cita-" + id }).catch(() => {});
      } catch (e) {
        if (!(e instanceof Rechazo)) throw e;
        if (e.status === 409 && /Choca|pasó|ausente|no atiende|Fuera del horario|no disponible/.test(e.message)) { const d = { ...datos }; delete d.hora; await avanzar(d, "Uy, alguien acaba de ocupar ese horario 😕. "); }
        else await ir("menu", {}, `😕 No pude agendarla: ${e.message}\n\nSi quieres, intenta con otro médico o escríbele directo al consultorio.`);
      }
    };
    const cancelarCita = async (id, motivo) => {
      const c = await enFila(`citas:${(await docGet("citas", id))?.doctorId}`, async () => {
        const previo = await docGet("citas", id);
        if (!previo || previo.waId !== waId || previo.estado !== "confirmada") throw new Rechazo("Esa cita ya no se puede cancelar (quizá ya estaba cancelada o atendida).", 409);
        const nuevo = { ...previo, estado: "cancelada", motivoCancelacion: motivo, canceladaPor: "whatsapp", cancelada: new Date().toISOString() };
        const final = await REGLAS.citas(USUARIO_BOT, previo, nuevo, id);
        await docPut("citas", id, final); return final;
      });
      destinoRecepcion(c.doctorId).then(dest => enviarPush(dest, { titulo: "Cita cancelada por WhatsApp", texto: `${c.paciente?.nombre} · ${c.fecha.split("-").reverse().join("/")} ${hora12(c.hora)} · ${motivo}`, vista: "agenda" })).catch(() => {});
      return c;
    };
    const elegirCita = async (E) => {
      const ids = datos.citas || [];
      return E.num >= 1 && E.num <= ids.length ? docGet("citas", ids[E.num - 1]) : null;
    };

    /* ---------- un mensaje → una respuesta. Devuelve false si no entendió ---------- */
    const procesar = async (E) => {
      const { t, num } = E;
      const enCaptura = ["nombre", "motivo"].includes(estado) || (estado === "edad" && sacarEdad(t));
      let intent = enCaptura ? (["0", "menu", "inicio", "ayuda"].includes(t) ? (t === "ayuda" ? "ayuda" : "menu") : null) : E.intencion;
      const enAgenda = PASOS_AGENDA.includes(estado);
      // dentro de la agenda, "cita"/"consulta" no reinicia: son correcciones
      if (enAgenda && intent === "agendar") intent = null;
      if (enAgenda && intent === "saludo" && t !== "menu" && t !== "inicio") {
        if (!E.fecha && !E.hora && !E.medico && !E.siNo && datos.pregunta) { resp = `¡Hola de nuevo! 👋 Seguimos con tu cita:\n\n${datos.pregunta}\n\n_(Si prefieres empezar de cero, escribe *0*.)_`; return true; }
        intent = null;
      }
      // "sí, gracias" confirma; no se despide
      if (E.siNo && ["gracias", "saludo"].includes(intent) && (enAgenda || estado === "confirmarCancel" || datos.sugerir)) intent = null;
      if (estado === "confirmarCancel" && intent === "cambiar") intent = null;   // se cambia la cita que ya eligió
      // a media agenda, "cancela"/"ya no" = dejar de agendar; "cancelar mi cita" = otra cosa
      if (enAgenda && intent === "cancelar" && !/\b(mi|la|una) cita\b|\bfolio\b/.test(t)) {
        await ir("menu", {}, `Va, dejo ${datos.reemplaza ? "tu cita como estaba" : "la cita sin agendar"} 👍. ¿Te ayudo con algo más?`); return true;
      }

      const folio = !enCaptura && E.original.toUpperCase().match(/\bEC-\d{4}-[A-Z0-9]{5}\b/);
      if (folio) {
        const c = (await docsDe("citas", "folio", folio[0]))[0];
        if (!(c && c.waId === waId && c.estado === "confirmada" && c.fecha >= hoy())) { await ir("menu", {}, `No encontré una cita activa con el folio *${folio[0]}* en este número 🤔.`); return true; }
        if (intent === "ticket") { imagen = await ticket(c); await ir("menu", {}, imagen.caption); }
        else if (intent === "cambiar") await empezarCambio(c, E);
        else if (intent === "ver") await ir("menu", {}, `Esta es tu cita:\n\n${await tarjeta(c)}`);
        else await pedirConfirmCancel(c);
        return true;
      }

      if (intent === "menu" || (intent === "saludo" && !E.medico && !E.fecha)) {
        const p = !["nuevo"].includes(estado) ? null : (perfil ? { nombre: perfil } : await ultimoPaciente(waId));
        const hola = estado === "nuevo" || intent === "saludo"
          ? `¡Hola${p ? ` de nuevo, ${primerNombre(p.nombre)}` : ""}! 👋 Soy el asistente de citas de *Assistant*. Te ayudo a agendar, cambiar o cancelar tus citas.\n\n`
          : "Va, empecemos de nuevo 🙂\n\n";
        await ir("menu", {}, hola + MENU); return true;
      }
      if (intent === "ayuda") { resp = AYUDA + (enAgenda && datos.pregunta ? `\n\n↪️ Seguimos donde íbamos:\n${datos.pregunta}` : ""); return true; }
      if (intent === "gracias") { await ir("menu", {}, `¡Con mucho gusto${perfil ? `, ${primerNombre(perfil)}` : ""}! 😊 Aquí estoy si necesitas algo más.`); return true; }
      if (intent === "costo" || intent === "ubicacion" || intent === "horario") {
        const info = infoMedico(intent, E);
        if (enAgenda && datos.pregunta) resp = `${info}\n\n↪️ ${datos.pregunta}`;
        else await ir("menu", { sugerir: E.medico?.id || (meds.length === 1 ? meds[0].id : "agendar") }, `${info}\n\n¿Quieres que te agende una cita?`);
        return true;
      }
      if (intent === "ver") { await listarCitas("ver"); return true; }
      if (intent === "ticket") { await listarCitas("ticket", E); return true; }
      if (intent === "cancelar" && estado !== "confirmarCancel") { await listarCitas("cancelar", E); return true; }
      if (intent === "cambiar") {
        // "cambiar mi cita del jueves al martes a las 5": lo de antes de "al/para" señala la cita; lo de después, el nuevo horario
        const [, antes = t, despues = ""] = t.match(/^(.*?)\b(?:al|para el|para|mejor el|a el)\s+(.+)$/) || [];
        const fCita = sacarFecha(antes), fNueva = despues ? sacarFecha(despues) : null;
        let cs = (await misCitas(waId)).filter(c => !E.medico || !E.medicoFuerte || c.doctorId === E.medico.id);
        if (fCita && cs.some(c => c.fecha === fCita)) cs = cs.filter(c => c.fecha === fCita);
        const nuevo = { ...E, medico: null, fecha: fNueva || (fCita && !cs.some(c => c.fecha === fCita) ? fCita : null), hora: despues ? sacarHora(despues) : E.hora };
        if (cs.length === 1) await empezarCambio(cs[0], nuevo);
        else { await listarCitas("cambiar", { medico: null, fecha: null }); datos.nuevo = { fecha: nuevo.fecha, hora: nuevo.hora, franja: nuevo.franja }; }
        return true;
      }
      if (intent === "agendar") { await empezarAgenda(E); return true; }

      // mientras da sus datos todavía puede corregir el horario: "no, mejor otro día", "mejor a las 5"
      if (["quien", "nombre", "edad", "motivo"].includes(estado)) {
        const d = { ...datos };
        if (/\b(otro dia|otra fecha|otra hora|otro horario|otros horarios|otros dias)\b/.test(t)) { delete d.fecha; delete d.hora; await avanzar(d, "Claro. "); return true; }
        if ((E.fecha || E.hora || (E.medico && E.medicoFuerte)) && /\b(mejor|cambia|cambiar|mejor el|mejor a|no)\b/.test(t) && aplicar(d, E)) { await avanzar(d, "Claro. "); return true; }
      }
      switch (estado) {
        case "nuevo":
        case "menu": {
          if (num >= 1 && num <= 5) { await [() => empezarAgenda(E), () => listarCitas("ver"), () => listarCitas("cambiar"), () => listarCitas("cancelar"), () => listarCitas("ticket")][num - 1](); return true; }
          if (E.siNo === "si" && datos.sugerir) { await empezarAgenda({ ...E, medico: E.medico || meds.find(m => m.id === datos.sugerir) }); return true; }
          if (E.siNo === "no" && datos.sugerir) { await ir("menu", {}, "Va 🙂. Aquí estoy si necesitas algo."); return true; }
          if (E.medico || E.fecha || E.hora || E.nombre) { await empezarAgenda(E); return true; }   // "con el dentista el martes"
          return false;
        }
        case "medico": {
          const ids = datos.medicos || [];
          if (num >= 1 && num <= ids.length) { await avanzar({ ...datos, doctorId: ids[num - 1] }); return true; }
          const d = { ...datos }; if (aplicar(d, E) && d.doctorId) { await avanzar(d); return true; }
          if (E.fecha || E.hora || E.franja) { aplicar(d, E); resp = `Anotado 📝. ¿Y con qué médico? Dime el número o la especialidad.`; datos = d; return true; }
          return false;
        }
        case "dia": {
          const dias = datos.dias || [];
          if (num >= 1 && num <= dias.length) { await avanzar({ ...datos, fecha: dias[num - 1] }); return true; }
          const d = { ...datos }; if (aplicar(d, E)) { await avanzar(d); return true; }
          if (E.siNo === "si" && dias.length) { await avanzar({ ...datos, fecha: dias[0] }); return true; }
          return false;
        }
        case "hora": {
          const horas = datos.horas || [];
          if (num >= 1 && num <= horas.length) { await avanzar({ ...datos, hora: horas[num - 1] }); return true; }
          if (/\b(otro dia|otra fecha|otros dias|dias|cambiar (el|de) dia)\b/.test(t)) { const d = { ...datos }; delete d.fecha; delete d.hora; delete d.franja; await avanzar(d); return true; }
          const d = { ...datos }; if (aplicar(d, E)) { await avanzar(d); return true; }
          if (E.siNo === "si" && horas.length === 1) { await avanzar({ ...datos, hora: horas[0] }); return true; }
          return false;
        }
        case "quien": {
          if (E.nombre) { await avanzar({ ...datos, nombre: E.nombre, ...(E.edad ? { edad: E.edad } : {}) }); return true; }
          if (E.siNo === "si") { await avanzar({ ...datos, nombre: datos.conocido.nombre, edad: datos.conocido.edad || undefined }); return true; }
          if (E.siNo === "no" || /\bpara mi\b|\bpara otra persona\b|\botra persona\b/.test(t)) { await avanzar({ ...datos }); return true; }
          const n = sacarNombre(E.original);
          if (n && n.includes(" ")) { await avanzar({ ...datos, nombre: n }); return true; }
          return false;
        }
        case "nombre": {
          let n = E.nombre || sacarNombre(E.original);
          if (!n) return false;
          const { parcial, ...resto } = datos;
          // pedimos nombre completo: si llega una sola palabra, se piden los apellidos una vez
          if (!parcial && !n.includes(" ")) { await ir("nombre", { ...datos, parcial: n }, `¿Y los apellidos de ${n}? Escríbeme el nombre completo, por favor.`); return true; }
          // si después manda solo los apellidos ("Pérez López"), se juntan con el nombre
          if (parcial && !n.toLowerCase().startsWith(parcial.toLowerCase()) && n !== parcial) n = `${parcial} ${n}`;
          await avanzar({ ...resto, nombre: n, ...(E.edad ? { edad: E.edad } : {}), ...(E.motivo ? { motivo: E.motivo } : {}) }); return true;
        }
        case "edad": {
          if (E.nombre && E.nombre !== datos.nombre) { await avanzar({ ...datos, nombre: E.nombre, edad: E.edad || undefined }, "Corregido ✍️. "); return true; }
          if (/\b(omitir|no se|prefiero no|paso|no quiero)\b/.test(t)) { await avanzar({ ...datos, edad: "" }); return true; }
          const e = E.edadClaude || sacarEdad(t);
          if (!e) return false;
          await avanzar({ ...datos, edad: e }); return true;
        }
        case "motivo": {
          if (E.nombre && E.nombre !== datos.nombre) { await avanzar({ ...datos, nombre: E.nombre, edad: E.edad || undefined }, "Corregido ✍️. "); return true; }
          const motivo = /^(omitir|ninguno|nada|no se|prefiero no)$/.test(t) ? "" : (E.motivo || E.original).slice(0, 90);
          await avanzar({ ...datos, motivo }); return true;
        }
        case "confirmar": {
          const d = { ...datos };
          if ((E.fecha || E.hora || E.medico || E.franja) && aplicar(d, E)) { await avanzar(d); return true; }   // "sí, pero a las 5"
          if (E.siNo === "si" || num === 1) { await agendarYa(); return true; }
          if (E.siNo === "no") { await ir("menu", {}, "Va, no la agendo 👍. Si cambias de opinión, aquí estoy."); return true; }
          if (/\bnombre\b/.test(t)) { delete d.nombre; d.preguntado = true; await avanzar(d); return true; }
          if (/\bmotivo\b/.test(t)) { delete d.motivo; await avanzar(d); return true; }
          if (/\bedad\b/.test(t)) { delete d.edad; await avanzar(d); return true; }
          if (num === 2 || /\b(otro horario|otra hora|otro dia|otra fecha)\b/.test(t)) { delete d.fecha; delete d.hora; await avanzar(d); return true; }
          if (aplicar(d, E)) { await avanzar(d); return true; }
          return false;
        }
        case "cambiar": {
          let c = await elegirCita(E);
          if (!c && (E.fecha || E.medico)) {   // "la del jueves" / "la de la pediatra"
            const cs = (await Promise.all((datos.citas || []).map(id => docGet("citas", id)))).filter(x => x && (!E.fecha || x.fecha === E.fecha) && (!E.medico || x.doctorId === E.medico.id));
            if (cs.length === 1) c = cs[0];
          }
          if (c && c.waId === waId && c.estado === "confirmada") { await empezarCambio(c, datos.nuevo ? { ...datos.nuevo, medico: null } : null); return true; }
          return false;
        }
        case "ticket": {
          const c = await elegirCita(E);
          if (c && c.waId === waId && c.estado === "confirmada") { imagen = await ticket(c); await ir("menu", {}, imagen.caption); return true; }
          return false;
        }
        case "cancelar": {
          const c = await elegirCita(E);
          if (c && c.waId === waId && c.estado === "confirmada") { await pedirConfirmCancel(c); return true; }
          return false;
        }
        case "confirmarCancel": {
          if (intent === "cambiar" || /\b(cambiar|cambiarla|moverla|otro dia)\b/.test(t)) { const c = await docGet("citas", datos.citaId); if (c) { await empezarCambio(c, E); return true; } }
          if (E.siNo === "no" || num === 2) { await ir("menu", {}, "Perfecto, tu cita sigue en pie 👌."); return true; }
          if (E.siNo === "si" || num === 1 || intent === "cancelar") {
            try {
              const c = await cancelarCita(datos.citaId, "Cancelada por el paciente vía WhatsApp");
              const doc = await docGet("doctores", c.doctorId);
              await ir("menu", { sugerir: c.doctorId }, `Listo, cancelé tu cita *${delDia(c.fecha)} a las ${hora12(c.hora)}* con ${doc?.nombre || "el médico"} y ya avisé al consultorio ✅.\n\n¿Quieres agendar en otra fecha?`);
            } catch (e) {
              if (!(e instanceof Rechazo)) throw e;
              await ir("menu", {}, `😕 ${e.message}`);
            }
            return true;
          }
          return false;
        }
      }
      return false;
    };

    const E = { ...entender(original, meds), original };
    let entendido = await procesar(E);
    if (!entendido && hayClaude()) {
      const opciones = estado === "medico" ? (datos.medicos || []).map(id => lineaMedico(meds.find(m => m.id === id) || { nombre: id }))
        : estado === "dia" ? (datos.dias || []).map(f => `${f} (${fechaLarga(f)})`)
        : estado === "hora" ? (datos.horas || []).map(h => `${h} (${hora12(h)})`) : [];
      const c = await interpretarConClaude(original, { estado, pregunta: datos.pregunta, medicos: meds, opciones });
      if (c) {
        const E2 = { ...E, intencion: c.intencion === "otra" ? null : c.intencion, medico: c.medico ? meds[c.medico - 1] : E.medico, medicoFuerte: c.medico ? true : E.medicoFuerte,
          fecha: c.fecha || E.fecha, hora: c.hora || E.hora, franja: c.franja || E.franja, siNo: c.si_no || E.siNo,
          nombre: c.nombre || E.nombre, edad: c.edad || E.edad, edadClaude: c.edad || null, motivo: c.motivo || null };
        entendido = await procesar(E2);
      }
    }
    if (!entendido) {
      const otraVez = {
        medico: `Perdón, no identifiqué al médico 😅. Dime el número de la lista o la especialidad (ej. _pediatra_).`,
        dia: `No me quedó claro el día 😅. Dime el número de la lista o algo como _el martes_ o _mañana_.`,
        hora: `No me quedó clara la hora 😅. Dime el número de la lista o algo como _a las 11_. Si prefieres otro día, dímelo.`,
        quien: `¿La cita es para *${datos.conocido?.nombre}*? Responde *sí*, o escríbeme el nombre de quien va a consulta.`,
        nombre: `Escríbeme el *nombre completo* del paciente, por favor (ej. _María López Hernández_).`,
        edad: `Escríbeme la edad con número (ej. _34_ o _8 meses_), o _omitir_.`,
        confirmar: `¿La confirmo? Responde *sí*, o dime qué cambiar (ej. _mejor a las 5_, _otro día_, _cambiar nombre_).`,
        cambiar: `Dime el número de la cita que quieres cambiar.`,
        ticket: `Dime el número de la cita de la que quieres el ticket.`,
        cancelar: `Dime el número de la cita que quieres cancelar.`,
        confirmarCancel: `Responde *sí* para cancelarla, *no* para conservarla, o *cambiar* para moverla a otro día.`,
      }[estado];
      if (otraVez) resp = otraVez;
      else await ir("menu", {}, `Perdón, no te entendí bien 😅.\n\n${MENU}`);
    }

    await guardarConv(waId, estado, datos);
    // con imagen, el texto viaja como pie de foto (WhatsApp lo muestra junto al QR)
    res.json({ respuesta: resp, imagen });
  }));
}
