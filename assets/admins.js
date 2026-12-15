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
      <div class="modal-h"><div><span class="eyebrow">Equipo</span><h2 id="admT">Administradores del Sistema</h2></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b"><div class="adm-grid">${orden.map(a => `
        <button type="button" class="adm-card" data-adm="${esc(a.id)}">
          ${banner(a, "adm-card-ban")}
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
      <div class="adm-acc">${mio ? `
        <button type="button" class="btn" data-cambiar="banner">${ICON.camara}Cambiar banner</button>
        <button type="button" class="btn" data-cambiar="foto">${ICON.usuario}${a.foto ? "Cambiar foto" : "Agregar foto"}</button>
        <button type="button" class="btn btn-primary" data-editar>${ICON.editar}Editar perfil</button>` : `
        <button type="button" class="btn" data-volver>Ver todos</button>`}</div>
      ${mio && (a.foto || a.banner) ? `<div class="adm-quitar">${a.foto ? `<button type="button" class="btn btn-sm" data-quitar="foto">Quitar foto</button>` : ""}${a.banner ? `<button type="button" class="btn btn-sm" data-quitar="banner">Quitar banner</button>` : ""}</div>` : ""}`;
    capa(`<div class="modal adm-perfil" role="dialog" aria-modal="true" aria-labelledby="admPN">
      <div class="adm-portada">${a.banner ? `<img src="${esc(a.banner)}" alt="">` : ""}
        <button type="button" class="adm-flota izq" data-volver aria-label="Volver a administradores">${svg('<path d="M15 18l-6-6 6-6"/>')}</button>
        <button type="button" class="adm-flota" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button>
        ${mio && !editando ? `<button type="button" class="adm-ban-cam" data-cambiar="banner" aria-label="Cambiar banner">${ICON.camara}</button>` : ""}
      </div>
      <div class="adm-cab">
        <div class="adm-fila">${av(a, "adm-av adm-av-l")}${mio && !editando ? `<button type="button" class="adm-av-cam" data-cambiar="foto" aria-label="Cambiar foto de perfil">${ICON.camara}</button>` : ""}
          <div class="adm-nombre"><h2 id="admPN">${esc(nombreDe(a))}</h2><small>@${esc(a.usuario)}</small></div></div>
        <span class="adm-rol">${ICON.verificar}Administrador del sistema${mio ? " · Tú" : ""}</span>
        ${cuerpo}
      </div></div>`, { fijo: editando });
    const ov = $("#ov");
    ov.querySelectorAll("[data-volver]").forEach(b => b.addEventListener("click", abrirLista));
    ov.querySelector("[data-editar]")?.addEventListener("click", () => abrirPerfil(id, true));
    ov.querySelector("[data-cancelar]")?.addEventListener("click", () => abrirPerfil(id));
    ov.querySelectorAll("[data-cambiar]").forEach(b => b.addEventListener("click", () => elegirImagen(b.dataset.cambiar, id)));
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
      try {
        const url = tipo === "foto" ? await recortarCuadrado(f, 360) : await reducirImagen(f, 1400, 520, .8);
        await guardar({ [tipo]: url }, id, tipo === "foto" ? "Foto de perfil actualizada" : "Banner actualizado");
      } catch (e) { toast(e.message); }
    });
    inp.click();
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
