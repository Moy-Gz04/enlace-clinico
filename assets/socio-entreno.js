/* Portal de socios · gimnasio: MODO ENTRENO guiado (basado en el módulo de gimnasio de Juan OS, sin IA).
   Te lleva serie por serie: calentamiento → ejercicios → descanso con cronómetro → cardio (si el día lo trae) → estiramiento → resumen.
   - Sugiere el peso con sobrecarga progresiva (si completaste todas las series en el tope del rango, sube; si quedaste abajo, mantiene).
   - Muestra lo de la última vez, detecta récords (1RM estimado), cambia kg/lb por ejercicio y guarda una nota por ejercicio.
   - Puedes cambiar un ejercicio por otro del mismo músculo, dejarlo para después, agregar series extra, ordenar o agregar ejercicios del día
     y armar un día libre por grupo muscular.
   El avance se guarda en el celular (localStorage) mientras entrenas; al terminar se manda una sola sesión a /api/socio/progreso/sesion.
   Se monta sobre socio.js y socio-rutinas.js con window.SocioApp. */
(() => {
  "use strict";
  const A = window.SocioApp; if (!A) return;
  const { S, esc } = A;

  /* ---------- utilidades ---------- */
  const LB = 0.45359237, n1 = v => Math.round(v * 10) / 10, pad = n => String(n).padStart(2, "0");
  const kg2lb = k => Math.round((+k || 0) / LB * 2) / 2, lb2kg = l => Math.round((+l || 0) * LB * 100) / 100;
  const pesoIn = v => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isNaN(x) ? null : x; };
  const clave = v => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
  const enU = (r, u) => u === "lb" ? (r.lb != null && r.lb !== "" ? +r.lb : kg2lb(r.kg)) : n1(+r.kg || 0);
  const incU = (e, u) => u === "lb" ? (e.inc >= 2.5 ? 5 : e.inc > 0 ? 2.5 : 0) : (e.inc || 0);
  function ponPeso(r, v, u) { if (v == null || v === "") { r.kg = 0; delete r.lb; return; } if (u === "lb") { r.lb = +v; r.kg = lb2kg(v); } else { r.kg = +v; delete r.lb; } }
  const e1rm = (kg, reps) => (+kg || 0) * (1 + (+reps || 0) / 30);
  const mmss = ms => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${pad(t % 60)}`; };
  const hms = ms => { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600); return (h ? h + ":" : "") + `${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`; };
  const RT = () => S.datos.rutinas, PREFS = () => RT().prefs || (RT().prefs = { unidades: {}, notas: {}, descansos: {} });
  const unidad = nombre => PREFS().unidades[clave(nombre)] === "lb" ? "lb" : "kg";
  const rango = e => { const m = String(e.reps || "").match(/^(\d+)\s*[-–]\s*(\d+)$/), u = parseInt(e.reps, 10); return m ? [+m[1], Math.max(+m[1], +m[2])] : u > 0 ? [u, u] : [8, 12]; };
  const descanso = e => PREFS().descansos[clave(e.nombre)] || e.descanso || (e.base ? 120 : 75);
  const MUSC = () => window.MUSCULOS || {}, BIB = () => window.BIBLIOTECA || [];
  const CAL_MS = 5 * 60000, EST_MS = 5 * 60000, CARDIO_MS = 25 * 60000;
  const RIR = { 1: "RIR 3", 2: "RIR 2", 3: "RIR 1", 4: "RIR 0-1", 5: "Descarga · mitad de series, RIR 3" };

  /* ---------- historial: lo que hizo la última vez ---------- */
  const historial = () => RT().sesiones || [];
  function ultimaVez(nombre) {
    const k = clave(nombre);
    for (const s of historial()) { const e = s.ejercicios.find(x => clave(x.nombre) === k); if (e && e.series.length) return { fecha: s.fecha, sets: e.series }; }
    return null;
  }
  function mejor1rm(nombre, excluir) {
    const k = clave(nombre); let m = 0;
    for (const s of historial()) for (const e of s.ejercicios) if (clave(e.nombre) === k && !e.tiempo) for (const x of e.series) if (x.kg > 0) m = Math.max(m, e1rm(x.kg, x.reps));
    if (W) for (const e of W.lista) if (clave(e.nombre) === k && !e.tiempo) (W.sets[e.uid] || []).forEach(r => { if (r !== excluir && r.ok && +r.kg > 0) m = Math.max(m, e1rm(r.kg, r.reps)); });
    return m;
  }
  const setTxt = (x, e) => { const u = unidad(e.nombre), seg = e.tiempo; return `${seg ? "" : enU(x, u) + (u === "lb" ? " lb" : " kg") + "×"}${+x.reps}${seg ? " s" : ""}`; };

  /* sobrecarga progresiva: igual que en Juan OS (sube cuando completas todas las series en el tope del rango) */
  function sugerencia(e, last, u) {
    if (!last) return { t: "Primera vez: elige un peso que te deje unas 3 reps en reserva", c: "", w: null };
    const sets = last.sets, [mn, mx] = rango(e), ru = e.tiempo ? " s" : " reps", inc = incU(e, u), w = Math.max(...sets.map(s => enU(s, u)));
    const full = sets.length >= e.series && sets.slice(0, e.series).every(s => +s.reps >= mx);
    if (!inc) return full ? { t: e.tiempo ? "Agrega segundos o lastre" : "Agrega reps o lastre", c: "up", w } : { t: `Busca ${mx}${ru} en todas las series`, c: "", w };
    if (full) return { t: `Sube a ${n1(w + inc)} ${u}`, c: "up", w: n1(w + inc) };
    if (sets.some(s => +s.reps < mn)) return { t: `Mantén ${w} ${u}; quedaste bajo el rango`, c: "down", w };
    return { t: `Mantén ${w} ${u} y busca ${mx}${ru}`, c: "", w };
  }
  function objetivo(e, si) {
    const u = unidad(e.nombre), last = ultimaVez(e.nombre), sg = sugerencia(e, last, u), prev = (W.sets[e.uid] || [])[si - 1];
    return { u, last, sg, reps: rango(e), lastSet: last && last.sets[si], w: si > 0 && prev && prev.ok ? enU(prev, u) : sg.w };
  }

  /* ---------- estado del entreno ---------- */
  let W = null, tmr = null, audio = null, wake = null, uidN = 0, ui = null;
  const llave = () => `entreno:${new URLSearchParams(location.search).get("s") || ""}:${S.datos?.socio?.numero || ""}`;
  const guardar = () => { try { W ? localStorage.setItem(llave(), JSON.stringify(W)) : localStorage.removeItem(llave()); } catch (_) {} };
  const nuevoUid = () => `u${Date.now().toString(36)}${++uidN}`;
  const sets = e => W.sets[e.uid] || (W.sets[e.uid] = []);
  const nSets = e => Math.max(e.series, sets(e).length);
  const hechas = e => sets(e).filter(x => x.ok).length;
  const primInc = e => { const ss = sets(e), n = nSets(e); for (let i = 0; i < n; i++) if (!(ss[i] && ss[i].ok)) return i; return -1; };
  const totalSets = () => W.lista.reduce((a, e) => a + nSets(e), 0), totalHechas = () => W.lista.reduce((a, e) => a + Math.min(hechas(e), nSets(e)), 0);
  const volumen = () => Math.round(W.lista.reduce((v, e) => e.tiempo ? v : v + sets(e).filter(x => x.ok).reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0), 0));
  const exAct = () => W.lista[Math.max(0, Math.min(W.ei, W.lista.length - 1))];
  const fila = (e, i) => { const ss = sets(e); while (ss.length <= i) ss.push({ kg: 0, reps: "", ok: false }); return ss[i]; };

  /* semana del mesociclo (opcional por rutina): 5 semanas, RIR 3 → 0-1 y descarga */
  function mesoTxt(r) {
    if (!r || !r.mesociclo || !r.mesoInicio) return "";
    const d = Math.round((A.aFecha(A.HOY()) - A.aFecha(r.mesoInicio)) / 864e5);
    if (d < 0) return `El mesociclo arranca en ${-d} día${d === -1 ? "" : "s"}`;
    const w = Math.floor(d / 7) % 5 + 1;
    return `Mesociclo ${Math.floor(d / 35) + 1} · Semana ${w} · ${RIR[w]}`;
  }

  function iniciar(rutinaId, diaIdx) {
    const r = RT().mias.find(x => x.id === rutinaId), dia = r && r.dias[diaIdx]; if (!r || !dia) return;
    desbloquearAudio();
    W = { v: 1, rutinaId: r.id, rutina: r.nombre, diaIdx, dia: dia.nombre, meso: mesoTxt(r), cardio: dia.cardio || "", inicio: Date.now(), fase: "cal", ei: 0, si: 0, t: Date.now(), sets: {}, skip: {}, exT: {}, draft: null, nota: "",
      lista: dia.ejercicios.map((e, i) => ({ ...e, i, uid: nuevoUid() })) };
    guardar(); abrir();
  }
  const hayBorrador = () => { try { const d = JSON.parse(localStorage.getItem(llave()) || "null"); return d && d.v === 1 && d.rutinaId && RT().mias.some(x => x.id === d.rutinaId) ? d : null; } catch (_) { return null; } };
  function continuar() { const d = hayBorrador(); if (!d) return; desbloquearAudio(); W = d; abrir(); }
  function descartar() { W = null; guardar(); cerrar(); A.render(); }

  /* ---------- sonido, pantalla encendida ---------- */
  function desbloquearAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (_) {} try { navigator.wakeLock?.request("screen").then(l => { wake = l; }).catch(() => {}); } catch (_) {} }
  function beep(n = 2) { if (!audio) return; for (let i = 0; i < n; i++) { const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + i * .22; o.frequency.value = 880; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.25, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + .18); o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + .2); } try { navigator.vibrate?.(n === 3 ? [120, 80, 120, 80, 200] : 160); } catch (_) {} }

  /* ---------- flujo ---------- */
  function goEx(ei, si) {
    ei = Math.max(0, Math.min(ei, W.lista.length - 1)); const e = W.lista[ei];
    if (si == null || si < 0) { si = primInc(e); if (si < 0) si = Math.max(0, nSets(e) - 1); }
    W.fase = "ex"; W.ei = ei; W.si = si; W.t = Date.now(); W.draft = null; delete W.skip[e.uid];
    (W.exT[e.uid] = W.exT[e.uid] || {}).ini = W.exT[e.uid]?.ini || Date.now();
  }
  function sigPos(sinActual) {
    const L = W.lista, ei = Math.max(0, Math.min(W.ei, L.length - 1));
    if (!sinActual) { const i = primInc(L[ei]); if (i >= 0) return { ei, si: i }; }
    const orden = L.map((_, i) => i), ord = orden.slice(ei + 1).concat(orden.slice(0, ei));
    const libre = ord.find(i => primInc(L[i]) >= 0 && !W.skip[L[i].uid]);
    if (libre != null) return { ei: libre, si: primInc(L[libre]) };
    return L.some(e => primInc(e) >= 0) ? "pend" : null;
  }
  function aCardio() { if (!W.cardio) return aEst(); W.fase = "cardio"; if (!W.cIni) { W.cIni = Date.now(); W.cb = false; A.aviso("¡Pesas terminadas! Ahora cardio."); } W.t = W.cIni; }
  function aEst() { W.fase = "est"; W.t = Date.now(); }
  function avanzar(e, conDescanso, sinActual) {
    const nx = sigPos(sinActual);
    if (nx === "pend") { W.fase = "pend"; W.t = Date.now(); }
    else if (!nx) aCardio();
    else if (conDescanso && descanso(e) > 0) { const d = descanso(e) * 1000; Object.assign(W, { fase: "rest", restEnd: Date.now() + d, restTot: d, next: nx }); }
    else goEx(nx.ei, nx.si);
  }
  function irAlPrimero() { const i = W.lista.findIndex(e => primInc(e) >= 0); if (i < 0) return aCardio(); goEx(i, primInc(W.lista[i])); }

  function terminarSet(boton) {
    const e = exAct(), u = unidad(e.nombre), pv = pesoIn(document.getElementById("woKg")?.value), reps = parseInt(document.getElementById("woReps")?.value, 10);
    if (!(reps > 0)) return A.aviso(`Escribe ${e.tiempo ? "cuántos segundos" : "cuántas reps"} hiciste.`);
    const r = fila(e, W.si), era = !!r.ok;
    ponPeso(r, pv == null ? 0 : pv, u); r.reps = reps; r.ok = true; if (!era) r.t = Date.now();
    (W.exT[e.uid] = W.exT[e.uid] || {}).fin = Date.now();
    let pr = false;
    if (!era && !e.tiempo && +r.kg > 0) { const antes = mejor1rm(e.nombre, r); if (antes && e1rm(r.kg, r.reps) > antes + 1e-9) { pr = true; r.pr = true; } }
    avanzar(e, !era); W.draft = null; guardar(); pintar();
    if (pr) { A.aviso(`★ ¡Récord en ${e.nombre}! ${enU(r, u)} ${u} × ${reps}`); destello(); }
  }
  function terminarEntreno() {
    W.fase = "fin"; W.fin = Date.now(); guardar(); beep(3); destello(); pintar(); enviar();
  }
  async function enviar() {
    if (ui?.enviando || W?.guardado) return; ui = { ...(ui || {}), enviando: true, error: "" }; pintar();
    try {
      const ejercicios = W.lista.map(e => ({ i: e.i != null && !e.sub ? e.i : undefined, nombre: e.i != null && !e.sub ? undefined : e.nombre, sub: e.sub || undefined, tiempo: e.tiempo || undefined,
        series: sets(e).filter(x => x.ok).map(x => ({ reps: x.reps, kg: x.kg || 0 })) })).filter(x => x.series.length);
      if (!ejercicios.length) { W.guardado = { vacio: true }; ui.enviando = false; return pintar(); }
      const j = await A.api("/progreso/sesion", { metodo: "POST", sesion: true, cuerpo: { rutinaId: W.rutinaId, dia: W.diaIdx, fecha: A.ymd(new Date(W.inicio)), inicio: W.inicio, fin: W.fin, cardio: !!W.cardioOk, nota: W.nota || "", titulo: W.libre ? W.dia : undefined, ejercicios } });
      W.guardado = { prs: j.prs || [], id: j.sesion.id }; guardar();
      A.cargar().then(() => { if (S.vista === "rutina") A.render(); });
    } catch (e) { ui.error = e.message; }
    ui.enviando = false; pintar();
  }

  /* ---------- sustituir, agregar y ordenar ejercicios ---------- */
  function alternativas(e, m) {
    const mm = m || e.musculo, en = new Set(W.lista.map(x => clave(x.nombre)));
    if (!mm) return [];
    return BIB().filter(x => x.m === mm && !en.has(clave(x.n)) && (!e || clave(x.n) !== clave(e.nombre)))
      .map(x => ({ x, h: !!ultimaVez(x.n) })).sort((a, b) => (b.h - a.h) || ((b.x.b ? 1 : 0) - (a.x.b ? 1 : 0))).slice(0, 9).map(o => o.x);
  }
  const deBib = (x, extra = {}) => ({ nombre: x.n, series: x.s, reps: x.r[0] === x.r[1] ? String(x.r[0]) : x.r.join("-"), descanso: x.b ? 120 : 75, nota: "", inc: x.inc, musculo: x.m, base: !!x.b, tiempo: x.u === "s", ...extra, uid: nuevoUid(), i: null });
  function sustituir(ei, nuevo) {
    const old = W.lista[ei], hechasOld = hechas(old), orig = old.sub || old.nombre;
    const ne = { ...nuevo, series: Math.max(1, (nuevo.series || old.series) - hechasOld), sub: orig === nuevo.nombre ? undefined : orig };
    if (hechasOld > 0) { old.series = hechasOld; sets(old).splice(hechasOld); W.lista.splice(ei + 1, 0, ne); ei++; }
    else { delete W.sets[old.uid]; W.lista[ei] = ne; }
    if (W.fase !== "cal" && W.fase !== "fin") goEx(ei, null);
    guardar();
  }
  function agregar(nuevo) { W.lista.push(nuevo); guardar(); }

  /* ---------- pantallas ---------- */
  let root = null;
  function abrir() {
    if (!root) { root = document.createElement("div"); root.id = "woRaiz"; document.body.appendChild(root); }
    document.body.classList.add("wo-abierto"); ui = { gm: null }; pintar(); tick();
  }
  function cerrar() { clearInterval(tmr); tmr = null; document.body.classList.remove("wo-abierto"); root?.remove(); root = null; ui = null; try { wake?.release(); } catch (_) {} wake = null; }
  function destello() { root?.classList.remove("wo-flash"); void root?.offsetWidth; root?.classList.add("wo-flash"); }

  const anillo = txt => { const C = (2 * Math.PI * 46).toFixed(1); return `<div class="wo-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" class="bg"/><circle id="woFg" cx="50" cy="50" r="46" class="fg" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><b id="woCd">--:--</b><small>${esc(txt)}</small></div>`; };
  const chip = (act, data, txt, on = false) => `<button type="button" class="wo-chip ${on ? "on" : ""}" data-wo="${act}" ${data}>${txt}</button>`;

  function pintar() {
    if (!root || !W) return;
    const L = W.lista, tot = totalSets(), done = totalHechas(); let body = "";
    if (W.fase === "cal") {
      body = `<p class="wo-eb">Fase 1 · Calentamiento</p><h2 class="wo-nombre">Prepárate</h2><p class="wo-mut">${esc(W.dia)}${W.meso ? " · " + esc(W.meso) : ""}</p>${anillo("restante")}
        <div class="wo-caja">5 min de cardio ligero, movilidad de las articulaciones que vas a usar y 2-3 series de aproximación en <b>${esc(L[0].nombre)}</b>.</div>
        <button class="btn btn-primary wo-xl" data-wo="empezar">Empezar ejercicios</button>
        <div class="wo-links"><button class="btn btn-sm" data-wo="lista">Ver rutina</button><button class="btn btn-sm" data-wo="libre">Otro grupo muscular…</button></div>`;
    } else if (W.fase === "ex") {
      const e = exAct(), n = nSets(e), o = objetivo(e, W.si), u = o.u, ss = sets(e), row = ss[W.si] || {}, dr = W.draft || {}, inc = incU(e, u) || (u === "lb" ? 5 : 2.5);
      const kgV = dr.kg != null ? dr.kg : row.ok ? enU(row, u) : o.w != null ? o.w : "", repV = dr.reps != null ? dr.reps : row.ok ? row.reps : o.reps[1];
      const rg = o.reps[0] === o.reps[1] ? o.reps[0] : o.reps.join("-"), otra = u === "lb" ? "kg" : "lb", nota = PREFS().notas[clave(e.nombre)] || "", dsc = descanso(e);
      body = `<p class="wo-eb">Ejercicio ${W.ei + 1} de ${L.length}${e.base ? " · básico" : ""}${e.sub ? " · en lugar de " + esc(e.sub) : ""}</p><h2 class="wo-nombre">${esc(e.nombre)}</h2>${e.nota ? `<p class="wo-mut">${esc(e.nota)}</p>` : ""}
        <div class="wo-fila"><span><b>Serie ${W.si + 1}</b> de ${n}${row.ok ? ` · <span class="wo-warn">corrigiendo</span>` : ""}</span><span class="wo-puntos">${Array.from({ length: n }, (_, i) => `<i class="${ss[i]?.ok ? "ok" : i === W.si ? "ya" : ""}"></i>`).join("")}</span></div>
        ${ss.some(x => x.ok) ? `<div class="wo-chips">${ss.map((x, i) => x.ok ? chip("ir", `data-si="${i}"`, `${i + 1}: ${esc(setTxt(x, e))}${x.pr ? " ★" : ""}`, i === W.si) : "").join("")}</div>` : ""}
        <div class="wo-obj"><div class="wo-caja"><small>Objetivo</small><b>${o.w != null ? o.w + " " + u + " × " : ""}${rg}${e.tiempo ? " s" : ""}</b></div><div class="wo-caja"><small>Última vez</small><b>${o.lastSet ? esc(setTxt(o.lastSet, e)) : "—"}</b></div></div>
        <span class="wo-sug ${o.sg.c}">${esc(o.sg.t)}</span>
        ${e.tiempo ? "" : `<label class="wo-lbl"><span class="wo-fila"><span>Peso (${u}) <em id="woEq"></em></span><button type="button" class="btn btn-sm" data-wo="unidad">Usar ${otra}</button></span>
          <span class="wo-paso"><button type="button" data-wo="paso" data-f="woKg" data-d="${-inc}" aria-label="Menos">−</button><input class="input" id="woKg" inputmode="decimal" data-wo-in="kg" value="${esc(kgV)}"><button type="button" data-wo="paso" data-f="woKg" data-d="${inc}" aria-label="Más">+</button></span></label>`}
        <label class="wo-lbl">${e.tiempo ? "Segundos" : "Repeticiones"}<span class="wo-paso"><button type="button" data-wo="paso" data-f="woReps" data-d="-1" aria-label="Menos">−</button><input class="input" id="woReps" inputmode="numeric" data-wo-in="reps" value="${esc(repV)}"><button type="button" data-wo="paso" data-f="woReps" data-d="1" aria-label="Más">+</button></span></label>
        <button class="btn btn-primary wo-xl" data-wo="serie">${row.ok ? "Guardar corrección ✓" : "Serie hecha ✓"}</button>
        ${row.ok ? `<button class="btn" data-wo="borrar-serie">Borrar esta serie</button>` : ""}
        <div class="wo-links"><button class="btn btn-sm" data-wo="cambiar" data-ei="${W.ei}">No puedo hacerlo · cambiar</button><button class="btn btn-sm" data-wo="despues">Para después →</button></div>
        <div class="wo-links"><button class="btn btn-sm" data-wo="anterior" ${W.ei === 0 ? "disabled" : ""}>← Anterior</button><button class="btn btn-sm" data-wo="extra">+ Serie extra</button><button class="btn btn-sm" data-wo="lista">Ver rutina</button></div>
        <div class="wo-fila wo-mini"><span>Descanso de este ejercicio: <b>${mmss(dsc * 1000)}</b></span><span class="wo-links"><button class="btn btn-sm" data-wo="desc" data-d="-15">−15 s</button><button class="btn btn-sm" data-wo="desc" data-d="15">+15 s</button></span></div>
        <input class="input wo-nota" id="woNota" data-wo-in="nota" maxlength="140" placeholder="Mi nota de este ejercicio (asiento, agarre, molestias…)" value="${esc(nota)}">`;
    } else if (W.fase === "rest") {
      const e = W.lista[W.next.ei] || exAct(), o = objetivo(e, W.next.si);
      body = `<p class="wo-eb">Descanso</p><h2 class="wo-nombre">Respira</h2>${anillo("descanso")}
        <div class="wo-links"><button class="btn" data-wo="menos15">−15 s</button><button class="btn" data-wo="mas30">+30 s</button><button class="btn" data-wo="saltar">Saltar descanso</button></div>
        <div class="wo-caja"><small>Siguiente</small><b>${esc(e.nombre)}</b><span class="wo-mut">Serie ${W.next.si + 1} de ${nSets(e)} · ${o.w != null ? o.w + " " + o.u + " × " : ""}${o.reps[0] === o.reps[1] ? o.reps[0] : o.reps.join("-")}</span></div>
        <div class="wo-links"><button class="btn btn-sm" data-wo="lista">Ver rutina</button><button class="btn btn-sm" data-wo="cambiar" data-ei="${W.next.ei}">Cambiar el siguiente</button></div>`;
    } else if (W.fase === "pend") {
      const fal = L.map((e, i) => ({ e, i })).filter(x => primInc(x.e) >= 0);
      body = `<p class="wo-eb">Antes de terminar</p><h2 class="wo-nombre">Te ${fal.length === 1 ? "falta 1 ejercicio" : `faltan ${fal.length} ejercicios`}</h2><p class="wo-mut">Los dejaste para después. Toca uno para hacerlo ahora.</p>
        <div class="wo-lista">${fal.map(x => `<div class="wo-caja wo-fila"><span><b>${esc(x.e.nombre)}</b><br><small>${hechas(x.e)}/${nSets(x.e)} series</small></span><button class="btn btn-sm btn-primary" data-wo="ir-ex" data-ei="${x.i}">Hacer ahora</button></div>`).join("")}</div>
        <button class="btn wo-xl" data-wo="a-cardio">Ya no los hago · continuar</button>`;
    } else if (W.fase === "cardio") {
      body = `<p class="wo-eb">Fase final · Cardio</p><h2 class="wo-nombre">${esc(W.cardio)}</h2>${anillo("meta 20-25 min")}<div class="wo-caja">Te aviso a los 20 minutos.</div>
        <button class="btn btn-primary wo-xl" data-wo="cardio-fin" data-ok="1">Terminar cardio</button><button class="btn" data-wo="cardio-fin" data-ok="0">Hoy no hago cardio</button>
        <div class="wo-links"><button class="btn btn-sm" data-wo="lista">Volver a un ejercicio</button></div>`;
    } else if (W.fase === "est") {
      body = `<p class="wo-eb">Enfriamiento</p><h2 class="wo-nombre">Estiramiento</h2>${anillo("restante")}<div class="wo-caja">Estira lo que trabajaste: 30-40 s por estiramiento, sin rebotes.</div>
        <button class="btn btn-primary wo-xl" data-wo="fin">Terminar entreno</button>`;
    } else body = resumen();
    const gm = ui?.gm ? modal() : "";
    root.innerHTML = `<div class="wo" role="dialog" aria-modal="true" aria-label="Modo entreno"><div class="wo-in">
      <div class="wo-top"><button class="btn btn-sm" data-wo="${W.fase === "fin" ? "cerrar" : "minimizar"}">${W.fase === "fin" ? "Cerrar" : "Minimizar"}</button><div class="wo-reloj" id="woReloj">${hms((W.fin || Date.now()) - W.inicio)}</div><span class="wo-mut num">${done}/${tot} series</span></div>
      <div class="wo-barra"><i style="width:${Math.min(100, done / Math.max(1, tot) * 100).toFixed(0)}%"></i></div>${body}</div>${gm}</div>`;
    eq(); pintaTick(Date.now());
  }

  function resumen() {
    const L = W.lista, vol = volumen(), prev = historial().find(s => s.rutinaId === W.rutinaId && s.dia === W.dia), pv = prev ? prev.vol || 0 : 0, g = W.guardado;
    const fal = L.filter(e => primInc(e) >= 0 && hechas(e) < e.series), prs = g?.prs || [];
    return `<p class="wo-eb">Sesión completa</p><h2 class="wo-nombre">${esc(W.dia)} terminado</h2>
      <div class="wo-obj wo-cuatro"><div class="wo-caja"><small>Duración</small><b>${hms((W.fin || Date.now()) - W.inicio)}</b></div><div class="wo-caja"><small>Series</small><b>${totalHechas()}</b></div>
        <div class="wo-caja"><small>Volumen</small><b>${vol.toLocaleString("es-MX")} kg</b></div><div class="wo-caja"><small>vs. ${prev ? esc(A.fechaCorta(prev.fecha)) : "anterior"}</small><b class="${pv && vol > pv ? "pr" : ""}">${pv ? (vol >= pv ? "+" : "") + Math.round((vol - pv) / pv * 100) + " %" : "primera vez"}</b></div></div>
      ${prs.length ? `<div class="wo-caja"><small class="pr">NUEVOS RÉCORDS</small><ul>${prs.map(x => `<li>★ ${esc(x.nombre)}: ${x.kg} kg × ${x.reps}</li>`).join("")}</ul></div>` : ""}
      ${fal.length ? `<div class="wo-caja"><small>Quedó sin terminar</small><span>${fal.map(e => `${esc(e.nombre)} (${hechas(e)}/${e.series})`).join(" · ")}</span></div>` : ""}
      <div class="wo-caja"><small>Tiempo por ejercicio</small><table class="wo-tbl"><tbody>${L.map(e => { const t = W.exT[e.uid], ok = sets(e).filter(x => x.ok); return `<tr><td>${esc(e.nombre)}${e.sub ? `<br><small>en lugar de ${esc(e.sub)}</small>` : ""}</td><td>${ok.length ? ok.map(x => esc(setTxt(x, e))).join(" · ") : "—"}</td><td>${t && t.ini && t.fin ? mmss(t.fin - t.ini) : ""}</td></tr>`; }).join("")}</tbody></table></div>
      <textarea class="input" id="woNotaSes" data-wo-in="nota-ses" maxlength="160" rows="2" placeholder="Nota de la sesión (opcional)" ${g && !g.vacio ? "disabled" : ""}>${esc(W.nota || "")}</textarea>
      ${ui?.error ? `<p class="sp-err" role="alert">${esc(ui.error)}</p><button class="btn btn-primary wo-xl" data-wo="reintentar">Reintentar guardar</button>` : ""}
      ${ui?.enviando ? `<p class="wo-mut">Guardando tu entrenamiento…</p>` : g?.vacio ? `<p class="wo-mut">No marcaste ninguna serie, así que no se guardó nada.</p>` : g ? `<p class="wo-mut">✔ Guardado en tu progreso.</p>` : ""}
      <button class="btn ${g ? "btn-primary" : ""} wo-xl" data-wo="cerrar-fin" ${ui?.enviando ? "disabled" : ""}>Listo</button>`;
  }

  /* ventanas dentro del entreno: lista, cambiar ejercicio, agregar, día libre */
  function modal() {
    const g = ui.gm; let c = "";
    if (g.k === "lista") {
      c = `<h3>Rutina de hoy</h3><p class="wo-mut">${esc(W.dia)} · toca un ejercicio para ir a él.</p>
        <div class="wo-lista">${W.lista.map((e, i) => `<div class="wo-caja wo-fila"><button class="wo-ej" data-wo="ir-ex" data-ei="${i}"><b>${esc(e.nombre)}</b><small>${hechas(e)}/${nSets(e)} series · ${esc(e.reps)}${e.tiempo ? " s" : ""}${e.sub ? " · en lugar de " + esc(e.sub) : ""}</small></button>
          <span class="wo-mov"><button class="btn btn-sm" data-wo="subir" data-ei="${i}" ${i === 0 ? "disabled" : ""} aria-label="Subir">↑</button><button class="btn btn-sm" data-wo="bajar" data-ei="${i}" ${i === W.lista.length - 1 ? "disabled" : ""} aria-label="Bajar">↓</button>${hechas(e) ? "" : `<button class="btn btn-sm btn-danger" data-wo="quitar" data-ei="${i}" aria-label="Quitar">✕</button>`}</span></div>`).join("")}</div>
        <div class="wo-links"><button class="btn" data-wo="agregar">+ Agregar ejercicio</button><button class="btn" data-wo="libre">Otro grupo muscular…</button></div><button class="btn btn-primary" data-wo="cerrar-gm">Listo</button>`;
    } else if (g.k === "cambiar") {
      const e = W.lista[g.ei], m = g.m || e.musculo, alt = alternativas(e, m);
      c = `<h3>Cambiar ${esc(e.nombre)}</h3><p class="wo-mut">Elige el motivo y uno parecido del mismo músculo.</p>
        <div class="wo-chips">${["Está ocupado", "Me molesta o duele", "No hay ese equipo", "Quiero variar"].map(t => chip("motivo", `data-t="${esc(t)}"`, t, g.motivo === t)).join("")}</div>
        <div class="wo-chips">${Object.entries(MUSC()).map(([k, t]) => chip("musc", `data-m="${k}"`, esc(t), (g.m || e.musculo) === k)).join("")}</div>
        <div class="wo-lista">${alt.length ? alt.map(x => `<button class="wo-caja wo-ej" data-wo="elegir-alt" data-n="${esc(x.n)}"><b>${esc(x.n)}</b><small>${x.s} × ${x.r.join("-")}${x.b ? " · básico" : ""}${ultimaVez(x.n) ? " · ya lo has hecho" : ""}</small></button>`).join("") : `<p class="wo-mut">${m ? "No hay más ejercicios de ese músculo en la biblioteca." : "Elige un músculo para ver opciones."}</p>`}</div>
        <label class="wo-lbl">¿Otro? Escríbelo<input class="input" id="woOtro" maxlength="60" list="gpEjs" placeholder="Nombre del ejercicio"></label>
        <div class="wo-links"><button class="btn btn-primary" data-wo="elegir-otro">Usar este</button><button class="btn" data-wo="${g.de === "lista" ? "lista" : "cerrar-gm"}">Atrás</button></div>`;
    } else if (g.k === "agregar") {
      const m = g.m || "", alt = m ? BIB().filter(x => x.m === m && !W.lista.some(y => clave(y.nombre) === clave(x.n))).slice(0, 12) : [];
      c = `<h3>Agregar ejercicio</h3><div class="wo-chips">${Object.entries(MUSC()).map(([k, t]) => chip("musc-add", `data-m="${k}"`, esc(t), m === k)).join("")}</div>
        <div class="wo-lista">${alt.map(x => `<button class="wo-caja wo-ej" data-wo="add-bib" data-n="${esc(x.n)}"><b>${esc(x.n)}</b><small>${x.s} × ${x.r.join("-")}${x.b ? " · básico" : ""}</small></button>`).join("")}</div>
        <label class="wo-lbl">O escribe uno<input class="input" id="woOtro" maxlength="60" list="gpEjs" placeholder="Nombre del ejercicio"></label>
        <div class="wo-links"><button class="btn btn-primary" data-wo="add-libre">Agregar</button><button class="btn" data-wo="lista">Atrás</button></div>`;
    } else if (g.k === "libre") {
      c = `<h3>Otro grupo muscular</h3><p class="wo-mut">Hoy no quieres tu rutina normal: elige hasta 4 grupos y arma el día. Lo que ya hiciste se conserva.</p>
        <div class="wo-chips">${Object.entries(MUSC()).map(([k, t]) => chip("libre-m", `data-m="${k}"`, esc(t), g.sel.includes(k))).join("")}</div>
        <div class="wo-fila"><span>Ejercicios: <b>${g.n}</b></span><span class="wo-links"><button class="btn btn-sm" data-wo="libre-n" data-d="-1">−</button><button class="btn btn-sm" data-wo="libre-n" data-d="1">+</button></span></div>
        <button class="btn" data-wo="libre-armar">Armar rápido</button>
        ${g.prev ? `<div class="wo-lista">${g.prev.map((e, i) => `<div class="wo-caja wo-fila"><span><b>${esc(e.nombre)}</b><br><small>${e.series} × ${esc(e.reps)}${e.base ? " · básico" : ""}</small></span><button class="btn btn-sm btn-danger" data-wo="libre-quitar" data-i="${i}" aria-label="Quitar">✕</button></div>`).join("")}</div><button class="btn btn-primary" data-wo="libre-usar">Usar esta rutina</button>` : g.err ? `<p class="sp-err">${esc(g.err)}</p>` : ""}
        <button class="btn" data-wo="${g.de === "lista" ? "lista" : "cerrar-gm"}">Atrás</button>`;
    }
    return `<div class="wo-modal" data-wo="cerrar-gm-bg"><div class="wo-hoja" role="dialog" aria-modal="true">${c}<datalist id="gpEjs">${(window.EJERCICIOS_LISTA || []).map(n => `<option value="${esc(n)}">`).join("")}</datalist></div></div>`;
  }

  /* ---------- cronómetro ---------- */
  function eq() { const el = document.getElementById("woEq"), inp = document.getElementById("woKg"); if (!el || !inp) return; const u = unidad(exAct().nombre), x = pesoIn(inp.value); el.textContent = x ? (u === "lb" ? `≈ ${n1(lb2kg(x))} kg` : `≈ ${kg2lb(x)} lb`) : ""; }
  function pintaTick(now) {
    if (!W) return; const rl = document.getElementById("woReloj"); if (rl) rl.textContent = hms((W.fin || now) - W.inicio);
    const cd = document.getElementById("woCd"), fg = document.getElementById("woFg"); if (!cd) return;
    let left = 0, tot = 1, up = false;
    if (W.fase === "cal") { left = W.t + CAL_MS - now; tot = CAL_MS; }
    else if (W.fase === "rest") { left = W.restEnd - now; tot = Math.max(W.restTot || 0, left, 1); }
    else if (W.fase === "est") { left = W.t + EST_MS - now; tot = EST_MS; }
    else if (W.fase === "cardio") { up = true; left = now - W.t; tot = CARDIO_MS; }
    cd.textContent = mmss(left);
    if (fg) { const C = 2 * Math.PI * 46, frac = up ? Math.min(1, left / tot) : Math.max(0, left / tot); fg.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1)); }
  }
  function tick() {
    clearInterval(tmr);
    tmr = setInterval(() => {
      if (!W || W.fase === "fin") return clearInterval(tmr);
      const now = Date.now();
      if (W.fase === "cal" && now >= W.t + CAL_MS) { beep(); irAlPrimero(); guardar(); return pintar(); }
      if (W.fase === "rest" && now >= W.restEnd) { beep(3); goEx(W.next.ei, W.next.si); guardar(); return pintar(); }
      if (W.fase === "cardio" && !W.cb && now >= W.t + 20 * 60000) { W.cb = true; beep(); A.aviso("20 min de cardio: ya cumpliste el mínimo."); guardar(); }
      if (W.fase === "est" && now >= W.t + EST_MS) return terminarEntreno();
      pintaTick(now);
    }, 250);
  }

  /* ---------- eventos ---------- */
  const guardaPref = (() => { let t; return (tipo, nombre, valor) => { clearTimeout(t); t = setTimeout(() => A.api("/preferencias", { metodo: "POST", sesion: true, cuerpo: { tipo, clave: nombre, valor } }).catch(() => {}), tipo === "nota" ? 700 : 0); }; })();
  function accion(b, ev) {
    const a = b.dataset.wo, ds = b.dataset;
    const sinGm = () => { ui.gm = null; };
    switch (a) {
      case "minimizar": return cerrar();
      case "cerrar": case "cerrar-fin": return cerrar_fin();
      case "empezar": irAlPrimero(); break;
      case "serie": return terminarSet(b);
      case "paso": { const i = document.getElementById(ds.f), v = pesoIn(i.value) || 0, x = Math.max(0, Math.round((v + +ds.d) * 100) / 100); i.value = String(x); W.draft = { ...(W.draft || {}), [ds.f === "woKg" ? "kg" : "reps"]: i.value }; return eq(); }
      case "unidad": { const e = exAct(), u = unidad(e.nombre) === "lb" ? "kg" : "lb", v = pesoIn(document.getElementById("woKg")?.value);
        if (u === "lb") PREFS().unidades[clave(e.nombre)] = "lb"; else delete PREFS().unidades[clave(e.nombre)];
        W.draft = { ...(W.draft || {}), kg: v == null ? undefined : String(u === "lb" ? kg2lb(v) : n1(lb2kg(v))) }; guardaPref("unidad", e.nombre, u); break; }
      case "ir": goEx(W.ei, +ds.si); break;
      case "borrar-serie": { const e = exAct(), ss = sets(e); ss.splice(W.si, 1); goEx(W.ei, null); A.aviso("Serie borrada."); break; }
      case "extra": { const e = exAct(); fila(e, nSets(e)); goEx(W.ei, primInc(e)); A.aviso("Serie extra agregada."); break; }
      case "despues": { const e = exAct(); if (primInc(e) >= 0) W.skip[e.uid] = true; avanzar(e, false, true); if (W.fase === "ex") A.aviso(`${e.nombre} queda para después.`); break; }
      case "anterior": if (W.ei > 0) goEx(W.ei - 1, null); break;
      case "desc": { const e = exAct(), v = Math.max(30, Math.min(360, descanso(e) + +ds.d)); PREFS().descansos[clave(e.nombre)] = v; guardaPref("descanso", e.nombre, v); break; }
      case "mas30": W.restEnd += 30000; W.restTot = Math.max(W.restTot || 0, W.restEnd - Date.now()); guardar(); return pintaTick(Date.now());
      case "menos15": W.restEnd = Math.max(Date.now() + 1000, W.restEnd - 15000); guardar(); return pintaTick(Date.now());
      case "saltar": goEx(W.next.ei, W.next.si); break;
      case "a-cardio": aCardio(); break;
      case "cardio-fin": W.cardioOk = ds.ok !== "0"; W.cardioMs = Date.now() - W.t; aEst(); break;
      case "fin": return terminarEntreno();
      case "reintentar": ui.error = ""; return enviar();
      case "lista": ui.gm = { k: "lista" }; break;
      case "cerrar-gm": sinGm(); break;
      case "cerrar-gm-bg": if (ev.target !== b) return; sinGm(); break;
      case "ir-ex": sinGm(); goEx(+ds.ei, null); break;
      case "subir": case "bajar": { const i = +ds.ei, j = a === "subir" ? i - 1 : i + 1; if (j < 0 || j >= W.lista.length) return; const cur = exAct(); [W.lista[i], W.lista[j]] = [W.lista[j], W.lista[i]]; W.ei = W.lista.indexOf(cur); ui.gm = { k: "lista" }; break; }
      case "quitar": { if (W.lista.length <= 1) return A.aviso("El entreno necesita al menos un ejercicio."); const i = +ds.ei, cur = exAct(); delete W.sets[W.lista[i].uid]; W.lista.splice(i, 1); W.ei = Math.max(0, Math.min(W.lista.indexOf(cur) >= 0 ? W.lista.indexOf(cur) : i, W.lista.length - 1)); ui.gm = { k: "lista" }; break; }
      case "cambiar": ui.gm = { k: "cambiar", ei: +ds.ei, m: "", motivo: "", de: ui.gm?.k === "lista" ? "lista" : null }; break;
      case "motivo": ui.gm.motivo = ds.t; break;
      case "musc": ui.gm.m = ds.m; break;
      case "elegir-alt": { const x = BIB().find(y => y.n === ds.n); if (!x) return; sustituir(ui.gm.ei, deBib(x, { nota: ui.gm.motivo ? `Cambio: ${ui.gm.motivo.toLowerCase()}` : "" })); sinGm(); A.aviso(`Ahora: ${x.n}`); break; }
      case "elegir-otro": { const n = document.getElementById("woOtro").value.trim(); if (n.length < 3) return A.aviso("Escribe el nombre del ejercicio."); const old = W.lista[ui.gm.ei], x = BIB().find(y => clave(y.n) === clave(n));
        sustituir(ui.gm.ei, x ? deBib(x) : { nombre: n.slice(0, 60), series: old.series, reps: old.reps, descanso: old.descanso, nota: "", inc: old.inc, musculo: old.musculo, base: false, tiempo: false, uid: nuevoUid(), i: null }); sinGm(); A.aviso(`Ahora: ${n}`); break; }
      case "agregar": ui.gm = { k: "agregar", m: "" }; break;
      case "musc-add": ui.gm.m = ds.m; break;
      case "add-bib": { const x = BIB().find(y => y.n === ds.n); if (x) { agregar(deBib(x)); ui.gm = { k: "lista" }; A.aviso(`Agregado: ${x.n}`); } break; }
      case "add-libre": { const n = document.getElementById("woOtro").value.trim(); if (n.length < 3) return A.aviso("Escribe el nombre del ejercicio."); if (W.lista.length >= 20) return A.aviso("Máximo 20 ejercicios."); const x = BIB().find(y => clave(y.n) === clave(n));
        agregar(x ? deBib(x) : { nombre: n.slice(0, 60), series: 3, reps: "10", descanso: 75, nota: "", inc: 2.5, musculo: "", base: false, tiempo: false, uid: nuevoUid(), i: null }); ui.gm = { k: "lista" }; break; }
      case "libre": ui.gm = { k: "libre", sel: [], n: 6, prev: null, err: "", de: ui.gm?.k === "lista" ? "lista" : null }; break;
      case "libre-m": { const g = ui.gm; g.sel = g.sel.includes(ds.m) ? g.sel.filter(x => x !== ds.m) : [...g.sel, ds.m].slice(0, 4); g.prev = null; break; }
      case "libre-n": ui.gm.n = Math.max(3, Math.min(10, ui.gm.n + +ds.d)); ui.gm.prev = null; break;
      case "libre-armar": { const g = ui.gm; if (!g.sel.length) return A.aviso("Elige al menos un grupo muscular."); g.prev = armarRapido(g.sel, g.n); g.err = g.prev.length ? "" : "No encontré ejercicios para eso."; break; }
      case "libre-quitar": { const g = ui.gm; g.prev.splice(+ds.i, 1); if (!g.prev.length) g.prev = null; break; }
      case "libre-usar": { const g = ui.gm, hechosL = W.lista.filter(e => hechas(e) > 0).map(e => ({ ...e, series: Math.max(hechas(e), 1) })); const nuevaL = [...hechosL, ...g.prev];
        W.lista.forEach(e => { if (!hechas(e)) delete W.sets[e.uid]; }); W.lista = nuevaL; W.dia = "Libre · " + g.sel.map(m => MUSC()[m] || m).join(" + "); W.cardio = ""; W.libre = true; W.ei = 0; ui.gm = null; if (W.fase !== "cal") irAlPrimero(); A.aviso(`Rutina de hoy: ${W.dia}.`); break; }
      default: return;
    }
    guardar(); pintar();
  }
  function armarRapido(sel, n) {
    const out = [], usados = new Set(), base = Math.floor(n / sel.length); let extra = n - base * sel.length;
    for (const m of sel) {
      const q = base + (extra-- > 0 ? 1 : 0);
      const pool = BIB().filter(x => x.m === m && !usados.has(clave(x.n))).map(x => ({ x, h: !!ultimaVez(x.n) }));
      pool.sort((a, b) => (b.h - a.h) || ((b.x.b ? 1 : 0) - (a.x.b ? 1 : 0)));
      const bi = pool.findIndex(p => p.x.b); if (bi > 0) pool.unshift(pool.splice(bi, 1)[0]);   // primero un básico, luego el resto
      pool.slice(0, q).forEach(p => { usados.add(clave(p.x.n)); out.push(deBib(p.x)); });
    }
    return out;
  }
  /* «Listo»: si ya se guardó en el servidor, se limpia el borrador; si no (falló el envío), el entreno queda en el celular para reintentar */
  function cerrar_fin() { if (W.guardado) { W = null; guardar(); } cerrar(); A.render(); }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-wo]"); if (!b || !root || !root.contains(b) || !W) return;
    e.stopPropagation(); accion(b, e);
  }, true);
  document.addEventListener("input", e => {
    const t = e.target.dataset?.woIn; if (!t || !W) return;
    if (t === "kg" || t === "reps") { W.draft = { ...(W.draft || {}), [t]: e.target.value }; if (t === "kg") eq(); }
    else if (t === "nota") { const ex = exAct(), v = e.target.value.slice(0, 140); if (v.trim()) PREFS().notas[clave(ex.nombre)] = v; else delete PREFS().notas[clave(ex.nombre)]; guardaPref("nota", ex.nombre, v); }
    else if (t === "nota-ses") W.nota = e.target.value;
  });
  /* al cambiar de sección o recargar, el entreno a medias sigue disponible desde «Mi rutina» */
  window.addEventListener("pagehide", () => { if (W) guardar(); });

  A.entreno = { iniciar, continuar, descartar, hayBorrador, mesoTxt };
})();
