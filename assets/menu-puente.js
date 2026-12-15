/* Puente a Menü: botón junto al usuario (solo admins). Pide un pase de 60 s a la API,
   cubre la pantalla con la cortina de Menü que crece desde el botón y entra a
   menu.nouve.mx con la misma cuenta. Allá la cortina se desvanece (admin/?llegada=1). */
(() => {
  const ICONO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 6.5V14H17"/></svg>';
  let fuente = false, yendo = false;
  const cargarFuente = () => {
    if (fuente) return; fuente = true;
    const l = document.createElement("link"); l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Fredoka:wght@700&display=swap"; document.head.appendChild(l);
  };
  function ponerBotones() {
    try { if (!S.usuario || !esAdmin()) return; } catch { return; }   // app.js aún no carga
    cargarFuente();
    const tira = document.querySelector(".account-strip");
    if (tira && !tira.querySelector("[data-ir-menu]")) {
      tira.querySelector("[data-salir]")?.insertAdjacentHTML("beforebegin", `<button type="button" class="utility-button ir-menu" data-ir-menu aria-label="Ir a Menü" title="Ir a Menü">${ICONO}</button>`);
    }
    const movil = document.querySelector(".admins-movil");
    if (movil && !document.querySelector(".ir-menu-movil")) {
      movil.insertAdjacentHTML("afterend", `<button type="button" class="admins-btn admins-movil ir-menu-movil" data-ir-menu aria-label="Ir a Menü" title="Ir a Menü">${ICONO}</button>`);
    }
  }
  new MutationObserver(ponerBotones).observe(document.body, { childList: true, subtree: true });

  async function irAMenu(boton) {
    if (yendo) return; yendo = true;
    const r = boton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const radio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const capa = document.createElement("div");
    capa.className = "menu-puente"; capa.setAttribute("role", "status"); capa.setAttribute("aria-live", "polite");
    capa.style.setProperty("--x", x + "px"); capa.style.setProperty("--y", y + "px"); capa.style.setProperty("--r", radio + "px");
    capa.innerHTML = '<div class="mp-logo" aria-label="Menü">Men<span>ü</span></div><p class="mp-txt">Entrando a Menü…</p>';
    document.body.appendChild(capa);
    const pase = Store.api("POST", "/menu/pase", {}, { silencioso: true });
    requestAnimationFrame(() => capa.classList.add("abierta"));
    try {
      const [{ url, pase: t }] = await Promise.all([pase, new Promise(ok => setTimeout(ok, matchMedia("(prefers-reduced-motion: reduce)").matches ? 150 : 900))]);
      const f = document.createElement("form"); f.method = "post"; f.action = url;
      const i = document.createElement("input"); i.type = "hidden"; i.name = "pase"; i.value = t; f.appendChild(i);
      // En nouve.mx Menü se abre DENTRO de Assistant (marco a pantalla completa): en el celular no sale de la app.
      if (/\.nouve\.mx$/.test(location.hostname)) abrirMarco(f, capa, new URL(url).origin);
      else { document.body.appendChild(f); f.submit(); }
    } catch (e) {
      capa.classList.remove("abierta"); setTimeout(() => capa.remove(), 500); yendo = false;
      toast(e.message || "No se pudo abrir Menü.");
    }
  }
  /* ---- Menü dentro de Assistant ---- */
  let marco = null, origenMenu = "";
  function abrirMarco(form, capa, origen) {
    origenMenu = origen;
    marco = document.createElement("iframe");
    marco.name = "menuMarco"; marco.className = "menu-marco"; marco.title = "Menü";
    document.body.appendChild(marco);
    form.target = "menuMarco"; document.body.appendChild(form); form.submit(); form.remove();
    document.documentElement.classList.add("con-menu");
    try { history.pushState({ menuMarco: 1 }, ""); } catch {}
    // la cortina de Assistant se quita cuando Menü avisa que ya está listo (su propia cortina sigue y se desvanece)
    const quitar = () => { capa.remove(); yendo = false; };
    capa._quitar = quitar; marco._capa = capa;
    setTimeout(() => { if (capa.isConnected) quitar(); }, 10000);
  }
  function cerrarMarco(desdeHistorial) {
    if (!marco) return;
    const c = llegada();
    setTimeout(() => {
      marco?.remove(); marco = null; document.documentElement.classList.remove("con-menu");
      try { if (!desdeHistorial && history.state?.menuMarco) history.back(); } catch {}
      c.cerrar();
    }, 80);
  }
  addEventListener("message", e => {
    if (!marco || e.origin !== origenMenu || e.source !== marco.contentWindow) return;
    const tipo = e.data && e.data.tipo;
    if (tipo === "menu:listo") marco._capa?._quitar?.();
    else if (tipo === "menu:volver" || tipo === "menu:salir") cerrarMarco(false);
  });
  addEventListener("popstate", () => { if (marco) cerrarMarco(true); });

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-ir-menu]"); if (!b || !S.usuario || !esAdmin()) return;
    e.preventDefault(); irAMenu(b);
  });
  /* Llegada desde Menü: cortina con la marca de Assistant que ya cubre todo y se desvanece
     cuando la app está lista (la usa el arranque de app.js). */
  function llegada() {
    const c = document.createElement("div");
    c.className = "menu-puente asst-puente abierta llegada"; c.setAttribute("role", "status");
    c.innerHTML = '<img class="mp-asst" src="assets/logo-blanco.png" alt="Assistant"><p class="mp-txt">Regresando a Assistant…</p>';
    (document.body || document.documentElement).appendChild(c);
    return {
      saludar(n) { if (n) c.querySelector(".mp-txt").textContent = "Hola, " + n; },
      cerrar() { setTimeout(() => { c.classList.add("saliendo"); setTimeout(() => c.remove(), 750); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 150 : 600); },
    };
  }
  window.MenuPuente = { llegada };
  // si el navegador regresa con "Atrás" desde Menü, quitar la cortina
  addEventListener("pageshow", e => { if (e.persisted) { document.querySelectorAll(".menu-puente").forEach(c => c.remove()); yendo = false; } });
})();
