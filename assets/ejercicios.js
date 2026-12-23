/* Biblioteca de ejercicios del gimnasio (portal y panel).
   - window.MUSCULOS      { clave: «Etiqueta» } (las mismas claves que valida el servidor)
   - window.BIBLIOTECA    [{ n, m, s, r:[mín,máx], inc, b?, u? }]  n = nombre, m = músculo, s = series, r = rango de reps,
                          inc = kilos que sube al completar todas las series, b = básico (pesado), u = «s» si se mide en segundos
   - window.EJERCICIOS_LISTA  solo los nombres (para sugerir al escribir)
   Sirve para sustituir un ejercicio por otro del mismo músculo, armar un día libre y completar el editor de rutinas.
   El campo del ejercicio sigue siendo libre: nada obliga a usar la biblioteca. */
(() => {
  "use strict";
  window.MUSCULOS = { pecho: "Pecho", espalda: "Espalda", hombro: "Hombro", posterior: "Deltoide posterior", biceps: "Bíceps", triceps: "Tríceps",
    cuadriceps: "Cuádriceps", femoral: "Femoral", gluteo: "Glúteo", abductor: "Abductores", pantorrilla: "Pantorrilla", abdomen: "Abdomen" };
  const L = `pecho|Press de banca con barra|3|6-10|2.5|b
pecho|Press plano con mancuernas|3|8-12|2|b
pecho|Press inclinado con mancuernas|3|8-12|2|b
pecho|Press inclinado en Smith|3|8-10|2.5|b
pecho|Press de pecho en máquina|3|10-12|2.5
pecho|Fondos en paralelas inclinado al frente|3|8-12|2.5|b
pecho|Aperturas con mancuernas|3|12-15|1
pecho|Cruce de poleas de arriba hacia abajo|3|12-15|2.5
pecho|Pec deck|3|12-15|2.5
pecho|Lagartijas|3|10-15|0
espalda|Dominadas|3|6-10|2.5|b
espalda|Dominadas asistidas en máquina|3|8-12|2.5
espalda|Jalón al pecho|3|8-12|2.5
espalda|Jalón al pecho agarre cerrado|3|8-12|2.5
espalda|Remo con barra|3|8-10|2.5|b
espalda|Remo con mancuerna a una mano|3|10-12|2
espalda|Remo sentado en polea baja|3|10-12|2.5
espalda|Remo con pecho apoyado|3|8-12|2.5|b
espalda|Remo en máquina|3|10-12|2.5
espalda|Pullover con mancuerna|3|12-15|2
espalda|Peso muerto convencional|3|5-8|5|b
hombro|Press militar con barra|3|6-10|2.5|b
hombro|Press militar con mancuernas|3|8-12|2|b
hombro|Press de hombro en máquina|3|8-12|2.5
hombro|Elevaciones laterales con mancuernas|3|12-15|1
hombro|Elevaciones laterales en máquina|3|12-15|2.5
hombro|Press Arnold|3|8-12|2
hombro|Elevación frontal en polea|2|12-15|1.25
hombro|Encogimientos de hombros|3|10-15|2.5
posterior|Pájaros con mancuernas|3|15-20|1
posterior|Peck deck invertido|3|15-20|2.5
posterior|Cruce de poleas inverso|3|15-20|1.25
posterior|Face pull|3|15-20|2.5
biceps|Curl con barra EZ|3|8-12|2.5
biceps|Curl con barra recta|3|8-12|2.5
biceps|Curl alterno con mancuernas|3|8-12|1
biceps|Curl martillo|3|10-12|1
biceps|Curl en banco predicador|3|8-12|2.5
biceps|Curl en polea baja|3|10-12|2.5
biceps|Curl concentrado|2|10-12|1
triceps|Press francés con barra EZ|3|8-12|2.5
triceps|Tríceps en polea con barra|3|10-12|2.5
triceps|Tríceps en polea con cuerda|3|10-12|2.5
triceps|Press cerrado con barra|3|6-10|2.5|b
triceps|Fondos en máquina o banco|3|10-15|2.5
triceps|Extensión de tríceps a una mano en polea|3|10-12|1.25
triceps|Patada de tríceps|3|12-15|1
cuadriceps|Sentadilla con barra|3|6-10|2.5|b
cuadriceps|Sentadilla hack|3|8-12|5|b
cuadriceps|Prensa de piernas|3|10-12|5|b
cuadriceps|Sentadilla búlgara|3|8-12|2|b
cuadriceps|Extensión de cuádriceps|3|12-15|2.5
cuadriceps|Zancadas con mancuernas|3|10-12|2
femoral|Curl femoral acostado|3|10-12|2.5
femoral|Curl femoral sentado|3|10-12|2.5
femoral|Peso muerto rumano con barra|3|8-10|2.5|b
femoral|Peso muerto rumano con mancuernas|3|8-10|2|b
femoral|Buenos días con barra|3|8-12|2.5
femoral|Curl nórdico|3|5-8|0
gluteo|Hip thrust con barra|3|8-12|5|b
gluteo|Hip thrust en Smith|3|8-12|5|b
gluteo|Puente de glúteo|3|10-12|5
gluteo|Patada de glúteo en polea|3|12-15|1.25
gluteo|Patada de glúteo en máquina|3|12-15|2.5
gluteo|Step-up alto con mancuernas|3|8-10|2
gluteo|Zancadas caminando|3|10-12|2
gluteo|Hiperextensiones|3|10-15|2.5
abductor|Abducción de cadera en máquina|3|15-20|2.5
abductor|Abducción de cadera en polea|3|15-20|1.25
abductor|Caminata lateral con banda|3|15-20|0
pantorrilla|Elevación de talones de pie|4|10-15|5
pantorrilla|Elevación de talones sentado|3|12-15|2.5
abdomen|Crunch abdominal|3|12-20|0
abdomen|Elevación de piernas colgado|3|10-15|0
abdomen|Elevación de rodillas en paralelas|3|12-15|0
abdomen|Rueda abdominal|3|8-12|0
abdomen|Crunch en máquina|3|12-15|2.5
abdomen|Press Pallof|3|10-12|1.25
abdomen|Plancha|3|30-45|0|s
abdomen|Plancha lateral|3|30-45|0|s`;
  window.BIBLIOTECA = L.split("\n").map(l => { const [m, n, s, r, inc, f] = l.split("|"), e = { n, m, s: +s, r: r.split("-").map(Number), inc: +inc };
    if (f === "b") e.b = true; if (f === "s") e.u = "s"; return e; });
  window.EJERCICIOS_LISTA = window.BIBLIOTECA.map(e => e.n);
})();
