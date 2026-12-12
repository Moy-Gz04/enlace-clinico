(() => {
'use strict';
if(document.getElementById('ec-mascot'))return;
const host=document.createElement('aside');host.id='ec-mascot';host.dataset.state='reposo';host.setAttribute('aria-label','MiniAssistant, ayuda');
host.innerHTML='<section class="ecm-panel" id="ecm-panel" aria-label="Ayuda de MiniAssistant" hidden><div class="ecm-heading"><strong>MiniAssistant</strong><button type="button" class="ecm-close" aria-label="Cerrar ayuda">×</button></div><p class="ecm-message" role="status"></p><div class="ecm-options"></div><small>Ayuda según tu cuenta y tu plan</small></section><button type="button" class="ecm-trigger" aria-label="Abrir ayuda de MiniAssistant" aria-expanded="false" aria-controls="ecm-panel"><span class="ecm-body"></span><span class="mia-badge num" aria-hidden="true" hidden></span><span class="ecm-zzz" aria-hidden="true"><span>z</span><span>z</span><span>Z</span></span></button>';
document.body.append(host);
const body=host.querySelector('.ecm-body');
body.innerHTML = window.MIA_HTML ? window.MIA_HTML() : '';
// los ojos siguen el cursor (como la mascota almohada); siempre está despierto
const ojos=host.querySelectorAll('.mia-ojo-mov');
window.addEventListener('pointermove',e=>{ if(host.dataset.state==='reposo') return; ojos.forEach(o=>{ const r=o.getBoundingClientRect(); const dx=e.clientX-(r.left+r.width/2), dy=e.clientY-(r.top+r.height/2); const dist=Math.hypot(dx,dy)||1, f=Math.min(1,dist/220); o.style.setProperty('--dx',(dx/dist*r.width*.55*f).toFixed(1)+'px'); o.style.setProperty('--dy',(dy/dist*r.height*.32*f).toFixed(1)+'px'); }); },{passive:true});
const trigger=host.querySelector('.ecm-trigger'),panel=host.querySelector('.ecm-panel'),message=host.querySelector('.ecm-message'),options=host.querySelector('.ecm-options');
let timer;
function setState(value){clearTimeout(timer);host.dataset.state=value;if(value==='saludo'||value==='hablando')timer=setTimeout(()=>host.dataset.state=panel.hidden?'reposo':'reposo',3500)}
function close(){panel.hidden=true;trigger.setAttribute('aria-expanded','false');setState('reposo');trigger.focus()}
function cerrarPanel(){panel.hidden=true;trigger.setAttribute('aria-expanded','false');setState('saludo')}
function refresh(auto){
 if(window.MIA_AYUDA){window.MIA_AYUDA.pintar({message,options,cerrar:cerrarPanel},auto===true);return}
 options.replaceChildren();
 const links=[...document.querySelectorAll('#nav button[data-v]')];
 message.textContent=links.length?'¿A dónde quieres ir? Te acompaño.':'¡Hola! Soy MiniAssistant. Inicia sesión para acceder a las opciones de tu consultorio. Si necesitas acceso, contacta a tu administrador.';
 links.forEach(link=>{const b=document.createElement('button');b.type='button';b.textContent=link.querySelector('span')?.textContent||link.textContent; b.addEventListener('click',()=>{if(!link.isConnected){refresh();return}link.click();panel.hidden=true;trigger.setAttribute('aria-expanded','false');setState('saludo');const heading=document.querySelector('#view h1,#view h2');if(heading){heading.tabIndex=-1;heading.focus()}else trigger.focus()});options.append(b)});
}
// contador de pendientes (avisos, recetas, cobros…) sobre la mascota
const badge=host.querySelector('.mia-badge');
function contar(){const k=window.MIA_AYUDA?window.MIA_AYUDA.pendientes():0;badge.hidden=!k;badge.textContent=k>9?'9+':String(k);trigger.setAttribute('aria-label',k?`Abrir ayuda de MiniAssistant: ${k} pendientes`:'Abrir ayuda de MiniAssistant')}
setInterval(contar,4000);setTimeout(contar,1500);
trigger.addEventListener('click',()=>{if(!panel.hidden){close();return}window.MIA_AYUDA?.reiniciar();refresh();panel.hidden=false;trigger.setAttribute('aria-expanded','true');setState('saludo');host.querySelector('.ecm-close').focus()});
host.querySelector('.ecm-close').addEventListener('click',close);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close()});
document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!host.contains(e.target)){panel.hidden=true;trigger.setAttribute('aria-expanded','false');setState('reposo')}});
// Keep available actions current after login, role changes, and logout.
const appRoot=document.getElementById('root');if(appRoot)new MutationObserver(()=>{if(!panel.hidden)refresh(true)}).observe(appRoot,{childList:true,subtree:true});
})();
