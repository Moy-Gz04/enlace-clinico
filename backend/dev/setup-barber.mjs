/* Fixture de revisión de barbería (local). Uso: cd backend && DEMO_PW=<clave de prueba> node --env-file=.env dev/setup-barber.mjs [plan]. Idempotente: borra y recrea el studio rv-barber. Solo para una base de PRUEBAS. */
import bcrypt from "bcryptjs";
import { q, docPut, docGet } from "../src/db.js";
import * as P from "../src/studio-planes.js";
import { conectarCobros } from "../src/studio-cobros.js";
import { COLECCIONES_STUDIO } from "../src/studio-reglas.js";
if (!process.env.DEMO_PW) throw new Error("Pon DEMO_PW (contraseña de las cuentas de prueba) antes de correr esto.");
const ID = "rv-barber", PW = process.env.DEMO_PW, plan = process.argv[2] || "barber-portal";
await q(`DELETE FROM docs WHERE col = ANY($1) AND data->>'studioId'=$2`, [COLECCIONES_STUDIO, ID]);
await q(`DELETE FROM docs WHERE col='studios' AND id=$1`, [ID]); await q(`DELETE FROM docs WHERE col='st_cobros' AND id=$1`, [ID]);
await q(`DELETE FROM socio_cuentas WHERE studio_id=$1`, [ID]); await q(`DELETE FROM usuarios WHERE studio_id=$1`, [ID]);
const pl = await docGet("st_planes", plan);
const s = P.aplicarPlan({ id: ID, nombre: "Barbería Prueba Revisión", slug: "rv-barber", giro: "barberia", telefono: "7715550000", direccion: "Pachuca", estado: "activa", pagos: [], politica: { horasCancelar: 12, diasAnticipacion: 14, maxCitas: 3, intervaloCita: 30 }, creado: new Date().toISOString() }, pl);
s.botClave = "rvbarber";
await docPut("studios", ID, s);
await q(`DELETE FROM usuarios WHERE id='usr-zzt-barber'`); await q(`DELETE FROM socio_cuentas WHERE id LIKE 'sc-zzt-%'`);
const hash = await bcrypt.hash(PW, 12);
await q(`INSERT INTO usuarios (id,usuario,rol,studio_id,nombre,hash) VALUES ('usr-zzt-barber','zz.barber.staff','studio',$1,'Recepción Prueba',$2)`, [ID, hash]);
const dias = [0,1,2,3,4,5,6];
await docPut("st_maestros", "b-zzt-1", { id: "b-zzt-1", studioId: ID, nombre: "Barbero Uno", activo: true, telefono: "", correo: "", disciplinas: "Fade", bio: "", horario: { dias, desde: "00:00", hasta: "23:30", comidaDesde: "14:00", comidaHasta: "15:00" } });
await docPut("st_maestros", "b-zzt-2", { id: "b-zzt-2", studioId: ID, nombre: "Barbero Dos", activo: true, telefono: "", correo: "", disciplinas: "Barba", bio: "", horario: { dias, desde: "00:00", hasta: "23:30", comidaDesde: "", comidaHasta: "" } });
await docPut("st_servicios", "sv-zzt-1", { id: "sv-zzt-1", studioId: ID, nombre: "Corte", duracion: 30, precio: 150, activo: true, descripcion: "" });
await docPut("st_servicios", "sv-zzt-2", { id: "sv-zzt-2", studioId: ID, nombre: "Corte y barba", duracion: 60, precio: 250, activo: true, descripcion: "" });
for (const [i, n, t, e] of [[1, "Cliente Uno", "7711110001", "uno.zzt@example.com"], [2, "Cliente Dos", "7711110002", "dos.zzt@example.com"], [3, "Cliente Tres", "7711110003", "tres.zzt@example.com"], [4, "Cliente Cuatro", "7711110004", "cuatro.zzt@example.com"]]) {
  await docPut("st_socios", `soc-zzt-${i}`, { id: `soc-zzt-${i}`, studioId: ID, nombre: n, telefono: t, correo: e, numero: i, via: "panel", creado: new Date().toISOString() });
  await q(`INSERT INTO socio_cuentas (id, studio_id, socio_id, email, hash, ultimo_acceso) VALUES ($1,$2,$3,$4,$5, now())`, [`sc-zzt-${i}`, ID, `soc-zzt-${i}`, e, hash]);
}
if (plan === "barber-portal") console.log("cobros:", JSON.stringify(await conectarCobros(s, "TEST-0000000000000000000000000000", "prueba")));
console.log("listo", ID, plan);
process.exit(0);
