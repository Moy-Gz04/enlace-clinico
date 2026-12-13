/* Ticket de cita como imagen PNG, idéntico al de la app (mismo marcado que htmlPase y mismo app.css).
   Se dibuja con Chromium sin ventana (playwright-core) y se recorta al elemento #pase, igual que
   "Descargar PNG" en la app. El QR es el mismo formato firmado (EC1.…) que valida /api/verificar. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { chromium } from "playwright-core";
import { fromYmd } from "./util.js";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = [process.env.TICKET_ASSETS, "/var/www/assistant/assets", path.join(AQUI, "../../assets")].find(p => p && fs.existsSync(path.join(p, "app.css")));
const FUENTES = "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Figtree:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap";

const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const pad = n => String(n).padStart(2, "0");
const h12 = h => { if (!h) return ""; const [H, M] = String(h).split(":").map(Number); return `${((H + 11) % 12) + 1}:${pad(M)} ${H >= 12 ? "PM" : "AM"}`; };
const b64url = t => Buffer.from(t, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function qrTexto(c, x) {
  const datos = { f: c.folio, p: c.paciente?.nombre || "", m: x?.nombre || "", e: x?.especialidad || "", c: x?.consultorio || "", d: c.fecha, h: c.hora, t: c.token };
  return `EC1.${b64url(JSON.stringify(datos))}.${(c.firma || "").slice(0, 16)}`;
}

let css = null, logo = null;
function recursos() {
  if (css === null) {
    css = ASSETS ? fs.readFileSync(path.join(ASSETS, "app.css"), "utf8") : "";
    const lp = ASSETS && path.join(ASSETS, "logo-a-negro.png");
    logo = lp && fs.existsSync(lp) ? "data:image/png;base64," + fs.readFileSync(lp).toString("base64") : "";
  }
  return { css, logo };
}

/* Copia fiel de htmlPase(c) de assets/app.js */
async function htmlPase(c, x) {
  const { logo } = recursos();
  const qr = await QRCode.toDataURL(qrTexto(c, x), { errorCorrectionLevel: "M", margin: 2, width: 480, color: { dark: "#10242A", light: "#FFFFFF" } });
  const fecha = fromYmd(c.fecha).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
  return `<div class="pass" id="pase">
    <div class="pass-main">
      <div class="pass-top"><div class="pass-brand"><img src="${logo}" alt="" class="pass-logo">ASSISTANT</div><span class="pass-status ${esc(c.estado)}">${c.estado === "confirmada" ? "Cita confirmada" : c.estado === "atendida" ? "Atendida" : "Cancelada"}</span></div>
      <div><div class="pass-kind">Paciente</div><div class="pass-patient">${esc(c.paciente?.nombre)}</div></div>
      <div class="pass-grid">
        <div class="pass-big"><span>Fecha</span><b>${esc(fecha)}</b></div>
        <div class="pass-big"><span>Hora</span><b>${esc(h12(c.hora))} h</b></div>
        <div><span>Médico</span><b>${esc(x?.nombre || "Médico")}</b></div>
        <div><span>Especialidad</span><b>${esc(x?.especialidad || "—")}</b></div>
        <div><span>Consultorio</span><b>${esc(x?.consultorio || "—")}</b></div>
        <div><span>Dirección</span><b>${esc(x?.direccion || "—")}</b></div>
        <div><span>Motivo</span><b>${esc(c.paciente?.motivo || "Consulta")}</b></div>
        <div><span>Teléfono del consultorio</span><b>${esc(x?.telefono || "—")}</b></div>
      </div>
      ${c.notas ? `<div class="pass-notes"><span>Notas de recepción</span>${esc(c.notas)}</div>` : ""}
    </div>
    <div class="pass-stub">
      <div class="pass-qr"><img alt="Código QR del ticket ${esc(c.folio)}" src="${qr}"></div>
      <div><div class="pass-folio">${esc(c.folio)}</div><small>Presenta este código en recepción.<br>Ticket único y verificable.</small></div>
      <div class="pass-hash">HMAC ${esc((c.firma || "").slice(0, 16))}</div>
    </div>
  </div>`;
}

let navegador = null;
async function abrirNavegador() {
  if (navegador?.isConnected()) return navegador;
  navegador = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  navegador.on("disconnected", () => { navegador = null; });
  return navegador;
}

/* al apagar el servicio, cerrar Chromium para que el reinicio sea inmediato */
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, async () => { try { await navegador?.close(); } catch {} process.exit(0); });

export async function ticketPng(c, x) {
  const { css } = recursos();
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="${FUENTES}"><style>${css}</style>
    <style>body{margin:0;padding:24px;background:#FFFFFF}</style></head><body>${await htmlPase(c, x)}</body></html>`;
  const b = await abrirNavegador();
  const ctx = await b.newContext({ viewport: { width: 720, height: 900 }, deviceScaleFactor: 3, locale: "es-MX" });
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: "networkidle", timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    return await page.locator("#pase").screenshot({ type: "png", timeout: 10000 });
  } finally { await ctx.close().catch(() => {}); }
}
