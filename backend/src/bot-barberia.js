/* Bot de WhatsApp de una barbería: agenda, consulta y cancela citas y manda la liga para pagarlas con tarjeta.
   Lo llama bot-studio.js cuando la línea pertenece a una barbería (mismo endpoint y mismo X-Bot-Token de n8n).
   Las citas pasan por studio-barberia.js igual que las del panel y las del portal: el bot nunca promete una hora que el
   servidor no pueda dar (horario del barbero, comida, citas ya puestas, límite de citas abiertas).
   El cliente escribe con sus palabras: «quiero un corte mañana a las 5», «¿qué citas tengo?», «cancela mi cita del jueves»,
   «quiero pagar». Los números de las listas también funcionan.
   Quién escribe se reconoce por su WhatsApp o por el teléfono que registró la barbería; si no, pide su número de cliente
   y los últimos 4 dígitos de su teléfono (3 intentos y se bloquea por 2 h). El alta automática solo existe con «politica.altaBot». */
import { docsDe, docPut } from "./db.js";
import { Rechazo } from "./rules.js";
import { hora12 } from "./avisos.js";
import { norm, fecha as sacarFecha, hora as sacarHora, franja as sacarFranja, siNo } from "./bot-entender.js";
import * as R from "./studio-reglas.js";
import * as B from "./studio-barberia.js";
import { planDeStudio, tieneModulo } from "./studio-planes.js";
import { cobrosActivos, crearCobroCita } from "./studio-cobros.js";
import { hoy, addDays, fromYmd, minutos, pad } from "./util.js";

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

const INTENCIONES = [
  ["cancelar", ["cancelar", "cancela", "cancelo", "cancelarla", "cancelala", "ya no voy", "no voy a ir", "no voy a poder", "no podre ir", "no puedo ir", "ya no puedo ir", "liberar mi hora", "quitar mi cita"]],
  ["pagar", ["pagar", "pagarla", "quiero pagar", "pagar con tarjeta", "pagar ahora", "liga de pago", "link de pago", "pagar mi cita"]],
  ["mis", ["mis citas", "mi cita", "cuando es mi cita", "a que hora es mi cita", "tengo cita", "que citas tengo", "que cita tengo", "mi proxima cita"]],
  ["servicios", ["precio", "precios", "cuanto cuesta", "cuanto cuestan", "cuanto sale", "costo", "costos", "servicios", "que servicios", "que hacen", "horario", "horarios", "a que hora abren", "hasta que hora", "abren", "cierran"]],
  ["ubicacion", ["donde estan", "donde queda", "donde se ubican", "direccion", "ubicacion", "como llego"]],
  ["agendar", ["agendar", "agenda", "agendame", "cita", "apartar", "apartame", "aparta", "reservar", "reserva", "reservame", "quiero un", "quiero una", "necesito un", "corte", "cortar", "cortarme", "barba", "afeitar", "rasurar", "arreglarme", "arreglo"]],
  ["gracias", ["gracias", "muchas gracias", "mil gracias", "te agradezco", "ok gracias", "listo gracias", "bye", "adios", "hasta luego", "nos vemos"]],
  ["saludo", ["hola", "holi", "buenas", "buen dia", "buenos dias", "buenas tardes", "buenas noches", "que tal", "menu", "inicio", "empezar", "ayuda", "opciones"]],
];
const intencion = t => { for (const [k, frases] of INTENCIONES) if (tiene(t, frases)) return k; return null; };

const VACIAS = new Set(["con", "del", "las", "los", "para", "una", "uno", "por"]);
const palabras = s => norm(s).split(" ").filter(w => w.length >= 3 && !VACIAS.has(w));
const SINONIMOS = [["corte", "cortar", "cortarme", "pelo", "cabello", "fade", "degradado"], ["barba", "afeitar", "afeitado", "rasurar", "rasurado", "perfilado"]];
/* El servicio que pidió: el que más palabras de su nombre aparecen en el mensaje («corte y barba» gana al «corte» solo).
   Devuelve el servicio, o null si no está claro cuál. */
function servicioQuePide(t, servicios) {
  const pts = servicios.map(s => {
    const ws = palabras(s.nombre), hit = ws.filter(w => tiene(t, [w]) || SINONIMOS.some(g => g.includes(w) && tiene(t, g))).length;
    return { s, hit, ratio: ws.length ? hit / ws.length : 0 };
  }).filter(x => x.hit).sort((a, b) => b.ratio - a.ratio || b.hit - a.hit);
  if (!pts.length) return null;
  return pts.length === 1 || pts[0].ratio !== pts[1].ratio || pts[0].hit !== pts[1].hit ? pts[0].s : null;
}
const barberoQuePide = (t, barberos) => barberos.find(b => palabras(b.nombre).some(w => tiene(t, [w]))) || null;
/* en una barbería «a las 5» es 5 de la tarde, y «a las 10» puede ser de la mañana o de la noche */
function horasPosibles(t) {
  const h = sacarHora(t); if (!h) return null;
  if (/\b(am|a m|pm|p m)\b|\b(de|en|por) la (manana|tarde|noche)\b/.test(t)) return [h];
  const H = Number(h.slice(0, 2)), M = h.slice(3);
  if (H >= 1 && H <= 7) return [`${pad(H + 12)}:${M}`];
  if (H >= 8 && H <= 11) return [h, `${pad(H + 12)}:${M}`];
  return [h];
}
const FRANJAS = { manana: [0, 720], tarde: [720, 1140], noche: [1140, 1440] };

export async function responderBarberia({ studio, waId, original, perfil, enFila, avisarStudio, leerConv, guardarConv, origenes = [], apiPublica = "" }) {
  const pol = R.politicaDe(studio), plan = await planDeStudio(studio);
  let { estado, datos } = await leerConv(waId, studio.id);
  const llama = studio.telefono ? ` o llámanos al ${studio.telefono}` : "";
  if (estado === "bloqueado") return { respuesta: `Por seguridad no puedo seguir revisando datos desde este número 🔒. Pásate por la barbería${llama} y con gusto te ayudan.`, imagen: null };
  let resp = "", fallos = datos.fallos || 0;
  const ir = (e, d, texto) => { estado = e; datos = fallos ? { ...d, fallos } : d; resp = texto; };
  const t = norm(original), num = /^\d{1,2}$/.test(t) ? Number(t) : null;

  const [servicios, barberos, socios] = await Promise.all([docsDe("st_servicios", "studioId", studio.id), docsDe("st_maestros", "studioId", studio.id), docsDe("st_socios", "studioId", studio.id)]);
  let citas = await docsDe("st_citas", "studioId", studio.id);
  const activos = servicios.filter(s => s.activo !== false).sort((a, b) => a.precio - b.precio || a.nombre.localeCompare(b.nombre));
  const equipo = barberos.filter(b => b.activo !== false && b.horario);
  const puedePagar = tieneModulo(plan, "portal") && await cobrosActivos(studio.id);

  const tel = R.telMx(waId);
  let socio = socios.find(s => s.waId === waId) || socios.find(s => s.telefono && s.telefono === tel) || null;
  if (socio && socio.waId !== waId) { socio.waId = waId; await docPut("st_socios", socio.id, socio); }
  const hola = socio ? `, ${primerNombre(socio.nombre)}` : perfil ? `, ${primerNombre(perfil)}` : "";

  const MENU = `Escríbeme lo que necesitas, por ejemplo:\n• _Quiero un corte mañana a las 5_\n• _¿Qué citas tengo?_\n• _Cancela mi cita del jueves_\n\n` +
    `O responde con un número:\n1️⃣ Agendar · 2️⃣ Mis citas · 3️⃣ Cancelar · 4️⃣ Pagar · 5️⃣ Servicios y horario`;
  const saludo = () => ir("menu", {}, `¡Hola${hola}! 👋 Soy el asistente de *${studio.nombre}*.\n\n${MENU}`);

  const serviciosTexto = () => activos.length ? "💈 Nuestros servicios:\n" + activos.map(s => `• *${s.nombre}*: ${dinero(s.precio)} (${s.duracion} min)`).join("\n") : "";
  const horarioTexto = () => {
    const l = equipo.sort((a, b) => a.nombre.localeCompare(b.nombre)).map(b => {
      const h = b.horario, dias = h.dias.length === 7 ? "todos los días" : [1, 2, 3, 4, 5, 6, 0].filter(n => h.dias.includes(n)).map(n => DIAS_C[n]).join(", ");
      return `• *${primerNombre(b.nombre)}*: ${dias}, de ${hora12(h.desde)} a ${hora12(h.hasta)}`;
    });
    return l.length ? "🕒 Horario de atención:\n" + l.join("\n") : "";
  };
  const misCitas = () => citas.filter(c => socio && c.socioId === socio.id && c.estado === "reservada" && !R.yaEmpezo(c.fecha, c.hora)).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const lineaCita = (c, n) => `*${n}.* ${fechaCorta(c.fecha)} · ${hora12(c.hora)} · ${c.servicio} con ${primerNombre(c.barbero)}`;
  const estadoPago = c => c.pago ? "✅ pagada" : `por pagar ${dinero(c.precio)}`;

  const identificar = (accion, texto) => ir("numero", { accion, pendiente: texto },
    `Antes necesito saber quién eres 🙂. ¿Me compartes tu *número de cliente*? Es el que te dieron en la barbería al registrarte (por ejemplo _S-0042_).\n\nSi todavía no eres cliente, pásate por la barbería${llama} y te registran.`);

  /* ---------- horas libres ---------- */
  const horasDe = async (servicio, barberoId, fecha) => {
    try { return (await B.disponibilidad({ studio, servicioId: servicio.id, fecha, barberoId })).horas; }
    catch (e) { if (e instanceof Rechazo) return []; throw e; }
  };
  const opcion = (servicio, barberoId, fecha, h) => ({ servicioId: servicio.id, barberoId: barberoId || "", fecha, hora: h.hora });
  const lineaSlot = (o, servicio, barberoId, h, n) => `*${n}.* ${fechaCorta(o.fecha)} · ${hora12(o.hora)}${barberoId ? "" : h.barberos.length === 1 ? ` con ${primerNombre(h.barberos[0].nombre)}` : ""}`;

  function pedirConfirmacion(o) {
    const sv = servicios.find(s => s.id === o.servicioId), bar = barberos.find(b => b.id === o.barberoId);
    if (!sv) return saludo();
    ir("confirmar", o, `¿Te agendo *${sv.nombre}* (${dinero(sv.precio)}) ${elDia(o.fecha)} a las *${hora12(o.hora)}*${bar ? ` con *${primerNombre(bar.nombre)}*` : ""}?\n\nResponde *sí* para confirmar o *no*.`);
  }

  async function flujoAgendar(texto, base = {}) {
    if (!socio && !pol.altaBot) return identificar("agendar", texto);
    if (!socio) return ir("nombre", { pendiente: texto }, `¡Con gusto${perfil ? `, ${primerNombre(perfil)}` : ""}! 🙌 Antes de agendarte, ¿me compartes tu *nombre completo*?`);
    if (!activos.length || !equipo.length) return ir("menu", {}, `Por ahora no tenemos horarios abiertos 😕. Llámanos${studio.telefono ? ` al ${studio.telefono}` : ""} y con gusto te ayudamos.`);
    let sv = base.servicioId ? activos.find(s => s.id === base.servicioId) : servicioQuePide(norm(texto), activos);
    if (!sv && activos.length === 1) sv = activos[0];
    if (!sv) return ir("servicio", { pendiente: texto, barberoId: base.barberoId || "" }, `¿Qué servicio quieres?\n\n${activos.slice(0, 9).map((s, i) => `*${i + 1}.* ${s.nombre} · ${dinero(s.precio)} · ${s.duracion} min`).join("\n")}\n\nResponde con el número.`);
    const tt = norm(texto), bar = barberoQuePide(tt, equipo), barberoId = bar?.id || base.barberoId || "";
    const f = sacarFecha(tt), hs = horasPosibles(tt), fr = sacarFranja(tt);
    const fechas = f ? [f] : Array.from({ length: Math.min(7, pol.diasAnticipacion) + 1 }, (_, i) => addDays(hoy(), i));
    const slots = [];
    for (const fe of fechas) {
      let hs_ = await horasDe(sv, barberoId, fe);
      // la franja («en la tarde») solo filtra cuando no dio una hora: «a las 7 de la tarde» ya trae su hora y la tarde del cliente llega hasta la noche
      if (FRANJAS[fr] && !hs) hs_ = hs_.filter(h => minutos(h.hora) >= FRANJAS[fr][0] && minutos(h.hora) < FRANJAS[fr][1]);
      const exactas = hs ? hs_.filter(h => hs.includes(h.hora)) : [];
      if (exactas.length && f) return pedirConfirmacion(opcion(sv, barberoId, fe, exactas[0]));
      // con día y hora que no están libres se ofrecen las demás de ese día; con varios días, las que coinciden con la hora
      // pedida o, si no la dio, las primeras de cada día para que haya variedad
      slots.push(...(exactas.length ? exactas : f ? hs_ : hs_.slice(0, 3)).map(h => ({ fe, h })));
      if (slots.length >= 8) break;
    }
    const lista = slots.slice(0, 8);
    const filtros = [bar ? `con ${primerNombre(bar.nombre)}` : "", f ? elDia(f) : "", { manana: "en la mañana", tarde: "en la tarde", noche: "en la noche" }[fr] || ""].filter(Boolean).join(" ");
    if (!lista.length) return ir("menu", {}, `No encontré horas libres${filtros ? ` ${filtros}` : ""} para *${sv.nombre}* 😕. ${f ? "Prueba con otro día." : "Escríbeme más tarde y reviso de nuevo."}`);
    const titulo = hs && f ? `A esa hora no tengo lugar${filtros ? ` (${filtros})` : ""}, pero hay estas opciones:` : `Estas horas están libres para *${sv.nombre}*${filtros ? ` ${filtros}` : ""}:`;
    const opciones = lista.map(({ fe, h }) => opcion(sv, barberoId, fe, h));
    ir("elegir", { opciones, servicioId: sv.id, barberoId }, `${titulo}\n\n${lista.map(({ fe, h }, i) => lineaSlot(opciones[i], sv, barberoId, h, i + 1)).join("\n")}\n\nResponde con el número de la hora.`);
  }

  async function hacerCita() {
    try {
      const c = await enFila(`studio:${studio.id}`, () => B.agendarCita({ studioId: studio.id, socioId: socio.id, servicioId: datos.servicioId, barberoId: datos.barberoId || "", fecha: datos.fecha, hora: datos.hora, via: "whatsapp", quien: "whatsapp" }));
      citas.push(c);
      const sig = puedePagar && c.precio > 0 ? `\n\n💳 Si quieres dejarla pagada con tarjeta, escribe *pagar*. Si prefieres, pagas ${dinero(c.precio)} en la barbería.` : `\n\nPagas ${dinero(c.precio)} en la barbería al llegar (efectivo, tarjeta o transferencia).`;
      ir("menu", {}, `✅ ¡Listo, ${primerNombre(socio.nombre)}! Tu cita quedó agendada.\n\n💈 *${c.servicio}* con ${c.barbero}\n📅 ${cap(fechaLarga(c.fecha))} · ${hora12(c.hora)}\n🔖 Folio *${c.folio}*` +
        (studio.direccion ? `\n📍 ${studio.direccion}` : "") + sig + (pol.horasCancelar ? `\n\nSi no puedes ir, cancélala con ${pol.horasCancelar} h de anticipación.` : ""));
      avisarStudio(studio.id, { titulo: "Nueva cita por WhatsApp", texto: `${c.socio} · ${c.servicio} ${fechaCorta(c.fecha)} ${hora12(c.hora)} con ${c.barbero}`, vista: "st_agenda" });
    } catch (e) {
      if (!(e instanceof Rechazo)) throw e;
      ir("menu", {}, `😕 ${e.message}\n\nEscríbeme otra vez qué día y hora te acomodan y reviso.`);
    }
  }

  function pedirCancelacion(c) {
    const aTiempo = R.cancelaATiempo(c, studio);
    if (c.pago) return ir("menu", {}, `Tu cita de *${c.servicio}* ${elDia(c.fecha)} a las ${hora12(c.hora)} ya está pagada. Para cancelarla o moverla, habla con la barbería${studio.telefono ? ` al ${studio.telefono}` : ""} 🙏.`);
    if (!aTiempo) return ir("menu", {}, `Faltan menos de ${pol.horasCancelar} h para tu cita de *${c.servicio}* y ya no se puede cancelar por aquí. Habla con la barbería${studio.telefono ? ` al ${studio.telefono}` : ""} 🙏.`);
    ir("confirmarCancel", { citaId: c.id }, `¿Cancelo tu cita de *${c.servicio}* ${elDia(c.fecha)} a las *${hora12(c.hora)}*?\n\nResponde *sí* para cancelarla o *no* para conservarla.`);
  }
  function flujoCancelar(texto) {
    const cs = misCitas();
    if (!cs.length) return ir("menu", {}, "No tienes citas agendadas por ahora.");
    const f = sacarFecha(norm(texto)), delDia = f ? cs.filter(c => c.fecha === f) : [];
    if (cs.length === 1 || delDia.length === 1) return pedirCancelacion(delDia[0] || cs[0]);
    ir("cancelar", { citas: cs.map(c => c.id) }, `¿Cuál quieres cancelar?\n\n${cs.slice(0, 8).map((c, i) => lineaCita(c, i + 1)).join("\n")}\n\nResponde con el número.`);
  }
  function flujoMis() {
    const cs = misCitas();
    if (!cs.length) return ir("menu", {}, `No tienes citas agendadas${hola}. ¿Te agendo una? Escribe *1* o dime qué servicio quieres.`);
    ir("menu", {}, `Tus próximas citas:\n\n${cs.slice(0, 8).map((c, i) => `${lineaCita(c, i + 1)}\n   ${estadoPago(c)} · Folio ${c.folio}`).join("\n")}\n\nPara cancelar escribe *cancelar*${puedePagar ? "; para pagar, *pagar*" : ""}.`);
  }
  async function enlacePago(c) {
    try {
      const j = await crearCobroCita({ studio, cuenta: { socio_id: socio.id, email: socio.correo || undefined }, citaId: c.id, volver: "", origenes, apiPublica });
      ir("menu", {}, `💳 Paga tu cita de *${c.servicio}* (${dinero(c.precio)}) aquí, con tarjeta en Mercado Pago:\n${j.url}\n\nCuando se apruebe, tu cita queda marcada como pagada ✅.`);
    } catch (e) { if (!(e instanceof Rechazo)) throw e; ir("menu", {}, `😕 ${e.message}`); }
  }
  async function flujoPagar() {
    const cs = misCitas().filter(c => !c.pago && c.precio > 0);
    if (!misCitas().length) return ir("menu", {}, "No tienes citas agendadas por ahora. Escribe *1* para agendar.");
    if (!cs.length) return ir("menu", {}, "Todas tus citas ya están pagadas ✅.");
    if (!puedePagar) return ir("menu", {}, `Por aquí todavía no recibimos pagos con tarjeta. Pagas tu cita en la barbería al llegar (efectivo, tarjeta o transferencia) 🙂.`);
    if (cs.length === 1) return enlacePago(cs[0]);
    ir("pagar", { citas: cs.map(c => c.id) }, `¿Cuál quieres pagar?\n\n${cs.slice(0, 8).map((c, i) => `${lineaCita(c, i + 1)} · ${dinero(c.precio)}`).join("\n")}\n\nResponde con el número.`);
  }

  async function despachar(pide, texto) {
    const tt = norm(texto), traeDatos = !!(sacarFecha(tt) || sacarHora(tt) || servicioQuePide(tt, activos));
    const info = ["servicios", "ubicacion", "gracias"].includes(pide);
    const enFlujo = ["servicio", "elegir", "confirmar"].includes(estado);
    const quiere = ["cancelar", "mis", "pagar"].includes(pide) ? pide : !info && (pide === "agendar" || traeDatos || enFlujo) ? "agendar" : null;
    if (quiere && !socio && !pol.altaBot) return identificar(quiere, texto);
    if (pide === "cancelar") { if (socio) flujoCancelar(texto); else ir("menu", {}, "No encontré citas con este número 🤔."); }
    else if (pide === "mis") flujoMis();
    else if (pide === "pagar") await flujoPagar();
    else if (pide === "servicios") ir("menu", {}, `${[serviciosTexto(), horarioTexto()].filter(Boolean).join("\n\n") || "Pregunta en la barbería por los servicios."}\n\n¿Te agendo? Escribe *1*.`);
    else if (pide === "ubicacion") ir("menu", {}, studio.direccion ? `📍 Estamos en ${studio.direccion}.` : `Pregúntanos en la barbería${studio.telefono ? ` al ${studio.telefono}` : ""} 🙂.`);
    else if (pide === "gracias") ir("menu", {}, "¡Con gusto! Aquí estoy cuando quieras agendar 💈.");
    else if (quiere === "agendar") await flujoAgendar(texto, enFlujo ? { servicioId: datos.servicioId, barberoId: datos.barberoId } : {});
    else ir(estado === "nuevo" ? "menu" : estado, datos, estado === "nuevo" ? `¡Hola${hola}! 👋 Soy el asistente de *${studio.nombre}*.\n\n${MENU}` : `Perdón, no te entendí bien 😅.\n\n${MENU}`);
  }

  /* ---------- 1) lo que se esperaba según el paso de la conversación ---------- */
  const intent = t === "0" ? "menu" : intencion(t);
  let listo = false;
  if (intent === "menu" || (intent === "saludo" && estado !== "nombre")) { saludo(); listo = true; }
  else if (estado === "nombre") {
    const nombre = original.replace(/\s+/g, " ").trim();
    if (!pol.altaBot) identificar("agendar", datos.pendiente || "");
    else if (/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]{5,90}$/.test(nombre) && nombre.split(" ").length >= 2) {
      socio = await enFila(`studio:${studio.id}`, () => R.nuevoSocioBot({ studioId: studio.id, nombre: nombre.split(" ").map(w => cap(w.toLowerCase())).join(" "), telefono: tel.length === 10 ? tel : "", waId }));
      await flujoAgendar(datos.pendiente || "");
      resp = `Gracias, ${primerNombre(socio.nombre)} 🙌. Ya quedaste registrado con el número *${R.etiquetaSocio(socio.numero)}*.\n\n${resp}`;
    } else ir("nombre", datos, "Escríbeme tu nombre y apellido, por favor (ej. _Mariana López Hernández_).");
    listo = true;
  }
  else if (estado === "numero" || estado === "verificar") {
    const dato = estado === "numero" ? R.leerNumeroSocio(original) : { numero: datos.numero, ultimos4: original.replace(/\D/g, "").length === 4 ? original.replace(/\D/g, "") : null };
    if (!dato) ir("numero", datos, "No te entendí 😅. Mándame solo tu número de cliente, por ejemplo _S-0042_ (o _42_).");
    else if (!dato.ultimos4) ir("verificar", { accion: datos.accion, pendiente: datos.pendiente, numero: dato.numero }, "Gracias. Para confirmar que eres tú, ¿cuáles son los *últimos 4 dígitos* del teléfono que registraste en la barbería?");
    else {
      const candidato = socios.find(s => s.numero === dato.numero);
      if (candidato?.telefono && candidato.telefono.slice(-4) === dato.ultimos4) {
        fallos = 0; candidato.waId = waId;
        await enFila(`studio:${studio.id}`, () => docPut("st_socios", candidato.id, candidato));
        socio = candidato;
        await despachar(datos.accion, datos.pendiente || "");
        resp = `¡Listo, ${primerNombre(socio.nombre)}! Ya te reconocí ✅.\n\n${resp}`;
      } else if (++fallos >= 3) ir("bloqueado", {}, `Por seguridad no puedo seguir revisando datos desde este número 🔒. Pásate por la barbería${llama} y con gusto te ayudan.`);
      else ir("numero", { accion: datos.accion, pendiente: datos.pendiente }, `Esos datos no coinciden 😕. Escríbeme de nuevo tu número de cliente (te quedan ${3 - fallos} intento${3 - fallos === 1 ? "" : "s"}). Si no lo recuerdas, pídelo en la barbería.`);
    }
    listo = true;
  }
  else if (estado === "servicio" && num && activos[num - 1]) { await flujoAgendar(datos.pendiente || "", { servicioId: activos[num - 1].id, barberoId: datos.barberoId }); listo = true; }
  else if (estado === "elegir" && num && datos.opciones?.[num - 1]) { pedirConfirmacion(datos.opciones[num - 1]); listo = true; }
  else if (estado === "confirmar") {
    const sn = siNo(t);
    if (sn === "si" || num === 1) { await hacerCita(); listo = true; }
    else if (sn === "no" || num === 2) { ir("menu", {}, "Va, no agendé nada. Si quieres otra hora, dime cuál 🙂."); listo = true; }
  }
  else if ((estado === "cancelar" || estado === "pagar") && num && datos.citas?.[num - 1]) {
    const c = citas.find(x => x.id === datos.citas[num - 1]);
    if (c && c.estado === "reservada" && c.socioId === socio?.id) { if (estado === "cancelar") pedirCancelacion(c); else await enlacePago(c); listo = true; }
  }
  else if (estado === "confirmarCancel") {
    const sn = siNo(t);
    if (sn === "si" || num === 1 || intent === "cancelar") {
      try {
        const c = await enFila(`studio:${studio.id}`, () => B.cancelarCita(datos.citaId, { studioId: studio.id, quien: "whatsapp", motivo: "Cancelada por el cliente vía WhatsApp", via: "whatsapp" }));
        ir("menu", {}, `Listo, cancelé tu cita de *${c.servicio}* ${elDia(c.fecha)} ✅. La hora quedó libre.`);
        avisarStudio(studio.id, { titulo: "Cita cancelada por WhatsApp", texto: `${c.socio} · ${c.servicio} ${fechaCorta(c.fecha)} ${hora12(c.hora)}`, vista: "st_agenda" });
      } catch (e) { if (!(e instanceof Rechazo)) throw e; ir("menu", {}, `😕 ${e.message}`); }
      listo = true;
    } else if (sn === "no" || num === 2) { ir("menu", {}, "Perfecto, tu cita sigue en pie 👌."); listo = true; }
  }

  /* ---------- 2) lo que pide con sus palabras o con el número del menú ---------- */
  if (!listo) {
    const enLista = ["servicio", "elegir", "cancelar", "pagar", "confirmar", "confirmarCancel"].includes(estado);
    const porNumero = !enLista && num ? ["agendar", "mis", "cancelar", "pagar", "servicios"][num - 1] : null;
    await despachar(porNumero || intent, original);
  }

  await guardarConv(waId, studio.id, estado, datos);
  return { respuesta: resp, imagen: null };
}
