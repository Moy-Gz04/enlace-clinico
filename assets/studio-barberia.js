/* Studio · barbería: Agenda de citas, Servicios, Barberos y Reportes del panel.
   Una barbería agenda citas (cliente + servicio + barbero + hora libre) y cobra cada una. El servidor decide qué horas están
   libres y rechaza una que ya se ocupó; aquí solo se pide la lista y se pinta.
   Habla con /api/studio/citas/* y con los documentos st_servicios y st_maestros (backend/src/studio-barberia.js) y se monta
   sobre studio.js a través de window.StudioApp. Usa las utilidades de app.js (esc, capa, toast, ICON, dinero, h12…). */
(() => {
  "use strict";
  const A = window.StudioApp; if (!A) return;
  const B = { dia: "", barbero: "", mes: "", pedido: 0 };
  const METODOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
  const ESTADO = { reservada: ["Pendiente", "neu"], atendida: ["Atendida", "ok"], falto: ["Faltó", "bad"], cancelada: ["Cancelada", "neu"] };
  const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];
  const D = () => A.D();
  const hoyB = () => D()?.hoy || hoy();
  const citas = () => D().citas || [];
  const servicios = () => D().servicios || [];
  const barberos = () => D().maestros || [];
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const nuevoId = pre => `${pre}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const val = id => document.querySelector(id)?.value ?? "";
  const segValor = id => document.querySelector(`${id} [aria-pressed="true"]`)?.dataset.stSeg;
  const chip = (t, c) => `<span class="chip ${c}">${esc(t)}</span>`;
  const hmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  Object.assign(ICON, {
    st_servicios: svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>'),
    st_barberos: ICON.st_maestros,
  });

  /* «Lun, Mar, Mié · 10:00 a. m. a 8:00 p. m.» */
  const horarioTexto = h => {
    if (!h) return "Sin horario";
    const dias = h.dias?.length === 7 ? "Todos los días" : ORDEN_DIAS.filter(n => (h.dias || []).includes(n)).map(n => DIAS[n]).join(", ");
    return `${dias} · ${h12(h.desde)} a ${h12(h.hasta)}`;
  };
  const pagoChip = c => {
    if (c.pago?.porDevolver) return chip(`Devolver ${dinero(c.pago.monto)}`, "bad");
    if (c.pago) return chip(`Pagada ${dinero(c.pago.monto)} · ${METODOS[c.pago.metodo] || c.pago.metodo}`, "ok");
    if (c.estado === "cancelada" || c.estado === "falto") return "";
    return chip(`Por cobrar ${dinero(c.precio)}`, "warn");
  };
  const btn = (a, txt, primario = false, extra = "") => `<button type="button" class="btn btn-sm${primario ? " btn-primary" : ""}" data-bb="${a}" ${extra}>${txt}</button>`;

  /* ================= Agenda ================= */
  function acciones(c) {
    const pasa = c.fecha <= hoyB(), id = `data-id="${esc(c.id)}"`, b = [];
    if (c.estado === "cancelada") return c.pago?.porDevolver ? btn("devuelto", "Marcar devuelto", true, id) : "";
    if (!c.pago) b.push(btn("cobrar", "Cobrar", true, id));
    if (c.estado === "reservada") {
      if (pasa && c.pago) b.push(btn("estado", "Atendida", true, `${id} data-estado="atendida"`));
      if (pasa && !c.pago) b.push(btn("estado", "Faltó", false, `${id} data-estado="falto"`));
      b.push(btn("mover", "Mover", false, id), btn("cancelar", "Cancelar", false, id));
    } else b.push(btn("estado", "Deshacer", false, `${id} data-estado="reservada"`));
    if (c.pago) b.push(btn("anular", "Anular cobro", false, id));
    return b.join("");
  }
  function filaCita(c) {
    const [t, k] = ESTADO[c.estado] || ["—", "neu"];
    return `<div class="row st-fila st-cita${c.estado === "cancelada" ? " cancelada" : ""}">
      <span class="when"><b class="num">${esc(h12(c.hora))}</b><small>${c.duracion || 30} min</small></span>
      <span class="who"><b>${esc(c.socio)}</b><small>${esc([c.servicio, `con ${c.barbero}`, dinero(c.precio)].join(" · "))}${c.via === "portal" ? " · desde el portal" : c.via === "whatsapp" ? " · por WhatsApp" : ""}</small>
        ${c.estado === "cancelada" && c.motivo ? `<small>${esc(c.motivo)}</small>` : ""}${c.movidaDe ? `<small>Movida desde ${esc(c.movidaDe)}</small>` : ""}</span>
      <span class="st-acc">${chip(t, k)}${pagoChip(c)}${acciones(c)}</span></div>`;
  }
  function agenda() {
    const t = hoyB();
    if (!B.dia || B.dia < addDays(t, -2) || B.dia > addDays(t, 13)) B.dia = t;
    const dias = Array.from({ length: 10 }, (_, i) => addDays(t, i - 2));
    const bs = barberos().filter(b => b.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (B.barbero && !bs.some(b => b.id === B.barbero)) B.barbero = "";
    const delDia = citas().filter(c => c.fecha === B.dia && (!B.barbero || c.barberoId === B.barbero)).sort((a, b) => a.hora.localeCompare(b.hora) || a.socio.localeCompare(b.socio));
    const vivas = delDia.filter(c => c.estado !== "cancelada");
    const cobrado = vivas.reduce((n, c) => n + (c.pago && !c.pago.porDevolver ? Number(c.pago.monto) : 0), 0);
    const porCobrar = vivas.filter(c => !c.pago && c.estado !== "falto");
    const faltaBase = !servicios().some(s => s.activo !== false) || !bs.length;
    const pendientesDevolver = citas().filter(c => c.pago?.porDevolver);
    return `<div class="head"><div><div class="eyebrow">${esc(fechaLarga(B.dia))}</div><h1>Agenda</h1></div>
        <button type="button" class="btn btn-primary" data-bb="nueva" ${faltaBase ? "disabled" : ""}>${ICON.mas}Nueva cita</button></div>
      <div class="days st-dias">${dias.map(f => { const fd = fromYmd(f); return `<button type="button" data-bb="dia" data-f="${f}" aria-pressed="${f === B.dia}" aria-label="${esc(fechaLarga(f))}"><small>${DIAS[fd.getDay()]}</small><b class="num">${fd.getDate()}</b><small>${f === t ? "Hoy" : esc(fd.toLocaleDateString("es-MX", { month: "short" }))}</small></button>`; }).join("")}</div>
      ${bs.length > 1 ? `<div class="st-acc bb-filtro"><span class="seg" role="group" aria-label="Barbero"><button type="button" data-bb="barbero" data-id="" aria-pressed="${!B.barbero}">Todos</button>${bs.map(b => `<button type="button" data-bb="barbero" data-id="${esc(b.id)}" aria-pressed="${B.barbero === b.id}">${esc(b.nombre.split(" ")[0])}</button>`).join("")}</span></div>` : ""}
      ${faltaBase ? `<div class="banner">Para agendar citas primero registra ${!servicios().some(s => s.activo !== false) ? `un <button type="button" class="btn btn-sm" data-v="st_servicios">servicio</button>` : ""}${!servicios().some(s => s.activo !== false) && !bs.length ? " y " : ""}${!bs.length ? `un <button type="button" class="btn btn-sm" data-v="st_barberos">barbero con su horario</button>` : ""}.</div>` : ""}
      ${pendientesDevolver.length ? `<div class="banner">Hay ${pendientesDevolver.length} pago${pendientesDevolver.length > 1 ? "s" : ""} de citas canceladas por devolver (${dinero(pendientesDevolver.reduce((n, c) => n + Number(c.pago.monto), 0))}): ${pendientesDevolver.slice(0, 3).map(c => `${esc(c.socio.split(" ")[0])} · ${esc(fechaCorta(c.fecha))}`).join(", ")}.</div>` : ""}
      <div class="kpis st-kpis">
        <div class="panel kpi"><span>Citas</span><b class="num">${vivas.length}</b><small>${delDia.length - vivas.length ? `${delDia.length - vivas.length} cancelada${delDia.length - vivas.length > 1 ? "s" : ""}` : "en el día"}</small></div>
        <div class="panel kpi"><span>Por atender</span><b class="num">${vivas.filter(c => c.estado === "reservada").length}</b><small>pendientes</small></div>
        <div class="panel kpi"><span>Atendidas</span><b class="num">${vivas.filter(c => c.estado === "atendida").length}</b><small>${vivas.filter(c => c.estado === "falto").length ? `${vivas.filter(c => c.estado === "falto").length} falta${vivas.filter(c => c.estado === "falto").length > 1 ? "s" : ""}` : "sin faltas"}</small></div>
        <div class="panel kpi"><span>Cobrado</span><b class="num">${dinero(cobrado)}</b><small>${porCobrar.length ? `${porCobrar.length} por cobrar (${dinero(porCobrar.reduce((n, c) => n + Number(c.precio), 0))})` : "todo cobrado"}</small></div>
      </div>
      <section class="panel"><div class="rows">${delDia.length ? delDia.map(filaCita).join("") : `<div class="empty"><b>Sin citas este día</b>${faltaBase ? "" : "Agenda la primera con «Nueva cita»."}</div>`}</div></section>`;
  }

  /* ================= Nueva cita / mover ================= */
  function formCita({ socioId = "", mover = "" } = {}) {
    const c = mover ? citas().find(x => x.id === mover) : null;
    if (mover && !c) return;
    const ss = servicios().filter(s => s.activo !== false || s.id === c?.servicioId).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const bs = barberos().filter(b => b.activo !== false && b.horario).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const socios = [...D().socios].sort((a, b) => a.nombre.localeCompare(b.nombre));
    const t = hoyB(), fecha = c ? c.fecha : (B.dia && B.dia >= t ? B.dia : t);
    capa(`<form class="modal st-modal st-modal-ancho" data-bb-form="cita" role="dialog" aria-modal="true" aria-labelledby="bbCiT" novalidate>
      <div class="modal-h"><div><h2 id="bbCiT">${c ? "Mover cita" : "Nueva cita"}</h2>${c ? `<small class="note">${esc(c.socio)} · ${esc(c.servicio)} · ${esc(fechaCorta(c.fecha))} ${esc(h12(c.hora))}</small>` : ""}</div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form st-dos">
        <div class="st-col">
          ${c ? "" : `<div class="field"><span>Cliente</span><span class="seg" role="group" aria-label="Tipo de cliente" id="bbCliModo"><button type="button" data-st-seg="existente" data-bb="cli-modo" aria-pressed="true">Ya es cliente</button><button type="button" data-st-seg="nuevo" data-bb="cli-modo" aria-pressed="false">Cliente nuevo</button></span></div>
          <div id="bbCliExiste"><label class="field st-busca" for="bbCliBusca"><input class="input" id="bbCliBusca" type="search" maxlength="40" placeholder="Buscar por nombre, teléfono o número" autocomplete="off" aria-label="Buscar cliente"></label>
            <select class="input" id="bbCli" size="5" aria-label="Cliente" style="margin-top:8px">${socios.map((s, i) => opcionCliente(s, socioId ? s.id === socioId : i === 0)).join("")}</select>
            ${socios.length ? "" : `<p class="note" style="margin:6px 0 0">Aún no hay clientes: usa «Cliente nuevo».</p>`}</div>
          <div id="bbCliNuevo" hidden><label class="field" for="bbNomNuevo"><span>Nombre</span><input class="input" id="bbNomNuevo" maxlength="90" placeholder="Nombre y apellido" autocomplete="off"></label>
            <label class="field" for="bbTelNuevo"><span>WhatsApp (opcional)</span><input class="input num" id="bbTelNuevo" maxlength="20" inputmode="tel" placeholder="10 dígitos" autocomplete="off"></label></div>`}
          ${c ? `<p class="note" style="margin:0">Elige el día, el barbero y la hora nuevos. El cobro de la cita no cambia.</p>` : `<label class="field" for="bbNota"><span>Nota (opcional)</span><input class="input" id="bbNota" maxlength="160" placeholder="Degradado alto, sin máquina en la barba…"></label>`}
        </div>
        <div class="st-col">
          ${c ? "" : `<label class="field" for="bbServ"><span>Servicio</span><select class="input" id="bbServ" data-bb-cambio>${ss.map(s => `<option value="${esc(s.id)}">${esc(s.nombre)} · ${s.duracion} min · ${dinero(s.precio)}</option>`).join("")}</select></label>`}
          <div class="grid2"><label class="field" for="bbBarb"><span>Barbero</span><select class="input" id="bbBarb" data-bb-cambio><option value="">Cualquiera</option>${bs.map(b => `<option value="${esc(b.id)}" ${c && b.id === c.barberoId ? "selected" : ""}>${esc(b.nombre)}</option>`).join("")}</select></label>
            <label class="field" for="bbFecha"><span>Día</span><input class="input" id="bbFecha" type="date" min="${esc(t)}" max="${esc(addDays(t, 90))}" value="${esc(fecha)}" data-bb-cambio></label></div>
          <div class="field"><span>Hora</span><div class="pick st-pick bb-horas" id="bbHoras" aria-live="polite"><small class="note">Elige servicio y día para ver las horas libres.</small></div></div>
          <input type="hidden" id="bbHora" value="">
          <p class="err" id="bbCiErr" role="alert" hidden></p>
        </div></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary" id="bbCiOk" disabled>${c ? "Mover cita" : "Agendar"}</button></div>
      <input type="hidden" id="bbMover" value="${esc(mover)}"><input type="hidden" id="bbServMover" value="${esc(c?.servicioId || "")}"></form>`, { fijo: true });
    cargarHoras();
  }
  const opcionCliente = (s, sel) => `<option value="${esc(s.id)}" data-q="${esc(norm(`${s.nombre} ${A.nSocio(s)} ${s.telefono || ""}`))}" ${sel ? "selected" : ""}>${esc(s.nombre)} · ${esc(A.nSocio(s))}${s.telefono ? ` · ${esc(s.telefono)}` : ""}</option>`;

  /* Pide al servidor las horas libres para lo que está elegido y las pinta; si una respuesta llega tarde, se ignora */
  async function cargarHoras() {
    const cont = document.getElementById("bbHoras"); if (!cont) return;
    const servicioId = val("#bbServ") || val("#bbServMover"), fecha = val("#bbFecha"), barberoId = val("#bbBarb"), mover = val("#bbMover");
    document.getElementById("bbHora").value = ""; document.getElementById("bbCiOk").disabled = true;
    if (!servicioId || !fecha) { cont.innerHTML = `<small class="note">Elige servicio y día para ver las horas libres.</small>`; return; }
    const mio = ++B.pedido;
    cont.innerHTML = `<small class="note">Buscando horas libres…</small>`;
    try {
      const q = `servicioId=${encodeURIComponent(servicioId)}&fecha=${encodeURIComponent(fecha)}&barberoId=${encodeURIComponent(barberoId)}${mover ? `&exceptoId=${encodeURIComponent(mover)}` : ""}`;
      const j = await Store.api("GET", A.conStudio(`/studio/citas/disponibilidad?${q}`), undefined, { silencioso: true });
      if (mio !== B.pedido || !document.getElementById("bbHoras")) return;
      cont.innerHTML = j.horas.length ? j.horas.map(h => `<button type="button" data-bb="hora" data-h="${esc(h.hora)}" aria-pressed="false" title="${esc(h.barberos.map(b => b.nombre).join(", "))}">${esc(h12(h.hora))}</button>`).join("")
        : `<small class="note">No hay horas libres ese día${barberoId ? " con ese barbero" : ""}. Prueba otro día${barberoId ? " u otro barbero" : ""}.</small>`;
    } catch (e) { if (mio === B.pedido && document.getElementById("bbHoras")) cont.innerHTML = `<small class="note">${esc(e.message)}</small>`; }
  }

  /* ================= Cobrar ================= */
  function formCobro(id) {
    const c = citas().find(x => x.id === id); if (!c) return;
    capa(`<form class="modal flotante st-modal" data-bb-form="cobro" role="dialog" aria-modal="true" aria-labelledby="bbCoT" novalidate>
      <div class="modal-h"><div><h2 id="bbCoT">Cobrar cita</h2><small class="note">${esc(c.socio)} · ${esc(c.servicio)} · ${esc(fechaCorta(c.fecha))} ${esc(h12(c.hora))}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <div class="field"><span>Forma de pago</span><span class="seg" role="group" aria-label="Forma de pago" id="bbCoMet">${Object.entries(METODOS).map(([k, t], i) => `<button type="button" data-st-seg="${k}" aria-pressed="${i === 0}">${t}</button>`).join("")}</span></div>
        <div class="grid2"><label class="field" for="bbCoMonto"><span>Monto</span><input class="input num" id="bbCoMonto" type="number" min="1" step="1" value="${esc(c.precio || "")}"></label>
          <label class="field" for="bbCoRef"><span>Referencia</span><input class="input" id="bbCoRef" maxlength="40" autocomplete="off" placeholder="Opcional"></label></div>
        <p class="note" style="margin:0">Precio del servicio: ${dinero(c.precio)}. Cambia el monto si hubo descuento o propina.${c.estado === "reservada" && c.fecha <= hoyB() ? " Al cobrar, la cita queda como atendida." : ""}</p>
        <p class="err" id="bbCoErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar cobro</button></div>
      <input type="hidden" id="bbCoId" value="${esc(id)}"></form>`, { fijo: true });
  }

  /* ================= Servicios ================= */
  function servicioVista() {
    const ss = [...servicios()].sort((a, b) => (a.activo === false) - (b.activo === false) || a.nombre.localeCompare(b.nombre));
    const hechas = id => citas().filter(c => c.servicioId === id && c.estado !== "cancelada").length;
    return `<div class="head"><div><div class="eyebrow">${esc(A.studio().nombre)}</div><h1>Servicios</h1></div><button type="button" class="btn btn-primary" data-bb="servicio" data-id="">${ICON.mas}Nuevo servicio</button></div>
    <section class="panel"><div class="rows">${ss.length ? ss.map(s => `<button type="button" class="row st-fila" data-bb="servicio" data-id="${esc(s.id)}">
        <span class="when"><b class="num">${dinero(s.precio)}</b><small>${s.duracion} min</small></span>
        <span class="who"><b>${esc(s.nombre)}</b><small>${esc([s.descripcion, `${hechas(s.id)} cita${hechas(s.id) === 1 ? "" : "s"} agendada${hechas(s.id) === 1 ? "" : "s"}`].filter(Boolean).join(" · "))}</small></span>
        <span class="st-acc">${s.activo === false ? chip("Inactivo", "bad") : chip("A la venta", "ok")}</span></button>`).join("")
      : `<div class="empty"><b>Aún no hay servicios</b>Crea los que ofreces (por ejemplo «Corte», 30 min, $150) para poder agendar citas.</div>`}</div></section>`;
  }
  function formServicio(id) {
    const s = id ? servicios().find(x => x.id === id) : { nombre: "", duracion: 30, precio: "", descripcion: "", activo: true };
    if (!s) return;
    capa(`<form class="modal flotante st-modal" data-bb-form="servicio" role="dialog" aria-modal="true" aria-labelledby="bbSvT" novalidate>
      <div class="modal-h"><h2 id="bbSvT">${id ? "Editar servicio" : "Nuevo servicio"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <label class="field" for="bbSvNom"><span>Nombre</span><input class="input" id="bbSvNom" maxlength="50" value="${esc(s.nombre)}" placeholder="Corte de cabello"></label>
        <div class="grid2"><label class="field" for="bbSvDur"><span>Duración (minutos)</span><input class="input num" id="bbSvDur" type="number" min="10" max="240" step="5" value="${esc(s.duracion)}"></label>
          <label class="field" for="bbSvPre"><span>Precio</span><input class="input num" id="bbSvPre" type="number" min="0" step="1" value="${esc(s.precio)}"></label></div>
        <label class="field" for="bbSvDesc"><span>Descripción (opcional)</span><input class="input" id="bbSvDesc" maxlength="120" value="${esc(s.descripcion || "")}" placeholder="Incluye lavado y peinado"></label>
        <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="bbSvAct"><button type="button" data-st-seg="1" aria-pressed="${s.activo !== false}">A la venta</button><button type="button" data-st-seg="0" aria-pressed="${s.activo === false}">Inactivo</button></span></div>
        <p class="err" id="bbSvErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_servicios" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="bbSvId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Barberos ================= */
  function barberosVista() {
    const bs = [...barberos()].sort((a, b) => (a.activo === false) - (b.activo === false) || a.nombre.localeCompare(b.nombre)), t = hoyB();
    const proximas = id => citas().filter(c => c.barberoId === id && c.estado === "reservada" && c.fecha >= t).length;
    return `<div class="head"><div><div class="eyebrow">${esc(A.studio().nombre)}</div><h1>Barberos</h1></div><button type="button" class="btn btn-primary" data-bb="barbero-edit" data-id="">${ICON.mas}Nuevo barbero</button></div>
    <section class="panel"><div class="rows">${bs.length ? bs.map(b => `<button type="button" class="row st-fila st-socio st-clic" data-bb="barbero-edit" data-id="${esc(b.id)}">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(b.nombre))}</span>
        <span class="who"><b>${esc(b.nombre)}</b><small>${esc([b.disciplinas, horarioTexto(b.horario)].filter(Boolean).join(" · "))}</small></span>
        <span class="st-acc">${b.activo === false ? chip("Inactivo", "bad") : chip(`${proximas(b.id)} cita${proximas(b.id) === 1 ? "" : "s"} próxima${proximas(b.id) === 1 ? "" : "s"}`, proximas(b.id) ? "ok" : "neu")}</span></button>`).join("")
      : `<div class="empty"><b>Aún no hay barberos</b>Registra a cada barbero con los días y horas en que atiende: de ahí salen las horas libres.</div>`}</div></section>`;
  }
  function formBarbero(id) {
    const b = id ? barberos().find(x => x.id === id) : { nombre: "", disciplinas: "", telefono: "", correo: "", bio: "", activo: true, horario: { dias: [1, 2, 3, 4, 5, 6], desde: "10:00", hasta: "20:00", comidaDesde: "14:00", comidaHasta: "15:00" } };
    if (!b) return;
    const h = b.horario || { dias: [1, 2, 3, 4, 5, 6], desde: "10:00", hasta: "20:00", comidaDesde: "", comidaHasta: "" };
    capa(`<form class="modal st-modal st-modal-ancho" data-bb-form="barbero" role="dialog" aria-modal="true" aria-labelledby="bbBaT" novalidate>
      <div class="modal-h"><h2 id="bbBaT">${id ? esc(b.nombre) : "Nuevo barbero"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form st-dos">
        <div class="st-col">
          <div class="grid2"><label class="field" for="bbBaNom"><span>Nombre</span><input class="input" id="bbBaNom" maxlength="60" value="${esc(b.nombre)}" placeholder="Nombre y apellido"></label>
            <label class="field" for="bbBaEsp"><span>Especialidad</span><input class="input" id="bbBaEsp" maxlength="80" value="${esc(b.disciplinas || "")}" placeholder="Fade, barba, diseños"></label></div>
          <div class="grid2"><label class="field" for="bbBaTel"><span>WhatsApp</span><input class="input num" id="bbBaTel" maxlength="20" inputmode="tel" value="${esc(b.telefono || "")}" placeholder="10 dígitos"></label>
            <label class="field" for="bbBaMail"><span>Correo</span><input class="input" id="bbBaMail" type="email" maxlength="80" value="${esc(b.correo || "")}"></label></div>
          <label class="field" for="bbBaBio"><span>Notas</span><textarea class="input" id="bbBaBio" maxlength="300" rows="2">${esc(b.bio || "")}</textarea></label>
          <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="bbBaAct"><button type="button" data-st-seg="1" aria-pressed="${b.activo !== false}">Activo</button><button type="button" data-st-seg="0" aria-pressed="${b.activo === false}">Inactivo</button></span></div>
          <p class="err" id="bbBaErr" role="alert" hidden></p></div>
        <div class="st-col">
          <div class="field"><span>Días que atiende</span><div class="pick st-pick" id="bbBaDias">${ORDEN_DIAS.map(n => `<button type="button" data-st-toggle data-dia="${n}" aria-pressed="${(h.dias || []).includes(n)}">${DIAS[n]}</button>`).join("")}</div></div>
          <div class="grid2"><label class="field" for="bbBaDesde"><span>Entra</span><input class="input" id="bbBaDesde" type="time" step="900" value="${esc(h.desde)}"></label>
            <label class="field" for="bbBaHasta"><span>Sale</span><input class="input" id="bbBaHasta" type="time" step="900" value="${esc(h.hasta)}"></label></div>
          <div class="grid2"><label class="field" for="bbBaCd"><span>Comida desde</span><input class="input" id="bbBaCd" type="time" step="900" value="${esc(h.comidaDesde || "")}"></label>
            <label class="field" for="bbBaCh"><span>Comida hasta</span><input class="input" id="bbBaCh" type="time" step="900" value="${esc(h.comidaHasta || "")}"></label></div>
          <p class="note" style="margin:0">No se agendan citas en su hora de comida. Déjala vacía si no la tiene. Las horas libres salen de este horario, cada ${esc(A.studio().politica?.intervaloCita || 30)} minutos.</p>
        </div></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_maestros" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="bbBaId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Historial de un cliente (se muestra en su ficha) ================= */
  function historialSocio(socioId) {
    const cs = citas().filter(c => c.socioId === socioId).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 5);
    const gastado = citas().filter(c => c.socioId === socioId && c.pago && !c.pago.porDevolver).reduce((n, c) => n + Number(c.pago.monto), 0);
    return `<div class="field"><span>Últimas citas</span>${cs.length ? `<div class="st-mini">${cs.map(c => { const [t, k] = ESTADO[c.estado] || ["—", "neu"];
      return `<div class="st-mini-f"><span><b>${esc(c.servicio)}</b><small>${esc(fechaCorta(c.fecha))} · ${esc(h12(c.hora))} · ${esc(c.barbero)}</small></span>${chip(t, k)}</div>`; }).join("")}</div>
      ${gastado ? `<p class="note" style="margin:6px 0 0">Ha pagado ${dinero(gastado)} en total.</p>` : ""}` : `<p class="note" style="margin:0">Sin citas.</p>`}</div>`;
  }

  /* ================= Reportes (planes Plus y Portal) ================= */
  function reportes() {
    const actual = hoyB().slice(0, 7), meses = [0, -1, -2].map(n => addMonths(actual + "-01", n).slice(0, 7));
    if (!meses.includes(B.mes)) B.mes = actual;
    const nombre = m => new Date(m + "-15T12:00").toLocaleDateString("es-MX", { month: "long", year: "numeric" }).replace(/^./, x => x.toUpperCase());
    const t = hoyB(), del = citas().filter(c => c.fecha.slice(0, 7) === B.mes && c.fecha <= t);
    const atendidas = del.filter(c => c.estado === "atendida"), faltas = del.filter(c => c.estado === "falto"), canceladas = del.filter(c => c.estado === "cancelada");
    const pagadas = del.filter(c => c.pago && !c.pago.porDevolver);
    const ingreso = pagadas.reduce((n, c) => n + Number(c.pago.monto), 0);
    const porBarbero = {}, porServicio = {}, porMetodo = {};
    for (const c of del.filter(x => x.estado === "atendida" || (x.pago && !x.pago.porDevolver))) {
      const b = porBarbero[c.barberoId] ||= { nombre: c.barbero, citas: 0, ingreso: 0 }; b.citas++; b.ingreso += c.pago && !c.pago.porDevolver ? Number(c.pago.monto) : 0;
      const s = porServicio[c.servicioId] ||= { nombre: c.servicio, citas: 0, ingreso: 0 }; s.citas++; s.ingreso += c.pago && !c.pago.porDevolver ? Number(c.pago.monto) : 0;
    }
    for (const c of pagadas) porMetodo[c.pago.metodo] = (porMetodo[c.pago.metodo] || 0) + Number(c.pago.monto);
    const listaBarberos = Object.values(porBarbero).sort((a, b) => b.ingreso - a.ingreso || b.citas - a.citas), maxB = Math.max(1, ...listaBarberos.map(x => x.ingreso));
    const listaServicios = Object.values(porServicio).sort((a, b) => b.citas - a.citas).slice(0, 6), maxS = Math.max(1, ...listaServicios.map(x => x.citas));
    const base = atendidas.length + faltas.length;
    const fila = (n, sub, p, txt) => `<div class="row st-fila st-rep"><span class="who"><b>${esc(n)}</b><small>${esc(sub)}</small></span><span class="st-medidor" role="img" aria-label="${esc(txt)}"><i style="transform:scaleX(${p})"></i><b class="num">${esc(txt)}</b></span></div>`;
    return `<div class="head"><div><div class="eyebrow">Plan ${esc(A.plan?.().nombre || "")}</div><h1>Reportes</h1></div>
      <span class="seg" role="group" aria-label="Mes">${meses.slice().reverse().map(m => `<button type="button" data-bb="mes" data-m="${m}" aria-pressed="${m === B.mes}">${esc(nombre(m).split(" ")[0])}</button>`).join("")}</span></div>
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Ingresos</span><b class="num">${dinero(ingreso)}</b><small>${pagadas.length} cita${pagadas.length === 1 ? "" : "s"} cobrada${pagadas.length === 1 ? "" : "s"}</small></div>
      <div class="panel kpi"><span>Citas atendidas</span><b class="num">${atendidas.length}</b><small>${base ? `${Math.round(atendidas.length / base * 100)}% de asistencia` : "sin citas aún"}</small></div>
      <div class="panel kpi"><span>Ticket promedio</span><b class="num">${pagadas.length ? dinero(ingreso / pagadas.length) : "—"}</b><small>por cita cobrada</small></div>
      <div class="panel kpi"><span>Faltas y cancelaciones</span><b class="num">${faltas.length + canceladas.length}</b><small>${faltas.length} falta${faltas.length === 1 ? "" : "s"} · ${canceladas.length} cancelada${canceladas.length === 1 ? "" : "s"}</small></div>
    </div>
    <section class="panel"><div class="panel-h"><h2>Por barbero · ${esc(nombre(B.mes))}</h2></div><div class="rows">${listaBarberos.length ? listaBarberos.map(b => fila(b.nombre, `${b.citas} cita${b.citas === 1 ? "" : "s"}`, b.ingreso / maxB, dinero(b.ingreso))).join("") : `<div class="empty"><b>Sin citas atendidas</b>Cuando atiendas y cobres citas, aquí verás cuánto deja cada barbero.</div>`}</div></section>
    <section class="panel"><div class="panel-h"><h2>Servicios más pedidos</h2></div><div class="rows">${listaServicios.length ? listaServicios.map(s => fila(s.nombre, dinero(s.ingreso), s.citas / maxS, `${s.citas}`)).join("") : `<div class="empty"><b>Sin servicios en este mes</b></div>`}</div></section>
    <section class="panel"><div class="panel-h"><h2>Cómo te pagan</h2></div><div class="rows">${Object.keys(porMetodo).length ? Object.entries(porMetodo).sort((a, b) => b[1] - a[1]).map(([k, v]) => fila(METODOS[k] || k, `${pagadas.filter(c => c.pago.metodo === k).length} cobro${pagadas.filter(c => c.pago.metodo === k).length === 1 ? "" : "s"}`, v / Math.max(1, ingreso), dinero(v))).join("") : `<div class="empty"><b>Sin cobros en este mes</b></div>`}</div></section>`;
  }

  /* ================= eventos ================= */
  document.addEventListener("click", e => {
    const b = e.target.closest("button[data-bb]"); if (!b || !S.usuario) return;
    const ds = b.dataset, id = ds.id;
    switch (ds.bb) {
      case "dia": B.dia = ds.f; return render();
      case "barbero": B.barbero = id || ""; return render();
      case "mes": B.mes = ds.m; return render();
      case "nueva": return formCita({ socioId: ds.socio || "" });
      case "mover": return formCita({ mover: id });
      case "cobrar": return formCobro(id);
      case "servicio": return formServicio(id);
      case "barbero-edit": return formBarbero(id);
      case "cli-modo": {
        b.parentElement.querySelectorAll("[data-st-seg]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        document.getElementById("bbCliExiste").hidden = ds.stSeg === "nuevo"; document.getElementById("bbCliNuevo").hidden = ds.stSeg !== "nuevo";
        return;
      }
      case "hora": {
        b.parentElement.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        document.getElementById("bbHora").value = ds.h; document.getElementById("bbCiOk").disabled = false; return;
      }
      case "estado": return A.hacer(() => A.enviar("POST", `/studio/citas/${encodeURIComponent(id)}/estado`, { estado: ds.estado }, "Guardando…"));
      case "devuelto": return A.hacer(() => A.enviar("POST", `/studio/citas/${encodeURIComponent(id)}/devuelto`, {}, "Guardando…"), "Devolución registrada");
      case "cancelar": {
        const c = citas().find(x => x.id === id); if (!c) return;
        return confirmarSeguro({ titulo: "Cancelar cita", peligro: true, ok: "Cancelar cita", cancelar: "Atrás",
          html: `<p style="margin:0"><b>${esc(c.socio)}</b> · ${esc(c.servicio)} · ${esc(fechaCorta(c.fecha))} ${esc(h12(c.hora))}.${c.pago ? ` Ya pagó ${dinero(c.pago.monto)}: quedará anotado como pago por devolver.` : " La hora queda libre para otro cliente."}</p>` },
        async () => { await A.enviar("POST", `/studio/citas/${encodeURIComponent(id)}/cancelar`, {}, "Cancelando…"); cerrarCapa(); toast("Cita cancelada"); render(); });
      }
      case "anular": return confirmarSeguro({ titulo: "Anular cobro", peligro: true, ok: "Anular cobro", cancelar: "Atrás", campoMotivo: "Motivo",
        html: `<p style="margin:0 0 10px">La cita queda otra vez por cobrar y el cobro anotado se guarda en su historial.</p>` },
      async motivo => { await A.enviar("POST", `/studio/citas/${encodeURIComponent(id)}/pago/anular`, { motivo }, "Anulando…"); cerrarCapa(); toast("Cobro anulado"); render(); });
    }
  });
  document.addEventListener("change", e => { if (e.target.matches?.("[data-bb-cambio]")) cargarHoras(); });
  document.addEventListener("input", e => {
    if (e.target.id !== "bbCliBusca") return;
    const q = norm(e.target.value), sel = document.getElementById("bbCli");
    let primero = null;
    for (const o of sel.options) { o.hidden = !!q && !o.dataset.q.includes(q); if (!o.hidden && !primero) primero = o; }
    if (sel.selectedOptions[0]?.hidden || !sel.value) sel.value = primero?.value || "";
  });

  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-bb-form]"); if (!f) return;
    e.preventDefault();
    const err = f.querySelector(".err"); if (err) err.hidden = true;
    const tipo = f.dataset.bbForm, id = v => val(v) || null;
    if (tipo === "cita") {
      const mover = val("#bbMover"), hora = val("#bbHora");
      if (!hora) { err.textContent = "Elige una hora libre."; err.hidden = false; return; }
      if (mover) return A.hacer(() => A.enviar("POST", `/studio/citas/${encodeURIComponent(mover)}/mover`, { fecha: val("#bbFecha"), hora, barberoId: val("#bbBarb") }, "Moviendo…"), "Cita movida", err);
      const nuevo = segValor("#bbCliModo") === "nuevo", cuerpo = { servicioId: val("#bbServ"), barberoId: val("#bbBarb"), fecha: val("#bbFecha"), hora, nota: val("#bbNota") };
      if (nuevo) cuerpo.nuevoCliente = { nombre: val("#bbNomNuevo"), telefono: val("#bbTelNuevo") };
      else { cuerpo.socioId = val("#bbCli"); if (!cuerpo.socioId) { err.textContent = "Elige al cliente."; err.hidden = false; return; } }
      B.dia = cuerpo.fecha;
      return A.hacer(() => A.enviar("POST", "/studio/citas", cuerpo, "Agendando…").then(r => { toast(`Cita agendada con ${r.data.barbero} a las ${h12(r.data.hora)}`); return r; }), null, err);
    }
    if (tipo === "cobro") return A.hacer(() => A.enviar("POST", `/studio/citas/${encodeURIComponent(val("#bbCoId"))}/cobrar`, { metodo: segValor("#bbCoMet"), monto: val("#bbCoMonto"), referencia: val("#bbCoRef") }, "Cobrando…"), "Cobro registrado", err);
    if (tipo === "servicio") {
      const sid = id("#bbSvId") || nuevoId("srv");
      const data = { nombre: val("#bbSvNom"), duracion: val("#bbSvDur"), precio: val("#bbSvPre"), descripcion: val("#bbSvDesc"), activo: segValor("#bbSvAct") !== "0" };
      return A.hacer(() => A.enviar("PUT", `/studio/doc/st_servicios/${encodeURIComponent(sid)}`, { data }, "Guardando…"), "Servicio guardado", err);
    }
    if (tipo === "barbero") {
      const bid = id("#bbBaId") || nuevoId("bar");
      const data = { nombre: val("#bbBaNom"), disciplinas: val("#bbBaEsp"), telefono: val("#bbBaTel"), correo: val("#bbBaMail"), bio: val("#bbBaBio"), activo: segValor("#bbBaAct") !== "0",
        horario: { dias: [...document.querySelectorAll("#bbBaDias [aria-pressed=true]")].map(x => Number(x.dataset.dia)), desde: val("#bbBaDesde"), hasta: val("#bbBaHasta"), comidaDesde: val("#bbBaCd"), comidaHasta: val("#bbBaCh") } };
      return A.hacer(() => A.enviar("PUT", `/studio/doc/st_maestros/${encodeURIComponent(bid)}`, { data }, "Guardando…"), "Barbero guardado", err);
    }
  });

  window.StudioBarberia = { agenda, servicios: servicioVista, barberos: barberosVista, reportes, historialSocio, horarioTexto, nuevaCita: socioId => formCita({ socioId }) };
})();
