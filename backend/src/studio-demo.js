/* Studios de ejemplo para probar el giro en local. Se cargan con la base de prueba (seed.js)
   o a mano:  npm run demo:studio   (si ya existen, se reemplazan completos)
   - Ritmo Studio (plan Completo): horario, paquetes, socios con saldo, reservas y WhatsApp.
   - Núcleo Pilates (plan Sencillo): horario y maestros, con sus propios colores. */
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import { q, docPut, crearEsquema, tocar } from "./db.js";
import { hoy, addDays, addMonths, fromYmd, randHex, aleatorio } from "./util.js";
import { COLECCIONES_STUDIO } from "./studio-reglas.js";
import { asegurarPlanesStudio } from "./studio-planes.js";

const ID = "stu-ritmo";
export const USUARIO_STUDIO = { usuario: "ritmo.studio", password: "RitmoStudio#26", nombre: "Recepción Ritmo" };
const ID_NUCLEO = "stu-nucleo";
export const USUARIO_NUCLEO = { usuario: "nucleo.pilates", password: "NucleoPilates#26", nombre: "Recepción Núcleo" };

export async function sembrarStudio() {
  const t = hoy();
  await asegurarPlanesStudio();
  await q(`DELETE FROM docs WHERE col = ANY($1) AND data->>'studioId' = ANY($2)`, [COLECCIONES_STUDIO, [ID, ID_NUCLEO]]);
  await q(`DELETE FROM usuarios WHERE studio_id = ANY($1)`, [[ID, ID_NUCLEO]]);

  await docPut("studios", ID, { id: ID, nombre: "Ritmo Studio", giro: "pilates", telefono: "771 555 2040", direccion: "Blvd. Felipe Ángeles 1200, local 4, Pachuca, Hgo.",
    descripcion: "Pilates reformer, cycling y box en grupos pequeños.", estado: "activa", slug: "ritmo-studio", plan: "st-portal", cuota: 1490, proximoPago: addDays(t, 18), pagos: [], botClave: "ritmo",
    politica: { horasCancelar: 12, diasAnticipacion: 14 }, creado: new Date().toISOString(), ejemplo: true });

  const maestros = [
    { id: "mae-ana", nombre: "Ana Ríos", telefono: "7715551010", disciplinas: "Reformer, Mat", bio: "Instructora certificada en pilates clásico." },
    { id: "mae-lucia", nombre: "Lucía Ortega", telefono: "7715551020", disciplinas: "Mat Pilates, Barre", bio: "" },
    { id: "mae-diego", nombre: "Diego Mora", telefono: "7715551030", disciplinas: "Cycling", bio: "" },
    { id: "mae-raul", nombre: "Raúl Téllez", telefono: "7715551040", disciplinas: "Box, Funcional", bio: "" },
  ];
  for (const m of maestros) await docPut("st_maestros", m.id, { ...m, studioId: ID, correo: "", activo: true, creado: new Date().toISOString() });
  const nombreDe = id => maestros.find(m => m.id === id).nombre;

  const clases = [
    { id: "cls-reformer-am", nombre: "Reformer", maestroId: "mae-ana", sala: "Sala 1", dias: [1, 3, 5], hora: "07:00", duracion: 50, cupo: 8 },
    { id: "cls-reformer-pm", nombre: "Reformer", maestroId: "mae-ana", sala: "Sala 1", dias: [2, 4], hora: "19:00", duracion: 50, cupo: 8 },
    { id: "cls-mat", nombre: "Mat Pilates", maestroId: "mae-lucia", sala: "Sala 2", dias: [2, 4, 6], hora: "09:00", duracion: 50, cupo: 12 },
    { id: "cls-cycling", nombre: "Cycling", maestroId: "mae-diego", sala: "Sala bici", dias: [1, 2, 3, 4, 5], hora: "18:00", duracion: 45, cupo: 15 },
    { id: "cls-box", nombre: "Box", maestroId: "mae-raul", sala: "Sala 2", dias: [1, 3, 6], hora: "20:00", duracion: 60, cupo: 10 },
  ].map(c => ({ ...c, coach: nombreDe(c.maestroId) }));
  for (const c of clases) await docPut("st_clases", c.id, { ...c, studioId: ID, activa: true, canceladas: [], creado: new Date().toISOString() });

  const paquetes = [
    { id: "paq-suelta", nombre: "Clase suelta", clases: 1, vigenciaDias: 7, precio: 180 },
    { id: "paq-5", nombre: "5 clases", clases: 5, vigenciaDias: 30, precio: 780 },
    { id: "paq-10", nombre: "10 clases", clases: 10, vigenciaDias: 45, precio: 1400 },
    { id: "paq-ilimitado", nombre: "Ilimitado mensual", clases: 0, vigenciaDias: 30, precio: 1900 },
  ];
  for (const p of paquetes) await docPut("st_paquetes", p.id, { ...p, studioId: ID, activo: true });

  const socios = [
    { id: "soc-mariana", nombre: "Mariana Torres Gil", telefono: "7715550111", paquete: "paq-10", hace: 10 },
    { id: "soc-jorge", nombre: "Jorge Medina Ruiz", telefono: "7715550222", paquete: "paq-ilimitado", hace: 5 },
    { id: "soc-sofia", nombre: "Sofía Ramírez Ortega", telefono: "7715550333", paquete: "paq-5", hace: 20 },
    { id: "soc-karen", nombre: "Ana Karen Vite", telefono: "7715550444", paquete: null, hace: 0 },
  ];
  const compras = {};
  for (const [i, s] of socios.entries()) {
    await docPut("st_socios", s.id, { id: s.id, studioId: ID, numero: i + 1, nombre: s.nombre, telefono: s.telefono, correo: "", notas: "", via: "panel", creado: new Date().toISOString() });
    if (!s.paquete) continue;
    const p = paquetes.find(x => x.id === s.paquete), inicio = addDays(t, -s.hace);
    const c = { id: "cmp-" + randHex(6), studioId: ID, socioId: s.id, socio: s.nombre, paqueteId: p.id, nombre: p.nombre, clases: p.clases, precio: p.precio,
      metodo: "efectivo", referencia: "", inicio, vence: addDays(inicio, p.vigenciaDias - 1), folio: "PQ-" + aleatorio(6), fecha: new Date().toISOString(), dia: inicio, vendidoPor: USUARIO_STUDIO.usuario, anulada: false };
    compras[s.id] = c;
    await docPut("st_compras", c.id, c);
  }

  /* reservas: unas ya tomadas en días pasados y otras en las próximas sesiones */
  const proxima = (clase, desde) => { let f = desde; for (let i = 0; i < 14; i++, f = addDays(f, 1)) if (clase.dias.includes(fromYmd(f).getDay())) return f; return null; };
  const plan = [
    ["soc-mariana", "cls-reformer-am", -6, "asistio"], ["soc-mariana", "cls-cycling", -3, "asistio"], ["soc-sofia", "cls-mat", -5, "falto"],
    ["soc-mariana", "cls-reformer-am", 1, "reservada"], ["soc-jorge", "cls-reformer-am", 1, "reservada"], ["soc-jorge", "cls-box", 1, "reservada"],
    ["soc-sofia", "cls-cycling", 1, "reservada"], ["soc-jorge", "cls-cycling", 2, "reservada"],
  ];
  for (const [socioId, claseId, dif, estado] of plan) {
    const clase = clases.find(c => c.id === claseId), fecha = proxima(clase, addDays(t, dif));
    if (!fecha || (dif < 0 && fecha >= t)) continue;
    const s = socios.find(x => x.id === socioId), d = new Date();
    const r = { id: "res-" + randHex(6), studioId: ID, claseId, fecha, hora: clase.hora, duracion: clase.duracion, clase: clase.nombre, coach: clase.coach,
      socioId, socio: s.nombre, compraId: compras[socioId].id, estado, folio: `ST-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-${aleatorio(5)}`,
      token: randHex(6), via: "panel", creado: new Date().toISOString(), creadoPor: USUARIO_STUDIO.usuario };
    await docPut("st_reservas", r.id, r);
  }

  await q(`INSERT INTO usuarios (id,usuario,rol,studio_id,nombre,hash) VALUES ($1,$2,'studio',$3,$4,$5)`,
    ["usr-" + randHex(6), USUARIO_STUDIO.usuario, ID, USUARIO_STUDIO.nombre, await bcrypt.hash(USUARIO_STUDIO.password, 12)]);
  await sembrarNucleo(t);
  await tocar();
}

/* Un studio de puro pilates con el plan Sencillo y sus propios colores; aquí solo se carga su horario */
async function sembrarNucleo(t) {
  await docPut("studios", ID_NUCLEO, { id: ID_NUCLEO, nombre: "Núcleo Pilates", giro: "pilates", telefono: "771 555 3090", direccion: "Av. Revolución 815, Pachuca, Hgo.",
    descripcion: "Pilates mat y reformer.", estado: "activa", slug: "nucleo-pilates", plan: "st-reservas", cuota: 790, proximoPago: addMonths(t, 1), pagos: [], botClave: "",
    paleta: { preset: "salvia", acento: "#3F7A5E" }, politica: { horasCancelar: 12, diasAnticipacion: 14 }, creado: new Date().toISOString(), ejemplo: true });
  const maestros = [
    { id: "mae-nuc-paula", nombre: "Paula Cerón", telefono: "7715553011", disciplinas: "Reformer" },
    { id: "mae-nuc-ivan", nombre: "Iván Salgado", telefono: "7715553022", disciplinas: "Mat, Stretching" },
  ];
  for (const m of maestros) await docPut("st_maestros", m.id, { ...m, studioId: ID_NUCLEO, correo: "", bio: "", activo: true, creado: new Date().toISOString() });
  const clases = [
    { id: "cls-nuc-ref-am", nombre: "Reformer", maestroId: "mae-nuc-paula", sala: "Reformers", dias: [1, 3, 5], hora: "08:00", duracion: 55, cupo: 6 },
    { id: "cls-nuc-ref-pm", nombre: "Reformer", maestroId: "mae-nuc-paula", sala: "Reformers", dias: [2, 4], hora: "18:30", duracion: 55, cupo: 6 },
    { id: "cls-nuc-mat", nombre: "Mat Pilates", maestroId: "mae-nuc-ivan", sala: "Sala principal", dias: [1, 2, 3, 4, 5], hora: "19:30", duracion: 50, cupo: 14 },
    { id: "cls-nuc-stretch", nombre: "Stretching", maestroId: "mae-nuc-ivan", sala: "Sala principal", dias: [6], hora: "10:00", duracion: 45, cupo: 14 },
  ];
  for (const c of clases) await docPut("st_clases", c.id, { ...c, coach: maestros.find(m => m.id === c.maestroId).nombre, studioId: ID_NUCLEO, activa: true, canceladas: [], creado: new Date().toISOString() });
  await q(`INSERT INTO usuarios (id,usuario,rol,studio_id,nombre,hash) VALUES ($1,$2,'studio',$3,$4,$5)`,
    ["usr-" + randHex(6), USUARIO_NUCLEO.usuario, ID_NUCLEO, USUARIO_NUCLEO.nombre, await bcrypt.hash(USUARIO_NUCLEO.password, 12)]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await crearEsquema();
  await sembrarStudio();
  console.log(`Studios de ejemplo listos: ${USUARIO_STUDIO.usuario} (plan Completo, WhatsApp "ritmo") y ${USUARIO_NUCLEO.usuario} (plan Sencillo).`);
  process.exit(0);
}
