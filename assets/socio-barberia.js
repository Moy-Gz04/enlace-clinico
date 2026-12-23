/* Portal de clientes · barbería: «Mis citas» y «Agendar».
   El cliente elige servicio, barbero (o «cualquiera»), día y una hora libre; confirma y, si la barbería conectó su Mercado Pago,
   puede pagar la cita con tarjeta. El servidor calcula las horas libres y revisa todo otra vez al confirmar.
   Habla con /api/socio/citas/* (backend/src/studio-barberia.js) y se monta sobre socio.js a través de window.SocioApp. */
(() => {
  "use strict";
  const A = window.SocioApp; if (!A) return;
  const { S, esc } = A;
  const M = { servicio: "", barbero: "", fecha: "", hora: "", horas: null, buscando: false, pedido: 0 };
  const D = () => S.datos.barberia;
  const hora12 = h => { const [H, N] = h.split(":").map(Number); return `${H % 12 || 12}:${String(N).padStart(2, "0")} ${H < 12 ? "a. m." : "p. m."}`; };
  const servicio = id => D().servicios.find(x => x.id === id);
  const tarjeta = () => !!S.datos.pagos?.tarjeta;
  const ESTADO = { reservada: ["Pasó", "neu"], atendida: ["Atendida", "ok"], falto: ["No asististe", "bad"], cancelada: ["Cancelada", "neu"] };
  const contacto = () => `llama a la barbería${S.datos.studio.telefono ? ` al ${esc(S.datos.studio.telefono)}` : ""}`;

  /* ---------- Mis citas ---------- */
  function filaProxima(c) {
    const puedePagar = tarjeta() && !c.pagada && c.precio > 0;
    return `<li class="sp-fila"><span class="quien"><b>${esc(c.servicio)}</b><small>${esc(A.diaTxt(c.fecha))} · ${esc(hora12(c.hora))} · con ${esc(c.barbero)}</small>
        <small>${c.pagada ? `<span class="chip ok">Pagada ✅</span>` : `<span class="chip warn">Por pagar · ${esc(A.precio(c.precio))}</span>`}${c.pagada && c.metodoPago ? ` ${esc({ tarjeta: "con tarjeta", efectivo: "en efectivo", transferencia: "por transferencia" }[c.metodoPago] || "")}` : ""}</small></span>
      <span class="bb-cita-acc">${puedePagar ? `<button class="btn btn-sm btn-primary" type="button" data-bp="pagar" data-id="${esc(c.id)}">${A.ico("tarjeta", 16)}Pagar</button>` : ""}${c.cancelable ? `<button class="btn btn-sm btn-danger" type="button" data-bp="cancelar" data-id="${esc(c.id)}">Cancelar</button>` : ""}</span></li>`;
  }
  function citas() {
    const d = S.datos, b = D(), nombre = d.socio.nombre.split(" ")[0];
    const sinPagar = b.proximas.filter(c => !c.pagada && c.precio > 0);
    return `${S.bienvenida ? `<section class="sp-card sp-bienvenida"><h2>¡Bienvenido, ${esc(nombre)}!</h2><p class="sp-sub" style="margin-bottom:10px">Tu número de cliente es</p>
        <p class="mono" style="font-size:32px;font-weight:700;margin:0 0 8px;color:var(--accent)">${esc(S.bienvenida)}</p>
        <p class="sp-ayuda" style="margin-bottom:12px">Guárdalo: la barbería lo usa para encontrarte. Ya puedes agendar tu primera cita.</p>
        <button class="btn btn-sm" type="button" data-a="entendido">Entendido</button></section>` : ""}
      <section class="sp-card sp-hero">${S.bienvenida ? "" : `<p class="sp-hola">Hola, ${esc(nombre)} 👋</p>`}
        <div class="sp-saldo"><div><span class="sp-saldo-etq">Tu próxima cita</span><b style="font-size:${b.proximas.length ? "22px" : "20px"}">${b.proximas.length ? esc(`${A.diaTxt(b.proximas[0].fecha)} · ${hora12(b.proximas[0].hora)}`) : "Sin citas"}</b>
          <small>${b.proximas.length ? esc(`${b.proximas[0].servicio} con ${b.proximas[0].barbero}`) : "Agenda tu lugar en un minuto"}</small></div>
          <button class="btn btn-primary" type="button" data-a="vista" data-v="reservar">${A.ico("mas", 18)}Agendar</button></div>
        ${sinPagar.length && tarjeta() ? `<p class="sp-ayuda" style="margin:12px 0 0">Puedes pagar tus citas desde aquí con tarjeta o en la barbería.</p>` : ""}</section>
      <section class="sp-card"><h2>Próximas citas</h2>${b.proximas.length ? `<ul class="sp-lista">${b.proximas.map(filaProxima).join("")}</ul>
        <p class="sp-ayuda" style="margin-top:12px">Puedes cancelar sin problema hasta ${b.horasCancelar} h antes. Después, ${contacto()}.</p>`
      : `<p class="sp-vacio">No tienes citas agendadas.<br><button class="btn btn-sm btn-primary" style="margin-top:10px" type="button" data-a="vista" data-v="reservar">Agendar una cita</button></p>`}</section>
      ${b.historial.length ? `<section class="sp-card"><h2>Citas anteriores</h2><ul class="sp-lista">${b.historial.map(c => { const [t, k] = ESTADO[c.estado] || ["", "neu"];
        return `<li class="sp-fila"><span class="quien"><b>${esc(c.servicio)}</b><small>${esc(A.diaTxt(c.fecha))} · ${esc(hora12(c.hora))} · ${esc(c.barbero)}</small></span><span class="chip ${k}">${t}</span></li>`; }).join("")}</ul></section>` : ""}`;
  }

  /* ---------- Agendar ---------- */
  const dias = () => Array.from({ length: D().diasAnticipacion + 1 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return A.ymd(d); });
  function agendar() {
    const b = D(), d = S.datos;
    if (M.servicio && !servicio(M.servicio)) M.servicio = "";
    if (M.barbero && !b.barberos.some(x => x.id === M.barbero)) M.barbero = "";
    const sv = servicio(M.servicio), listo = sv && M.fecha && M.hora;
    const barbero = b.barberos.find(x => x.id === M.barbero);
    if (!b.servicios.length || !b.barberos.length) return `<section class="sp-card"><h2>Agendar cita</h2><p class="sp-vacio">Por ahora la barbería no tiene horarios abiertos. ${esc(contacto())}.</p></section>`;
    return `<div class="bb-pasos">
      <section class="sp-card bb-paso"><h3><i>1</i>¿Qué te hacemos?</h3><div class="bb-servicios">${b.servicios.map(s => `<button type="button" class="bb-opc" data-bp="servicio" data-id="${esc(s.id)}" aria-pressed="${s.id === M.servicio}"><span><b>${esc(s.nombre)}</b><small>${s.duracion} min${s.descripcion ? ` · ${esc(s.descripcion)}` : ""}</small></span><span class="bb-precio">${esc(A.precio(s.precio))}</span></button>`).join("")}</div></section>
      ${sv ? `<section class="sp-card bb-paso"><h3><i>2</i>¿Con quién?</h3><div class="bb-barberos">
          <button type="button" class="bb-opc" data-bp="barbero" data-id="" aria-pressed="${!M.barbero}"><span><b>Con cualquiera</b><small>Te asignamos al que tenga tu hora libre</small></span></button>
          ${b.barberos.map(x => `<button type="button" class="bb-opc" data-bp="barbero" data-id="${esc(x.id)}" aria-pressed="${x.id === M.barbero}"><span><b>${esc(x.nombre)}</b>${x.especialidad ? `<small>${esc(x.especialidad)}</small>` : ""}</span></button>`).join("")}</div></section>
        <section class="sp-card bb-paso"><h3><i>3</i>¿Qué día?</h3><div class="sp-dias" role="group" aria-label="Día">${dias().map(f => `<button type="button" data-bp="fecha" data-f="${f}" aria-pressed="${f === M.fecha}"><small>${f === A.HOY() ? "Hoy" : ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][A.aFecha(f).getDay()]}</small><b>${A.aFecha(f).getDate()}</b><small>${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][A.aFecha(f).getMonth()]}</small></button>`).join("")}</div></section>` : ""}
      ${sv && M.fecha ? `<section class="sp-card bb-paso"><h3><i>4</i>¿A qué hora?</h3>${M.buscando ? `<p class="sp-sub" style="margin:0">Buscando horas libres…</p>`
        : M.horas?.length ? `<div class="bb-horas-p" role="group" aria-label="Hora">${M.horas.map(h => `<button type="button" class="bb-hora" data-bp="hora" data-h="${esc(h.hora)}" aria-pressed="${h.hora === M.hora}">${esc(hora12(h.hora))}</button>`).join("")}</div>`
        : `<p class="sp-vacio" style="margin:0">No hay horas libres ese día${barbero ? ` con ${esc(barbero.nombre)}` : ""}. Prueba otro día${barbero ? " u otro barbero" : ""}.</p>`}</section>` : ""}
      ${listo ? `<section class="sp-card"><div class="bb-resumen"><small>Tu cita</small><b>${esc(sv.nombre)} · ${esc(A.precio(sv.precio))}</b><span>${esc(A.diaTxt(M.fecha))} · ${esc(hora12(M.hora))} · ${barbero ? `con ${esc(barbero.nombre)}` : "con el barbero que tenga tu hora"}</span></div>
        <button class="btn btn-primary sp-entrar" type="button" data-bp="confirmar" style="margin-top:12px">Confirmar cita</button>
        <p class="sp-ayuda" style="margin-top:10px;text-align:center">${tarjeta() ? "Después podrás pagarla con tarjeta o en la barbería." : "Pagas en la barbería al llegar."}</p></section>` : ""}</div>`;
  }

  async function buscarHoras() {
    if (!M.servicio || !M.fecha) { M.horas = null; return; }
    const mio = ++M.pedido; M.buscando = true; M.hora = ""; keep();
    try {
      const j = await A.api(`/citas/disponibilidad?servicioId=${encodeURIComponent(M.servicio)}&fecha=${encodeURIComponent(M.fecha)}&barberoId=${encodeURIComponent(M.barbero)}`, { sesion: true });
      if (mio !== M.pedido) return;
      M.horas = j.horas;
    } catch (e) { if (mio !== M.pedido) return; M.horas = []; A.aviso(e.message); }
    M.buscando = false; keep();
  }
  /* repinta sin perder el lugar en la pantalla */
  const keep = () => { const y = scrollY; A.render(); scrollTo(0, y); };

  /* ---------- eventos ---------- */
  function hojaAgendada(c) {
    const puedePagar = tarjeta() && c.precio > 0 && !c.pagada;
    A.abrirCapa(`<div class="sp-card"><h2>¡Cita agendada! ✅</h2><p class="sp-sub">${esc(c.servicio)} · ${esc(A.diaTxt(c.fecha))} · ${esc(hora12(c.hora))}<br>con ${esc(c.barbero)}</p>
      <p class="mono" style="margin:0 0 12px;font-weight:700">${esc(c.folio)}</p>
      ${puedePagar ? `<p class="sp-ayuda" style="margin-bottom:12px">¿Quieres dejarla pagada? ${esc(A.precio(c.precio))} con tarjeta en Mercado Pago.</p>
        <div class="sp-form"><button class="btn btn-primary" type="button" data-bp="pagar" data-id="${esc(c.id)}">${A.ico("tarjeta", 18)}Pagar ahora</button><button class="btn" type="button" data-a="cerrar">Pagar en la barbería</button></div>`
      : `<p class="sp-ayuda" style="margin-bottom:12px">${c.precio > 0 ? `Pagas ${esc(A.precio(c.precio))} en la barbería al llegar.` : ""}</p><button class="btn btn-primary" type="button" data-a="cerrar">Listo</button>`}</div>`);
  }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-bp]"); if (!b) return;
    const ds = b.dataset;
    if (ds.bp === "servicio") { M.servicio = ds.id; M.hora = ""; M.horas = null; if (M.fecha) { buscarHoras(); return; } return keep(); }
    if (ds.bp === "barbero") { M.barbero = ds.id; M.hora = ""; if (M.fecha) { buscarHoras(); return; } return keep(); }
    if (ds.bp === "fecha") { M.fecha = ds.f; return buscarHoras(); }
    if (ds.bp === "hora") { M.hora = ds.h; return keep(); }
    if (ds.bp === "confirmar") return A.hacer(async () => {
      const j = await A.api("/citas", { metodo: "POST", cuerpo: { servicioId: M.servicio, barberoId: M.barbero, fecha: M.fecha, hora: M.hora }, sesion: true });
      Object.assign(M, { servicio: "", barbero: "", fecha: "", hora: "", horas: null });
      await A.cargar(); S.vista = "clases"; A.render(); scrollTo(0, 0);
      hojaAgendada(j.cita);
    }, { boton: b }).catch(() => {}).finally(() => { if (S.vista === "reservar" && M.fecha) buscarHoras(); });
    if (ds.bp === "pagar") return A.hacer(async () => {
      const j = await A.api(`/citas/${encodeURIComponent(ds.id)}/pagar`, { metodo: "POST", cuerpo: { volver: location.origin + location.pathname }, sesion: true });
      location.href = j.url;
    }, { boton: b });
    if (ds.bp === "cancelar") {
      const c = D().proximas.find(x => x.id === ds.id); if (!c) return;
      return A.abrirCapa(`<div class="sp-card"><h2>¿Cancelar tu cita?</h2><p class="sp-sub">${esc(c.servicio)} · ${esc(A.diaTxt(c.fecha))} · ${esc(hora12(c.hora))}<br>con ${esc(c.barbero)}</p>
        <div class="sp-form"><button class="btn btn-danger" type="button" data-bp="cancelar-ok" data-id="${esc(c.id)}">Sí, cancelar</button><button class="btn" type="button" data-a="cerrar">No, conservarla</button></div></div>`);
    }
    if (ds.bp === "cancelar-ok") return A.hacer(async () => {
      await A.api(`/citas/${encodeURIComponent(ds.id)}/cancelar`, { metodo: "POST", cuerpo: {}, sesion: true });
      A.cerrarCapa(); await A.cargar(); A.render(); A.aviso("Cita cancelada. La hora quedó libre.");
    }, { boton: b });
  });

  A.vistas.citas = citas;
  A.vistas.agendar = agendar;
})();
