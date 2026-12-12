/* Avatar de Assistant dibujado en vectores: la A de la marca en cristal plateado,
   con cara, guantes y tenis. Cada parte es un grupo para animarla por separado. */
window.ECM_SVG = (uid = "m") => `
<svg class="ecm-svg" viewBox="140 10 1030 1170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs>
  <linearGradient id="${uid}-plata" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#eef1f6"/>
    <stop offset=".7" stop-color="#cdd4df"/><stop offset="1" stop-color="#a3adbd"/>
  </linearGradient>
  <linearGradient id="${uid}-bisel" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8e99ab"/><stop offset=".5" stop-color="#c2cad6"/><stop offset="1" stop-color="#6f7a8d"/>
  </linearGradient>
  <linearGradient id="${uid}-placa" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e3e8ef"/><stop offset=".55" stop-color="#f6f8fb"/><stop offset="1" stop-color="#e6eaf0"/>
  </linearGradient>
  <linearGradient id="${uid}-brillo" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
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
    <stop offset="0" stop-color="#3b4a66" stop-opacity=".28"/><stop offset="1" stop-color="#3b4a66" stop-opacity="0"/>
  </radialGradient>
  <!-- la A de la marca: triángulo con la curva que forma el arco entre las piernas -->
  <path id="${uid}-a" d="M603 52 Q632 12 661 52 L1093 884 Q1105 912 1074 914 L952 914 Q930 914 924 893 L872 700
    C 742 694 545 742 404 866 Q 386 884 376 900 Q 366 914 344 914 L232 914 Q 200 912 213 884 Z"/>
  <!-- placa de la cara: el hueco triangular del logo, cerrado abajo por la curva -->
  <path id="${uid}-p" d="M655 238 L 866 642 C 740 632 560 650 432 702 Z"/>
  <linearGradient id="${uid}-tono" x1="0" y1="0" x2="1" y2=".6"><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#d3d9e3"/></linearGradient>
  <clipPath id="${uid}-clipA"><use href="#${uid}-a"/></clipPath>
  <filter id="${uid}-suave" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3"/></filter>
</defs>

<ellipse class="ecm-piso" cx="655" cy="1160" rx="430" ry="24" fill="url(#${uid}-sombra)"/>

<g class="ecm-cuerpo">
  <!-- brazos (detrás de la letra) -->
  <path class="ecm-brazo-i" d="M430 610 C 380 640 320 650 300 610" fill="none" stroke="url(#${uid}-negro)" stroke-width="50" stroke-linecap="round"/>
  <path class="ecm-brazo-d" d="M846 486 C 960 436 1056 504 1052 664" fill="none" stroke="url(#${uid}-negro)" stroke-width="50" stroke-linecap="round"/>
  <path d="M900 462 C 980 446 1034 490 1044 560" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".5"/>

  <!-- piernas -->
  <g stroke="url(#${uid}-negro)" stroke-width="58" stroke-linecap="round">
    <path d="M392 900 L 388 1030"/><path d="M906 900 L 910 1030"/>
  </g>
  <g stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".45"><path d="M380 925 L 377 1010"/><path d="M896 925 L 898 1010"/></g>

  <!-- letra: cuerpo de cristal plateado -->
  <use href="#${uid}-a" fill="url(#${uid}-plata)"/>
  <g clip-path="url(#${uid}-clipA)">
    <!-- grosor del cristal: banda oscura interior y canto brillante -->
    <use href="#${uid}-a" fill="none" stroke="url(#${uid}-bisel)" stroke-width="66" opacity=".7"/>
    <use href="#${uid}-a" fill="none" stroke="#ffffff" stroke-width="34"/>
    <use href="#${uid}-a" fill="none" stroke="#ffffff" stroke-width="12" transform="translate(-3 -3)" opacity=".9"/>
    <!-- placa de la cara, hundida -->
    <use href="#${uid}-p" fill="url(#${uid}-placa)"/>
    <use href="#${uid}-p" fill="none" stroke="#3b4250" stroke-width="10" stroke-linejoin="round" transform="translate(-4 -5)" opacity=".92"/>
    <use href="#${uid}-p" fill="none" stroke="#ffffff" stroke-width="7" stroke-linejoin="round" transform="translate(4 5)"/>
    <!-- travesaño curvo de la marca: canto brillante y sombra -->
    <path d="M415 726 C 560 668 742 652 872 660 L 1000 660" fill="none" stroke="#ffffff" stroke-width="22" stroke-linecap="round"/>
    <path d="M420 700 C 560 648 740 634 870 640 L 980 640" fill="none" stroke="#5d6676" stroke-width="5" stroke-linecap="round" opacity=".7"/>
    <path d="M404 866 C 545 742 742 694 872 700" fill="none" stroke="#5d6676" stroke-width="8" opacity=".55" filter="url(#${uid}-suave)"/>
    <!-- destellos del cristal -->
    <path d="M598 80 L 300 700" stroke="url(#${uid}-brillo)" stroke-width="18" stroke-linecap="round"/>
    <path d="M668 84 L 820 372" stroke="#fff" stroke-width="12" stroke-linecap="round"/>
    <path d="M300 860 L 390 860" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".8"/>
    <circle cx="470" cy="390" r="10" fill="#fff"/><circle cx="1000" cy="770" r="7" fill="#fff" opacity=".9"/>
  </g>
  <use href="#${uid}-a" fill="url(#${uid}-tono)" style="mix-blend-mode:multiply"/>
  <use href="#${uid}-a" fill="none" stroke="#475061" stroke-width="4.5" stroke-linejoin="round"/>

  <!-- cara -->
  <g class="ecm-cara">
    <g class="ecm-cejas" fill="#0b0e13">
      <path d="M486 432 Q 492 418 508 420 Q 556 428 600 464 Q 606 476 594 478 Q 548 456 500 448 Q 484 446 486 432 Z"/>
      <path d="M814 432 Q 808 418 792 420 Q 744 428 700 464 Q 694 476 706 478 Q 752 456 800 448 Q 816 446 814 432 Z"/>
    </g>
    <g class="ecm-ojos">
      <g class="ecm-ojo"><ellipse cx="551" cy="506" rx="44" ry="54" fill="url(#${uid}-ojo)"/><ellipse cx="536" cy="484" rx="16" ry="18" fill="#fff"/><circle cx="567" cy="532" r="7" fill="#fff" opacity=".9"/></g>
      <g class="ecm-ojo"><ellipse cx="749" cy="506" rx="44" ry="54" fill="url(#${uid}-ojo)"/><ellipse cx="734" cy="484" rx="16" ry="18" fill="#fff"/><circle cx="765" cy="532" r="7" fill="#fff" opacity=".9"/></g>
    </g>
    <g class="ecm-ojos-cerrados" fill="none" stroke="#0b0e13" stroke-width="13" stroke-linecap="round">
      <path d="M512 512 Q 551 538 590 512"/><path d="M710 512 Q 749 538 788 512"/>
    </g>
    <path class="ecm-boca" d="M606 574 Q 650 612 694 574" fill="none" stroke="#0b0e13" stroke-width="14" stroke-linecap="round"/>
    <ellipse class="ecm-boca-abierta" cx="650" cy="588" rx="28" ry="20" fill="#0b0e13"/>
  </g>

  <!-- guante izquierdo: pulgar arriba -->
  <g class="ecm-pulgar">
    <ellipse cx="318" cy="624" rx="50" ry="32" transform="rotate(-35 318 624)" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="5"/>
    <path d="M222 474 Q 214 414 230 386 Q 250 352 280 360 Q 310 370 306 410 L 302 470 Z" transform="rotate(-6 266 415)" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="5"/>
    <path d="M190 470 Q 170 470 166 500 Q 160 560 178 600 Q 200 640 262 638 Q 330 634 344 590 Q 356 540 340 492 Q 330 460 296 458 Z" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="5"/>
    <g fill="none" stroke="#a7afbd" stroke-width="6" stroke-linecap="round">
      <path d="M172 512 Q 210 500 250 510"/><path d="M168 552 Q 210 540 254 552"/><path d="M178 592 Q 214 582 252 592"/>
    </g>
    <path d="M246 376 Q 264 364 284 372" stroke="#fff" stroke-width="10" stroke-linecap="round" fill="none"/>
    <path d="M186 484 Q 200 472 230 470" stroke="#fff" stroke-width="10" stroke-linecap="round" fill="none"/>
  </g>

  <!-- guante derecho: puño en la cadera -->
  <g class="ecm-puno">
    <ellipse cx="1062" cy="664" rx="48" ry="28" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="5"/>
    <path d="M990 690 Q 960 700 960 742 Q 960 796 1012 808 Q 1080 822 1118 792 Q 1146 760 1132 716 Q 1120 682 1080 680 Z" fill="url(#${uid}-guante)" stroke="#97a0af" stroke-width="5"/>
    <g fill="none" stroke="#a7afbd" stroke-width="6" stroke-linecap="round">
      <path d="M970 730 Q 996 724 1020 736"/><path d="M966 766 Q 994 760 1020 772"/><path d="M984 798 Q 1006 792 1030 802"/>
    </g>
    <path d="M992 702 Q 1030 690 1084 694" stroke="#fff" stroke-width="10" stroke-linecap="round" fill="none"/>
  </g>

  <!-- tenis -->
  <g class="ecm-tenis">
    ${[[388, 1], [910, -1]].map(([x, s]) => `
    <g transform="translate(${x} 1150) scale(${-s * 1.22} 1.22) translate(0 -1150)">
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
