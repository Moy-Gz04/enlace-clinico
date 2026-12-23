/* Studio · gimnasio: sección «Rutinas» del panel.
   El gimnasio arma sus rutinas (días y ejercicios), decide quién las ve (todos los socios con membresía, solo
   quien se las asigne, o de pago), y por cada socio ve su perfil, sus entrenamientos y sus medidas.
   Habla con /api/studio/rutinas y /api/studio/socios/:id/* (backend/src/studio-rutinas.js) y se monta
   sobre studio.js a través de window.StudioApp. Usa las utilidades de app.js (esc, capa, toast, ICON…). */
(() => {
  "use strict";
  const A = window.StudioApp; if (!A) return;
  const NIVEL = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
  const ACCESO = { todos: ["Incluida con la membresía", "ok"], asignada: ["Solo a quien se la asignes", "neu"], premium: ["De pago", "warn"] };
  const num = v => Number(v).toLocaleString("es-MX", { maximumFractionDigits: 2 });
  /* los avatares y personalidades que eligen los socios en su portal (las claves las valida el servidor) */
  const AVATAR = { leon: "🦁", lobo: "🐺", aguila: "🦅", toro: "🐂", tigre: "🐯", fenix: "🔥", tiburon: "🦈", dragon: "🐉", oso: "🐻", gorila: "🦍", rayo: "⚡", corona: "👑" };
  const PERS = { bestia: ["💪", "La bestia"], constante: ["📆", "El constante"], estratega: ["🧠", "El estratega"], competidor: ["🏆", "El competidor"], zen: ["🧘", "Zen"], madrugador: ["🌅", "Madrugador"], nocturno: ["🌙", "Nocturno"], social: ["🤝", "El social"] };
  const caraSocio = (p, nombre) => AVATAR[p?.avatar] ? `<span class="avatar st-av-emoji" style="--c:${esc(p.color || "var(--accent)")}" aria-hidden="true">${AVATAR[p.avatar]}</span>` : `<span class="avatar" style="--c:${esc(p?.color || "var(--accent)")}">${esc(iniciales(nombre))}</span>`;
  /* Solo el personalizado lo cobra el gimnasio. La rutina propia se paga en la app y el cobro es de la plataforma (no tiene precio aquí). */
  const SERV = { personalizado: ["🎯", "Entrenamiento personalizado", "Se paga en el gimnasio. Tú armas la rutina del socio desde «Rutinas y progreso».", 90] };
  const hoyPanel = () => A.D().hoy || hoy();
  const vigentesDe = tipo => A.D().compras.filter(c => c.rutinaId === `svc-${tipo}` && !c.anulada && c.inicio <= hoyPanel() && c.vence >= hoyPanel());
  const suscripcionesVigentes = () => (A.D().suscripciones || []).filter(s => s.inicio <= hoyPanel() && s.vence >= hoyPanel());
  const nuevoId = () => `rut-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  Object.assign(ICON, { st_rutinas: svg('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>') });

  /* ---------- sección ---------- */
  function vista() {
    const d = A.D(), rs = (d.rutinas || []).filter(r => !r.paraSocioId), perfiles = d.perfiles || [];
    const asignadas = id => perfiles.filter(p => p.asignadas.some(a => a.rutinaId === id)).length;
    const vendidas = id => d.compras.filter(c => c.rutinaId === id && !c.anulada).length;
    const socios = [...d.socios].sort((a, b) => a.nombre.localeCompare(b.nombre));
    return `<div class="head"><div><div class="eyebrow">${esc(A.studio().nombre)}</div><h1>Rutinas</h1></div><button type="button" class="btn btn-primary" data-st-ru="nueva">${ICON.mas}Nueva rutina</button></div>
    ${A.tiene("portal") ? "" : `<p class="note" style="margin:0 0 12px">Tus socios verán sus rutinas en el portal de socios, que no está incluido en tu plan actual. Mientras tanto puedes dejarlas armadas.</p>`}
    ${serviciosPanel()}
    <section class="panel"><div class="panel-h"><h2>Rutinas del gimnasio</h2></div><div class="rows">${rs.length ? rs.map(r => { const [t, c] = ACCESO[r.acceso] || ACCESO.todos;
        return `<button type="button" class="row st-fila" data-st-ru="editar" data-id="${esc(r.id)}">
          <span class="when"><b class="num">${r.dias.length}</b><small>día${r.dias.length === 1 ? "" : "s"}</small></span>
          <span class="who"><b>${esc(r.nombre)}</b><small>${[r.objetivo, NIVEL[r.nivel], r.acceso === "premium" ? `${dinero(r.precio)} · ${vendidas(r.id)} vendida${vendidas(r.id) === 1 ? "" : "s"}` : "", asignadas(r.id) ? `${asignadas(r.id)} socio${asignadas(r.id) === 1 ? "" : "s"} con ella asignada` : ""].filter(Boolean).map(esc).join(" · ")}</small></span>
          <span class="st-acc"><span class="chip ${c}">${esc(t)}</span>${r.activa === false ? `<span class="chip bad">Inactiva</span>` : ""}</span></button>`; }).join("")
      : `<div class="empty"><b>Aún no hay rutinas</b>Arma la primera: ponle días y ejercicios, y elige si va incluida en la membresía, solo para quien tú le asignes o de pago.</div>`}</div></section>
    <section class="panel"><div class="panel-h"><h2>Socios y su progreso</h2></div>
      <div class="st-acc" style="padding:0 16px 12px"><label class="field st-busca" for="ruBusca" style="flex:1"><input class="input" id="ruBusca" type="search" aria-label="Buscar socio" maxlength="40" placeholder="Buscar socio" autocomplete="off"></label></div>
      <div class="rows" id="ruSocios">${socios.length ? socios.map(s => { const p = perfiles.find(x => x.socioId === s.id);
        return `<div class="row st-fila st-socio" data-q="${esc(norm(`${s.nombre} ${A.nSocio(s)} ${s.telefono || ""} ${p?.apodo || ""}`))}">${caraSocio(p, s.nombre)}
          <span class="who"><b>${esc(s.nombre)}${p?.apodo ? ` <span class="st-apodo">«${esc(p.apodo)}»</span>` : ""}</b><small><span class="num">${esc(A.nSocio(s))}</span>${p?.personalidad && PERS[p.personalidad] ? ` · ${PERS[p.personalidad][0]} ${esc(PERS[p.personalidad][1])}` : ""}${p?.objetivo ? ` · ${esc(p.objetivo)}` : ""}${p?.asignadas.length ? ` · ${p.asignadas.length} rutina${p.asignadas.length === 1 ? "" : "s"} asignada${p.asignadas.length === 1 ? "" : "s"}` : ""}</small></span>
          <span class="st-acc"><button type="button" class="btn btn-sm" data-st-ru="socio" data-id="${esc(s.id)}">Rutinas y progreso</button></span></div>`; }).join("")
      : `<div class="empty"><b>Aún no hay socios</b>Registra o espera a tus socios para asignarles rutinas.</div>`}</div></section>`;
  }
  function serviciosPanel() {
    const d = A.D();
    return `<section class="panel"><div class="panel-h"><h2>Entrenamiento de tus socios</h2></div>
      <p class="note" style="margin:0;padding:0 16px 8px">Dos formas de que un socio lleve rutina, cada una con su precio. Se venden desde «Socios › Vender» o, con tarjeta, desde el portal.</p>
      <div class="rows">${Object.entries(SERV).map(([tipo, [ic, nombre, desc]]) => { const p = d.paquetes.find(x => x.servicio === tipo), on = !!p && p.activo !== false, n = vigentesDe(tipo).length;
        return `<button type="button" class="row st-fila" data-st-ru="servicio" data-t="${tipo}"><span class="when"><b aria-hidden="true">${ic}</b></span>
          <span class="who"><b>${esc(nombre)}</b><small>${on ? `${dinero(p.precio)} · ${p.vigenciaDias} días · ${n} vigente${n === 1 ? "" : "s"}` : "Aún no lo vendes"} · ${esc(desc)}</small></span>
          <span class="st-acc"><span class="chip ${on ? "ok" : "neu"}">${on ? "A la venta" : "Apagado"}</span></span></button>`; }).join("")}
        ${(() => { const n = new Set(suscripcionesVigentes().map(s => s.socioId)).size;
          return `<div class="row st-fila"><span class="when"><b aria-hidden="true">🛠️</b></span>
          <span class="who"><b>Mi rutina propia (suscripción)</b><small>Se paga en la app: el socio arma y lleva sus propias rutinas · ${n} socio${n === 1 ? "" : "s"} con suscripción vigente · el cobro es de la plataforma, no se suma a tus ingresos</small></span>
          <span class="st-acc"><span class="chip ok">En la app</span></span></div>`; })()}</div></section>`;
  }
  function formServicio(tipo) {
    const [ic, nombre, desc, vigDef] = SERV[tipo], p = A.D().paquetes.find(x => x.servicio === tipo) || {}, on = p.id ? p.activo !== false : true;
    capa(`<form class="modal flotante st-modal" data-st-ru-f="servicio" role="dialog" aria-modal="true" aria-labelledby="ruSvT" novalidate>
      <div class="modal-h"><h2 id="ruSvT">${ic} ${esc(nombre)}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form"><p class="note" style="margin:0">${esc(desc)}</p>
        <div class="grid2"><label class="field" for="ruSvPre"><span>Precio (MXN)</span><input class="input num" id="ruSvPre" type="number" min="1" step="1" value="${esc(p.precio || "")}"></label>
          <label class="field" for="ruSvVig"><span>Dura (días)</span><input class="input num" id="ruSvVig" type="number" min="1" max="365" value="${esc(p.vigenciaDias || vigDef)}"></label></div>
        <label class="field" for="ruSvDes"><span>Lo que ve el socio</span><textarea class="input" id="ruSvDes" maxlength="200" rows="2" placeholder="Qué incluye y cómo funciona">${esc(p.descripcion || "")}</textarea></label>
        <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="ruSvAct"><button type="button" data-st-seg="1" aria-pressed="${on}">A la venta</button><button type="button" data-st-seg="0" aria-pressed="${!on}">Apagado</button></span></div>
        <p class="err" id="ruSvErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="ruSvTipo" value="${esc(tipo)}"></form>`, { fijo: true });
  }
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

  /* ---------- editor de rutina ---------- */
  const ejHtml = (e = {}) => `<div class="ru-ejf"><input class="input" data-f="nombre" list="ruEjs" autocomplete="off" maxlength="60" placeholder="Press de banca" aria-label="Ejercicio" value="${esc(e.nombre || "")}">
      <input class="input num" data-f="series" type="number" min="1" max="10" aria-label="Series" value="${esc(e.series ?? 3)}"><input class="input" data-f="reps" maxlength="12" aria-label="Repeticiones" placeholder="8-12" value="${esc(e.reps ?? "10")}">
      <input class="input num" data-f="descanso" type="number" min="0" max="600" step="15" aria-label="Descanso en segundos" value="${esc(e.descanso ?? 60)}"><button type="button" class="btn btn-sm" data-st-ru="quitar-ej" aria-label="Quitar ejercicio">${ICON.cerrar}</button>
      <input class="input ru-nota" data-f="nota" maxlength="120" aria-label="Nota del ejercicio" placeholder="Nota (opcional): técnica, tempo…" value="${esc(e.nota || "")}">
      <div class="ru-ejx"><select class="input" data-f="musculo" aria-label="Músculo"><option value="">Músculo…</option>${Object.entries(window.MUSCULOS || {}).map(([k, t]) => `<option value="${k}" ${e.musculo === k ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        <label class="ru-inc"><span>Sube</span><input class="input num" data-f="inc" inputmode="decimal" maxlength="4" aria-label="Kilos que sube al completar las series" value="${esc(e.inc ?? 2.5)}"><span>kg</span></label>
        <label class="ru-chk"><input type="checkbox" data-f="base" ${e.base ? "checked" : ""}>Básico</label><label class="ru-chk"><input type="checkbox" data-f="tiempo" ${e.tiempo ? "checked" : ""}>Segundos</label></div></div>`;
  const diaHtml = (d = {}) => `<div class="ru-diaf"><div class="ru-diah"><input class="input" data-f="dnombre" maxlength="40" aria-label="Nombre del día" placeholder="Día 1 · Pecho y tríceps" value="${esc(d.nombre || "")}"><button type="button" class="btn btn-sm btn-danger" data-st-ru="quitar-dia">Quitar día</button></div>
      <div class="ru-diax"><select class="input" data-f="semana" aria-label="Día de la semana en que toca"><option value="">Sin día fijo</option>${["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"].map((t, n) => `<option value="${n}" ${d.semana === n ? "selected" : ""}>${t}</option>`).join("")}</select>
        <input class="input" data-f="cardio" maxlength="60" aria-label="Cardio del día" placeholder="Cardio del día (opcional)" value="${esc(d.cardio || "")}"></div>
      <div class="ru-ejh" aria-hidden="true"><span>Ejercicio</span><span>Series</span><span>Reps</span><span>Desc. (s)</span><span></span></div>
      <div class="ru-ejs">${(d.ejercicios?.length ? d.ejercicios : [{}]).map(ejHtml).join("")}</div><button type="button" class="btn btn-sm" data-st-ru="mas-ej">+ Ejercicio</button></div>`;

  function formRutina(id, paraSocio = "") {
    const r = id ? A.D().rutinas.find(x => x.id === id) : { nombre: "", objetivo: "", nivel: "principiante", acceso: "todos", precio: "", vigenciaDias: 90, descripcion: "", activa: true, dias: [{ nombre: "Día 1", ejercicios: [{}] }] };
    if (!r) return;
    const para = paraSocio || r.paraSocioId || "", socio = para ? A.D().socios.find(x => x.id === para) : null;
    const prem = r.acceso === "premium" && !para;
    capa(`<form class="modal flotante st-modal st-modal-ancho" data-st-ru-f="rutina" role="dialog" aria-modal="true" aria-labelledby="ruEdT" novalidate>
      <div class="modal-h"><div><h2 id="ruEdT">${para ? "Rutina personal" : id ? "Editar rutina" : "Nueva rutina"}</h2>${socio ? `<small class="note">Solo la verá ${esc(socio.nombre)}</small>` : ""}</div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form"><datalist id="ruEjs">${(window.EJERCICIOS_LISTA || []).map(n => `<option value="${esc(n)}">`).join("")}</datalist>
        <div class="grid2"><label class="field" for="ruNom"><span>Nombre</span><input class="input" id="ruNom" maxlength="60" value="${esc(r.nombre)}" placeholder="Fuerza 4 días"></label>
          <label class="field" for="ruObj"><span>Objetivo</span><input class="input" id="ruObj" maxlength="60" value="${esc(r.objetivo)}" placeholder="Ganar músculo"></label></div>
        <div class="grid2"><label class="field" for="ruNiv"><span>Nivel</span><select class="input" id="ruNiv">${Object.entries(NIVEL).map(([k, t]) => `<option value="${k}" ${r.nivel === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
          <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="ruAct"><button type="button" data-st-seg="1" aria-pressed="${r.activa !== false}">Activa</button><button type="button" data-st-seg="0" aria-pressed="${r.activa === false}">Inactiva</button></span></div></div>
        <div class="field" ${para ? "hidden" : ""}><span>¿Quién la ve?</span><span class="seg" role="group" aria-label="Quién la ve" id="ruAcceso">${Object.entries(ACCESO).map(([k, [t]]) => `<button type="button" data-st-seg="${k}" aria-pressed="${r.acceso === k}">${esc(t)}</button>`).join("")}</span>
          <small class="note">Incluida: la ve todo socio con membresía vigente. Asignada: solo quien tú elijas. De pago: el socio la compra en el portal (o en recepción) y la tiene durante su vigencia.</small></div>
        <div class="grid2" id="ruPrecios" ${prem ? "" : "hidden"}><label class="field" for="ruPre"><span>Precio</span><input class="input num" id="ruPre" type="number" min="1" step="1" value="${esc(r.precio || "")}"></label>
          <label class="field" for="ruVig"><span>Acceso (días)</span><input class="input num" id="ruVig" type="number" min="1" max="730" value="${esc(r.vigenciaDias || 90)}"></label></div>
        <label class="field" for="ruDes"><span>Descripción</span><textarea class="input" id="ruDes" maxlength="400" rows="2" placeholder="Para quién es, qué logra, cuánto dura…">${esc(r.descripcion || "")}</textarea></label>
        <label class="ru-chk ru-meso" for="ruMeso"><input type="checkbox" id="ruMeso" ${r.mesociclo ? "checked" : ""}>Mesociclo de 5 semanas (RIR 3 → descarga)</label><input type="hidden" id="ruMesoIni" value="${esc(r.mesoInicio || "")}">
        <div class="field"><span>Días y ejercicios</span><div id="ruDias">${r.dias.map(diaHtml).join("")}</div><button type="button" class="btn btn-sm" data-st-ru="mas-dia" style="align-self:flex-start">+ Día</button></div>
        <p class="err" id="ruErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-ru="borrar" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="ruId" value="${esc(id || "")}"><input type="hidden" id="ruPara" value="${esc(para)}"></form>`, { fijo: true });
  }

  /* ---------- un socio: perfil, asignaciones y progreso ---------- */
  async function abrirSocio(id) {
    let j;
    try { j = await Store.api("GET", A.conStudio(`/studio/socios/${encodeURIComponent(id)}/progreso`), undefined, { texto: "Cargando…" }); } catch (e) { return toast(e.message); }
    const s = A.D().socios.find(x => x.id === id), p = j.perfil, rs = (A.D().rutinas || []).filter(r => r.activa !== false && !r.paraSocioId);
    const personales = (A.D().rutinas || []).filter(r => r.paraSocioId === id), yo = j.yo || {}, pers = PERS[yo.personalidad];
    const vigPer = A.D().compras.filter(c => c.socioId === id && c.rutinaId === "svc-personalizado" && !c.anulada && c.inicio <= hoyPanel() && c.vence >= hoyPanel()).sort((a, b) => b.vence.localeCompare(a.vence))[0];
    const vigPro = suscripcionesVigentes().filter(c => c.socioId === id).sort((a, b) => b.vence.localeCompare(a.vence))[0];
    const tiene = rid => p.asignadas.find(a => a.rutinaId === rid);
    const resumen = x => `${x.ejercicios.length} ejercicio${x.ejercicios.length === 1 ? "" : "s"} · ${x.ejercicios.reduce((n, e) => n + e.series.length, 0)} series`;
    capa(`<div class="modal flotante st-modal st-modal-ancho" role="dialog" aria-modal="true" aria-labelledby="ruSoT">
      <div class="modal-h"><div class="st-socio-h">${caraSocio(yo, s.nombre)}<div><h2 id="ruSoT">${esc(yo.apodo || s.nombre)}</h2><small class="note">${esc(A.nSocio(s))}${yo.apodo ? ` · ${esc(s.nombre)}` : ""}${pers ? ` · ${pers[0]} ${esc(pers[1])}` : ""}${yo.lema ? ` · «${esc(yo.lema)}»` : ""}</small></div></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form st-dos">
        <div class="st-col">
          <div class="field"><span>Su perfil</span>${p.objetivo || p.nivel || p.estatura || p.notas ? `<div class="st-mini">
            ${p.objetivo ? `<div class="st-mini-f"><span><b>Objetivo</b><small>${esc(p.objetivo)}</small></span></div>` : ""}
            ${p.nivel || p.estatura ? `<div class="st-mini-f"><span><b>${[p.nivel ? NIVEL[p.nivel] : "", p.estatura ? `${p.estatura} cm` : ""].filter(Boolean).join(" · ")}</b></span></div>` : ""}
            ${p.notas ? `<div class="st-mini-f"><span><b>Cuidar</b><small>${esc(p.notas)}</small></span></div>` : ""}</div>` : `<p class="note" style="margin:0">Aún no llena su perfil en el portal.</p>`}</div>
          <div class="field"><span>Entrenamiento personalizado</span>
            <div class="st-mini"><div class="st-mini-f"><span><b>${vigPer ? `Vigente hasta el ${esc(fechaCorta(vigPer.vence))}` : "Sin entrenamiento personalizado vigente"}</b><small>${personales.length ? `${personales.length} rutina${personales.length === 1 ? "" : "s"} armada${personales.length === 1 ? "" : "s"} para ${esc(s.nombre.split(" ")[0])}` : "Aún no le armas una rutina"}${vigPer ? "" : " · se cobra en recepción con «Vender»"}</small></span>
              <button type="button" class="btn btn-sm btn-primary" data-st-ru="personal-nueva" data-id="${esc(id)}">Armar rutina</button></div>
              ${personales.map(r => `<div class="st-mini-f"><span><b>${esc(r.nombre)}</b><small>${r.dias.length} día${r.dias.length === 1 ? "" : "s"}${r.activa === false ? " · inactiva" : ""}</small></span><button type="button" class="btn btn-sm" data-st-ru="personal-editar" data-id="${esc(r.id)}">Editar</button></div>`).join("")}
              ${vigPro || (j.propias || []).length ? `<div class="st-mini-f"><span><b>Rutina propia (suscripción)</b><small>${vigPro ? `Vigente hasta el ${esc(fechaCorta(vigPro.vence))}` : "Suscripción vencida"} · ${(j.propias || []).length} rutina${(j.propias || []).length === 1 ? "" : "s"} que armó él mismo</small></span></div>` : ""}</div></div>
          <div class="field"><span>Rutinas del gimnasio</span>${rs.length ? `<label class="field" for="ruNotaAs" style="margin-bottom:6px"><input class="input" id="ruNotaAs" maxlength="160" placeholder="Nota para el socio al asignar (opcional)"></label>
            <div class="st-mini">${rs.map(r => { const a = tiene(r.id); return `<div class="st-mini-f"><span><b>${esc(r.nombre)}</b><small>${a ? `Asignada${a.nota ? ` · ${esc(a.nota)}` : ""}` : esc(ACCESO[r.acceso][0])}</small></span>
              <button type="button" class="btn btn-sm ${a ? "" : "btn-primary"}" data-st-ru="asignar" data-id="${esc(id)}" data-r="${esc(r.id)}" data-quitar="${a ? 1 : 0}">${a ? "Quitar" : "Asignar"}</button></div>`; }).join("")}</div>` : `<p class="note" style="margin:0">Primero crea una rutina.</p>`}</div></div>
        <div class="st-col">
          <div class="field"><span>Últimos entrenamientos</span>${j.sesiones.length ? `<div class="st-mini">${j.sesiones.slice(0, 6).map(x => `<div class="st-mini-f"><span><b>${esc(x.dia)}</b><small>${esc(fechaCorta(x.fecha))} · ${esc(x.rutina)} · ${esc(resumen(x))}</small></span></div>`).join("")}</div>` : `<p class="note" style="margin:0">Aún no registra entrenamientos.</p>`}</div>
          <div class="field"><span>Medidas</span>${j.medidas.length ? `<div class="st-mini">${j.medidas.slice(0, 5).map(m => `<div class="st-mini-f"><span><b>${esc(fechaCorta(m.fecha))}</b><small>${[m.peso != null ? `${num(m.peso)} kg` : "", m.grasa != null ? `${num(m.grasa)} % grasa` : "", m.cintura != null ? `cintura ${num(m.cintura)} cm` : ""].filter(Boolean).join(" · ")}</small></span></div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin medidas.</p>`}</div></div></div>
      <div class="modal-f"><button type="button" class="btn btn-primary" data-cerrar>Listo</button></div></div>`, { fijo: true });
  }

  /* ---------- eventos ---------- */
  const fila = b => b.closest(".ru-ejf");
  document.addEventListener("click", e => {
    if (!MODO_STUDIO || !S.usuario) return;
    const seg = e.target.closest("#ruAcceso [data-st-seg]");
    if (seg) { const h = document.getElementById("ruPrecios"); if (h) h.hidden = seg.dataset.stSeg !== "premium"; return; }
    const b = e.target.closest("[data-st-ru]"); if (!b) return;
    const a = b.dataset.stRu;
    if (a === "nueva") return formRutina(null);
    if (a === "editar") return formRutina(b.dataset.id);
    if (a === "socio") return abrirSocio(b.dataset.id);
    if (a === "servicio") return formServicio(b.dataset.t);
    if (a === "personal-nueva") return formRutina(null, b.dataset.id);
    if (a === "personal-editar") return formRutina(b.dataset.id);
    if (a === "mas-ej") { b.previousElementSibling.insertAdjacentHTML("beforeend", ejHtml()); return b.previousElementSibling.lastElementChild.querySelector("input")?.focus(); }
    if (a === "quitar-ej") { const caja = b.closest(".ru-ejs"); return caja.children.length > 1 ? fila(b).remove() : fila(b).querySelectorAll("input").forEach(i => { if (i.dataset.f === "nombre" || i.dataset.f === "nota") i.value = ""; }); }
    if (a === "mas-dia") { const caja = document.getElementById("ruDias"); if (caja.children.length >= 7) return toast("Máximo 7 días por rutina."); caja.insertAdjacentHTML("beforeend", diaHtml({ nombre: `Día ${caja.children.length + 1}` })); return; }
    if (a === "quitar-dia") { const caja = document.getElementById("ruDias"); return caja.children.length > 1 ? b.closest(".ru-diaf").remove() : toast("La rutina necesita al menos un día."); }
    if (a === "borrar") return confirmarSeguro({ titulo: "Eliminar rutina", peligro: true, ok: "Eliminar", cancelar: "Atrás", palabra: "ELIMINAR", html: `<p style="margin:0">Se quita también de los socios que la tenían asignada. Si ya se vendió, mejor márcala como inactiva.</p>` },
      async () => { await A.enviar("DELETE", `/studio/rutinas/${encodeURIComponent(b.dataset.id)}`, undefined, "Eliminando…"); cerrarCapa(); toast("Rutina eliminada"); render(); });
    if (a === "asignar") return (async () => {
      try {
        await A.enviar("POST", `/studio/socios/${encodeURIComponent(b.dataset.id)}/rutinas`, { rutinaId: b.dataset.r, quitar: b.dataset.quitar === "1", nota: document.getElementById("ruNotaAs")?.value || "" }, "Guardando…");
        toast(b.dataset.quitar === "1" ? "Rutina quitada" : "Rutina asignada"); await abrirSocio(b.dataset.id);
      } catch (er) { toast(er.message); }
    })();
  });

  document.addEventListener("input", e => {
    if (e.target.id !== "ruBusca") return;
    const q = norm(e.target.value);
    document.querySelectorAll("#ruSocios [data-q]").forEach(f => { f.hidden = !!q && !f.dataset.q.includes(q); });
  });

  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-st-ru-f]"); if (!f) return;
    e.preventDefault();
    if (f.dataset.stRuF === "servicio") {
      const er = document.getElementById("ruSvErr"); er.hidden = true;
      const tipo = document.getElementById("ruSvTipo").value, val = id => document.getElementById(id)?.value ?? "";
      const data = { activo: (document.querySelector('#ruSvAct [aria-pressed="true"]')?.dataset.stSeg || "1") !== "0", precio: val("ruSvPre"), vigenciaDias: val("ruSvVig"), descripcion: val("ruSvDes") };
      return void A.hacer(() => A.enviar("PUT", `/studio/servicios/${encodeURIComponent(tipo)}`, { data }, "Guardando…"), "Servicio guardado", er);
    }
    const err = document.getElementById("ruErr"); err.hidden = true;
    const v = id => document.getElementById(id)?.value ?? "", g = (el, k) => el.querySelector(`[data-f="${k}"]`)?.value ?? "";
    const acceso = document.querySelector('#ruAcceso [aria-pressed="true"]')?.dataset.stSeg || "todos";
    const ck = (el, k) => !!el.querySelector(`[data-f="${k}"]`)?.checked;
    const data = { nombre: v("ruNom"), objetivo: v("ruObj"), nivel: v("ruNiv"), acceso, precio: v("ruPre"), vigenciaDias: v("ruVig"), descripcion: v("ruDes"),
      activa: (document.querySelector('#ruAct [aria-pressed="true"]')?.dataset.stSeg || "1") !== "0", mesociclo: document.getElementById("ruMeso").checked, mesoInicio: v("ruMesoIni"),
      dias: [...f.querySelectorAll(".ru-diaf")].map(d => ({ nombre: g(d, "dnombre"), semana: g(d, "semana"), cardio: g(d, "cardio"),
        ejercicios: [...d.querySelectorAll(".ru-ejf")].map(r => ({ nombre: g(r, "nombre"), series: g(r, "series"), reps: g(r, "reps"), descanso: g(r, "descanso"), nota: g(r, "nota"), musculo: g(r, "musculo"), inc: g(r, "inc"), base: ck(r, "base"), tiempo: ck(r, "tiempo") })) })) };
    const id = v("ruId") || nuevoId(), para = v("ruPara");
    if (para) return void A.hacer(() => A.enviar("PUT", `/studio/socios/${encodeURIComponent(para)}/rutinas-personales/${encodeURIComponent(id)}`, { data }, "Guardando…"), "Rutina personal guardada", err).then(ok => { if (ok) abrirSocio(para); });
    A.hacer(() => A.enviar("PUT", `/studio/rutinas/${encodeURIComponent(id)}`, { data }, "Guardando…"), "Rutina guardada", err);
  });

  window.StudioRutinas = { vista };
})();
