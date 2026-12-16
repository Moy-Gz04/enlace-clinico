/* =====================================================================
   Studio (pilates, cycling, box…): apartado propio en studio.html, como Menü.
   - Cuenta "studio": su panel con Agenda, Clases, Maestros, Socios, Paquetes y Mi studio.
   - Admin de Assistant: entra con el botón "Ir a Studio"; registra los studios,
     crea sus cuentas y puede abrir el panel de cualquiera.
   Los datos vienen de /api/studio/*; el servidor decide cupo, saldo y política.
   Usa las utilidades de app.js ($, esc, Store, S, capa, toast, ICON…).
   ===================================================================== */
(() => {
  const esStudio = () => S.usuario?.rol === "studio";
  const ST = { id: "", datos: null, firma: "", de: "", lista: null, firmaLista: "", dia: "", busca: "", pag: 0 };
  const DIAS_L = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const GIROS = { pilates: "Pilates", cycling: "Cycling", box: "Box", yoga: "Yoga", funcional: "Funcional", barre: "Barre", otro: "Otro" };
  const METODOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
  const OCUPA = ["reservada", "asistio", "falto"];
  const POR_PAGINA = 10;
  const irA = sub => `data-v="st_${sub}"`;

  Object.assign(ICON, {
    st_agenda: ICON.agenda,
    st_clases: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 12h2M19 12h2"/>'),
    st_maestros: svg('<circle cx="9" cy="7" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 4l1.2 2.4L20 7l-2 1.9.5 2.6L16 10.3l-2.5 1.2"/>'),
    st_socios: ICON.pacientes,
    st_paquetes: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    st_studio: svg('<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>'),
    studios: svg('<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>'),
  });

  const idActual = () => esStudio() ? S.usuario.studioId : ST.id;
  const conStudio = ruta => esAdmin() ? `${ruta}${ruta.includes("?") ? "&" : "?"}studio=${encodeURIComponent(ST.id)}` : ruta;
  const D = () => ST.datos;
  const studio = () => D()?.studio || {};
  const hoyST = () => D()?.hoy || hoy();
  const claseDe = id => D().clases.find(c => c.id === id);
  const socioDe = id => D().socios.find(s => s.id === id);
  const maestroDe = id => (D().maestros || []).find(m => m.id === id);
  const clasesDe = maestroId => D().clases.filter(c => c.maestroId === maestroId);
  const politica = () => ({ horasCancelar: 12, diasAnticipacion: 14, ...(studio().politica || {}) });
  const minutosPara = (fecha, hora) => Math.round((fromYmd(fecha) - fromYmd(hoy())) / 864e5) * 1440 + minutos(hora) - (new Date().getHours() * 60 + new Date().getMinutes());
  const empezo = (fecha, hora) => minutosPara(fecha, hora) <= 0;
  const diasTexto = dias => [1, 2, 3, 4, 5, 6, 0].filter(n => (dias || []).includes(n)).map(n => DIAS[n]).join(", ");
  const saldoTexto = s => s.saldo?.ilimitado ? "Ilimitado" : s.saldo?.clases ? `${s.saldo.clases} clase${s.saldo.clases === 1 ? "" : "s"}` : "Sin paquete";
  const saldoChip = s => { const c = s.saldo?.ilimitado || s.saldo?.clases > 1 ? "ok" : s.saldo?.clases === 1 ? "warn" : "neu"; return `<span class="chip ${c}">${esc(saldoTexto(s))}</span>`; };
  const ESTADO = { reservada: ["Reservada", "neu"], asistio: ["Llegó", "ok"], falto: ["Faltó", "bad"], cancelada: ["Cancelada", "neu"], tarde: ["Canceló tarde", "warn"] };
  const chipReserva = r => { const [t, c] = ESTADO[r.estado] || ["—", "neu"]; return `<span class="chip ${c}">${t}</span>`; };

  /* ---------- datos ---------- */
  async function cargar() {
    const id = idActual(); if (!id) return false;
    const j = await Store.api("GET", conStudio("/studio/estado"), undefined, { silencioso: true });
    const firma = JSON.stringify(j), cambio = firma !== ST.firma || ST.de !== id;
    ST.datos = j; ST.firma = firma; ST.de = id;
    return cambio;
  }
  async function cargarLista() {
    const j = await Store.api("GET", "/studio/lista", undefined, { silencioso: true });
    const firma = JSON.stringify(j), cambio = firma !== ST.firmaLista;
    ST.lista = j.studios; ST.firmaLista = firma;
    return cambio;
  }
  /* Recarga en segundo plano y repinta solo si algo cambió. Sin "forzar", no pide más de una vez cada 2 s. */
  const enVuelo = {};
  function refrescar(fn, forzar = false) {
    const k = fn === cargarLista ? "lista" : "datos";
    if (enVuelo[k] || (!forzar && Date.now() - (ST.ultima || 0) < 2000)) return;
    enVuelo[k] = true; ST.ultima = Date.now();
    fn().then(c => { enVuelo[k] = false; if (c && S.usuario && !$("#ov") && !ocupadoEscribiendo) render(); })
      .catch(e => { enVuelo[k] = false; toast(e.message); });
  }
  async function enviar(metodo, ruta, cuerpo, texto) {
    const j = await Store.api(metodo, conStudio(ruta), cuerpo, { texto });
    await cargar();
    if (esAdmin()) await cargarLista().catch(() => {});
    return j;
  }
  /* Ejecuta, avisa y repinta; si el servidor rechaza, deja la ventana abierta con el mensaje */
  async function hacer(fn, ok, errEl) {
    try { const r = await fn(); if (ok) toast(ok); cerrarCapa(); render(); return r; }
    catch (e) { if (errEl) { errEl.textContent = e.message; errEl.hidden = false; } else toast(e.message); return false; }
  }

  /* ---------- navegación ----------
     El personal ve las secciones de su studio. El admin ve "Studios" y, si abrió uno, sus secciones debajo. */
  const SECCIONES = [["st_agenda", "Agenda"], ["st_clases", "Clases"], ["st_maestros", "Maestros"], ["st_socios", "Socios"], ["st_paquetes", "Paquetes"]];
  const abierto = () => esAdmin() && ST.id && S.vista !== "studios";
  function nav() {
    if (esStudio()) return [...SECCIONES, ["st_studio", "Mi studio"], ["cuenta", "Mi cuenta"]];
    return abierto() ? [["studios", "Studios"], ...SECCIONES, ["st_studio", "Datos"]] : [["studios", "Studios"]];
  }
  const principales = () => esStudio() ? ["st_agenda", "st_clases", "st_socios", "st_paquetes"] : abierto() ? ["studios", "st_agenda", "st_clases", "st_socios"] : ["studios"];

  function vista(k) {
    if (esAdmin() && (k === "studios" || !ST.id)) return vistaLista();
    if (k === "cuenta") return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre || "Studio")}</div><h1>Mi cuenta</h1></div></div>${pintarCambio(false)}`;
    if (!D() || ST.de !== idActual()) { refrescar(cargar, true); return cargaMedica(); }
    refrescar(cargar);
    const html = ({ agenda: vAgenda, clases: vClases, maestros: vMaestros, socios: vSocios, paquetes: vPaquetes, studio: vStudio }[k.replace(/^st_/, "")] || vAgenda)();
    if (!esAdmin()) return html;
    const s = studio();
    return `<div class="st-barra"><button type="button" class="btn btn-sm" data-st-salir>Todos los studios</button><b>${esc(s.nombre)}</b>${s.estado === "pausada" ? `<span class="chip bad">Pausado</span>` : ""}</div>${html}`;
  }

  /* ================= Agenda ================= */
  function sesionesDel(f) {
    const dia = fromYmd(f).getDay();
    return D().clases.filter(c => (c.dias || []).includes(dia) && (c.activa !== false || D().reservas.some(r => r.claseId === c.id && r.fecha === f)))
      .sort((a, b) => a.hora.localeCompare(b.hora))
      .map(c => {
        const rs = D().reservas.filter(r => r.claseId === c.id && r.fecha === f);
        return { clase: c, fecha: f, cancelada: (c.canceladas || []).find(x => x.fecha === f), activas: rs.filter(r => OCUPA.includes(r.estado)).sort((a, b) => a.socio.localeCompare(b.socio)), bajas: rs.filter(r => !OCUPA.includes(r.estado)) };
      });
  }
  function vAgenda() {
    const t = hoyST();
    if (!ST.dia || ST.dia < addDays(t, -2) || ST.dia > addDays(t, 13)) ST.dia = t;
    const dias = Array.from({ length: 10 }, (_, i) => addDays(t, i - 2));
    const ses = sesionesDel(ST.dia), vivas = ses.filter(s => !s.cancelada);
    const reservas = vivas.reduce((n, s) => n + s.activas.length, 0), cupo = vivas.reduce((n, s) => n + s.clase.cupo, 0);
    const llegaron = vivas.reduce((n, s) => n + s.activas.filter(r => r.estado === "asistio").length, 0);
    return `
    <div class="head"><div><div class="eyebrow">${esc(fechaLarga(ST.dia))}</div><h1>Agenda</h1></div>
      <form class="st-checkin" data-st-form="checkin" novalidate><label class="field" for="stCodigo"><span>Llegada</span><input class="input mono" id="stCodigo" maxlength="80" autocomplete="off" spellcheck="false" placeholder="Folio o QR"></label><button type="submit" class="btn btn-primary">Registrar</button></form></div>
    <div class="days st-dias">${dias.map(f => { const fd = fromYmd(f); return `<button type="button" data-st-dia="${f}" aria-pressed="${f === ST.dia}" aria-label="${esc(fechaLarga(f))}"><small>${DIAS[fd.getDay()]}</small><b class="num">${fd.getDate()}</b><small>${f === t ? "Hoy" : esc(fd.toLocaleDateString("es-MX", { month: "short" }))}</small></button>`; }).join("")}</div>
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Clases</span><b class="num">${vivas.length}</b><small>${ses.length - vivas.length ? `${ses.length - vivas.length} cancelada${ses.length - vivas.length > 1 ? "s" : ""}` : "en el día"}</small></div>
      <div class="panel kpi"><span>Reservas</span><b class="num">${reservas}</b><small>de ${cupo} lugares</small></div>
      <div class="panel kpi"><span>Libres</span><b class="num">${Math.max(0, cupo - reservas)}</b><small>lugares</small></div>
      <div class="panel kpi"><span>Llegaron</span><b class="num">${llegaron}</b><small>${ST.dia > t ? "aún no empieza" : `de ${reservas}`}</small></div>
    </div>
    <div class="st-sesiones">${ses.length ? ses.map(tarjetaSesion).join("") : `<div class="panel empty"><b>Sin clases este día</b><button type="button" class="btn" ${irA("clases")}>Ver horario</button></div>`}</div>`;
  }
  function tarjetaSesion(s) {
    const c = s.clase, lleno = s.activas.length >= c.cupo, paso = empezo(s.fecha, c.hora), t = hoyST();
    const fila = r => `<div class="row st-res">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(r.socio))}</span>
        <span class="who"><b>${esc(r.socio)}</b><small><span class="mono">${esc(r.folio)}</span>${r.via === "whatsapp" ? " · WhatsApp" : ""}</small></span>
        <span class="st-acc">${chipReserva(r)}${r.estado === "reservada" && s.fecha <= t ? `<button type="button" class="btn btn-sm btn-primary" data-st-asis="asistio" data-id="${esc(r.id)}">Llegó</button><button type="button" class="btn btn-sm" data-st-asis="falto" data-id="${esc(r.id)}">Faltó</button>` : ""}${r.estado === "reservada" && !paso ? `<button type="button" class="btn btn-sm" data-st-cancelar="${esc(r.id)}">Cancelar</button>` : ""}${r.estado !== "reservada" && s.fecha <= t ? `<button type="button" class="btn btn-sm" data-st-asis="reservada" data-id="${esc(r.id)}">Deshacer</button>` : ""}</span>
      </div>`;
    return `<section class="panel st-sesion${s.cancelada ? " cancelada" : ""}">
      <div class="panel-h"><div class="st-ses-t"><b class="num">${esc(h12(c.hora))}</b><span><b>${esc(c.nombre)}</b><small>${esc([c.coach, c.sala, `${c.duracion} min`].filter(Boolean).join(" · "))}</small></span></div>
        <div class="st-acc">${s.cancelada ? `<span class="chip bad">Cancelada</span>` : `<span class="chip ${lleno ? "warn" : "ok"} num">${s.activas.length}/${c.cupo}</span>`}
          ${!s.cancelada && !paso && !lleno ? `<button type="button" class="btn btn-sm" data-st-agregar="${esc(c.id)}">${ICON.mas}Socio</button>` : ""}
          ${!s.cancelada && !paso ? `<button type="button" class="btn btn-sm btn-danger" data-st-cancelar-ses="${esc(c.id)}" aria-label="Cancelar clase" title="Cancelar clase">${ICON.cerrar}</button>` : ""}</div></div>
      ${s.cancelada ? `<p class="note st-motivo">${esc(s.cancelada.motivo)}</p>` : ""}
      ${s.activas.length ? `<div class="rows">${s.activas.map(fila).join("")}</div>` : s.cancelada ? "" : `<p class="note st-vacia">Sin reservas.</p>`}
      ${s.bajas.length ? `<p class="note st-bajas">${s.bajas.length} cancelación${s.bajas.length > 1 ? "es" : ""}: ${s.bajas.map(r => esc(r.socio.split(" ")[0]) + (r.estado === "tarde" ? " (tarde)" : "")).join(", ")}</p>` : ""}
    </section>`;
  }
  function agregarSocio(claseId) {
    const c = claseDe(claseId), f = ST.dia;
    const yaEstan = new Set(D().reservas.filter(r => r.claseId === c.id && r.fecha === f && OCUPA.includes(r.estado)).map(r => r.socioId));
    const candidatos = D().socios.filter(s => !yaEstan.has(s.id) && (s.saldo?.ilimitado || s.saldo?.clases > 0)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    capa(`<form class="modal flotante st-modal" data-st-form="agregar" role="dialog" aria-modal="true" aria-labelledby="stAgT" novalidate>
      <div class="modal-h"><div><h2 id="stAgT">${esc(c.nombre)} · ${esc(h12(c.hora))}</h2><small class="note">${esc(fechaLarga(f))}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b">${candidatos.length ? `<label class="field" for="stAgSocio"><span>Socio</span><select class="input" id="stAgSocio">${candidatos.map(s => `<option value="${esc(s.id)}">${esc(s.nombre)} · ${esc(saldoTexto(s))}</option>`).join("")}</select></label>`
        : `<div class="empty"><b>Nadie con clases disponibles</b>Vende un paquete desde Socios.</div>`}
        <p class="err" id="stAgErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${candidatos.length ? `<button type="submit" class="btn btn-primary">Reservar</button>` : `<button type="button" class="btn btn-primary" ${irA("socios")} data-cerrar>Ir a Socios</button>`}</div>
      <input type="hidden" id="stAgClase" value="${esc(c.id)}"></form>`);
  }
  function cancelarReserva(id) {
    const r = D().reservas.find(x => x.id === id); if (!r) return;
    const aTiempo = minutosPara(r.fecha, r.hora) >= politica().horasCancelar * 60;
    const ir = devolver => hacer(() => enviar("POST", `/studio/reservas/${encodeURIComponent(id)}/cancelar`, { devolver }, "Cancelando…"), devolver ? "Reserva cancelada; la clase regresó al paquete" : "Reserva cancelada; la clase se descontó");
    capa(`<div class="modal flotante confirma st-modal" role="alertdialog" aria-modal="true" aria-labelledby="stCaT">
      <div class="modal-h"><h2 id="stCaT">Cancelar reserva</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b"><p style="margin:0"><b>${esc(r.socio)}</b> · ${esc(r.clase)} ${esc(fechaCorta(r.fecha))} ${esc(h12(r.hora))}</p>
        ${aTiempo ? "" : `<p class="note" style="margin:8px 0 0">Faltan menos de ${politica().horasCancelar} h: por política la clase se descuenta.</p>`}</div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${aTiempo ? "" : `<button type="button" class="btn" id="stCaDesc">Descontar clase</button>`}<button type="button" class="btn btn-danger" id="stCaOk">${aTiempo ? "Cancelar reserva" : "Devolver clase"}</button></div></div>`);
    $("#stCaOk").addEventListener("click", () => ir(true));
    $("#stCaDesc")?.addEventListener("click", () => ir(false));
  }
  function cancelarSesion(claseId) {
    const c = claseDe(claseId), n = D().reservas.filter(r => r.claseId === c.id && r.fecha === ST.dia && r.estado === "reservada").length;
    confirmarSeguro({ titulo: `Cancelar ${c.nombre} · ${h12(c.hora)}`, peligro: true, ok: "Cancelar clase", cancelar: "Atrás", campoMotivo: "Motivo",
      html: `<p style="margin:0 0 10px">${esc(fechaLarga(ST.dia))}.${n ? ` Las ${n} reservas se cancelan y la clase regresa a cada paquete.` : ""}</p>` },
    async motivo => { await enviar("POST", "/studio/sesiones/cancelar", { claseId, fecha: ST.dia, motivo }, "Cancelando la clase…"); toast("Clase cancelada"); render(); });
  }

  /* ================= Clases ================= */
  function vClases() {
    const cs = [...D().clases].sort((a, b) => (a.activa === false) - (b.activa === false) || a.hora.localeCompare(b.hora) || a.nombre.localeCompare(b.nombre));
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>Clases</h1></div><button type="button" class="btn btn-primary" data-st-clase="">${ICON.mas}Nueva clase</button></div>
    <section class="panel"><div class="rows">${cs.length ? cs.map(c => `<button type="button" class="row st-fila" data-st-clase="${esc(c.id)}">
        <span class="when"><b class="num">${esc(h12(c.hora))}</b><small>${c.duracion} min</small></span>
        <span class="who"><b>${esc(c.nombre)}</b><small>${esc([diasTexto(c.dias), c.coach, c.sala].filter(Boolean).join(" · "))}</small></span>
        <span class="st-acc"><span class="chip neu num">Cupo ${c.cupo}</span>${c.activa === false ? `<span class="chip bad">Inactiva</span>` : ""}</span></button>`).join("")
      : `<div class="empty"><b>Aún no hay clases</b>Crea la primera para abrir reservas.</div>`}</div></section>`;
  }
  function formClase(id) {
    const c = id ? claseDe(id) : { nombre: "", maestroId: "", sala: "", dias: [1, 3, 5], hora: "07:00", duracion: 50, cupo: 10, activa: true };
    const opciones = (D().maestros || []).filter(m => m.activo !== false || m.id === c.maestroId).sort((a, b) => a.nombre.localeCompare(b.nombre));
    capa(`<form class="modal st-modal" data-st-form="clase" role="dialog" aria-modal="true" aria-labelledby="stClT" novalidate>
      <div class="modal-h"><h2 id="stClT">${id ? "Editar clase" : "Nueva clase"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <div class="grid2"><label class="field" for="stClNom"><span>Clase</span><input class="input" id="stClNom" maxlength="40" value="${esc(c.nombre)}" placeholder="Reformer"></label>
          <label class="field" for="stClMae"><span>Maestro</span><select class="input" id="stClMae"><option value="">Sin asignar</option>${opciones.map(m => `<option value="${esc(m.id)}" ${m.id === c.maestroId ? "selected" : ""}>${esc(m.nombre)}${m.activo === false ? " (inactivo)" : ""}</option>`).join("")}</select></label></div>
        ${opciones.length ? "" : `<p class="note" style="margin:-4px 0 0">Aún no hay maestros. Regístralos en <button type="button" class="btn btn-sm" ${irA("maestros")} data-cerrar>Maestros</button></p>`}
        <div class="field"><span>Días</span><div class="pick st-pick" id="stClDias">${[1, 2, 3, 4, 5, 6, 0].map(n => `<button type="button" data-st-toggle data-dia="${n}" aria-pressed="${(c.dias || []).includes(n)}">${DIAS[n]}</button>`).join("")}</div></div>
        <div class="grid3"><label class="field" for="stClHora"><span>Hora</span><input class="input" id="stClHora" type="time" step="300" value="${esc(c.hora)}"></label>
          <label class="field" for="stClDur"><span>Minutos</span><input class="input" id="stClDur" type="number" min="15" max="240" value="${esc(c.duracion)}"></label>
          <label class="field" for="stClCupo"><span>Cupo</span><input class="input" id="stClCupo" type="number" min="1" max="200" value="${esc(c.cupo)}"></label></div>
        <div class="grid2"><label class="field" for="stClSala"><span>Sala</span><input class="input" id="stClSala" maxlength="40" value="${esc(c.sala)}"></label>
          <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="stClAct"><button type="button" data-st-seg="1" aria-pressed="${c.activa !== false}">Activa</button><button type="button" data-st-seg="0" aria-pressed="${c.activa === false}">Inactiva</button></span></div></div>
        <p class="err" id="stClErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_clases" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stClId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Maestros ================= */
  function vMaestros() {
    const ms = [...(D().maestros || [])].sort((a, b) => (a.activo === false) - (b.activo === false) || a.nombre.localeCompare(b.nombre));
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>Maestros</h1></div><button type="button" class="btn btn-primary" data-st-maestro="">${ICON.mas}Nuevo maestro</button></div>
    <section class="panel"><div class="rows">${ms.length ? ms.map(m => {
        const cs = clasesDe(m.id).filter(c => c.activa !== false);
        return `<button type="button" class="row st-fila st-socio st-clic" data-st-maestro="${esc(m.id)}">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(m.nombre))}</span>
        <span class="who"><b>${esc(m.nombre)}</b><small>${esc([m.disciplinas, m.telefono].filter(Boolean).join(" · ") || "Sin datos de contacto")}</small></span>
        <span class="st-acc">${m.activo === false ? `<span class="chip bad">Inactivo</span>` : `<span class="chip ${cs.length ? "ok" : "neu"} num">${cs.length ? `${cs.length} clase${cs.length > 1 ? "s" : ""}` : "Sin clases"}</span>`}</span></button>`;
      }).join("")
      : `<div class="empty"><b>Aún no hay maestros</b>Regístralos para asignarles sus clases.</div>`}</div></section>`;
  }
  function formMaestro(id) {
    const m = id ? maestroDe(id) : { nombre: "", telefono: "", correo: "", disciplinas: "", bio: "", activo: true };
    const cs = id ? clasesDe(id).sort((a, b) => a.hora.localeCompare(b.hora)) : [];
    capa(`<form class="modal st-modal${id ? " st-modal-ancho" : ""}" data-st-form="maestro" role="dialog" aria-modal="true" aria-labelledby="stMaT" novalidate>
      <div class="modal-h"><h2 id="stMaT">${id ? esc(m.nombre) : "Nuevo maestro"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form${id ? " st-dos" : ""}">
        <div class="st-col">
          <div class="grid2"><label class="field" for="stMaNom"><span>Nombre</span><input class="input" id="stMaNom" maxlength="60" value="${esc(m.nombre)}" placeholder="Nombre y apellido"></label>
            <label class="field" for="stMaDis"><span>Disciplinas</span><input class="input" id="stMaDis" maxlength="80" value="${esc(m.disciplinas || "")}" placeholder="Reformer, Mat"></label></div>
          <div class="grid2"><label class="field" for="stMaTel"><span>WhatsApp</span><input class="input num" id="stMaTel" maxlength="20" inputmode="tel" value="${esc(m.telefono || "")}" placeholder="10 dígitos"></label>
            <label class="field" for="stMaMail"><span>Correo</span><input class="input" id="stMaMail" type="email" maxlength="80" value="${esc(m.correo || "")}"></label></div>
          <label class="field" for="stMaBio"><span>Notas</span><textarea class="input" id="stMaBio" maxlength="300" rows="2" placeholder="Certificaciones, experiencia…">${esc(m.bio || "")}</textarea></label>
          <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="stMaAct"><button type="button" data-st-seg="1" aria-pressed="${m.activo !== false}">Activo</button><button type="button" data-st-seg="0" aria-pressed="${m.activo === false}">Inactivo</button></span></div>
          <p class="err" id="stMaErr" role="alert" hidden></p></div>
        ${id ? `<div class="st-col"><div class="field"><span>Su horario</span>${cs.length ? `<div class="st-mini">${cs.map(c => `<div class="st-mini-f"><span><b>${esc(c.nombre)}</b><small>${esc(diasTexto(c.dias))} · ${esc(h12(c.hora))}${c.sala ? ` · ${esc(c.sala)}` : ""}</small></span>${c.activa === false ? `<span class="chip bad">Inactiva</span>` : `<span class="chip neu num">Cupo ${c.cupo}</span>`}</div>`).join("")}</div>` : `<p class="note" style="margin:0">Aún no da clases. Asígnaselas desde Clases.</p>`}</div></div>` : ""}</div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_maestros" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stMaId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Socios ================= */
  function vSocios() {
    const b = norm(ST.busca), todos = [...D().socios].sort((a, c) => a.nombre.localeCompare(c.nombre));
    const lista = b ? todos.filter(s => norm(s.nombre).includes(b) || (s.telefono || "").includes(b.replace(/\D/g, "") || "~")) : todos;
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA)); ST.pag = Math.min(ST.pag, paginas - 1);
    const pagina = lista.slice(ST.pag * POR_PAGINA, (ST.pag + 1) * POR_PAGINA);
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>Socios</h1></div>
      <div class="st-acc"><label class="field st-busca" for="stBusca"><input class="input" id="stBusca" aria-label="Buscar socio" data-st-form="busca" type="search" maxlength="40" value="${esc(ST.busca)}" placeholder="Buscar socio"></label><button type="button" class="btn btn-primary" data-st-socio="">${ICON.mas}Nuevo socio</button></div></div>
    <section class="panel"><div class="rows">${pagina.length ? pagina.map(s => `<div class="row st-fila st-socio">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(s.nombre))}</span>
        <span class="who"><b>${esc(s.nombre)}</b><small><span class="num">${esc(s.telefono || "sin teléfono")}</span>${s.saldo?.vence ? ` · vence ${esc(fechaCorta(s.saldo.vence))}` : ""}${s.via === "whatsapp" ? " · llegó por WhatsApp" : ""}</small></span>
        <span class="st-acc">${saldoChip(s)}<button type="button" class="btn btn-sm" data-st-vender="${esc(s.id)}">Vender paquete</button><button type="button" class="btn btn-sm" data-st-socio="${esc(s.id)}">Ver</button></span></div>`).join("")
      : `<div class="empty"><b>${b ? "Sin resultados" : "Aún no hay socios"}</b>${b ? "Prueba con otro nombre o teléfono." : "Registra al primero o espera a que escriban por WhatsApp."}</div>`}</div>
      ${paginas > 1 ? `<div class="st-pag"><button type="button" class="btn btn-sm" data-st-pag="-1" ${ST.pag ? "" : "disabled"}>Anterior</button><span class="note num">${ST.pag + 1} de ${paginas}</span><button type="button" class="btn btn-sm" data-st-pag="1" ${ST.pag < paginas - 1 ? "" : "disabled"}>Siguiente</button></div>` : ""}</section>`;
  }
  function formSocio(id) {
    const s = id ? socioDe(id) : { nombre: "", telefono: "", correo: "", notas: "" };
    const compras = id ? D().compras.filter(c => c.socioId === id).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3) : [];
    const ultimas = id ? D().reservas.filter(r => r.socioId === id).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 4) : [];
    capa(`<form class="modal st-modal st-modal-ancho" data-st-form="socio" role="dialog" aria-modal="true" aria-labelledby="stSoT" novalidate>
      <div class="modal-h"><h2 id="stSoT">${id ? esc(s.nombre) : "Nuevo socio"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form${id ? " st-dos" : ""}">
        <div class="st-col">
          <label class="field" for="stSoNom"><span>Nombre</span><input class="input" id="stSoNom" maxlength="90" value="${esc(s.nombre)}" placeholder="Nombre y apellidos"></label>
          <div class="grid2"><label class="field" for="stSoTel"><span>WhatsApp</span><input class="input num" id="stSoTel" maxlength="20" inputmode="tel" value="${esc(s.telefono || "")}" placeholder="10 dígitos"></label>
            <label class="field" for="stSoMail"><span>Correo</span><input class="input" id="stSoMail" type="email" maxlength="80" value="${esc(s.correo || "")}"></label></div>
          <label class="field" for="stSoNotas"><span>Notas</span><textarea class="input" id="stSoNotas" maxlength="400" rows="2" placeholder="Lesiones, preferencias…">${esc(s.notas || "")}</textarea></label>
          <p class="err" id="stSoErr" role="alert" hidden></p></div>
        ${id ? `<div class="st-col">
          <div class="field"><span>Paquetes</span>${compras.length ? `<div class="st-mini">${compras.map(c => `<div class="st-mini-f${c.anulada ? " anulada" : ""}"><span><b>${esc(c.nombre)}</b><small>${c.anulada ? "Anulada" : c.clases ? `${c.restantes} de ${c.clases} · vence ${esc(fechaCorta(c.vence))}` : `Ilimitado · vence ${esc(fechaCorta(c.vence))}`}</small></span><span class="num">${dinero(c.precio)}</span>${c.anulada ? "" : `<button type="button" class="btn btn-sm" data-st-anular="${esc(c.id)}">Anular</button>`}</div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin compras.</p>`}</div>
          <div class="field"><span>Últimas clases</span>${ultimas.length ? `<div class="st-mini">${ultimas.map(r => `<div class="st-mini-f"><span><b>${esc(r.clase)}</b><small>${esc(fechaCorta(r.fecha))} · ${esc(h12(r.hora))}</small></span>${chipReserva(r)}</div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin reservas.</p>`}</div>
        </div>` : ""}</div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_socios" data-id="${esc(id)}">Eliminar</button><button type="button" class="btn" data-st-vender="${esc(id)}">Vender paquete</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stSoId" value="${esc(id || "")}"></form>`, { fijo: true });
  }
  function formVenta(socioId) {
    const s = socioDe(socioId), ps = D().paquetes.filter(p => p.activo !== false).sort((a, b) => a.precio - b.precio);
    if (!ps.length) {
      toast("Primero crea un paquete.");
      S.vista = "st_paquetes";
      return render();
    }
    capa(`<form class="modal flotante st-modal" data-st-form="venta" role="dialog" aria-modal="true" aria-labelledby="stVeT" novalidate>
      <div class="modal-h"><div><h2 id="stVeT">Vender paquete</h2><small class="note">${esc(s.nombre)}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <label class="field" for="stVePaq"><span>Paquete</span><select class="input" id="stVePaq">${ps.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)} · ${dinero(p.precio)}</option>`).join("")}</select></label>
        <div class="field"><span>Forma de pago</span><span class="seg" role="group" aria-label="Forma de pago" id="stVeMet">${Object.entries(METODOS).map(([k, t], i) => `<button type="button" data-st-seg="${k}" aria-pressed="${i === 0}">${t}</button>`).join("")}</span></div>
        <div class="grid2"><label class="field" for="stVeIni"><span>Inicia</span><input class="input" id="stVeIni" type="date" value="${esc(hoyST())}"></label>
          <label class="field" for="stVeRef"><span>Referencia</span><input class="input" id="stVeRef" maxlength="40" autocomplete="off" placeholder="Opcional"></label></div>
        <p class="err" id="stVeErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar venta</button></div>
      <input type="hidden" id="stVeSocio" value="${esc(socioId)}"></form>`, { fijo: true });
  }

  /* ================= Paquetes ================= */
  function vPaquetes() {
    const ps = [...D().paquetes].sort((a, b) => (a.activo === false) - (b.activo === false) || a.precio - b.precio);
    const vendidos = id => D().compras.filter(c => c.paqueteId === id && !c.anulada).length;
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>Paquetes</h1></div><button type="button" class="btn btn-primary" data-st-paquete="">${ICON.mas}Nuevo paquete</button></div>
    <section class="panel"><div class="rows">${ps.length ? ps.map(p => `<button type="button" class="row st-fila" data-st-paquete="${esc(p.id)}">
        <span class="when"><b class="num">${dinero(p.precio)}</b><small>${p.vigenciaDias} días</small></span>
        <span class="who"><b>${esc(p.nombre)}</b><small>${p.clases ? `${p.clases} clase${p.clases > 1 ? "s" : ""}` : "Clases ilimitadas"} · ${vendidos(p.id)} vendido${vendidos(p.id) === 1 ? "" : "s"}</small></span>
        <span class="st-acc">${p.activo === false ? `<span class="chip bad">Inactivo</span>` : `<span class="chip ok">A la venta</span>`}</span></button>`).join("")
      : `<div class="empty"><b>Aún no hay paquetes</b>Sin paquetes no se pueden vender clases.</div>`}</div></section>`;
  }
  function formPaquete(id) {
    const p = id ? D().paquetes.find(x => x.id === id) : { nombre: "", clases: 10, vigenciaDias: 30, precio: "", activo: true };
    const ilim = !p.clases;
    capa(`<form class="modal flotante st-modal" data-st-form="paquete" role="dialog" aria-modal="true" aria-labelledby="stPaT" novalidate>
      <div class="modal-h"><h2 id="stPaT">${id ? "Editar paquete" : "Nuevo paquete"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <label class="field" for="stPaNom"><span>Nombre</span><input class="input" id="stPaNom" maxlength="40" value="${esc(p.nombre)}" placeholder="10 clases"></label>
        <div class="field"><span>Clases</span><span class="seg" role="group" aria-label="Tipo de paquete" id="stPaTipo"><button type="button" data-st-seg="n" aria-pressed="${!ilim}">Número de clases</button><button type="button" data-st-seg="ilim" aria-pressed="${ilim}">Ilimitado</button></span></div>
        <div class="grid3"><label class="field" for="stPaCls" ${ilim ? "hidden" : ""}><span>Clases</span><input class="input" id="stPaCls" type="number" min="1" max="500" value="${esc(p.clases || 10)}"></label>
          <label class="field" for="stPaVig"><span>Vigencia (días)</span><input class="input" id="stPaVig" type="number" min="1" max="365" value="${esc(p.vigenciaDias)}"></label>
          <label class="field" for="stPaPre"><span>Precio</span><input class="input" id="stPaPre" type="number" min="0" step="1" value="${esc(p.precio)}"></label></div>
        <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="stPaAct"><button type="button" data-st-seg="1" aria-pressed="${p.activo !== false}">A la venta</button><button type="button" data-st-seg="0" aria-pressed="${p.activo === false}">Inactivo</button></span></div>
        <p class="err" id="stPaErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_paquetes" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stPaId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Mi studio ================= */
  function vStudio() {
    const s = studio(), pol = politica(), adm = esAdmin();
    return `<div class="head"><div><div class="eyebrow">${esc(GIROS[s.giro] || "Studio")}</div><h1>${esc(s.nombre)}</h1></div></div>
    <form class="panel panel-b st-form st-datos" data-st-form="studio" novalidate>
      ${adm ? `<div class="grid3"><label class="field" for="stStNom"><span>Nombre</span><input class="input" id="stStNom" maxlength="80" value="${esc(s.nombre)}"></label>
        <label class="field" for="stStGiro"><span>Giro</span><select class="input" id="stStGiro">${Object.entries(GIROS).map(([k, t]) => `<option value="${k}" ${s.giro === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="field" for="stStClave"><span>Línea de WhatsApp (clave)</span><input class="input mono" id="stStClave" maxlength="40" value="${esc(s.botClave || "")}" placeholder="ritmo"></label></div>` : ""}
      <div class="grid2"><label class="field" for="stStTel"><span>Teléfono</span><input class="input num" id="stStTel" maxlength="20" inputmode="tel" value="${esc(s.telefono || "")}"></label>
        <label class="field" for="stStDir"><span>Dirección</span><input class="input" id="stStDir" maxlength="160" value="${esc(s.direccion || "")}"></label></div>
      <label class="field" for="stStDesc"><span>Descripción</span><textarea class="input" id="stStDesc" maxlength="400" rows="2">${esc(s.descripcion || "")}</textarea></label>
      <div class="grid${adm ? "3" : "2"}"><label class="field" for="stStHoras"><span>Cancelar sin perder la clase (horas antes)</span><input class="input" id="stStHoras" type="number" min="0" max="72" value="${esc(pol.horasCancelar)}"></label>
        <label class="field" for="stStDias"><span>Reservar con anticipación (días)</span><input class="input" id="stStDias" type="number" min="1" max="60" value="${esc(pol.diasAnticipacion)}"></label>
        ${adm ? `<label class="field" for="stStCuota"><span>Cuota mensual</span><input class="input" id="stStCuota" type="number" min="0" value="${esc(s.cuota || 0)}"></label>` : ""}</div>
      ${adm ? "" : `<p class="note" style="margin:0">WhatsApp: ${s.botClave ? `<span class="chip ok">Conectado</span>` : `<span class="chip neu">Sin línea</span>`}</p>`}
      <p class="err" id="stStErr" role="alert" hidden></p>
      <div style="display:flex;justify-content:flex-end;gap:8px">${adm ? `<button type="button" class="btn ${s.estado === "pausada" ? "" : "btn-danger"}" data-st-pausar>${s.estado === "pausada" ? "Reactivar studio" : "Pausar studio"}</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
    </form>`;
  }

  /* ================= Admin: studios registrados ================= */
  function vistaLista() {
    if (!ST.lista) { refrescar(cargarLista, true); return cargaMedica(); }
    refrescar(cargarLista);
    const activos = ST.lista.filter(s => s.estado !== "pausada").length;
    return `<div class="head"><div><div class="eyebrow">${ST.lista.length ? `${activos} activo${activos === 1 ? "" : "s"} de ${ST.lista.length}` : "Administración"}</div><h1>Studios</h1></div><button type="button" class="btn btn-primary" data-st-nuevo>${ICON.mas}Registrar studio</button></div>
    <section class="panel"><div class="rows">${ST.lista.length ? ST.lista.map(s => `<div class="row st-fila st-socio">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(s.nombre))}</span>
        <span class="who"><b>${esc(s.nombre)}</b><small>${esc(GIROS[s.giro] || "Studio")} · ${s.maestros} maestro${s.maestros === 1 ? "" : "s"} · ${s.clases} clases · ${s.socios} socios · ${s.botClave ? `WhatsApp “${esc(s.botClave)}”` : "sin WhatsApp"}</small></span>
        <span class="st-acc"><span class="chip ${s.estado === "pausada" ? "bad" : "ok"}">${s.estado === "pausada" ? "Pausado" : "Activo"}</span><button type="button" class="btn btn-sm" data-st-cuentas="${esc(s.id)}">Cuentas (${s.cuentas.length})</button><button type="button" class="btn btn-sm btn-primary" data-st-abrir="${esc(s.id)}">Abrir</button></span></div>`).join("")
      : `<div class="empty"><b>Aún no hay studios</b>Registra el primero; después le creas su cuenta y ellos dan de alta a sus maestros y su horario.</div>`}</div></section>`;
  }
  function formNuevoStudio() {
    capa(`<form class="modal flotante st-modal" data-st-form="nuevoStudio" role="dialog" aria-modal="true" aria-labelledby="stNsT" novalidate>
      <div class="modal-h"><h2 id="stNsT">Registrar studio</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <div class="grid2"><label class="field" for="stNsNom"><span>Nombre</span><input class="input" id="stNsNom" maxlength="80" placeholder="Ritmo Studio"></label>
          <label class="field" for="stNsGiro"><span>Giro</span><select class="input" id="stNsGiro">${Object.entries(GIROS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label></div>
        <div class="grid2"><label class="field" for="stNsTel"><span>Teléfono</span><input class="input num" id="stNsTel" maxlength="20" inputmode="tel"></label>
          <label class="field" for="stNsCuota"><span>Cuota mensual</span><input class="input" id="stNsCuota" type="number" min="0" value="0"></label></div>
        <label class="field" for="stNsDir"><span>Dirección</span><input class="input" id="stNsDir" maxlength="160"></label>
        <label class="field" for="stNsClave"><span>Línea de WhatsApp (clave)</span><input class="input mono" id="stNsClave" maxlength="40" placeholder="Se llena al conectar su número"></label>
        <p class="err" id="stNsErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar</button></div></form>`, { fijo: true });
  }
  function formCuentas(id) {
    const s = ST.lista.find(x => x.id === id);
    capa(`<form class="modal flotante st-modal" data-st-form="cuenta" role="dialog" aria-modal="true" aria-labelledby="stCuT" novalidate>
      <div class="modal-h"><div><h2 id="stCuT">Cuentas</h2><small class="note">${esc(s.nombre)}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        ${s.cuentas.length ? `<div class="st-mini">${s.cuentas.map(c => `<div class="st-mini-f"><span><b class="mono">@${esc(c.usuario)}</b><small>${esc(c.nombre || "")}${c.debeCambiar ? " · contraseña temporal" : ""}</small></span><span class="chip ${c.activo ? "ok" : "bad"}">${c.activo ? "Activa" : "Desactivada"}</span><button type="button" class="btn btn-sm" data-st-reset="${esc(c.id)}">Nueva contraseña</button><button type="button" class="btn btn-sm" data-st-activo="${esc(c.id)}" data-on="${c.activo ? 0 : 1}">${c.activo ? "Desactivar" : "Activar"}</button></div>`).join("")}</div>` : ""}
        <div id="stCuCred"></div>
        <div class="grid2"><label class="field" for="stCuUser"><span>Usuario nuevo</span><input class="input mono" id="stCuUser" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="recepcion.ritmo"></label>
          <label class="field" for="stCuNom"><span>Nombre</span><input class="input" id="stCuNom" maxlength="80" placeholder="Recepción"></label></div>
        <label class="field" for="stCuPass"><span>Contraseña temporal</span><input class="input mono" id="stCuPass" maxlength="64" value="${esc(passwordTemporal())}"></label>
        <p class="err" id="stCuErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Crear cuenta</button></div>
      <input type="hidden" id="stCuStudio" value="${esc(id)}"></form>`, { fijo: true });
  }

  /* ================= eventos ================= */
  const val = id => $(id)?.value ?? "";
  const segValor = id => $(`${id} [aria-pressed="true"]`)?.dataset.stSeg;
  const errDe = form => form.querySelector(".err");
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }

  document.addEventListener("click", e => {
    if (!MODO_STUDIO || !S.usuario || !(esStudio() || esAdmin())) return;
    const b = e.target.closest("button"); if (!b) return;
    const ds = b.dataset;
    if ("stToggle" in ds) return b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    if (ds.stSeg !== undefined) {
      b.parentElement.querySelectorAll("[data-st-seg]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      if (b.parentElement.id === "stPaTipo") $("label[for=stPaCls]").hidden = ds.stSeg === "ilim";
      return;
    }
    if (ds.stDia) { ST.dia = ds.stDia; return render(); }
    if (ds.stPag) { ST.pag += Number(ds.stPag); return render(); }
    if ("stSalir" in ds) { ST.id = ""; ST.datos = null; ST.de = ""; S.vista = "studios"; return render(); }
    if (ds.stAbrir) { ST.id = ds.stAbrir; ST.dia = ""; ST.pag = 0; ST.busca = ""; S.vista = "st_agenda"; return render(); }
    if (ds.stMaestro !== undefined) return formMaestro(ds.stMaestro);
    if ("stNuevo" in ds) return formNuevoStudio();
    if (ds.stCuentas) return formCuentas(ds.stCuentas);
    if (ds.stAgregar) return agregarSocio(ds.stAgregar);
    if (ds.stCancelar) return cancelarReserva(ds.stCancelar);
    if (ds.stCancelarSes) return cancelarSesion(ds.stCancelarSes);
    if (ds.stAsis) return hacer(() => enviar("POST", `/studio/reservas/${encodeURIComponent(ds.id)}/asistencia`, { estado: ds.stAsis }, "Guardando…"));
    if (ds.stClase !== undefined) return formClase(ds.stClase);
    if (ds.stSocio !== undefined) return formSocio(ds.stSocio);
    if (ds.stVender) { cerrarCapa(); return formVenta(ds.stVender); }
    if (ds.stPaquete !== undefined) return formPaquete(ds.stPaquete);
    if (ds.stAnular) return confirmarSeguro({ titulo: "Anular venta", peligro: true, ok: "Anular", cancelar: "Atrás", campoMotivo: "Motivo", html: `<p style="margin:0 0 10px">Las clases que ya reservó con este paquete se respetan.</p>` },
      async motivo => { await enviar("POST", `/studio/compras/${encodeURIComponent(ds.stAnular)}/anular`, { motivo }, "Anulando…"); cerrarCapa(); toast("Venta anulada"); render(); });
    if (ds.stBorrar) return confirmarSeguro({ titulo: "Eliminar", peligro: true, ok: "Eliminar", cancelar: "Atrás", palabra: "ELIMINAR" },
      async () => { await enviar("DELETE", `/studio/doc/${ds.stBorrar}/${encodeURIComponent(ds.id)}`, undefined, "Eliminando…"); cerrarCapa(); toast("Eliminado"); render(); });
    if ("stPausar" in ds) {
      const s = studio(), pausar = s.estado !== "pausada";
      return confirmarSeguro({ titulo: pausar ? "Pausar studio" : "Reactivar studio", peligro: pausar, ok: pausar ? "Pausar" : "Reactivar", cancelar: "Atrás",
        html: `<p style="margin:0">${pausar ? "Su personal no podrá entrar y el bot dejará de tomar reservas." : "Su personal vuelve a entrar y el bot toma reservas."}</p>` },
        async () => { await enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data: { ...s, estado: pausar ? "pausada" : "activa" } }, "Guardando…"); toast(pausar ? "Studio pausado" : "Studio reactivado"); render(); });
    }
    if (ds.stReset) return Store.api("POST", `/usuarios/${encodeURIComponent(ds.stReset)}/reset`, {}, { texto: "Generando…" })
      .then(r => { $("#stCuCred").innerHTML = `<p class="note" style="margin:0">Contraseña temporal de <b class="mono">@${esc(r.usuario)}</b>: <b class="mono">${esc(r.password)}</b></p>`; cargarLista(); })
      .catch(er => toast(er.message));
    if (ds.stActivo) return Store.api("PUT", `/usuarios/${encodeURIComponent(ds.stActivo)}`, { activo: ds.on === "1" }, { texto: "Guardando…" })
      .then(async () => { const sid = val("#stCuStudio"); await cargarLista(); formCuentas(sid); toast("Cuenta actualizada"); }).catch(er => toast(er.message));
  });

  document.addEventListener("input", e => {
    if (e.target.id !== "stBusca") return;
    ST.busca = e.target.value; ST.pag = 0;
    const pos = e.target.selectionStart; render();
    const nb = $("#stBusca"); if (nb) { nb.focus(); try { nb.setSelectionRange(pos, pos); } catch (_) {} }
  });

  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-st-form]"); if (!f) return;
    e.preventDefault();
    const err = errDe(f); if (err) err.hidden = true;
    const tipo = f.dataset.stForm, id = v => val(v) || null;
    const nuevoId = pre => `${pre}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    if (tipo === "checkin") {
      const codigo = val("#stCodigo").trim(); if (!codigo) return;
      return enviar("POST", "/studio/checkin", { codigo }, "Registrando llegada…").then(r => { toast(`Llegada registrada: ${r.data.socio}`); render(); }).catch(er => toast(er.message));
    }
    if (tipo === "agregar") return hacer(() => enviar("POST", "/studio/reservar", { claseId: val("#stAgClase"), fecha: ST.dia, socioId: val("#stAgSocio") }, "Reservando…"), "Lugar reservado", err);
    if (tipo === "clase") {
      const cid = id("#stClId") || nuevoId("cls"), previo = claseDe(cid) || {};
      const data = { ...previo, nombre: val("#stClNom"), maestroId: val("#stClMae"), sala: val("#stClSala"), hora: val("#stClHora"), duracion: val("#stClDur"), cupo: val("#stClCupo"),
        dias: [...document.querySelectorAll("#stClDias [aria-pressed=true]")].map(x => Number(x.dataset.dia)), activa: segValor("#stClAct") !== "0" };
      return hacer(() => enviar("PUT", `/studio/doc/st_clases/${encodeURIComponent(cid)}`, { data }, "Guardando la clase…"), "Clase guardada", err);
    }
    if (tipo === "socio") {
      const sid = id("#stSoId") || nuevoId("soc");
      const data = { nombre: val("#stSoNom"), telefono: val("#stSoTel"), correo: val("#stSoMail"), notas: val("#stSoNotas") };
      return hacer(() => enviar("PUT", `/studio/doc/st_socios/${encodeURIComponent(sid)}`, { data }, "Guardando…"), "Socio guardado", err);
    }
    if (tipo === "venta") return hacer(() => enviar("POST", "/studio/compras", { socioId: val("#stVeSocio"), paqueteId: val("#stVePaq"), metodo: segValor("#stVeMet"), inicio: val("#stVeIni"), referencia: val("#stVeRef") }, "Registrando venta…"), "Venta registrada", err);
    if (tipo === "maestro") {
      const mid = id("#stMaId") || nuevoId("mae");
      const data = { nombre: val("#stMaNom"), disciplinas: val("#stMaDis"), telefono: val("#stMaTel"), correo: val("#stMaMail"), bio: val("#stMaBio"), activo: segValor("#stMaAct") !== "0" };
      return hacer(() => enviar("PUT", `/studio/doc/st_maestros/${encodeURIComponent(mid)}`, { data }, "Guardando…"), "Maestro guardado", err);
    }
    if (tipo === "paquete") {
      const pid = id("#stPaId") || nuevoId("paq");
      const data = { nombre: val("#stPaNom"), clases: segValor("#stPaTipo") === "ilim" ? 0 : val("#stPaCls"), vigenciaDias: val("#stPaVig"), precio: val("#stPaPre"), activo: segValor("#stPaAct") !== "0" };
      return hacer(() => enviar("PUT", `/studio/doc/st_paquetes/${encodeURIComponent(pid)}`, { data }, "Guardando…"), "Paquete guardado", err);
    }
    if (tipo === "studio") {
      const s = studio();
      const data = { ...s, telefono: val("#stStTel"), direccion: val("#stStDir"), descripcion: val("#stStDesc"), politica: { horasCancelar: val("#stStHoras"), diasAnticipacion: val("#stStDias") } };
      if (esAdmin()) Object.assign(data, { nombre: val("#stStNom"), giro: val("#stStGiro"), botClave: val("#stStClave"), cuota: val("#stStCuota") });
      return enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data }, "Guardando…").then(() => { toast("Datos guardados"); render(); })
        .catch(er => { err.textContent = er.message; err.hidden = false; });
    }
    if (tipo === "nuevoStudio") {
      const sid = nuevoId("stu");
      const data = { nombre: val("#stNsNom"), giro: val("#stNsGiro"), telefono: val("#stNsTel"), direccion: val("#stNsDir"), botClave: val("#stNsClave"), cuota: val("#stNsCuota"), estado: "activa" };
      // al registrarlo se abre de una vez la ventana para crear la cuenta de su personal
      return hacer(async () => { await Store.api("PUT", `/studio/doc/studios/${sid}`, { data }, { texto: "Registrando…" }); await cargarLista(); }, "Studio registrado. Ahora crea la cuenta de su personal.", err)
        .then(ok => { if (ok !== false) formCuentas(sid); });
    }
    if (tipo === "cuenta") {
      const sid = val("#stCuStudio");
      return Store.api("POST", `/studio/usuarios?studio=${encodeURIComponent(sid)}`, { usuario: val("#stCuUser"), nombre: val("#stCuNom"), password: val("#stCuPass") }, { texto: "Creando cuenta…" })
        .then(async () => { const u = val("#stCuUser"), p = val("#stCuPass"); await cargarLista(); formCuentas(sid); $("#stCuCred").innerHTML = `<p class="note" style="margin:0">Cuenta <b class="mono">@${esc(u)}</b> creada con la contraseña <b class="mono">${esc(p)}</b>. La cambiará al entrar.</p>`; })
        .catch(er => { err.textContent = er.message; err.hidden = false; });
    }
  });

  window.StudioUI = {
    nav,
    principales,
    inicio: () => esStudio() ? "st_agenda" : "studios",
    vista,
    nombre: () => esStudio() || abierto() ? D()?.studio?.nombre || "" : "",
    limpiar() { Object.assign(ST, { id: "", datos: null, firma: "", de: "", lista: null, firmaLista: "", dia: "", busca: "", pag: 0 }); },
  };
})();
