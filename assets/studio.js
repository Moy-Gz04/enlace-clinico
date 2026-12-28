/* =====================================================================
   Studio (pilates, cycling, box…): apartado propio en studio.html, como Menü.
   - Cuenta "studio": su panel con Agenda, Clases, Maestros y lo que incluya su plan
     (Socios, Paquetes, Reportes), más Mi plan, Mi studio (con sus colores) y Mi cuenta.
   - Admin de Assistant: entra con el botón "Ir a Studio"; registra los studios, les asigna
     plan, registra sus pagos, edita los planes que ofrecemos y abre el panel de cualquiera.
   Los datos vienen de /api/studio/*; el servidor decide cupo, saldo y política.
   Usa las utilidades de app.js ($, esc, Store, S, capa, toast, ICON…).
   ===================================================================== */
(() => {
  const esStudio = () => S.usuario?.rol === "studio";
  const ST = { id: "", datos: null, firma: "", de: "", lista: null, firmaLista: "", dia: "", busca: "", pag: 0 };
  const DIAS_L = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const GIROS = { pilates: "Pilates", cycling: "Cycling", box: "Box", yoga: "Yoga", funcional: "Funcional", barre: "Barre", gimnasio: "Gimnasio", barberia: "Barbería", otro: "Otro" };
  /* tipo de negocio de cada giro y de cada plan: studio, gimnasio o barbería (cada uno solo ve y contrata los planes de su tipo) */
  const tipoGiro = g => g === "gimnasio" || g === "barberia" ? g : "studio";
  const tipoPlan = p => p?.para === "gimnasio" || p?.para === "barberia" ? p.para : "studio";
  /* nichos en los que se separan los planes que ofrecemos */
  const NICHOS = {
    studio: { t: "Studios", uno: "studio", varios: "studios" },
    gimnasio: { t: "Gimnasios", uno: "gimnasio", varios: "gimnasios" },
    barberia: { t: "Barberías", uno: "barbería", varios: "barberías" },
  };
  const METODOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
  const OCUPA = ["reservada", "asistio", "falto"];
  const POR_PAGINA = 10;
  const irA = sub => `data-v="st_${sub}"`;

  Object.assign(ICON, {
    st_agenda: ICON.agenda,
    st_entradas: svg('<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/><path d="M10 8l4 4-4 4M14 12H4"/>'),
    st_clases: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 12h2M19 12h2"/>'),
    st_maestros: svg('<circle cx="9" cy="7" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 4l1.2 2.4L20 7l-2 1.9.5 2.6L16 10.3l-2.5 1.2"/>'),
    st_socios: ICON.pacientes,
    st_paquetes: svg('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    st_studio: svg('<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>'),
    studios: svg('<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>'),
    st_reportes: ICON.reportes,
    st_plan: ICON.planes,
    st_planes: ICON.planes,
  });

  /* ---------- plan del studio (lo que Assistant le vende) ---------- */
  const plan = () => D()?.plan || { nombre: "", modulos: {}, topes: {} };
  const tiene = m => !!plan().modulos?.[m];
  // sección → módulo que la enciende
  const MODULO_DE = { st_servicios: "citas", st_barberos: "citas", st_entradas: "socios", st_rutinas: "rutinas", st_socios: "socios", st_paquetes: "paquetes", st_reportes: "reportes" };
  const NOMBRE_MOD = { reservas: "Reservas", socios: "Socios", paquetes: "Venta de paquetes", whatsapp: "Bot de WhatsApp", portal: "Portal de socios", reportes: "Reportes", rutinas: "Rutinas", citas: "Citas" };
  const FONDO_PLAN = {
    "st-prueba": "linear-gradient(135deg,#C9CED6,#6B7280)",
    "st-reservas": "linear-gradient(135deg,#F1F3F6,#9AA3AE)",
    "st-completo": "linear-gradient(135deg,#F7DB7A,#B8862B)",
    "st-portal": "linear-gradient(135deg,#9FE0D0,#2F8F7B)",
    "barber-base": "linear-gradient(135deg,#F1F3F6,#9AA3AE)",
    "barber-plus": "linear-gradient(135deg,#F7DB7A,#B8862B)",
    "barber-portal": "linear-gradient(135deg,#9FE0D0,#2F8F7B)",
  };
  /* número de socio tal como lo ve recepción: S-0042 */
  const nSocio = s => s?.numero ? `S-${String(s.numero).padStart(4, "0")}` : "";
  const insignia = (p, tam = "") => `<span class="insignia-plan ${tam}" style="--fondo:${FONDO_PLAN[p?.id] || "linear-gradient(135deg,#9CA3AF,#4B5563)"}" title="Plan ${esc(p?.nombre || "")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 15.4 6.8 18.1l1-5.8L3.5 8.2l5.9-.9z" fill="currentColor"/></svg><span>${esc(p?.nombre || "Sin plan")}</span></span>`;
  /* Estado de la suscripción de un studio: misma lectura que la de los consultorios */
  function suscripcion(s, p) {
    if (s.estado === "pausada") return { txt: "Pausado", cls: "bad" };
    const t = hoy(), dias = f => Math.round((fromYmd(f) - fromYmd(t)) / 864e5);
    if (p?.prueba) {
      if (!s.pruebaHasta) return { txt: "En prueba", cls: "warn" };
      const r = dias(s.pruebaHasta);
      return r < 0 ? { txt: "Prueba vencida", cls: "bad" } : { txt: r === 0 ? "Prueba: último día" : `Prueba: quedan ${r} d`, cls: "warn" };
    }
    if (!s.proximoPago) return { txt: "Activo", cls: "ok" };
    const r = dias(s.proximoPago);
    if (r < 0) return { txt: `Pago vencido (${-r} d)`, cls: "bad" };
    if (r <= 5) return { txt: r === 0 ? "Pago hoy" : `Pago en ${r} d`, cls: "warn" };
    return { txt: "Al corriente", cls: "ok" };
  }

  /* ---------- colores de la empresa ----------
     Sin paleta, Studio usa su terracota (ajustes.css). Con paleta se pinta el acento elegido y
     se ajusta solo para que se lea bien en claro y en oscuro. */
  const PALETAS = [
    ["terracota", "Terracota", "#C2410C"], ["salvia", "Salvia", "#3F7A5E"], ["oceano", "Océano", "#1D6FA3"], ["ciruela", "Ciruela", "#7E3F8F"],
    ["grafito", "Grafito", "#3A4453"], ["rosa", "Rosa", "#C23B6E"], ["mostaza", "Mostaza", "#A87912"],
  ];
  const PALETA_KEY = "st-paleta";
  const aRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const aHex = rgb => "#" + rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
  const mezcla = (a, b, t) => aHex(aRgb(a).map((v, i) => v + (aRgb(b)[i] - v) * t));
  const luz = h => { const [r, g, b] = aRgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  /* oscurece (o aclara) el color hasta que se lea sobre el fondo */
  function legible(hex, fondo, minimo, hacia) {
    let c = hex;
    for (let i = 0; i < 20 && contraste(c, fondo) < minimo; i++) c = mezcla(c, hacia, .12);
    return c;
  }
  function cssPaleta(acento) {
    const claro = legible(acento, "#FFFFFF", 4, "#000000"), oscuro = legible(acento, "#121212", 5, "#FFFFFF");
    const rgba = (h, a) => `rgba(${aRgb(h).join(",")},${a})`;
    const tinta = h => luz(h) > .45 ? "#161616" : "#FFFFFF";
    return `html[data-app="studio"]{--amb-1:${rgba(claro, .11)};--accent:${claro};--accent-ink:${tinta(claro)};--accent-soft:${mezcla(claro, "#FFFFFF", .88)};
--pick:${claro};--pick-soft:${mezcla(claro, "#FFFFFF", .88)};--pick-glow:${rgba(claro, .3)};--go:${claro};--go-soft:${mezcla(claro, "#FFFFFF", .88)};--go-glow:${rgba(claro, .32)}}
html[data-app="studio"][data-theme="dark"]{--amb-1:${rgba(oscuro, .13)};--accent:${oscuro};--accent-ink:${tinta(oscuro)};--accent-soft:${mezcla(oscuro, "#121212", .78)};
--pick:${oscuro};--pick-soft:${mezcla(oscuro, "#121212", .78)};--pick-glow:${rgba(oscuro, .38)};--go:${oscuro};--go-ink:${mezcla(oscuro, "#FFFFFF", .7)};--go-soft:${mezcla(oscuro, "#121212", .78)};--go-glow:${rgba(oscuro, .38)}}`;
  }
  function aplicarPaleta(p, guardar = false) {
    let st = document.getElementById("stPaleta");
    const acento = p && /^#[0-9a-f]{6}$/i.test(p.acento || "") && p.preset !== "terracota" ? p.acento : null;
    if (!acento) { st?.remove(); if (guardar) try { localStorage.removeItem(PALETA_KEY); } catch (_) {} return; }
    if (!st) { st = document.createElement("style"); st.id = "stPaleta"; document.head.appendChild(st); }
    if (st.dataset.acento !== acento) { st.textContent = cssPaleta(acento); st.dataset.acento = acento; }
    if (guardar) try { localStorage.setItem(PALETA_KEY, JSON.stringify(p)); } catch (_) {}
  }
  // al abrir la página se pinta de una vez el color guardado, para que no parpadee el terracota
  if (typeof MODO_STUDIO !== "undefined" && MODO_STUDIO) try { aplicarPaleta(JSON.parse(localStorage.getItem(PALETA_KEY) || "null")); } catch (_) {}

  const idActual = () => esStudio() ? S.usuario.studioId : ST.id;
  const conStudio = ruta => esAdmin() ? `${ruta}${ruta.includes("?") ? "&" : "?"}studio=${encodeURIComponent(ST.id)}` : ruta;
  const D = () => ST.datos;
  const studio = () => D()?.studio || {};
  const hoyST = () => D()?.hoy || hoy();
  /* Gimnasio: sin agenda, clases ni maestros; en su lugar, entradas de socios y membresías por tiempo */
  const esGym = () => studio().giro === "gimnasio";
  /* Barbería: sin clases ni paquetes; en su lugar, citas por barbero y servicio con su cobro (studio-barberia.js) */
  const esBarberia = () => studio().giro === "barberia";
  /* Cada giro tiene sus secciones: si la que estaba abierta no es de este giro, se lleva a la que sí le toca */
  const vistaDelGiro = k => esGym() ? (["st_agenda", "st_clases", "st_maestros", "st_servicios", "st_barberos"].includes(k) ? "st_entradas" : k)
    : esBarberia() ? (["st_clases", "st_maestros", "st_paquetes", "st_entradas", "st_rutinas"].includes(k) ? "st_agenda" : k)
    : (["st_entradas", "st_rutinas", "st_servicios", "st_barberos"].includes(k) ? "st_agenda" : k);
  const claseDe = id => D().clases.find(c => c.id === id);
  const socioDe = id => D().socios.find(s => s.id === id);
  const maestroDe = id => (D().maestros || []).find(m => m.id === id);
  const clasesDe = maestroId => D().clases.filter(c => c.maestroId === maestroId);
  const politica = () => ({ horasCancelar: 12, diasAnticipacion: 14, ...(studio().politica || {}) });
  const minutosPara = (fecha, hora) => Math.round((fromYmd(fecha) - fromYmd(hoy())) / 864e5) * 1440 + minutos(hora) - (new Date().getHours() * 60 + new Date().getMinutes());
  const empezo = (fecha, hora) => minutosPara(fecha, hora) <= 0;
  const diasTexto = dias => [1, 2, 3, 4, 5, 6, 0].filter(n => (dias || []).includes(n)).map(n => DIAS[n]).join(", ");
  const saldoTexto = s => esGym() ? (s.saldo?.ilimitado ? "Activa" : "Sin membresía") : s.saldo?.ilimitado ? "Ilimitado" : s.saldo?.clases ? `${s.saldo.clases} clase${s.saldo.clases === 1 ? "" : "s"}` : "Sin paquete";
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
    ST.lista = j.studios; ST.planes = j.planes || []; ST.solicitudes = j.solicitudes || []; ST.firmaLista = firma;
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
  /* Las secciones dependen del plan: un studio cuyo plan no incluye socios, paquetes o reportes solo ve Agenda, Clases y Maestros. */
  const SECCIONES = [["st_agenda", "Agenda"], ["st_clases", "Clases"], ["st_maestros", "Maestros"], ["st_socios", "Socios"], ["st_paquetes", "Paquetes"], ["st_reportes", "Reportes"]];
  const SECCIONES_GYM = [["st_entradas", "Entradas"], ["st_socios", "Socios"], ["st_paquetes", "Membresías"], ["st_rutinas", "Rutinas"], ["st_reportes", "Reportes"]];
  const SECCIONES_BARBERIA = [["st_agenda", "Agenda"], ["st_servicios", "Servicios"], ["st_barberos", "Barberos"], ["st_socios", "Clientes"], ["st_reportes", "Reportes"]];
  const secciones = () => D() ? (esGym() ? SECCIONES_GYM : esBarberia() ? SECCIONES_BARBERIA : SECCIONES).filter(([k]) => !MODULO_DE[k] || tiene(MODULO_DE[k])) : SECCIONES.slice(0, 3);
  const SOLO_ADMIN = ["studios", "st_planes"];
  const abierto = () => esAdmin() && ST.id && !SOLO_ADMIN.includes(S.vista);
  const pendientesAdmin = () => ST.lista ? (ST.solicitudes || []).length : 0;
  function nav() {
    // el menú se valida contra S.vista antes de pintar la vista: sin esto, abrir un gimnasio (que no tiene Agenda) rebotaba a la lista de studios
    if (D() && ST.de === idActual()) {
      S.vista = vistaDelGiro(S.vista);
    }
    if (esStudio()) return [...secciones(), ["st_plan", "Mi plan"], ["st_studio", "Mi studio"], ["cuenta", "Mi cuenta"]];
    const arriba = [["studios", "Studios"], ["st_planes", pendientesAdmin() ? `Planes (${pendientesAdmin()})` : "Planes"]];
    return abierto() ? [...arriba, ...secciones(), ["st_studio", "Datos y plan"]] : arriba;
  }
  const principales = () => esBarberia() ? (esStudio() ? ["st_agenda", "st_servicios", "st_socios", "st_plan"] : abierto() ? ["studios", "st_agenda", "st_servicios", "st_studio"] : ["studios", "st_planes"]) : esGym() ? (esStudio() ? ["st_entradas", "st_socios", "st_paquetes", "st_plan"] : abierto() ? ["studios", "st_entradas", "st_socios", "st_studio"] : ["studios", "st_planes"])
    : esStudio() ? ["st_agenda", "st_clases", tiene("socios") ? "st_socios" : "st_maestros", "st_plan"] : abierto() ? ["studios", "st_agenda", "st_clases", "st_studio"] : ["studios", "st_planes"];

  function vista(k) {
    if (esAdmin() && k === "st_planes") { aplicarPaleta(null); return vPlanesAdmin(); }
    if (esAdmin() && (k === "studios" || !ST.id)) { aplicarPaleta(null); return vistaLista(); }
    if (k === "cuenta") return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre || "Studio")}</div><h1>Mi cuenta</h1></div></div>${pintarCambio(false)}`;
    if (!D() || ST.de !== idActual()) { refrescar(cargar, true); return cargaMedica(); }
    refrescar(cargar);
    if (k !== "st_studio") ST.previa = undefined;
    aplicarPaleta(ST.previa !== undefined ? ST.previa : studio().paleta, esStudio() && ST.previa === undefined);
    // un gimnasio no tiene agenda, clases ni maestros (y un studio no tiene entradas): se lleva a la sección que sí le toca
    { const destino = vistaDelGiro(k); if (destino !== k) { k = destino; S.vista = k; } }
    const sub = k.replace(/^st_/, ""), SB = esBarberia() && window.StudioBarberia;
    const html = MODULO_DE[k] && !tiene(MODULO_DE[k]) ? vBloqueo(MODULO_DE[k])
      : ({ agenda: SB ? SB.agenda : vAgenda, servicios: SB ? SB.servicios : vAgenda, barberos: SB ? SB.barberos : vAgenda, entradas: vEntradas, clases: vClases, maestros: vMaestros, socios: vSocios, paquetes: vPaquetes, rutinas: () => window.StudioRutinas ? window.StudioRutinas.vista() : vAgenda(), reportes: SB ? SB.reportes : vReportes, plan: vMiPlan, studio: vStudio }[sub] || vAgenda)();
    if (!esAdmin()) return html;
    const s = studio();
    return `<div class="st-barra"><button type="button" class="btn btn-sm" data-st-salir>Todos los studios</button><b>${esc(s.nombre)}</b>${s.estado === "pausada" ? `<span class="chip bad">Pausado</span>` : ""}</div>${html}`;
  }

  /* ================= Entradas (gimnasio) ================= */
  function vEntradas() {
    const t = hoyST(), b = norm(ST.busca), dias = f => Math.round((fromYmd(f) - fromYmd(t)) / 864e5);
    const vigente = s => D().compras.filter(c => c.socioId === s.id && !c.anulada && !c.rutinaId && c.inicio <= t && c.vence >= t).sort((a, c) => c.vence.localeCompare(a.vence))[0];
    const hoyE = (D().entradas || []).filter(e => e.fecha === t).sort((a, c) => c.hora.localeCompare(a.hora));
    const entro = new Map(hoyE.map(e => [e.socioId, e]));
    const conMembresia = D().socios.filter(vigente), porVencer = conMembresia.filter(s => dias(vigente(s).vence) <= 7).length;
    const resultados = b ? D().socios.filter(s => norm(s.nombre).includes(b) || (s.telefono || "").includes(b.replace(/\D/g, "") || "~") || norm(nSocio(s)).includes(b)).slice(0, 8) : [];
    const fila = s => {
      const v = vigente(s), e = entro.get(s.id), d = v ? dias(v.vence) : null;
      const chip = !v ? `<span class="chip bad">Sin membresía</span>` : `<span class="chip ${d <= 7 ? "warn" : "ok"}">Vence ${esc(fechaCorta(v.vence))}</span>`;
      const accion = !v ? (tiene("paquetes") ? `<button type="button" class="btn btn-sm btn-primary" data-st-vender="${esc(s.id)}">Vender membresía</button>` : "")
        : e ? `<span class="chip ok">Entró ${esc(h12(e.hora))}</span>` : `<button type="button" class="btn btn-sm btn-primary" data-st-entrada="${esc(s.id)}">Registrar entrada</button>`;
      return `<div class="row st-fila st-socio"><span class="avatar" style="--c:var(--accent)">${esc(iniciales(s.nombre))}</span>
        <span class="who"><b>${esc(s.nombre)}</b><small><span class="num">${esc(nSocio(s))}</span> · <span class="num">${esc(s.telefono || "sin teléfono")}</span></small></span>
        <span class="st-acc">${chip}${accion}</span></div>`;
    };
    return `<div class="head"><div><div class="eyebrow">${esc(fechaLarga(t))}</div><h1>Entradas</h1></div></div>
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Entradas hoy</span><b class="num">${hoyE.length}</b><small>socios que ya llegaron</small></div>
      <div class="panel kpi"><span>Membresías activas</span><b class="num">${conMembresia.length}</b><small>de ${D().socios.length} socio${D().socios.length === 1 ? "" : "s"}</small></div>
      <div class="panel kpi"><span>Por vencer</span><b class="num">${porVencer}</b><small>en los próximos 7 días</small></div>
      <div class="panel kpi"><span>Sin membresía</span><b class="num">${D().socios.length - conMembresia.length}</b><small>no pueden entrar</small></div>
    </div>
    <section class="panel"><div class="panel-h"><h2>Registrar entrada</h2></div>
      <div class="st-acc" style="padding:0 16px 12px"><label class="field st-busca" for="stBusca" style="flex:1"><input class="input" id="stBusca" aria-label="Buscar socio" data-st-form="busca" type="search" maxlength="40" value="${esc(ST.busca)}" placeholder="Número de socio, nombre o teléfono" autocomplete="off"></label></div>
      ${b ? `<div class="rows">${resultados.length ? resultados.map(fila).join("") : `<div class="empty"><b>Sin resultados</b>Prueba con otro nombre, teléfono o número de socio.</div>`}</div>` : ""}</section>
    <section class="panel"><div class="panel-h"><h2>Entradas de hoy</h2></div>
      <div class="rows">${hoyE.length ? hoyE.map(e => `<div class="row st-fila"><span class="when"><b class="num">${esc(h12(e.hora))}</b></span>
        <span class="who"><b>${esc(e.socio)}</b><small><span class="num">${esc(nSocio({ numero: e.numero }))}</span> · ${esc(e.membresia)}</small></span></div>`).join("") : `<div class="empty"><b>Aún no hay entradas hoy</b>Busca al socio por su número, nombre o teléfono para registrar su llegada.</div>`}</div></section>`;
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
    const conReservas = tiene("reservas");
    const diasHtml = `<div class="days st-dias">${dias.map(f => { const fd = fromYmd(f); return `<button type="button" data-st-dia="${f}" aria-pressed="${f === ST.dia}" aria-label="${esc(fechaLarga(f))}"><small>${DIAS[fd.getDay()]}</small><b class="num">${fd.getDate()}</b><small>${f === t ? "Hoy" : esc(fd.toLocaleDateString("es-MX", { month: "short" }))}</small></button>`; }).join("")}</div>`;
    const sesionesHtml = `<div class="st-sesiones">${ses.length ? ses.map(tarjetaSesion).join("") : `<div class="panel empty"><b>Sin clases este día</b><button type="button" class="btn" ${irA("clases")}>Ver horario</button></div>`}</div>`;
    // plan sin reservas: la agenda es el horario del día con su maestro y su sala
    if (!conReservas) {
      const maestrosHoy = new Set(vivas.map(s => s.clase.maestroId).filter(Boolean)).size, salas = new Set(vivas.map(s => s.clase.sala).filter(Boolean)).size;
      return `<div class="head"><div><div class="eyebrow">${esc(fechaLarga(ST.dia))}</div><h1>Agenda</h1></div></div>${diasHtml}
      <div class="kpis st-kpis">
        <div class="panel kpi"><span>Clases</span><b class="num">${vivas.length}</b><small>${ses.length - vivas.length ? `${ses.length - vivas.length} cancelada${ses.length - vivas.length > 1 ? "s" : ""}` : "en el día"}</small></div>
        <div class="panel kpi"><span>Maestros</span><b class="num">${maestrosHoy}</b><small>dan clase</small></div>
        <div class="panel kpi"><span>Lugares</span><b class="num">${cupo}</b><small>entre todas las clases</small></div>
        <div class="panel kpi"><span>Salas</span><b class="num">${salas}</b><small>en uso</small></div>
      </div>${sesionesHtml}`;
    }
    return `
    <div class="head"><div><div class="eyebrow">${esc(fechaLarga(ST.dia))}</div><h1>Agenda</h1></div>
      <form class="st-checkin" data-st-form="checkin" novalidate><label class="field" for="stCodigo"><span>Llegada</span><input class="input mono" id="stCodigo" maxlength="80" autocomplete="off" spellcheck="false" placeholder="Folio o QR"></label><button type="submit" class="btn btn-primary">Registrar</button></form></div>
    ${diasHtml}
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Clases</span><b class="num">${vivas.length}</b><small>${ses.length - vivas.length ? `${ses.length - vivas.length} cancelada${ses.length - vivas.length > 1 ? "s" : ""}` : "en el día"}</small></div>
      <div class="panel kpi"><span>Reservas</span><b class="num">${reservas}</b><small>de ${cupo} lugares</small></div>
      <div class="panel kpi"><span>Libres</span><b class="num">${Math.max(0, cupo - reservas)}</b><small>lugares</small></div>
      <div class="panel kpi"><span>Llegaron</span><b class="num">${llegaron}</b><small>${ST.dia > t ? "aún no empieza" : `de ${reservas}`}</small></div>
    </div>
    ${sesionesHtml}`;
  }
  function tarjetaSesion(s) {
    const c = s.clase, lleno = s.activas.length >= c.cupo, paso = empezo(s.fecha, c.hora), t = hoyST();
    if (!tiene("reservas")) return `<section class="panel st-sesion${s.cancelada ? " cancelada" : ""}">
      <div class="panel-h"><div class="st-ses-t"><b class="num">${esc(h12(c.hora))}</b><span><b>${esc(c.nombre)}</b><small>${esc([c.coach || "Sin maestro", c.sala, `${c.duracion} min`].filter(Boolean).join(" · "))}</small></span></div>
        <div class="st-acc">${s.cancelada ? `<span class="chip bad">Cancelada</span>` : `<span class="chip neu num">Cupo ${c.cupo}</span>`}</div></div>
      ${s.cancelada ? `<p class="note st-motivo">${esc(s.cancelada.motivo)}</p>` : ""}</section>`;
    const fila = r => `<div class="row st-res">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(r.socio))}</span>
        <span class="who"><b>${esc(r.socio)}</b><small><span class="mono">${esc(r.folio)}</span>${r.via === "whatsapp" ? " · WhatsApp" : r.via === "portal" ? " · Portal" : ""}</small></span>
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
    const lista = b ? todos.filter(s => norm(s.nombre).includes(b) || (s.telefono || "").includes(b.replace(/\D/g, "") || "~") || norm(nSocio(s)).includes(b)) : todos;
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA)); ST.pag = Math.min(ST.pag, paginas - 1);
    const pagina = lista.slice(ST.pag * POR_PAGINA, (ST.pag + 1) * POR_PAGINA);
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>${esBarberia() ? "Clientes" : "Socios"}</h1></div>
      <div class="st-acc"><label class="field st-busca" for="stBusca"><input class="input" id="stBusca" aria-label="Buscar socio" data-st-form="busca" type="search" maxlength="40" value="${esc(ST.busca)}" placeholder="Buscar ${esBarberia() ? "cliente" : "socio"}"></label><button type="button" class="btn btn-primary" data-st-socio="">${ICON.mas}Nuevo ${esBarberia() ? "cliente" : "socio"}</button></div></div>
    <section class="panel"><div class="rows">${pagina.length ? pagina.map(s => `<div class="row st-fila st-socio">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(s.nombre))}</span>
        <span class="who"><b>${esc(s.nombre)}</b><small><span class="num">${esc(nSocio(s))}</span> · <span class="num">${esc(s.telefono || "sin teléfono")}</span>${s.saldo?.vence ? ` · vence ${esc(fechaCorta(s.saldo.vence))}` : ""}${s.via === "whatsapp" ? " · llegó por WhatsApp" : s.via === "portal" ? " · se registró en el portal" : ""}</small></span>
        <span class="st-acc">${tiene("paquetes") ? `${saldoChip(s)}<button type="button" class="btn btn-sm" data-st-vender="${esc(s.id)}">Vender ${esc(esGym() ? "membresía" : "paquete")}</button>` : ""}${esBarberia() ? `<button type="button" class="btn btn-sm btn-primary" data-bb="nueva" data-socio="${esc(s.id)}">Agendar</button>` : ""}<button type="button" class="btn btn-sm" data-st-socio="${esc(s.id)}">Ver</button></span></div>`).join("")
      : `<div class="empty"><b>${b ? "Sin resultados" : esBarberia() ? "Aún no hay clientes" : "Aún no hay socios"}</b>${b ? "Prueba con otro nombre, teléfono o número de socio." : tiene("whatsapp") ? "Registra al primero: su número de socio es lo que pedirá el bot de WhatsApp." : "Registra al primero."}</div>`}</div>
      ${paginas > 1 ? `<div class="st-pag"><button type="button" class="btn btn-sm" data-st-pag="-1" ${ST.pag ? "" : "disabled"}>Anterior</button><span class="note num">${ST.pag + 1} de ${paginas}</span><button type="button" class="btn btn-sm" data-st-pag="1" ${ST.pag < paginas - 1 ? "" : "disabled"}>Siguiente</button></div>` : ""}</section>`;
  }
  function formSocio(id) {
    const s = id ? socioDe(id) : { nombre: "", telefono: "", correo: "", notas: "" };
    const compras = id ? D().compras.filter(c => c.socioId === id).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3) : [];
    const ultimas = id ? D().reservas.filter(r => r.socioId === id).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 4) : [];
    capa(`<form class="modal st-modal st-modal-ancho" data-st-form="socio" role="dialog" aria-modal="true" aria-labelledby="stSoT" novalidate>
      <div class="modal-h"><div><h2 id="stSoT">${id ? esc(s.nombre) : (esBarberia() ? "Nuevo cliente" : "Nuevo socio")}</h2>${id ? `<small class="note">Número de ${esBarberia() ? "cliente" : "socio"} <b class="num">${esc(nSocio(s))}</b></small>` : ""}</div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form${id ? " st-dos" : ""}">
        <div class="st-col">
          <label class="field" for="stSoNom"><span>Nombre</span><input class="input" id="stSoNom" maxlength="90" value="${esc(s.nombre)}" placeholder="Nombre y apellidos"></label>
          <div class="grid2"><label class="field" for="stSoTel"><span>WhatsApp</span><input class="input num" id="stSoTel" maxlength="20" inputmode="tel" value="${esc(s.telefono || "")}" placeholder="10 dígitos"></label>
            <label class="field" for="stSoMail"><span>Correo</span><input class="input" id="stSoMail" type="email" maxlength="80" value="${esc(s.correo || "")}"></label></div>
          <label class="field" for="stSoNotas"><span>Notas</span><textarea class="input" id="stSoNotas" maxlength="400" rows="2" placeholder="Lesiones, preferencias…">${esc(s.notas || "")}</textarea></label>
          <p class="err" id="stSoErr" role="alert" hidden></p></div>
        ${id ? `<div class="st-col">
          ${tiene("portal") ? `<div class="field"><span>Portal de ${esBarberia() ? "clientes" : "socios"}</span>${s.portal ? `<div class="st-mini-f"><span><b>Ya tiene cuenta</b><small>Entra con su correo o con Google</small></span><button type="button" class="btn btn-sm" data-st-quitar-portal="${esc(id)}">Quitar acceso</button></div>` : `<p class="note" style="margin:0">Aún no se registra. Necesita su número <b class="num">${esc(nSocio(s))}</b> y los últimos 4 dígitos de su teléfono.</p>`}</div>` : ""}
          <div class="field" ${esBarberia() ? "hidden" : ""}><span>${esGym() ? "Membresías" : "Paquetes"}</span>${compras.length ? `<div class="st-mini">${compras.map(c => `<div class="st-mini-f${c.anulada ? " anulada" : ""}"><span><b>${esc(c.nombre)}</b><small>${c.anulada ? "Anulada" : c.clases ? `${c.restantes} de ${c.clases} · vence ${esc(fechaCorta(c.vence))}` : `${esGym() ? "Acceso libre" : "Ilimitado"} · vence ${esc(fechaCorta(c.vence))}`}</small></span><span class="num">${dinero(c.precio)}</span>${c.anulada ? "" : `<button type="button" class="btn btn-sm" data-st-anular="${esc(c.id)}">Anular</button>`}</div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin compras.</p>`}</div>
          ${esBarberia() && window.StudioBarberia ? window.StudioBarberia.historialSocio(id) : esGym() ? `<div class="field"><span>Últimas entradas</span>${(D().entradas || []).some(e => e.socioId === id) ? `<div class="st-mini">${D().entradas.filter(e => e.socioId === id).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 4).map(e => `<div class="st-mini-f"><span><b>${esc(fechaCorta(e.fecha))}</b><small>${esc(h12(e.hora))}</small></span></div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin entradas.</p>`}</div>` : `<div class="field"><span>Últimas clases</span>${ultimas.length ? `<div class="st-mini">${ultimas.map(r => `<div class="st-mini-f"><span><b>${esc(r.clase)}</b><small>${esc(fechaCorta(r.fecha))} · ${esc(h12(r.hora))}</small></span>${chipReserva(r)}</div>`).join("")}</div>` : `<p class="note" style="margin:0">Sin reservas.</p>`}</div>`}
        </div>` : ""}</div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_socios" data-id="${esc(id)}">Eliminar</button>${esBarberia() ? `<button type="button" class="btn" data-bb="nueva" data-socio="${esc(id)}">Agendar cita</button>` : ""}${tiene("paquetes") ? `<button type="button" class="btn" data-st-vender="${esc(id)}">Vender ${esGym() ? "membresía" : "paquete"}</button>` : ""}` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stSoId" value="${esc(id || "")}"></form>`, { fijo: true });
  }
  function formVenta(socioId) {
    const s = socioDe(socioId), ps = D().paquetes.filter(p => p.activo !== false).sort((a, b) => a.precio - b.precio);
    if (!ps.length) {
      toast(esGym() ? "Primero crea una membresía." : "Primero crea un paquete.");
      S.vista = "st_paquetes";
      return render();
    }
    capa(`<form class="modal flotante st-modal" data-st-form="venta" role="dialog" aria-modal="true" aria-labelledby="stVeT" novalidate>
      <div class="modal-h"><div><h2 id="stVeT">Vender ${esGym() ? "membresía" : "paquete"}</h2><small class="note">${esc(s.nombre)}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <label class="field" for="stVePaq"><span>${esGym() ? "Membresía" : "Paquete"}</span><select class="input" id="stVePaq">${ps.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)} · ${dinero(p.precio)}${p.dias?.length ? ` · ${esc(soloDiasTxt(p.dias))}` : ""}</option>`).join("")}</select></label>
        <div class="field"><span>Forma de pago</span><span class="seg" role="group" aria-label="Forma de pago" id="stVeMet">${Object.entries(METODOS).map(([k, t], i) => `<button type="button" data-st-seg="${k}" aria-pressed="${i === 0}">${t}</button>`).join("")}</span></div>
        <div class="grid2"><label class="field" for="stVeIni"><span>Inicia</span><input class="input" id="stVeIni" type="date" value="${esc(hoyST())}"></label>
          <label class="field" for="stVeRef"><span>Referencia</span><input class="input" id="stVeRef" maxlength="40" autocomplete="off" placeholder="Opcional"></label></div>
        <p class="err" id="stVeErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar venta</button></div>
      <input type="hidden" id="stVeSocio" value="${esc(socioId)}"></form>`, { fijo: true });
  }

  /* ================= Paquetes ================= */
  /* «solo sábados», «solo lunes y miércoles»: los días en que vale un paquete */
  const soloDiasTxt = dias => { const n = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"], d = [...dias].sort((a, b) => (a || 7) - (b || 7)).map(i => n[i]); return d.length ? "solo " + (d.length > 1 ? d.slice(0, -1).join(", ") + " y " + d.at(-1) : d[0]) : ""; };
  function vPaquetes() {
    const ps = D().paquetes.filter(p => !p.rutinaId).sort((a, b) => (a.activo === false) - (b.activo === false) || a.precio - b.precio);   // las rutinas de pago se manejan en «Rutinas»
    const vendidos = id => D().compras.filter(c => c.paqueteId === id && !c.anulada).length;
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>${esGym() ? "Membresías" : "Paquetes"}</h1></div><button type="button" class="btn btn-primary" data-st-paquete="">${ICON.mas}${esGym() ? "Nueva membresía" : "Nuevo paquete"}</button></div>
    <section class="panel"><div class="rows">${ps.length ? ps.map(p => `<button type="button" class="row st-fila" data-st-paquete="${esc(p.id)}">
        <span class="when"><b class="num">${dinero(p.precio)}</b><small>${p.vigenciaDias} días</small></span>
        <span class="who"><b>${esc(p.nombre)}</b><small>${esGym() ? "Acceso libre al gimnasio" : p.clases ? `${p.clases} clase${p.clases > 1 ? "s" : ""}` : "Clases ilimitadas"}${p.dias?.length ? ` · ${esc(soloDiasTxt(p.dias))}` : ""} · ${vendidos(p.id)} vendido${vendidos(p.id) === 1 ? "" : "s"}</small></span>
        <span class="st-acc">${p.activo === false ? `<span class="chip bad">Inactivo</span>` : `<span class="chip ok">A la venta</span>`}</span></button>`).join("")
      : esGym() ? `<div class="empty"><b>Aún no hay membresías</b>Crea la primera (por ejemplo «Mensual», 30 días) para poder dar acceso a tus socios.</div>`
      : `<div class="empty"><b>Aún no hay paquetes</b>Sin paquetes no se pueden vender clases.</div>`}</div></section>`;
  }
  function formPaquete(id) {
    const p = id ? D().paquetes.find(x => x.id === id) : { nombre: "", clases: 10, vigenciaDias: 30, precio: "", activo: true };
    const gym = esGym(), ilim = !p.clases || gym;   // en un gimnasio la membresía es por tiempo: sin clases ni días (los controles quedan ocultos)
    capa(`<form class="modal flotante st-modal" data-st-form="paquete" role="dialog" aria-modal="true" aria-labelledby="stPaT" novalidate>
      <div class="modal-h"><h2 id="stPaT">${gym ? (id ? "Editar membresía" : "Nueva membresía") : id ? "Editar paquete" : "Nuevo paquete"}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <label class="field" for="stPaNom"><span>Nombre</span><input class="input" id="stPaNom" maxlength="40" value="${esc(p.nombre)}" placeholder="${gym ? "Mensual" : "10 clases"}"></label>
        <div class="field" ${gym ? "hidden" : ""}><span>Clases</span><span class="seg" role="group" aria-label="Tipo de paquete" id="stPaTipo"><button type="button" data-st-seg="n" aria-pressed="${!ilim}">Número de clases</button><button type="button" data-st-seg="ilim" aria-pressed="${ilim}">Ilimitado</button></span></div>
        <div class="grid3"><label class="field" for="stPaCls" ${ilim ? "hidden" : ""}><span>Clases</span><input class="input" id="stPaCls" type="number" min="1" max="500" value="${esc(p.clases || 10)}"></label>
          <label class="field" for="stPaVig"><span>Vigencia (días)</span><input class="input" id="stPaVig" type="number" min="1" max="365" value="${esc(p.vigenciaDias)}"></label>
          <label class="field" for="stPaPre"><span>Precio</span><input class="input" id="stPaPre" type="number" min="0" step="1" value="${esc(p.precio)}"></label></div>
        <div class="field" ${gym ? "hidden" : ""}><span>Días en que se puede usar</span><div class="pick st-pick" id="stPaDias">${[1, 2, 3, 4, 5, 6, 0].map(n => `<button type="button" data-st-toggle data-dia="${n}" aria-pressed="${(p.dias || []).includes(n)}">${DIAS[n]}</button>`).join("")}</div><small class="note">Sin marcar ninguno, vale cualquier día. Con días marcados, solo se podrán reservar clases de esos días.</small></div>
        <div class="field"><span>Estado</span><span class="seg" role="group" aria-label="Estado" id="stPaAct"><button type="button" data-st-seg="1" aria-pressed="${p.activo !== false}">A la venta</button><button type="button" data-st-seg="0" aria-pressed="${p.activo === false}">Inactivo</button></span></div>
        <p class="err" id="stPaErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button>${id ? `<button type="button" class="btn btn-danger" data-st-borrar="st_paquetes" data-id="${esc(id)}">Eliminar</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
      <input type="hidden" id="stPaId" value="${esc(id || "")}"></form>`, { fijo: true });
  }

  /* ================= Secciones fuera del plan ================= */
  function vBloqueo(m) {
    const con = (D().planes || []).filter(p => p.modulos?.[m]).sort((a, b) => a.precio - b.precio)[0];
    const que = { citas: "Agenda las citas de tus clientes por barbero y cobra cada una.", socios: "Registra a tus socios con su WhatsApp y su historial de clases.", paquetes: "Vende paquetes de clases y lleva el saldo de cada socio.", rutinas: "Arma rutinas para tus socios, asígnalas y véndelas; ellos registran series, pesos y medidas desde su portal.", reportes: "Mira cada mes la asistencia, la ocupación de tus clases y lo que vendiste.", reservas: "Toma reservas con cupo por clase y registra la llegada con QR." }[m];
    return `<div class="head"><div><div class="eyebrow">${esc(studio().nombre)}</div><h1>${esc(NOMBRE_MOD[m])}</h1></div></div>
    <section class="panel panel-b rep-bloqueo"><span class="rep-candado">${ICON.candado}</span><h2>${esc(NOMBRE_MOD[m])} no viene en tu plan ${esc(plan().nombre)}</h2><p>${esc(que)}${con ? ` Está incluido desde el plan <b>${esc(con.nombre)}</b>.` : ""}</p>
    ${esStudio() ? `<button type="button" class="btn btn-primary" ${irA("plan")}>Ver planes</button>` : `<button type="button" class="btn btn-primary" ${irA("studio")}>Cambiar su plan</button>`}</section>`;
  }

  /* ================= Reportes (planes Sencillo en adelante) ================= */
  function datosMes(mes) {
    const t = hoyST(), enMes = f => f.slice(0, 7) === mes;
    const rs = D().reservas.filter(r => enMes(r.fecha) && r.fecha <= t);
    const asistio = rs.filter(r => r.estado === "asistio").length, falto = rs.filter(r => r.estado === "falto").length;
    const canceladas = rs.filter(r => r.estado === "cancelada" || r.estado === "tarde").length;
    const ventas = D().compras.filter(c => !c.anulada && enMes(c.dia || c.fecha.slice(0, 10)));
    // ocupación: lugares tomados entre lugares ofrecidos en cada sesión que ya pasó
    const porClase = {};
    let ofrecidos = 0, tomados = 0;
    const [a, m] = mes.split("-").map(Number), ultimo = new Date(a, m, 0).getDate();
    for (let d = 1; d <= ultimo; d++) {
      const f = `${mes}-${String(d).padStart(2, "0")}`; if (f > t) break;
      for (const c of D().clases) {
        if (!(c.dias || []).includes(fromYmd(f).getDay()) || (c.canceladas || []).some(x => x.fecha === f)) continue;
        const n = D().reservas.filter(r => r.claseId === c.id && r.fecha === f && OCUPA.includes(r.estado)).length;
        if (c.activa === false && !n) continue;
        ofrecidos += c.cupo; tomados += n;
        const k = porClase[c.id] ||= { clase: c, sesiones: 0, lugares: 0, tomados: 0 };
        k.sesiones++; k.lugares += c.cupo; k.tomados += n;
      }
    }
    const base = asistio + falto;
    return { asistio, falto, canceladas, tasa: base ? Math.round(asistio / base * 100) : null,
      ocupacion: ofrecidos ? Math.round(tomados / ofrecidos * 100) : null, ventas: ventas.length, ingreso: ventas.reduce((s, c) => s + Number(c.precio || 0), 0),
      nuevos: D().socios.filter(s => s.creado && enMes(s.creado.slice(0, 10))).length,
      clases: Object.values(porClase).filter(x => x.tomados).sort((x, y) => y.tomados / y.lugares - x.tomados / x.lugares).slice(0, 6) };
  }
  /* Gimnasio: entradas, socios distintos, membresías vendidas y qué días llega más gente */
  function vReportesGym() {
    const actual = hoyST().slice(0, 7), meses = [0, -1, -2].map(n => addMonths(actual + "-01", n).slice(0, 7));
    if (!meses.includes(ST.mes)) ST.mes = actual;
    const enMes = f => f.slice(0, 7) === ST.mes, nombre = m => new Date(m + "-15T12:00").toLocaleDateString("es-MX", { month: "long", year: "numeric" }).replace(/^./, x => x.toUpperCase());
    const es = (D().entradas || []).filter(e => enMes(e.fecha)), ventas = D().compras.filter(c => !c.anulada && enMes(c.dia || c.fecha.slice(0, 10)));
    const porDia = [1, 2, 3, 4, 5, 6, 0].map(n => ({ n, total: es.filter(e => fromYmd(e.fecha).getDay() === n).length })), max = Math.max(1, ...porDia.map(x => x.total));
    return `<div class="head"><div><div class="eyebrow">Plan ${esc(plan().nombre)}</div><h1>Reportes</h1></div>
      <span class="seg" role="group" aria-label="Mes">${meses.slice().reverse().map(m => `<button type="button" data-st-mes="${m}" aria-pressed="${m === ST.mes}">${esc(nombre(m).split(" ")[0])}</button>`).join("")}</span></div>
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Entradas</span><b class="num">${es.length}</b><small>en el mes</small></div>
      <div class="panel kpi"><span>Socios que vinieron</span><b class="num">${new Set(es.map(e => e.socioId)).size}</b><small>distintos en el mes</small></div>
      <div class="panel kpi"><span>Ventas</span><b class="num">${dinero(ventas.reduce((s, c) => s + Number(c.precio || 0), 0))}</b><small>${ventas.length} membresía${ventas.length === 1 ? "" : "s"}</small></div>
      <div class="panel kpi"><span>Socios nuevos</span><b class="num">${D().socios.filter(s => s.creado && enMes(s.creado.slice(0, 10))).length}</b><small>en el mes</small></div>
    </div>
    <section class="panel"><div class="panel-h"><h2>Entradas por día · ${esc(nombre(ST.mes))}</h2></div>
      <div class="rows">${es.length ? porDia.map(x => `<div class="row st-fila st-rep"><span class="who"><b>${esc(DIAS_L[x.n])}</b><small>${x.total} entrada${x.total === 1 ? "" : "s"}</small></span>
        <span class="st-medidor" role="img" aria-label="${x.total} entradas"><i style="transform:scaleX(${x.total / max})"></i><b class="num">${x.total}</b></span></div>`).join("")
      : `<div class="empty"><b>Sin entradas en este mes</b>Cuando registres entradas, aquí verás qué días llega más gente.</div>`}</div></section>`;
  }
  function vReportes() {
    if (!tiene("reportes")) return vBloqueo("reportes");
    if (esGym()) return vReportesGym();
    const actual = hoyST().slice(0, 7), meses = [0, -1, -2].map(n => addMonths(actual + "-01", n).slice(0, 7));
    if (!meses.includes(ST.mes)) ST.mes = actual;
    const r = datosMes(ST.mes), tono = r.tasa === null ? "" : r.tasa >= 85 ? "ok" : r.tasa >= 70 ? "warn" : "bad";
    const nombre = m => new Date(m + "-15T12:00").toLocaleDateString("es-MX", { month: "long", year: "numeric" }).replace(/^./, x => x.toUpperCase());
    return `<div class="head"><div><div class="eyebrow">Plan ${esc(plan().nombre)}</div><h1>Reportes</h1></div>
      <span class="seg" role="group" aria-label="Mes">${meses.slice().reverse().map(m => `<button type="button" data-st-mes="${m}" aria-pressed="${m === ST.mes}">${esc(nombre(m).split(" ")[0])}</button>`).join("")}</span></div>
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Asistencia</span><b class="num st-tono ${tono}">${r.tasa === null ? "—" : r.tasa + "%"}</b><small>${r.asistio} llegaron · ${r.falto} faltaron</small></div>
      <div class="panel kpi"><span>Ocupación</span><b class="num">${r.ocupacion === null ? "—" : r.ocupacion + "%"}</b><small>de los lugares ofrecidos</small></div>
      <div class="panel kpi"><span>Ventas</span><b class="num">${dinero(r.ingreso)}</b><small>${r.ventas} paquete${r.ventas === 1 ? "" : "s"}</small></div>
      <div class="panel kpi"><span>Socios nuevos</span><b class="num">${r.nuevos}</b><small>${r.canceladas} cancelacion${r.canceladas === 1 ? "" : "es"} en el mes</small></div>
    </div>
    <section class="panel"><div class="panel-h"><h2>Clases más llenas · ${esc(nombre(ST.mes))}</h2></div>
      <div class="rows">${r.clases.length ? r.clases.map(x => { const p = Math.round(x.tomados / x.lugares * 100); return `<div class="row st-fila st-rep">
        <span class="when"><b class="num">${esc(h12(x.clase.hora))}</b><small>${esc(diasTexto(x.clase.dias))}</small></span>
        <span class="who"><b>${esc(x.clase.nombre)}</b><small>${esc([x.clase.coach, `${x.sesiones} sesion${x.sesiones === 1 ? "" : "es"}`, `${x.tomados} de ${x.lugares} lugares`].filter(Boolean).join(" · "))}</small></span>
        <span class="st-medidor" role="img" aria-label="${p}% de ocupación"><i style="transform:scaleX(${p / 100})"></i><b class="num">${p}%</b></span></div>`; }).join("")
      : `<div class="empty"><b>Sin reservas en este mes</b>Cuando tus socios reserven, aquí verás qué clases se llenan más.</div>`}</div></section>`;
  }

  /* ================= Mi plan (personal del studio) ================= */
  function barraUso(etq, n, max) {
    return `<div class="uso"><div class="uso-top"><b>${etq}</b><span class="num">${max ? `${n} de ${max}` : `${n} · sin límite`}</span></div>${max ? `<div class="uso-barra"><i style="transform:scaleX(${Math.min(1, n / max)})"></i></div>` : ""}</div>`;
  }
  function tarjetaPlanSt(p, { actual = false, accion = "" } = {}) {
    return `<article class="plancard ${p.destacado ? "destacado" : ""} ${actual ? "actual" : ""} ${p.activo ? "" : "inactivo"}">
      <header><div class="plancard-tit">${insignia(p)}<h3>${esc(p.nombre)}</h3>${p.destacado ? '<span class="sello">Recomendado</span>' : ""}${actual ? '<span class="sello actual">Tu plan actual</span>' : ""}${p.activo ? "" : '<span class="sello off">Oculto</span>'}</div>
        <p>${esc(p.lema || "")}</p>
        <div class="precio"><b class="num">${p.precio ? dinero(p.precio) : "Gratis"}</b><span>${p.prueba ? `por ${p.dias || 14} días` : "al mes"}</span></div>
        ${p.setup ? `<p class="note" style="margin:6px 0 0">+ ${dinero(p.setup)} de instalación, pago único${p.minMeses ? ` · mínimo ${p.minMeses} meses` : ""}</p>` : ""}</header>
      <ul class="incluye">${(p.incluye || []).map(t => `<li>${esc(t)}</li>`).join("")}${(p.excluye || []).map(t => `<li class="no">${esc(t)}</li>`).join("")}</ul>
      ${accion}</article>`;
  }
  function vMiPlan() {
    const s = studio(), p = plan(), e = suscripcion(s, p), u = D().uso || {}, T = p.topes || {};
    const sol = D().solicitudes || [], pend = sol.find(o => o.estado === "pendiente"), ultima = sol.find(o => o.estado === "rechazada" && Date.now() - new Date(o.resuelta) < 7 * 864e5);
    const nombrePlan = id => (D().planes || []).find(x => x.id === id)?.nombre || id;
    const b = D().banco;
    return `<div class="head"><div><div class="eyebrow">${esc(s.nombre)}</div><h1>Mi plan</h1></div></div>
    <section class="panel panel-b miplan miplan-actual">
      <div class="miplan-izq">
        <div class="miplan-eyebrow"><span class="eyebrow">Tu plan actual</span><span class="chip ${e.cls}">${esc(e.txt)}</span></div>
        <div class="miplan-tit">${insignia(p, "grande")}<h2>${esc(p.nombre)}</h2></div>
        <p>${esc(p.lema || "")}</p>
        <dl class="kv">${p.prueba ? `<dt>Termina</dt><dd>${s.pruebaHasta ? esc(fechaLarga(s.pruebaHasta)) : "—"}</dd>` : `<dt>Mensualidad</dt><dd>${dinero(s.cuota || p.precio)}</dd><dt>Próximo pago</dt><dd>${s.proximoPago ? esc(fechaLarga(s.proximoPago)) : "—"}</dd>`}</dl>
      </div>
      <div class="miplan-der st-usos">
        ${esBarberia() ? barraUso("Barberos activos", u.maestros || 0, T.maestros) : `${barraUso("Maestros activos", u.maestros || 0, T.maestros)}${barraUso("Clases activas", u.clases || 0, T.clases)}`}
        ${tiene("socios") ? barraUso("Socios", u.socios || 0, T.socios) : ""}${barraUso("Cuentas del equipo", u.cuentas || 0, T.cuentas)}
      </div>
    </section>
    ${pend ? `<div class="banner">Pediste cambiar a <b>${esc(nombrePlan(pend.a))}</b> el ${esc(fechaHora(pend.fecha))}. Assistant lo revisa y te avisa. <button type="button" class="btn btn-sm" data-st-sol-cancelar="${esc(pend.id)}" style="margin-left:8px">Cancelar solicitud</button></div>`
      : ultima ? `<div class="banner">Tu cambio a <b>${esc(nombrePlan(ultima.a))}</b> no se aprobó. Escríbenos al ${esc(EMPRESA.telefono)} para ver opciones.</div>` : ""}
    ${b && !p.prueba ? `<section class="panel panel-b banco"><div class="banco-txt"><h2>Paga tu mensualidad por transferencia</h2><p>Transfiere ${dinero(s.cuota || p.precio)} y manda tu comprobante al ${esc(EMPRESA.telefono)}. Tu fecha de pago se recorre en cuanto lo registremos.</p>
      <div class="banco-acc"><button type="button" class="btn btn-sm" data-copiar="${esc(b.clabe || "")}">Copiar CLABE</button></div></div>${tarjetaBanco(b)}</section>` : ""}
    <h2 class="sub planes-medico-tit">Planes disponibles</h2>
    <div class="planes planes-medico">${(D().planes || []).filter(x => !x.prueba || x.id === p.id).map(x => {
      const es = x.id === p.id;
      const accion = es ? `<footer class="plancard-pie"><span class="note">Es tu plan actual</span></footer>`
        : esStudio() ? `<footer class="plancard-pie"><button type="button" class="btn ${x.destacado ? "btn-primary" : ""}" data-st-pedir="${esc(x.id)}" ${pend ? "disabled" : ""}>${x.precio > (p.precio || 0) ? "Mejorar a " : "Cambiar a "}${esc(x.nombre)}</button></footer>` : "";
      return tarjetaPlanSt(x, { actual: es, accion });
    }).join("")}</div>
    <p class="note">Los cambios de plan los aprueba Assistant. Al subir de plan, lo nuevo se activa en cuanto se aprueba. Si bajas a un plan con menos secciones, tus datos se guardan y vuelven a aparecer si regresas.</p>`;
  }
  function pedirPlan(id) {
    const x = D().planes.find(p => p.id === id); if (!x) return;
    capa(`<form class="modal flotante st-modal" data-st-form="pedir" role="dialog" aria-modal="true" aria-labelledby="stPdT" novalidate>
      <div class="modal-h"><h2 id="stPdT">Cambiar a ${esc(x.nombre)}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form"><div class="plan"><span>${esc(plan().nombre)} → <b>${esc(x.nombre)}</b></span><b class="num">${dinero(x.precio)}<small style="font-size:12px;color:var(--ink-3)">/mes</small></b></div>
        <label class="field" for="stPdNota"><span>Mensaje para Assistant (opcional)</span><textarea class="input" id="stPdNota" maxlength="240" rows="2" placeholder="Por ejemplo: queremos empezar con el bot el próximo lunes"></textarea></label>
        <p class="err" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Enviar solicitud</button></div>
      <input type="hidden" id="stPdPlan" value="${esc(id)}"></form>`);
  }

  /* ================= Admin: planes que ofrecemos a los studios ================= */
  function vPlanesAdmin() {
    if (!ST.lista) { refrescar(cargarLista, true); return cargaMedica(); }
    refrescar(cargarLista);
    const planes = ST.planes || [], pend = ST.solicitudes || [];
    const porPlan = id => ST.lista.filter(s => s.plan === id).length;
    const pagan = ST.lista.filter(s => s.estado !== "pausada" && !planes.find(p => p.id === s.plan)?.prueba);
    const enPrueba = ST.lista.filter(s => planes.find(p => p.id === s.plan)?.prueba);
    const nombre = id => planes.find(p => p.id === id)?.nombre || id;
    const nicho = NICHOS[ST.nicho] ? ST.nicho : "studio", N = NICHOS[nicho];
    const suyos = planes.filter(p => tipoPlan(p) === nicho);
    const top = planes.filter(p => !p.prueba).sort((a, b) => porPlan(b.id) - porPlan(a.id))[0];
    return `<div class="head"><div><div class="eyebrow">Studio</div><h1>Planes</h1></div><button type="button" class="btn btn-primary" data-st-plan-edit="">${ICON.mas}Nuevo plan</button></div>
    ${pend.length ? `<section class="panel"><div class="panel-h"><h2>Solicitudes de cambio de plan</h2><span class="chip warn">${pend.length} pendiente${pend.length > 1 ? "s" : ""}</span></div><div class="rows">${pend.map(o => `<div class="row st-fila st-socio">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(o.studio))}</span>
        <span class="who"><b>${esc(o.studio)}</b><small>${esc(nombre(o.de))} → <b style="display:inline">${esc(nombre(o.a))}</b> · ${esc(fechaHora(o.fecha))}${o.nota ? " · “" + esc(o.nota) + "”" : ""}</small></span>
        <span class="st-acc"><button type="button" class="btn btn-sm" data-st-sol="${esc(o.id)}" data-si="0">Rechazar</button><button type="button" class="btn btn-sm btn-primary" data-st-sol="${esc(o.id)}" data-si="1">Aprobar</button></span></div>`).join("")}</div></section>` : ""}
    <div class="kpis st-kpis">
      <div class="panel kpi"><span>Ingreso mensual</span><b class="num">${dinero(pagan.reduce((n, s) => n + Number(s.cuota || 0), 0))}</b><small>${pagan.length} studio${pagan.length === 1 ? "" : "s"} pagando</small></div>
      <div class="panel kpi"><span>En prueba gratis</span><b class="num">${enPrueba.length}</b><small>${enPrueba.filter(s => s.pruebaHasta && s.pruebaHasta <= addDays(hoy(), 2)).length} terminan en 2 días o menos</small></div>
      <div class="panel kpi"><span>Plan más contratado</span><b style="font-size:22px">${esc(top && porPlan(top.id) ? top.nombre : "—")}</b><small>por número de studios</small></div>
      <div class="panel kpi"><span>Solicitudes</span><b class="num">${pend.length}</b><small>cambios por aprobar</small></div>
    </div>
    <div class="st-nichos"><span class="seg" role="group" aria-label="Tipo de negocio">${Object.entries(NICHOS).map(([k, n]) => `<button type="button" data-st-nicho="${k}" aria-pressed="${k === nicho}">${n.t}</button>`).join("")}</span></div>
    ${suyos.length ? "" : `<div class="panel empty"><b>Sin planes para ${N.varios}</b>Crea el primero con «Nuevo plan».</div>`}
    <div class="planes">${suyos.map(p => tarjetaPlanSt(p, { accion: `<footer class="plancard-pie"><span class="note">${porPlan(p.id)} ${porPlan(p.id) === 1 ? N.uno : N.varios}</span><button type="button" class="btn btn-sm" data-st-plan-edit="${esc(p.id)}">Editar</button></footer>` })).join("")}</div>`;
  }
  function formPlanSt(id) {
    const p = id ? ST.planes.find(x => x.id === id) : { nombre: "", precio: 0, lema: "", activo: true, destacado: false, modulos: { reservas: true, socios: true, paquetes: true }, topes: { maestros: 0, clases: 0, socios: 0, cuentas: 2 }, incluye: [], excluye: [], ...(ST.nicho && ST.nicho !== "studio" ? { para: ST.nicho } : {}) };
    const N = NICHOS[tipoPlan(p)];
    const M = p.modulos || {}, T = p.topes || {}, usado = id && ST.lista.some(s => s.plan === id);
    const chk = (k, txt, on) => `<label class="opc"><input type="checkbox" id="stPl_${k}" ${on ? "checked" : ""}><span>${txt}</span></label>`;
    const tope = (k, txt) => `<label class="field" for="stPlT_${k}"><span>${txt}</span><input class="input" id="stPlT_${k}" type="number" min="0" max="100000" value="${esc(T[k] || 0)}"></label>`;
    capa(`<form class="modal st-modal st-modal-ancho" data-st-form="plan" role="dialog" aria-modal="true" aria-labelledby="stPlT" novalidate>
      <div class="modal-h"><h2 id="stPlT">${id ? `Editar ${esc(p.nombre)}` : `Nuevo plan para ${N.varios}`}</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form st-dos">
        <div class="st-col">
          <div class="grid2"><label class="field" for="stPlNom"><span>Nombre</span><input class="input" id="stPlNom" maxlength="40" value="${esc(p.nombre)}" placeholder="Reservas"></label>
            <label class="field" for="stPlPre"><span>${p.prueba ? "Duración (días)" : "Precio mensual (MXN)"}</span><input class="input" id="stPlPre" type="number" min="0" max="100000" value="${esc(p.prueba ? p.dias || 14 : p.precio)}"></label></div>
          ${p.prueba ? "" : `<div class="grid2"><label class="field" for="stPlSetup"><span>Instalación, pago único (MXN)</span><input class="input" id="stPlSetup" type="number" min="0" max="100000" value="${esc(p.setup || 0)}"></label>
            <label class="field" for="stPlMin"><span>Mínimo de meses</span><input class="input" id="stPlMin" type="number" min="0" max="36" value="${esc(p.minMeses || 0)}"></label></div>`}
          <label class="field" for="stPlLema"><span>Frase corta</span><input class="input" id="stPlLema" maxlength="110" value="${esc(p.lema || "")}" placeholder="Para quién es, en una línea"></label>
          <div class="field"><span>Secciones que incluye</span><div class="opciones">${p.para === "barberia" ? `<small class="note">Citas y clientes vienen siempre. Una barbería no usa clases ni paquetes.</small>${chk("whatsapp", "Bot de WhatsApp para agendar citas", M.whatsapp)}${chk("portal", "Portal de clientes con pago con tarjeta", M.portal)}${chk("reportes", "Reportes del mes", M.reportes)}` : p.para === "gimnasio" ? `<small class="note">Socios y membresías vienen siempre. Un gimnasio no usa reservas ni bot de clases.</small>${chk("portal", "Portal de socios con pago con tarjeta", M.portal)}${chk("reportes", "Reportes del mes", M.reportes)}${chk("rutinas", "Rutinas y progreso (requiere portal)", M.rutinas)}` : `${chk("reservas", "Reservas, socios y paquetes", M.reservas)}${chk("socios", "Solo registro de socios", M.socios && !M.reservas)}${chk("whatsapp", "Bot de WhatsApp", M.whatsapp)}${chk("portal", "Portal de socios con pago con tarjeta", M.portal)}${chk("reportes", "Reportes del mes", M.reportes)}`}</div></div>
          <div class="field"><span>Topes (0 = sin límite)</span><div class="grid2">${tope("maestros", "Maestros activos")}${tope("clases", "Clases activas")}${tope("socios", "Socios")}${tope("cuentas", "Cuentas del equipo")}</div></div>
          <div class="opciones">${chk("destacado", "Marcar como recomendado", p.destacado)}${chk("activo", `Visible para ${N.varios}`, p.activo !== false)}</div>
        </div>
        <div class="st-col">
          <label class="field" for="stPlInc"><span>Incluye (uno por renglón)</span><textarea class="input" id="stPlInc" maxlength="1200" rows="6">${esc((p.incluye || []).join("\n"))}</textarea></label>
          <label class="field" for="stPlExc"><span>No incluye (uno por renglón)</span><textarea class="input" id="stPlExc" maxlength="1200" rows="5">${esc((p.excluye || []).join("\n"))}</textarea></label>
          <p class="err" role="alert" hidden></p>
        </div></div>
      <div class="modal-f">${id && !p.prueba && !usado ? `<button type="button" class="btn btn-danger" data-st-plan-borrar="${esc(id)}" style="margin-right:auto">Eliminar plan</button>` : ""}<button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">${id ? "Guardar plan" : "Crear plan"}</button></div>
      <input type="hidden" id="stPlId" value="${esc(id || "")}"><input type="hidden" id="stPlPara" value="${tipoPlan(p)}"></form>`, { fijo: true });
  }

  /* ================= Admin: plan y pagos de un studio ================= */
  function panelPlanAdmin() {
    const s = studio(), p = plan(), e = suscripcion(s, p), planes = ST.planes?.length ? ST.planes : D().planes || [];
    const pagos = (s.pagos || []).slice(0, 4), base = s.proximoPago && s.proximoPago > hoy() ? s.proximoPago : hoy();
    return `<section class="panel panel-b st-form st-datos">
      <div class="st-tit"><h2>Plan y pagos</h2><span class="chip ${e.cls}">${esc(e.txt)}</span></div>
      <div class="grid3"><label class="field" for="stAdPlan"><span>Plan</span><select class="input" id="stAdPlan">${planes.filter(x => tipoPlan(x) === tipoGiro(s.giro) || x.id === s.plan).map(x => `<option value="${esc(x.id)}" ${x.id === s.plan ? "selected" : ""}>${esc(x.nombre)} · ${x.precio ? dinero(x.precio) + (x.setup ? ` + ${dinero(x.setup)} instalación` : "") : "gratis"}</option>`).join("")}</select></label>
        <div class="field"><span>${p.prueba ? "Prueba hasta" : "Próximo pago"}</span><b class="num st-dato">${(p.prueba ? s.pruebaHasta : s.proximoPago) ? esc(fechaCorta(p.prueba ? s.pruebaHasta : s.proximoPago)) : "—"}</b></div>
        <div class="field"><span>Mensualidad</span><b class="num st-dato">${dinero(s.cuota || 0)}</b></div></div>
      ${pagos.length ? `<div class="st-mini">${pagos.map(g => `<div class="st-mini-f"><span><b class="num">${dinero(g.monto)}</b><small>${esc(fechaHora(g.fecha))} · ${esc(METODOS[g.metodo] || g.metodo)}${g.referencia ? ` · ${esc(g.referencia)}` : ""} · ${g.concepto === "instalacion" ? "instalación" : `cubre hasta ${esc(fechaCorta(g.periodoHasta))}`}</small></span><span class="chip neu">${esc(g.plan)}</span></div>`).join("")}</div>` : `<p class="note" style="margin:0">Aún no hay pagos registrados.</p>`}
      <div class="st-botones"><button type="button" class="btn" data-st-cambiar-plan>Aplicar plan</button>${p.prueba ? "" : `<button type="button" class="btn btn-primary" data-st-pago data-base="${base}">Registrar pago</button>`}</div>
    </section>`;
  }
  /* lo que falta de la instalación del plan (se paga en uno o varios abonos) */
  const setupResta = (s, p) => Math.max(0, (p.setup || 0) - (s.pagos || []).filter(g => g.concepto === "instalacion").reduce((n, g) => n + Number(g.monto || 0), 0));
  function formPago(base) {
    const s = studio(), p = plan(), resta = setupResta(s, p);
    const mensual = `El próximo pago pasa del ${fechaCorta(base)} al ${fechaCorta(addMonths(base, 1))}.`;
    capa(`<form class="modal flotante st-modal" data-st-form="pago" role="dialog" aria-modal="true" aria-labelledby="stPgT" novalidate>
      <div class="modal-h"><div><h2 id="stPgT">Registrar pago</h2><small class="note">${esc(s.nombre)} · plan ${esc(plan().nombre)}</small></div><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        ${resta > 0 ? `<div class="field"><span>Concepto</span><span class="seg" role="group" aria-label="Concepto" id="stPgCon"><button type="button" data-st-seg="mensualidad" aria-pressed="true">Mensualidad</button><button type="button" data-st-seg="instalacion" aria-pressed="false">Instalación (resta ${dinero(resta)})</button></span></div>` : ""}
        <div class="grid2"><label class="field" for="stPgMonto"><span>Monto</span><input class="input" id="stPgMonto" type="number" min="1" value="${esc(s.cuota || plan().precio || "")}"></label>
          <label class="field" for="stPgRef"><span>Referencia</span><input class="input" id="stPgRef" maxlength="40" autocomplete="off" placeholder="Opcional"></label></div>
        <div class="field"><span>Forma de pago</span><span class="seg" role="group" aria-label="Forma de pago" id="stPgMet">${Object.entries(METODOS).map(([k, t]) => `<button type="button" data-st-seg="${k}" aria-pressed="${k === "transferencia"}">${t}</button>`).join("")}</span></div>
        <p class="note" id="stPgNota" data-mensual="${esc(mensual)}" style="margin:0">${esc(mensual)}</p>
        <p class="err" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar pago</button></div></form>`);
  }

  /* ================= Cobros con tarjeta (Mercado Pago) ================= */
  /* El studio pega el Access Token de su cuenta de Mercado Pago; el dinero llega directo a esa cuenta. El token no vuelve al navegador. */
  function panelCobros() {
    const c = D().cobros || { conectado: false };
    return `<form class="panel panel-b st-form st-datos" data-st-form="cobros" novalidate>
      <div class="st-tit"><h2>Cobros con tarjeta</h2>${c.conectado ? `<span class="chip ${c.modo === "real" ? "ok" : "warn"}">${c.modo === "real" ? "Activo" : "En pruebas"}</span>` : `<span class="chip neu">Sin conectar</span>`}</div>
      ${c.conectado ? `<p class="note" style="margin:0">${esBarberia() ? "Tus clientes ya pagan sus citas desde el portal." : "Tus socios ya pagan sus paquetes desde el portal."} Los pagos llegan a la cuenta de Mercado Pago${c.cuenta ? ` de <b>${esc(c.cuenta)}</b>` : ""}${c.modo === "real" ? "" : " (cuenta de pruebas: no mueve dinero real)"}.</p>`
        : `<p class="note" style="margin:0">Los pagos llegan a tu cuenta de Mercado Pago, que depositas a tu banco. Pega aquí tu Access Token (en Mercado Pago: Tus integraciones › Credenciales de producción).</p>`}
      <label class="field" for="stCbToken"><span>${c.conectado ? "Cambiar Access Token" : "Access Token de Mercado Pago"}</span><input class="input mono" id="stCbToken" type="password" autocomplete="off" spellcheck="false" maxlength="200" placeholder="APP_USR-…"></label>
      <p class="err" id="stCbErr" role="alert" hidden></p>
      <div class="st-botones">${c.conectado ? `<button type="button" class="btn btn-danger" data-st-cobros-quitar>Desconectar</button>` : ""}<button type="submit" class="btn btn-primary">${c.conectado ? "Guardar" : "Conectar"}</button></div>
    </form>`;
  }

  /* ================= Colores de la empresa ================= */
  function panelColores() {
    const guardada = studio().paleta || null, vista = ST.previa !== undefined ? ST.previa : guardada;
    const actual = vista?.preset || "terracota", propio = actual === "propia" ? vista.acento : (vista?.acento || "#C2410C");
    const cambio = JSON.stringify(vista) !== JSON.stringify(guardada);
    return `<section class="panel panel-b st-form st-datos">
      <div><h2 style="margin:0">${esStudio() ? "Colores de tu studio" : "Colores del studio"}</h2><p class="note" style="margin:4px 0 0">De fábrica, Studio es terracota. ${esStudio() ? "Elige el color de tu marca" : "Elige el color de su marca"} y se aplica a botones, menú y avisos, en claro y en oscuro.</p></div>
      <div class="st-paletas" role="group" aria-label="Color">${PALETAS.map(([k, n, h]) => `<button type="button" class="st-color" data-st-color="${k}" data-hex="${h}" aria-pressed="${actual === k}"><i style="background:${h}"></i><span>${n}</span></button>`).join("")}
        <label class="st-color st-propio" aria-pressed="${actual === "propia"}"><input type="color" id="stColorPropio" value="${esc(propio)}"><span>Propio</span></label></div>
      <div class="st-botones">${cambio ? `<button type="button" class="btn" data-st-color-deshacer>Deshacer</button>` : ""}<button type="button" class="btn btn-primary" data-st-color-guardar ${cambio ? "" : "disabled"}>Guardar colores</button></div>
    </section>`;
  }
  /* ================= Marca del gimnasio ================= */
  const PORTADAS = [["hierro", "Hierro"], ["pulso", "Pulso"], ["neon", "Neón"], ["aurora", "Aurora"], ["arena", "Arena"], ["carbon", "Carbón"]];
  const ICONOS_MARCA = [["mancuerna", "Mancuerna", '<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>'], ["kettlebell", "Kettlebell", '<path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/><path d="M12 8.5c-4 0-7 3-7 6.5 0 2.5 2 4.5 4.5 4.5h5c2.5 0 4.5-2 4.5-4.5 0-3.5-3-6.5-7-6.5z"/>'],
    ["llama", "Llama", '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4.2.3 1.4 1 2.2 2 2.2 0-3-.5-5 1-8z"/>'], ["rayo", "Rayo", '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'],
    ["corona", "Corona", '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>'], ["trofeo", "Trofeo", '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1a3.5 3.5 0 0 1-3.5 3.5M12 13v4M10 17h4v3h-4zM8.5 20h7"/>']];
  function panelMarca() {
    if (!esGym()) return "";
    const m = studio().marca || {}, portada = m.portada || "hierro", icono = m.icono || "mancuerna";
    return `<section class="panel panel-b st-form st-datos">
      <div><h2 style="margin:0">Marca de tu gimnasio</h2><p class="note" style="margin:4px 0 0">Así se ve tu portal de socios: la portada del carnet, tu símbolo y tu frase. Cada socio además elige su avatar, su personalidad y su color.</p></div>
      <label class="field" for="stMaLema"><span>Tu frase</span><input class="input" id="stMaLema" maxlength="60" value="${esc(m.lema || "")}" placeholder="Aquí se entrena en serio"></label>
      <div class="field"><span>Portada del carnet</span><span class="st-portadas" role="group" aria-label="Portada" id="stMaPortada">${PORTADAS.map(([k, n]) => `<button type="button" class="st-portada gp-${k}" data-st-seg="${k}" aria-pressed="${portada === k}"><span class="gp-cover"><span class="gp-marca">${esc(n)}</span></span></button>`).join("")}</span></div>
      <div class="field"><span>Símbolo</span><span class="st-iconos" role="group" aria-label="Símbolo" id="stMaIcono">${ICONOS_MARCA.map(([k, n, d]) => `<button type="button" class="st-icono" data-st-seg="${k}" aria-pressed="${icono === k}" title="${esc(n)}" aria-label="${esc(n)}"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></button>`).join("")}</span></div>
      <div class="st-botones"><button type="button" class="btn btn-primary" data-st-marca-guardar>Guardar marca</button></div>
    </section>`;
  }

  /* El color elegido se ve de una vez en toda la página; si no se guarda, se pierde al salir de Mi studio */
  function verColor(p) { ST.previa = p; aplicarPaleta(p); const y = scrollY; render(); scrollTo(0, y); }

  /* Solo Assistant: contacto del responsable, datos de facturación, cobro y notas. El studio no los ve. */
  function internosAdmin(s) {
    const a = s.admin || {}, p = plan(), campo = (id, k, t, ph = "", cls = "") => `<label class="field" for="${id}"><span>${t}</span><input class="input ${cls}" id="${id}" maxlength="100" value="${esc(a[k] || "")}" placeholder="${esc(ph)}"></label>`;
    return `<div class="st-tit"><h2>Datos internos <small class="note">(solo Assistant)</small></h2></div>
      <div class="grid3">${campo("stAdResp", "responsable", "Responsable", "Nombre de quien manda")}${campo("stAdTelResp", "telResponsable", "Teléfono del responsable", "", "num")}${campo("stAdCorreo", "correo", "Correo de contacto")}</div>
      <div class="grid3">${campo("stAdIg", "instagram", "Instagram", "@usuario")}${campo("stAdCiudad", "ciudad", "Ciudad", "Pachuca, Hgo.")}${campo("stAdRazon", "razonSocial", "Razón social")}</div>
      <div class="grid3">${campo("stAdRfc", "rfc", "RFC", "", "mono")}
        ${p.prueba ? "" : `<label class="field" for="stAdCuota"><span>Mensualidad (MXN)</span><input class="input num" id="stAdCuota" type="number" min="0" step="1" value="${esc(s.cuota ?? p.precio ?? 0)}"></label>
        <label class="field" for="stAdProx"><span>Próximo pago</span><input class="input" id="stAdProx" type="date" value="${esc(s.proximoPago || "")}"></label>`}</div>
      <label class="field" for="stAdNotas"><span>Notas internas</span><textarea class="input" id="stAdNotas" maxlength="600" rows="3" placeholder="Acuerdos, descuentos, pendientes…">${esc(a.notas || "")}</textarea></label>`;
  }

  /* ================= Mi studio ================= */
  /* Reglas de citas de la barbería: cada cuánto arrancan las horas, cuánta anticipación y hasta cuándo puede cancelar el cliente */
  function politicaBarberia(pol) {
    return `<div class="grid2"><label class="field" for="stStHoras"><span>El cliente puede cancelar hasta (horas antes)</span><input class="input" id="stStHoras" type="number" min="0" max="72" value="${esc(pol.horasCancelar)}"></label>
        <label class="field" for="stStDias"><span>Agendar con anticipación de hasta (días)</span><input class="input" id="stStDias" type="number" min="1" max="60" value="${esc(pol.diasAnticipacion)}"></label></div>
      <div class="grid2"><label class="field" for="stStInt"><span>Las horas arrancan cada</span><select class="input" id="stStInt">${[10, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${Number(pol.intervaloCita || 30) === n ? "selected" : ""}>${n} minutos</option>`).join("")}</select></label>
        <label class="field" for="stStMax"><span>Citas abiertas por cliente (portal)</span><input class="input" id="stStMax" type="number" min="1" max="10" value="${esc(pol.maxCitas || 3)}"></label></div>`;
  }
  function vStudio() {
    const s = studio(), pol = politica(), adm = esAdmin();
    if (s.slug) { try { localStorage.setItem("asst_ultimo_portal", s.slug); } catch (e) {} }
    return `<div class="head"><div><div class="eyebrow">${esc(GIROS[s.giro] || "Studio")}</div><h1>${esc(s.nombre)}</h1></div></div>
    <form class="panel panel-b st-form st-datos" data-st-form="studio" novalidate>
      ${adm ? `<div class="grid3"><label class="field" for="stStNom"><span>Nombre</span><input class="input" id="stStNom" maxlength="80" value="${esc(s.nombre)}"></label>
        <label class="field" for="stStGiro"><span>Giro</span><select class="input" id="stStGiro">${Object.entries(GIROS).map(([k, t]) => `<option value="${k}" ${s.giro === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="field" for="stStClave"><span>Línea de WhatsApp (clave)</span><input class="input mono" id="stStClave" maxlength="40" value="${esc(s.botClave || "")}" placeholder="ritmo"></label></div>` : ""}
      <div class="grid2"><label class="field" for="stStTel"><span>Teléfono del studio</span><input class="input num" id="stStTel" maxlength="20" inputmode="tel" value="${esc(s.telefono || "")}"></label>
        <label class="field" for="stStDir"><span>Dirección</span><input class="input" id="stStDir" maxlength="160" value="${esc(s.direccion || "")}"></label></div>
      <label class="field" for="stStDesc"><span>Descripción</span><textarea class="input" id="stStDesc" maxlength="400" rows="2">${esc(s.descripcion || "")}</textarea></label>
      ${esBarberia() ? politicaBarberia(pol) : ""}${tiene("reservas") ? `<div class="grid2"><label class="field" for="stStHoras"><span>Cancelar sin perder la clase (horas antes)</span><input class="input" id="stStHoras" type="number" min="0" max="72" value="${esc(pol.horasCancelar)}"></label>
        <label class="field" for="stStDias"><span>Reservar con anticipación (días)</span><input class="input" id="stStDias" type="number" min="1" max="60" value="${esc(pol.diasAnticipacion)}"></label></div>` : ""}
      ${tiene("portal") && s.slug ? `<label class="field" for="stLiga"><span>Liga del portal de tus ${esBarberia() ? "clientes" : "socios"}</span><span class="st-acc" style="display:flex;gap:8px"><input class="input mono" id="stLiga" readonly value="${esc(new URL(`socio?s=${s.slug}`, location.href).href)}"><button type="button" class="btn" data-st-copiar>Copiar</button></span></label>` : ""}
      ${tiene("whatsapp") ? `<label class="opc"><input type="checkbox" id="stStAlta" ${pol.altaBot ? "checked" : ""}><span>Que el bot registre a quien le escriba sin ser socio. Apagado, solo reservan quienes recepción ya registró (el bot les pide su número de socio).</span></label>` : ""}
      ${adm || !tiene("whatsapp") ? "" : `<p class="note" style="margin:0">WhatsApp: ${s.botClave ? `<span class="chip ok">Conectado</span>` : `<span class="chip neu">Sin línea</span>`}</p>`}
      ${adm ? internosAdmin(s) : ""}
      <p class="err" id="stStErr" role="alert" hidden></p>
      <div style="display:flex;justify-content:flex-end;gap:8px">${adm ? `<button type="button" class="btn ${s.estado === "pausada" ? "" : "btn-danger"}" data-st-pausar>${s.estado === "pausada" ? "Reactivar studio" : "Pausar studio"}</button>` : ""}<button type="submit" class="btn btn-primary">Guardar</button></div>
    </form>
    ${tiene("portal") ? panelCobros() : ""}${adm ? panelPlanAdmin() : ""}${panelColores()}${panelMarca()}`;
  }

  /* ================= Admin: studios registrados ================= */
  /* Segunda línea de cada studio en la lista de Assistant: quién es, cuánto paga y cuándo entró por última vez */
  function datosFila(s) {
    const a = s.admin || {}, ult = (s.cuentas || []).map(c => c.ultimoAcceso).filter(Boolean).sort().pop();
    return [a.responsable && `Responsable: ${a.responsable}`, (a.telResponsable || s.telefono) && `Tel. ${a.telResponsable || s.telefono}`, a.ciudad,
      s.cuota ? `${dinero(s.cuota)}/mes` : "", s.proximoPago && `próx. pago ${fechaCorta(s.proximoPago)}`, s.creado && `alta ${fechaCorta(String(s.creado).slice(0, 10))}`,
      ult ? `último acceso ${fechaCorta(String(ult).slice(0, 10))}` : "sin accesos"].filter(Boolean).join(" · ");
  }
  function vistaLista() {
    if (!ST.lista) { refrescar(cargarLista, true); return cargaMedica(); }
    refrescar(cargarLista);
    const activos = ST.lista.filter(s => s.estado !== "pausada").length;
    return `<div class="head"><div><div class="eyebrow">${ST.lista.length ? `${activos} activo${activos === 1 ? "" : "s"} de ${ST.lista.length}` : "Administración"}</div><h1>Studios</h1></div><button type="button" class="btn btn-primary" data-st-nuevo>${ICON.mas}Registrar studio</button></div>
    <section class="panel"><div class="rows">${ST.lista.length ? ST.lista.map(s => `<div class="row st-fila st-socio">
        <span class="avatar" style="--c:var(--accent)">${esc(iniciales(s.nombre))}</span>
        <span class="who"><b>${esc(s.nombre)}</b><small>${esc(GIROS[s.giro] || "Studio")} · ${s.maestros} maestro${s.maestros === 1 ? "" : "s"} · ${s.clases} clases · ${s.socios} socios · ${s.botClave ? `WhatsApp “${esc(s.botClave)}”` : "sin WhatsApp"}</small>
        <small>${esc(datosFila(s))}</small></span>
        <span class="st-acc">${insignia((ST.planes || []).find(p => p.id === s.plan) || { id: s.plan, nombre: s.plan })}${(e => `<span class="chip ${e.cls}">${esc(e.txt)}</span>`)(suscripcion(s, (ST.planes || []).find(p => p.id === s.plan)))}<button type="button" class="btn btn-sm" data-st-cuentas="${esc(s.id)}">Cuentas (${s.cuentas.length})</button><button type="button" class="btn btn-sm btn-primary" data-st-abrir="${esc(s.id)}">Abrir</button></span></div>`).join("")
      : `<div class="empty"><b>Aún no hay studios</b>Registra el primero; después le creas su cuenta y ellos dan de alta a sus maestros y su horario.</div>`}</div></section>`;
  }
  function formNuevoStudio() {
    capa(`<form class="modal flotante st-modal" data-st-form="nuevoStudio" role="dialog" aria-modal="true" aria-labelledby="stNsT" novalidate>
      <div class="modal-h"><h2 id="stNsT">Registrar studio</h2><button type="button" class="x" data-cerrar aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="modal-b st-form">
        <div class="grid2"><label class="field" for="stNsNom"><span>Nombre</span><input class="input" id="stNsNom" maxlength="80" placeholder="Ritmo Studio"></label>
          <label class="field" for="stNsGiro"><span>Giro</span><select class="input" id="stNsGiro">${Object.entries(GIROS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label></div>
        <div class="grid2"><label class="field" for="stNsTel"><span>Teléfono</span><input class="input num" id="stNsTel" maxlength="20" inputmode="tel"></label>
          <label class="field" for="stNsPlan"><span>Plan</span><select class="input" id="stNsPlan">${(ST.planes || []).filter(p => p.activo || p.prueba).map(p => `<option value="${esc(p.id)}" data-para="${tipoPlan(p)}" ${p.destacado && tipoPlan(p) === "studio" ? "selected" : ""}>${esc(p.nombre)} · ${p.prueba ? `${p.dias || 14} días gratis` : `${dinero(p.precio)}/mes${p.setup ? ` + ${dinero(p.setup)} instalación` : ""}`}</option>`).join("")}</select></label></div>
        <label class="field" for="stNsDir"><span>Dirección</span><input class="input" id="stNsDir" maxlength="160"></label>
        <div class="grid3"><label class="field" for="stNsResp"><span>Responsable</span><input class="input" id="stNsResp" maxlength="80"></label>
          <label class="field" for="stNsTelResp"><span>Teléfono del responsable</span><input class="input num" id="stNsTelResp" maxlength="20" inputmode="tel"></label>
          <label class="field" for="stNsCorreo"><span>Correo</span><input class="input" id="stNsCorreo" maxlength="80" inputmode="email"></label></div>
        <label class="field" for="stNsClave"><span>Línea de WhatsApp (clave)</span><input class="input mono" id="stNsClave" maxlength="40" placeholder="Se llena al conectar su número"></label>
        <p class="err" id="stNsErr" role="alert" hidden></p></div>
      <div class="modal-f"><button type="button" class="btn" data-cerrar>Atrás</button><button type="submit" class="btn btn-primary">Registrar</button></div></form>`, { fijo: true });
    /* los planes de gimnasio y los de studio no se mezclan: al cambiar el giro solo quedan los que le tocan */
    const filtrarPlanes = () => {
      const tipo = tipoGiro($("#stNsGiro").value), sel = $("#stNsPlan");
      [...sel.options].forEach(o => { const ok = o.dataset.para === tipo; o.hidden = !ok; o.disabled = !ok; });
      if (sel.selectedOptions[0]?.disabled || !sel.value) sel.value = [...sel.options].find(o => !o.disabled)?.value || "";
    };
    $("#stNsGiro").addEventListener("change", filtrarPlanes); filtrarPlanes();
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

  /* Para los módulos que se montan encima (studio-rutinas.js: «Rutinas» del gimnasio) */
  window.StudioApp = { D, studio, plan, enviar, hacer, nSocio, tiene, conStudio };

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
      if (b.parentElement.id === "stPgCon") {
        // la instalación sugiere el monto del plan y no mueve la fecha del próximo pago
        const s = studio(), p = plan(), inst = ds.stSeg === "instalacion";
        $("#stPgMonto").value = inst ? setupResta(s, p) || "" : s.cuota || p.precio || "";
        $("#stPgNota").textContent = inst ? "Abono a la instalación: no cambia la fecha del próximo pago. Puedes pagarla en partes." : $("#stPgNota").dataset.mensual;
      }
      return;
    }
    if (ds.stEntrada) return (async () => {
      try {
        const r = await enviar("POST", "/studio/entrada", { socioId: ds.stEntrada }, "Registrando entrada…");
        toast(r.repetida ? `${r.data.socio} ya había entrado a las ${h12(r.data.hora)}` : `Entrada registrada: ${r.data.socio}`);
        ST.busca = ""; render();
      } catch (er) { toast(er.message); }
    })();
    if (ds.stNicho) { ST.nicho = ds.stNicho; render(); return document.querySelector(`[data-st-nicho="${ST.nicho}"]`)?.focus({ preventScroll: true }); }
    if (ds.stDia) { ST.dia = ds.stDia; return render(); }
    if (ds.stMes) { ST.mes = ds.stMes; return render(); }
    if (ds.stPedir) return pedirPlan(ds.stPedir);
    if (ds.stSolCancelar) return hacer(() => enviar("POST", `/studio/solicitudes/${encodeURIComponent(ds.stSolCancelar)}/cancelar`, {}, "Cancelando…"), "Solicitud cancelada");
    if (ds.stSol) {
      const si = ds.si === "1", o = (ST.solicitudes || []).find(x => x.id === ds.stSol);
      return confirmarSeguro({ titulo: si ? "Aprobar cambio de plan" : "Rechazar cambio de plan", peligro: !si, ok: si ? "Aprobar" : "Rechazar", cancelar: "Atrás",
        html: `<p style="margin:0">${esc(o?.studio || "")}${si ? " cambia de plan desde hoy y su mensualidad se ajusta al precio nuevo." : " conserva su plan actual."}</p>` },
        async () => { await Store.api("POST", `/studio/solicitudes/${encodeURIComponent(ds.stSol)}/resolver`, { aprobar: si }, { texto: "Guardando…" }); await cargarLista(); toast(si ? "Cambio aprobado" : "Solicitud rechazada"); render(); });
    }
    if (ds.stPlanEdit !== undefined) return formPlanSt(ds.stPlanEdit);
    if (ds.stPlanBorrar) return confirmarSeguro({ titulo: "Eliminar plan", peligro: true, ok: "Eliminar", cancelar: "Atrás", html: `<p style="margin:0">Ningún studio lo tiene contratado.</p>` },
      async () => { await Store.api("DELETE", `/studio/planes/${encodeURIComponent(ds.stPlanBorrar)}`, undefined, { texto: "Eliminando…" }); await cargarLista(); cerrarCapa(); toast("Plan eliminado"); render(); });
    if ("stCambiarPlan" in ds) {
      const s = studio(), nuevo = val("#stAdPlan"), pl = (ST.planes || D().planes).find(x => x.id === nuevo);
      if (!pl || nuevo === s.plan) return toast("Elige un plan distinto al actual.");
      return confirmarSeguro({ titulo: `Cambiar a ${pl.nombre}`, ok: "Cambiar plan", cancelar: "Atrás",
        html: `<p style="margin:0">${esc(s.nombre)} pasa al plan <b>${esc(pl.nombre)}</b>${pl.prueba ? ` con ${pl.dias || 14} días de prueba.` : ` y su mensualidad queda en ${dinero(pl.precio)}.`} Lo que no incluya ese plan se oculta, pero sus datos se conservan.</p>` },
        async () => { await enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data: { ...s, plan: nuevo } }, "Cambiando plan…"); toast(`Ahora tiene el plan ${pl.nombre}`); render(); });
    }
    if ("stPago" in ds) return formPago(ds.base);
    if (ds.stColor) { const [k, , h] = PALETAS.find(x => x[0] === ds.stColor); return verColor(k === "terracota" ? null : { preset: k, acento: h }); }
    if ("stColorDeshacer" in ds) return verColor(studio().paleta || null);
    if ("stMarcaGuardar" in ds) {
      const s = studio(), marca = { lema: val("#stMaLema"), portada: segValor("#stMaPortada") || "hierro", icono: segValor("#stMaIcono") || "mancuerna" };
      return enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data: { ...s, marca } }, "Guardando marca…").then(() => { toast("Marca guardada"); render(); }).catch(er => toast(er.message));
    }
    if ("stColorGuardar" in ds) {
      const s = studio(), paleta = ST.previa === undefined ? s.paleta : ST.previa;
      return enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data: { ...s, paleta } }, "Guardando colores…")
        .then(() => { ST.previa = undefined; toast("Colores guardados"); render(); }).catch(er => toast(er.message));
    }
    if (ds.stPag) { ST.pag += Number(ds.stPag); return render(); }
    if ("stSalir" in ds) { ST.id = ""; ST.datos = null; ST.de = ""; S.vista = "studios"; return render(); }
    if (ds.stAbrir) { ST.previa = undefined; ST.id = ds.stAbrir; ST.dia = ""; ST.pag = 0; ST.busca = ""; S.vista = "st_agenda"; return render(); }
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
    if (ds.stQuitarPortal) return confirmarSeguro({ titulo: "Quitar acceso al portal", peligro: true, ok: "Quitar acceso", cancelar: "Atrás",
      html: `<p style="margin:0">Su cuenta del portal se borra. Su saldo y sus reservas no cambian, y puede volver a registrarse con su número de socio.</p>` },
      async () => { await enviar("DELETE", `/studio/socios/${encodeURIComponent(ds.stQuitarPortal)}/cuenta`, undefined, "Quitando…"); cerrarCapa(); toast("Acceso quitado"); render(); });
    if ("stCobrosQuitar" in ds) return confirmarSeguro({ titulo: "Desconectar cobros", peligro: true, ok: "Desconectar", cancelar: "Atrás",
      html: `<p style="margin:0">Tus socios dejarán de ver el botón de pagar con tarjeta. Los pagos ya hechos no cambian.</p>` },
      async () => { await enviar("DELETE", "/studio/cobros", undefined, "Desconectando…"); cerrarCapa(); toast("Cobros desconectados"); render(); });
    if ("stCopiar" in ds) {
      const liga = $("#stLiga")?.value || "";
      return (navigator.clipboard?.writeText(liga) || Promise.reject()).then(() => toast("Liga copiada"), () => { $("#stLiga")?.select(); toast("Cópiala con Ctrl+C"); });
    }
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

  // color propio: se prueba en vivo mientras se mueve el selector y se repinta la vista al soltarlo
  document.addEventListener("input", e => { if (e.target.id === "stColorPropio") { ST.previa = { preset: "propia", acento: e.target.value.toUpperCase() }; aplicarPaleta(ST.previa); } });
  document.addEventListener("change", e => { if (e.target.id === "stColorPropio") verColor({ preset: "propia", acento: e.target.value.toUpperCase() }); });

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
      const data = { nombre: val("#stPaNom"), clases: segValor("#stPaTipo") === "ilim" ? 0 : val("#stPaCls"), vigenciaDias: val("#stPaVig"), precio: val("#stPaPre"), dias: [...document.querySelectorAll("#stPaDias [aria-pressed=true]")].map(x => Number(x.dataset.dia)), activo: segValor("#stPaAct") !== "0" };
      return hacer(() => enviar("PUT", `/studio/doc/st_paquetes/${encodeURIComponent(pid)}`, { data }, "Guardando…"), "Paquete guardado", err);
    }
    if (tipo === "studio") {
      const s = studio();
      const pol = $("#stStHoras") ? { ...s.politica, horasCancelar: val("#stStHoras"), diasAnticipacion: val("#stStDias"), altaBot: !!$("#stStAlta")?.checked, ...($("#stStInt") ? { intervaloCita: val("#stStInt"), maxCitas: val("#stStMax") } : {}) } : s.politica;
      const data = { ...s, telefono: val("#stStTel"), direccion: val("#stStDir"), descripcion: val("#stStDesc"), politica: pol };
      if (esAdmin()) {
        Object.assign(data, { nombre: val("#stStNom"), giro: val("#stStGiro"), botClave: val("#stStClave"),
          admin: { responsable: val("#stAdResp"), telResponsable: val("#stAdTelResp"), correo: val("#stAdCorreo"), instagram: val("#stAdIg"), ciudad: val("#stAdCiudad"),
            razonSocial: val("#stAdRazon"), rfc: val("#stAdRfc"), notas: val("#stAdNotas") } });
        if ($("#stAdCuota")) Object.assign(data, { cuota: val("#stAdCuota"), proximoPago: val("#stAdProx") || null });
      }
      return enviar("PUT", `/studio/doc/studios/${encodeURIComponent(s.id)}`, { data }, "Guardando…").then(() => { toast("Datos guardados"); render(); })
        .catch(er => { err.textContent = er.message; err.hidden = false; });
    }
    if (tipo === "cobros") {
      const token = val("#stCbToken"), er = $("#stCbErr");
      if (!token) { er.textContent = "Pega tu Access Token de Mercado Pago."; er.hidden = false; return; }
      return enviar("PUT", "/studio/cobros", { token }, "Conectando…").then(() => { toast("Cobros con tarjeta conectados"); render(); }).catch(e => { er.textContent = e.message; er.hidden = false; });
    }
    if (tipo === "pedir") return hacer(() => enviar("POST", "/studio/solicitudes", { a: val("#stPdPlan"), nota: val("#stPdNota") }, "Enviando…"), "Solicitud enviada a Assistant", err);
    if (tipo === "pago") return hacer(() => enviar("POST", "/studio/pagos", { monto: val("#stPgMonto"), metodo: segValor("#stPgMet"), referencia: val("#stPgRef"), concepto: segValor("#stPgCon") }, "Registrando pago…"), "Pago registrado", err);
    if (tipo === "plan") {
      const pid = val("#stPlId") || (norm(val("#stPlNom")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plan").slice(0, 30);
      const clave = val("#stPlId") ? pid : (ST.planes.some(p => p.id === "st-" + pid) ? `st-${pid}-${Date.now().toString(36).slice(-3)}` : "st-" + pid);
      const previo = ST.planes.find(p => p.id === clave) || {};
      const chk = k => !!$(`#stPl_${k}`)?.checked, num = k => val(`#stPlT_${k}`);
      const data = { para: val("#stPlPara"), nombre: val("#stPlNom"), lema: val("#stPlLema"), [previo.prueba ? "dias" : "precio"]: val("#stPlPre"), setup: val("#stPlSetup"), minMeses: val("#stPlMin"), orden: previo.orden ?? ST.planes.length,
        modulos: { reservas: chk("reservas"), socios: chk("reservas") || chk("socios"), paquetes: chk("reservas"), whatsapp: chk("whatsapp"), portal: chk("portal"), reportes: chk("reportes"), rutinas: $("#stPl_rutinas") ? chk("rutinas") : undefined },
        topes: { maestros: num("maestros"), clases: num("clases"), socios: num("socios"), cuentas: num("cuentas") },
        incluye: val("#stPlInc"), excluye: val("#stPlExc"), destacado: chk("destacado"), activo: chk("activo") };
      return hacer(async () => { await Store.api("PUT", `/studio/planes/${encodeURIComponent(clave)}`, { data }, { texto: "Guardando plan…" }); await cargarLista(); }, previo.id ? "Plan guardado" : "Plan creado", err);
    }
    if (tipo === "nuevoStudio") {
      const sid = nuevoId("stu");
      const data = { nombre: val("#stNsNom"), giro: val("#stNsGiro"), telefono: val("#stNsTel"), direccion: val("#stNsDir"), botClave: val("#stNsClave"), plan: val("#stNsPlan"), estado: "activa",
        admin: { responsable: val("#stNsResp"), telResponsable: val("#stNsTelResp"), correo: val("#stNsCorreo") } };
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
    limpiar() { Object.assign(ST, { id: "", datos: null, firma: "", de: "", lista: null, firmaLista: "", dia: "", busca: "", pag: 0, planes: [], solicitudes: [], previa: undefined, mes: "" }); aplicarPaleta(null, true); },
  };
})();
