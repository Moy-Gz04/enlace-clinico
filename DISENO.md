# Reglas de diseño de Assistant

Estas reglas aplican a cualquier pantalla nueva o cambio visual. Si algo no está aquí, copia cómo lo resuelve una pantalla que ya existe.

## 1. Marca y color
- El nombre visible es **Assistant · Asistentes en línea**. No uses "Enlace Clínico" en pantalla ni nombres internos.
- Hay dos temas y siempre se diseña para los dos:
  - **Claro:** fondo blanco, texto negro, acento **verde #0E8A5F**.
  - **Oscuro:** fondo negro y grises, acento **azul #3B82F6**.
- Usa siempre las variables (`var(--accent)`, `var(--ink)`, `var(--ink-2)`, `var(--surface)`, `var(--line)`, `var(--bad)`…), nunca colores fijos. Así el elemento cambia solo con el tema.
- Rojo (`--bad`) solo para acciones peligrosas o errores: eliminar, pausar, anular, cerrar sesión.
- Los tickets y comprobantes se ven **siempre claros, como papel**, aunque la app esté en tema oscuro.

## 2. Letra y datos
- Títulos: Bricolage Grotesque. Texto: Figtree. Folios y claves: JetBrains Mono (`.mono`); números y montos con `.num`.
- **Horas siempre en 12 h con AM/PM** (usa `h12()`). Fechas legibles en español ("sábado, 12 de diciembre de 2026" o "12 dic").
- Dinero con `dinero()`, por ejemplo $1,490.

## 3. Menos texto
- **Sin textos de ayuda** debajo de los títulos ni frases que expliquen lo obvio. El título y los botones deben bastar.
- Solo se escribe texto cuando evita un error: consecuencias de una acción peligrosa, un dato que falta, un mensaje de error.

## 4. Botones y acciones
- **Toda acción es un botón**, nunca texto subrayado tipo enlace.
- En formularios, los botones van **juntos** a la derecha, en este orden: **Atrás · (Eliminar) · Guardar**. Se dice "Atrás", no "Cancelar".
- El botón principal (verde o azul según el tema) es uno por pantalla o ventana.

## 5. Ventanas
- **Sin barra deslizante en PC y tablet.** Si no cabe: reacomoda en columnas, divide en otra ventana o filtra/pagina (por ejemplo, el historial de pagos muestra 4 por página). En celular sí se permite desplazar dentro de la ventana.
- Revisa siempre a **~700 px de alto** (1366×700 en PC y ~400×700 en celular).
- Las ventanas con datos capturados se abren con `capa(html, {fijo:true})`: **no se cierran al tocar fuera**. Si hay cambios sin guardar, preguntan antes de salir.
- Las confirmaciones se abren **encima** del formulario con `confirmarSeguro()`, sin perder lo capturado:
  - **Guardar cambios:** muestra qué datos cambian, con "Estoy seguro" y "Cancelar".
  - **Eliminar:** pide escribir **ELIMINAR** exacto.
  - **Anular o pausar:** pide un motivo obligatorio.
- Las ventanas de un solo mensaje (como Cerrar sesión) son tarjetas **verticales**: ícono arriba, título y texto centrados, botones a lo ancho uno debajo del otro.

## 6. Estructura de pantalla
- **Sin barra superior.** La campana y el cambio de tema flotan arriba a la derecha y siguen visibles al desplazarte.
- **Campana:** solo el ícono, sin círculo.
  - Encendida: brillo en el contorno con el color del tema y vibración.
  - Apagada: campana tachada, sin brillo.
- **Cambio de tema:** siempre el interruptor con sol y luna.
- **Celular:** barra inferior con 4 accesos y "Más" para el resto.
- **Login:**
  - Cabe sin desplazarse en cualquier pantalla.
  - En PC, el teléfono de ayuda va arriba a la derecha; en celular, dentro de la ventana.
  - Lo legal va en el botón ⓘ de la esquina inferior izquierda.

## 7. Celular
- La página **no se mueve de lado ni hace zoom**. Nada puede ser más ancho que la pantalla: si una fila tiene varios botones, los botones bajan a su propia línea.
- Los campos de texto van en **16 px** como mínimo, para que el iPhone no haga zoom al tocarlos.

## 8. Movimiento y accesibilidad
- Animaciones cortas y con propósito: confirmar una acción, mostrar un estado. Sin decoración.
- Respeta `prefers-reduced-motion` (sin animación si el usuario lo pide).
- Cada botón de solo ícono lleva `aria-label`. Las ventanas usan `role="dialog"` o `role="alertdialog"` con su título.
- Mientras algo carga se usa el cargador médico (`cargaMedica()`), no texto.

## 9. Código de estilos
- Los estilos nuevos van en `assets/ajustes.css` (se carga al final). No edites las hojas viejas para cambios puntuales.
- Al cambiar CSS o JS, sube la versión en `index.html` (`?v=`), porque si no el navegador muestra la versión anterior.
