/* MiniAssistant: clon de la mascota almohada (MiniSEBISO) vestido de doctor.
   Cuerpo squircle con ojos que siguen el cursor, bata, pijama quirúrgico del
   color del tema, estetoscopio, espejo frontal y la A de la marca en la esquina. */
window.MIA_HTML = () => `
<div class="mia" aria-hidden="true">
  <div class="mia-cuerpo">
    <span class="mia-ojo-mov izq"><span class="mia-ojo"></span></span>
    <span class="mia-ojo-mov der"><span class="mia-ojo"></span></span>
    <svg class="mia-ropa" viewBox="0 0 110 100" focusable="false">
      <defs>
        <linearGradient id="mia-bata" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3e9f1"/></linearGradient>
        <radialGradient id="mia-metal" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#b8c2d0"/><stop offset="1" stop-color="#6d7889"/></radialGradient>
      </defs>
      <!-- bata -->
      <path d="M-2 66 Q 18 61 35 63 L 55 93 L 75 63 Q 92 61 112 66 L 112 102 L -2 102 Z" fill="url(#mia-bata)" stroke="#bcc7d5" stroke-width=".9"/>
      <!-- pijama quirúrgico (color del tema) -->
      <path class="mia-pijama" d="M39 63 L 55 87 L 71 63 Q 55 67 39 63 Z"/>
      <!-- solapas -->
      <g fill="none" stroke="#b3bfce" stroke-width="1.1" stroke-linejoin="round">
        <path d="M35 63 L 46 80 L 41 83 L 55 99"/><path d="M75 63 L 64 80 L 69 83 L 55 99"/>
      </g>
      <!-- bolsillo con pluma -->
      <path class="mia-pluma" d="M19 75 L 19 83" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="13" y="80" width="15" height="10" rx="1.6" fill="#f6f8fb" stroke="#b3bfce" stroke-width=".9"/>
      <!-- insignia con cruz -->
      <circle cx="88" cy="78" r="5.2" fill="#fff" stroke="#b3bfce" stroke-width=".9"/>
      <path d="M88 75 V81 M85 78 H91" stroke="#e5484d" stroke-width="2" stroke-linecap="round"/>
      <!-- estetoscopio -->
      <g fill="none" stroke="#252b35" stroke-width="2.2" stroke-linecap="round">
        <path d="M37 64 C 33 75 38 83 48 85"/><path d="M73 64 C 77 75 72 82 63 84"/>
        <path d="M48 85 C 53 87 59 87 63 84"/><path d="M57 86 C 58 93 68 96 73 90"/>
      </g>
      <circle cx="75" cy="88" r="4.4" fill="url(#mia-metal)" stroke="#4a5363" stroke-width=".9"/>
      <circle cx="75" cy="88" r="1.6" fill="#8a95a6"/>
    </svg>
  </div>
  <img class="mia-logo" src="assets/logo-a-negro.png" alt="">
  <svg class="mia-espejo" viewBox="0 0 100 100" focusable="false">
    <defs><radialGradient id="mia-espejo-g" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#cfd7e2"/><stop offset="1" stop-color="#7e8a9c"/></radialGradient></defs>
    <path d="M2 78 Q 40 64 70 60" fill="none" stroke="#2b313b" stroke-width="9" stroke-linecap="round"/>
    <circle cx="66" cy="48" r="30" fill="url(#mia-espejo-g)" stroke="#3b4350" stroke-width="5"/>
    <circle cx="66" cy="48" r="7" fill="#3b4350"/>
    <path d="M50 34 Q 58 26 70 26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
  </svg>
</div>`;
