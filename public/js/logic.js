// Toda la lógica sin DOM: días, récord, logros y guardado.

export const MAX_DAY = 999;
const MAX_UNDO = 500;
export const MAX_LEAVING = 5;
// El día cambia a las 5 de la mañana: una cena que pasa de medianoche cuenta entera
const DAY_STARTS_AT = 5;

// Antes se podía elegir tipo (nigiri, maki…). Lo que se guardó así cuenta todo como piezas.
const OLD_TYPES = ["pieza", "nigiri", "maki", "uramaki", "sashimi", "gunkan", "temaki", "gyoza"];

/* ---------- Fechas ---------- */

const pad = (n) => String(n).padStart(2, "0");

export function dateToKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayKey(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < DAY_STARTS_AT) d.setDate(d.getDate() - 1);
  return dateToKey(d);
}

// Hora (en ms) a la que empieza el día `key`: las 5 de la mañana
export function dayStart(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, DAY_STARTS_AT).getTime();
}

export function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function isDayKey(key) {
  return (
    typeof key === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    key >= "2000-01-01" &&
    dateToKey(keyToDate(key)) === key
  );
}

export function formatDay(key, today, opts = {}) {
  if (opts.relative) {
    if (key === today) return "Hoy";
    const y = keyToDate(today);
    y.setDate(y.getDate() - 1);
    if (key === dateToKey(y)) return "Ayer";
  }
  const d = keyToDate(key);
  const f = { weekday: "short", day: "numeric", month: "short" };
  if (opts.long) Object.assign(f, { weekday: "long", month: "long" });
  if (opts.year || key.slice(0, 4) !== today.slice(0, 4)) f.year = "numeric";
  const s = new Intl.DateTimeFormat("es-ES", f).format(d).replace(",", "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatMonth(key) {
  const s = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(keyToDate(key));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ---------- Estado ---------- */

export function emptyState() {
  return {
    v: 1,
    me: randomId(),
    days: {},
    undo: [],
    meal: null,
    room: null,
    leaving: [],
    settings: { name: "", sound: false, vibrate: true, awake: true, theme: "auto" }
  };
}

export function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function clampInt(n, min, max) {
  n = Math.round(Number(n));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

// Fuera saltos de línea, caracteres de control y marcas invisibles de dirección
const WEIRD = /[\u0000-\u001f\u007f​‎‏‪-‮⁦-⁩]/g;

export function cleanText(s, max) {
  if (typeof s !== "string") return "";
  const t = s.replace(WEIRD, " ").replace(/\s+/g, " ").trim();
  return Array.from(t).slice(0, max).join("").trim();
}

// "24,90" -> 24.9 · vacío o no válido -> null
export function parsePrice(v) {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).replace(/[€\s]/g, "").replace(",", ".");
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  return n > 0 && n <= 9999 ? n : null;
}

// Las piezas se guardan como { pieza: n } (vacío si no hay ninguna)
const pieces = (n) => (n ? { pieza: n } : {});

function cleanCount(types) {
  if (!isObj(types)) return 0;
  let n = 0;
  for (const id of OLD_TYPES) n += clampInt(types[id], 0, MAX_DAY);
  return Math.min(n, MAX_DAY);
}

function cleanDay(d) {
  if (!isObj(d)) return null;
  const types = pieces(cleanCount(d.types));
  const mesa = Array.isArray(d.mesa)
    ? d.mesa
        .filter(isObj)
        .map((p) => ({ name: cleanText(p.name, 16), n: clampInt(p.n, 0, MAX_DAY), me: p.me === true, done: p.done === true }))
        .filter((p) => p.name)
        .slice(0, 30)
    : [];
  return { types, place: cleanText(d.place, 40), price: parsePrice(d.price), note: cleanText(d.note, 140), mesa, code: isCode(d.code) ? d.code : "", won: d.won === true };
}

function cleanRoom(r) {
  if (!isObj(r) || !isCode(r.code) || !isDayKey(r.day)) return null;
  const room = { code: r.code, day: r.day, players: mergePlayers([], Array.isArray(r.players) ? r.players : []) };
  // El último sorteo de la mesa y el último que ya he visto ("" ninguno, null todavía no lo sé)
  if ("draw" in r) room.draw = cleanDraw(r.draw);
  if ("top" in r) room.top = clampInt(r.top, 0, 1e9);
  if ("seen" in r) room.seen = r.seen === "" || (typeof r.seen === "string" && /^[a-f0-9]{16}$/.test(r.seen)) ? r.seen : null;
  return room;
}

// Acepta cualquier cosa (copia vieja, archivo manipulado…) y devuelve un estado válido
export function cleanState(raw) {
  const s = emptyState();
  if (!isObj(raw)) return s;
  if (typeof raw.me === "string" && /^[a-f0-9]{16}$/.test(raw.me)) s.me = raw.me;
  if (isObj(raw.days)) {
    for (const key of Object.keys(raw.days)) {
      if (!isDayKey(key)) continue;
      const d = cleanDay(raw.days[key]);
      if (d) s.days[key] = d;
    }
  }
  if (Array.isArray(raw.undo)) {
    s.undo = raw.undo
      .filter((u) => isObj(u) && isDayKey(u.day) && Number.isInteger(u.n) && u.n > 0 && u.n <= MAX_DAY)
      .map((u) => ({ day: u.day, n: u.n }))
      .slice(-MAX_UNDO);
  }
  if (isObj(raw.settings)) {
    s.settings.name = cleanText(raw.settings.name, 16);
    for (const k of ["sound", "vibrate", "awake"]) {
      if (typeof raw.settings[k] === "boolean") s.settings[k] = raw.settings[k];
    }
    if (["auto", "light", "dark"].includes(raw.settings.theme)) s.settings.theme = raw.settings.theme;
  }
  const m = raw.meal;
  if (isObj(m) && isDayKey(m.day)) {
    s.meal = { day: m.day, base: pieces(cleanCount(m.base)), done: m.done === true };
  }
  s.room = cleanRoom(raw.room);
  if (Array.isArray(raw.leaving)) s.leaving = raw.leaving.map(cleanRoom).filter(Boolean).slice(-MAX_LEAVING);
  return s;
}

/* ---------- Contar ---------- */

export function total(day) {
  return day ? day.types.pieza || 0 : 0;
}

export function dayTotal(state, key) {
  return total(state.days[key]);
}

/* Comida de ahora. Un día puede tener varias (comer y cenar): `base` es lo que ya
 * estaba guardado de las anteriores, y lo demás es lo que llevas en esta. */
export function meal(state, key) {
  if (!state.meal || state.meal.day !== key) state.meal = { day: key, base: {}, done: false };
  const m = state.meal;
  const have = dayTotal(state, key);
  // Si se corrige el día a mano, lo guardado no puede ser más que el total
  const base = Math.min(m.base.pieza || 0, have);
  if (base) m.base.pieza = base;
  else delete m.base.pieza;
  if (m.done && have <= base) m.done = false;
  return m;
}

export function mealCount(state, key) {
  const m = meal(state, key);
  return dayTotal(state, key) - (m.base.pieza || 0);
}

export function finishMeal(state, key) {
  if (!mealCount(state, key)) return false;
  state.meal.done = true;
  return true;
}

export function resumeMeal(state, key) {
  meal(state, key).done = false;
}

export function startMeal(state, key) {
  const m = meal(state, key);
  m.base = pieces(dayTotal(state, key));
  m.done = false;
  state.undo = state.undo.filter((u) => u.day !== key);
}

export function ensureDay(state, key) {
  if (!state.days[key]) state.days[key] = { types: {}, place: "", price: null, note: "", mesa: [], code: "", won: false };
  return state.days[key];
}

export function add(state, key, n) {
  const day = ensureDay(state, key);
  const added = Math.min(n, MAX_DAY - total(day));
  if (added <= 0) return 0;
  day.types = pieces(total(day) + added);
  state.undo.push({ day: key, n: added });
  if (state.undo.length > MAX_UNDO) state.undo.splice(0, state.undo.length - MAX_UNDO);
  return added;
}

// Devuelve cuántas piezas ha quitado. Solo toca la comida de ahora.
export function undo(state, key) {
  const left = mealCount(state, key);
  if (!left) return 0;
  let n = 1; // sin jugadas guardadas (por ejemplo, tras corregir a mano): de una en una
  while (state.undo.length) {
    const u = state.undo.pop();
    if (u.day === key) {
      n = u.n;
      break;
    }
  }
  const out = Math.min(n, left);
  state.days[key].types = pieces(dayTotal(state, key) - out);
  return out;
}

// Corregir el total a mano
export function setTotal(state, key, n) {
  n = clampInt(n, 0, MAX_DAY);
  const day = ensureDay(state, key);
  if (n === total(day)) return;
  day.types = pieces(n);
  state.undo = state.undo.filter((u) => u.day !== key);
}

export function deleteDay(state, key) {
  delete state.days[key];
  state.undo = state.undo.filter((u) => u.day !== key);
  if (state.meal && state.meal.day === key) state.meal = null;
}

/* ---------- Historial y récord ---------- */

export function dayList(state) {
  return Object.keys(state.days)
    .map((key) => ({ key, n: total(state.days[key]), day: state.days[key] }))
    .filter((d) => d.n > 0)
    .sort((a, b) => (a.key < b.key ? 1 : -1));
}

// Récord sin contar el día `except` (para saber a cuánto estás de batirlo)
export function record(state, except) {
  let max = 0;
  for (const key of Object.keys(state.days)) {
    if (key !== except) max = Math.max(max, total(state.days[key]));
  }
  return max;
}

export function stats(state) {
  const list = dayList(state);
  const sum = list.reduce((a, d) => a + d.n, 0);
  let paid = 0;
  let paidPieces = 0;
  for (const { day, n } of list) {
    if (day.price) {
      paid += day.price;
      paidPieces += n;
    }
  }
  return {
    total: sum,
    days: list.length,
    record: list.reduce((a, d) => Math.max(a, d.n), 0),
    average: list.length ? sum / list.length : 0,
    perPiece: paidPieces ? paid / paidPieces : null
  };
}

const bestDay = (n) => (s) => [s.best, n];
const allTime = (n) => (s) => [s.sum, n];

export const BADGES = [
  { id: "d10", name: "Calentando", text: "10 piezas en un día", f: bestDay(10) },
  { id: "d25", name: "Con hambre", text: "25 piezas en un día", f: bestDay(25) },
  { id: "d40", name: "Amortizado", text: "40 piezas en un día", f: bestDay(40) },
  { id: "d60", name: "Pozo sin fondo", text: "60 piezas en un día", f: bestDay(60) },
  { id: "d80", name: "Terror del buffet", text: "80 piezas en un día", f: bestDay(80) },
  { id: "d100", name: "Leyenda", text: "100 piezas en un día", f: bestDay(100) },
  { id: "dias5", name: "Cliente habitual", text: "5 días de sushi", f: (s) => [s.days, 5] },
  { id: "dias20", name: "De la casa", text: "20 días de sushi", f: (s) => [s.days, 20] },
  { id: "mesa", name: "Rey de la mesa", text: "Gana una mesa con amigos", f: (s) => [s.wins, 1] },
  { id: "t250", name: "250 piezas", text: "Sumando todos los días", f: allTime(250) },
  { id: "t1000", name: "Mil piezas", text: "Sumando todos los días", f: allTime(1000) }
];

export const mesaClosed = (day) => day.mesa.every((p) => p.done);

export function wonMesa(day) {
  const me = day.mesa.find((p) => p.me);
  return !!me && day.mesa.length > 1 && day.mesa.every((p) => p.me || p.n < me.n);
}

// Guarda con quién has comido. Si ese día hubo otra mesa antes y la ganaste, no se pierde.
export function saveMesa(state, room) {
  const list = ranking(room.players).map((p) => ({
    name: p.name,
    n: p.n,
    me: p.id === state.me,
    done: hasFinished(p, room.players)
  }));
  if (list.length < 2) return;
  const day = ensureDay(state, room.day);
  if (day.code && day.code !== room.code) {
    if (list.every((p) => !p.n)) return; // la nueva aún no ha empezado
    if (mesaClosed(day) && wonMesa(day)) day.won = true;
  }
  day.mesa = list;
  day.code = room.code;
}

// Una mesa solo se gana cuando ha acabado todo el mundo o ha pasado el día
export function badges(state, today) {
  const list = dayList(state);
  const s = { best: 0, sum: 0, days: list.length, wins: 0 };
  for (const { key, n, day } of list) {
    s.best = Math.max(s.best, n);
    s.sum += n;
    if (day.won || (wonMesa(day) && (key < today || mesaClosed(day)))) s.wins++;
  }
  return BADGES.map((b) => {
    const [have, need] = b.f(s);
    return { id: b.id, name: b.name, text: b.text, have: Math.min(have, need), need, done: have >= need };
  });
}

/* ---------- Copia de seguridad ---------- */

export function exportData(state) {
  return JSON.stringify({ app: "chuchi", v: 1, days: state.days }, null, 2);
}

// Junta la copia con lo que hay. Si un día está en los dos sitios se queda el mayor.
export function importData(state, text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  // "sushi-contador" es como se llamaba antes: sus copias siguen valiendo
  if (!isObj(raw) || !["chuchi", "sushi-contador"].includes(raw.app) || !isObj(raw.days)) return null;
  const incoming = cleanState({ days: raw.days }).days;
  let changed = 0;
  for (const key of Object.keys(incoming)) {
    if (total(incoming[key]) > dayTotal(state, key)) {
      const old = state.days[key];
      const day = incoming[key];
      if (old) {
        day.place = day.place || old.place;
        day.price = day.price || old.price;
        day.note = day.note || old.note;
        day.won = day.won || old.won;
        if (!day.mesa.length) Object.assign(day, { mesa: old.mesa, code: old.code });
      }
      state.days[key] = day;
      state.undo = state.undo.filter((u) => u.day !== key);
      changed++;
    }
  }
  return changed;
}

/* ---------- Mesa (compartido con el servidor) ---------- */

export const MAX_PLAYERS = 30;
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newCode() {
  let out = "";
  while (out.length < 5) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      // Se descartan los bytes que harían salir más unas letras que otras
      if (b < CODE_CHARS.length * 8 && out.length < 5) out += CODE_CHARS[b % CODE_CHARS.length];
    }
  }
  return out;
}

export function normalizeCode(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}

export function isCode(s) {
  return typeof s === "string" && s.length === 5 && [...s].every((c) => CODE_CHARS.includes(c));
}

export function cleanPlayer(p) {
  if (!isObj(p)) return null;
  if (typeof p.id !== "string" || !/^[a-f0-9]{16}$/.test(p.id)) return null;
  if (typeof p.owner !== "string" || !/^[a-f0-9]{16}$/.test(p.owner)) return null;
  if (!Number.isSafeInteger(p.v) || p.v < 0 || p.v > 9e14) return null;
  const name = cleanText(p.name, 16);
  if (!name) return null;
  return { id: p.id, owner: p.owner, name, n: clampInt(p.n, 0, MAX_DAY), v: p.v, left: p.left === true, done: p.done === true };
}

// Para cada persona gana la versión más nueva. Da igual el orden en que lleguen,
// así que si el servidor pierde algo se recupera solo con lo que sabe cada móvil.
export function mergePlayers(a, b) {
  const map = new Map();
  for (const raw of [...a, ...b]) {
    const p = cleanPlayer(raw);
    if (!p) continue;
    const old = map.get(p.id);
    if (!old || p.v > old.v || (p.v === old.v && JSON.stringify(p) > JSON.stringify(old))) map.set(p.id, p);
  }
  return [...map.values()]
    .sort((x, y) => x.left - y.left || (x.id < y.id ? -1 : 1))
    .slice(0, MAX_PLAYERS);
}

// Sorteo de la última pieza, compartido por la mesa para que a todos les salga lo mismo.
// { id, n (ronda), v (hora), by (quién lo pulsó), who (su nombre), names, win (índice) }
export function cleanDraw(d) {
  if (!isObj(d)) return null;
  if (typeof d.id !== "string" || !/^[a-f0-9]{16}$/.test(d.id)) return null;
  if (typeof d.by !== "string" || !/^[a-f0-9]{16}$/.test(d.by)) return null;
  if (!Number.isSafeInteger(d.n) || d.n < 1 || d.n > 1e9) return null;
  if (!Number.isSafeInteger(d.v) || d.v < 0 || d.v > 9e14) return null;
  if (!Array.isArray(d.names)) return null;
  const names = d.names.slice(0, MAX_PLAYERS).map((x) => cleanText(x, 16));
  if (names.length < 2 || names.some((x) => !x)) return null;
  if (!Number.isSafeInteger(d.win) || d.win < 0 || d.win >= names.length) return null;
  return { id: d.id, n: d.n, v: d.v, by: d.by, who: cleanText(d.who, 16), names, win: d.win };
}

// Gana la ronda más alta. Si dos lo pulsan a la vez (misma ronda), gana quien lo pulsó
// antes. Da igual el orden en que lleguen: todos los móviles acaban con el mismo.
export function mergeDraw(a, b) {
  a = cleanDraw(a);
  b = cleanDraw(b);
  if (!a || !b) return a || b;
  if (a.n !== b.n) return a.n > b.n ? a : b;
  if (a.v !== b.v) return a.v < b.v ? a : b;
  return a.id <= b.id ? a : b;
}

export function ranking(players) {
  const list = players
    .filter((p) => !p.left)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "es") || (a.id < b.id ? -1 : 1));
  let pos = 0;
  return list.map((p, i) => {
    if (i === 0 || p.n < list[i - 1].n) pos = i + 1;
    return { ...p, pos };
  });
}

// Quien no tiene móvil acaba cuando acaba la persona que lleva su cuenta
export function hasFinished(p, players) {
  if (p.done || p.owner === p.id) return p.done;
  const owner = players.find((x) => x.id === p.owner);
  return !!owner && owner.done;
}
