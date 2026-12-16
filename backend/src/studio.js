/* =====================================================================
   API de Studio (studio.html, apartado propio como Menü). La usan dos tipos de cuenta:
   - studio: el personal del studio; solo ve y cambia lo de su studio.
   - admin:  Assistant; registra studios, crea sus cuentas y puede operar
             cualquier studio mandando ?studio=<id> (o studioId en el cuerpo).
   Toda escritura de un studio pasa por enFila(`studio:<id>`), así dos
   reservas nunca toman el último lugar al mismo tiempo.
   ===================================================================== */
import bcrypt from "bcryptjs";
import { q, docsDe, docGet, docPut, docDel, bitacora, tocar } from "./db.js";
import { Rechazo } from "./rules.js";
import * as R from "./studio-reglas.js";
import { limpiar, validarPassword, randHex, hoy, addDays } from "./util.js";

const USUARIO_RE = /^[a-z0-9._-]{4,32}$/;
const ID_RE = /^[A-Za-z0-9_-]{3,40}$/;

export function registrarStudio(app, { auth, envolver, enFila, limpiarAcceso }) {
  const deStudio = (req, res, next) => req.u.rol === "studio" || req.u.rol === "admin" ? next() : res.status(403).json({ error: "Esto es solo para studios." });
  const soloAdmin = (req, res, next) => req.u.rol === "admin" ? next() : res.status(403).json({ error: "Solo Assistant puede hacer esto." });
  async function studioDe(req) {
    const id = req.u.rol === "admin" ? String(req.query.studio || req.body?.studioId || "") : req.u.studioId;
    const s = id ? await docGet("studios", id) : null;
    if (!s) throw new Rechazo("El studio no existe.", 404);
    return s;
  }
  const enStudio = (s, fn) => enFila(`studio:${s.id}`, fn);

  /* ---------- todo lo que ve el panel del studio ---------- */
  app.get("/api/studio/estado", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const d = await R.datosStudio(studio.id);
    const desde = addDays(hoy(), -60);
    res.json({
      studio,
      hoy: hoy(),
      clases: d.clases,
      maestros: d.maestros,
      paquetes: d.paquetes,
      socios: d.socios.map(s => ({ ...s, saldo: R.saldoSocio(s.id, d.compras, d.reservas) })),
      compras: d.compras.map(c => { const r = R.restantes(c, d.reservas); return { ...c, restantes: r === Infinity ? null : r }; }),
      reservas: d.reservas.filter(r => r.fecha >= desde),
    });
  }));

  /* ---------- lista de studios para Assistant ---------- */
  app.get("/api/studio/lista", auth, soloAdmin, envolver(async (req, res) => {
    const studios = await docsDe("studios");
    const cuentas = (await q(`SELECT id,usuario,nombre,activo,debe_cambiar,ultimo_acceso,studio_id FROM usuarios WHERE rol='studio' ORDER BY usuario`)).rows;
    const conteo = (await q(`SELECT data->>'studioId' sid, col, count(*)::int n FROM docs WHERE col IN ('st_socios','st_clases','st_maestros') GROUP BY 1,2`)).rows;
    const n = (sid, col) => conteo.find(x => x.sid === sid && x.col === col)?.n || 0;
    res.json({ studios: studios.sort((a, b) => a.nombre.localeCompare(b.nombre)).map(s => ({ ...s, socios: n(s.id, "st_socios"), clases: n(s.id, "st_clases"), maestros: n(s.id, "st_maestros"),
      cuentas: cuentas.filter(c => c.studio_id === s.id).map(c => ({ id: c.id, usuario: c.usuario, nombre: c.nombre, activo: c.activo, debeCambiar: c.debe_cambiar, ultimoAcceso: c.ultimo_acceso })) })) });
  }));

  /* ---------- studios, clases, socios y paquetes ---------- */
  app.put("/api/studio/doc/:col/:id", auth, deStudio, envolver(async (req, res) => {
    const { col, id } = req.params, cuerpo = req.body?.data || {};
    if (!ID_RE.test(id)) return res.status(404).json({ error: "No encontrado." });
    if (col === "studios") {
      if (req.u.rol !== "admin" && req.u.studioId !== id) return res.status(403).json({ error: "Solo puedes modificar tu propio studio." });
      const { previo, data } = await enFila(`studio:${id}`, async () => {
        const previo = await docGet("studios", id);
        const data = await R.reglaStudio(req.u, previo, cuerpo, id);
        await docPut("studios", id, data);
        return { previo, data };
      });
      limpiarAcceso();
      await bitacora(req.u.usuario, previo ? "Studio actualizado" : "Studio registrado", data.nombre);
      return res.json({ data });
    }
    const regla = R.REGLAS_STUDIO[col];
    if (!regla) return res.status(404).json({ error: "No encontrado." });
    const studio = await studioDe(req);
    const data = await enStudio(studio, async () => {
      const previo = await docGet(col, id);
      const data = await regla(req.u, previo, cuerpo, id, studio.id);
      await docPut(col, id, data);
      // las clases guardan el nombre del maestro: si cambió, se corrige en todas las suyas
      if (col === "st_maestros" && previo && previo.nombre !== data.nombre)
        for (const c of await docsDe("st_clases", "maestroId", id)) await docPut("st_clases", c.id, { ...c, coach: data.nombre });
      return data;
    });
    res.json({ data });
  }));

  app.delete("/api/studio/doc/:col/:id", auth, deStudio, envolver(async (req, res) => {
    const { col, id } = req.params;
    if (col === "studios") {
      if (req.u.rol !== "admin") return res.status(403).json({ error: "Solo Assistant puede eliminar un studio." });
      const previo = await docGet("studios", id);
      if (!previo) return res.json({ ok: true });
      const proximas = (await docsDe("st_reservas", "studioId", id)).filter(r => r.estado === "reservada" && r.fecha >= hoy());
      if (proximas.length) return res.status(409).json({ error: `Tiene ${proximas.length} reservas próximas. Cancélalas primero.` });
      const cuentas = (await q(`SELECT id FROM usuarios WHERE studio_id=$1`, [id])).rows.map(x => x.id);
      if (cuentas.length) await q(`DELETE FROM push_subs WHERE usuario_id = ANY($1)`, [cuentas]);
      await q(`DELETE FROM usuarios WHERE studio_id=$1`, [id]);
      const r = await q(`DELETE FROM docs WHERE col = ANY($1) AND data->>'studioId'=$2`, [R.COLECCIONES_STUDIO, id]);
      await q(`DELETE FROM bot_studio_conv WHERE studio_id=$1`, [id]);
      await docDel("studios", id, previo);
      limpiarAcceso();
      await bitacora(req.u.usuario, "Studio eliminado con su historial", `${previo.nombre} · ${cuentas.length} cuentas · ${r.rowCount} registros`);
      return res.json({ ok: true });
    }
    if (!R.REGLAS_STUDIO[col]) return res.status(404).json({ error: "No encontrado." });
    const studio = await studioDe(req);
    await enStudio(studio, async () => {
      const previo = await docGet(col, id);
      if (!previo) return;
      if (previo.studioId !== studio.id) throw new Rechazo("Esto no es de tu studio.", 403);
      await R.revisarBorrado(col, previo);
      await docDel(col, id, previo);
    });
    res.json({ ok: true });
  }));

  /* ---------- reservas ---------- */
  app.post("/api/studio/reservar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {};
    const r = await enStudio(studio, () => R.reservar({ studioId: studio.id, claseId: b.claseId, fecha: b.fecha, socioId: b.socioId, via: "panel", quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Reserva de clase", `${r.reserva.folio} · ${r.reserva.socio} · ${r.reserva.clase} ${r.reserva.fecha} ${r.reserva.hora}`);
    res.json({ data: r.reserva });
  }));
  app.post("/api/studio/reservas/:id/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {};
    const devolver = typeof b.devolver === "boolean" ? b.devolver : null;
    const r = await enStudio(studio, () => R.cancelarReserva(req.params.id, { studioId: studio.id, quien: req.u.usuario, devolver, motivo: b.motivo }));
    await bitacora(req.u.usuario, "Reserva cancelada", `${r.folio} · ${r.socio}${r.devuelta ? "" : " · clase descontada"}`);
    res.json({ data: r });
  }));
  app.post("/api/studio/reservas/:id/asistencia", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const r = await enStudio(studio, () => R.marcarAsistencia(req.params.id, { studioId: studio.id, estado: req.body?.estado, quien: req.u.usuario }));
    res.json({ data: r });
  }));
  app.post("/api/studio/checkin", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const r = await enStudio(studio, () => R.checkin(req.body?.codigo, { studioId: studio.id, quien: req.u.usuario }));
    res.json({ data: r });
  }));
  app.post("/api/studio/sesiones/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {};
    const { clase, afectadas } = await enStudio(studio, () => R.cancelarSesion({ studioId: studio.id, claseId: b.claseId, fecha: b.fecha, motivo: b.motivo, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Clase cancelada", `${clase.nombre} ${b.fecha} · ${afectadas.length} reservas devueltas`);
    res.json({ afectadas: afectadas.length });
  }));

  /* ---------- venta de paquetes ---------- */
  app.post("/api/studio/compras", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {};
    const c = await enStudio(studio, () => R.venderPaquete({ studioId: studio.id, socioId: b.socioId, paqueteId: b.paqueteId, metodo: b.metodo, referencia: b.referencia, inicio: b.inicio, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Paquete vendido", `${c.folio} · ${c.socio} · ${c.nombre}`);
    res.json({ data: c });
  }));
  app.post("/api/studio/compras/:id/anular", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const c = await enStudio(studio, () => R.anularCompra(req.params.id, { studioId: studio.id, motivo: req.body?.motivo, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Venta de paquete anulada", `${c.folio} · ${c.motivoAnulacion}`);
    res.json({ data: c });
  }));

  /* ---------- cuentas del personal del studio (solo Assistant) ---------- */
  app.post("/api/studio/usuarios", auth, soloAdmin, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const usuario = limpiar(req.body?.usuario, 32).toLowerCase(), password = String(req.body?.password || ""), nombre = limpiar(req.body?.nombre, 80);
    if (!USUARIO_RE.test(usuario)) return res.status(400).json({ error: "Usuario inválido: 4 a 32 caracteres (a-z, 0-9, . _ -)." });
    const v = validarPassword(password); if (v) return res.status(400).json({ error: "Contraseña temporal: " + v });
    if (nombre.length < 3) return res.status(400).json({ error: "Escribe el nombre de quien usará la cuenta." });
    if ((await q(`SELECT 1 FROM usuarios WHERE usuario=$1`, [usuario])).rowCount) return res.status(409).json({ error: "Ese usuario ya existe." });
    if ((await q(`SELECT count(*)::int n FROM usuarios WHERE studio_id=$1`, [studio.id])).rows[0].n >= 5) return res.status(409).json({ error: "El studio ya tiene 5 cuentas." });
    await q(`INSERT INTO usuarios (id,usuario,rol,studio_id,nombre,hash,debe_cambiar) VALUES ($1,$2,'studio',$3,$4,$5,TRUE)`, ["usr-" + randHex(6), usuario, studio.id, nombre, await bcrypt.hash(password, 12)]);
    await bitacora(req.u.usuario, "Cuenta de studio creada", `@${usuario} · ${studio.nombre}`);
    await tocar();
    res.json({ ok: true });
  }));
}
