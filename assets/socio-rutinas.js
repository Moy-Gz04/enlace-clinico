/* Portal de socios · gimnasio: «Mi rutina».
   Cuatro pestañas: Entrenar (la rutina de hoy y su registro de series), Rutinas (las que tiene y las de pago),
   Progreso (medidas y entrenamientos) y Perfil. Habla con /api/socio/* (backend/src/studio-rutinas.js)
   y se monta sobre socio.js a través de window.SocioApp. */
(() => {
  "use strict";
  const A = window.SocioApp; if (!A) return;
  const { S, esc } = A;
  const M = { tab: "hoy", dia: {} };
  const TABS = [["hoy", "Entrenar"], ["rutinas", "Rutinas"], ["progreso", "Progreso"], ["perfil", "Perfil"]];
  const NIVEL = { principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
  const ORIGEN = { gym: "De tu gimnasio", incluida: "Incluida en tu membresía", comprada: "Comprada", personal: "Armada para ti por tu entrenador", propia: "Hecha por ti" };
  const R = () => S.datos.rutinas;
  const num = v => Number(v).toLocaleString("es-MX", { maximumFractionDigits: 2 });
  const rutina = id => R().mias.find(r => r.id === id);

  /* ---------- lo que hizo la última vez ---------- */
  const ultimaVez = nombre => { for (const s of R().sesiones) { const e = s.ejercicios.find(x => x.nombre === nombre); if (e) return { fecha: s.fecha, series: e.series }; } return null; };
  const resumenSeries = ss => { const kg = Math.max(...ss.map(s => s.kg)), reps = ss.find(s => s.kg === kg).reps; return `${ss.length} serie${ss.length === 1 ? "" : "s"} · ${reps} rep${reps === 1 ? "" : "s"}${kg ? ` con ${num(kg)} kg` : ""}`; };
  const diaSugerido = r => {
    if (M.dia[r.id] !== undefined && M.dia[r.id] < r.dias.length) return M.dia[r.id];
    const hoySemana = r.dias.findIndex(d => d.semana === new Date().getDay());   // si los días tienen día de la semana, toca el de hoy
    if (hoySemana >= 0) return M.dia[r.id] = hoySemana;
    const ult = R().sesiones.find(s => s.rutinaId === r.id), i = ult ? r.dias.findIndex(d => d.nombre === ult.dia) : -1;
    return M.dia[r.id] = i < 0 ? 0 : (i + 1) % r.dias.length;
  };

  /* ---------- Entrenar ---------- */
  function pestanaHoy() {
    const d = S.datos, rt = R(), r = rutina(rt.activaId);
    if (!r) return `<section class="sp-card"><h2>Aún no tienes una rutina</h2>
      <p class="sp-sub" style="margin:0 0 12px">${rt.membresia ? "Tu gimnasio todavía no tiene rutinas incluidas para ti." : "Las rutinas incluidas se activan con tu membresía vigente."} Pídele al entrenador que te asigne una${rt.tienda.length ? " o elige una de las de pago" : ""}${rt.servicios?.propia ? ", o arma la tuya con tu suscripción" : ""}.</p>
      ${rt.tienda.length || rt.servicios?.propia || rt.servicios?.personalizado ? `<button class="btn btn-primary" type="button" data-ru="tab" data-t="rutinas">Ver opciones</button>` : ""}</section>`;
    const i = diaSugerido(r), dia = r.dias[i];
    return `<section class="sp-card sp-hero"><span class="sp-saldo-etq">Tu rutina</span><h2 style="margin:0 0 4px">${esc(r.nombre)}</h2>
        <p class="ru-meta">${[r.objetivo, NIVEL[r.nivel]].filter(Boolean).map(esc).join(" · ")}</p>
        ${r.nota ? `<p class="sp-ayuda" style="margin-top:8px">Nota del entrenador: ${esc(r.nota)}</p>` : ""}
        <div class="ru-kpis"><div><b>${rt.resumen.semana}</b><small>esta semana</small></div><div><b>${rt.resumen.mes}</b><small>este mes</small></div><div><b>${rt.resumen.total}</b><small>en total</small></div></div></section>
      ${inicioEntreno(r, i, dia)}
      <section class="sp-card"><h2>Hoy toca</h2>
        <div class="sp-dias ru-dias" role="group" aria-label="Día de la rutina">${r.dias.map((x, n) => `<button type="button" data-ru="dia" data-r="${esc(r.id)}" data-n="${n}" aria-pressed="${n === i}"><b>${n + 1}</b><small>${esc(x.nombre)}</small></button>`).join("")}</div>
        <ul class="sp-lista ru-ejs">${dia.ejercicios.map(e => { const u = ultimaVez(e.nombre); return `<li class="sp-fila"><span class="quien"><b>${esc(e.nombre)}</b><small>${e.series} × ${esc(e.reps)}${e.descanso ? ` · descanso ${e.descanso} s` : ""}</small>${e.nota ? `<small>${esc(e.nota)}</small>` : ""}${u ? `<small class="ru-ult">Última vez (${esc(A.fechaCorta(u.fecha))}): ${esc(resumenSeries(u.series))}</small>` : ""}</span></li>`; }).join("")}</ul>
        <button class="btn" type="button" data-ru="registrar" data-r="${esc(r.id)}" data-n="${i}" style="margin-top:12px">${A.ico("mas", 18)}Registrar a mano</button></section>`;
  }

  /* modo entreno guiado (socio-entreno.js): inicia el de hoy o retoma uno a medias */
  function inicioEntreno(r, i, dia) {
    const E = A.entreno; if (!E) return "";
    const bor = E.hayBorrador(), meso = E.mesoTxt(r), series = dia.ejercicios.reduce((n, e) => n + e.series, 0);
    return `<section class="sp-card en-inicio">${meso ? `<p class="en-meso">${esc(meso)}</p>` : ""}
      ${bor ? `<p><b>Tienes un entreno a medias</b></p><p class="sp-ayuda">${esc(bor.dia)} · empezó a las ${esc(new Date(bor.inicio).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }))}</p>
          <button class="btn btn-primary" type="button" data-ru="en-continuar">${A.ico("mancuerna", 20)}Continuar entreno</button><button class="btn btn-sm" type="button" data-ru="en-descartar">Descartarlo</button>`
        : `<p><b>${dia.ejercicios.length} ejercicios · ${series} series</b></p><p class="sp-ayuda">Te guío serie por serie: pesos sugeridos, descanso con cronómetro, récords y resumen al final.</p>
          <button class="btn btn-primary" type="button" data-ru="en-iniciar" data-r="${esc(r.id)}" data-n="${i}">${A.ico("mancuerna", 20)}Iniciar entreno de hoy</button>`}</section>`;
  }

  function formSesion(r, n) {
    const dia = r.dias[n];
    return `<div class="sp-card ru-form"><h2>${esc(dia.nombre)}</h2><p class="sp-sub" style="margin:0 0 10px">${esc(r.nombre)} · anota lo que hiciste. Las series vacías no se guardan.</p>
      <form class="sp-form" data-ru-f="sesion" data-r="${esc(r.id)}" data-n="${n}" novalidate>
        ${dia.ejercicios.map((e, i) => { const u = ultimaVez(e.nombre), base = parseInt(e.reps, 10) || "";
          return `<fieldset class="ru-ej" data-i="${i}"><legend>${esc(e.nombre)}</legend><small class="ru-obj">Meta: ${e.series} × ${esc(e.reps)}</small>
            <div class="ru-series">${Array.from({ length: e.series }, (_, j) => { const p = u?.series[j] || u?.series.at(-1);
              return `<div class="ru-serie"><span class="ru-n">${j + 1}</span><input class="input" inputmode="numeric" maxlength="3" aria-label="Repeticiones, serie ${j + 1}" data-ru-r placeholder="${esc(p ? p.reps : base || "reps")}"><input class="input" inputmode="decimal" maxlength="6" aria-label="Kilos, serie ${j + 1}" data-ru-k placeholder="${esc(p ? p.kg : "kg")}"></div>`; }).join("")}</div>
            <button type="button" class="btn btn-sm" data-ru="serie">+ Serie</button></fieldset>`; }).join("")}
        <label class="field" for="ruNota"><span>Nota (opcional)</span><input class="input" id="ruNota" maxlength="160" placeholder="Cómo te sentiste"></label>
        <button class="btn btn-primary" type="submit">Guardar entrenamiento</button>
        <button class="btn" type="button" data-ru="copiar">Igual que la última vez</button>
        <button class="btn" type="button" data-a="cerrar">Cancelar</button></form></div>`;
  }

  /* ---------- Rutinas ---------- */
  function pestanaRutinas() {
    const d = S.datos, rt = R();
    const mias = rt.mias.length ? `<ul class="sp-lista">${rt.mias.map(r => `<li class="sp-fila ru-fila"><span class="quien"><b>${esc(r.nombre)}</b><small>${esc(ORIGEN[r.origen])}${r.vence ? ` · hasta ${esc(A.fechaCorta(r.vence))}` : ""}</small><small>${r.dias.length} día${r.dias.length === 1 ? "" : "s"}${r.objetivo ? ` · ${esc(r.objetivo)}` : ""}</small></span>
        <span class="sp-acc">${r.id === rt.activaId ? `<span class="chip ok">Activa</span>` : `<button class="btn btn-sm btn-primary" type="button" data-ru="activar" data-r="${esc(r.id)}">Usar</button>`}<button class="btn btn-sm" type="button" data-ru="ver" data-r="${esc(r.id)}">Ver</button></span></li>`).join("")}</ul>`
      : `<p class="sp-vacio">${rt.membresia ? "Aún no hay rutinas para ti." : "Con tu membresía vigente se activan las rutinas incluidas."}</p>`;
    const tienda = rt.tienda.length ? `<section class="sp-card"><h2>Rutinas de pago</h2><p class="sp-sub" style="margin:0 0 6px">Planes completos armados por tu gimnasio. Pagas una vez y la tienes en tu perfil durante su vigencia.</p>
      <ul class="sp-lista">${rt.tienda.map(t => `<li class="sp-fila ru-fila"><span class="quien"><b>${esc(t.nombre)}</b><small>${[t.objetivo, NIVEL[t.nivel], `${t.nDias} día${t.nDias === 1 ? "" : "s"} · ${t.nEjercicios} ejercicios`].filter(Boolean).map(esc).join(" · ")}</small>${t.descripcion ? `<small>${esc(t.descripcion)}</small>` : ""}</span>
        <button class="btn btn-sm btn-primary" type="button" data-ru="comprar" data-id="${esc(t.id)}">${A.precio(t.precio)}</button></li>`).join("")}</ul></section>` : "";
    return `${servicios()}<section class="sp-card"><h2>Mis rutinas</h2>${mias}</section>${tienda}`;
  }

  /* ---------- entrenamiento personalizado y rutina propia ---------- */
  function servicios() {
    const rt = R(), sv = rt.servicios || {}, per = sv.personalizado, pro = sv.propia; if (!per && !pro) return "";
    const f = A.fechaCorta;
    const tarjetaPer = per ? `<section class="sp-card gp-svc"><span class="gp-svc-i" aria-hidden="true">🎯</span><div class="gp-svc-t"><h2>${esc(per.nombre)}</h2>
        <p class="sp-sub">${esc(per.descripcion || "Tu entrenador te arma una rutina solo para ti, según tu objetivo y tu nivel.")}</p>
        ${per.vence ? `<span class="chip ok">Activo hasta el ${esc(f(per.vence))}</span><p class="sp-ayuda" style="margin-top:8px">Tus rutinas personales aparecen abajo en «Mis rutinas». Si quieres ajustes, díselo a tu entrenador.</p>`
          : `<p class="gp-svc-p"><b>${A.precio(per.precio)}</b> · ${per.vigenciaDias} días</p><p class="sp-ayuda">Se paga en el gimnasio: pídelo en recepción${S.datos.studio.telefono ? ` o llama al ${esc(S.datos.studio.telefono)}` : ""} y tu entrenador te arma la rutina.</p>`}</div></section>` : "";
    let tarjetaPro = "";
    if (pro) {
      const activa = !!pro.vence, lista = rt.propias || [], lleno = lista.length >= (rt.maxPropias || 6);
      tarjetaPro = `<section class="sp-card gp-svc"><span class="gp-svc-i" aria-hidden="true">🛠️</span><div class="gp-svc-t"><h2>${esc(pro.nombre)}</h2>
        <p class="sp-sub">${esc(pro.descripcion || "Suscríbete y arma tus propias rutinas: tú eliges los días, los ejercicios, las series y los descansos.")}</p>
        ${activa ? `<span class="chip ok">Suscripción activa hasta el ${esc(f(pro.vence))}</span>` : pro.aLaVenta ? `${per?.vence ? "" : `<p class="sp-ayuda" style="margin-bottom:8px">Aún no tienes entrenamiento personalizado con tu gimnasio. Pagando aquí, en la app, se abre tu apartado de rutinas y llevas la tuya tú mismo.</p>`}<p class="gp-svc-p"><b>${A.precio(pro.precio)}</b> · ${pro.vigenciaDias} días</p>
          <button class="btn btn-primary" type="button" data-ru="svc-comprar" data-t="propia">${lista.length ? "Renovar mi suscripción" : "Suscribirme"}</button>` : `<span class="chip warn">Suscripción vencida</span>`}
        ${lista.length ? `<ul class="sp-lista gp-propias">${lista.map(r => `<li class="sp-fila"><span class="quien"><b>${esc(r.nombre)}</b><small>${r.dias.length} día${r.dias.length === 1 ? "" : "s"}${activa ? "" : " · en pausa: renueva para usarla"}</small></span>
          <span class="sp-acc">${activa ? `<button class="btn btn-sm" type="button" data-ru="propia-editar" data-r="${esc(r.id)}">Editar</button>` : ""}<button class="btn btn-sm btn-danger" type="button" data-ru="propia-borrar" data-r="${esc(r.id)}" aria-label="Borrar ${esc(r.nombre)}">Borrar</button></span></li>`).join("")}</ul>` : ""}
        ${activa ? `<button class="btn btn-primary" type="button" data-ru="propia-nueva" ${lleno ? "disabled" : ""}>${A.ico("mas", 18)}Armar una rutina</button>${lleno ? `<p class="sp-ayuda">Ya tienes ${rt.maxPropias}. Borra una para armar otra.</p>` : ""}` : ""}</div></section>`;
    }
    return tarjetaPer + tarjetaPro;
  }

  function confirmarServicio(tipo) {
    const sv = R().servicios[tipo], d = S.datos; if (!sv) return;
    /* la rutina propia se paga en la app y el cobro es de la plataforma (no del gimnasio): no depende de que el gimnasio cobre con tarjeta */
    if (sv.plataforma) return A.abrirCapa(`<div class="sp-card"><h2>${esc(sv.nombre)}</h2><p class="sp-sub">Suscripción de ${sv.vigenciaDias} días</p>
      <p class="mono" style="font-size:30px;font-weight:700;margin:0 0 10px;color:var(--accent)">${A.precio(sv.precio)}</p>
      ${sv.disponible ? `<p class="sp-ayuda" style="margin-bottom:14px">Te llevamos a Mercado Pago para pagar con tu tarjeta. Al terminar se abre tu apartado de rutinas y puedes armar la tuya de inmediato.</p>
        <div class="sp-form"><button class="btn btn-primary" type="button" data-ru="propia-pagar">${A.ico("tarjeta", 18)}Ir a pagar</button><button class="btn" type="button" data-a="cerrar">Atrás</button></div>`
      : `<p class="sp-ayuda" style="margin-bottom:14px">El pago en la app todavía no está disponible. Avísale a recepción y te avisamos en cuanto se active.</p><button class="btn btn-primary" type="button" data-a="cerrar">Entendido</button>`}</div>`);
    A.abrirCapa(`<div class="sp-card"><h2>${esc(sv.nombre)}</h2><p class="sp-sub">Suscripción de ${sv.vigenciaDias} días</p>
      <p class="mono" style="font-size:30px;font-weight:700;margin:0 0 10px;color:var(--accent)">${A.precio(sv.precio)}</p>
      ${d.pagos?.tarjeta ? `<p class="sp-ayuda" style="margin-bottom:14px">Te llevamos a Mercado Pago para pagar con tu tarjeta. Al terminar puedes armar tus rutinas de inmediato.</p>
        <div class="sp-form"><button class="btn btn-primary" type="button" data-a="comprar-ok" data-id="${esc(sv.paqueteId)}">${A.ico("tarjeta", 18)}Ir a pagar</button><button class="btn" type="button" data-a="cerrar">Atrás</button></div>`
      : `<p class="sp-ayuda" style="margin-bottom:14px">Este gimnasio aún no cobra con tarjeta aquí. Pídela en recepción${d.studio.telefono ? ` o llama al ${esc(d.studio.telefono)}` : ""} y te la activan.</p><button class="btn btn-primary" type="button" data-a="cerrar">Entendido</button>`}</div>`);
  }

  /* editor de rutina propia: días → ejercicios (con sugerencias del catálogo) */
  const ejF = (e = {}) => `<div class="gp-ej"><input class="input" data-f="nombre" list="gpEjs" maxlength="60" autocomplete="off" placeholder="Ejercicio (ej. Sentadilla)" aria-label="Ejercicio" value="${esc(e.nombre || "")}">
      <div class="gp-ej-n"><label><small>Series</small><input class="input" data-f="series" inputmode="numeric" maxlength="2" value="${esc(e.series ?? 3)}"></label>
        <label><small>Reps</small><input class="input" data-f="reps" maxlength="12" value="${esc(e.reps ?? "10")}"></label>
        <label><small>Desc. (s)</small><input class="input" data-f="descanso" inputmode="numeric" maxlength="3" value="${esc(e.descanso ?? 60)}"></label>
        <button type="button" class="btn btn-sm" data-ru="quitar-ej" aria-label="Quitar ejercicio">✕</button></div>
      <div class="gp-ej-x"><label><small>Músculo</small><select class="input" data-f="musculo"><option value="">—</option>${Object.entries(window.MUSCULOS || {}).map(([k, t]) => `<option value="${k}" ${e.musculo === k ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <label><small>Sube (kg)</small><input class="input" data-f="inc" inputmode="decimal" maxlength="4" value="${esc(e.inc ?? 2.5)}"></label>
        <label class="gp-chk"><input type="checkbox" data-f="base" ${e.base ? "checked" : ""}>Básico</label><label class="gp-chk"><input type="checkbox" data-f="tiempo" ${e.tiempo ? "checked" : ""}>En segundos</label></div></div>`;
  const diaF = (d = {}) => `<div class="gp-dia"><div class="gp-dia-h"><input class="input" data-f="dnombre" maxlength="40" aria-label="Nombre del día" placeholder="Día 1 · Pecho y tríceps" value="${esc(d.nombre || "")}"><button type="button" class="btn btn-sm btn-danger" data-ru="quitar-dia">Quitar</button></div>
      <div class="gp-dia-x"><label><small>Día de la semana</small><select class="input" data-f="semana"><option value="">Sin día fijo</option>${["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"].map((t, n) => `<option value="${n}" ${d.semana === n ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label><small>Cardio (opcional)</small><input class="input" data-f="cardio" maxlength="60" placeholder="Caminadora 20 min" value="${esc(d.cardio || "")}"></label></div>
      <div class="gp-ejs">${(d.ejercicios?.length ? d.ejercicios : [{}]).map(ejF).join("")}</div><button type="button" class="btn btn-sm" data-ru="mas-ej">+ Ejercicio</button></div>`;
  function formPropia(id) {
    const r = id ? R().propias.find(x => x.id === id) : { nombre: "", objetivo: "", nivel: "principiante", dias: [{ nombre: "Día 1", ejercicios: [{}] }] }; if (!r) return;
    A.abrirCapa(`<div class="sp-card ru-form gp-edit"><h2>${id ? "Editar rutina" : "Nueva rutina"}</h2>
      <form class="sp-form" data-ru-f="propia" data-id="${esc(id || "")}" novalidate>
        <datalist id="gpEjs">${(window.EJERCICIOS_LISTA || []).map(n => `<option value="${esc(n)}">`).join("")}</datalist>
        <label class="field" for="miNom"><span>Nombre</span><input class="input" id="miNom" maxlength="60" value="${esc(r.nombre)}" placeholder="Mi rutina de fuerza"></label>
        <div class="sp-dos"><label class="field" for="miObj"><span>Objetivo</span><input class="input" id="miObj" maxlength="60" value="${esc(r.objetivo || "")}" placeholder="Ganar músculo"></label>
          <label class="field" for="miNiv"><span>Nivel</span><select class="input" id="miNiv">${Object.entries(NIVEL).map(([k, t]) => `<option value="${k}" ${r.nivel === k ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
        <label class="gp-chk gp-meso"><input type="checkbox" id="miMeso" ${r.mesociclo ? "checked" : ""}>Mesociclo de 5 semanas (RIR 3 → descarga)</label>
        <input type="hidden" id="miMesoIni" value="${esc(r.mesoInicio || "")}">
        <div id="miDias">${r.dias.map(diaF).join("")}</div>
        <button type="button" class="btn" data-ru="mas-dia">+ Agregar día</button>
        <button class="btn btn-primary" type="submit">Guardar rutina</button><button class="btn" type="button" data-a="cerrar">Cancelar</button></form></div>`);
    document.getElementById("miNom")?.focus();
  }

  function verRutina(r) {
    A.abrirCapa(`<div class="sp-card ru-form"><h2>${esc(r.nombre)}</h2><p class="ru-meta">${[r.objetivo, NIVEL[r.nivel]].filter(Boolean).map(esc).join(" · ")}</p>
      ${r.descripcion ? `<p class="sp-sub" style="margin:8px 0">${esc(r.descripcion)}</p>` : ""}
      ${r.dias.map(d => `<h3 class="ru-dia-t">${esc(d.nombre)}</h3><ul class="sp-lista">${d.ejercicios.map(e => `<li class="sp-fila"><span class="quien"><b>${esc(e.nombre)}</b><small>${e.series} × ${esc(e.reps)}${e.descanso ? ` · ${e.descanso} s` : ""}${e.nota ? ` · ${esc(e.nota)}` : ""}</small></span></li>`).join("")}</ul>`).join("")}
      <button class="btn btn-primary" type="button" data-a="cerrar" style="margin-top:14px">Cerrar</button></div>`);
  }

  function confirmarCompra(t) {
    const d = S.datos;
    A.abrirCapa(`<div class="sp-card"><h2>${esc(t.nombre)}</h2><p class="sp-sub">${t.nDias} día${t.nDias === 1 ? "" : "s"} · ${t.nEjercicios} ejercicios · acceso por ${t.vigenciaDias} días</p>
      <p class="mono" style="font-size:30px;font-weight:700;margin:0 0 10px;color:var(--accent)">${A.precio(t.precio)}</p>
      ${d.pagos?.tarjeta ? `<p class="sp-ayuda" style="margin-bottom:14px">Te llevamos a Mercado Pago para pagar con tu tarjeta. Al terminar, la rutina aparece en tu perfil.</p>
        <div class="sp-form"><button class="btn btn-primary" type="button" data-a="comprar-ok" data-id="${esc(t.paqueteId)}">${A.ico("tarjeta", 18)}Ir a pagar</button><button class="btn" type="button" data-a="cerrar">Atrás</button></div>`
      : `<p class="sp-ayuda" style="margin-bottom:14px">Este gimnasio aún no cobra con tarjeta aquí. Pídela en recepción${d.studio.telefono ? ` o llama al ${esc(d.studio.telefono)}` : ""} y te la activan en tu perfil.</p><button class="btn btn-primary" type="button" data-a="cerrar">Entendido</button>`}</div>`);
  }

  /* ---------- Progreso ---------- */
  function sparkline(puntos) {
    if (puntos.length < 2) return "";
    const W = 300, H = 64, p = 6, min = Math.min(...puntos.map(x => x.v)), max = Math.max(...puntos.map(x => x.v)), rango = max - min || 1;
    const xy = puntos.map((x, i) => [p + i * (W - 2 * p) / (puntos.length - 1), H - p - (x.v - min) / rango * (H - 2 * p)]);
    return `<svg class="ru-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tu peso a lo largo del tiempo, de ${num(puntos[0].v)} a ${num(puntos.at(-1).v)} kilos"><polyline points="${xy.map(a => a.map(n => n.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--accent)"/>`).join("")}</svg>`;
  }
  function marcas() {
    const m = new Map();
    for (const s of R().sesiones) for (const e of s.ejercicios) for (const x of e.series) { const a = m.get(e.nombre); if (!a || x.kg > a.kg || (x.kg === a.kg && x.reps > a.reps)) m.set(e.nombre, { kg: x.kg, reps: x.reps, fecha: s.fecha }); }
    return [...m].filter(([, v]) => v.kg > 0).sort((a, b) => b[1].fecha.localeCompare(a[1].fecha)).slice(0, 6);
  }
  function historialHtml(rt) {
    const ss = rt.sesiones.slice(0, 10); if (!ss.length) return "";
    const durTxt = m => m ? (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`) : "—";
    return `<section class="sp-card"><h2>Historial</h2><table class="en-historial"><thead><tr><th>Fecha</th><th>Día</th><th>Series</th><th>Volumen</th><th>Tiempo</th></tr></thead><tbody>${ss.map(x => `<tr><td>${esc(A.fechaCorta(x.fecha))}</td><td>${esc(x.dia)}</td><td>${x.ejercicios.reduce((n, e) => n + e.series.length, 0)}</td><td>${(x.vol || 0).toLocaleString("es-MX")} kg</td><td>${durTxt(x.dur)}</td></tr>`).join("")}</tbody></table></section>`;
  }
  function pestanaProgreso() {
    const rt = R(), ms = rt.medidas, pesos = ms.filter(m => m.peso != null).map(m => ({ v: m.peso })).reverse(), mk = marcas();
    return `<section class="sp-card"><h2>Tus medidas</h2>
        ${pesos.length ? `<p class="ru-peso"><b>${num(pesos.at(-1).v)} kg</b>${pesos.length > 1 ? `<small>${pesos.at(-1).v - pesos[0].v > 0 ? "+" : ""}${num(pesos.at(-1).v - pesos[0].v)} kg desde tu primer registro</small>` : ""}</p>${sparkline(pesos)}` : `<p class="sp-sub" style="margin:0 0 8px">Anota tu peso para ver cómo avanzas.</p>`}
        <form class="sp-form" data-ru-f="medida" novalidate>
          <div class="ru-tres"><label class="field" for="ruPeso"><span>Peso (kg)</span><input class="input" id="ruPeso" inputmode="decimal" maxlength="6"></label>
            <label class="field" for="ruGrasa"><span>% grasa</span><input class="input" id="ruGrasa" inputmode="decimal" maxlength="5"></label>
            <label class="field" for="ruCint"><span>Cintura (cm)</span><input class="input" id="ruCint" inputmode="decimal" maxlength="6"></label></div>
          <button class="btn btn-primary" type="submit">Guardar medidas</button></form>
        ${ms.length ? `<ul class="sp-lista" style="margin-top:12px">${ms.slice(0, 5).map(m => `<li class="sp-fila"><span class="quien"><b>${esc(A.fechaCorta(m.fecha))}</b><small>${[m.peso != null ? `${num(m.peso)} kg` : "", m.grasa != null ? `${num(m.grasa)} % grasa` : "", m.cintura != null ? `cintura ${num(m.cintura)} cm` : ""].filter(Boolean).join(" · ")}</small></span>
          <button class="btn btn-sm" type="button" data-ru="borrar" data-id="${esc(m.id)}" aria-label="Borrar registro">Quitar</button></li>`).join("")}</ul>` : ""}</section>
      ${mk.length ? `<section class="sp-card"><h2>Tus mejores marcas</h2><ul class="sp-lista">${mk.map(([n, v]) => `<li class="sp-fila"><span class="quien"><b>${esc(n)}</b><small>${esc(A.fechaCorta(v.fecha))}</small></span><b class="num">${num(v.kg)} kg × ${v.reps}</b></li>`).join("")}</ul></section>` : ""}
      ${historialHtml(rt)}
      <section class="sp-card"><h2>Entrenamientos recientes</h2>${rt.sesiones.length ? `<ul class="sp-lista">${rt.sesiones.slice(0, 8).map(s => `<li class="sp-fila ru-fila"><span class="quien"><b>${esc(s.dia)}</b><small>${esc(A.diaTxt(s.fecha))} · ${esc(s.rutina)}</small><small>${s.ejercicios.length} ejercicio${s.ejercicios.length === 1 ? "" : "s"} · ${s.ejercicios.reduce((n, e) => n + e.series.length, 0)} series</small></span>
          <button class="btn btn-sm" type="button" data-ru="borrar" data-id="${esc(s.id)}" aria-label="Borrar entrenamiento">Quitar</button></li>`).join("")}</ul>` : `<p class="sp-vacio">Todavía no registras entrenamientos.</p>`}</section>`;
  }

  /* ---------- Perfil ---------- */
  function pestanaPerfil() {
    const p = R().perfil, peso = R().medidas.find(m => m.peso != null)?.peso, imc = peso && p.estatura ? peso / ((p.estatura / 100) ** 2) : null;
    return `<section class="sp-card"><h2>Tu perfil de entrenamiento</h2><p class="sp-sub" style="margin:0 0 10px">Tu entrenador lo ve para armarte mejor la rutina.</p>
      <form class="sp-form" data-ru-f="perfil" novalidate>
        <label class="field" for="ruObj"><span>Objetivo</span><input class="input" id="ruObj" list="ruObjs" maxlength="80" value="${esc(p.objetivo)}" placeholder="Ganar músculo, bajar grasa…"><datalist id="ruObjs"><option value="Ganar músculo"><option value="Bajar grasa"><option value="Ganar fuerza"><option value="Mejorar condición"><option value="Mantenerme activo"></datalist></label>
        <div class="sp-dos"><label class="field" for="ruNivel"><span>Nivel</span><select class="input" id="ruNivel"><option value="">Sin definir</option>${Object.entries(NIVEL).map(([k, t]) => `<option value="${k}" ${p.nivel === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
          <label class="field" for="ruEst"><span>Estatura (cm)</span><input class="input" id="ruEst" inputmode="numeric" maxlength="3" value="${esc(p.estatura ?? "")}"></label></div>
        <label class="field" for="ruNotas"><span>Lesiones o cosas que cuidar</span><textarea class="input" id="ruNotas" maxlength="300" rows="3" placeholder="Rodilla, hombro, embarazo…">${esc(p.notas)}</textarea></label>
        <button class="btn btn-primary" type="submit">Guardar perfil</button></form>
      ${imc ? `<p class="sp-ayuda" style="margin-top:12px">Con tu último peso (${num(peso)} kg) y tu estatura, tu IMC es ${imc.toFixed(1)}. Es solo una referencia: no distingue músculo de grasa.</p>` : ""}</section>`;
  }

  /* ---------- vista ---------- */
  A.vistas.rutina = () => {
    if (!R()) return `<section class="sp-card"><p class="sp-vacio">Las rutinas no están disponibles.</p></section>`;
    const cuerpo = { hoy: pestanaHoy, rutinas: pestanaRutinas, progreso: pestanaProgreso, perfil: pestanaPerfil }[M.tab]();
    return `<div class="ru-tabs" role="group" aria-label="Mi rutina">${TABS.map(([k, t]) => `<button type="button" data-ru="tab" data-t="${k}" aria-pressed="${M.tab === k}">${t}</button>`).join("")}</div>${cuerpo}`;
  };

  /* ---------- acciones ---------- */
  const refrescar = async () => { await A.cargar(); A.render(); };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-ru]"); if (!b || !S.datos?.rutinas) return;
    const a = b.dataset.ru;
    if (a === "tab") { M.tab = b.dataset.t; A.render(); return scrollTo(0, 0); }
    if (a === "dia") { M.dia[b.dataset.r] = Number(b.dataset.n); return A.render(); }
    if (a === "registrar") { const r = rutina(b.dataset.r); return r && A.abrirCapa(formSesion(r, Number(b.dataset.n))); }
    if (a === "serie") {
      const caja = b.closest(".ru-ej"), filas = caja.querySelectorAll(".ru-serie"); if (filas.length >= 12) return;
      const f = filas[filas.length - 1].cloneNode(true); f.querySelector(".ru-n").textContent = filas.length + 1;
      f.querySelectorAll("input").forEach(i => { i.value = ""; }); return caja.querySelector(".ru-series").appendChild(f);
    }
    if (a === "copiar") { document.querySelectorAll(".ru-form input[data-ru-r],.ru-form input[data-ru-k]").forEach(i => { if (!i.value && /^\d+([.,]\d+)?$/.test(i.placeholder)) i.value = i.placeholder; }); return; }
    if (a === "ver") { const r = rutina(b.dataset.r); return r && verRutina(r); }
    if (a === "comprar") { const t = R().tienda.find(x => x.id === b.dataset.id); return t && confirmarCompra(t); }
    if (a === "svc-comprar") return confirmarServicio(b.dataset.t);
    if (a === "en-iniciar") return A.entreno.iniciar(b.dataset.r, Number(b.dataset.n));
    if (a === "en-continuar") return A.entreno.continuar();
    if (a === "en-descartar") return A.abrirCapa(`<div class="sp-card"><h2>¿Descartar el entreno?</h2><p class="sp-ayuda" style="margin-bottom:14px">Se pierde lo que llevabas anotado de esa sesión.</p>
      <div class="sp-form"><button class="btn btn-danger" type="button" data-ru="en-descartar-ok">Sí, descartarlo</button><button class="btn" type="button" data-a="cerrar">No, seguir</button></div></div>`);
    if (a === "en-descartar-ok") { A.cerrarCapa(); return A.entreno.descartar(); }
    if (a === "propia-pagar") return A.hacer(async () => {
      const j = await A.api("/rutina-propia/pagar", { metodo: "POST", cuerpo: { volver: location.origin + location.pathname }, sesion: true });
      location.href = j.url;
    }, { boton: b });
    if (a === "propia-nueva") return formPropia(null);
    if (a === "propia-editar") return formPropia(b.dataset.r);
    if (a === "propia-borrar") { const r = R().propias.find(x => x.id === b.dataset.r); if (!r) return;
      return A.abrirCapa(`<div class="sp-card"><h2>¿Borrar «${esc(r.nombre)}»?</h2><p class="sp-ayuda" style="margin-bottom:14px">Tus entrenamientos ya anotados se conservan, pero la rutina desaparece.</p>
        <div class="sp-form"><button class="btn btn-danger" type="button" data-ru="propia-borrar-ok" data-r="${esc(r.id)}">Sí, borrar</button><button class="btn" type="button" data-a="cerrar">No, conservarla</button></div></div>`); }
    if (a === "propia-borrar-ok") return A.hacer(async () => { await A.api(`/mis-rutinas/${encodeURIComponent(b.dataset.r)}`, { metodo: "DELETE", sesion: true }); A.cerrarCapa(); await refrescar(); }, { ok: "Rutina borrada", boton: b });
    if (a === "mas-dia") { const caja = document.getElementById("miDias"); if (caja.children.length >= 7) return A.aviso("Máximo 7 días por rutina."); caja.insertAdjacentHTML("beforeend", diaF({ nombre: `Día ${caja.children.length + 1}` })); return caja.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    if (a === "quitar-dia") { const caja = document.getElementById("miDias"); return caja.children.length > 1 ? b.closest(".gp-dia").remove() : A.aviso("La rutina necesita al menos un día."); }
    if (a === "mas-ej") { const caja = b.previousElementSibling; if (caja.children.length >= 15) return A.aviso("Máximo 15 ejercicios por día."); caja.insertAdjacentHTML("beforeend", ejF()); return caja.lastElementChild.querySelector("input").focus(); }
    if (a === "quitar-ej") { const caja = b.closest(".gp-ejs"), fila = b.closest(".gp-ej"); return caja.children.length > 1 ? fila.remove() : fila.querySelector('[data-f="nombre"]').value = ""; }
    if (a === "activar") return A.hacer(async () => { await A.api("/rutina/activar", { metodo: "POST", cuerpo: { rutinaId: b.dataset.r }, sesion: true }); M.tab = "hoy"; await refrescar(); }, { ok: "Listo, esa es tu rutina ahora", boton: b });
    if (a === "borrar") return A.hacer(async () => { await A.api(`/progreso/${encodeURIComponent(b.dataset.id)}/borrar`, { metodo: "POST", cuerpo: {}, sesion: true }); await refrescar(); }, { ok: "Registro quitado", boton: b });
  });

  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-ru-f]"); if (!f) return;
    e.preventDefault(); const boton = f.querySelector('[type="submit"]'), v = id => document.getElementById(id)?.value.trim() || "";
    const tipo = f.dataset.ruF;
    if (tipo === "sesion") return A.hacer(async () => {
      const ejercicios = [...f.querySelectorAll(".ru-ej")].map(c => ({ i: Number(c.dataset.i), series: [...c.querySelectorAll(".ru-serie")].map(s => ({ reps: s.querySelector("[data-ru-r]").value, kg: s.querySelector("[data-ru-k]").value })).filter(s => s.reps.trim()) })).filter(x => x.series.length);
      if (!ejercicios.length) throw new Error("Anota al menos una serie con sus repeticiones.");
      await A.api("/progreso/sesion", { metodo: "POST", cuerpo: { rutinaId: f.dataset.r, dia: Number(f.dataset.n), ejercicios, nota: v("ruNota") }, sesion: true });
      M.dia[f.dataset.r] = (Number(f.dataset.n) + 1) % rutina(f.dataset.r).dias.length;   // mañana toca el siguiente día
      A.cerrarCapa(); await refrescar();
    }, { ok: "Entrenamiento guardado 💪", boton });
    if (tipo === "medida") return A.hacer(async () => {
      await A.api("/progreso/medida", { metodo: "POST", cuerpo: { peso: v("ruPeso"), grasa: v("ruGrasa"), cintura: v("ruCint") }, sesion: true }); await refrescar();
    }, { ok: "Medidas guardadas", boton });
    if (tipo === "propia") return A.hacer(async () => {
      const g = (el, k) => el.querySelector(`[data-f="${k}"]`)?.value ?? "", id = f.dataset.id || `mi-${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
      const ck = (el, k) => !!el.querySelector(`[data-f="${k}"]`)?.checked;
      const dias = [...f.querySelectorAll(".gp-dia")].map(d => ({ nombre: g(d, "dnombre"), semana: g(d, "semana"), cardio: g(d, "cardio"),
        ejercicios: [...d.querySelectorAll(".gp-ej")].map(x => ({ nombre: g(x, "nombre"), series: g(x, "series"), reps: g(x, "reps"), descanso: g(x, "descanso"), musculo: g(x, "musculo"), inc: g(x, "inc"), base: ck(x, "base"), tiempo: ck(x, "tiempo") })) }));
      await A.api(`/mis-rutinas/${encodeURIComponent(id)}`, { metodo: "PUT", cuerpo: { data: { nombre: v("miNom"), objetivo: v("miObj"), nivel: v("miNiv"), mesociclo: document.getElementById("miMeso").checked, mesoInicio: v("miMesoIni"), dias } }, sesion: true });
      A.cerrarCapa(); M.tab = "rutinas"; await refrescar();
    }, { ok: "Rutina guardada 💪", boton });
    if (tipo === "perfil") return A.hacer(async () => {
      await A.api("/perfil", { metodo: "POST", cuerpo: { objetivo: v("ruObj"), nivel: v("ruNivel"), estatura: v("ruEst"), notas: v("ruNotas") }, sesion: true }); await refrescar();
    }, { ok: "Perfil guardado", boton });
  });
})();
