/* Portal de socios · gimnasio: carnet del socio, personalidad e insignias.
   El socio elige su avatar, su apodo, su personalidad, su color y su frase; el gimnasio pone su portada, su símbolo y su lema
   (Mi studio › Marca). Habla con /api/socio/personalizar (backend/src/studio-rutinas.js) y se monta sobre socio.js
   con window.SocioApp. Funciona en cualquier plan de gimnasio con portal, tenga o no rutinas. */
(() => {
  "use strict";
  const A = window.SocioApp; if (!A) return;
  const { S, esc, ico, ICO } = A;

  /* símbolos de la marca (los elige el gimnasio) y el lápiz del carnet */
  Object.assign(ICO, {
    kettlebell: `<path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/><path d="M12 8.5c-4 0-7 3-7 6.5 0 2.5 2 4.5 4.5 4.5h5c2.5 0 4.5-2 4.5-4.5 0-3.5-3-6.5-7-6.5z"/>`,
    llama: `<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4.2.3 1.4 1 2.2 2 2.2 0-3-.5-5 1-8z"/>`,
    rayo: `<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>`,
    corona: `<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>`,
    trofeo: `<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1a3.5 3.5 0 0 1-3.5 3.5M12 13v4M10 17h4v3h-4zM8.5 20h7"/>`,
    lapiz: `<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>`,
  });

  /* ---------- catálogos (las claves son las que acepta el servidor) ---------- */
  const AVATAR = { leon: ["🦁", "León"], lobo: ["🐺", "Lobo"], aguila: ["🦅", "Águila"], toro: ["🐂", "Toro"], tigre: ["🐯", "Tigre"], fenix: ["🔥", "Fénix"],
    tiburon: ["🦈", "Tiburón"], dragon: ["🐉", "Dragón"], oso: ["🐻", "Oso"], gorila: ["🦍", "Gorila"], rayo: ["⚡", "Rayo"], corona: ["👑", "Corona"] };
  const PERS = {
    bestia: ["💪", "La bestia", "Fierro pesado y a romper marcas"], constante: ["📆", "El constante", "No falla, aunque sea poquito"],
    estratega: ["🧠", "El estratega", "Plan, series y números"], competidor: ["🏆", "El competidor", "Vive de retos y de superarse"],
    zen: ["🧘", "Zen", "Mente tranquila, cuerpo fuerte"], madrugador: ["🌅", "Madrugador", "Primero en llegar al gym"],
    nocturno: ["🌙", "Nocturno", "Entrena cuando ya todos duermen"], social: ["🤝", "El social", "Entrena mejor con compañía"] };
  const COLORES = [["#E5484D", "Rojo"], ["#F76B15", "Naranja"], ["#F5A524", "Ámbar"], ["#30A46C", "Verde"], ["#12A594", "Turquesa"], ["#0090FF", "Azul"], ["#6E56CF", "Violeta"], ["#E93D82", "Rosa"]];
  /* insignias: salen de lo que el socio ya hizo (visitas a recepción y entrenamientos anotados), no se otorgan a mano */
  const INSIGNIAS = [
    ["primer", "🌱", "Primer paso", (a) => a.total >= 1], ["v10", "🔟", "10 visitas", (a) => a.total >= 10], ["v25", "🎯", "25 visitas", (a) => a.total >= 25],
    ["v50", "🥈", "50 visitas", (a) => a.total >= 50], ["v100", "🥇", "100 visitas", (a) => a.total >= 100],
    ["plan", "📝", "Entrena con plan", (a, r) => (r?.resumen?.total || 0) >= 1], ["medidas", "📏", "Se mide", (a, r) => (r?.medidas?.length || 0) >= 1],
  ];

  const yo = () => S.datos?.yo || {};
  const iniciales = n => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join("").toUpperCase() || "?";
  const avatarHtml = (k, nombre) => AVATAR[k] ? `<span class="gp-emoji" role="img" aria-label="${esc(AVATAR[k][1])}">${AVATAR[k][0]}</span>` : `<b class="gp-ini">${esc(iniciales(nombre))}</b>`;
  const chipPers = k => PERS[k] ? `<span class="gp-chip">${PERS[k][0]} ${esc(PERS[k][1])}</span>` : "";

  /* nivel y experiencia: salen de las visitas (5 visitas = 1 nivel, 100 XP por visita; un rango nuevo cada 3 niveles); no se otorgan a mano */
  const RANGOS = ["Novato", "Aprendiz", "Guerrero", "Veterano", "Élite", "Campeón", "Leyenda"];
  function nivelHtml(total) {
    const nivel = 1 + Math.floor(total / 5), enNivel = total % 5, faltan = 5 - enNivel, rango = RANGOS[Math.min(Math.floor((nivel - 1) / 3), RANGOS.length - 1)];
    return `<div class="gp-nivel" role="group" aria-label="Nivel ${nivel}, ${rango}">
      <div class="gp-lv" aria-hidden="true"><span><small>NIVEL</small><b>${nivel}</b></span></div>
      <div class="gp-xp"><div class="gp-xp-t"><b>${rango}</b><small>${enNivel * 100} / 500 XP</small></div>
        <div class="gp-xpbar"><i style="width:${enNivel * 20}%"></i></div>
        <small>${faltan} visita${faltan === 1 ? "" : "s"} para el nivel ${nivel + 1}</small></div></div>`;
  }

  /* ---------- carnet ---------- */
  function carnet({ vigente, dias }) {
    const d = S.datos, p = yo(), act = d.actividad || { mes: 0, total: 0, semanas: 0 }, m = S.studio.marca || {};
    const total = vigente ? Math.max(1, Math.round((A.aFecha(vigente.vence) - A.aFecha(vigente.inicio)) / 864e5) + 1) : 1;
    const pct = vigente ? Math.max(4, Math.min(100, Math.round(dias / total * 100))) : 0;
    const primero = d.socio.nombre.split(" ")[0];
    return `<section class="sp-card gp-carnet gp-${esc(m.portada || "hierro")}" aria-label="Tu carnet de socio">
        <div class="gp-cover"><span class="gp-marca">${ico(m.icono && ICO[m.icono] ? m.icono : "mancuerna", 16)}${esc(S.studio.nombre)}</span><span class="gp-num">${esc(d.socio.numero)}</span></div>
        <div class="gp-cuerpo">
          <div class="gp-fila"><button type="button" class="gp-avatar" data-gp="personalizar" aria-label="Personalizar mi perfil">${avatarHtml(p.avatar, d.socio.nombre)}<i aria-hidden="true">${ico("lapiz", 13)}</i></button>
            <div class="gp-id"><h2>${esc(p.apodo || primero)}</h2><small>${esc(d.socio.nombre)}</small></div></div>
          ${chipPers(p.personalidad) || p.lema ? `<div class="gp-lineas">${chipPers(p.personalidad)}${p.lema ? `<p class="gp-lema">“${esc(p.lema)}”</p>` : ""}</div>` : ""}
          ${!p.avatar && !p.personalidad && !p.lema ? `<p class="gp-invita">Ponle tu estilo a tu carnet: avatar, personalidad, color y una frase.<br><button type="button" class="btn btn-sm btn-primary" data-gp="personalizar">${ico("lapiz", 15)}Personalizar mi perfil</button></p>` : ""}
          ${nivelHtml(act.total)}
          <div class="gp-estado ${vigente ? "ok" : "no"}"><span><small>Membresía</small><b>${vigente ? "Activa" : "Sin membresía"}</b></span>
            <span class="gp-estado-d">${vigente ? `${esc(vigente.nombre)}<br>vence el ${esc(A.fechaCorta(vigente.vence))}` : "Pásate por recepción"}</span>
            ${vigente ? `<div class="sp-barra" role="img" aria-label="Te quedan ${dias} días de membresía"><i style="width:${pct}%"></i></div>` : ""}</div>
          <div class="gp-stats"><div><b>${act.mes}</b><small>visita${act.mes === 1 ? "" : "s"} este mes</small></div><div><b>${act.semanas}</b><small>semana${act.semanas === 1 ? "" : "s"} seguida${act.semanas === 1 ? "" : "s"}</small></div><div><b>${act.total}</b><small>en total</small></div></div>
        </div></section>${insignias()}`;
  }

  function insignias() {
    const act = S.datos.actividad || { total: 0, semanas: 0 }, r = S.datos.rutinas;
    const hechas = INSIGNIAS.filter(([, , , ok]) => ok(act, r)).length;
    return `<section class="sp-card gp-insignias"><div class="gp-ins-t"><h2>Tus insignias</h2><small>${hechas} de ${INSIGNIAS.length}</small></div>
      <div class="gp-ins">${INSIGNIAS.map(([k, e, t, ok]) => { const on = ok(act, r); return `<div class="gp-in ${on ? "on" : ""}"><span aria-hidden="true">${on ? e : "🔒"}</span><small>${esc(t)}</small><b class="sr-only">${on ? "Conseguida" : "Por conseguir"}</b></div>`; }).join("")}</div></section>`;
  }
  A.vistas.carnet = carnet;

  A.vistas.cuentaExtra = () => {
    const p = yo(), n = S.datos.socio.nombre;
    return `<section class="sp-card gp-cuenta"><h2>Tu perfil de socio</h2>
      <div class="gp-mini"><span class="gp-avatar gp-chico">${avatarHtml(p.avatar, n)}</span><span class="quien"><b>${esc(p.apodo || n.split(" ")[0])}</b><small>${p.lema ? esc(p.lema) : "Aún no tienes frase"}</small>${chipPers(p.personalidad)}</span></div>
      <button class="btn btn-primary" type="button" data-gp="personalizar">${ico("lapiz", 16)}Personalizar mi perfil</button></section>`;
  };

  /* ---------- personalizar ---------- */
  let P = {};
  const prev = () => `<div class="gp-prev" style="--gp-c:${esc(P.color || "var(--accent)")}"><span class="gp-avatar gp-chico">${avatarHtml(P.avatar, S.datos.socio.nombre)}</span>
      <span class="quien"><b>${esc(P.apodo || S.datos.socio.nombre.split(" ")[0])}</b>${chipPers(P.personalidad)}<small>${P.lema ? `“${esc(P.lema)}”` : "Tu frase aparece aquí"}</small></span></div>`;
  const repintarPrev = () => { const el = document.getElementById("gpPrev"); if (el) el.innerHTML = prev(); };

  function abrirPersonalizar() {
    P = { apodo: yo().apodo || "", avatar: yo().avatar || "", personalidad: yo().personalidad || "", color: yo().color || "", lema: yo().lema || "" };
    A.abrirCapa(`<div class="sp-card gp-form"><h2>Tu perfil</h2><p class="sp-sub" style="margin:0 0 12px">Así te ves en tu gimnasio. Lo ven tú y el equipo.</p>
      <div id="gpPrev">${prev()}</div>
      <form class="sp-form" data-gp-f="personal" novalidate>
        <label class="field" for="gpApodo"><span>Cómo te dicen</span><input class="input" id="gpApodo" maxlength="20" autocomplete="off" value="${esc(P.apodo)}" placeholder="Tu apodo (opcional)"></label>
        <div class="field"><span>Tu avatar</span><div class="gp-grid" role="group" aria-label="Avatar">${Object.entries(AVATAR).map(([k, [e, t]]) => `<button type="button" data-gp="avatar" data-k="${k}" aria-pressed="${P.avatar === k}" aria-label="${t}">${e}</button>`).join("")}</div></div>
        <div class="field"><span>Tu personalidad</span><div class="gp-pers" role="group" aria-label="Personalidad">${Object.entries(PERS).map(([k, [e, t, d]]) => `<button type="button" data-gp="pers" data-k="${k}" aria-pressed="${P.personalidad === k}"><span aria-hidden="true">${e}</span><b>${t}</b><small>${d}</small></button>`).join("")}</div></div>
        <div class="field"><span>Tu color</span><div class="gp-colores" role="group" aria-label="Color">${COLORES.map(([h, t]) => `<button type="button" data-gp="color" data-k="${h}" aria-pressed="${P.color === h}" aria-label="${t}" style="--c:${h}"></button>`).join("")}</div>
          <small class="sp-ayuda">Cambia el color de tu portal. Si no eliges, usa el de ${esc(S.studio.nombre)}.</small></div>
        <label class="field" for="gpLema"><span>Tu frase</span><input class="input" id="gpLema" maxlength="60" autocomplete="off" value="${esc(P.lema)}" placeholder="Hoy se entrena, mañana se presume"></label>
        <button class="btn btn-primary" type="submit">Guardar mi perfil</button><button class="btn" type="button" data-a="cerrar">Cancelar</button></form></div>`);
  }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-gp]"); if (!b || !S.datos?.studio?.acceso) return;
    const a = b.dataset.gp;
    if (a === "personalizar") return abrirPersonalizar();
    const alterna = (campo, nombre) => { P[campo] = P[campo] === b.dataset.k ? "" : b.dataset.k; document.querySelectorAll(`[data-gp="${nombre}"]`).forEach(x => x.setAttribute("aria-pressed", String(x.dataset.k === P[campo]))); repintarPrev(); };
    if (a === "avatar") return alterna("avatar", "avatar");
    if (a === "pers") return alterna("personalidad", "pers");
    if (a === "color") return alterna("color", "color");
  });
  document.addEventListener("input", e => {
    if (e.target.id === "gpApodo") { P.apodo = e.target.value; repintarPrev(); }
    if (e.target.id === "gpLema") { P.lema = e.target.value; repintarPrev(); }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-gp-f]"); if (!f) return;
    e.preventDefault();
    A.hacer(async () => {
      const j = await A.api("/personalizar", { metodo: "POST", cuerpo: { apodo: P.apodo.trim(), avatar: P.avatar, personalidad: P.personalidad, color: P.color, lema: P.lema.trim() }, sesion: true });
      S.datos.yo = j.yo; A.cerrarCapa(); A.render();
    }, { ok: "Perfil guardado", boton: f.querySelector('[type="submit"]') });
  });

  /* ---------- color propio del socio y marca del gimnasio ---------- */
  let aplicado = null;
  A.ganchos.push(() => {
    document.documentElement.dataset.giro = S.studio?.giro || "";
    /* los gimnasios abren en oscuro (tema arcade) mientras el socio no haya elegido otro */
    let elegido = null; try { elegido = localStorage.getItem("assistant:tema"); } catch (_) {}
    if (S.studio?.giro === "gimnasio" && !elegido && document.documentElement.dataset.theme !== "dark") {
      document.documentElement.dataset.theme = "dark";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#06070D");
      document.querySelectorAll(".tema-switch").forEach(x => { x.setAttribute("aria-checked", "true"); x.title = "Cambiar a modo claro"; });
    }
    const c = S.token && S.datos?.studio?.acceso && S.datos.yo?.color ? S.datos.yo.color : "";
    if (c === aplicado) return;
    aplicado = c;
    A.pintarColor(c ? { preset: "propia", acento: c } : S.studio?.paleta);
  });
})();
