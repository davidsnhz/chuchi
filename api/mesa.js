// Mesa en directo. Cada móvil manda lo que sabe de la mesa y recibe lo que saben
// los demás. Solo se guarda nombre y número de piezas (y el último sorteo de la
// última pieza), y se borra solo a las 14 horas.

import { getCache } from "@vercel/functions";
import { isCode, mergePlayers, mergeDraw } from "../public/js/logic.js";

const TTL = 14 * 60 * 60;
const MAX_BODY = 16 * 1024;
const MAX_ROOMS = 500;
// Una versión es la hora del cambio. Se recorta a una hora en el futuro: un móvil con
// el reloj adelantado sigue funcionando (cada cambio suyo sigue siendo más nuevo que
// el anterior), pero nadie puede mandar una versión enorme que tape para siempre a otro.
const MAX_AHEAD = 60 * 60 * 1000;

// Respaldo en memoria por si la caché de Vercel falla o va con retraso
const memory = new Map();

function remember(code, players, draw) {
  memory.delete(code);
  memory.set(code, { players, draw, at: Date.now() });
  if (memory.size > MAX_ROOMS) memory.delete(memory.keys().next().value);
}

// Devuelve { players, draw, at } (at = último cambio) o null
function recall(code) {
  const room = memory.get(code);
  if (!room) return null;
  if (Date.now() - room.at > TTL * 1000) {
    memory.delete(code);
    return null;
  }
  return room;
}

function reply(status, data) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  if (!(request.headers.get("content-type") || "").startsWith("application/json")) {
    return reply(415, { error: "hace falta json" });
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return reply(413, { error: "demasiado grande" });
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: "json no válido" });
  }
  if (!body || !isCode(body.code)) return reply(400, { error: "código no válido" });
  const limit = Date.now() + MAX_AHEAD;
  const capped = (p) => (p && typeof p === "object" && Number(p.v) > limit ? { ...p, v: limit } : p);
  const incoming = mergePlayers([], Array.isArray(body.players) ? body.players.slice(0, 60).map(capped) : []);
  const incomingDraw = mergeDraw(null, capped(body.draw));

  const key = "mesa:" + body.code;
  const drawKey = "sorteo:" + body.code;
  let cache = null;
  let stored = [];
  let storedDraw = null;
  try {
    cache = getCache();
    const [value, draw] = await Promise.all([cache.get(key), cache.get(drawKey)]);
    if (Array.isArray(value)) stored = value;
    storedDraw = mergeDraw(null, draw);
  } catch (err) {
    console.error("cache get", err);
  }

  // Solo un cambio de verdad alarga la vida de la mesa: leerla no
  const mem = recall(body.code);
  const known = mergePlayers(stored, mem ? mem.players : []);
  const merged = mergePlayers(known, incoming);
  const knownDraw = mergeDraw(storedDraw, mem ? mem.draw : null);
  // Cada ronda la decide el servidor: se queda el primer sorteo que llega. Uno hecho sin
  // cobertura que llega tarde no cambia lo que ya ha visto la mesa, y solo se acepta la
  // ronda siguiente (nadie puede saltar a una ronda enorme y bloquear «Otra vez»).
  const next = incomingDraw && (knownDraw ? incomingDraw.n === knownDraw.n + 1 : incomingDraw.n <= 1000);
  const draw = merged.length && next ? incomingDraw : knownDraw;
  const drawChanged = JSON.stringify(draw) !== JSON.stringify(knownDraw);
  const changed = JSON.stringify(merged) !== JSON.stringify(known) || drawChanged;
  if (merged.length && changed) remember(body.code, merged, draw);
  if (cache && merged.length && JSON.stringify(merged) !== JSON.stringify(stored)) {
    // Si se recupera de memoria, solo vive lo que le quedaba
    const ttl = changed || !mem ? TTL : Math.max(1, Math.ceil(TTL - (Date.now() - mem.at) / 1000));
    try {
      await cache.set(key, merged, { ttl, name: "mesa" });
    } catch (err) {
      console.error("cache set", err);
    }
  }
  if (cache && draw && JSON.stringify(draw) !== JSON.stringify(storedDraw)) {
    const ttl = drawChanged || !mem ? TTL : Math.max(1, Math.ceil(TTL - (Date.now() - mem.at) / 1000));
    try {
      await cache.set(drawKey, draw, { ttl, name: "mesa" });
    } catch (err) {
      console.error("cache set", err);
    }
  }
  return reply(200, { players: merged, draw });
}
