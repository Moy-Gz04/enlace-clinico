/* Planes que Assistant ofrece a los studios (no confundir con los paquetes que el
   studio vende a sus socios, que viven en st_paquetes).
   Cada plan enciende módulos y pone topes:
   - modulos.reservas   agenda con reservas, llegada con QR y cancelaciones
   - modulos.socios     registro de socios
   - modulos.paquetes   venta de paquetes de clases y su saldo
   - modulos.whatsapp   bot de WhatsApp para reservar
   - modulos.reportes   reporte mensual de asistencia, ocupación y ventas
   - topes.*            máximo de maestros, clases activas, socios y cuentas (0 = sin límite)
   Un studio de puro horario (por ejemplo, un pilates que cobra por fuera) toma el
   plan Horario: solo da de alta sus clases y a sus maestros. */
import { docsDe, docGet, docPut } from "./db.js";
import { Rechazo } from "./rules.js";
import { hoy, addDays, addMonths, limpiar } from "./util.js";

const no = (msg, status = 400) => { throw new Rechazo(msg, status); };

export const MODULOS = ["reservas", "socios", "paquetes", "whatsapp", "reportes"];
export const TOPES = ["maestros", "clases", "socios", "cuentas"];
export const NOMBRE_MODULO = { reservas: "Reservas", socios: "Socios", paquetes: "Venta de paquetes", whatsapp: "Bot de WhatsApp", reportes: "Reportes" };
export const PLAN_COMPLETO = "st-completo";

export const PLANES_STUDIO = [
  { id: "st-prueba", nombre: "Prueba gratis", precio: 0, dias: 14, orden: 0, activo: true, destacado: false, prueba: true,
    lema: "Arma tu horario y toma tus primeras reservas sin pagar nada durante 14 días.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: false, reportes: false },
    topes: { maestros: 2, clases: 6, socios: 25, cuentas: 1 },
    incluye: ["Hasta 6 clases y 2 maestros", "Reservas y venta de paquetes para 25 socios", "Llegada con QR", "Colores de tu marca"],
    excluye: ["Bot de WhatsApp", "Reportes"] },
  { id: "st-horario", nombre: "Horario", precio: 490, orden: 1, activo: true, destacado: false,
    lema: "Para el studio que solo necesita ordenar sus clases y a sus maestros.",
    modulos: { reservas: false, socios: false, paquetes: false, whatsapp: false, reportes: false },
    topes: { maestros: 8, clases: 30, socios: 0, cuentas: 1 },
    incluye: ["Horario semanal de hasta 30 clases", "Hasta 8 maestros con su horario", "Agenda del día por sala", "Colores de tu marca"],
    excluye: ["Socios y reservas", "Venta de paquetes", "Bot de WhatsApp", "Reportes"] },
  { id: "st-reservas", nombre: "Reservas", precio: 890, orden: 2, activo: true, destacado: true,
    lema: "Cupo por clase, socios con saldo y venta de paquetes desde recepción.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: false, reportes: false },
    topes: { maestros: 15, clases: 60, socios: 300, cuentas: 2 },
    incluye: ["Todo lo del plan Horario", "Reservas con cupo y llegada con QR", "Hasta 300 socios con su saldo", "Venta de paquetes y anulaciones", "2 cuentas para recepción"],
    excluye: ["Bot de WhatsApp", "Reportes"] },
  { id: PLAN_COMPLETO, nombre: "Completo", precio: 1390, orden: 3, activo: true, destacado: false,
    lema: "Tus socios reservan solos por WhatsApp y tú ves cómo va el mes.",
    modulos: { reservas: true, socios: true, paquetes: true, whatsapp: true, reportes: true },
    topes: { maestros: 0, clases: 0, socios: 0, cuentas: 5 },
    incluye: ["Todo lo del plan Reservas", "Bot de WhatsApp para reservar y cancelar", "Reporte mensual de asistencia y ventas", "Maestros, clases y socios sin límite", "5 cuentas para tu equipo"],
    excluye: [] },
];

/* Al arrancar: crea los planes que falten y asigna plan a los studios que aún no tienen
   (los registrados antes de que existieran los planes conservan todo con el Completo). */
export async function asegurarPlanesStudio() {
  for (const p of PLANES_STUDIO) if (!(await docGet("st_planes", p.id))) await docPut("st_planes", p.id, p);
  for (const s of await docsDe("studios")) if (!s.plan) await docPut("studios", s.id, { ...s, plan: PLAN_COMPLETO });
}

export const planesStudio = async () => (await docsDe("st_planes")).sort((a, b) => a.orden - b.orden);
export async function planDeStudio(s) {
  return (s?.plan && await docGet("st_planes", s.plan)) || await docGet("st_planes", PLAN_COMPLETO) || PLANES_STUDIO.at(-1);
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
  p.modulos = Object.fromEntries(MODULOS.map(m => [m, !!nuevo.modulos?.[m]]));
  // cada reserva gasta una clase de un paquete: reservas, socios y paquetes van juntos.
  // Sin reservas tampoco hay nada que reservar por WhatsApp.
  if (p.modulos.reservas) Object.assign(p.modulos, { socios: true, paquetes: true });
  else Object.assign(p.modulos, { paquetes: false, whatsapp: false });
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
