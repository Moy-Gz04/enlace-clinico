/* Puente entre Assistant y Studio (solo admins). Las dos páginas son del mismo sitio y
   comparten la sesión, así que no hace falta pase: la cortina cubre la pantalla desde el
   botón, se cambia de página y allá se desvanece (?llegada=studio|assistant). */
(() => {
  const EN_STUDIO = document.documentElement.dataset.app === "studio";
  const ICONO_STUDIO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/></svg>';
  const ICONO_ASSISTANT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20 12 4l8 16"/><path d="M7.5 13.5h9"/></svg>';
  const MARCA_STUDIO = '<img class="sp-marca sp-logo-st" src="assets/logo-studio-oscuro.png" alt="Assistant Studio">';
  const destino = EN_STUDIO
    ? { url: "./?llegada=assistant", texto: "Volviendo a Assistant…", etiqueta: "Volver a Assistant", icono: ICONO_ASSISTANT, marca: '<div class="sp-marca sp-asst">ASSISTANT</div>' }
    : { url: "studio.html?llegada=studio", texto: "Entrando a Studio…", etiqueta: "Ir a Studio", icono: ICONO_STUDIO, marca: MARCA_STUDIO };

  function ponerBoton() {
    try { if (!S.usuario || !esAdmin()) return; } catch { return; }   // app.js aún no carga
    const tira = document.querySelector(".account-strip");
    if (tira && !tira.querySelector("[data-ir-studio]"))
      tira.querySelector("[data-salir]")?.insertAdjacentHTML("beforebegin", `<button type="button" class="utility-button ir-studio" data-ir-studio aria-label="${destino.etiqueta}" title="${destino.etiqueta}">${destino.icono}</button>`);
    // en el celular el menú lateral está oculto: botón flotante arriba a la izquierda
    if (document.querySelector("#app") && !document.querySelector(".ir-studio-movil"))
      document.querySelector("#app").insertAdjacentHTML("beforeend", `<button type="button" class="ir-studio-movil" data-ir-studio aria-label="${destino.etiqueta}" title="${destino.etiqueta}">${destino.icono}</button>`);
  }
  new MutationObserver(ponerBoton).observe(document.body, { childList: true, subtree: true });

  let yendo = false;
  function cruzar(boton) {
    if (yendo) return; yendo = true;
    const r = boton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const capa = document.createElement("div");
    capa.className = "studio-puente" + (EN_STUDIO ? " hacia-assistant" : "");
    capa.setAttribute("role", "status"); capa.setAttribute("aria-live", "polite");
    capa.style.setProperty("--x", x + "px"); capa.style.setProperty("--y", y + "px");
    capa.style.setProperty("--r", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
    capa.innerHTML = `${destino.marca}<p class="sp-txt">${destino.texto}</p>`;
    document.body.appendChild(capa);
    requestAnimationFrame(() => capa.classList.add("abierta"));
    setTimeout(() => location.assign(destino.url), matchMedia("(prefers-reduced-motion: reduce)").matches ? 150 : 750);
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-ir-studio]"); if (b) cruzar(b); });

  /* Llegada: la cortina de la otra página se desvanece aquí */
  const llegada = new URLSearchParams(location.search).get("llegada");
  if (llegada === (EN_STUDIO ? "studio" : "assistant")) {
    history.replaceState(null, "", location.pathname + location.hash);
    const capa = document.createElement("div");
    capa.className = "studio-puente abierta llegada" + (EN_STUDIO ? "" : " hacia-assistant");
    capa.setAttribute("aria-hidden", "true");
    capa.innerHTML = EN_STUDIO ? MARCA_STUDIO : '<div class="sp-marca sp-asst">ASSISTANT</div>';
    document.body.appendChild(capa);
    const quitar = () => { capa.classList.add("saliendo"); setTimeout(() => capa.remove(), 700); };
    // espera a que la app pinte algo detrás (sesión o login) y luego se va
    const espera = setInterval(() => { if (document.querySelector("#app, #fLogin")) { clearInterval(espera); setTimeout(quitar, 250); } }, 80);
    setTimeout(() => { clearInterval(espera); quitar(); }, 4000);
  }
})();
