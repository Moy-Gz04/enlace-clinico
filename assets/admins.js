/* Administradores del Sistema: lista de cuentas admin y perfil propio con banner y foto (estilo Menü).
   Usa las funciones globales de app.js (capa, Store, esc, ICON, S, toast, reducirImagen, recortarCuadrado). */
(() => {
  let lista = null;                      // caché de GET /api/admins
  const yoId = () => S.usuario?.id;
  const yo = () => lista?.find(a => a.id === yoId()) || null;
  const nombreDe = a => a.nombre || a.usuario.split("@")[0].replace(/[._]/g, " ");
  const fecha = v => v ? new Date(v).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "—";
  const acceso = v => {
    if (!v) return "Sin accesos";
    const t = new Date(v), h = t.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true });
    return `${t.toDateString() === new Date().toDateString() ? "Hoy" : fecha(v)}, ${h}`;
  };
  const av = (a, clase) => `<span class="${clase}"><span class="adm-av-in">${a.foto ? `<img src="${esc(a.foto)}" alt="">` : `<b>${esc(iniciales(nombreDe(a)))}</b>`}</span></span>`;
  /* insignias (se asignan en la base, columna usuarios.insignias) */
  const INSIGNIAS = {
    desarrollador: { t: "Desarrollador", i: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>' },
    vendedor: { t: "Vendedor", i: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>' },
  };
  const insignias = (a, chica) => (a.insignias || []).filter(k => INSIGNIAS[k]).map(k => `<span class="adm-ins ${k}${chica ? " chica" : ""}" title="${INSIGNIAS[k].t}">${svg(INSIGNIAS[k].i)}${INSIGNIAS[k].t}</span>`).join("");
  // en la tarjeta de la lista solo van los íconos, arriba a la izquierda; en el perfil se ven completas
  const icoInsignias = a => { const ks = (a.insignias || []).filter(k => INSIGNIAS[k]); return ks.length ? `<span class="adm-ins-icos" aria-label="${ks.map(k => INSIGNIAS[k].t).join(", ")}">${ks.map(k => `<i class="${k}" title="${INSIGNIAS[k].t}">${svg(INSIGNIAS[k].i)}</i>`).join("")}</span>` : ""; };
  const banner = (a, clase) => `<div class="${clase}">${a.banner ? `<img src="${esc(a.banner)}" alt="">` : ""}</div>`;

  async function cargar(silencioso) {
    const r = await Store.api("GET", "/admins", undefined, { silencioso, texto: "Cargando administradores…" });
    lista = r.admins || [];
    if (typeof pintarNav === "function" && $("#userbox")) pintarNav();
    return lista;
  }

  /* ---------- ventana 1: lista ---------- */
  async function abrirLista() {
    try { await cargar(); } catch (e) { return toast(e.message); }
    const orden = [...lista].sort((a, b) => (b.id === yoId()) - (a.id === yoId()));
    capa(`<div class="modal adm-modal" role="dialog" aria-modal="true" aria-labelledby="admT">
      <div class="modal-h"><h2 id="admT">Equipo</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b"><div class="adm-grid">${orden.map(a => `
        <button type="button" class="adm-card" data-adm="${esc(a.id)}">
          ${banner(a, "adm-card-ban")}${icoInsignias(a)}
          ${av(a, "adm-av adm-av-s")}
          <b>${esc(nombreDe(a))}</b><small>@${esc(a.usuario)}</small>
          ${a.id === yoId() ? `<span class="adm-tu">Tú · ver mi perfil</span>` : `<span class="adm-ver">Ver perfil</span>`}
        </button>`).join("")}</div></div></div>`);
    $("#ov").querySelectorAll("[data-adm]").forEach(b => b.addEventListener("click", () => abrirPerfil(b.dataset.adm)));
  }

  /* ---------- ventana 2: perfil ---------- */
  function abrirPerfil(id, editando = false) {
    const a = lista.find(x => x.id === id); if (!a) return abrirLista();
    const mio = a.id === yoId();
    const cuerpo = editando ? `
      <form class="adm-form" id="admF">
        <label class="field"><span>Nombre</span><input class="input" name="nombre" maxlength="60" required value="${esc(a.nombre || "")}"></label>
        <label class="field"><span>Descripción <small>(máx. 160)</small></span><textarea class="input" name="bio" maxlength="160" rows="3" placeholder="Ej. Coordinación de agenda y soporte a médicos">${esc(a.bio || "")}</textarea></label>
        <p class="adm-msg" id="admMsg" role="alert"></p>
        <div class="adm-acc"><button type="button" class="btn" data-cancelar>Cancelar</button><button type="submit" class="btn btn-primary">Guardar</button></div>
      </form>` : `
      ${a.bio ? `<p class="adm-bio">${esc(a.bio)}</p>` : mio ? `<p class="adm-bio vacio">Agrega una descripción para que el equipo sepa de qué te encargas.</p>` : ""}
      <div class="adm-datos"><div><small>Último acceso</small><b>${esc(acceso(a.ultimoAcceso))}</b></div><div><small>Miembro desde</small><b>${esc(fecha(a.creado))}</b></div></div>
      ${mio ? `
      <div class="adm-engrane" id="admEng">
        <button type="button" class="adm-eng-btn" data-engrane aria-expanded="false" aria-controls="admBarra" aria-label="Opciones de mi perfil" title="Opciones de mi perfil">${svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>')}</button>
        <div class="adm-barra" id="admBarra" inert><div class="adm-barra-in">
          <button type="button" data-cambiar="banner">${ICON.camara}<span>${a.banner ? "Banner" : "Agregar banner"}</span></button>
          <button type="button" data-cambiar="foto">${ICON.usuario}<span>${a.foto ? "Foto" : "Agregar foto"}</span></button>
          <button type="button" class="prim" data-editar>${ICON.editar}<span>Editar</span></button>
          ${a.foto ? `<button type="button" class="peligro" data-quitar="foto">${svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}<span>Quitar foto</span></button>` : ""}
          ${a.banner ? `<button type="button" class="peligro" data-quitar="banner">${svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}<span>Quitar banner</span></button>` : ""}
        </div></div>
      </div>` : `<div class="adm-acc"><button type="button" class="btn" data-volver>Ver todos</button></div>`}`;
    capa(`<div class="modal adm-perfil" role="dialog" aria-modal="true" aria-labelledby="admPN">
      <div class="adm-portada">${a.banner ? `<img src="${esc(a.banner)}" alt="">` : ""}
        <button type="button" class="adm-flota izq" data-volver aria-label="Volver a administradores">${svg('<path d="M15 18l-6-6 6-6"/>')}</button>
        <button type="button" class="adm-flota" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button>
      </div>
      <div class="adm-cab">
        <div class="adm-fila">${av(a, "adm-av adm-av-l")}
          <div class="adm-nombre"><h2 id="admPN">${esc(nombreDe(a))}</h2><small>@${esc(a.usuario)}</small></div></div>
        <div class="adm-ins-fila izq"><span class="adm-rol">${ICON.verificar}Administrador del sistema${mio ? " · Tú" : ""}</span>${insignias(a)}</div>
        ${cuerpo}
      </div></div>`, { fijo: editando });
    const ov = $("#ov");
    ov.querySelectorAll("[data-volver]").forEach(b => b.addEventListener("click", abrirLista));
    const eng = ov.querySelector("[data-engrane]");
    eng?.addEventListener("click", () => {
      const abierto = eng.getAttribute("aria-expanded") !== "true";
      eng.setAttribute("aria-expanded", String(abierto)); ov.querySelector("#admEng").classList.toggle("abierto", abierto);
      ov.querySelector("#admBarra").inert = !abierto;
    });
    ov.querySelector("[data-editar]")?.addEventListener("click", () => abrirPerfil(id, true));
    ov.querySelector("[data-cancelar]")?.addEventListener("click", () => abrirPerfil(id));
    ov.querySelectorAll("[data-cambiar]").forEach(b => b.addEventListener("click", () => cambiar(b.dataset.cambiar, id)));
    ov.querySelectorAll("[data-quitar]").forEach(b => b.addEventListener("click", () => guardar({ [b.dataset.quitar]: null }, id, b.dataset.quitar === "foto" ? "Foto quitada" : "Banner quitado")));
    ov.querySelector("#admF")?.addEventListener("submit", e => {
      e.preventDefault(); const f = new FormData(e.target), n = String(f.get("nombre") || "").trim();
      if (n.length < 3) { $("#admMsg").textContent = "Escribe tu nombre (mínimo 3 letras)."; return; }
      guardar({ nombre: n, bio: String(f.get("bio") || "").trim() }, id, "Perfil guardado");
    });
  }

  function elegirImagen(tipo, id) {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/jpeg,image/png,image/webp";
    inp.addEventListener("change", async () => {
      const f = inp.files?.[0]; if (!f) return;
      if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return toast("Usa una imagen JPG, PNG o WEBP.");
      if (f.size > 12 * 1024 * 1024) return toast("La imagen pesa más de 12 MB.");
      ajustar(URL.createObjectURL(f), tipo, id, true);
    });
    inp.click();
  }
  /* abre el ajuste con la imagen actual (si hay) o pide una nueva */
  function cambiar(tipo, id) {
    const a = lista.find(x => x.id === id);
    if (a?.[tipo]) ajustar(a[tipo], tipo, id, false); else elegirImagen(tipo, id);
  }

  /* ---------- ajuste: arrastrar para mover, zoom con el control o la rueda ---------- */
  const SALIDA = { foto: [400, 400], banner: [1400, 520] };
  async function ajustar(src, tipo, id, temporal) {
    const img = new Image(); img.src = src;
    try { await img.decode(); } catch (e) { if (temporal) URL.revokeObjectURL(src); return toast("No se pudo abrir la imagen."); }
    const [OW, OH] = SALIDA[tipo];
    const ov = sobre(`<div class="modal flotante adm-ajuste" role="dialog" aria-modal="true" aria-labelledby="ajT">
      <div class="modal-h"><h2 id="ajT">${tipo === "foto" ? "Ajustar foto de perfil" : "Ajustar banner"}</h2><button type="button" class="x" data-cerrar2 aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b">
        <div class="aj-marco ${tipo}" id="ajM"><img src="${esc(src)}" alt="" draggable="false" id="ajI"><span class="aj-mascara" aria-hidden="true"></span></div>
        <p class="aj-tip">Arrastra la imagen para acomodarla</p>
        <div class="aj-zoom"><button type="button" class="aj-zb" data-z="-1" aria-label="Alejar">${svg('<path d="M5 12h14"/>')}</button>
          <input type="range" id="ajZ" min="1" max="4" step="0.01" value="1" aria-label="Zoom">
          <button type="button" class="aj-zb" data-z="1" aria-label="Acercar">${svg('<path d="M12 5v14M5 12h14"/>')}</button></div>
      </div>
      <div class="modal-f"><button type="button" class="btn" data-otra>${ICON.camara}Elegir otra imagen</button><button type="button" class="btn" data-centrar>Centrar</button><button type="button" class="btn btn-primary" data-listo>Guardar</button></div></div>`);
    const M = ov.querySelector("#ajM"), I = ov.querySelector("#ajI"), Z = ov.querySelector("#ajZ");
    let W = 0, H = 0, base = 1, z = 1, x = 0, y = 0;
    const medir = () => { W = M.clientWidth; H = M.clientHeight; base = Math.max(W / img.width, H / img.height); };
    const pintar = () => {
      const s = base * z, iw = img.width * s, ih = img.height * s;
      x = Math.min(0, Math.max(W - iw, x)); y = Math.min(0, Math.max(H - ih, y));   // la imagen siempre cubre el marco
      I.style.width = iw + "px"; I.style.height = ih + "px"; I.style.transform = `translate(${x}px,${y}px)`;
    };
    const centrar = () => { const s = base * z; x = (W - img.width * s) / 2; y = (H - img.height * s) / 2; pintar(); };
    const zoomA = (nz, cx = W / 2, cy = H / 2) => {   // zoom manteniendo fijo el punto (cx,cy)
      nz = Math.min(4, Math.max(1, nz)); const k = nz / z;
      x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; Z.value = z; pintar();
    };
    medir(); centrar();
    Z.addEventListener("input", () => zoomA(+Z.value));
    ov.querySelectorAll("[data-z]").forEach(b => b.addEventListener("click", () => zoomA(z + (+b.dataset.z) * .25)));
    M.addEventListener("wheel", e => { e.preventDefault(); const r = M.getBoundingClientRect(); zoomA(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    // arrastre con uno o dos dedos (pellizco = zoom)
    const ptrs = new Map(); let dist0 = 0, z0 = 1;
    M.addEventListener("pointerdown", e => { M.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); M.classList.add("arrastrando"); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; dist0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = z; } });
    M.addEventListener("pointermove", e => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      if (ptrs.size === 1) { x += e.clientX - p[0]; y += e.clientY - p[1]; pintar(); }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2 && dist0) { const [a, b] = [...ptrs.values()], r = M.getBoundingClientRect(); zoomA(z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / dist0, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
    });
    const soltar = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) dist0 = 0; if (!ptrs.size) M.classList.remove("arrastrando"); };
    M.addEventListener("pointerup", soltar); M.addEventListener("pointercancel", soltar);
    M.addEventListener("keydown", e => { const d = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key]; if (d) { e.preventDefault(); x += d[0]; y += d[1]; pintar(); } });
    M.tabIndex = 0;
    const alCambiarTam = () => { if (!M.isConnected) return window.removeEventListener("resize", alCambiarTam); const fx = W ? -x / (img.width * base * z) : 0, fy = H ? -y / (img.height * base * z) : 0; medir(); x = -fx * img.width * base * z; y = -fy * img.height * base * z; pintar(); };
    window.addEventListener("resize", alCambiarTam);
    const fin = () => { window.removeEventListener("resize", alCambiarTam); if (temporal) URL.revokeObjectURL(src); };
    ov.querySelectorAll("[data-cerrar2]").forEach(b => b.addEventListener("click", fin));
    ov.querySelector("[data-centrar]").addEventListener("click", () => { z = 1; Z.value = 1; medir(); centrar(); });
    ov.querySelector("[data-otra]").addEventListener("click", () => { fin(); cerrarSobre(); elegirImagen(tipo, id); });
    ov.querySelector("[data-listo]").addEventListener("click", async () => {
      const k = OW / W, cv = document.createElement("canvas"); cv.width = OW; cv.height = OH;
      const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, OW, OH); g.imageSmoothingQuality = "high";
      g.drawImage(img, x * k, y * k, img.width * base * z * k, img.height * base * z * k);
      const url = cv.toDataURL("image/jpeg", tipo === "foto" ? .88 : .82);
      fin(); cerrarSobre();
      await guardar({ [tipo]: url }, id, tipo === "foto" ? "Foto de perfil actualizada" : "Banner actualizado");
    });
  }

  async function guardar(cambios, id, aviso) {
    try {
      const r = await Store.api("PUT", "/admins/yo", cambios);
      lista = lista.map(x => x.id === r.admin.id ? r.admin : x);
      if (r.usuario) { S.usuario = { ...S.usuario, nombre: r.usuario.nombre }; try { guardarSesion(); } catch (e) {} }
      pintarNav(); abrirPerfil(id); toast(aviso);
    } catch (e) { const m = $("#admMsg"); if (m) m.textContent = e.message; else toast(e.message); }
  }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-admins]"); if (!b || !S.usuario || !esAdmin()) return;
    e.preventDefault(); abrirLista();
  });
  // al entrar, trae la foto propia para el recuadro de usuario (sin bloquear la pantalla)
  let ultimo = null;
  setInterval(() => { if (S.usuario && esAdmin() && ultimo !== S.usuario.id) { ultimo = S.usuario.id; cargar(true).catch(() => { ultimo = null; }); } if (!S.usuario) { ultimo = null; lista = null; } }, 1500);

  window.AdminsUI = { yo, abrir: abrirLista };
})();
