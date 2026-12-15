/* =====================================================================
   Ayuda de MiniAssistant: sabe quién está usando Assistant (administración,
   médico o secretaria), qué plan tiene su consultorio y qué tiene pendiente.
   Cada tema explica en corto y trae botones que de verdad actúan:
     Hazlo ahora → abre el formulario o ejecuta la acción
     Muéstrame   → lleva a la pantalla y señala el botón
     Llévame     → solo cambia de pantalla
   Usa el estado y las funciones globales de app.js (S, d, esAdmin, …).
   ===================================================================== */
(() => {
'use strict';
const ok = f => { try { return f(); } catch (e) { return undefined; } };
const hay = sel => { if (!sel) return null; for (const s of sel.split('|')) { const e = document.querySelector(s); if (e && e.getClientRects().length) return e; } return null; };
const espera = ms => new Promise(r => setTimeout(r, ms));
const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;
const saludo = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };

/* ---------- contexto: rol, consultorio, plan y pendientes ---------- */
function contexto() {
  const u = ok(() => S.usuario);
  if (!u || !document.getElementById('app')) return { rol: 'invitado' };
  const rol = esAdmin() ? 'admin' : esRecep() ? 'recepcion' : 'medico';
  const doc = rol === 'medico' ? miDoctor() : rol === 'recepcion' ? miConsultorio() : null;
  const plan = doc ? planDe(doc) : null;
  const D = d(), t = hoy();
  const c = { rol, u, doc, plan, admin: doc ? tieneAdmin(doc) : false };
  if (rol === 'admin') {
    c.avisos = D.citas.filter(x => x.avisoPendiente).length;
    c.solicitudes = (D.solicitudes || []).filter(x => x.estado === 'pendiente').length;
    c.vencidos = D.doctores.filter(x => ['bad', 'warn'].includes(ok(() => estadoSuscripcion(x).cls))).length;
    c.medicos = D.doctores.length;
    c.pendientes = c.avisos + c.solicitudes;
  } else {
    const deHoy = D.citas.filter(x => x.fecha === t && x.estado !== 'cancelada' && (!doc || x.doctorId === doc.id));
    c.hoy = deHoy.length;
    c.espera = deHoy.filter(x => x.estado === 'confirmada' && !x.enConsulta).length;
    c.recetas = D.citas.filter(x => x.recetaPendiente).length;
    c.sinCobrar = rol === 'recepcion' ? deHoy.filter(x => x.estado === 'atendida' && !(D.cobros || []).some(o => o.citaId === x.id && !o.anulado)).length : 0;
    c.avisos = rol === 'recepcion' ? D.citas.filter(x => x.avisoPendiente).length : 0;
    c.pendientes = rol === 'recepcion' ? c.recetas + c.sinCobrar + c.avisos : 0;
    if (doc && plan) {
      c.pausada = doc.estado === 'pausada';
      if (plan.prueba) { c.diasPrueba = ok(() => diasDePrueba(doc)); c.citasPrueba = ok(() => citasDePrueba(doc)); }
      else if (plan.limites?.citasMes) c.citasMes = ok(() => citasDelMes(doc.id, t));
    }
  }
  return c;
}

function mensajeInicial(c) {
  if (c.rol === 'invitado') return '¡Hola! Soy MiniAssistant. Te ayudo a entrar o a resolver un problema con tu cuenta.';
  const nombre = c.rol === 'medico' ? (c.doc?.nombre || '') : (c.u.nombre || (c.rol === 'admin' ? 'Recepción' : ''));
  let m = `${saludo()}${nombre ? ', ' + nombre : ''}. `;
  if (c.rol === 'admin') {
    const p = [];
    if (c.avisos) p.push(n(c.avisos, 'paciente por avisar', 'pacientes por avisar'));
    if (c.solicitudes) p.push(n(c.solicitudes, 'solicitud de plan', 'solicitudes de plan'));
    if (c.vencidos) p.push(n(c.vencidos, 'médico con pago por vencer', 'médicos con pago por vencer'));
    return m + (p.length ? `Tienes ${p.join(', ')}.` : 'Todo está al día.');
  }
  if (c.rol === 'recepcion') {
    const p = [`${n(c.hoy, 'cita', 'citas')} hoy`];
    if (c.espera) p.push(`${c.espera} en espera`);
    if (c.sinCobrar) p.push(`${c.sinCobrar} sin cobrar`);
    if (c.recetas) p.push(n(c.recetas, 'receta por entregar', 'recetas por entregar'));
    if (c.avisos) p.push(n(c.avisos, 'paciente por avisar', 'pacientes por avisar'));
    return m + p.join(' · ') + '.';
  }
  // médico
  if (c.pausada) return m + 'Tu suscripción está pausada: no se pueden agendar citas nuevas. Comunícate con Assistant para reactivarla.';
  let plan = `Tu plan es ${c.plan?.nombre}.`;
  if (c.plan?.prueba) plan += c.diasPrueba != null ? ` Te quedan ${Math.max(0, c.diasPrueba)} días y llevas ${c.citasPrueba || 0} de ${c.plan.limites?.citasMes || 15} citas de prueba.` : '';
  else if (c.citasMes != null) plan += ` Llevas ${c.citasMes} de ${c.plan.limites.citasMes} citas este mes.`;
  return m + `Hoy tienes ${n(c.hoy, 'cita', 'citas')}. ` + plan;
}

/* ---------- acciones reales ---------- */
async function ir(v) {
  if (!v || !ok(() => S.usuario)) return;
  if (S.vista !== v) {
    const b = document.querySelector(`#nav [data-v="${v}"]`);
    if (b) b.click(); else { S.vista = v; render(); }
    window.scrollTo({ top: 0 });
    await espera(260);
  }
}
async function senalar(sel) {
  const el = hay(sel); if (!el) return false;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  await espera(320);
  document.querySelectorAll('.mia-senal').forEach(x => x.classList.remove('mia-senal'));
  el.classList.add('mia-senal');
  setTimeout(() => el.classList.remove('mia-senal'), 4200);
  return true;
}
const clic = sel => { const el = hay(sel); if (el) { el.click(); return true; } return false; };

/* ---------- temas por rol y plan ---------- */
// t: pregunta · d: respuesta · v: pantalla · sel: qué señalar · hacer: acción (async) · si: cuándo aparece
function temas(c) {
  const L = [];
  const add = o => { if (!o.si || o.si()) L.push(o); };
  if (c.rol === 'invitado') {
    add({ t: '¿Cómo entro?', d: 'Escribe el usuario y la contraseña que te dio Assistant y toca Entrar.', sel: '#lUser', hacer: async () => { document.getElementById('lUser')?.focus(); } });
    add({ t: 'Olvidé mi contraseña', d: `Llama a Assistant al ${ok(() => EMPRESA.telefono) || '771 450 2210'}. Te darán una contraseña temporal y, al entrar, crearás una nueva.`, sel: '.acc-ayuda|.acc-ayuda-movil' });
    add({ t: 'Mi acceso está suspendido', d: 'Pasa cuando la mensualidad está vencida o la suscripción se pausó. Al intentar entrar verás los datos para pagar; después llama a Assistant para reactivarte.' });
    add({ t: 'Aviso de privacidad', d: 'Cómo cuidamos los datos de pacientes y médicos.', hacer: async () => ok(() => abrirLegal('privacidad')) });
    add({ t: 'Modo oscuro', d: 'Cambia entre tema claro y oscuro con el interruptor de arriba a la derecha.', sel: '.tema-switch', hacer: async () => clic('.tema-switch') });
    return L;
  }
  if (c.rol === 'admin') {
    add({ t: 'Avisar a pacientes', si: () => c.avisos > 0, d: `Hay ${n(c.avisos, 'paciente', 'pacientes')} con cambios del médico. Llámales, mándales su ticket nuevo y toca "Ya le avisé".`, v: 'panel', sel: '.avisos' });
    add({ t: 'Solicitudes de plan', si: () => c.solicitudes > 0, d: 'Un médico pidió cambiar de plan. Revísala y apruébala o recházala.', v: 'planes', sel: '[data-sol-si]' });
    add({ t: 'Agendar una cita', d: 'Elige al médico, el día y la hora libre, y escribe los datos del paciente. Al guardar se genera el ticket con QR.', v: 'agendar', sel: '#fAgenda', hacer: async () => { await ir('agendar'); document.querySelector('#fAgenda input, #fAgenda select')?.focus(); } });
    add({ t: 'Registrar un médico', d: 'Captura sus datos, horario y plan, y crea su usuario con una contraseña temporal.', v: 'medicos', sel: '[data-nuevo-doc]', hacer: async () => { await ir('medicos'); clic('[data-nuevo-doc]'); } });
    add({ t: 'Registrar un pago', d: 'En Médicos toca "Pagos" del médico, luego "Registrar pago". Se pide la foto del efectivo o el comprobante de la transferencia y se genera su ticket.', v: 'medicos', sel: '[data-pago]', hacer: async () => { await ir('medicos'); if (c.medicos === 1) clic('[data-pago]'); else await senalar('[data-pago]'); } });
    add({ t: 'Pausar o reactivar', d: 'Pausar bloquea el acceso del médico y su secretaria y no deja agendar citas nuevas; las confirmadas se respetan. Se pide motivo y confirmación.', v: 'medicos', sel: '[data-pausa]' });
    add({ t: 'Aviso a todos los médicos', d: 'Manda un mismo mensaje a todos los médicos desde Mensajes.', v: 'mensajes', sel: '#chatAviso', hacer: async () => { await ir('mensajes'); clic('#chatAviso'); } });
    add({ t: 'Verificar un ticket', d: 'Escanea el QR del paciente o escribe el folio para comprobar que la cita es real y no fue alterada.', v: 'verificar', sel: '#scanGo|#vq', hacer: async () => { await ir('verificar'); document.getElementById('vq')?.focus(); } });
    add({ t: 'Sala de espera en TV', d: 'Cada médico tiene una pantalla pública con los turnos. Ábrela en una TV o compártela por WhatsApp.', v: 'sala', sel: '[data-sala]' });
    add({ t: 'Datos bancarios', d: 'Son los que ven los médicos para pagar su mensualidad. Están al final de Planes.', v: 'planes', sel: '#bancoEditar', hacer: async () => { await ir('planes'); clic('#bancoEditar'); } });
    add({ t: 'Editar los planes', d: 'Cambia precio, límites y lo que incluye cada plan. Es lo que ven los médicos en "Mi plan".', v: 'planes', sel: '[data-plan-edit]' });
    add({ t: 'Revisar la bitácora', d: 'Accesos, intentos fallidos y cambios importantes, con fecha y usuario.', v: 'bitacora', sel: '#view h1' });
    add({ t: 'Pasar a Menü', d: 'El botón de cubiertos junto a tu usuario te lleva al administrador de Menü con tu misma cuenta, sin volver a escribir la contraseña.', sel: '[data-ir-menu]', hacer: async () => clic('[data-ir-menu]') });
    add({ t: 'Mi perfil y administradores', d: 'Con el botón de usuario junto al logo ves a los Administradores del Sistema. En tu tarjeta cambias tu banner, tu foto y tu descripción.', sel: '.admins-btn|#tabMas', hacer: async () => ok(() => AdminsUI.abrir()) });
  }
  if (c.rol === 'recepcion') {
    add({ t: 'Recetas por entregar', si: () => c.recetas > 0, d: 'El médico terminó la consulta. Descarga la receta en PDF, entrégala y marca "Entregada".', v: 'hoy', sel: '.recetas' });
    add({ t: 'Avisar a pacientes', si: () => c.avisos > 0, d: 'El médico cambió o canceló citas. Avisa al paciente y toca "Ya le avisé".', v: 'hoy', sel: '.avisos' });
    add({ t: 'Agendar una cita', d: 'Elige el día y la hora libre y escribe los datos del paciente. Se genera su ticket con QR.', v: 'agendar', sel: '#fAgenda', hacer: async () => { await ir('agendar'); document.querySelector('#fAgenda input, #fAgenda select')?.focus(); } });
    add({ t: 'Cobrar una consulta', d: 'Registra el pago con su forma de pago; se genera el recibo. Un cobro no se borra: se anula con motivo.', v: 'caja', sel: '[data-cobro-nuevo]|[data-cobrar]', hacer: async () => { await ir('caja'); clic('[data-cobro-nuevo]'); } });
    add({ t: 'Corte del día', d: 'Descarga en PDF todo lo cobrado en el día, por forma de pago.', v: 'caja', sel: '[data-corte]', hacer: async () => { await ir('caja'); clic('[data-corte]'); } });
    add({ t: 'Registrar un paciente', d: 'Crea su expediente: datos, antecedentes, alergias y notas. Sus citas y consultas se ligan solas.', v: 'pacientes', sel: '[data-pac-nuevo]', hacer: async () => { await ir('pacientes'); clic('[data-pac-nuevo]'); } });
    add({ t: 'Buscar un expediente', d: 'Escribe el nombre o teléfono del paciente.', v: 'pacientes', sel: '#pq', hacer: async () => { await ir('pacientes'); document.getElementById('pq')?.focus(); } });
    add({ t: 'Horario del médico', d: 'Cambia los días y horas de atención, bloquea horas o registra una ausencia. Te avisa qué citas quedan afectadas.', v: 'horario', sel: '#fHor' });
    add({ t: 'Sala de espera', d: 'Pantalla pública con los turnos del consultorio para una TV.', v: 'sala', sel: '[data-sala]' });
    add({ t: 'Verificar un ticket', d: 'Escanea el QR o escribe el folio para confirmar la cita antes de pasar al paciente.', v: 'verificar', sel: '#scanGo|#vq', hacer: async () => { await ir('verificar'); document.getElementById('vq')?.focus(); } });
    add({ t: 'Cambiar mi contraseña', d: 'Mínimo 10 caracteres, con mayúsculas, minúsculas, número y símbolo.', v: 'cuenta', sel: '#fPw', hacer: async () => { await ir('cuenta'); document.getElementById('pwAct')?.focus(); } });
  }
  if (c.rol === 'medico') {
    const pl = c.plan || {}, lim = pl.limites || {};
    add({ t: 'Mi suscripción pausada', si: () => c.pausada, d: 'No se pueden agendar citas nuevas. Paga tu mensualidad con los datos de Mi plan y avisa a Assistant para reactivarla.', v: 'planes', sel: '.banco|#view h1' });
    add({ t: 'Mis citas de hoy', d: `Hoy tienes ${n(c.hoy, 'cita', 'citas')}. Toca una para ver el ticket y atender al paciente.`, v: 'agenda', sel: '[data-ticket]|#view h1' });
    add({ t: 'Ver otro día', d: 'En Mis citas usa las flechas ‹ › junto al día para ver tu agenda de otros días; "Hoy" te regresa.', v: 'agenda', sel: '[data-ag-dia="1"]' });
    add({ t: 'Consultas anteriores', d: 'En Mis citas abre la pestaña "Historial de consultas". Toca una consulta para ver su resumen y receta; con ‹ › ves las anteriores.', v: 'agenda', sel: '[data-car="1"]', hacer: async () => { await ir('agenda'); clic('[data-car="1"]'); } });
    add({ t: 'Reportes de asistencia', si: () => !!lim.reportes, d: 'Tu tasa de asistencia del mes, quién asistió y quién no, y el PDF con los pacientes atendidos.', v: 'reportes', sel: '[data-rep-pdf]', hacer: async () => { await ir('reportes'); clic('[data-rep-pdf]'); } });
    add({ t: 'Reportes de asistencia', si: () => !lim.reportes, d: 'Los reportes de asistencia vienen desde el plan Profesional. Puedes pedir el cambio desde Mi plan.', v: 'planes', sel: '[data-sol-plan="profesional"]|[data-sol-plan]' });
    add({ t: 'Atender una consulta', d: 'Abre la cita y toca "Iniciar consulta". Al terminar, escribe la receta: le llega a tu recepción para entregarla.', v: 'agenda', sel: '[data-ticket]', hacer: async () => { await ir('agenda'); clic('[data-ticket]'); } });
    add({ t: 'Pacientes y caja', si: () => c.admin, d: 'Con tu plan ves los expedientes de tus pacientes y lo que cobró tu secretaria (la caja es solo de consulta para ti).', v: 'pacientes', sel: '#pq' });
    add({ t: 'Tener secretaria propia', si: () => !c.admin, d: 'El plan Administración agrega una cuenta para tu secretaria, expediente de pacientes y caja. Pídelo desde Mi plan.', v: 'planes', sel: '[data-sol-plan="administracion"]|[data-sol-plan]' });
    add({ t: 'Mejorar mi plan', si: () => !!pl.prueba || !!lim.citasMes, d: pl.prueba ? 'La prueba gratis no incluye descargar tickets ni reagendar, y tiene un límite de citas. Elige un plan desde Mi plan.' : `Tu plan incluye ${lim.citasMes} citas al mes. El plan Profesional no tiene límite.`, v: 'planes', sel: '[data-sol-plan]' });
    add({ t: 'Cambiar mi horario', d: 'Define tu semana habitual. Si una cita queda fuera del horario nuevo, te lo avisa antes de guardar.', v: 'cuenta', sel: '#fHor' });
    add({ t: 'Bloquear horas o ausencia', d: 'Bloquea unas horas de un día o registra vacaciones; nadie podrá agendar en ese tiempo.', v: 'cuenta', sel: '#fBloq|#fAus' });
    add({ t: 'Editar mi perfil', d: 'Tu foto, descripción, servicios y certificados: es la ficha que ven tus pacientes.', v: 'perfil', sel: '#fPerfil' });
    add({ t: 'Escribir a la recepción', d: 'Tu canal directo con Assistant para cambios de agenda o dudas.', v: 'mensajes', sel: '#chatTexto', hacer: async () => { await ir('mensajes'); document.getElementById('chatTexto')?.focus(); } });
    add({ t: 'Verificar un ticket', d: 'Escanea el QR del paciente para confirmar su cita.', v: 'verificar', sel: '#scanGo|#vq', hacer: async () => { await ir('verificar'); document.getElementById('vq')?.focus(); } });
    add({ t: 'Cambiar mi contraseña', d: 'Mínimo 10 caracteres, con mayúsculas, minúsculas, número y símbolo.', v: 'cuenta', sel: '#fPw', hacer: async () => { await ir('cuenta'); document.getElementById('pwAct')?.focus(); } });
  }
  if (c.rol !== 'invitado') add({ t: 'Notificaciones', d: ok(() => Notif.estado()) === 'activo' ? 'Están activas: te aviso de citas y mensajes aunque no tengas Assistant abierto. Toca la campana para desactivarlas.' : 'Actívalas para recibir avisos de citas y mensajes aunque no tengas Assistant abierto.', sel: '[data-notif-box] button', hacer: async () => clic('[data-notif-box] button') });
  return L;
}

/* ---------- interfaz dentro del panel de la mascota ---------- */
const POR_PAGINA = 6;
let estado = { tema: null, pagina: 0, clave: '' };
function boton(texto, clase, fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = texto; if (clase) b.className = clase; b.addEventListener('click', fn); return b; }

function pintar(ui, auto) {
  const c = contexto(), clave = c.rol + ':' + (c.u?.usuario || '') + ':' + (c.doc?.plan || '');
  if (auto && estado.clave === clave) return;        // la página cambió pero la persona no: no se pierde lo que estaba viendo
  if (estado.clave !== clave) estado = { tema: null, pagina: 0, clave };
  const lista = temas(c);
  const { message, options } = ui;
  options.replaceChildren(); options.classList.remove('mia-acciones');
  const tema = estado.tema && lista.find(x => x.t === estado.tema);
  if (!tema) {
    message.textContent = mensajeInicial(c);
    const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
    estado.pagina = Math.min(estado.pagina, paginas - 1);
    lista.slice(estado.pagina * POR_PAGINA, estado.pagina * POR_PAGINA + POR_PAGINA)
      .forEach(x => options.append(boton(x.t, '', () => { estado.tema = x.t; pintar(ui); })));
    if (paginas > 1) options.append(boton(estado.pagina < paginas - 1 ? 'Más temas' : 'Volver al inicio', 'mia-mas', () => { estado.pagina = (estado.pagina + 1) % paginas; pintar(ui); }));
    return;
  }
  message.textContent = tema.d;
  options.classList.add('mia-acciones');
  if (tema.hacer) options.append(boton('Hazlo ahora', 'mia-pri', async () => { ui.cerrar(); await tema.hacer(); }));
  if (tema.sel) options.append(boton('Muéstrame', '', async () => { ui.cerrar(); await ir(tema.v); if (!(await senalar(tema.sel))) ui.decir?.('No lo encuentro en esta pantalla.'); }));
  else if (tema.v) options.append(boton('Llévame', '', async () => { ui.cerrar(); await ir(tema.v); }));
  options.append(boton('Otras dudas', 'mia-volver', () => { estado.tema = null; pintar(ui); }));
}

/* contador de pendientes sobre la mascota */
function pendientes() { const c = contexto(); return c.rol === 'invitado' ? 0 : (c.pendientes || 0); }

window.MIA_AYUDA = { pintar, pendientes, reiniciar: () => { estado.tema = null; estado.pagina = 0; } };
})();
