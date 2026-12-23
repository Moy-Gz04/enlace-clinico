/* Mercado Pago SIMULADO, solo para probar el cobro de paquetes en local (no cobra nada, no es real).
   Imita lo mínimo que usa studio-cobros.js: /users/me, /checkout/preferences y /v1/payments/:id,
   más una página de «pago» con botones para aprobar o rechazar.
   Uso:   node backend/dev/mp-simulado.mjs
   Y en backend/.env:   MP_API=http://127.0.0.1:4650   (quítalo cuando conectes un token real)
   MP_SIM_PUBLICO es la liga con la que el celular abre la página de pago (por defecto http://localhost:4650; para probar desde el celular
   pon aquí la liga https por la que lo publiques, por ejemplo con Tailscale Serve). */
import http from "node:http";

const PUERTO = Number(process.env.MP_SIM_PUERTO || 4650);
const PUBLICO = (process.env.MP_SIM_PUBLICO || `http://localhost:${PUERTO}`).replace(/\/$/, "");
const prefs = new Map(), pagos = new Map();
let siguiente = 9100000001;

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const leer = req => new Promise(r => { let s = ""; req.on("data", c => s += c); req.on("end", () => { try { r(JSON.parse(s || "{}")); } catch { r({}); } }); });
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "GET" && u.pathname === "/users/me") return json(res, 200, { id: 1, nickname: "SUMARA_PRUEBA (simulado)" });
  if (req.method === "POST" && u.pathname === "/checkout/preferences") {
    const b = await leer(req), id = "pref-" + Math.random().toString(36).slice(2, 10);
    prefs.set(id, b);
    const url = `${PUBLICO}/pagar/${id}`;
    return json(res, 201, { id, init_point: url, sandbox_init_point: url });
  }
  const m = u.pathname.match(/^\/v1\/payments\/(\d+)$/);
  if (req.method === "GET" && m) { const p = pagos.get(m[1]); return p ? json(res, 200, p) : json(res, 404, { message: "Pago no encontrado" }); }

  const pg = u.pathname.match(/^\/pagar\/([\w-]+)$/);
  if (req.method === "GET" && pg) {
    const b = prefs.get(pg[1]); if (!b) { res.writeHead(404); return res.end("Preferencia no encontrada"); }
    const it = b.items?.[0] || {};
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pago simulado</title>
<body style="font-family:system-ui;max-width:420px;margin:40px auto;padding:0 16px">
<p style="background:#fff3cd;padding:10px;border-radius:8px">Mercado Pago <b>SIMULADO</b>: no se cobra nada.</p>
<h2>${esc(it.title || "Pago")}</h2><p style="font-size:30px;margin:6px 0"><b>$${esc(it.unit_price)}</b> MXN</p>
<p>Cuenta: ${esc(b.payer?.email || "")}</p>
<form method="post" action="/pagar/${esc(pg[1])}/aprobar"><button style="width:100%;padding:14px;font-size:16px;margin:6px 0;background:#009ee3;color:#fff;border:0;border-radius:8px">Pagar con tarjeta de prueba</button></form>
<form method="post" action="/pagar/${esc(pg[1])}/rechazar"><button style="width:100%;padding:14px;font-size:16px;margin:6px 0;border:1px solid #999;background:#fff;border-radius:8px">Rechazar el pago</button></form></body>`);
  }
  const ac = u.pathname.match(/^\/pagar\/([\w-]+)\/(aprobar|rechazar)$/);
  if (req.method === "POST" && ac) {
    const b = prefs.get(ac[1]); if (!b) { res.writeHead(404); return res.end("Preferencia no encontrada"); }
    const ok = ac[2] === "aprobar", id = String(siguiente++);
    pagos.set(id, { id: Number(id), status: ok ? "approved" : "rejected", external_reference: b.external_reference, transaction_amount: Number(b.items?.[0]?.unit_price || 0), currency_id: "MXN" });
    // aviso automático (webhook), como haría Mercado Pago: así se acredita aunque el socio cierre la pestaña
    if (ok && b.notification_url) fetch(b.notification_url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "payment", data: { id } }) }).then(r => console.log("webhook", b.notification_url, r.status)).catch(e => console.log("webhook falló:", e.message));
    const volver = new URL(ok ? b.back_urls.success : b.back_urls.failure);
    volver.searchParams.set("payment_id", id); volver.searchParams.set("collection_id", id); volver.searchParams.set("status", ok ? "approved" : "rejected");
    console.log(ok ? "aprobado" : "rechazado", id, b.external_reference);
    res.writeHead(303, { Location: volver.href }); return res.end();
  }
  res.writeHead(404); res.end("no");
}).listen(PUERTO, "127.0.0.1", () => console.log(`Mercado Pago simulado en 127.0.0.1:${PUERTO} (público: ${PUBLICO})`));
