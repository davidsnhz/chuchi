// Sincronización de la mesa. Primero se guarda en el móvil y luego se comparte,
// así que sin cobertura se puede seguir contando.

import { mergePlayers, newCode, randomId, cleanText, dayKey, dayStart, MAX_PLAYERS } from "./logic.js";

const API = "/api/mesa";

export class JoinError extends Error {}

// El servidor no sabe de días: quien no ha tocado nada desde que empezó el día de
// la mesa es de una mesa anterior con el mismo código (un enlace de ayer, por ejemplo)
const sameDay = (day, players) => players.filter((p) => p && Number(p.v) >= dayStart(day));
const sameDayDraw = (day, draw) => (draw && Number(draw.v) >= dayStart(day) ? draw : null);

export function createMesa({ getRoom, onChange, onStatus, isActive, me }) {
  let timer = null;
  let running = false;
  let again = false;
  let fails = 0;

  async function post(body, opts = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
        ...opts
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!Array.isArray(data.players)) throw new Error("respuesta no válida");
      return data;
    } finally {
      clearTimeout(t);
    }
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = getRoom() && !document.hidden ? setTimeout(sync, ms) : null;
  }

  async function sync() {
    const room = getRoom();
    if (!room || document.hidden) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    again = false;
    const { code } = room;
    try {
      const data = await post({ code, players: room.players, draw: room.draw || undefined });
      fails = 0;
      const now = getRoom();
      if (now && now.code === code) {
        const merged = mergePlayers(now.players, sameDay(now.day, data.players));
        // Manda el sorteo del servidor si es de mi ronda o de una posterior
        const srv = sameDayDraw(now.day, data.draw);
        let draw = srv && (!now.draw || srv.n >= now.draw.n) ? srv : now.draw;
        if (data.draw && Number.isSafeInteger(data.draw.n) && data.draw.n > (now.top || 0)) now.top = data.draw.n;
        // El servidor tiene una ronda de otro día con el mismo código: el mío pasa a la siguiente
        if (draw && !srv && data.draw && data.draw.n >= draw.n && draw.by === me()) {
          draw = { ...draw, n: data.draw.n + 1 };
          again = true;
        }
        const changed = JSON.stringify(merged) !== JSON.stringify(now.players) || JSON.stringify(draw) !== JSON.stringify(now.draw);
        if (changed) {
          now.players = merged;
          now.draw = draw;
        }
        onStatus(true);
        if (changed) onChange();
      }
    } catch {
      fails++;
      if (getRoom()) onStatus(false);
    } finally {
      running = false;
      if (again) schedule(150);
      else schedule(fails ? Math.min(20000, 2000 * 2 ** fails) : isActive() ? 2000 : 4000);
    }
  }

  // Al bloquear el móvil: manda lo último aunque la página se quede parada
  function flush() {
    const room = getRoom();
    if (room) post({ code: room.code, players: room.players, draw: room.draw || undefined }, { keepalive: true }).catch(() => {});
  }

  return {
    start: () => schedule(0),
    stop: () => clearTimeout(timer),
    touch: () => {
      if (running) again = true;
      else schedule(fails ? 1500 : 350);
    },
    flush,
    // Último aviso al salir de una mesa (falla si no hay cobertura)
    send: (code, players) => post({ code, players }, { keepalive: true }).then((data) => data.players),
    async find(code) {
      let players;
      try {
        players = (await post({ code, players: [] })).players;
      } catch {
        throw new JoinError("No hay conexión. Prueba otra vez cuando tengas cobertura.");
      }
      const clean = mergePlayers([], sameDay(dayKey(), players));
      if (!clean.some((p) => !p.left)) {
        throw new JoinError("No encuentro esa mesa. Revisa el código y que quien la creó tenga la app abierta.");
      }
      return clean;
    }
  };
}

export function newRoom(day) {
  return { code: newCode(), day, players: [], draw: null, seen: "" };
}

// Crea o actualiza una persona de la mesa. Devuelve true si algo cambia.
export function upsert(room, { id, owner, name, n, left = false, done = false }) {
  const old = room.players.find((p) => p.id === id);
  if (old && old.name === name && old.n === n && old.left === left && old.done === done) return false;
  const v = Math.max(Date.now(), old ? old.v + 1 : 0);
  room.players = mergePlayers(room.players, [{ id, owner, name, n, left, done, v }]);
  return true;
}

export function addGuest(room, owner, name) {
  const clean = cleanText(name, 16);
  if (!clean || room.players.filter((p) => !p.left).length >= MAX_PLAYERS) return false;
  return upsert(room, { id: randomId(), owner, name: clean, n: 0 });
}
