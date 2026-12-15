/* =====================================================================
   Puente con Menü (menu.nouve.mx): los administradores de Assistant son
   también los administradores de Menü, con el mismo usuario y contraseña.
   - POST /api/menu/login  (servidor de Menü → aquí, con X-Menu-Token)
       valida usuario+contraseña de un admin activo; no emite JWT de Assistant.
   - POST /api/menu/pase   (admin con sesión en Assistant)
       devuelve un pase firmado de 60 s y uso único para entrar a Menü sin
       volver a escribir la contraseña (botón "Ir a Menü").
   - POST /api/auth/menu   (regreso: Menü → Assistant)
       canjea un pase de Menü (a:"assistant", 60 s, uso único) por la sesión
       normal de Assistant del mismo admin.
   Requiere MENU_SSO_SECRET (el mismo valor en Menü). MENU_URL opcional.
   ===================================================================== */
import { createHmac, createHash, timingSafeEqual, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";

const b64 = buf => Buffer.from(buf).toString("base64url");
const igual = (a, b) => { const x = createHash("sha256").update(String(a)).digest(), y = createHash("sha256").update(String(b)).digest(); return timingSafeEqual(x, y); };

export function registrarMenu(app, { auth, soloAdmin, envolver, bitacora, q, firmarToken, publico }) {
  const SECRETO = process.env.MENU_SSO_SECRET;
  const URL_MENU = (process.env.MENU_URL || "https://menu.nouve.mx").replace(/\/+$/, "");
  const apagado = (_req, res) => res.status(503).json({ error: "Menü no está conectado." });
  if (!SECRETO || SECRETO.length < 32) { app.post("/api/menu/login", apagado); app.post("/api/menu/pase", apagado); app.post("/api/auth/menu", apagado); app.get("/api/menu/admins", apagado); return; }

  const HASH_FALSO = bcrypt.hashSync("no-existe-" + randomBytes(8).toString("hex"), 12);
  const fallos = new Map();
  const limite = rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: "Demasiados intentos. Espera unos minutos." } });

  app.post("/api/menu/login", limite, envolver(async (req, res) => {
    if (!igual(req.get("x-menu-token") || "", SECRETO)) return res.status(401).json({ error: "No autorizado" });
    const usuario = String(req.body?.usuario || "").trim().toLowerCase().slice(0, 32), password = String(req.body?.password || "").slice(0, 128);
    if (!usuario || !password) return res.status(400).json({ error: "Datos incompletos" });
    const ip = String(req.get("x-cliente-ip") || "").slice(0, 64) || req.ip, llave = `${ip}|${usuario}`, f = fallos.get(llave);
    if (f?.hasta > Date.now()) return res.status(423).json({ error: "Demasiados intentos. Espera unos minutos." });
    const u = (await q(`SELECT id,usuario,nombre,hash,activo,rol,debe_cambiar FROM usuarios WHERE usuario=$1`, [usuario])).rows[0];
    const ok = await bcrypt.compare(password, u?.hash || HASH_FALSO);
    if (!u || !ok || !u.activo || u.rol !== "admin") {
      const n = (f?.hasta ? 0 : f?.n || 0) + 1;
      if (fallos.size > 5000) fallos.clear();
      fallos.set(llave, n >= 5 ? { n: 0, hasta: Date.now() + 5 * 60000 } : { n, hasta: 0 });
      if (u?.rol === "admin") await bitacora(usuario, "Intento fallido en Menü", n >= 5 ? `Equipo bloqueado 5 min (${ip})` : "");
      return res.status(401).json({ error: "Usuario o contraseña incorrectos" });
    }
    if (u.debe_cambiar) return res.status(403).json({ error: "Primero cambia tu contraseña temporal en Assistant." });
    fallos.delete(llave);
    await bitacora(u.usuario, "Inicio de sesión en Menü");
    res.json({ ok: true, usuario: u.usuario, nombre: u.nombre || u.usuario });
  }));

  app.post("/api/menu/pase", auth, soloAdmin, envolver(async (req, res) => {
    const u = (await q(`SELECT usuario,nombre FROM usuarios WHERE id=$1`, [req.u.id])).rows[0];
    const cuerpo = JSON.stringify({ a: "menu", u: u.usuario, n: u.nombre || u.usuario, exp: Math.floor(Date.now() / 1000) + 60, j: randomBytes(12).toString("hex") });
    const pase = `${b64(cuerpo)}.${b64(createHmac("sha256", SECRETO).update(cuerpo).digest())}`;
    await bitacora(u.usuario, "Pasó a Menü");
    res.json({ url: `${URL_MENU}/admin/sso`, pase });
  }));

  // Perfiles de los administradores (banner, foto, descripción, insignias) para verlos en Menü.
  app.get("/api/menu/admins", limite, envolver(async (req, res) => {
    if (!igual(req.get("x-menu-token") || "", SECRETO)) return res.status(401).json({ error: "No autorizado" });
    const r = await q(`SELECT id,usuario,nombre,bio,foto,banner,insignias,ultimo_acceso,creado FROM usuarios WHERE rol='admin' AND activo ORDER BY creado`);
    res.set("Cache-Control", "no-store");
    res.json({ admins: r.rows.map(u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, bio: u.bio || "", foto: u.foto || null, banner: u.banner || null, insignias: u.insignias || [], ultimoAcceso: u.ultimo_acceso, creado: u.creado })) });
  }));

  const usados = new Map();
  app.post("/api/auth/menu", limite, envolver(async (req, res) => {
    const malo = () => res.status(401).json({ error: "El pase de Menü no es válido o ya venció. Entra con tu usuario." });
    const pase = String(req.body?.pase || "");
    if (pase.length > 2048) return malo();
    const [cuerpo, firma] = pase.split(".");
    if (!cuerpo || !firma || !igual(firma, b64(createHmac("sha256", SECRETO).update(Buffer.from(cuerpo, "base64url")).digest()))) return malo();
    let d; try { d = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")); } catch { return malo(); }
    const ahora = Math.floor(Date.now() / 1000);
    if (d.a !== "assistant" || typeof d.u !== "string" || typeof d.j !== "string" || !Number.isSafeInteger(d.exp) || d.exp < ahora || d.exp > ahora + 120) return malo();
    for (const [j, exp] of usados) if (exp < ahora) usados.delete(j);
    if (usados.has(d.j)) return malo();
    usados.set(d.j, d.exp);
    const u = (await q(`SELECT * FROM usuarios WHERE usuario=$1`, [d.u.toLowerCase()])).rows[0];
    if (!u || !u.activo || u.rol !== "admin") return malo();
    if (u.debe_cambiar) return res.status(403).json({ error: "Primero cambia tu contraseña temporal." });
    await q(`UPDATE usuarios SET ultimo_acceso=now() WHERE id=$1`, [u.id]);
    await bitacora(u.usuario, "Regresó desde Menü");
    res.json({ token: firmarToken(u), usuario: publico(u) });
  }));
}
