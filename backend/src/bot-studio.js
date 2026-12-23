/* Bot de WhatsApp de los studios (pilates, cycling, box…).
   Cada studio tiene su propia línea. n8n manda a POST /api/bot/studio:
     { studio: "<botClave>", telefono, texto, nombre }  con el mismo X-Bot-Token del bot de consultorios.
   Las reservas pasan por studio-reglas.js igual que las del panel (cupo, saldo, política de
   cancelación), así que el bot nunca promete un lugar que el servidor no pueda dar.
   El socio escribe con sus palabras: "quiero pilates mañana a las 7", "¿cuántas clases me quedan?",
   "ya no voy a mi clase del jueves". Los números de las listas también funcionan.
   Quién escribe: se reconoce por su WhatsApp o por el teléfono que registró recepción. Si no, el bot pide el
   número de socio y los últimos 4 dígitos de su teléfono (3 intentos y se bloquea por 2 h). El alta automática
   por WhatsApp existe, pero solo si el studio enciende «politica.altaBot». */
import QRCode from "qrcode";
import { q, docPut } from "./db.js";
import { Rechazo } from "./rules.js";
import { hora12 } from "./avisos.js";
import { norm, fecha as sacarFecha, hora as sacarHora, franja as sacarFranja, siNo } from "./bot-entender.js";
import * as R from "./studio-reglas.js";
import { planDeStudio, tieneModulo, bloqueoStudio } from "./studio-planes.js";
import { hoy, addDays, fromYmd, minutos, pad, limpiar, igualSeguro } from "./util.js";
import { responderBarberia } from "./bot-barberia.js";

const DIAS_L = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const primerNombre = s => cap(String(s || "").trim().split(/\s+/)[0].toLowerCase());
const fechaLarga = f => { const d = fromYmd(f), h = hoy(); const pre = f === h ? "hoy, " : f === addDays(h, 1) ? "mañana, " : ""; return `${pre}${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES_L[d.getMonth()]}`; };
const elDia = f => (f === hoy() || f === addDays(hoy(), 1) ? "" : "el ") + fechaLarga(f);
const fechaCorta = f => { const d = fromYmd(f); return `${cap(DIAS_C[d.getDay()])} ${d.getDate()}`; };
const dinero = n => "$" + Number(n || 0).toLocaleString("es-MX", { maximumFractionDigits: 2 });
const tiene = (t, lista) => lista.some(p => (" " + t + " ").includes(" " + p + " "));
const conCoach = c => c.coach ? ` con ${c.coach}` : "";

const INTENCIONES = [
  ["cancelar", ["cancelar", "cancela", "cancelo", "cancelarla", "cancelala", "ya no voy", "no voy a ir", "no voy a poder", "no podre ir", "no puedo ir", "ya no puedo ir", "liberar mi lugar", "quitar mi lugar"]],
  ["ticket", ["ticket", "qr", "codigo", "mi pase", "comprobante"]],
  ["mis", ["mis clases", "mis reservas", "mi reserva", "mi clase", "mi lugar", "cuando es mi clase", "a que hora es mi clase", "tengo clase", "que reservas tengo", "que clases tengo"]],
  ["saldo", ["cuantas clases me quedan", "cuantas me quedan", "me quedan", "mis creditos", "creditos", "saldo", "mi paquete", "cuando vence", "vigencia"]],
  ["precios", ["precio", "precios", "cuanto cuesta", "cuanto cuestan", "cuanto sale", "costo", "costos", "paquetes", "paquete", "membresia", "membresias", "mensualidad", "promocion", "promociones"]],
  ["horario", ["horario", "horarios", "que clases hay", "que clases tienen", "que clases dan", "calendario"]],
  ["ubicacion", ["donde estan", "donde queda", "donde se ubican", "direccion", "ubicacion", "como llego"]],
  ["reservar", ["reservar", "reserva", "reservame", "apartar", "apartame", "aparta", "agendar", "agendame", "quiero ir", "una clase", "un lugar", "lugar", "clase", "inscribirme", "anotame", "apuntame"]],
  ["gracias", ["gracias", "muchas gracias", "mil gracias", "te agradezco", "ok gracias", "listo gracias", "bye", "adios", "hasta luego", "nos vemos"]],
  ["saludo", ["hola", "holi", "buenas", "buen dia", "buenos dias", "buenas tardes", "buenas noches", "que tal", "menu", "inicio", "empezar", "ayuda", "opciones"]],
];
const intencion = t => { for (const [k, frases] of INTENCIONES) if (tiene(t, frases)) return k; return null; };

/* Disciplinas: el nombre de la clase, el coach o un sinónimo ("spinning" = cycling) */
const SINONIMOS = [["cycling", "spinning", "spin", "bici", "bicis", "indoor"], ["box", "boxeo", "boxing", "kickboxing"], ["pilates", "reformer", "mat"], ["yoga", "vinyasa", "hatha"], ["funcional", "hiit", "crossfit"], ["barre"]];
const VACIAS = new Set(["con", "del", "las", "los", "para", "clase", "clases", "studio"]);
const palabras = s => norm(s).split(" ").filter(w => w.length >= 3 && !VACIAS.has(w));
function clasesQuePide(t, clases) {
  const porNombre = clases.filter(c => palabras(c.nombre).some(w => tiene(t, [w])));
  if (porNombre.length) return porNombre;
  const porCoach = clases.filter(c => c.coach && palabras(c.coach).some(w => tiene(t, [w])));
  if (porCoach.length) return porCoach;
  for (const grupo of SINONIMOS) {
    if (!tiene(t, grupo)) continue;
    const m = clases.filter(c => grupo.some(p => norm(c.nombre).includes(p)));
    if (m.length) return m;
  }
  return null;
}
/* "a las 7" en un studio puede ser 7 a. m. o 7 p. m.: se buscan las dos si no lo aclaró */
function horasPosibles(t) {
  const h = sacarHora(t); if (!h) return null;
  if (/\b(am|a m|pm|p m)\b|\b(de|en|por) la (manana|tarde|noche)\b/.test(t)) return [h];
  const H = Number(h.slice(0, 2)), M = h.slice(3);
  if (H >= 13 && H <= 19) return [h, `${pad(H - 12)}:${M}`];
  if (H >= 8 && H <= 11) return [h, `${pad(H + 12)}:${M}`];
  return [h];
}
const FRANJAS = { manana: [0, 720], tarde: [720, 1140], noche: [1140, 1440] };
const FRANJA_TXT = { manana: "en la mañana", tarde: "en la tarde", noche: "en la noche" };

async function leerConv(waId, studioId) {
  const r = await q(`SELECT estado, datos FROM bot_studio_conv WHERE wa_id=$1 AND studio_id=$2 AND actualizado > now() - interval '2 hours'`, [waId, studioId]);
  return r.rows[0] || { estado: "nuevo", datos: {} };
}
async function guardarConv(waId, studioId, estado, datos) {
  await q(`INSERT INTO bot_studio_conv (wa_id, studio_id, estado, datos, actualizado) VALUES ($1,$2,$3,$4,now())
           ON CONFLICT (wa_id, studio_id) DO UPDATE SET estado=EXCLUDED.estado, datos=EXCLUDED.datos, actualizado=now()`, [waId, studioId, estado, datos]);
}

async function ticket(r, studio, encabezado) {
  const png = await QRCode.toBuffer(`ST1.${r.folio}.${r.token}`, { errorCorrectionLevel: "M", margin: 3, width: 640, color: { dark: "#10242A", light: "#FFFFFF" } });
  const caption = `${encabezado}\n\n🏋️ *${r.clase}*${r.coach ? ` con ${r.coach}` : ""}\n📅 ${cap(fechaLarga(r.fecha))} · ${hora12(r.hora)}\n👤 ${r.socio}\n🔖 Folio *${r.folio}*` +
    (studio.direccion ? `\n📍 ${studio.direccion}` : "") + `\n\nMuestra este código al llegar.`;
  return { base64: png.toString("base64"), mimetype: "image/png", fileName: `Reserva ${r.folio}.png`, caption };
}

export async function registrarBotStudio(app, { envolver, enFila, enviarPush, origenes = [], apiPublica = "" }) {
  await q(`CREATE TABLE IF NOT EXISTS bot_studio_conv (wa_id TEXT NOT NULL, studio_id TEXT NOT NULL, estado TEXT NOT NULL, datos JSONB NOT NULL DEFAULT '{}', actualizado TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (wa_id, studio_id))`);

  const soloBot = (req, res, next) => {
    const tk = process.env.BOT_TOKEN;
    if (!tk || !igualSeguro(String(req.get("x-bot-token") || ""), tk)) return res.status(401).json({ error: "No autorizado." });
    next();
  };
  const avisarStudio = async (studioId, aviso) => {
    const ids = (await q(`SELECT id FROM usuarios WHERE studio_id=$1 AND rol='studio' AND activo`, [studioId])).rows.map(x => x.id);
    if (ids.length) enviarPush({ usuarioIds: ids }, aviso).catch(() => {});
  };

  app.post("/api/bot/studio", soloBot, envolver(async (req, res) => {
    const clave = limpiar(req.body?.studio, 40).toLowerCase();
    const waId = String(req.body?.telefono || "").replace(/\D/g, "").slice(0, 20);
    const original = limpiar(req.body?.texto, 300);
    const perfil = limpiar(req.body?.nombre || req.body?.pushName, 40);
    if (!clave || !waId || !original) return res.json({ respuesta: null });
    const studio = (await q(`SELECT data FROM docs WHERE col='studios' AND data->>'botClave'=$1`, [clave])).rows[0]?.data;
    if (!studio) return res.json({ respuesta: null });
    // sin el módulo de WhatsApp en su plan, o con el acceso bloqueado, el bot no toma reservas
    const plan = await planDeStudio(studio);
    if (studio.estado === "pausada" || !tieneModulo(plan, "whatsapp") || (await bloqueoStudio(studio))) return res.json({ respuesta: `Hola 👋 Por ahora no tomamos ${R.esBarberia(studio) ? "citas" : "reservas"} por este medio.${studio.telefono ? ` Llámanos al ${studio.telefono} y con gusto te ayudamos.` : ""}` });

    // la línea de una barbería agenda citas, no clases: lo atiende bot-barberia.js
    if (R.esBarberia(studio)) return res.json(await responderBarberia({ studio, waId, original, perfil, enFila, avisarStudio, leerConv, guardarConv, origenes, apiPublica }));

    const pol = R.politicaDe(studio);
    let { estado, datos } = await leerConv(waId, studio.id);
    // tras 3 intentos fallidos de identificarse no se contesta más hasta que pasen 2 h sin guardar nada (leerConv ya no lo recuerda)
    if (estado === "bloqueado") return res.json({ respuesta: `Por seguridad no puedo seguir revisando datos desde este número 🔒. Pásate por recepción${studio.telefono ? ` o llámanos al ${studio.telefono}` : ""} y con gusto te ayudan.` });
    let resp = "", imagen = null;
    let fallos = datos.fallos || 0;
    // los intentos fallidos viajan en toda la conversación: escribir «hola» no los reinicia
    const ir = (e, d, texto) => { estado = e; datos = fallos ? { ...d, fallos } : d; resp = texto; };
    const t = norm(original), num = /^\d{1,2}$/.test(t) ? Number(t) : null;
    let d = await R.datosStudio(studio.id);

    /* ¿quién escribe? se busca por su WhatsApp o por el teléfono que registró el studio */
    const tel = R.telMx(waId);
    let socio = d.socios.find(s => s.waId === waId) || d.socios.find(s => s.telefono && s.telefono === tel) || null;
    if (socio && socio.waId !== waId) { socio.waId = waId; await docPut("st_socios", socio.id, socio); }
    const hola = socio ? `, ${primerNombre(socio.nombre)}` : perfil ? `, ${primerNombre(perfil)}` : "";

    const MENU = `Escríbeme lo que necesitas, por ejemplo:\n• _Quiero pilates mañana a las 7_\n• _¿Cuántas clases me quedan?_\n• _Ya no voy a mi clase del jueves_\n\n` +
      `O responde con un número:\n1️⃣ Reservar · 2️⃣ Mis clases · 3️⃣ Cancelar · 4️⃣ Mi paquete · 5️⃣ Horario y precios`;
    const saludo = () => ir("menu", {}, `¡Hola${hola}! 👋 Soy el asistente de *${studio.nombre}*.\n\n${MENU}`);

    const paquetesTexto = () => {
      const ps = d.paquetes.filter(p => p.activo !== false).sort((a, b) => a.precio - b.precio);
      if (!ps.length) return "";
      return "Nuestros paquetes:\n" + ps.map(p => `• *${p.nombre}*: ${dinero(p.precio)} (${p.clases ? `${p.clases} clase${p.clases > 1 ? "s" : ""}` : "clases ilimitadas"}, vigencia de ${p.vigenciaDias} días)`).join("\n");
    };
    const sinPaquete = () => `Por ahora no tienes clases disponibles en tu paquete 😕.\n\n${paquetesTexto()}\n\nPuedes comprarlo en recepción${studio.telefono ? ` o llamando al ${studio.telefono}` : ""}. En cuanto quede registrado, escríbeme y te aparto lugar.`;
    const horarioTexto = () => {
      const lineas = [1, 2, 3, 4, 5, 6, 0].map(dia => {
        const cs = d.clases.filter(c => c.activa !== false && (c.dias || []).includes(dia)).sort((a, b) => a.hora.localeCompare(b.hora));
        return cs.length ? `*${cap(DIAS_L[dia])}*: ${cs.map(c => `${hora12(c.hora)} ${c.nombre}`).join(" · ")}` : "";
      }).filter(Boolean);
      return lineas.length ? "🗓️ Horario de clases\n" + lineas.join("\n") : "Todavía no hay clases en el horario.";
    };
    const misReservas = () => d.reservas.filter(r => socio && r.socioId === socio.id && r.estado === "reservada" && !R.yaEmpezo(r.fecha, r.hora))
      .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    const lineaReserva = (r, n) => `*${n}.* ${fechaCorta(r.fecha)} · ${hora12(r.hora)} · ${r.clase}${r.coach ? ` con ${r.coach}` : ""}`;
    const op = s => ({ claseId: s.clase.id, fecha: s.fecha });
    const lineaSesion = (s, n) => `*${n}.* ${fechaCorta(s.fecha)} · ${hora12(s.hora)} · ${s.clase.nombre}${conCoach(s.clase)} (${s.libres === 1 ? "último lugar" : `${s.libres} lugares`})`;

    function buscar(texto) {
      const f = sacarFecha(texto), hs = horasPosibles(texto), fr = sacarFranja(texto), cls = clasesQuePide(texto, d.clases);
      let lista = R.sesiones(d.clases, d.reservas, hoy(), pol.diasAnticipacion + 1)
        .filter(s => s.libres > 0 && !d.reservas.some(r => r.socioId === socio?.id && r.claseId === s.clase.id && r.fecha === s.fecha && R.OCUPA_LUGAR.includes(r.estado)));
      if (cls) lista = lista.filter(s => cls.includes(s.clase));
      if (f) lista = lista.filter(s => s.fecha === f);
      if (FRANJAS[fr]) lista = lista.filter(s => minutos(s.hora) >= FRANJAS[fr][0] && minutos(s.hora) < FRANJAS[fr][1]);
      const exactas = hs ? lista.filter(s => hs.includes(s.hora)) : [];
      const filtros = [cls ? `de ${[...new Set(cls.map(c => c.nombre))].join(" o ")}` : "", f ? elDia(f) : "", FRANJA_TXT[fr] || "", hs ? `a las ${hora12(hs[0])}` : ""].filter(Boolean).join(" ");
      return { lista, exactas, hayHora: !!hs, filtros };
    }

    function pedirConfirmacion(o) {
      const c = d.clases.find(x => x.id === o.claseId); if (!c) return saludo();
      const saldo = R.saldoSocio(socio.id, d.compras, d.reservas);
      const costo = saldo.ilimitado ? "Va con tu paquete ilimitado." : `Se usa 1 clase de tu paquete (te quedan ${saldo.clases}).`;
      ir("confirmar", { claseId: c.id, fecha: o.fecha }, `¿Te aparto lugar en *${c.nombre}*${conCoach(c)} ${elDia(o.fecha)} a las *${hora12(c.hora)}*?\n${costo}\n\nResponde *sí* para confirmar o *no*.`);
    }

    /* Quien no está ligado a este WhatsApp se identifica con su número de socio (el que le dio recepción al registrarlo) */
    const identificar = (accion, texto) => ir("numero", { accion, pendiente: texto },
      `Antes necesito saber quién eres 🙂. ¿Me compartes tu *número de socio*? Es el que te dieron en recepción al registrarte (por ejemplo _S-0042_).\n\nSi todavía no eres socio, pásate por el studio${studio.telefono ? ` o llama al ${studio.telefono}` : ""} y te registran.`);

    async function flujoReservar(texto) {
      if (!socio && !pol.altaBot) return identificar("reservar", texto);
      if (!socio) return ir("nombre", { pendiente: texto }, `¡Con gusto${perfil ? `, ${primerNombre(perfil)}` : ""}! 🙌 Antes de apartarte lugar, ¿me compartes tu *nombre completo*?`);
      const saldo = R.saldoSocio(socio.id, d.compras, d.reservas);
      if (!saldo.ilimitado && !saldo.clases) return ir("menu", {}, sinPaquete());
      const b = buscar(texto);
      if (b.exactas.length === 1) return pedirConfirmacion(op(b.exactas[0]));
      const lista = (b.exactas.length ? b.exactas : b.lista).slice(0, 8);
      if (!lista.length) {
        const otras = buscar("").lista.slice(0, 6);
        if (!otras.length) return ir("menu", {}, "Por ahora no hay lugares disponibles en los próximos días 😕. Escríbeme más tarde y reviso de nuevo.");
        return ir("elegir", { opciones: otras.map(op) }, `No encontré lugar ${b.filtros || "con esos datos"} 😕. Esto es lo próximo con lugar:\n\n${otras.map((s, i) => lineaSesion(s, i + 1)).join("\n")}\n\nResponde con el número de la clase.`);
      }
      if (lista.length === 1 && b.filtros) return pedirConfirmacion(op(lista[0]));
      const titulo = b.hayHora && !b.exactas.length ? `A esa hora no hay lugar, pero tengo estas opciones${b.filtros ? ` (${b.filtros.replace(/ a las .*$/, "")})` : ""}:` : `Estas clases tienen lugar${b.filtros ? ` ${b.filtros}` : ""}:`;
      ir("elegir", { opciones: lista.map(op) }, `${titulo}\n\n${lista.map((s, i) => lineaSesion(s, i + 1)).join("\n")}\n\nResponde con el número de la clase.`);
    }

    async function hacerReserva() {
      try {
        const r = await enFila(`studio:${studio.id}`, () => R.reservar({ studioId: studio.id, claseId: datos.claseId, fecha: datos.fecha, socioId: socio.id, via: "whatsapp", quien: "whatsapp" }));
        const quedan = r.restantes === Infinity ? "" : `\n\nTe quedan ${r.restantes} clase${r.restantes === 1 ? "" : "s"} en tu paquete.`;
        imagen = await ticket(r.reserva, studio, `🎟️ ¡Listo, ${primerNombre(socio.nombre)}! Tu lugar quedó apartado.`);
        imagen.caption += quedan + (pol.horasCancelar ? `\nSi no puedes ir, cancela con ${pol.horasCancelar} h de anticipación para no perder tu clase.` : "");
        ir("menu", {}, imagen.caption);
        avisarStudio(studio.id, { titulo: "Nueva reserva por WhatsApp", texto: `${r.reserva.socio} · ${r.reserva.clase} ${fechaCorta(r.reserva.fecha)} ${hora12(r.reserva.hora)}`, vista: "st_agenda" });
      } catch (e) {
        if (!(e instanceof Rechazo)) throw e;
        d = await R.datosStudio(studio.id);
        const otras = buscar("").lista.slice(0, 5);
        ir(otras.length ? "elegir" : "menu", otras.length ? { opciones: otras.map(op) } : {}, `😕 ${e.message}` + (otras.length ? `\n\nEstas clases todavía tienen lugar:\n${otras.map((s, i) => lineaSesion(s, i + 1)).join("\n")}\n\nResponde con el número.` : ""));
      }
    }

    function pedirCancelacion(r) {
      const aTiempo = R.cancelaATiempo(r, studio);
      const aviso = aTiempo ? "La clase regresa a tu paquete." : `Ojo: faltan menos de ${pol.horasCancelar} h, así que *la clase se descuenta de tu paquete* aunque canceles.`;
      ir("confirmarCancel", { reservaId: r.id }, `¿Cancelo tu lugar en *${r.clase}* ${elDia(r.fecha)} a las *${hora12(r.hora)}*?\n${aviso}\n\nResponde *sí* para cancelarla o *no* para conservarla.`);
    }
    function flujoCancelar(texto) {
      const rs = misReservas();
      if (!rs.length) return ir("menu", {}, "No tienes clases apartadas por ahora.");
      const f = sacarFecha(texto), delDia = f ? rs.filter(r => r.fecha === f) : [];
      if (rs.length === 1 || delDia.length === 1) return pedirCancelacion(delDia[0] || rs[0]);
      ir("cancelar", { reservas: rs.map(r => r.id) }, `¿Cuál quieres cancelar?\n\n${rs.slice(0, 8).map((r, i) => lineaReserva(r, i + 1)).join("\n")}\n\nResponde con el número.`);
    }
    async function flujoTicket() {
      const rs = misReservas();
      if (!rs.length) return ir("menu", {}, "No tienes clases apartadas por ahora. Escribe *1* para reservar.");
      if (rs.length === 1) { imagen = await ticket(rs[0], studio, "🎟️ Aquí está tu código"); return ir("menu", {}, imagen.caption); }
      ir("ticket", { reservas: rs.map(r => r.id) }, `¿De cuál clase quieres el código?\n\n${rs.slice(0, 8).map((r, i) => lineaReserva(r, i + 1)).join("\n")}\n\nResponde con el número.`);
    }
    function flujoMis() {
      const rs = misReservas();
      if (!rs.length) return ir("menu", {}, `No tienes clases apartadas${hola}. ¿Te reservo una? Escribe *1* o dime qué clase quieres.`);
      ir("menu", {}, `Tus próximas clases:\n\n${rs.slice(0, 8).map((r, i) => `${lineaReserva(r, i + 1)}\n   Folio ${r.folio}`).join("\n")}\n\nPara cancelar escribe *cancelar*; para tu código, *ticket*.`);
    }
    function flujoSaldo() {
      if (!socio) return ir("menu", {}, `Todavía no te tengo registrado${hola}. ${paquetesTexto()}\n\nCuando compres tu paquete en recepción, escríbeme y te aparto lugar.`);
      const vigentes = d.compras.filter(c => c.socioId === socio.id && !c.anulada && c.vence >= hoy() && R.restantes(c, d.reservas) > 0).sort((a, b) => a.vence.localeCompare(b.vence));
      if (!vigentes.length) return ir("menu", {}, sinPaquete());
      ir("menu", {}, "Tu paquete:\n\n" + vigentes.map(c => { const r = R.restantes(c, d.reservas); return `• *${c.nombre}*: ${r === Infinity ? "clases ilimitadas" : `te quedan ${r} clase${r === 1 ? "" : "s"}`}, vence ${elDia(c.vence)}${c.inicio > hoy() ? ` (empieza ${elDia(c.inicio)})` : ""}`; }).join("\n"));
    }

    /* Lo que pide el socio (por sus palabras o por el número del menú). Lo que le toca a un socio exige saber quién es;
       el horario, los precios y la dirección se contestan a cualquiera. */
    async function despachar(pide, texto) {
      const traeDatos = !!(sacarFecha(texto) || sacarHora(texto) || clasesQuePide(texto, d.clases));
      const info = ["horario", "precios", "ubicacion", "gracias"].includes(pide);
      const quiere = ["cancelar", "mis", "ticket", "saldo"].includes(pide) ? pide : !info && (pide === "reservar" || traeDatos || estado === "elegir" || estado === "confirmar") ? "reservar" : null;
      if (quiere && !socio && !pol.altaBot) return identificar(quiere, texto);
      if (pide === "cancelar") { if (socio) flujoCancelar(texto); else ir("menu", {}, "No encontré reservas con este número 🤔."); }
      else if (pide === "mis") flujoMis();
      else if (pide === "ticket") await flujoTicket();
      else if (pide === "saldo") flujoSaldo();
      else if (pide === "horario" || pide === "precios") ir("menu", {}, pide === "precios" ? `${paquetesTexto() || "Pregunta en recepción por los paquetes."}\n\n¿Te aparto una clase? Escribe *1*.` : `${horarioTexto()}\n\n${paquetesTexto()}`.trim());
      else if (pide === "ubicacion") ir("menu", {}, studio.direccion ? `📍 Estamos en ${studio.direccion}.` : `Pregúntanos en recepción${studio.telefono ? ` al ${studio.telefono}` : ""} 🙂.`);
      else if (pide === "gracias") ir("menu", {}, "¡Con gusto! Aquí estoy cuando quieras reservar 💪.");
      else if (quiere === "reservar") await flujoReservar(texto);
      else ir(estado === "nuevo" ? "menu" : estado, datos, estado === "nuevo" ? `¡Hola${hola}! 👋 Soy el asistente de *${studio.nombre}*.\n\n${MENU}` : `Perdón, no te entendí bien 😅.\n\n${MENU}`);
    }

    /* ---------- 1) lo que se esperaba según el paso de la conversación ---------- */
    const intent = t === "0" ? "menu" : intencion(t);
    let listo = false;
    if (intent === "menu" || (intent === "saludo" && estado !== "nombre")) { saludo(); listo = true; }
    else if (estado === "nombre") {
      const nombre = original.replace(/\s+/g, " ").trim();
      if (!pol.altaBot) identificar("reservar", datos.pendiente || "");
      else if (/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]{5,90}$/.test(nombre) && nombre.split(" ").length >= 2) {
        socio = await enFila(`studio:${studio.id}`, () => R.nuevoSocioBot({ studioId: studio.id, nombre: nombre.split(" ").map(w => cap(w.toLowerCase())).join(" "), telefono: tel.length === 10 ? tel : "", waId }));
        d.socios.push(socio);
        await flujoReservar(datos.pendiente || "");
        resp = `Gracias, ${primerNombre(socio.nombre)} 🙌. Ya quedaste registrado con el número *${R.etiquetaSocio(socio.numero)}*.\n\n${resp}`;
      } else ir("nombre", datos, "Escríbeme tu nombre y apellido, por favor (ej. _Mariana López Hernández_).");
      listo = true;
    }
    else if (estado === "numero" || estado === "verificar") {
      // primero el número de socio y luego los últimos 4 dígitos de su teléfono; si manda los dos juntos ("42 5678") se revisa de una vez
      const dato = estado === "numero" ? R.leerNumeroSocio(original) : { numero: datos.numero, ultimos4: original.replace(/\D/g, "").length === 4 ? original.replace(/\D/g, "") : null };
      if (!dato) ir("numero", datos, "No te entendí 😅. Mándame solo tu número de socio, por ejemplo _S-0042_ (o _42_).");
      else if (!dato.ultimos4) ir("verificar", { accion: datos.accion, pendiente: datos.pendiente, numero: dato.numero }, "Gracias. Para confirmar que eres tú, ¿cuáles son los *últimos 4 dígitos* del teléfono que registraste en el studio?");
      else {
        const candidato = d.socios.find(s => s.numero === dato.numero);
        if (candidato?.telefono && candidato.telefono.slice(-4) === dato.ultimos4) {
          fallos = 0;
          candidato.waId = waId;   // desde aquí este WhatsApp ya es suyo y no se lo vuelve a pedir
          await enFila(`studio:${studio.id}`, () => docPut("st_socios", candidato.id, candidato));
          socio = candidato;
          await despachar(datos.accion, datos.pendiente || "");
          resp = `¡Listo, ${primerNombre(socio.nombre)}! Ya te reconocí ✅.\n\n${resp}`;
        } else if (++fallos >= 3) ir("bloqueado", {}, `Por seguridad no puedo seguir revisando datos desde este número 🔒. Pásate por recepción${studio.telefono ? ` o llámanos al ${studio.telefono}` : ""} y con gusto te ayudan.`);
        else ir("numero", { accion: datos.accion, pendiente: datos.pendiente }, `Esos datos no coinciden 😕. Escríbeme de nuevo tu número de socio (te quedan ${3 - fallos} intento${3 - fallos === 1 ? "" : "s"}). Si no lo recuerdas, pídelo en recepción.`);
      }
      listo = true;
    }
    else if (estado === "elegir" && num && datos.opciones?.[num - 1]) { pedirConfirmacion(datos.opciones[num - 1]); listo = true; }
    else if (estado === "confirmar") {
      const sn = siNo(t);
      if (sn === "si" || num === 1) { await hacerReserva(); listo = true; }
      else if (sn === "no" || num === 2) { ir("menu", {}, "Va, no aparté nada. Si quieres otra clase, dime cuál 🙂."); listo = true; }
    }
    else if ((estado === "cancelar" || estado === "ticket") && num && datos.reservas?.[num - 1]) {
      const r = d.reservas.find(x => x.id === datos.reservas[num - 1]);
      if (r && r.estado === "reservada" && r.socioId === socio?.id) {
        if (estado === "cancelar") pedirCancelacion(r);
        else { imagen = await ticket(r, studio, "🎟️ Aquí está tu código"); ir("menu", {}, imagen.caption); }
        listo = true;
      }
    }
    else if (estado === "confirmarCancel") {
      const sn = siNo(t);
      if (sn === "si" || num === 1 || intent === "cancelar") {
        try {
          const r = await enFila(`studio:${studio.id}`, () => R.cancelarReserva(datos.reservaId, { studioId: studio.id, quien: "whatsapp", motivo: "Cancelada por el socio vía WhatsApp" }));
          ir("menu", {}, `Listo, cancelé tu lugar en *${r.clase}* ${elDia(r.fecha)} ✅.${r.devuelta ? " La clase regresó a tu paquete." : " Como fue con poca anticipación, la clase se descontó de tu paquete."}`);
          avisarStudio(studio.id, { titulo: "Reserva cancelada por WhatsApp", texto: `${r.socio} · ${r.clase} ${fechaCorta(r.fecha)} ${hora12(r.hora)}`, vista: "st_agenda" });
        } catch (e) { if (!(e instanceof Rechazo)) throw e; ir("menu", {}, `😕 ${e.message}`); }
        listo = true;
      } else if (sn === "no" || num === 2) { ir("menu", {}, "Perfecto, tu lugar sigue apartado 👌."); listo = true; }
    }

    /* ---------- 2) lo que pide con sus palabras o con el número del menú ---------- */
    if (!listo) {
      const porNumero = estado !== "elegir" && estado !== "cancelar" && estado !== "ticket" && num ? ["reservar", "mis", "cancelar", "saldo", "horario"][num - 1] : null;
      await despachar(porNumero || intent, t);
    }

    await guardarConv(waId, studio.id, estado, datos);
    res.json({ respuesta: resp, imagen });
  }));
}
