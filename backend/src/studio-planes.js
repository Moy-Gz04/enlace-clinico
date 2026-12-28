/* Planes que Assistant ofrece a los studios (no confundir con los paquetes que el
   studio vende a sus socios, que viven en st_paquetes).
   Cada plan enciende módulos y pone topes:
   - modulos.reservas   agenda con reservas, llegada con QR y cancelaciones
   - modulos.socios     registro de socios
   - modulos.paquetes   venta de paquetes de clases y su saldo
   - modulos.whatsapp   bot de WhatsApp: el socio se identifica con su número de socio, reserva y recibe su ticket
   - modulos.portal     portal web para socios (socio): cuenta con correo o Google, saldo, reservas y ticket.
                        El pago de paquetes con tarjeta todavía no existe; hasta entonces el plan Portal sigue oculto.
   - modulos.reportes   reporte mensual de asistencia, ocupación y ventas
   - modulos.rutinas    (gimnasios) rutinas, perfil y progreso del socio en su portal; las de pago se cobran con tarjeta
   - modulos.citas      (barberías) agenda de citas por barbero, servicios con precio y cobro de cada cita
   - plan.para          "gimnasio" o "barberia" para los planes de esos giros; sin él es un plan de studio. Un gimnasio no reserva clases:
                        sus planes llevan socios y paquetes (membresías) siempre, y nunca reservas ni WhatsApp. Una barbería agenda citas:
                        sus planes llevan clientes y citas siempre, y nunca reservas de clases ni paquetes; el bot de WhatsApp agenda sus citas.
   - topes.*            máximo de maestros, clases activas, socios y cuentas (0 = sin límite)
   Los ids se conservan entre versiones (st-reservas hoy se llama Sencillo, st-completo es el de WhatsApp)
   para que los studios que ya los tienen no se queden sin plan. */
import { docsDe, docGet, docPut, docDel } from "./db.js";
import { Rechazo } from "./rules.js";
import { hoy, addDays, addMonths, limpiar } from "./util.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };

export const MODULOS = ["reservas", "socios", "paquetes", "whatsapp", "portal", "reportes", "rutinas", "citas"];
export const TOPES = ["maestros", "clases", "socios", "cuentas"];
export const NOMBRE_MODULO = { reservas: "Reservas", socios: "Socios", paquetes: "Venta de paquetes", whatsapp: "Bot de WhatsApp", portal: "Portal de socios", reportes: "Reportes", rutinas: "Rutinas", citas: "Citas" };
export const PLAN_COMPLETO = "st-completo";
export const PLAN_GYM_COMPLETO = "gym-completo";
export const PLAN_BARBER_PORTAL = "barber-portal";
/* ¿Este plan es para gimnasios? Un plan sin `para` es de studio. */
export const esPlanGym = p => p?.para === "gimnasio";
export const esPlanBarberia = p => p?.para === "barberia";
/* Tipo de plan que le toca a un giro: "gimnasio", "barberia" o "studio" (todos los demás giros) */
export const tipoDeGiro = giro => giro === "gimnasio" ? "gimnasio" : giro === "barberia" ? "barberia" : "studio";
export const tipoDePlan = p => p?.para === "gimnasio" || p?.para === "barberia" ? p.para : "studio";
/* ¿El plan sirve para el giro de este studio? Cada giro solo ve y contrata los planes de su tipo */
export const planSirve = (plan, studio) => tipoDePlan(plan) === tipoDeGiro(studio?.giro);
/* Plan con todo incluido de cada tipo: el que se asigna a quien no tiene plan */
export const planCompletoDe = giro => ({ gimnasio: PLAN_GYM_COMPLETO, barberia: PLAN_BARBER_PORTAL, studio: PLAN_COMPLETO })[tipoDeGiro(giro)];

/* Sube este número cuando cambies el catálogo: al arrancar se reescriben los planes que se quedaron en una versión anterior. */
const VERSION_CATALOGO = 11;
/* Desde la v8 (2026-12-22) cada plan cobra una instalación única (`setup`: arranque, carga de socios y capacitación)
   y una mensualidad menor. La v9 (2026-12-22) agrega los cuatro planes de gimnasio (Base, Plus, Portal y Completo). La v10 (2026-12-23) agrega los de barbería; la v11 los deja en cuatro (Base, Plus, WhatsApp y Portal). `minMeses` es el compromiso mínimo que se le explica al studio; no bloquea nada en el sistema.
   Los studios que ya estaban dados de alta conservan su cuota y no deben instalación. */
/* Planes que ya no se ofrecen: al arrancar se borran y sus studios pasan al plan que les corresponde.
   La prueba gratis se retiró (2026-12-17): quien seguía en ella pasa a Sencillo con su primer pago en un mes. */
const PLANES_RETIRADOS = { "st-horario": "st-reservas", "st-prueba": "st-reservas" };
/* Planes que el catálogo vuelve a dejar visibles aunque en la base estuvieran ocultos (se aplica al subir la versión) */
const REACTIVAR = new Set(["st-portal"]);

export const PLANES_STUDIO = [
  { id: "st-reservas", nombre: "Sencillo", precio: 500, setup: 1500, minMeses: 6, orden: 2, activo: true, destacado: true,
    lema: "Todo lo que recepción necesita para operar el studio, sin bot ni portal.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: false, portal: false, reportes: true, rutinas: false },
    topes: { maestros: 15, clases: 60, socios: 300, cuentas: 2 },
    incluye: ["Horario semanal de hasta 60 clases y 15 maestros", "Socios con número de socio y su saldo (hasta 300)", "Venta de paquetes y anulaciones", "Reservas con cupo y llegada con QR", "Reporte mensual de asistencia y ventas", "2 cuentas para recepción"],
    excluye: ["Bot de WhatsApp", "Portal de socios"] },
  { id: PLAN_COMPLETO, nombre: "WhatsApp", precio: 750, setup: 2250, minMeses: 6, orden: 3, activo: true, destacado: false,
    lema: "Tus socios reservan por WhatsApp con su número de socio y reciben su ticket al instante.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: true, portal: false, reportes: true, rutinas: false },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 5 },
    incluye: ["Todo lo del plan Sencillo", "Bot de WhatsApp: el socio da su número, ve qué clases hay y con quién, y reserva", "Ticket con QR por WhatsApp", "Consulta de saldo y cancelación desde el chat", "Maestros, clases y socios sin límite", "5 cuentas para tu equipo"],
    excluye: ["Portal de socios"] },
  { id: "st-portal", nombre: "Portal", precio: 950, setup: 3000, minMeses: 6, orden: 4, activo: true, destacado: false,
    lema: "Tus socios llevan su saldo y reservan desde su propia página, con su correo o con Google.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: true, portal: true, reportes: true, rutinas: false },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 8 },
    incluye: ["Todo lo del plan WhatsApp", "Portal de socios con su liga: crean su cuenta con su número de socio y entran con correo o Google", "Saldo, reservas, cancelaciones y ticket con QR desde el celular", "Pago de paquetes con tarjeta desde el portal: el dinero llega directo a la cuenta de Mercado Pago de tu studio", "8 cuentas para tu equipo"],
    excluye: [] },
].map(p => ({ ...p, version: VERSION_CATALOGO }));

/* Planes de gimnasio: de menos a más. Cada escalón suma una pieza (reportes → portal y tarjeta → rutinas y sin tope).
   Un gimnasio vende membresías (paquetes por vigencia) y registra la entrada en recepción: no usa reservas ni el bot de clases. */
const BASE_GYM = { para: "gimnasio", minMeses: 6, activo: true, destacado: false };
const MOD_GYM = { reservas: false, socios: true, paquetes: true, whatsapp: false };
export const PLANES_GYM = [
  { ...BASE_GYM, id: "gym-base", nombre: "Gym Base", precio: 700, setup: 2000, orden: 10,
    lema: "Socios, membresías y control de entradas en recepción.",
    modulos: { ...MOD_GYM, portal: false, reportes: false, rutinas: false },
    topes: { maestros: 0, clases: 0, socios: 400, cuentas: 2 },
    incluye: ["Socios con número de socio (hasta 400)", "Membresías mensual, trimestral, anual o las que definas", "Registro de entrada en recepción y aviso de membresía vencida", "2 cuentas para recepción"],
    excluye: ["Reportes", "Portal de socios", "Rutinas"] },
  { ...BASE_GYM, id: "gym-plus", nombre: "Gym Plus", precio: 950, setup: 2800, orden: 11, destacado: true,
    lema: "Todo lo de Base más los reportes para saber cómo va el gimnasio.",
    modulos: { ...MOD_GYM, portal: false, reportes: true, rutinas: false },
    topes: { maestros: 0, clases: 0, socios: 800, cuentas: 4 },
    incluye: ["Todo lo de Gym Base", "Hasta 800 socios", "Reportes del mes: ingresos, entradas y membresías por vencer", "4 cuentas para tu equipo"],
    excluye: ["Portal de socios", "Rutinas"] },
  { ...BASE_GYM, id: "gym-portal", nombre: "Gym Portal", precio: 1200, setup: 3200, orden: 12,
    lema: "Tus socios ven su membresía y la renuevan con tarjeta desde su celular.",
    modulos: { ...MOD_GYM, portal: true, reportes: true, rutinas: false },
    topes: { maestros: 0, clases: 0, socios: 1500, cuentas: 6 },
    incluye: ["Todo lo de Gym Plus", "Portal de socios: entran con su correo o con Google", "Membresía, vencimiento y entradas desde el celular", "Pago de membresías con tarjeta: el dinero llega directo a tu Mercado Pago", "Hasta 1,500 socios y 6 cuentas"],
    excluye: ["Rutinas y progreso"] },
  { ...BASE_GYM, id: PLAN_GYM_COMPLETO, nombre: "Gym Completo", precio: 1500, setup: 3500, orden: 13,
    lema: "Todo junto: membresías, portal, rutinas con progreso y sin tope de socios.",
    modulos: { ...MOD_GYM, portal: true, reportes: true, rutinas: true },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 10 },
    incluye: ["Todo lo de Gym Portal", "Rutinas: incluidas, asignadas a un socio o de pago con tarjeta", "El socio registra series, pesos y medidas y ve su progreso", "Socios sin límite", "10 cuentas para tu equipo"],
    excluye: [] },
].map(p => ({ ...p, version: VERSION_CATALOGO }));

/* Planes de barbería: agenda de citas con cobro. Cada escalón suma una pieza (reportes → portal con pago con tarjeta).
   Una barbería agenda citas por barbero y servicio y cobra cada una: no usa clases, paquetes ni el bot de clases. */
const BASE_BARBER = { para: "barberia", minMeses: 6, activo: true, destacado: false };
const MOD_BARBER = { reservas: false, socios: true, paquetes: false, whatsapp: false, rutinas: false, citas: true };
export const PLANES_BARBERIA = [
  { ...BASE_BARBER, id: "barber-base", nombre: "Barber Base", precio: 500, setup: 1500, orden: 20,
    lema: "Agenda de citas por barbero, servicios con precio y cobro de cada cita.",
    modulos: { ...MOD_BARBER, portal: false, reportes: false },
    topes: { maestros: 3, clases: 0, socios: 500, cuentas: 2 },
    incluye: ["Agenda diaria de citas por barbero, con sus horarios", "Servicios con duración y precio (corte, barba, combo…)", "Clientes con su historial de citas (hasta 500)", "Cobro de cada cita en efectivo, tarjeta o transferencia y total cobrado del día", "Hasta 3 barberos y 2 cuentas para recepción"],
    excluye: ["Reportes", "Bot de WhatsApp", "Portal para que el cliente agende y pague"] },
  { ...BASE_BARBER, id: "barber-plus", nombre: "Barber Plus", precio: 750, setup: 2200, orden: 21, destacado: true,
    lema: "Todo lo de Base más los reportes para saber cuánto deja cada barbero y cada servicio.",
    modulos: { ...MOD_BARBER, portal: false, reportes: true },
    topes: { maestros: 8, clases: 0, socios: 1500, cuentas: 4 },
    incluye: ["Todo lo de Barber Base", "Reportes del mes: ingresos, citas atendidas, faltas y cancelaciones", "Ingresos por barbero, servicio y forma de pago", "Hasta 8 barberos, 1,500 clientes y 4 cuentas"],
    excluye: ["Bot de WhatsApp", "Portal para que el cliente agende y pague"] },
  { ...BASE_BARBER, id: "barber-whatsapp", nombre: "Barber WhatsApp", precio: 900, setup: 2600, orden: 22,
    lema: "Tus clientes agendan, consultan y cancelan sus citas por WhatsApp, con sus palabras.",
    modulos: { ...MOD_BARBER, whatsapp: true, portal: false, reportes: true },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 5 },
    incluye: ["Todo lo de Barber Plus", "Bot de WhatsApp en tu propia línea: «quiero un corte mañana a las 5» y el bot ofrece las horas libres reales", "Consulta y cancelación de citas desde el chat, dentro de tu política", "Aviso a recepción de cada cita que entra por WhatsApp", "Barberos y clientes sin límite, 5 cuentas"],
    excluye: ["Portal para que el cliente agende y pague"] },
  { ...BASE_BARBER, id: PLAN_BARBER_PORTAL, nombre: "Barber Portal", precio: 1100, setup: 3200, orden: 23,
    lema: "Todo junto: tus clientes agendan por WhatsApp o desde su celular y pagan con tarjeta.",
    modulos: { ...MOD_BARBER, whatsapp: true, portal: true, reportes: true },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 6 },
    incluye: ["Todo lo de Barber WhatsApp", "Portal de clientes con su liga: eligen servicio, barbero, día y hora libres, y entran con correo o Google", "Pago de la cita con tarjeta desde el portal o con la liga que manda el bot: el dinero llega directo a tu Mercado Pago", "Cancelación desde el portal dentro del aviso que tú pongas", "6 cuentas"],
    excluye: [] },
].map(p => ({ ...p, version: VERSION_CATALOGO }));
export const PLANES_TODOS = [...PLANES_STUDIO, ...PLANES_GYM, ...PLANES_BARBERIA];


/* Al arrancar: crea los planes que falten o se hayan quedado en una versión vieja, y asigna plan a los studios
   que aún no tienen (los registrados antes de que existieran los planes conservan todo con el de WhatsApp).
   La cuota que ya paga cada studio no se toca: un cambio de catálogo no le sube el precio a nadie. */
export async function asegurarPlanesStudio() {
  for (const p of PLANES_TODOS) {
    const actual = await docGet("st_planes", p.id);
    if (!actual) await docPut("st_planes", p.id, p);
    else if ((actual.version || 1) < p.version) await docPut("st_planes", p.id, { ...p, activo: REACTIVAR.has(p.id) ? p.activo : actual.activo ?? p.activo });
  }
  for (const s of await docsDe("studios")) {
    if (!s.plan) await docPut("studios", s.id, { ...s, plan: planCompletoDe(s.giro) });
    else if (PLANES_RETIRADOS[s.plan]) {
      const nuevo = PLANES_TODOS.find(x => x.id === PLANES_RETIRADOS[s.plan]);
      await docPut("studios", s.id, s.plan === "st-prueba" ? aplicarPlan({ ...s }, nuevo) : { ...s, plan: nuevo.id });
    }
  }
  /* Un gimnasio que quedó con un plan de studio (de antes de que existieran los de gimnasio) pasa a Gym Completo
     para no perder nada de lo que ya usa; su cuota y su fecha de pago no cambian. */
  for (const s of await docsDe("studios")) {
    if (!["gimnasio", "barberia"].includes(s.giro) || !s.plan) continue;
    const actual = await docGet("st_planes", s.plan);
    if (actual && tipoDePlan(actual) === tipoDeGiro(s.giro)) continue;   // ya tiene un plan de su tipo (incluso uno creado a mano)
    await docPut("studios", s.id, { ...s, plan: planCompletoDe(s.giro) });
  }
  for (const id of Object.keys(PLANES_RETIRADOS)) { const viejo = await docGet("st_planes", id); if (viejo) await docDel("st_planes", id, viejo); }
}

export const planesStudio = async () => (await docsDe("st_planes")).sort((a, b) => a.orden - b.orden);
export async function planDeStudio(s) {
  const tipo = tipoDeGiro(s?.giro);
  return (s?.plan && await docGet("st_planes", s.plan)) || await docGet("st_planes", planCompletoDe(s?.giro)) || ({ gimnasio: PLANES_GYM, barberia: PLANES_BARBERIA, studio: PLANES_STUDIO })[tipo].at(-1);
}
export const tieneModulo = (plan, m) => !!plan?.modulos?.[m];

export async function exigirModulo(studio, m) {
  const plan = await planDeStudio(studio);
  if (!tieneModulo(plan, m)) no(`${NOMBRE_MODULO[m]} no está incluido en el plan ${plan.nombre}. Puedes cambiar de plan en «Mi plan».`, 403);
  return plan;
}

/* ¿Al guardar esto se pasa del tope del plan? Solo cuenta lo nuevo o lo que se reactiva. */
export async function revisarTope(col, previo, data, studio) {
  const tope = { st_maestros: "maestros", st_clases: "clases", st_socios: "socios" }[col];
  if (!tope) return;
  const activo = x => col === "st_clases" ? x.activa !== false : col === "st_maestros" ? x.activo !== false : true;
  if (!activo(data) || (previo && activo(previo))) return;
  const plan = await planDeStudio(studio), max = plan.topes?.[tope] || 0;
  if (!max) return;
  const n = (await docsDe(col, "studioId", studio.id)).filter(x => x.id !== data.id && activo(x)).length;
  const que = { maestros: "maestros activos", clases: "clases activas", socios: "socios" }[tope];
  if (n >= max) no(`El plan ${plan.nombre} incluye hasta ${max} ${que} y ya tienes ${n}. Cambia de plan en «Mi plan» para agregar más.`, 409);
}
export async function topeCuentas(studio) {
  const plan = await planDeStudio(studio);
  return plan.topes?.cuentas || 5;
}

/* Aplica un plan al studio: cuota, prueba y próximo pago */
export function aplicarPlan(s, plan, { desde = hoy() } = {}) {
  const venia = s.plan;
  s.plan = plan.id;
  s.cuota = plan.precio;
  if (plan.prueba) { s.pruebaHasta = addDays(desde, (plan.dias || 14) - 1); s.proximoPago = null; }
  else {
    s.pruebaHasta = null;
    // de la prueba a un plan pagado empieza un mes nuevo; entre planes pagados se respeta la fecha de pago
    if (!s.proximoPago || !venia || venia === "st-prueba") s.proximoPago = addMonths(desde, 1);
  }
  return s;
}

/* Mismas reglas que un consultorio: pausa, prueba vencida o mensualidad vencida bloquean el acceso */
export async function bloqueoStudio(s) {
  if (!s) return { titulo: "Studio no registrado", texto: "Tu studio ya no está registrado en Assistant." };
  if (s.estado === "pausada") return { titulo: "Acceso pausado", texto: "El acceso de tu studio está pausado. Comunícate con Assistant." };
  const plan = await planDeStudio(s), fecha = hoy();
  if (plan.prueba && s.pruebaHasta && s.pruebaHasta < fecha) return { titulo: "Tu prueba gratis terminó", texto: "Para seguir usando Studio elige un plan y realiza tu pago.", pago: true };
  if (!plan.prueba && s.proximoPago && s.proximoPago < fecha) return { titulo: "Pago pendiente", texto: `Tu mensualidad venció el ${s.proximoPago.split("-").reverse().join("/")}. El acceso se reactiva al registrar tu pago.`, pago: true };
  return null;
}

/* ---------------- edición de planes (solo Assistant) ---------------- */
const entero = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
const lineas = v => (Array.isArray(v) ? v : String(v || "").split("\n")).map(t => limpiar(t, 90)).filter(Boolean).slice(0, 12);

export function reglaPlanStudio(previo, nuevo, id) {
  const p = { ...(previo || {}), id };
  p.nombre = limpiar(nuevo.nombre, 40);
  if (p.nombre.length < 2) no("Escribe el nombre del plan.");
  p.lema = limpiar(nuevo.lema, 110);
  p.prueba = !!previo?.prueba;
  if (p.prueba) { p.precio = 0; p.dias = entero(nuevo.dias, 1, 60) || 14; }
  else p.precio = entero(nuevo.precio, 0, 100000);
  p.setup = p.prueba ? 0 : entero(nuevo.setup, 0, 100000);
  p.minMeses = p.prueba ? 0 : entero(nuevo.minMeses, 0, 36);
  p.modulos = Object.fromEntries(MODULOS.map(m => [m, !!nuevo.modulos?.[m]]));
  const para = previo ? previo.para : nuevo.para;   // se elige al crearlo; al editar no se cambia
  p.para = para === "gimnasio" || para === "barberia" ? para : undefined;
  if (!p.para) delete p.para;
  if (p.para === "barberia") {
    // barbería: citas y clientes siempre; sin clases, paquetes ni rutinas. El bot de WhatsApp, el portal y los reportes sí se eligen.
    Object.assign(p.modulos, { reservas: false, paquetes: false, rutinas: false, socios: true, citas: true });   // el bot de WhatsApp sí se puede elegir
  } else if (p.para) {
    // gimnasio: sin reservas ni bot de clases; socios y membresías siempre. Si el editor no manda «rutinas», se conserva lo que ya tenía.
    if (nuevo.modulos?.rutinas === undefined) p.modulos.rutinas = !!previo?.modulos?.rutinas;
    Object.assign(p.modulos, { reservas: false, whatsapp: false, socios: true, paquetes: true, citas: false });
    if (!p.modulos.portal) p.modulos.rutinas = false;   // las rutinas se llevan desde el portal del socio
  } else {
    p.modulos.rutinas = false;
    p.modulos.citas = false;
    // cada reserva gasta una clase de un paquete: reservas, socios y paquetes van juntos.
    // Sin reservas tampoco hay nada que reservar por WhatsApp.
    if (p.modulos.reservas) Object.assign(p.modulos, { socios: true, paquetes: true });
    else Object.assign(p.modulos, { paquetes: false, whatsapp: false, portal: false });
  }
  // el portal cobra paquetes y el bot comparte sus reglas: ambos piden reservas y socios, que ya van juntos arriba
  p.topes = Object.fromEntries(TOPES.map(t => [t, entero(nuevo.topes?.[t], 0, 100000)]));
  if (!p.topes.cuentas) p.topes.cuentas = 1;
  p.topes.cuentas = Math.min(p.topes.cuentas, 10);
  p.incluye = lineas(nuevo.incluye);
  p.excluye = lineas(nuevo.excluye);
  p.activo = nuevo.activo !== false;
  p.destacado = !!nuevo.destacado;
  p.orden = Number.isFinite(Number(nuevo.orden)) ? Number(nuevo.orden) : previo?.orden ?? 9;
  return p;
}
