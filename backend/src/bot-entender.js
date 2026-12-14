/* Entiende lo que escribe el paciente en WhatsApp con sus propias palabras.
   1) Reglas propias (siempre, sin costo): intención, médico, día, hora, sí/no, nombre, edad.
   2) Si las reglas no sacan nada y hay ANTHROPIC_API_KEY, Claude interpreta la frase y
      devuelve los mismos campos. Claude NUNCA agenda ni contesta: solo traduce la frase;
      la agenda sigue validándose con REGLAS.citas. */
import { hoy, addDays, fromYmd, ymd, pad } from "./util.js";

export const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/(\d)\s*[:.]\s*(\d{2})\b/g, "$1h$2")   // 10:30 / 10.30 → 10h30, antes de quitar signos
  .replace(/[¿?¡!.,;:()"'*_~]/g, " ").replace(/\s+/g, " ").trim();
const tiene = (t, lista) => lista.some(p => (" " + t + " ").includes(" " + p + " "));

const DIAS_N = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES_N = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NUMS = { una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };

/* ---------- intención ---------- */
const INTENCIONES = [
  ["cambiar", ["cambiar mi cita", "cambiar la cita", "mover mi cita", "mover la cita", "reagendar", "reprogramar", "cambiarla", "moverla", "cambio de cita", "cambiar de dia", "cambiar el dia", "cambiar la hora", "cambiar de hora", "otra fecha para mi cita"]],
  ["cancelar", ["cancelar", "cancela", "cancelo", "cancelarla", "anular", "ya no voy", "no voy a ir", "no voy a poder", "no podre ir", "no puedo ir", "ya no puedo ir", "ya no necesito la cita", "quitar mi cita", "borrar mi cita"]],
  ["ticket", ["ticket", "qr", "codigo qr", "comprobante", "mi pase", "pase de entrada", "reenviar ticket", "mandame el ticket", "manda el ticket"]],
  ["ver", ["mis citas", "mi cita", "cuando es mi cita", "a que hora es mi cita", "que dia es mi cita", "tengo cita", "tengo una cita", "ver citas", "ver mis citas", "consultar mi cita", "a que hora me toca", "cuando me toca", "confirmar mi cita"]],
  ["costo", ["cuanto cuesta", "cuanto cobra", "cuanto es", "costo", "precio", "cuanto sale", "cuanto vale", "cobran"]],
  ["ubicacion", ["donde esta", "donde queda", "donde se ubica", "direccion", "ubicacion", "como llego", "donde es", "donde estan", "donde atiende"]],
  ["horario", ["horario", "horarios", "a que hora atiende", "a que hora atienden", "que dias atiende", "que dias atienden", "hasta que hora", "a que hora abren", "a que hora cierran"]],
  ["agendar", ["agendar", "agenda", "agendame", "cita", "una cita", "sacar cita", "hacer una cita", "apartar", "reservar", "programar", "consulta", "una consulta", "quiero ver al doctor", "quiero ver a la doctora", "me pueden atender", "atenderme", "turno"]],
  ["gracias", ["gracias", "muchas gracias", "mil gracias", "te agradezco", "excelente gracias", "ok gracias", "listo gracias", "perfecto gracias", "bye", "adios", "hasta luego", "nos vemos"]],
  ["ayuda", ["ayuda", "que puedes hacer", "como funciona", "que haces", "opciones", "no entiendo", "como le hago"]],
  ["saludo", ["hola", "holi", "buenas", "buen dia", "buenos dias", "buenas tardes", "buenas noches", "que tal", "hey", "saludos", "inicio", "menu", "empezar"]],
];
export function intencion(t) {
  if (t === "0") return "menu";
  for (const [k, frases] of INTENCIONES) if (tiene(t, frases)) return k;
  return null;
}

/* ---------- sí / no ---------- */
const SI = ["si", "sii", "sip", "simon", "va", "vale", "dale", "ok", "okay", "okey", "claro", "correcto", "confirmo", "confirmar", "confirmado", "de acuerdo", "esta bien", "asi esta bien", "perfecto", "adelante", "sale", "por favor", "si por favor", "afirmativo", "exacto", "eso", "listo", "agendala", "hazlo", "si gracias", "si claro"];
const NO = ["no", "nel", "nop", "mejor no", "no gracias", "negativo", "para nada", "todavia no", "aun no", "no por ahora"];
export function siNo(t) {
  if (NO.includes(t) || (/^(no|nel|nop|mejor no)\b/.test(t) && !/^no (se|puedo|voy|podre|tengo)\b/.test(t))) return "no";
  if (SI.includes(t) || SI.some(p => t.startsWith(p + " "))) return "si";
  return null;
}

/* ---------- fecha ---------- */
export function fecha(t) {
  const h = hoy();
  if (tiene(t, ["pasado manana"])) return addDays(h, 2);
  if (tiene(t, ["hoy", "hoy mismo", "ahorita"])) return h;
  if (/\bmanana\b/.test(t) && !/\b(en|por|de) la manana\b/.test(t) || tiene(t, ["manana temprano", "manana en la manana", "manana por la manana"])) return addDays(h, 1);
  // "18 de diciembre", "el 18", "18/12"
  let m = t.match(/\b(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/);
  if (m) return proximaFecha(Number(m[1]), m[2] === "setiembre" ? 8 : MESES_N.indexOf(m[2]));
  m = t.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (m && Number(m[2]) <= 12) return proximaFecha(Number(m[1]), Number(m[2]) - 1);
  // "el lunes 21": manda el número del día
  m = t.match(/\b(?:domingo|lunes|martes|miercoles|jueves|viernes|sabado)\s+(\d{1,2})\b(?!\s*(?:am|pm|a m|p m|hrs|horas|:|de la))/);
  if (m) { const d = Number(m[1]); const base = fromYmd(h); return proximaFecha(d, d >= base.getDate() ? base.getMonth() : base.getMonth() + 1); }
  for (let i = 0; i < 7; i++) {
    const n = DIAS_N[i];
    if (new RegExp(`\\b${n}\\b`).test(t)) {
      const hd = fromYmd(h).getDay();
      let dif = (i - hd + 7) % 7;
      if (dif === 0 && /\b(proximo|siguiente|que viene)\b/.test(t)) dif = 7;
      if (/\b(proximo|siguiente|que viene)\b/.test(t) && dif > 0 && /\bsemana\b/.test(t)) dif += 7;
      return addDays(h, dif);
    }
  }
  m = t.match(/\b(?:el|dia|para el)\s+(\d{1,2})\b(?!\s*(?:am|pm|de la|hrs|horas|:))/);
  if (m) { const d = Number(m[1]); const base = fromYmd(h); return proximaFecha(d, d >= base.getDate() ? base.getMonth() : base.getMonth() + 1); }
  return null;
}
function proximaFecha(dia, mes) {
  const h = fromYmd(hoy());
  let d = new Date(h.getFullYear(), mes, dia);
  if (d.getMonth() !== ((mes % 12) + 12) % 12) return null;   // 31 de febrero, etc.
  if (ymd(d) < hoy()) d = new Date(h.getFullYear() + 1, mes, dia);
  return ymd(d);
}

/* ---------- hora y franja ---------- */
export function franja(t) {
  if (tiene(t, ["lo mas pronto", "lo antes posible", "cuanto antes", "la que sea", "cualquiera", "la primera", "lo que haya", "el primero", "lo mas temprano posible"])) return "pronto";
  if (/\b(en|por|de) la manana\b|\btemprano\b|\bmatutino\b/.test(t)) return "manana";
  if (/\b(en|por|de) la tarde\b|\bvespertino\b|\bdespues de comer\b/.test(t)) return "tarde";
  if (/\b(en|por|de) la noche\b|\bnoche\b/.test(t)) return "noche";
  return null;
}
export function hora(t) {
  let m = t.match(/\b(\d{1,2})\s*[:.h]\s*(\d{2})\s*(am|pm|a m|p m|hrs|horas)?\b/);
  let hh, mm = 0, suf = "";
  if (m) { hh = Number(m[1]); mm = Number(m[2]); suf = m[3] || ""; }
  else {
    m = t.match(/\b(?:a las|a la|las|la|como a las|tipo|como las)\s+(\d{1,2}|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)(?:\s+y\s+(media|cuarto))?\s*(am|pm|a m|p m|hrs|horas)?\b/)
      || t.match(/\b(\d{1,2})\s*(am|pm|a m|p m|hrs)\b/);
    if (!m) return null;
    if (m.length === 3) { hh = Number(m[1]); suf = m[2]; }
    else { hh = NUMS[m[1]] ?? Number(m[1]); mm = m[2] === "media" ? 30 : m[2] === "cuarto" ? 15 : 0; suf = m[3] || ""; }
  }
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) return null;
  suf = suf.replace(/\s/g, "");
  const tarde = suf === "pm" || /\bde la (tarde|noche)\b/.test(t) || (franja(t) === "tarde" || franja(t) === "noche");
  if (tarde && hh < 12) hh += 12;
  else if (suf === "am" && hh === 12) hh = 0;
  else if (!suf && !/\bde la manana\b/.test(t) && hh >= 1 && hh <= 7) hh += 12;   // "a las 4" en un consultorio = 4 pm
  return `${pad(hh)}:${pad(mm)}`;
}

/* ---------- médico ---------- */
/* profesión = el paciente pidió a ese especialista (fuerte); síntoma = pista (débil) */
const PROFESION = {
  pediatria: ["pediatra", "pediatria", "doctor de ninos", "doctora de ninos", "medico de ninos"],
  odontologia: ["dentista", "odontologo", "odontologa", "odontologia", "ortodoncista"],
  cardiologia: ["cardiologo", "cardiologa", "cardiologia"],
  ginecologia: ["ginecologo", "ginecologa", "gineco", "ginecologia"],
  dermatologia: ["dermatologo", "dermatologa", "dermatologia"],
  "medicina general": ["medico general", "doctor general", "doctora general", "medicina general"],
  oftalmologia: ["oftalmologo", "oftalmologa", "oftalmologia", "oculista"],
  psicologia: ["psicologo", "psicologa", "psicologia", "terapeuta"],
  nutricion: ["nutriologo", "nutriologa", "nutricionista", "nutricion"],
  traumatologia: ["traumatologo", "traumatologa", "ortopedista", "traumatologia"],
};
const SINTOMAS = {
  pediatria: ["mi bebe", "mi nino", "mi nina", "los ninos", "infantil"],
  odontologia: ["dental", "dientes", "diente", "muela", "muelas", "limpieza dental", "brackets", "caries"],
  cardiologia: ["corazon", "presion alta", "hipertension"],
  ginecologia: ["embarazo", "papanicolaou"],
  dermatologia: ["piel", "acne", "manchas"],
  "medicina general": ["chequeo", "revision general"],
  oftalmologia: ["ojos", "vista", "lentes"],
  psicologia: ["terapia", "ansiedad", "depresion"],
  nutricion: ["dieta", "bajar de peso"],
  traumatologia: ["fractura", "hueso", "huesos", "rodilla", "esguince"],
};
const mismaEsp = (esp, k) => esp.startsWith(k.slice(0, 6));
/* Devuelve { medico, fuerte } o null. Un apellido cuenta solo con "dr/dra/doctor/con …" delante
   o si el mensaje es casi solo el nombre (así "es para Sofía Ramírez" no cambia de médico). */
export function medico(t, medicos) {
  const palabras = t.split(" ");
  let mejor = null, puntos = 0, fuerte = false, empate = false;
  for (const m of medicos) {
    const nom = norm(m.nombre).replace(/\b(dr|dra|doctor|doctora)\b/g, " ").split(" ").filter(w => w.length >= 3);
    const esp = norm(m.especialidad);
    let p = 0, f = false;
    for (const w of nom) {
      if (!palabras.includes(w)) continue;
      if (palabras.length <= 3 || new RegExp(`\\b(dr|dra|doctor|doctora|doc|con)\\s+(el\\s+|la\\s+)?(\\w+\\s+)?${w}\\b`).test(t)) { p += 3; f = true; }
    }
    if (esp) {
      if (t.includes(esp)) { p += 2; f = true; }
      for (const [k, l] of Object.entries(PROFESION)) if (mismaEsp(esp, k) && tiene(t, l)) { p += 2; f = true; }
      for (const [k, l] of Object.entries(SINTOMAS)) if (mismaEsp(esp, k) && tiene(t, l)) p += 1;
    }
    if (p > puntos) { mejor = m; puntos = p; fuerte = f; empate = false; } else if (p && p === puntos) empate = true;   // empate → no adivinar
  }
  return puntos && !empate ? { medico: mejor, fuerte } : null;
}

/* ---------- nombre y edad ---------- */
const PARENTESCO = /^(a |para )?(mi|mis|el|la)\s+(hija|hijo|hijos|bebe|bebé|niña|niño|nina|nino|mama|mamá|papa|papá|esposa|esposo|abuela|abuelo|nieta|nieto|sobrina|sobrino|hermana|hermano|suegra|suegro|tia|tía|tio|tío)\s+/i;
export function nombre(original) {
  let s = String(original || "").replace(/\s+/g, " ").trim()
    .replace(/^(hola[, ]+)?(es para |para |a nombre de |mi nombre es |me llamo |soy |se llama |el paciente es |la paciente es |paciente[: ]+|nombre[: ]+)/i, "")
    .replace(PARENTESCO, "")
    .replace(/[,;].*$/, "").replace(/\s+(de|tiene|con)\s+\d.*$/i, "")
    .replace(/[.!¡¿?]+$/g, "").trim();
  if (s.length < 3 || /\d/.test(s) || s.split(" ").length > 6) return null;
  return s.split(" ").map((w, i) => i > 0 && /^(de|del|la|las|los|y)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ").slice(0, 90);
}
/* "es para mi hija Sofía…" / "a nombre de…" dicho antes de que se lo pregunten */
function nombreDicho(original) {
  const m = String(original || "").match(/\b(es para|a nombre de|me llamo|se llama|mi nombre es|el paciente es|la paciente es)\s+(.+)$/i)
    || String(original || "").match(/^(no[, ]+(?:es )?para)\s+(.+)$/i);
  return m ? nombre(m[2]) : null;
}
export function edad(t) {
  let m = t.match(/\b(\d{1,2})\s*(mes|meses)\b/); if (m) return `${m[1]} ${Number(m[1]) === 1 ? "mes" : "meses"}`;
  m = t.match(/\b(\d{1,3})\b/); if (m && Number(m[1]) <= 120) return m[1];
  return null;
}
function edadDicha(t) {
  let m = t.match(/\b(\d{1,2})\s*(mes|meses)\b/); if (m) return `${m[1]} ${Number(m[1]) === 1 ? "mes" : "meses"}`;
  m = t.match(/\b(\d{1,3})\s*(anos|ano|anitos)\b/); return m && Number(m[1]) <= 120 ? m[1] : null;
}

/* ---------- todo junto ---------- */
export function entender(original, medicos = []) {
  const t = norm(original);
  const n = t.match(/^(?:la|el|opcion|numero|la opcion|el numero|#)?\s*(\d{1,2})(?:\s+(?:porfa|por favor|gracias|please))?$/);
  const md = medico(t, medicos);
  return { t, num: n ? Number(n[1]) : null, intencion: intencion(t), siNo: siNo(t), fecha: fecha(t), hora: n ? null : hora(t), franja: franja(t),
    medico: md?.medico || null, medicoFuerte: !!md?.fuerte, nombre: nombreDicho(original), edad: edadDicha(t) };
}

/* ---------- Claude (opcional) ---------- */
let cliente = null, intentado = false;
async function claude() {
  if (intentado) return cliente;
  intentado = true;
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try { const { default: Anthropic } = await import("@anthropic-ai/sdk"); cliente = new Anthropic({ timeout: 12000, maxRetries: 1 }); }
  catch (e) { console.error("bot: SDK de Anthropic no disponible:", e.message); }
  return cliente;
}
export const hayClaude = () => !!process.env.ANTHROPIC_API_KEY;

const ESQUEMA = {
  type: "object", additionalProperties: false,
  required: ["intencion", "medico", "fecha", "hora", "franja", "si_no", "nombre", "edad", "motivo"],
  properties: {
    intencion: { type: ["string", "null"], enum: ["agendar", "ver", "cancelar", "cambiar", "ticket", "costo", "ubicacion", "horario", "gracias", "ayuda", "saludo", "otra", null] },
    medico: { type: ["integer", "null"], description: "Número del médico en la lista, o null." },
    fecha: { type: ["string", "null"], description: "YYYY-MM-DD si la persona nombra o elige un día; si no, null." },
    hora: { type: ["string", "null"], description: "HH:MM en 24 h si nombra o elige una hora; si no, null." },
    franja: { type: ["string", "null"], enum: ["manana", "tarde", "noche", "pronto", null] },
    si_no: { type: ["string", "null"], enum: ["si", "no", null] },
    nombre: { type: ["string", "null"], description: "Nombre completo del paciente solo si lo escribe." },
    edad: { type: ["string", "null"], description: "Edad del paciente (ej. '34' o '8 meses') solo si la dice." },
    motivo: { type: ["string", "null"], description: "Motivo de la consulta, breve, solo si lo menciona." },
  },
};

/* Se llama solo cuando las reglas no entendieron. Devuelve los campos o null. */
export async function interpretarConClaude(texto, { estado, pregunta, medicos = [], opciones = [] }) {
  const c = await claude(); if (!c) return null;
  const h = hoy(), d = fromYmd(h);
  const sistema = `Interpretas mensajes de WhatsApp de pacientes que hablan con el asistente de citas de un consultorio en México.
Tu única tarea es extraer datos del mensaje en el esquema JSON. No respondas al paciente, no inventes datos y deja en null lo que el mensaje no diga.
Hoy es ${DIAS_N[d.getDay()]} ${h} (hora de Ciudad de México). Las horas sin "am/pm" entre 1 y 7 suelen ser de la tarde.`;
  const contexto = [
    `Paso de la conversación: ${estado}.`,
    pregunta ? `Lo último que preguntó el asistente: ${pregunta}` : "",
    medicos.length ? `Médicos (número. nombre — especialidad):\n${medicos.map((m, i) => `${i + 1}. ${m.nombre} — ${m.especialidad || "sin especialidad"}`).join("\n")}` : "",
    opciones.length ? `Opciones que se le ofrecieron (número. valor):\n${opciones.map((o, i) => `${i + 1}. ${o}`).join("\n")}` : "",
    `Mensaje del paciente: """${String(texto).slice(0, 300)}"""`,
  ].filter(Boolean).join("\n\n");
  try {
    const r = await c.beta.messages.create({
      model: process.env.BOT_MODELO || "claude-opus-5-5",
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",   // si el modelo declina por sus filtros, la API reintenta con el modelo de respaldo
      max_tokens: 1024,
      output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } },
      system: sistema,
      messages: [{ role: "user", content: contexto }],
    });
    if (r.stop_reason !== "end_turn") return null;
    const txt = r.content.find(b => b.type === "text")?.text;
    const o = txt ? JSON.parse(txt) : null;
    if (!o) return null;
    if (o.fecha && (!/^\d{4}-\d{2}-\d{2}$/.test(o.fecha) || o.fecha < h)) o.fecha = null;
    if (o.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.hora)) o.hora = null;
    if (o.medico && !(o.medico >= 1 && o.medico <= medicos.length)) o.medico = null;
    return o;
  } catch (e) {
    console.error("bot: Claude no respondió:", e.status || "", e.message);
    return null;
  }
}
