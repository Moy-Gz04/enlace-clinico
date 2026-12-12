# Assistant (enlace-clinico): reglas para colaborar

Este archivo es para cualquier persona o Claude que trabaje en el repo. El dueño (Moy-Gz04) es el único que publica.

## Lo que nunca se hace
- **No hacer push a `main`.** Está protegida: todo entra por Pull Request y lo aprueba el dueño.
- **No desplegar.** Nada de `netlify deploy`, deploy hooks de Render ni tocar sus paneles. Publicar lo decide solo el dueño.
- **No usar la base de producción** ni pedir sus claves. Cada colaborador usa su propia base de pruebas.
- **No subir secretos:** `backend/.env` está en `.gitignore`. Usa `backend/.env.example` como guía.

## Cómo se trabaja
1. Actualiza `main`: `git checkout main && git pull`.
2. Crea una rama por cambio: `git checkout -b feat/descripcion-corta` (o `fix/...`).
3. Prueba en local (ver abajo). Haz commits pequeños con mensajes en español que digan qué cambió.
4. Sube tu rama (`git push -u origin feat/...`) y abre un Pull Request hacia `main` usando la plantilla.
5. Si `main` avanzó mientras trabajabas, haz `git pull origin main` en tu rama y resuelve los conflictos antes de pedir revisión.

## Probar en local
- **Backend:** `cd backend && npm install`, copia `.env.example` a `.env` y llena tu propia `DATABASE_URL` (proyecto gratis en https://neon.tech o Postgres local). Luego `npm run dev`. API en http://localhost:4600. Si la base está vacía, crea tablas y datos de prueba solos.
- **Frontend:** desde la raíz del repo, `npx serve -l 5500 .` y abre http://localhost:5500. `assets/config.js` apunta solo al backend local cuando la página corre en `localhost`.
- Usuarios de prueba: los crea `backend/src/seed.js`.

## Estilo del proyecto
Lee [DISENO.md](DISENO.md) antes de cualquier cambio visual. Resumen:
- Marca "Assistant": tema claro (verde #0E8A5F) y oscuro (azul #3B82F6); horas siempre en 12 h AM/PM.
- Las acciones son botones, nunca texto subrayado tipo enlace. Las ventanas no llevan barra deslizante: si algo no cabe, se divide en otra vista o se filtra.
- Los permisos por rol viven en `backend/src/rules.js`. Cualquier cambio de permisos se explica en el PR.
