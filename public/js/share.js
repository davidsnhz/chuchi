// Tarjeta en imagen para mandar por WhatsApp, Instagram…

import { total, formatDay } from "./logic.js";
import { maki, nombre } from "./art.js";

const W = 1080;
const H = 1350;
const INK = "#17362C";
const SALMON = "#FF7A45";
const YEMA = "#FFC524";
const FONT = '"Chuchi Texto", system-ui, sans-serif';
const DISPLAY = '"Chuchi Display", "Chuchi Texto", system-ui, sans-serif';

function loadSvg(svg) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

// Reduce la letra hasta que quepa; si ni así, recorta
function drawFit(ctx, text, y, size, weight) {
  const max = W - 200;
  for (; size > 30; size -= 4) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= max) break;
  }
  ctx.fillText(text, W / 2, y, max);
}

export async function makeCard({ key, today, day, isRecord }) {
  try {
    await Promise.all(['100px "Chuchi Display"', '500 40px "Chuchi Texto"', '700 40px "Chuchi Texto"'].map((f) => document.fonts.load(f)));
  } catch {
    /* se dibuja con la fuente del sistema */
  }
  const [mascot, logo] = await Promise.all([
    loadSvg(maki(isRecord ? "record" : "lleno", 560)),
    loadSvg(nombre(INK).replace("<svg", '<svg width="1679" height="422"'))
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = SALMON;
  ctx.fillRect(0, 0, W, H);
  // Doble filete de etiqueta
  ctx.strokeStyle = INK;
  for (const [m, w] of [[34, 6], [48, 2]]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(m, m, W - m * 2, H - m * 2, 60 - m / 2);
    else ctx.rect(m, m, W - m * 2, H - m * 2);
    ctx.stroke();
  }
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";

  if (logo) ctx.drawImage(logo, 92, 92, 239, 60);
  ctx.textAlign = "right";
  ctx.font = `500 40px ${FONT}`;
  ctx.fillText(formatDay(key, today, { year: true }), W - 92, 140);

  ctx.textAlign = "center";
  const n = total(day);
  ctx.font = `400px ${DISPLAY}`;
  ctx.fillText(String(n), W / 2, 540);
  ctx.font = `56px ${DISPLAY}`;
  ctx.fillText(n === 1 ? "pieza de sushi" : "piezas de sushi", W / 2, 632);

  if (mascot) ctx.drawImage(mascot, W / 2 - 215, 690, 430, 430);

  if (isRecord) {
    ctx.save();
    ctx.translate(W / 2 + 190, 752);
    ctx.rotate(0.14);
    ctx.font = `50px ${DISPLAY}`;
    const w = ctx.measureText("Récord").width + 64;
    ctx.fillStyle = YEMA;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w / 2, -44, w, 88, 22);
    else ctx.rect(-w / 2, -44, w, 88);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText("Récord", 0, 18);
    ctx.restore();
  }

  const friends = day.mesa.filter((p) => !p.me).map((p) => p.name);
  const who = friends.length ? `con ${friends.slice(0, 4).join(", ")}${friends.length > 4 ? "…" : ""}` : "";
  if (day.place) drawFit(ctx, day.place, who ? 1194 : 1218, 44, 700);
  if (who) drawFit(ctx, who, day.place ? 1250 : 1218, day.place ? 36 : 44, day.place ? 500 : 700);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("no se ha podido crear la imagen");
  return blob;
}

// Devuelve "shared", "saved" o "cancelled"
export async function shareCard(blob, key, n) {
  const file = new File([blob], `sushi-${key}.png`, { type: "image/png" });
  const data = { files: [file], text: `Me he comido ${n} ${n === 1 ? "pieza" : "piezas"} de sushi` };
  if (navigator.canShare && navigator.canShare(data)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (err) {
      if (err && err.name === "AbortError") return "cancelled";
    }
  }
  saveFile(blob, file.name);
  return "saved";
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
