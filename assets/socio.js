/* Portal de socios: entrar (correo o Google), ver saldo, reservar, cancelar y sacar el ticket.
   Habla con /api/socio/* (backend/src/portal-socios.js). La liga lleva el nombre corto del studio: /socio?s=ritmo-studio (sin «.html»: serve y varios hostings quitan la extensión y a veces pierden el ?s=). */
(() => {
  "use strict";
  const API = window.EC_API;
  const slug = (new URLSearchParams(location.search).get("s") || "").trim().toLowerCase();
  const LLAVE = `socio-token:${slug}`;
  const TEMA = "assistant:tema";
  const raiz = document.getElementById("sp"), capa = document.getElementById("spCapa");

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const aFecha = f => new Date(`${f}T12:00:00`);
  const HOY = () => ymd(new Date()), MANANA = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); };
  const hora12 = h => { const [H, M] = h.split(":").map(Number); return `${H % 12 || 12}:${String(M).padStart(2, "0")} ${H < 12 ? "a. m." : "p. m."}`; };
  const diaTxt = f => f === HOY() ? "Hoy" : f === MANANA() ? "Mañana" : `${DIA[aFecha(f).getDay()][0].toUpperCase()}${DIA[aFecha(f).getDay()].slice(1)} ${aFecha(f).getDate()}`;
  const fechaCorta = f => `${aFecha(f).getDate()} ${MES[aFecha(f).getMonth()]}`;

  const vistas = {};   // secciones extra que registran otros módulos (p. ej. vistas.rutina)
  const ganchos = [];   // funciones que corren al terminar cada render (p. ej. el color que eligió el socio)
  const S = { studio: null, token: null, datos: null, vista: "clases", dia: null, modo: "entrar", alta: "nuevo", vinculo: null, bienvenida: null, error: "", ocupado: false };
  try { S.token = localStorage.getItem(LLAVE); } catch (_) {}

  /* ---------- API ---------- */
  async function api(ruta, { metodo = "GET", cuerpo, sesion = false } = {}) {
    const r = await fetch(`${API}/api/socio${ruta}`, { method: metodo, headers: { "Content-Type": "application/json", ...(sesion && S.token ? { Authorization: `Bearer ${S.token}` } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "Algo salió mal. Intenta de nuevo."), { status: r.status });
    return j;
  }
  function guardarToken(t) { S.token = t; try { t ? localStorage.setItem(LLAVE, t) : localStorage.removeItem(LLAVE); } catch (_) {} }
  async function cargar() {
    try { S.datos = await api("/yo", { sesion: true }); }
    catch (e) { if (e.status === 401 || e.status === 403 || e.status === 404) { guardarToken(null); S.datos = null; S.error = e.status === 401 ? "" : e.message; } else throw e; }
  }

  /* ---------- color del studio (mismo método que el panel: se ajusta para que se lea en claro y oscuro) ---------- */
  const aRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const aHex = v => "#" + v.map(n => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0")).join("").toUpperCase();
  const mezcla = (a, b, t) => aHex(aRgb(a).map((v, i) => v + (aRgb(b)[i] - v) * t));
  const luz = h => { const [r, g, b] = aRgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const legible = (hex, fondo, min, hacia) => { let c = hex; for (let i = 0; i < 20 && contraste(c, fondo) < min; i++) c = mezcla(c, hacia, .12); return c; };
  function pintarColor(p, id = "spColor") {
    const acento = p && /^#[0-9a-f]{6}$/i.test(p.acento || "") && p.preset !== "terracota" ? p.acento : null;
    document.getElementById(id)?.remove();
    if (!acento) return;
    const claro = legible(acento, "#FFFFFF", 4, "#000000"), oscuro = legible(acento, "#121212", 5, "#FFFFFF"), tinta = h => luz(h) > .45 ? "#161616" : "#FFFFFF";
    const st = document.createElement("style"); st.id = id;
    st.textContent = `html[data-app="studio"]{--accent:${claro};--accent-ink:${tinta(claro)};--accent-soft:${mezcla(claro, "#FFFFFF", .88)}}
html[data-app="studio"][data-theme="dark"]{--accent:${oscuro};--accent-ink:${tinta(oscuro)};--accent-soft:${mezcla(oscuro, "#121212", .78)}}`;
    document.head.appendChild(st);
  }
  function tema() {
    let t = null; try { t = localStorage.getItem(TEMA); } catch (_) {}
    document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function cambiarTema() {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t; try { localStorage.setItem(TEMA, t); } catch (_) {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0A0A0A" : "#FFFFFF");
    document.querySelectorAll(".tema-switch").forEach(b => { b.setAttribute("aria-checked", String(t === "dark")); b.title = t === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"; });
  }
  const $ = s => document.querySelector(s);

  function aviso(txt) {
    document.querySelector(".sp-toast")?.remove();
    const t = document.createElement("div"); t.className = "sp-toast"; t.setAttribute("role", "status"); t.textContent = txt; document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }
  const cerrarCapa = () => { capa.innerHTML = ""; };
  const abrirCapa = html => { capa.innerHTML = `<div class="sp-capa" data-a="capa" role="dialog" aria-modal="true">${html}</div>`; capa.querySelector("button")?.focus(); };

  /* ---------- Google ---------- */
  let gsi = null;
  function cargarGoogle() {
    if (!S.studio?.google) return Promise.resolve(null);
    if (gsi) return gsi;
    return gsi = new Promise(res => {
      const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = () => { window.google.accounts.id.initialize({ client_id: S.studio.google, callback: alCredencial, auto_select: false }); res(window.google); };
      s.onerror = () => res(null);
      document.head.appendChild(s);
    });
  }
  async function pintarGoogle() {
    const el = $("#spGoogle"); if (!el) return;
    const g = await cargarGoogle(); if (!g || !$("#spGoogle")) return;
    g.accounts.id.renderButton($("#spGoogle"), { theme: "outline", size: "large", text: S.token ? "continue_with" : "continue_with", locale: "es", width: Math.min(320, Math.max(220, raiz.clientWidth - 40)) });
  }
  async function alCredencial(resp) {
    try {
      const j = await api("/google", { metodo: "POST", cuerpo: { s: slug, credential: resp.credential }, sesion: true });
      if (j.necesitaVinculo) { S.vinculo = { credential: resp.credential, email: j.email, nombre: j.nombre }; S.error = ""; return render(); }
      if (j.ok) { aviso("Google quedó ligado a tu cuenta ✅"); await cargar(); return render(); }
      await entrar(j.token, j.numero);
    } catch (e) { S.error = e.message; render(); }
  }
  async function entrar(token, numero = null) { guardarToken(token); S.error = ""; S.vinculo = null; S.vista = "clases"; S.bienvenida = numero; await cargar(); render(); }

  /* ---------- pantallas ---------- */
  const ICO = {
    mancuerna: `<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>`,
    tijeras: `<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>`,
    calendario: `<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>`,
    mas: `<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>`,
    persona: `<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>`,
    reloj: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
    ticket: `<path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 1 0-6V6H3z"/><path d="M14 6v12" stroke-dasharray="2 3"/>`,
    tarjeta: `<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>`,
    salir: `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>`,
    correo: `<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3.5 7.5 8.5 6 8.5-6"/>`,
    candado: `<rect x="4.5" y="10.5" width="15" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>`,
    telefono: `<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>`,
    numeral: `<path d="M5 9h14M5 15h14M10 3 8 21M16 3l-2 18"/>`,
    info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6h.01"/>`
  };
  /* símbolo y frase de la marca del gimnasio (el studio de clases conserva su mancuerna) */
  const marcaIco = tam => S.studio?.giro === "barberia" ? ico("tijeras", tam) : ico(S.studio?.giro === "gimnasio" && S.studio.marca?.icono && ICO[S.studio.marca.icono] ? S.studio.marca.icono : "mancuerna", tam);
  const marcaLema = () => S.studio?.giro === "gimnasio" && S.studio.marca?.lema ? S.studio.marca.lema : S.studio?.giro === "barberia" ? "Portal de clientes" : "Portal de socios";
  const ico = (k, tam = 20) => `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;
  const temaSwitch = () => { const osc = document.documentElement.dataset.theme === "dark"; return `<button type="button" class="tema-switch" role="switch" aria-checked="${osc}" aria-label="Modo oscuro" data-a="tema" title="${osc ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}">
    <span class="ts-ico sol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></span>
    <span class="ts-ico luna" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></span>
    <span class="ts-perilla" aria-hidden="true"></span></button>`; };
  const cabecera = () => `<header class="sp-top"><div class="sp-logo"><span class="st-isotipo">${marcaIco(22)}</span><span><h1>${esc(S.studio.nombre)}</h1><small>${esc(marcaLema())}</small></span></div>${temaSwitch()}</header>`;
  const errHtml = () => S.error ? `<p class="sp-err" role="alert">${esc(S.error)}</p>` : "";
  const campo = (id, etq, icono, { tipo = "text", ac = "off", max = 80, valor = "", extra = "", ph = "" } = {}) =>
    `<label class="field" for="${id}"><span>${etq}</span><span class="sp-in">${ico(icono, 18)}<input class="input" id="${id}" type="${tipo}" ${extra} autocomplete="${ac}" maxlength="${max}" value="${esc(valor)}" placeholder="${esc(ph)}" required></span></label>`;
  const campoPw = (id, ac, etq = "Contraseña") =>
    `<label class="field" for="${id}"><span>${etq}</span><span class="sp-in sp-pw">${ico("candado", 18)}<input class="input" id="${id}" type="password" autocomplete="${ac}" maxlength="128" required><button type="button" data-a="ver" data-para="${id}" aria-label="Mostrar contraseña">Mostrar</button></span></label>`;

  /* Marco de acceso: el mismo de Assistant (tarjeta centrada, tema arriba a la derecha, ayuda y datos legales en las esquinas) */
  function marcoAcceso(titulo, cuerpo) {
    const st = S.studio, tel = st.telefono;
    return `<div class="sp-acceso">
      <div class="acc-flot">${temaSwitch()}${tel ? `<span class="acc-ayuda">¿Problemas para entrar? <span class="num">${esc(tel)}</span></span>` : ""}</div>
      <main class="sp-acc-main"><section class="sp-acc-card" aria-labelledby="spTitulo">
        <div class="sp-acc-marca"><span class="st-isotipo" aria-hidden="true">${marcaIco(28)}</span><span><b>${esc(st.nombre)}</b><small>${esc(marcaLema())}</small></span></div>
        <h1 class="sp-acc-titulo" id="spTitulo">${titulo}</h1>
        ${cuerpo}
        <p class="sp-cruce">¿Trabajas en el studio? <a href="studio">Entrar al panel de administración</a></p>
        ${tel ? `<p class="acc-ayuda-movil">¿Problemas para entrar? <span class="num">${esc(tel)}</span></p>` : ""}
      </section></main>
      <div class="acc-legal">
        <button type="button" class="acc-legal-btn" id="spLegalBtn" data-a="legal" aria-expanded="false" aria-controls="spLegalMenu" aria-label="Información del studio" title="Información del studio">${ico("info", 20)}</button>
        <div class="acc-legal-menu" id="spLegalMenu" hidden><p><b>${esc(st.nombre)}</b>${st.direccion ? `<br>${esc(st.direccion)}` : ""}${tel ? `<br>Tel. <span class="num">${esc(tel)}</span>` : ""}</p><p style="margin-top:8px">Portal de socios con tecnología de Assistant.</p></div>
      </div></div>`;
  }
  const cambioModo = (txt, boton, modo) => `<div class="sp-cambio"><span>${txt}</span><button class="btn" type="button" data-a="modo" data-m="${modo}">${boton}</button></div>`;
  const googleHtml = () => S.studio.google ? `<div class="sp-google" id="spGoogle"></div><div class="sp-o">o con tu correo</div>` : "";

  function pantallaEntrada() {
    const nuevo = S.alta === "nuevo";
    const eleccion = `<div class="sp-pestanas" role="group" aria-label="Tipo de registro"><button type="button" data-a="alta" data-m="nuevo" aria-pressed="${nuevo}">Soy nuevo</button><button type="button" data-a="alta" data-m="existente" aria-pressed="${!nuevo}">Ya soy socio</button></div>`;
    /* nuevo: se da de alta sola; existente: recepción ya la registró y se identifica con su número */
    const datos = (p, conCuenta) => nuevo
      ? `${campo(p + "Nom", "Nombre y apellido", "persona", { ac: "name", max: 90, valor: p === "v" ? S.vinculo?.nombre || "" : "" })}
         <div class="${conCuenta ? "sp-dos" : ""}">${campo(p + "Wa", "WhatsApp", "telefono", { tipo: "tel", ac: "tel-national", max: 14, ph: "10 dígitos", extra: 'inputmode="numeric"' })}${conCuenta ? campo(p + "Mail", "Correo", "correo", { tipo: "email", ac: "email" }) : ""}</div>`
      : `<div class="sp-dos">${campo(p + "Num", "Número de socio", "numeral", { max: 12, ph: "S-0042" })}${campo(p + "Tel", "Últimos 4 de tu teléfono", "telefono", { max: 4, extra: 'inputmode="numeric"' })}</div>
         ${conCuenta ? campo(p + "Mail", "Correo", "correo", { tipo: "email", ac: "email" }) : ""}`;

    if (S.vinculo) return marcoAcceso("Casi listo", `
      <p class="sp-acc-sub">Entraste con Google como <b>${esc(S.vinculo.email)}</b>. ${nuevo ? "Completa tus datos y te damos tu número de socio." : "Escribe tu número de socio para ligarlo a tu registro."}</p>
      ${eleccion}
      <form class="sp-form" data-f="vinculo" novalidate>${datos("v", false)}
        ${errHtml()}<button class="btn btn-primary sp-entrar" type="submit">${nuevo ? "Crear mi cuenta" : "Ligar y entrar"}</button>
        <button class="btn" type="button" data-a="cancelar-vinculo">Atrás</button></form>`);

    if (S.modo === "entrar") return marcoAcceso("Iniciar sesión", `
      ${googleHtml()}
      <form class="sp-form" data-f="login" novalidate>
        ${campo("lMail", "Correo", "correo", { tipo: "email", ac: "email" })}
        ${campoPw("lPass", "current-password")}
        ${errHtml()}<button class="btn btn-primary sp-entrar" type="submit">Entrar</button>
        <p class="sp-ayuda">¿Olvidaste tu contraseña? Pídele a recepción que te quite el acceso y vuelve a crear tu cuenta${S.studio.google ? ", o entra con Google" : ""}.</p>
      </form>
      ${cambioModo("¿Aún no tienes cuenta?", "Crear cuenta", "crear")}`);

    return marcoAcceso("Crear cuenta", `
      ${eleccion}
      ${googleHtml()}
      <form class="sp-form" data-f="registro" novalidate>
        ${datos("r", true)}
        ${campoPw("rPass", "new-password")}
        <p class="sp-ayuda">10 o más caracteres con mayúscula, minúscula, número y símbolo.</p>
        ${errHtml()}<button class="btn btn-primary sp-entrar" type="submit">Crear mi cuenta</button>
      </form>
      ${cambioModo("¿Ya tienes cuenta?", "Iniciar sesión", "entrar")}`);
  }

  const esGym = () => !!S.datos?.studio?.acceso;
  const esBarberia = () => !!S.datos?.studio?.barberia;
  const nav = () => { const items = (esBarberia() ? [["clases", "Mis citas", "calendario"], ["reservar", "Agendar", "tijeras"], ["cuenta", "Mi cuenta", "persona"]] : esGym() ? [["clases", "Mi membresía", "calendario"], ...(S.datos.rutinas && vistas.rutina ? [["rutina", "Mi rutina", "mancuerna"]] : []), ["cuenta", "Mi cuenta", "persona"]] : [["clases", "Mis clases", "calendario"], ["reservar", "Reservar", "mas"], ["cuenta", "Mi cuenta", "persona"]]);
    return `<nav class="sp-nav" aria-label="Secciones" style="grid-template-columns:repeat(${items.length},1fr)">${items.map(([k, t, i]) => `<button type="button" data-a="vista" data-v="${k}" aria-pressed="${S.vista === k}" ${S.vista === k ? 'aria-current="page"' : ""}>${ico(i, 22)}<span>${t}</span></button>`).join("")}</nav>`; };
  const sinSaldo = d => !d.saldo.ilimitado && !d.saldo.clases;

  const barra = d => { const p = d.paquetes.find(x => x.clases); if (d.saldo.ilimitado || !p) return ""; const pct = Math.max(0, Math.min(100, Math.round(p.restantes / p.clases * 100))); return `<div class="sp-barra" role="img" aria-label="${p.restantes} de ${p.clases} clases"><i style="width:${pct}%"></i></div>`; };
  const precio = n => `$${Number(n).toLocaleString("es-MX")}`;
  const infoPaquete = p => `${esGym() ? "Acceso al gimnasio" : p.clases ? `${p.clases} clase${p.clases === 1 ? "" : "s"}` : "Clases ilimitadas"} · ${p.vigenciaDias} días${p.soloDias ? ` · ${p.soloDias}` : ""}`;
  const contactoRecepcion = d => `pásate por recepción${d.studio.telefono ? ` o llama al ${esc(d.studio.telefono)}` : ""}`;
  /* Paquetes del studio: con tarjeta se compran aquí mismo (Mercado Pago); si el studio no la tiene conectada, se pagan en recepción */
  const bloquePaquetes = (d, titulo = "Paquetes del studio") => !d.catalogo.length ? "" : `<section class="sp-card"><h2>${titulo}</h2>
      <ul class="sp-lista" style="margin-top:8px">${d.catalogo.map(p => `<li class="sp-fila"><span class="quien"><b>${esc(p.nombre)}</b><small>${esc(infoPaquete(p))}</small></span>
        ${d.pagos?.tarjeta && p.precio > 0 ? `<button class="btn btn-sm btn-primary" type="button" data-a="comprar" data-id="${esc(p.id)}">${ico("tarjeta", 16)}${precio(p.precio)}</button>` : `<b class="num">${precio(p.precio)}</b>`}</li>`).join("")}</ul>
      <p class="sp-ayuda" style="margin-top:12px">${d.pagos?.tarjeta ? `Pagas con tarjeta en Mercado Pago y tus clases se cargan al instante. También puedes pagar en recepción.` : `Para comprar o renovar tu paquete ${contactoRecepcion(d)}.`}</p></section>`;

  /* Gimnasio: no hay clases que reservar; el socio ve su membresía y sus últimas entradas */
  function vistaMembresia() {
    const d = S.datos, t = HOY(), vigente = d.paquetes.filter(p => p.inicio <= t).sort((a, b) => b.vence.localeCompare(a.vence))[0];
    const dias = vigente ? Math.round((aFecha(vigente.vence) - aFecha(t)) / 864e5) : 0;
    const avisoVence = !vigente || dias <= 7 ? `<p class="sp-aviso" style="margin:14px 0 0">${vigente ? "Tu membresía está por vencer." : "No tienes una membresía vigente."} ${d.pagos?.tarjeta ? "Renuévala aquí abajo." : `Renuévala: ${contactoRecepcion(d)}.`}</p>` : "";
    return `${S.bienvenida ? `<section class="sp-card sp-bienvenida"><h2>¡Bienvenido, ${esc(d.socio.nombre.split(" ")[0])}!</h2><p class="sp-sub" style="margin-bottom:10px">Tu número de socio es</p>
        <p class="mono" style="font-size:32px;font-weight:700;margin:0 0 8px;color:var(--accent)">${esc(S.bienvenida)}</p>
        <p class="sp-ayuda" style="margin-bottom:12px">Díselo a recepción cuando llegues. Para entrar necesitas una membresía: ${d.pagos?.tarjeta ? "cómprala aquí con tu tarjeta o en recepción" : contactoRecepcion(d)}.</p>
        <button class="btn btn-sm" type="button" data-a="entendido">Entendido</button></section>` : ""}
      ${vistas.carnet ? vistas.carnet({ vigente, dias }) + (avisoVence ? `<section class="sp-card">${avisoVence}</section>` : "") : `<section class="sp-card sp-hero">${S.bienvenida ? "" : `<p class="sp-hola">Hola, ${esc(d.socio.nombre.split(" ")[0])} 👋</p>`}<div class="sp-saldo"><div><span class="sp-saldo-etq">Tu membresía</span><b>${vigente ? "Activa" : "Sin membresía"}</b><small>${vigente ? `${esc(vigente.nombre)} · vence el ${esc(fechaCorta(vigente.vence))}${dias <= 7 ? ` (${dias === 0 ? "hoy" : `${dias} día${dias === 1 ? "" : "s"}`})` : ""}` : "Sin membresía vigente"}</small></div></div>
        ${avisoVence}</section>`}
      ${!vigente || dias <= 7 ? bloquePaquetes(d, "Membresías del gimnasio") : ""}
      <section class="sp-card"><h2>Tus últimas entradas</h2>${d.entradas?.length ? `<ul class="sp-lista">${d.entradas.map(e => `<li class="sp-fila"><span class="quien"><b>${esc(diaTxt(e.fecha))}</b><small>${esc(hora12(e.hora))}</small></span></li>`).join("")}</ul>` : `<p class="sp-vacio">Aún no registras entradas.</p>`}</section>`;
  }

  function vistaClases() {
    if (esBarberia() && vistas.citas) return vistas.citas();
    if (esGym()) return vistaMembresia();
    const d = S.datos, s = d.saldo;
    const estadoChip = e => ({ asistio: `<span class="chip ok">Asististe</span>`, falto: `<span class="chip bad">Faltaste</span>`, cancelada: `<span class="chip neu">Cancelada</span>`, tarde: `<span class="chip warn">Cancelada tarde</span>`, reservada: `<span class="chip neu">Pasó</span>` })[e] || "";
    return `${S.bienvenida ? `<section class="sp-card sp-bienvenida"><h2>¡Bienvenido, ${esc(d.socio.nombre.split(" ")[0])}!</h2><p class="sp-sub" style="margin-bottom:10px">Tu número de socio es</p>
        <p class="mono" style="font-size:32px;font-weight:700;margin:0 0 8px;color:var(--accent)">${esc(S.bienvenida)}</p>
        <p class="sp-ayuda" style="margin-bottom:12px">Guárdalo: lo usas en recepción y en el WhatsApp del studio. Para tomar clases necesitas un paquete: ${d.pagos?.tarjeta ? "cómpralo aquí con tu tarjeta o en recepción" : `pásate por recepción${d.studio.telefono ? ` o llama al ${esc(d.studio.telefono)}` : ""}`}.</p>
        <button class="btn btn-sm" type="button" data-a="entendido">Entendido</button></section>` : ""}
      <section class="sp-card sp-hero">${S.bienvenida ? "" : `<p class="sp-hola">Hola, ${esc(d.socio.nombre.split(" ")[0])} 👋</p>`}<div class="sp-saldo"><div><span class="sp-saldo-etq">Tus clases</span><b>${s.ilimitado ? "Ilimitado" : s.clases}</b><small>${s.vence ? `Vence el ${esc(fechaCorta(s.vence))}` : "Sin paquete vigente"}</small></div>
        <button class="btn btn-primary" type="button" data-a="vista" data-v="reservar">${ico("mas", 18)}Reservar</button></div>${barra(d)}
      ${sinSaldo(d) ? `<p class="sp-aviso" style="margin:14px 0 0">No tienes clases disponibles. ${d.pagos?.tarjeta ? "Compra un paquete aquí abajo." : `Renueva tu paquete: ${contactoRecepcion(d)}.`}</p>` : ""}
      ${d.paquetes.length ? `<ul class="sp-lista" style="margin-top:12px">${d.paquetes.map(p => `<li class="sp-fila"><span class="quien"><b>${esc(p.nombre)}</b><small>${p.clases ? `${p.restantes} de ${p.clases} clases` : "Clases ilimitadas"} · vence ${esc(fechaCorta(p.vence))}${p.soloDias ? ` · ${esc(p.soloDias)}` : ""}</small></span></li>`).join("")}</ul>` : ""}</section>
    <section class="sp-card"><h2>Próximas clases</h2>${d.proximas.length ? `<ul class="sp-lista">${d.proximas.map(r => `<li class="sp-fila"><span class="quien"><b>${esc(r.clase)}</b><small>${esc(diaTxt(r.fecha))} · ${esc(hora12(r.hora))}${r.coach ? ` · ${esc(r.coach)}` : ""}</small></span>
        <span class="sp-acc"><button class="btn btn-sm" type="button" data-a="ticket" data-id="${esc(r.id)}">${ico("ticket", 16)}Ticket</button><button class="btn btn-sm btn-danger" type="button" data-a="cancelar" data-id="${esc(r.id)}">Cancelar</button></span></li>`).join("")}</ul>`
      : `<p class="sp-vacio">No tienes clases apartadas.<br><button class="btn btn-sm btn-primary" style="margin-top:10px" type="button" data-a="vista" data-v="reservar">Ver clases disponibles</button></p>`}</section>
    ${sinSaldo(d) && d.pagos?.tarjeta ? bloquePaquetes(d, "Compra tu paquete") : ""}
    ${d.historial.length ? `<section class="sp-card"><h2>Últimas clases</h2><ul class="sp-lista">${d.historial.map(r => `<li class="sp-fila"><span class="quien"><b>${esc(r.clase)}</b><small>${esc(diaTxt(r.fecha))} · ${esc(hora12(r.hora))}</small></span>${estadoChip(r.estado)}</li>`).join("")}</ul></section>` : ""}`;
  }

  function vistaReservar() {
    const d = S.datos, dias = [...new Set(d.sesiones.map(x => x.fecha))];
    if (!dias.includes(S.dia)) S.dia = dias[0] || null;
    const delDia = d.sesiones.filter(x => x.fecha === S.dia);
    return `${sinSaldo(d) ? `<p class="sp-aviso">No tienes clases disponibles para reservar. ${d.pagos?.tarjeta ? `<button class="btn btn-sm btn-primary" style="margin-left:6px" type="button" data-a="vista" data-v="cuenta">Comprar paquete</button>` : "Renueva tu paquete en recepción."}</p>` : ""}
      <section class="sp-card"><h2>Elige tu clase</h2>
      ${dias.length ? `<div class="sp-dias" role="group" aria-label="Día">${dias.map(f => `<button type="button" data-a="dia" data-f="${f}" aria-pressed="${f === S.dia}"><small>${f === HOY() ? "Hoy" : DIA[aFecha(f).getDay()].slice(0, 3)}</small><b>${aFecha(f).getDate()}</b><small>${MES[aFecha(f).getMonth()]}</small></button>`).join("")}</div>
        <ul class="sp-lista">${delDia.map(x => `<li class="sp-fila"><span class="quien"><b>${esc(hora12(x.hora))} · ${esc(x.clase)}</b><small>${[x.coach ? `con ${esc(x.coach)}` : "", x.sala ? esc(x.sala) : "", `${x.duracion} min`].filter(Boolean).join(" · ")}</small>
          <small>${x.libres ? `${x.libres === 1 ? "Último lugar" : `${x.libres} lugares libres`}` : "Clase llena"}</small></span>
          ${x.yaReservada ? `<span class="chip ok">Reservada</span>` : `<button class="btn btn-sm btn-primary" type="button" data-a="reservar" data-c="${esc(x.claseId)}" data-f="${esc(x.fecha)}" ${x.libres && !sinSaldo(d) ? "" : "disabled"}>${x.libres ? "Reservar" : "Llena"}</button>`}</li>`).join("")}</ul>`
      : `<p class="sp-vacio">Por ahora no hay clases abiertas en los próximos ${d.politica.diasAnticipacion} días.</p>`}</section>
      <p class="sp-ayuda" style="text-align:center">Puedes cancelar sin perder la clase hasta ${d.politica.horasCancelar} h antes.</p>`;
  }

  function vistaCuenta() {
    const d = S.datos, u = d.socio;
    return `${esGym() && vistas.cuentaExtra ? vistas.cuentaExtra() : ""}<section class="sp-card"><h2>${esc(u.nombre)}</h2><ul class="sp-lista" style="margin-top:8px">
        <li class="sp-fila"><span class="quien"><small>Número de socio</small><b class="mono">${esc(u.numero)}</b></span></li>
        <li class="sp-fila"><span class="quien"><small>Correo</small><b>${esc(u.correo)}</b></span></li>
        ${u.telefono ? `<li class="sp-fila"><span class="quien"><small>Teléfono</small><b>${esc(u.telefono)}</b></span></li>` : ""}</ul></section>
      ${d.studio.google ? `<section class="sp-card"><h2>Google</h2>${u.conGoogle ? `<p class="sp-sub" style="margin:0"><span class="chip ok">Ligado</span> Ya puedes entrar con tu cuenta de Google.</p>`
        : `<p class="sp-sub">Liga tu cuenta de Google para entrar sin contraseña.</p><div class="sp-google" id="spGoogle"></div>`}${errHtml()}</section>` : ""}
      ${bloquePaquetes(d)}
      <button class="btn btn-danger sp-salir" type="button" data-a="salir">${ico("salir", 18)}Cerrar sesión</button>`;
  }

  function render() {
    if (!S.studio) return;
    document.title = `${S.studio.nombre} · Portal de socios`;
    const enSesion = !!(S.token && S.datos);
    raiz.className = enSesion ? "sp" : "sp sp-libre";
    if (!enSesion) raiz.innerHTML = pantallaEntrada();
    else raiz.innerHTML = `${cabecera()}${nav()}${S.vista === "reservar" && esBarberia() && vistas.agendar ? vistas.agendar() : S.vista === "reservar" && !esGym() ? vistaReservar() : S.vista === "cuenta" ? vistaCuenta() : S.vista === "rutina" && vistas.rutina && esGym() ? vistas.rutina() : vistaClases()}`;
    pintarGoogle();
    for (const g of ganchos) g();
  }

  /* ---------- acciones ---------- */
  async function hacer(fn, { ok, boton } = {}) {
    if (S.ocupado) return; S.ocupado = true; if (boton) boton.disabled = true;
    try { await fn(); if (ok) aviso(ok); }
    catch (e) {
      if (e.status === 401 && S.token) { guardarToken(null); S.datos = null; S.error = "Tu sesión terminó. Vuelve a entrar."; render(); }
      else if (S.token && S.datos) aviso(e.message); else errorEnFormulario(e.message);
    } finally { S.ocupado = false; if (boton) boton.disabled = false; }
  }
  const val = id => document.getElementById(id)?.value.trim() || "";
  /* El error va dentro del formulario sin volver a dibujar la pantalla: así no se borra lo que la persona ya escribió */
  function errorEnFormulario(msg) {
    const f = document.querySelector("form[data-f]");
    if (!f) { S.error = msg; return render(); }
    let el = f.querySelector(".sp-err");
    if (!el) { el = document.createElement("p"); el.className = "sp-err"; el.setAttribute("role", "alert"); f.querySelector('[type="submit"]').before(el); }
    el.textContent = msg;
  }

  const cerrarLegal = () => { const m = document.getElementById("spLegalMenu"); if (m && !m.hidden) { m.hidden = true; document.getElementById("spLegalBtn")?.setAttribute("aria-expanded", "false"); } };
  document.addEventListener("click", e => {
    if (!e.target.closest("#spLegalMenu,#spLegalBtn")) cerrarLegal();
    const b = e.target.closest("[data-a]"); if (!b) return;
    const a = b.dataset.a;
    if (a === "capa") { if (e.target === b) cerrarCapa(); return; }
    if (a === "cerrar") return cerrarCapa();
    if (a === "tema") return cambiarTema();
    if (a === "legal") { const m = document.getElementById("spLegalMenu"); m.hidden = !m.hidden; b.setAttribute("aria-expanded", String(!m.hidden)); return; }
    if (a === "ver") { const i = document.getElementById(b.dataset.para); i.type = i.type === "password" ? "text" : "password"; b.textContent = i.type === "password" ? "Mostrar" : "Ocultar"; return; }
    if (a === "modo") { S.modo = b.dataset.m; S.error = ""; return render(); }
    if (a === "alta") { S.alta = b.dataset.m; S.error = ""; return render(); }
    if (a === "entendido") { S.bienvenida = null; return render(); }
    if (a === "cancelar-vinculo") { S.vinculo = null; S.error = ""; return render(); }
    if (a === "vista") { S.vista = b.dataset.v; S.error = ""; render(); scrollTo(0, 0); return actualizar(); }
    if (a === "dia") { S.dia = b.dataset.f; return render(); }
    if (a === "salir") { guardarToken(null); S.datos = null; S.error = ""; S.modo = "entrar"; try { window.google?.accounts.id.disableAutoSelect(); } catch (_) {} return render(); }
    if (a === "reservar") return hacer(async () => {
      const j = await api("/reservar", { metodo: "POST", cuerpo: { claseId: b.dataset.c, fecha: b.dataset.f }, sesion: true });
      await cargar(); render();
      aviso(`Reservada ✅ Folio ${j.folio}${j.restantes === null ? "" : ` · te quedan ${j.restantes}`}`);
    }, { boton: b });
    if (a === "ticket") return hacer(async () => {
      const t = await api(`/reservas/${encodeURIComponent(b.dataset.id)}/ticket`, { sesion: true });
      abrirCapa(`<div class="sp-card"><h2>${esc(t.clase)}</h2><p class="sp-sub">${esc(diaTxt(t.fecha))} · ${esc(hora12(t.hora))}${t.coach ? ` · ${esc(t.coach)}` : ""}</p>
        <img class="sp-qr" src="${esc(t.qr)}" alt="Código QR de tu reserva"><p class="mono" style="margin:0 0 12px;font-weight:700">${esc(t.folio)}</p>
        <p class="sp-ayuda" style="margin-bottom:12px">Muéstralo en recepción al llegar.</p><button class="btn btn-primary" type="button" data-a="cerrar">Listo</button></div>`);
    }, { boton: b });
    if (a === "cancelar") {
      const r = S.datos.proximas.find(x => x.id === b.dataset.id); if (!r) return;
      return abrirCapa(`<div class="sp-card"><h2>¿Cancelar tu lugar?</h2><p class="sp-sub">${esc(r.clase)} · ${esc(diaTxt(r.fecha))} · ${esc(hora12(r.hora))}</p>
        <p class="${r.aTiempo ? "sp-ayuda" : "sp-aviso"}" style="margin-bottom:14px">${r.aTiempo ? "La clase regresa a tu paquete." : `Faltan menos de ${S.datos.politica.horasCancelar} h: la clase se descuenta de tu paquete aunque canceles.`}</p>
        <div class="sp-form"><button class="btn btn-danger" type="button" data-a="cancelar-ok" data-id="${esc(r.id)}">Sí, cancelar</button><button class="btn" type="button" data-a="cerrar">No, conservarla</button></div></div>`);
    }
    if (a === "comprar") {
      const p = S.datos.catalogo.find(x => x.id === b.dataset.id); if (!p) return;
      return abrirCapa(`<div class="sp-card"><h2>${esc(p.nombre)}</h2><p class="sp-sub">${esc(infoPaquete(p))}</p>
        <p class="mono" style="font-size:30px;font-weight:700;margin:0 0 10px;color:var(--accent)">${precio(p.precio)}</p>
        <p class="sp-ayuda" style="margin-bottom:14px">Te llevamos a Mercado Pago para pagar con tu tarjeta. Al terminar regresas aquí con tus clases cargadas.</p>
        <div class="sp-form"><button class="btn btn-primary" type="button" data-a="comprar-ok" data-id="${esc(p.id)}">${ico("tarjeta", 18)}Ir a pagar</button><button class="btn" type="button" data-a="cerrar">Atrás</button></div></div>`);
    }
    if (a === "comprar-ok") return hacer(async () => {
      const j = await api("/pagar", { metodo: "POST", cuerpo: { paqueteId: b.dataset.id, volver: location.origin + location.pathname }, sesion: true });
      location.href = j.url;
    }, { boton: b });
    if (a === "cancelar-ok") return hacer(async () => {
      const j = await api(`/reservas/${encodeURIComponent(b.dataset.id)}/cancelar`, { metodo: "POST", cuerpo: {}, sesion: true });
      cerrarCapa(); await cargar(); render(); aviso(j.devuelta ? "Cancelada. La clase regresó a tu paquete." : "Cancelada. La clase se descontó.");
    }, { boton: b });
  });

  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-f]"); if (!f) return;
    e.preventDefault(); S.error = "";
    const boton = f.querySelector('[type="submit"]'), tipo = f.dataset.f;
    if (tipo === "login") return hacer(async () => { await entrar((await api("/login", { metodo: "POST", cuerpo: { s: slug, email: val("lMail"), password: document.getElementById("lPass").value } })).token); }, { boton });
    if (tipo === "registro") return hacer(async () => {
      const datos = S.alta === "nuevo" ? { nuevo: true, nombre: val("rNom"), telefono: val("rWa") } : { numero: val("rNum"), ultimos4: val("rTel") };
      const j = await api("/registro", { metodo: "POST", cuerpo: { s: slug, ...datos, email: val("rMail"), password: document.getElementById("rPass").value } });
      await entrar(j.token, j.numero);
    }, { boton });
    if (tipo === "vinculo") return hacer(async () => {
      const datos = S.alta === "nuevo" ? { nuevo: { nombre: val("vNom"), telefono: val("vWa") } } : { numero: val("vNum"), ultimos4: val("vTel") };
      const j = await api("/google", { metodo: "POST", cuerpo: { s: slug, credential: S.vinculo.credential, ...datos } });
      await entrar(j.token, j.numero);
    }, { boton });
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { cerrarCapa(); cerrarLegal(); } });

  /* Lo que cambia en recepción (un paquete cargado, una clase cancelada) se ve al cambiar de sección o al volver a la pestaña */
  async function actualizar() {
    if (!S.token || !S.datos || S.ocupado) return;
    const antes = JSON.stringify(S.datos);
    await cargar().catch(() => {});
    if (S.datos && JSON.stringify(S.datos) !== antes) render();
    else if (!S.datos) render();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) actualizar(); });

  /* Al volver de Mercado Pago: se confirma el pago con el servidor (no con lo que diga la liga) y se limpia la dirección */
  async function regresoDePago() {
    const q = new URLSearchParams(location.search), estado = q.get("pago"), id = q.get("payment_id") || q.get("collection_id"), plat = q.get("plat") === "1";   // plat=1: pago de la suscripción de rutina propia (lo cobra la plataforma)
    if (!estado) return;
    history.replaceState(null, "", `${location.pathname}?s=${encodeURIComponent(slug)}`);
    if (!S.token || !S.datos) return;
    if (!id || estado === "fallo") return aviso("El pago no se completó. No se hizo ningún cargo.");
    try {
      const j = await api(plat ? "/rutina-propia/verificar" : "/pagar/verificar", { metodo: "POST", cuerpo: { paymentId: id }, sesion: true });
      if (j.estado === "aprobado" && j.cita) { await cargar(); S.vista = "clases"; render(); aviso("¡Pago recibido! Tu cita ya está pagada ✅"); }
      else if (j.estado === "aprobado") { await cargar(); const rutina = S.datos?.rutinas?.mias.some(r => r.nombre === j.paquete) || Object.values(S.datos?.rutinas?.servicios || {}).some(x => x && x.nombre === j.paquete); S.vista = rutina ? "rutina" : "clases"; render(); aviso(rutina ? `¡Pago recibido! ${j.paquete} ya está en tu perfil` : `¡Pago recibido! Ya tienes tu paquete ${j.paquete || ""}`.trim()); }
      else if (j.estado === "pendiente") aviso("Tu pago está en proceso. Cuando se apruebe tus clases se cargan solas.");
      else aviso("El pago no fue aprobado. No se hizo ningún cargo.");
    } catch (e) { aviso(e.message); }
  }

  /* Para los módulos que se montan encima (socio-rutinas.js: «Mi rutina» del gimnasio) */
  window.SocioApp = { S, api, hacer, aviso, abrirCapa, cerrarCapa, render, cargar, esc, ico, ICO, precio, fechaCorta, diaTxt, vistas, ganchos, pintarColor, ymd, aFecha, HOY };

  /* ---------- arranque ---------- */
  (async () => {
    tema();
    if (!slug) { raiz.innerHTML = `<section class="sp-card"><h2>Esta liga no es válida</h2><p class="sp-sub" style="margin:0">Pídele a tu studio la liga de su portal.</p></section>`; return; }
    try { S.studio = await api(`/studio?s=${encodeURIComponent(slug)}`); }
    catch (e) { raiz.innerHTML = `<section class="sp-card"><h2>Portal no disponible</h2><p class="sp-sub" style="margin:0">${esc(e.status === 404 ? "Este studio todavía no tiene su portal abierto. Pregunta en recepción." : e.message)}</p></section>`; return; }
    pintarColor(S.studio.paleta);
    try { localStorage.setItem("asst_ultimo_portal", slug); } catch (e) {}
    if (S.token) await cargar().catch(() => {});
    render();
    await regresoDePago();
  })();
})();
