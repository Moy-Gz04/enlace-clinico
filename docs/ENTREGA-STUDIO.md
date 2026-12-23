# Entrega: Studio (portal de socios, cobros, gimnasio y barbería)

Documento para quien revise este PR (Moy y su Claude). Rama: `feat/studio-portal-socios`. Hecho por Juan con Claude; probado en local, **nunca desplegado ni probado contra producción**.

## Qué trae
Todo cuelga del módulo Studio (`studio.html`, `backend/src/studio*.js`). Hay tres giros: `pilates` (studios de clases), `gimnasio` y `barberia`.

| Pieza | Archivos principales |
|---|---|
| Portal de socios (celular): registro, login, Google, reservas, membresía, perfil | `socio.html`, `assets/socio*.js|css`, `backend/src/portal-socios.js`, `backend/src/google-login.js` |
| Cobro con tarjeta (Mercado Pago, cada studio conecta su token) | `backend/src/studio-cobros.js` |
| Planes con cuota de instalación y catálogo versionado (v11) | `backend/src/studio-planes.js`, `studio-reglas.js` |
| Giro Gimnasio: entradas, membresías, rutinas, «rutina propia» (suscripción cobrada por la plataforma) | `studio-rutinas.js`, `studio-suscripcion.js`, `assets/studio-rutinas.js`, `assets/ejercicios.js` |
| Giro Barbería: citas, barberos, servicios, cobro y bot de WhatsApp | `studio-barberia.js`, `bot-barberia.js`, `assets/studio-barberia.js`, `assets/socio-barberia.js` |
| Simulador de Mercado Pago (solo desarrollo) | `backend/dev/mp-simulado.mjs` |
| Fixture de barbería para pruebas | `backend/dev/setup-barber.mjs` |

Reglas que conviene saber: sin membresía vigente un gimnasio no deja entrar; un negocio solo ve y contrata los planes de su giro (validado en el servidor); los planes Gym y Barber nunca activan reservas de clases; el bot de barbería usa el mismo endpoint y token que el de studios (`POST /api/bot/studio`).

## Qué hacer antes de publicar (checklist para el dueño)
1. **Base de datos:** no hay migraciones manuales. Todo es `CREATE TABLE IF NOT EXISTS` / `docs` (`socio_cuentas`, `portal_intentos`, `bot_studio_conv`). El catálogo de planes se resiembra solo (v11) al arrancar la API.
2. **Variables de entorno en el VPS** (ninguna se sube al repo):
   - `GOOGLE_CLIENT_ID` (opcional): sin ella el botón «Entrar con Google» no aparece. Hay que crear el ID en Google Cloud con el dominio del front como origen autorizado.
   - `PUBLIC_API_URL`: URL pública de la API (`https://assistant.nouve.mx`). Mercado Pago la usa para el aviso de pago (webhook) y el regreso al portal.
   - `MP_TOKEN_PLATAFORMA`: token de Mercado Pago de la plataforma, solo para la suscripción «rutina propia» de gimnasios. Cada studio pega el suyo en Mi studio › Cobros con tarjeta.
   - **NO definir `MP_API` en producción.** Es el desvío al simulador local; si está puesta, los cobros no salen a Mercado Pago y `studio-suscripcion.js` usa un token falso.
   - `CORS_ORIGIN` debe incluir el dominio del front (el portal vive en `/socio`).
   - `SEED_DEMO` no se pone en producción (ver abajo).
3. **Netlify (`netlify.toml`):** se ajustó la CSP y el COOP para el login con Google (`https://accounts.google.com/gsi/` en `script-src`, `style-src`, `connect-src` y `frame-src`; COOP pasa a `same-origin-allow-popups`, como pide Google). Sin esto el botón se bloquea. Revisar con la consola del navegador en el portal real. Netlify sirve `/socio` sin `.html` (las ligas del portal son `/socio?s=<slug>`).
4. **Bot de WhatsApp de barbería/studios:** falta conectar la línea real en n8n (mismo endpoint y token `BOT_TOKEN` que ya usan los studios; cada negocio tiene su «clave de WhatsApp»).
5. **Cuentas demo:** los studios de ejemplo (`ritmo.studio`, `nucleo.pilates`) y las cuentas de `seed.js` tienen contraseñas públicas en el repo. Con este PR `seed.js` solo las usa si `SEED_DEMO=1`; en cualquier otro caso crea contraseñas aleatorias que se imprimen una vez en la consola. Si producción ya tiene esas cuentas con las claves públicas, **rotarlas**.

## Cambios que NO son de Studio y piden ojo
- `backend/src/db.js`: ahora **verifica el certificado SSL** de la base (antes `rejectUnauthorized:false`); solo se omite en base local o con `sslmode=no-verify` en la cadena. Neon usa certificado de CA pública, debería funcionar, pero **no se probó contra la base de producción**. Si la API no conecta tras desplegar, revisar primero la cadena de certificados del servidor; el último recurso es revertir ese archivo mientras se investiga (no dejar la verificación apagada en producción).
- `backend/src/util.js`: `esFecha` ahora exige que el día exista (2026-02-31 ya no pasa).
- `backend/src/seed.js` y `.env.example`: lo de `SEED_DEMO` descrito arriba.

## Cómo probarlo en local
1. `cd backend && npm install`, copia `.env.example` a `.env` con tu propia base de pruebas, pon `SEED_DEMO=1` y `npm run dev`.
2. Para cobros sin dinero real: `node backend/dev/mp-simulado.mjs` y en `.env` `MP_API=http://127.0.0.1:4650` y `PUBLIC_API_URL=http://localhost:4600`. Con eso el token que pegues en «Cobros con tarjeta» da igual.
3. Front: `npx serve -l 5500 .`; panel en `/studio`, portal en `/socio?s=<slug>` (en `studio.html` el admin registra un studio y elige giro y plan).
4. Barbería lista para probar: `cd backend && DEMO_PW=<clave> node --env-file=.env dev/setup-barber.mjs` crea el studio `rv-barber` (recepción `zz.barber.staff`, 2 barberos, 2 servicios, 4 clientes).

## Pruebas que se corrieron (en la laptop de Juan, 2026-12-23)
13 suites sin fallas: lógica de gimnasio (16) y barbería (85), aislamiento entre negocios, API y bot de barbería, bot de socios (16), portal de socios (51), sincronía panel↔portal (10), diseño de gimnasio (71), rutina propia, cobro con tarjeta (31) y tres recorridos en navegador con Playwright: dueño (52), gimnasio (19) y barbería (41), sin errores de JavaScript. Esos scripts tienen rutas de la laptop de Juan (`C:\dev\enlace-local`) y no se incluyen; si los quieres, pídeselos a Juan.

Trampas al probar: el login se limita a 25 intentos por 15 min por IP (en memoria; reiniciar la API lo limpia), y algunas pruebas dejan datos que hay que limpiar antes de repetirlas.

## Pendientes y decisiones abiertas
- **Precios sin confirmar:** los planes Gym (Base $700, Plus $950, Portal $1,200, Completo $1,500) y Barber (Base $500, Plus $750, WhatsApp $900, Portal $1,100) los propuso Claude; Juan los ajusta desde Assistant › Planes. Los studios: Sencillo $500, WhatsApp $750, Portal $950, más instalación.
- Avisos a socios con sesión abierta: diseñados, no construidos.
- Sin días libres ni ausencias por barbero; la devolución de una cita pagada y cancelada se marca a mano.
- `sincronizarPaquete` (studios) tiene un arreglo pendiente de decidir.
- Falta probar el portal en un celular real y con el dominio de producción (Google, CSP, regreso de Mercado Pago).

## Lo que se dejó fuera a propósito
`backend/src/studio-sumara.js` (datos reales de un cliente, repo público), el script `demo:sumara` de `package.json` y el cambio de `assets/config.js` que apunta a la API local por Tailscale.
