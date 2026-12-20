import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { POST } from "../api/mesa.js";

const id = (n) => String(n).padStart(16, "0");
const player = (n, extra = {}) => ({ id: id(n), owner: id(n), name: `P${n}`, n: 0, v: 1, left: false, ...extra });

async function post(body, type = "application/json") {
  const res = await POST(
    new Request("http://x/api/mesa", { method: "POST", headers: { "Content-Type": type }, body: typeof body === "string" ? body : JSON.stringify(body) })
  );
  return { status: res.status, data: await res.json() };
}

test("una mesa que no existe está vacía", async () => {
  assert.deepEqual((await post({ code: "ZZZZZ", players: [] })).data.players, []);
});

test("dos móviles se ven", async () => {
  await post({ code: "AAAA2", players: [player(1, { n: 3 })] });
  const r = await post({ code: "AAAA2", players: [player(2, { n: 8 })] });
  assert.deepEqual(r.data.players.map((p) => p.n), [3, 8]);
  const other = await post({ code: "AAAA3", players: [] });
  assert.deepEqual(other.data.players, []);
});

test("un envío viejo no pisa uno nuevo", async () => {
  await post({ code: "BBBB2", players: [player(1, { n: 9, v: 20 })] });
  const r = await post({ code: "BBBB2", players: [player(1, { n: 4, v: 10 })] });
  assert.equal(r.data.players[0].n, 9);
});

test("muchos envíos a la vez no pierden a nadie", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => post({ code: "CCCC2", players: [player(i + 1, { n: i })] })));
  const r = await post({ code: "CCCC2", players: [] });
  assert.equal(r.data.players.length, 20);
});

test("una versión muy en el futuro no tapa a nadie para siempre", async () => {
  await post({ code: "EEEE2", players: [player(1, { n: 4, v: Date.now() })] });
  const r = await post({ code: "EEEE2", players: [player(1, { n: 0, left: true, v: 9e14 })] });
  const forged = r.data.players[0].v;
  assert.ok(forged <= Date.now() + 3600e3, "se recorta a una hora");
  // El siguiente cambio de esa persona (v = el que vio + 1) vuelve a ganar
  const back = await post({ code: "EEEE2", players: [player(1, { n: 5, v: forged + 1 })] });
  assert.deepEqual(back.data.players.map((p) => [p.n, p.left]), [[5, false]]);
});

test("un móvil con el reloj dos horas adelantado sigue en la mesa", async () => {
  const ahead = Date.now() + 2 * 3600e3;
  const a = await post({ code: "EEEE3", players: [player(1, { n: 3, v: ahead })] });
  assert.deepEqual(a.data.players.map((p) => p.n), [3]);
  const b = await post({ code: "EEEE3", players: [player(1, { n: 4, v: ahead + 5000 })] });
  assert.deepEqual(b.data.players.map((p) => p.n), [4], "sus cambios siguen entrando en orden");
});

test("leer la mesa no alarga lo que se guarda", async (t) => {
  const real = Date.now;
  let now = real();
  t.mock.method(Date, "now", () => now);
  await post({ code: "FFFF2", players: [player(1, { n: 7, v: now })] });
  for (const h of [5, 10, 13]) {
    now += (h === 5 ? 5 : h === 10 ? 5 : 3) * 3600e3;
    assert.equal((await post({ code: "FFFF2", players: [] })).data.players.length, 1, "a las " + h + " h sigue");
  }
  now += 2 * 3600e3; // 15 h desde el último cambio
  assert.deepEqual((await post({ code: "FFFF2", players: [] })).data.players, [], "a las 15 h ya no está");
});

test("rechaza lo que no vale", async () => {
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 400);
  assert.equal((await post({ code: "abc" })).status, 400);
  assert.equal((await post({ code: { $gt: "" } })).status, 400);
  assert.equal((await post({ code: "AAAA2" }, "text/plain")).status, 415);
  assert.equal((await post({ code: "AAAA2", x: "x".repeat(20000) })).status, 413);
  assert.equal((await post({ code: "DDDD2", players: "hola" })).status, 200);
});

test("todo lo que guarda el service worker existe", () => {
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const list = JSON.parse(sw.match(/const ASSETS = (\[[\s\S]*?\]);/)[1]);
  for (const path of list) {
    const file = path === "/" ? "/index.html" : path === "/privacidad" ? "/privacidad.html" : path;
    assert.ok(existsSync(new URL("../public" + file, import.meta.url)), path);
  }
});

const draw = (n, extra = {}) => ({ id: id(900 + n), n, v: 1000 + n, by: id(1), who: "P1", names: ["P1", "P2"], win: 0, ...extra });

test("el sorteo se comparte y gana la ronda más alta", async () => {
  await post({ code: "GGGG2", players: [player(1), player(2)], draw: draw(1) });
  let r = await post({ code: "GGGG2", players: [] });
  assert.equal(r.data.draw.id, draw(1).id);
  // Otro móvil que aún no lo había visto no lo tapa con uno de la misma ronda pulsado después
  r = await post({ code: "GGGG2", players: [], draw: draw(1, { id: id(950), v: 5000, win: 1 }) });
  assert.equal(r.data.draw.id, draw(1).id);
  // «Otra vez» (ronda siguiente) sí lo cambia
  r = await post({ code: "GGGG2", players: [], draw: draw(2, { win: 1 }) });
  assert.equal(r.data.draw.n, 2);
  assert.equal(r.data.draw.win, 1);
});

test("un sorteo no válido o de una mesa que no existe no se guarda", async () => {
  let r = await post({ code: "GGGG3", players: [], draw: draw(1) });
  assert.equal(r.data.draw, null);
  await post({ code: "GGGG4", players: [player(1), player(2)] });
  for (const bad of [draw(1, { win: 2 }), draw(1, { names: ["solo"] }), draw(1, { id: "x" }), draw(0), "hola"]) {
    r = await post({ code: "GGGG4", players: [], draw: bad });
    assert.equal(r.data.draw, null);
  }
});

test("un sorteo que llega tarde no cambia el que ya vio la mesa", async () => {
  await post({ code: "GGGG5", players: [player(1), player(2)], draw: draw(1, { v: 5000 }) });
  // Hecho antes pero sin cobertura: llega después y no tapa al que ya está
  let r = await post({ code: "GGGG5", players: [], draw: draw(1, { id: id(960), v: 10, win: 1 }) });
  assert.equal(r.data.draw.v, 5000);
  // No se puede saltar rondas
  r = await post({ code: "GGGG5", players: [], draw: draw(1e9, { id: id(961) }) });
  assert.equal(r.data.draw.n, 1);
  r = await post({ code: "GGGG5", players: [], draw: draw(2, { id: id(962) }) });
  assert.equal(r.data.draw.n, 2);
});
