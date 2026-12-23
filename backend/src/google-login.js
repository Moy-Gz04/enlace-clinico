/* Inicio de sesión con Google para el portal de socios.
   El navegador le entrega a la página un «credential» (un JWT firmado por Google). Aquí se comprueba
   la firma contra las llaves públicas de Google, que el token viene para NUESTRO cliente
   (GOOGLE_CLIENT_ID) y que el correo está verificado. Sin GOOGLE_CLIENT_ID el botón no se muestra
   y este módulo rechaza todo, así que dejarlo sin configurar es seguro.
   Se puede poner más de un cliente separándolos con comas. */
import jwt from "jsonwebtoken";
import { createPublicKey } from "node:crypto";
import { Rechazo } from "./rules.js";

const URL_LLAVES = process.env.GOOGLE_JWKS_URL || "https://www.googleapis.com/oauth2/v3/certs";   // la variable solo la usan las pruebas
const EMISORES = ["accounts.google.com", "https://accounts.google.com"];

export const clientesGoogle = () => String(process.env.GOOGLE_CLIENT_ID || "").split(",").map(s => s.trim()).filter(Boolean);
/* Lo que la página necesita para dibujar el botón (el ID de cliente es público por diseño) */
export const clienteGooglePublico = () => clientesGoogle()[0] || null;

let cache = { hasta: 0, jwks: [] };
async function llavesDeGoogle() {
  if (cache.hasta > Date.now()) return cache.jwks;
  const r = await fetch(URL_LLAVES, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Google respondió ${r.status} al pedir sus llaves`);
  const { keys } = await r.json();
  const edad = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") || "")?.[1]) || 3600;
  cache = { jwks: keys || [], hasta: Date.now() + Math.min(edad, 86400) * 1000 };
  return cache.jwks;
}

/* Devuelve { sub, email, nombre }. `obtenerLlaves` existe para poder probar sin internet. */
export async function verificarGoogle(credential, { obtenerLlaves = llavesDeGoogle } = {}) {
  const ids = clientesGoogle();
  if (!ids.length) throw new Rechazo("El inicio de sesión con Google todavía no está activado.", 503);
  const bruto = String(credential || "");
  const cab = bruto.length < 4096 ? jwt.decode(bruto, { complete: true })?.header : null;
  if (!cab?.kid) throw new Rechazo("No se pudo verificar tu cuenta de Google. Intenta de nuevo.", 401);
  let jwk = (await obtenerLlaves()).find(k => k.kid === cab.kid);
  if (!jwk) { cache.hasta = 0; jwk = (await obtenerLlaves()).find(k => k.kid === cab.kid); }   // Google rota sus llaves
  if (!jwk) throw new Rechazo("No se pudo verificar tu cuenta de Google. Intenta de nuevo.", 401);
  let p;
  try { p = jwt.verify(bruto, createPublicKey({ key: jwk, format: "jwk" }), { algorithms: ["RS256"], audience: ids, issuer: EMISORES }); }
  catch { throw new Rechazo("No se pudo verificar tu cuenta de Google. Intenta de nuevo.", 401); }
  if (!p.sub || !p.email || p.email_verified !== true) throw new Rechazo("Tu cuenta de Google no tiene el correo verificado.", 401);
  return { sub: String(p.sub), email: String(p.email).toLowerCase(), nombre: String(p.name || "") };
}
