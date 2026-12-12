/* Avatar de Assistant: el cuerpo es el contorno EXACTO del logo (vectorizado de
   assets/logo-a-negro.png, 358×368), en cristal plateado, con la cara en el hueco
   del logo, guantes y tenis. Cada parte es un grupo para animarla por separado. */
window.ECM_LOGO_A = "M178 0.99 L154.1 49.33 L148.64 61.33 L146.96 64 L140.67 77.67 L138.97 80.33 L125.67 108.67 L124.94 109.33 L118.67 122.77 L114 131.47 L94.55 172.33 L88 184.81 L51.67 260.6 L49 265.3 L30.01 304.33 L29.72 305.67 L25.01 314.33 L23.73 317.67 L14.98 335 L12.68 340.67 L8.94 347.33 L8.67 348.67 L7.94 349.33 L7.69 350.67 L1.94 362 L0.73 365.33 L0 365.83 L-0.03 367.67 L95.03 367.67 L100 360.11 L106 352.19 L117.21 339.33 L125.33 331.16 L138.14 320 L146 313.99 L166.33 300.91 L188.5 290 L204 283.95 L205.67 283.78 L213.33 280.96 L215.67 280.68 L220.67 278.93 L223.33 278.68 L224.67 277.95 L227 277.7 L228.33 276.97 L231 276.75 L233 275.91 L235.67 275.73 L238.33 274.91 L241.67 274.68 L244 273.9 L247.67 273.74 L250.67 272.94 L255.92 272.67 L259.33 271.91 L265.67 271.63 L266.83 272 L269.67 277.33 L272 282.87 L276.65 291.67 L288 316.06 L313.18 367.67 L356.48 367.67 L356.74 366 L352.61 357.33 L346.98 346.67 L344.74 341.33 L344 340.64 L340.67 333.04 L339.93 332.33 L339.71 331 L337 326.33 L336.71 325 L315.03 281.33 L308.57 267.33 L307 265.87 L245.33 265.21 L220 265.96 L206.33 267.06 L187 269.94 L176.67 271.94 L175 272.71 L172.33 272.94 L161 275.97 L140.33 282.95 L131.14 287 L130.33 287.72 L126.57 289 L113 295.99 L101.33 302.99 L87.24 313 L75.19 323 L64 333.83 L55.67 343.37 L54.88 343.33 L54.94 342.33 L55.67 341.61 L66 319.66 L70.77 310.67 L84 282.46 L90.67 269.48 L101.99 245.33 L102.67 244.65 L111.04 226.33 L126.67 194.67 L129 189.01 L129.7 188.33 L139.02 168.33 L142.68 161.67 L145.95 154 L151.57 143.33 L160 125.33 L160.7 124.67 L163.99 117 L164.67 116.46 L164.99 115 L168.74 108.33 L168.97 107 L172.59 100.33 L177 90.64 L178.33 88.83 L183.73 99 L187.88 108.33 L188.79 109.33 L195.01 123.33 L199.73 132 L199.98 133.33 L201.69 136 L204 141.54 L206.67 146.05 L208.96 151.67 L221.7 177 L222.94 180.33 L223.67 181.02 L226.98 188.67 L231.67 197.33 L232 198.78 L259 254.62 L260.33 254.96 L293.33 254.97 L301.33 254.9 L301.98 254.33 L300.67 250.6 L284 216.86 L282.64 213.33 L258.21 164.33 L253.67 154.14 L239 125.01 L233.69 113.33 L227 100.57 L213.73 72.33 L210 65.67 L206.68 58 L204.99 55.33 L198.67 41.61 L191.96 28.67 L191.72 27.33 L188.92 22.33 L188.82 21.33 L187.9 20.33 L187.67 19.01 L184.95 14.33 L184.7 13 L184 12.33 L183.73 11 L179.67 2.77 L178.67 0.99 Z";
window.ECM_SVG = (uid = "m") => `
<svg class="ecm-svg" viewBox="-62 -8 482 476" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs>
  <linearGradient id="${uid}-plata" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fbfcfd"/><stop offset=".28" stop-color="#d6dce6"/><stop offset=".6" stop-color="#a9b3c4"/><stop offset="1" stop-color="#76819a"/>
  </linearGradient>
  <linearGradient id="${uid}-bisel" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8e99ab"/><stop offset=".5" stop-color="#c7ced9"/><stop offset="1" stop-color="#6c778a"/>
  </linearGradient>
  <linearGradient id="${uid}-placa" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#eef1f5"/><stop offset=".5" stop-color="#fbfcfd"/><stop offset="1" stop-color="#eceff4"/>
  </linearGradient>
  <linearGradient id="${uid}-guante" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f1f3f7"/><stop offset="1" stop-color="#c6cdd9"/>
  </linearGradient>
  <linearGradient id="${uid}-negro" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#4a525f"/><stop offset=".35" stop-color="#151a22"/><stop offset="1" stop-color="#030406"/>
  </linearGradient>
  <radialGradient id="${uid}-ojo" cx=".42" cy=".35" r=".75">
    <stop offset="0" stop-color="#2d3440"/><stop offset=".65" stop-color="#0a0d12"/><stop offset="1" stop-color="#000"/>
  </radialGradient>
  <radialGradient id="${uid}-sombra" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#3b4a66" stop-opacity=".3"/><stop offset="1" stop-color="#3b4a66" stop-opacity="0"/>
  </radialGradient>
  <path id="${uid}-a" d="${window.ECM_LOGO_A}"/>
  <clipPath id="${uid}-clipA"><use href="#${uid}-a"/></clipPath>
</defs>

<ellipse class="ecm-piso" cx="180" cy="452" rx="200" ry="11" fill="url(#${uid}-sombra)"/>

<g class="ecm-cuerpo">
  <!-- brazos (detrás de la letra) -->
  <path d="M74 262 C 54 282 32 282 22 262" fill="none" stroke="url(#${uid}-negro)" stroke-width="18" stroke-linecap="round"/>
  <path d="M250 196 C 300 176 348 204 346 262" fill="none" stroke="url(#${uid}-negro)" stroke-width="18" stroke-linecap="round"/>
  <path d="M276 186 C 306 180 332 196 340 222" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/>

  <!-- piernas -->
  <g stroke="url(#${uid}-negro)" stroke-width="22" stroke-linecap="round"><path d="M58 356 L 57 408"/><path d="M326 356 L 328 408"/></g>
  <g stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".45"><path d="M52 368 L 51 400"/><path d="M321 368 L 322 400"/></g>

  <!-- placa de la cara: se ve por el hueco del logo -->
  <path d="M178 78 L 264 250 L 264 270 L 245 269 L 220 270 L 187 274 L 161 280 L 140 287 L 113 300 L 87 317 L 62 338 L 50 344 Z" fill="url(#${uid}-placa)"/>

  <!-- la A del logo en cristal plateado -->
  <use href="#${uid}-a" fill="url(#${uid}-plata)"/>
  <g clip-path="url(#${uid}-clipA)">
    <use href="#${uid}-a" fill="none" stroke="url(#${uid}-bisel)" stroke-width="16" opacity=".55"/>
    <use href="#${uid}-a" fill="none" stroke="#ffffff" stroke-width="8"/>
    <use href="#${uid}-a" fill="none" stroke="#ffffff" stroke-width="3" transform="translate(-1 -1)"/>
    <path d="M172 18 L 40 300" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
    <path d="M186 18 L 250 150" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>
    <circle cx="70" cy="270" r="3" fill="#fff"/><circle cx="340" cy="330" r="2.5" fill="#fff"/>
  </g>
  <use href="#${uid}-a" fill="none" stroke="#3f4757" stroke-width="1.8" stroke-linejoin="round"/>

  <!-- cara -->
  <g class="ecm-cara">
  <g transform="translate(0 -12)">
    <g class="ecm-cejas" fill="#0b0e13">
      <path d="M140 207 Q 142 201 148 202 Q 166 205 182 220 Q 184 225 179 225 Q 162 216 146 213 Q 139 212 140 207 Z"/>
      <path d="M236 207 Q 234 201 228 202 Q 210 205 194 220 Q 192 225 197 225 Q 214 216 230 213 Q 237 212 236 207 Z"/>
    </g>
    <g class="ecm-ojos">
      <g class="ecm-ojo"><ellipse cx="162" cy="240" rx="14" ry="18" fill="url(#${uid}-ojo)"/><ellipse cx="157" cy="233" rx="5" ry="6" fill="#fff"/><circle cx="167" cy="249" r="2.2" fill="#fff" opacity=".9"/></g>
      <g class="ecm-ojo"><ellipse cx="214" cy="240" rx="14" ry="18" fill="url(#${uid}-ojo)"/><ellipse cx="209" cy="233" rx="5" ry="6" fill="#fff"/><circle cx="219" cy="249" r="2.2" fill="#fff" opacity=".9"/></g>
    </g>
    <g class="ecm-ojos-cerrados" fill="none" stroke="#0b0e13" stroke-width="4.5" stroke-linecap="round">
      <path d="M149 243 Q 162 251 175 243"/><path d="M201 243 Q 214 251 227 243"/>
    </g>
    <path class="ecm-boca" d="M175 270 Q 188 282 201 270" fill="none" stroke="#0b0e13" stroke-width="5" stroke-linecap="round"/>
    <ellipse class="ecm-boca-abierta" cx="188" cy="275" rx="9" ry="7" fill="#0b0e13"/>
  </g>
  </g>

  <!-- guante izquierdo: pulgar arriba -->
  <g class="ecm-pulgar">
    <ellipse cx="22" cy="262" rx="17" ry="11" transform="rotate(-35 22 262)" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="2"/>
    <path d="M-14 228 Q -18 206 -11 194 Q -4 181 8 184 Q 19 188 17 203 L 15 227 Z" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="2"/>
    <path d="M-26 224 Q -34 224 -36 236 Q -38 258 -31 272 Q -22 286 3 285 Q 28 283 33 267 Q 38 249 31 233 Q 27 222 13 222 Z" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="2"/>
    <g fill="none" stroke="#a7afbd" stroke-width="2.2" stroke-linecap="round"><path d="M-34 240 Q -20 235 -5 239"/><path d="M-35 255 Q -20 250 -4 255"/><path d="M-31 270 Q -18 265 -5 270"/></g>
    <path d="M-6 190 Q 2 186 10 190" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
    <path d="M-28 230 Q -20 226 -8 226" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
  </g>

  <!-- guante derecho: puño en la cadera -->
  <g class="ecm-puno">
    <ellipse cx="346" cy="264" rx="17" ry="10" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="2"/>
    <path d="M318 272 Q 306 276 306 292 Q 306 312 326 316 Q 352 322 366 310 Q 376 298 371 282 Q 366 268 350 268 Z" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="2"/>
    <g fill="none" stroke="#a7afbd" stroke-width="2.2" stroke-linecap="round"><path d="M310 287 Q 320 284 330 289"/><path d="M309 300 Q 320 297 330 302"/><path d="M316 312 Q 324 309 334 313"/></g>
    <path d="M320 276 Q 336 271 356 273" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
  </g>

  <!-- tenis -->
  <g class="ecm-tenis">
    ${[[57, 1], [328, -1]].map(([x, s]) => `
    <g transform="translate(${x} 452) scale(${-s * 0.42} 0.42) translate(0 -1150)">
      <path d="M-104 1112 Q -108 1060 -60 1046 Q -30 1010 22 1012 Q 84 1014 104 1060 Q 118 1094 112 1118 Z" fill="url(#${uid}-negro)" stroke="#030406" stroke-width="5"/>
      <path d="M60 1050 Q 104 1066 112 1112 L 92 1116 Q 84 1080 52 1064 Z" fill="#f2f4f8" stroke="#8d96a5" stroke-width="4"/>
      <path d="M-118 1108 L 124 1108 Q 140 1110 138 1128 Q 136 1150 112 1150 L -110 1150 Q -134 1150 -134 1128 Q -134 1108 -118 1108 Z" fill="url(#${uid}-guante)" stroke="#8d96a5" stroke-width="5"/>
      <path d="M-120 1126 L 132 1126" stroke="#c4cbd6" stroke-width="4"/>
      <g fill="#f4f6fa" stroke="#8d96a5" stroke-width="4">
        <rect x="-38" y="1022" width="84" height="20" rx="10" transform="rotate(-8 4 1032)"/>
        <rect x="-48" y="1046" width="92" height="20" rx="10" transform="rotate(-6 -2 1056)"/>
        <rect x="-58" y="1070" width="96" height="20" rx="10" transform="rotate(-4 -10 1080)"/>
      </g>
      <path d="M-80 1060 Q -60 1040 -30 1034" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".55"/>
    </g>`).join("")}
  </g>
</g>
</svg>`;
