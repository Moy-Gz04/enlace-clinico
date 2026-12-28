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
import * as P from "./studio-planes.js";
import { limpiar, limpiarTexto, validarPassword, randHex, hoy, addDays, addMonths } from "./util.js";
import { estadoCobros, conectarCobros, desconectarCobros } from "./studio-cobros.js";
import { registrarRutinasPanel, datosPanel as datosRutinas } from "./studio-rutinas.js";
import { registrarBarberiaPanel, datosPanel as datosBarberia } from "./studio-barberia.js";

const USUARIO_RE = /^[a-z0-9._-]{4,32}$/;
const ID_RE = /^[A-Za-z0-9_-]{3,40}$/;

export function registrarStudio(app, { auth, envolver, enFila, enviarPush, limpiarAcceso }) {
  const deStudio = (req, res, next) => req.u.rol === "studio" || req.u.rol === "admin" ? next() : res.status(403).json({ error: "Esto es solo para studios." });
  const soloAdmin = (req, res, next) => req.u.rol === "admin" ? next() : res.status(403).json({ error: "Solo Assistant puede hacer esto." });
  async function studioDe(req) {
    const id = req.u.rol === "admin" ? String(req.query.studio || req.body?.studioId || "") : req.u.studioId;
    const s = id ? await docGet("studios", id) : null;
    if (!s) throw new Rechazo("El studio no existe.", 404);
    return s;
  }
  /* Lo que Assistant anota por dentro (contacto, RFC, notas) no se le manda al studio */
  const quitarInternos = (s, u) => { if (u.rol === "admin") return s; const { admin, ...resto } = s; return resto; };
  const enStudio = (s, fn) => enFila(`studio:${s.id}`, fn);

  /* ---------- todo lo que ve el panel del studio ---------- */
  app.get("/api/studio/estado", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    const [d, plan, planes, cfg, conPortal] = await Promise.all([R.datosStudio(studio.id), P.planDeStudio(studio), P.planesStudio(), docGet("config", "general"),
      q(`SELECT socio_id FROM socio_cuentas WHERE studio_id=$1`, [studio.id]).then(r => new Set(r.rows.map(x => x.socio_id)))]);
    // con reportes se manda desde el día 1 de hace dos meses, para poder ver tres meses completos
    const desde = P.tieneModulo(plan, "reportes") ? addMonths(hoy().slice(0, 8) + "01", -2) : addDays(hoy(), -60);
    res.json({
      studio: quitarInternos(studio, req.u),
      plan,
      planes: planes.filter(p => ((p.activo && !p.prueba) || p.id === plan.id) && (P.planSirve(p, studio) || p.id === plan.id)),
      solicitudes: d.solicitudes.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 5),
      banco: cfg?.banco || null,
      cobros: await estadoCobros(studio.id),
      uso: {
        maestros: d.maestros.filter(m => m.activo !== false).length,
        clases: d.clases.filter(c => c.activa !== false).length,
        socios: d.socios.length,
        cuentas: (await q(`SELECT count(*)::int n FROM usuarios WHERE studio_id=$1`, [studio.id])).rows[0].n,
      },
      hoy: hoy(),
      clases: d.clases,
      maestros: d.maestros,
      paquetes: d.paquetes,
      socios: d.socios.map(s => ({ ...s, saldo: R.saldoSocio(s.id, d.compras, d.reservas), portal: conPortal.has(s.id) })),
      compras: d.compras.map(c => { const r = R.restantes(c, d.reservas); return { ...c, restantes: r === Infinity ? null : r }; }),
      reservas: d.reservas.filter(r => r.fecha >= desde),
      entradas: d.entradas.filter(e => e.fecha >= desde),
      ...(await datosRutinas(studio)),   // gimnasio: rutinas y a quién se las asignó
      ...(await datosBarberia(studio, desde)),   // barbería: servicios y citas
    });
  }));

  /* ---------- lista de studios para Assistant ---------- */
  app.get("/api/studio/lista", auth, soloAdmin, envolver(async (req, res) => {
    const studios = await docsDe("studios");
    const cuentas = (await q(`SELECT id,usuario,nombre,activo,debe_cambiar,ultimo_acceso,studio_id FROM usuarios WHERE rol='studio' ORDER BY usuario`)).rows;
    const conteo = (await q(`SELECT data->>'studioId' sid, col, count(*)::int n FROM docs WHERE col IN ('st_socios','st_clases','st_maestros') GROUP BY 1,2`)).rows;
    const n = (sid, col) => conteo.find(x => x.sid === sid && x.col === col)?.n || 0;
    const [planes, solicitudes, cfg] = await Promise.all([P.planesStudio(), docsDe("st_solicitudes"), docGet("config", "general")]);
    res.json({ planes, banco: cfg?.banco || null, solicitudes: solicitudes.filter(o => o.estado === "pendiente").sort((a, b) => a.fecha.localeCompare(b.fecha)), studios: studios.sort((a, b) => a.nombre.localeCompare(b.nombre)).map(s => ({ ...s, socios: n(s.id, "st_socios"), clases: n(s.id, "st_clases"), maestros: n(s.id, "st_maestros"),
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
      return res.json({ data: quitarInternos(data, req.u) });
    }
    const regla = R.REGLAS_STUDIO[col];
    if (!regla) return res.status(404).json({ error: "No encontrado." });
    const studio = await studioDe(req);
    if (col === "st_socios") await P.exigirModulo(studio, "socios");
    if (col === "st_paquetes") await P.exigirModulo(studio, "paquetes");
    if (col === "st_servicios") await P.exigirModulo(studio, "citas");
    const data = await enStudio(studio, async () => {
      const previo = await docGet(col, id);
      const data = await regla(req.u, previo, cuerpo, id, studio.id);
      await P.revisarTope(col, previo, data, studio);
      await docPut(col, id, data);
      // las clases guardan el nombre del maestro: si cambió, se corrige en todas las suyas
      if (col === "st_maestros" && previo && previo.nombre !== data.nombre) {
        for (const c of await docsDe("st_clases", "maestroId", id)) await docPut("st_clases", c.id, { ...c, coach: data.nombre });
        // y en las citas que aún no se atienden (las pasadas conservan el nombre con el que se atendieron)
        for (const c of await docsDe("st_citas", "barberoId", id)) if (c.estado === "reservada" && c.fecha >= hoy()) await docPut("st_citas", c.id, { ...c, barbero: data.nombre });
      }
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
      const proximas = [...(await docsDe("st_reservas", "studioId", id)), ...(await docsDe("st_citas", "studioId", id))].filter(r => r.estado === "reservada" && r.fecha >= hoy());
      if (proximas.length) return res.status(409).json({ error: `Tiene ${proximas.length} reservas próximas. Cancélalas primero.` });
      const cuentas = (await q(`SELECT id FROM usuarios WHERE studio_id=$1`, [id])).rows.map(x => x.id);
      if (cuentas.length) await q(`DELETE FROM push_subs WHERE usuario_id = ANY($1)`, [cuentas]);
      await q(`DELETE FROM usuarios WHERE studio_id=$1`, [id]);
      await q(`DELETE FROM socio_cuentas WHERE studio_id=$1`, [id]);
      const r = await q(`DELETE FROM docs WHERE col = ANY($1) AND data->>'studioId'=$2`, [R.COLECCIONES_STUDIO, id]);
      await q(`DELETE FROM bot_studio_conv WHERE studio_id=$1`, [id]);
      await q(`DELETE FROM docs WHERE col='st_cobros' AND id=$1`, [id]);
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
      if (col === "st_socios") {
        await q(`DELETE FROM socio_cuentas WHERE socio_id=$1`, [id]);
        await q(`DELETE FROM docs WHERE col IN ('st_perfiles','st_progreso') AND data->>'socioId'=$1`, [id]);   // su perfil y su progreso de rutinas
        await q(`DELETE FROM docs WHERE col='st_rutinas' AND (data->>'paraSocioId'=$1 OR data->>'duenoSocioId'=$1)`, [id]);   // sus rutinas personales y las que armó él
      }
    });
    res.json({ ok: true });
  }));

  /* Cobros con tarjeta: el studio pega el Access Token de su Mercado Pago. Nunca se devuelve el token. */
  app.put("/api/studio/cobros", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    if (!P.tieneModulo(await P.planDeStudio(studio), "portal")) throw new Rechazo("El pago con tarjeta viene con el plan Portal.", 403);
    res.json({ cobros: await conectarCobros(studio, req.body?.token, req.u.usuario) });
  }));
  app.delete("/api/studio/cobros", auth, deStudio, envolver(async (req, res) => {
    await desconectarCobros(await studioDe(req), req.u.usuario);
    res.json({ ok: true });
  }));

  /* Si un socio olvidó su contraseña o cambió de correo, recepción le quita el acceso al portal y él se registra de nuevo */
  app.delete("/api/studio/socios/:id/cuenta", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), socio = await docGet("st_socios", String(req.params.id));
    if (!socio || socio.studioId !== studio.id) return res.status(404).json({ error: "Ese socio no existe." });
    const r = await q(`DELETE FROM socio_cuentas WHERE socio_id=$1 AND studio_id=$2`, [socio.id, studio.id]);
    if (r.rowCount) await bitacora(req.u.usuario, "Acceso al portal quitado", `${R.etiquetaSocio(socio.numero)} · ${socio.nombre}`);
    res.json({ ok: true });
  }));

  /* ---------- reservas ---------- */
  app.post("/api/studio/reservar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {}; await P.exigirModulo(studio, "reservas");
    const r = await enStudio(studio, () => R.reservar({ studioId: studio.id, claseId: b.claseId, fecha: b.fecha, socioId: b.socioId, via: "panel", quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Reserva de clase", `${r.reserva.folio} · ${r.reserva.socio} · ${r.reserva.clase} ${r.reserva.fecha} ${r.reserva.hora}`);
    res.json({ data: r.reserva });
  }));
  app.post("/api/studio/reservas/:id/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {}; await P.exigirModulo(studio, "reservas");
    const devolver = typeof b.devolver === "boolean" ? b.devolver : null;
    const r = await enStudio(studio, () => R.cancelarReserva(req.params.id, { studioId: studio.id, quien: req.u.usuario, devolver, motivo: b.motivo }));
    await bitacora(req.u.usuario, "Reserva cancelada", `${r.folio} · ${r.socio}${r.devuelta ? "" : " · clase descontada"}`);
    res.json({ data: r });
  }));
  app.post("/api/studio/reservas/:id/asistencia", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req); await P.exigirModulo(studio, "reservas");
    const r = await enStudio(studio, () => R.marcarAsistencia(req.params.id, { studioId: studio.id, estado: req.body?.estado, quien: req.u.usuario }));
    res.json({ data: r });
  }));
  app.post("/api/studio/checkin", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req); await P.exigirModulo(studio, "reservas");
    const r = await enStudio(studio, () => R.checkin(req.body?.codigo, { studioId: studio.id, quien: req.u.usuario }));
    res.json({ data: r });
  }));
  app.post("/api/studio/sesiones/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {}; await P.exigirModulo(studio, "reservas");
    const { clase, afectadas } = await enStudio(studio, () => R.cancelarSesion({ studioId: studio.id, claseId: b.claseId, fecha: b.fecha, motivo: b.motivo, quien: req.u.usuario }));
    await bitacora(req.u.usuario, "Clase cancelada", `${clase.nombre} ${b.fecha} · ${afectadas.length} reservas devueltas`);
    res.json({ afectadas: afectadas.length });
  }));

  /* ---------- entradas (solo gimnasios) ---------- */
  app.post("/api/studio/entrada", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req); await P.exigirModulo(studio, "socios");
    const r = await enStudio(studio, () => R.registrarEntrada({ studioId: studio.id, socioId: req.body?.socioId, quien: req.u.usuario }));
    if (!r.repetida) await bitacora(req.u.usuario, "Entrada registrada", `${R.etiquetaSocio(r.entrada.numero)} · ${r.entrada.socio}`);
    res.json({ data: r.entrada, repetida: r.repetida });
  }));

  /* ---------- venta de paquetes ---------- */
  app.post("/api/studio/compras", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {}; await P.exigirModulo(studio, "paquetes");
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
    const maxCuentas = await P.topeCuentas(studio);
    if ((await q(`SELECT count(*)::int n FROM usuarios WHERE studio_id=$1`, [studio.id])).rows[0].n >= maxCuentas) return res.status(409).json({ error: `Su plan incluye ${maxCuentas} cuenta${maxCuentas === 1 ? "" : "s"} y ya las tiene.` });
    await q(`INSERT INTO usuarios (id,usuario,rol,studio_id,nombre,hash,debe_cambiar) VALUES ($1,$2,'studio',$3,$4,$5,TRUE)`, ["usr-" + randHex(6), usuario, studio.id, nombre, await bcrypt.hash(password, 12)]);
    await bitacora(req.u.usuario, "Cuenta de studio creada", `@${usuario} · ${studio.nombre}`);
    await tocar();
    res.json({ ok: true });
  }));

  /* ---------- planes que Assistant ofrece a los studios ---------- */
  app.put("/api/studio/planes/:id", auth, soloAdmin, envolver(async (req, res) => {
    const id = String(req.params.id);
    if (!ID_RE.test(id)) return res.status(400).json({ error: "Clave de plan no válida." });
    const previo = await docGet("st_planes", id);
    const p = P.reglaPlanStudio(previo, req.body?.data || {}, id);
    if (p.destacado) for (const o of await docsDe("st_planes")) if (o.id !== id && o.destacado && P.tipoDePlan(o) === P.tipoDePlan(p)) await docPut("st_planes", o.id, { ...o, destacado: false });
    await docPut("st_planes", id, p);
    limpiarAcceso();
    await bitacora(req.u.usuario, previo ? "Plan de studio actualizado" : "Plan de studio creado", p.nombre);
    res.json({ data: p });
  }));
  app.delete("/api/studio/planes/:id", auth, soloAdmin, envolver(async (req, res) => {
    const p = await docGet("st_planes", String(req.params.id));
    if (!p) return res.json({ ok: true });
    if (p.prueba) return res.status(409).json({ error: "La prueba gratis no se elimina; ocúltala si no la quieres ofrecer." });
    const n = (await docsDe("studios", "plan", p.id)).length;
    if (n) return res.status(409).json({ error: `${n} studio${n > 1 ? "s lo tienen" : " lo tiene"} contratado. Cámbialos de plan u oculta este.` });
    await docDel("st_planes", p.id, p);
    await bitacora(req.u.usuario, "Plan de studio eliminado", p.nombre);
    res.json({ ok: true });
  }));

  /* ---------- cambio de plan: el studio lo pide y Assistant lo aprueba ---------- */
  app.post("/api/studio/solicitudes", auth, deStudio, envolver(async (req, res) => {
    if (req.u.rol !== "studio") return res.status(403).json({ error: "Solo el studio puede pedir un cambio de plan." });
    const studio = await studioDe(req);
    const o = await enStudio(studio, async () => {
      if ((await docsDe("st_solicitudes", "studioId", studio.id)).some(x => x.estado === "pendiente")) throw new Rechazo("Ya tienes una solicitud pendiente.", 409);
      const plan = await docGet("st_planes", String(req.body?.a || ""));
      if (!plan || !plan.activo || plan.prueba) throw new Rechazo("Ese plan no está disponible.", 400);
      if (plan.id === studio.plan) throw new Rechazo("Ya tienes ese plan.", 409);
      if (!P.planSirve(plan, studio)) throw new Rechazo("Ese plan no corresponde al giro de tu negocio.", 409);
      const o = { id: "sol-" + randHex(6), studioId: studio.id, studio: studio.nombre, de: studio.plan, a: plan.id, nota: limpiarTexto(req.body?.nota, 240), estado: "pendiente", fecha: new Date().toISOString(), por: req.u.usuario };
      await docPut("st_solicitudes", o.id, o);
      return o;
    });
    await bitacora(req.u.usuario, "Solicitud de cambio de plan (studio)", `${studio.nombre} → ${o.a}`);
    enviarPush({ rol: "admin" }, { titulo: "Un studio quiere cambiar de plan", texto: studio.nombre, etiqueta: "st-sol-" + o.id }).catch(() => {});
    res.json({ data: o });
  }));
  app.post("/api/studio/solicitudes/:id/cancelar", auth, deStudio, envolver(async (req, res) => {
    const studio = await studioDe(req);
    await enStudio(studio, async () => {
      const o = await docGet("st_solicitudes", String(req.params.id));
      if (!o || o.studioId !== studio.id) throw new Rechazo("Esa solicitud no existe.", 404);
      if (o.estado !== "pendiente") throw new Rechazo("Esa solicitud ya se resolvió.", 409);
      await docPut("st_solicitudes", o.id, { ...o, estado: "cancelada", resuelta: new Date().toISOString(), por: req.u.usuario });
    });
    res.json({ ok: true });
  }));
  app.post("/api/studio/solicitudes/:id/resolver", auth, soloAdmin, envolver(async (req, res) => {
    const o = await docGet("st_solicitudes", String(req.params.id));
    if (!o) return res.status(404).json({ error: "Esa solicitud no existe." });
    const aprobar = req.body?.aprobar === true;
    const r = await enFila(`studio:${o.studioId}`, async () => {
      const actual = await docGet("st_solicitudes", o.id);
      if (actual.estado !== "pendiente") throw new Rechazo("Esa solicitud ya se resolvió.", 409);
      const s = await docGet("studios", o.studioId), plan = await docGet("st_planes", o.a);
      if (aprobar && (!s || !plan)) throw new Rechazo("El studio o el plan ya no existen.", 409);
      if (aprobar && !P.planSirve(plan, s)) throw new Rechazo("Ese plan no corresponde al giro del negocio.", 409);
      if (aprobar) {
        P.aplicarPlan(s, plan);
        if (s.estado === "pausada") s.estado = "activa";
        await docPut("studios", s.id, s);
      }
      await docPut("st_solicitudes", o.id, { ...actual, estado: aprobar ? "aprobada" : "rechazada", resuelta: new Date().toISOString(), resolvio: req.u.usuario });
      return { s, plan };
    });
    limpiarAcceso();
    await bitacora(req.u.usuario, aprobar ? "Cambio de plan aprobado (studio)" : "Cambio de plan rechazado (studio)", `${o.studio} → ${r.plan?.nombre || o.a}`);
    res.json({ ok: true });
  }));

  /* ---------- mensualidad: Assistant registra el pago y recorre un mes la fecha ---------- */
  app.post("/api/studio/pagos", auth, soloAdmin, envolver(async (req, res) => {
    const studio = await studioDe(req), b = req.body || {};
    const s = await enStudio(studio, async () => {
      const s = await docGet("studios", studio.id), plan = await P.planDeStudio(s);
      if (plan.prueba) throw new Rechazo("Está en prueba gratis. Primero cámbialo a un plan pagado.", 409);
      const monto = Math.round(Math.max(0, Number(b.monto) || 0) * 100) / 100;
      if (!monto) throw new Rechazo("Escribe el monto del pago.");
      const metodo = R.METODOS.includes(b.metodo) ? b.metodo : "transferencia";
      const base = s.proximoPago && s.proximoPago > hoy() ? s.proximoPago : hoy();
      // la instalación es un pago único: queda en el historial pero no recorre la fecha de la mensualidad
      const instalacion = b.concepto === "instalacion";
      if (instalacion) {
        // la instalación se puede pagar en cuotas: se suman los abonos hasta cubrir el monto del plan
        const abonado = (s.pagos || []).filter(g => g.concepto === "instalacion").reduce((n, g) => n + g.monto, 0), resta = Math.max(0, (plan.setup || 0) - abonado);
        if (!plan.setup) throw new Rechazo("Este plan no cobra instalación.", 409);
        if (!resta) throw new Rechazo("La instalación de este studio ya está liquidada.", 409);
        if (monto > resta + 0.001) throw new Rechazo(`Solo faltan $${resta} de la instalación.`, 409);
      }
      const periodoHasta = instalacion ? null : addMonths(base, 1);
      s.pagos = [{ id: "pag-" + randHex(5), fecha: new Date().toISOString(), monto, metodo, referencia: limpiar(b.referencia, 40), plan: plan.nombre, concepto: instalacion ? "instalacion" : "mensualidad", periodoAnterior: instalacion ? null : s.proximoPago || null, periodoHasta, por: req.u.usuario }, ...(s.pagos || [])].slice(0, 36);
      if (!instalacion) s.proximoPago = periodoHasta;
      if (s.estado === "pausada") s.estado = "activa";
      await docPut("studios", s.id, s);
      return s;
    });
    limpiarAcceso();
    await bitacora(req.u.usuario, "Pago de studio registrado", `${s.nombre} · $${s.pagos[0].monto} · ${s.pagos[0].concepto === "instalacion" ? "instalación" : "hasta " + s.proximoPago}`);
    res.json({ data: s });
  }));

  /* ---------- rutinas de gimnasio (studio-rutinas.js) ---------- */
  registrarRutinasPanel(app, { auth, envolver, enFila, deStudio, studioDe });

  /* ---------- citas de barbería (studio-barberia.js) ---------- */
  registrarBarberiaPanel(app, { auth, envolver, enFila, deStudio, studioDe });
}
