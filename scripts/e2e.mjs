import { chromium, webkit } from "playwright";
// Pruebas de punta a punta en Chrome y Safari (WebKit). Con la app en marcha (npm run dev):
//   npm run e2e                                   (contra http://localhost:4173)
//   BASE=https://chuchi-app.vercel.app npm run e2e (contra la publicada)
import { readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
const B = process.env.BASE || "http://localhost:4173";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  ✗", m); } };
const KEY = "sushi-contador-v1";
const st = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const cnt = (p) => p.textContent("#count");
const add = async (p, n) => { for (let i = 0; i < n; i++) await p.click("#stage", { noWaitAfter: true }); };
const tmp = (name) => join(tmpdir(), name);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n) => { const d = new Date(); if (d.getHours() < 5) d.setDate(d.getDate() - 1); d.setDate(d.getDate() - n); return iso(d); };
const openToday = async (p) => { await p.click('[data-tab="historial"]'); await p.click(".row"); };
const D = (types, o = {}) => ({ types, place: "", price: null, note: "", mesa: [], ...o });
const seeded = (days, extra = {}) => JSON.stringify({ v: 1, me: "0123456789abcdef", type: "pieza", days, settings: { name: "David" }, ...extra });

for (const [bn, bt, opt] of [["chrome", chromium, { channel: "chrome" }], ["webkit", webkit, {}]]) {
  console.log("==", bn);
  const b = await bt.launch(opt);
  const errs = [];
  async function open(o = {}) {
    const c = await b.newContext({ viewport: o.vp || { width: 390, height: 760 }, hasTouch: true, locale: "es-ES", timezoneId: "Europe/Madrid", acceptDownloads: true, serviceWorkers: o.sw ? "allow" : "block", ...(o.ctx || {}) });
    const p = await c.newPage();
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET|network connection|could not connect|offline/i.test(m.text())) errs.push("console: " + m.text()); });
    if (o.init) await c.addInitScript(o.init);
    if (o.seed) await c.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, s); }, [KEY, o.seed]);
    await p.goto(B + (o.path || "/"));
    await p.waitForSelector("#count:not(:empty)", { state: "attached" });
    return { c, p };
  }
  const T = async (name, f) => { const f0 = fail; try { await f(); } catch (e) { fail++; console.log("  ✗ EXC", name, e.message.split("\n").slice(0, 4).join(" | ")); } console.log(fail === f0 ? "  ✓" : "  --", name); };

  await T("la mascota", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(0)]: D({ pieza: 10 }), [daysAgo(3)]: D({ pieza: 12 }) }, { meal: { day: daysAgo(0), n: 10, done: false } }) });
    const face = () => p.getAttribute("#plate", "data-cara");
    await p.clock.install();
    await p.reload(); await p.waitForSelector("#plate svg");
    const seen = async (ms) => { const all = new Set(); for (let t = 0; t < ms; t += 250) { await p.clock.runFor(250); all.add(await face()); } return all; };
    ok((await seen(13000)).size > 1, "en reposo hace gestos");
    await p.click('[data-tab="historial"]'); await p.clock.runFor(30000);
    await p.click('[data-tab="contar"]');
    ok((await seen(13000)).size > 1, "sigue viva al volver de otra pestaña");
    await p.click("#stage"); ok((await face()) === "abre", "abre la boca al tocar");
    await p.clock.runFor(200); ok((await face()) === "mastica", "mastica");
    await p.clock.runFor(900); ok((await face()) === "lleno", "llena cerca del récord: " + (await face()));
    await p.click("#stage"); await p.click("#stage"); await p.clock.runFor(200);
    ok((await face()) === "record", "récord sin masticar: " + (await face()));
    const same = await p.evaluate(() => [...document.querySelectorAll("[data-copy]")].every((e) => e.textContent === document.getElementById(e.dataset.copy).textContent));
    ok(same, "la copia de la marea dice lo mismo");
    const off = await p.evaluate(() => { const a = document.getElementById("count").getBoundingClientRect(), b = document.querySelector('[data-copy="count"]').getBoundingClientRect(); return Math.abs(a.x - b.x) + Math.abs(a.width - b.width); });
    ok(off < 1, "la copia está alineada: " + off);
    await c.close();
  });

  await T("aviso para instalarla en el iPhone y compartir", async () => {
    const UA = (v) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Mobile/15E148 Safari/604.1`;
    const guide = (p) => p.locator("dialog.guia[open]");
    // Safari de iOS 26: sale una vez, con la flecha abajo a la derecha
    let { c, p } = await open({ ctx: { userAgent: UA("26.0") } });
    await guide(p).waitFor({ timeout: 4000 });
    ok(await p.locator("dialog.guia.guia-derecha").count() === 1, "iOS 26: flecha a la derecha");
    ok((await guide(p).textContent()).includes("Instálala en tu iPhone"), "título");
    await p.click("dialog.guia [data-act=close]");
    ok(await guide(p).count() === 0, "se cierra");
    await p.reload(); await p.waitForTimeout(1200);
    ok(await guide(p).count() === 0, "no vuelve a salir");
    ok(await p.isVisible("#share-app") && await p.isVisible("#gear"), "compartir y ajustes arriba");
    await c.close();
    // Safari anterior: flecha al centro
    ({ c, p } = await open({ ctx: { userAgent: UA("18.5") } }));
    await guide(p).waitFor({ timeout: 4000 });
    ok(await p.locator("dialog.guia.guia-centro").count() === 1, "iOS 18: flecha al centro");
    await c.close();
    // Dentro de Instagram: explica cómo abrirla en Safari
    ({ c, p } = await open({ ctx: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 380.0.0.0" } }));
    await guide(p).waitFor({ timeout: 4000 });
    ok((await guide(p).textContent()).includes("Ábrela en Safari"), "Instagram: abrir en Safari");
    await c.close();
    // Ya instalada, o sin ser iPhone: nada
    ({ c, p } = await open({ ctx: { userAgent: UA("26.0") }, init: () => Object.defineProperty(navigator, "standalone", { get: () => true }) }));
    await p.waitForTimeout(1200);
    ok(await guide(p).count() === 0, "instalada: no sale");
    ok(await p.evaluate(() => localStorage.getItem("sushi-contador-instalar")) === null, "instalada: ni la apunta");
    await c.close();
    ({ c, p } = await open());
    await p.waitForTimeout(1200);
    ok(await guide(p).count() === 0, "sin iPhone: no sale");
    await c.close();
  });

  await T("no se amplía, no se mueve de lado y el doble toque no cierra las hojas", async () => {
    const { c, p } = await open({ vp: { width: 320, height: 568 }, seed: seeded({ [daysAgo(0)]: D({ pieza: 131076 }), [daysAgo(1)]: D({ pieza: 99999 }) }) });
    const vp = await p.getAttribute('meta[name="viewport"]', "content");
    ok(/user-scalable=no/.test(vp) && /maximum-scale=1/.test(vp), "viewport sin zoom");
    ok((await p.evaluate(() => getComputedStyle(document.querySelector("#stage")).touchAction)) === "pan-x pan-y", "pellizcar cortado en CSS");
    ok(await p.evaluate(() => document.documentElement.scrollHeight === innerHeight), "la página no se desplaza");
    const side = () => p.evaluate(() => [...document.querySelectorAll(".view.scroll, dialog[open]")].map((e) => e.scrollWidth - e.clientWidth).filter((x) => x > 0).length);
    await p.click('[data-tab="historial"]'); ok((await side()) === 0, "historial no se mueve de lado");
    await p.click('[data-tab="mesa"]'); await p.fill("#mesa-name", "Maximilianoooooo"); await p.click("text=Crear mesa"); await p.waitForSelector(".ticket");
    await p.evaluate(() => (document.querySelector(".ticket .code").textContent = "MWMWM"));
    ok((await side()) === 0, "mesa no se mueve de lado");
    // doble toque en ajustes: la hoja se queda abierta
    await p.click('[data-tab="contar"]');
    await p.click("#gear"); await p.mouse.click(...(await p.evaluate(() => { const r = document.getElementById("gear").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })));
    await p.waitForTimeout(400);
    ok((await p.locator("dialog[open]").count()) === 1, "doble toque en ajustes no la cierra");
    await c.close();
  });

  await T("contar, deshacer, persistir", async () => {
    const { c, p } = await open();
    ok(await p.isDisabled("#undo"), "deshacer desactivado a 0");
    for (let i = 0; i < 60; i++) await p.click("#stage", { noWaitAfter: true });
    ok((await cnt(p)) === "60", "60 toques rápidos = " + (await cnt(p)));
    await add(p, 14);
    ok((await cnt(p)) === "74", "74");
    await p.click("#undo"); ok((await cnt(p)) === "73", "deshacer quita una");
    await p.click("#undo"); ok((await cnt(p)) === "72", "deshacer otra");
    await p.reload(); ok((await cnt(p)) === "72", "persiste");
    await p.click("#undo"); ok((await cnt(p)) === "71", "deshacer tras recargar");
    for (let i = 0; i < 80 && !(await p.isDisabled("#undo")); i++) await p.click("#undo");
    ok((await cnt(p)) === "0", "a cero"); ok(await p.isDisabled("#finish"), "he acabado desactivado a cero");
    await p.click('[data-tab="historial"]'); await p.waitForSelector("#view-historial:not([hidden])"); ok(await p.isVisible("text=Aún no hay ningún día"), "vacío");
    await c.close();
  });

  await T("sin tipos ni botones de varias", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(0)]: D({ pieza: 2, maki: 20, nigiri: 10 }), [daysAgo(3)]: D({ gyoza: 7 }) }, { type: "nigiri", undo: [{ day: daysAgo(0), type: "maki", n: 8 }] }) });
    ok(!(await p.$('[data-n], #types, .chip, [data-act="type"], [data-act="plus"]')), "no quedan tipos ni +2/+4/+8");
    ok((await p.$$("#pad > button")).length === 2, "abajo solo deshacer y he acabado");
    const u = await p.locator("#undo").boundingBox(), fin = await p.locator("#finish").boundingBox();
    ok(Math.abs(u.y - fin.y) < 2 && Math.abs(u.height - fin.height) < 2 && u.x < fin.x && fin.x + fin.width <= 390 - 19, "misma fila " + JSON.stringify([u, fin]));
    ok((await cnt(p)) === "32", "lo guardado por tipos se suma: " + (await cnt(p)));
    await p.click("#stage"); ok((await cnt(p)) === "33", "33");
    await p.click("#undo"); ok((await cnt(p)) === "32", "deshace la última");
    await p.click("#undo"); ok((await cnt(p)) === "24", "deshace la de 8 que había guardada");
    { const t = await st(p); ok(JSON.stringify(t.days[daysAgo(0)].types) === '{"pieza":24}' && JSON.stringify(t.days[daysAgo(3)].types) === '{"pieza":7}' && !("type" in t), "guardado limpio " + JSON.stringify(t.days)); }
    await p.click('[data-tab="historial"]'); await p.waitForSelector(".row");
    ok(!(await p.isVisible("text=Favorito")), "sin favorito");
    await p.click('[data-act="segment"][data-id="logros"]'); await p.waitForSelector(".badge");
    ok(!(await p.content()).includes("De todo un poco") && (await p.$$(".badge")).length === 11, "sin logro de tipos: " + (await p.$$(".badge")).length);
    await p.click('[data-act="segment"][data-id="dias"]'); await p.waitForSelector(".row"); await p.click(".row"); ok(!(await p.$("#day-types")) && !/Sin tipo|Maki|Nigiri/i.test(await p.innerText("dialog")), "resumen sin desglose");
    await c.close();
  });

  await T("récord e historial", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(9)]: D({ pieza: 60 }, { place: "Un restaurante con un nombre larguísimo", price: 24.9 }), [daysAgo(3)]: D({ pieza: 35 }) }) });
    await add(p, 8);
    ok((await p.textContent("#hint")).includes("52 piezas del récord"), await p.textContent("#hint"));
    ok(await p.isVisible("#mark"), "línea récord");
    for (let i = 0; i < 6; i++) await add(p, 8);
    for (let i = 0; i < 3; i++) await p.click("#stage");
    ok((await p.textContent("#hint")) === "A una pieza del récord", await p.textContent("#hint"));
    await p.click("#stage"); ok((await p.textContent("#hint")) === "Récord igualado", "igualado");
    await p.click("#stage"); ok((await p.textContent("#hint")) === "Nuevo récord", "nuevo");
    await p.waitForSelector("text=Nuevo récord: 61 piezas");
    await p.click('[data-tab="historial"]');
    await p.waitForSelector(".row"); const rows = await p.$$eval(".row", (r) => r.map((x) => ({ rec: x.classList.contains("record"), n: x.querySelector(".n").textContent, l: x.getBoundingClientRect().left, r: x.getBoundingClientRect().right, t: x.innerText })));
    ok(rows.length === 3 && rows[0].n === "61" && rows[0].rec && !rows[1].rec && !rows[2].rec, "fila récord " + JSON.stringify(rows.map((x) => [x.n, x.rec])));
    ok(rows.every((x) => x.l >= 20 && x.r <= 370), "filas dentro de pantalla " + JSON.stringify(rows.map((x) => x.r)));
    ok(/Hoy, /.test(rows[0].t), "Hoy");
    await p.click("text=Logros"); ok((await p.$$(".badge.done")).length === 4, "4 logros " + (await p.$$(".badge.done")).length);
    await c.close();
  });

  await T("resumen del día: editar, precio, borrar", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(2)]: D({ maki: 20, nigiri: 10 }) }) });
    await p.click('[data-tab="historial"]'); await p.click(".row");
    ok((await p.inputValue("#day-n")) === "30", "30");
    await p.click('[data-act="plus-one"]'); ok((await p.inputValue("#day-n")) === "31", "31");
    await p.click('[data-act="minus"]'); await p.click('[data-act="minus"]'); ok((await p.inputValue("#day-n")) === "29", "29");
    await p.fill("#day-n", ""); await p.fill("#day-n", "45"); await p.fill("#day-place", "Sumo <b>x</b>"); await p.fill("#day-price", "22,50");
    ok((await p.innerText("#day-tag")).includes("0,50 € por pieza"), await p.innerText("#day-tag"));
    await p.keyboard.press("Escape"); await p.waitForSelector("dialog", { state: "detached" });
    ok((await p.textContent(".row .n")) === "45", "45 en historial"); ok((await p.innerText(".row")).includes("Sumo <b>x</b>"), "sin inyección html");
    await p.click(".row"); ok((await p.inputValue("#day-price")) === "22,5", "precio guardado " + (await p.inputValue("#day-price")));
    await p.click('[data-act="delete"]'); await p.click('dialog >> text=Cancelar'); await p.waitForTimeout(100); ok((await p.$$("dialog")).length === 1, "cancelar no borra");
    await p.click('[data-act="delete"]'); await p.click('[data-act="yes"]'); await p.waitForSelector("dialog", { state: "detached" });
    ok(await p.isVisible("text=Aún no hay ningún día"), "borrado");
    // editar hoy a 0 y cerrar con toque fuera
    await p.click('[data-tab="contar"]'); await add(p, 4); await openToday(p); await p.fill("#day-n", "0"); await p.waitForTimeout(400); await p.mouse.click(195, 60); await p.waitForSelector("dialog", { state: "detached" });
    ok((await cnt(p)) === "0", "hoy a 0 y cierre por fuera");
    await c.close();
  });

  await T("añadir día", async () => {
    const { c, p } = await open();
    await p.click('[data-tab="historial"]'); await p.click("text=Añadir día"); await p.click("dialog >> text=Guardar");
    ok(await p.isVisible("text=Pon cuántas piezas"), "valida vacío");
    await p.fill("#add-n", "a6b0"); ok((await p.inputValue("#add-n")) === "60", "solo números");
    await p.fill("#add-date", daysAgo(-3)); await p.click("dialog >> text=Guardar"); ok(await p.isVisible("text=todavía no ha llegado"), "futuro");
    await p.fill("#add-date", daysAgo(1)); await p.click("dialog >> text=Guardar"); await p.waitForSelector("dialog", { state: "detached" });
    ok((await p.innerText(".row")).startsWith("Récord") || /Ayer, /.test(await p.innerText(".row")), "ayer");
    await p.click("text=Añadir día"); await p.fill("#add-date", daysAgo(1)); await p.fill("#add-n", "20"); await p.click("dialog >> text=Guardar"); await p.click("text=Cambiar >> nth=-1"); await p.waitForSelector("dialog", { state: "detached" });
    ok((await p.textContent(".row .n")) === "20", "sustituye");
    await c.close();
  });

  await T("compartir imagen y copia de seguridad", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(0)]: D({ maki: 30, nigiri: 12, gunkan: 4 }, { place: "Sumo Gran Vía", mesa: [{ name: "David", n: 46, me: true }, { name: "Ana", n: 30, me: false }] }), [daysAgo(5)]: D({ pieza: 40 }) }) });
    await p.evaluate(() => { navigator.canShare = undefined; Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }); });
    await openToday(p); await p.waitForTimeout(700);
    const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="share"]')]);
    await d.saveAs(tmp(`card-${bn}.png`)); ok(readFileSync(tmp(`card-${bn}.png`)).length > 20000, "imagen");
    await p.keyboard.press("Escape"); await p.click('[data-tab="contar"]'); await p.click("#gear");
    const [d2] = await Promise.all([p.waitForEvent("download"), p.click('[data-act="export"]')]);
    await d2.saveAs(tmp("copia.json"));
    await p.click('[data-act="wipe"]'); await p.click('[data-act="yes"]'); await p.waitForSelector("dialog", { state: "detached" });
    ok((await cnt(p)) === "0", "todo borrado");
    await p.click("#gear"); await p.setInputFiles("#set-file", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{mal") });
    await p.waitForSelector("text=no es una copia");
    await p.setInputFiles("#set-file", tmp("copia.json")); await p.waitForTimeout(300); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    ok((await cnt(p)) === "46", "copia recuperada " + (await cnt(p)));
    await c.close();
  });

  await T("mesa en directo con 3 móviles", async () => {
    const A = await open(), Z = await open(), X = await open();
    const a = A.p, z = Z.p, x = X.p;
    await add(a, 4);
    await a.click('[data-tab="mesa"]'); await a.click("text=Crear mesa"); ok(await a.isVisible("text=Pon tu nombre"), "pide nombre");
    await a.fill("#mesa-name", "David"); await a.click("text=Crear mesa"); await a.waitForSelector(".status.on");
    const code = (await a.textContent(".ticket .code")).trim();
    await z.click('[data-tab="mesa"]'); await z.fill("#mesa-name", "Ana"); await z.fill("#mesa-code", "zzz"); await z.click("text=Unirme >> nth=-1"); ok(await z.isVisible("text=5 letras o números"), "código corto");
    await z.fill("#mesa-code", "ZZZZZ"); await z.click("button:has-text('Unirme')"); await z.waitForSelector("text=No encuentro esa mesa");
    ok((await z.inputValue("#mesa-name")) === "Ana", "no pierde el nombre");
    await z.fill("#mesa-code", code.toLowerCase()); await z.click("button:has-text('Unirme')"); await z.waitForSelector(".ticket");
    // por enlace
    await x.goto(B + "/?mesa=" + code); await x.fill("#mesa-name", "Luis <i>"); ok((await x.inputValue("#mesa-code")) === code, "código del enlace"); await x.click("button:has-text('Unirme')"); await x.waitForSelector(".ticket");
    ok(!(await x.url()).includes("?mesa"), "url limpia");
    await a.waitForFunction(() => document.querySelectorAll(".player").length === 3, null, { timeout: 15000 });
    ok((await a.innerText(".players")).includes("Luis <i>"), "nombre escapado");
    await z.click('[data-tab="contar"]'); await add(z, 8); await z.click("#stage");
    await a.waitForFunction(() => document.querySelector(".player.first .name").textContent.includes("Ana") && document.querySelector(".player.first .n").textContent === "9", null, { timeout: 15000 });
    ok((await z.textContent("#mesa-pill")) === "1º de 3", await z.textContent("#mesa-pill"));
    await z.click("#undo"); await a.waitForFunction(() => document.querySelector(".players").innerText.includes("Ana") && [...document.querySelectorAll(".player")].some((p) => p.textContent.includes("Ana") && p.querySelector(".n").textContent === "8"), null, { timeout: 15000 });
    // invitado sin móvil
    await a.click("text=Añadir a alguien sin móvil"); await a.fill("#guest-name", "Abuela"); await a.keyboard.press("Enter"); await a.waitForSelector("dialog", { state: "detached" });
    for (let i = 0; i < 6; i++) await a.click('[data-act="guest-plus"]');
    await x.waitForFunction(() => [...document.querySelectorAll(".player")].some((p) => p.textContent.includes("Abuela") && p.querySelector(".n").textContent === "6"), null, { timeout: 15000 });
    ok((await x.$$('[data-act="guest-plus"]')).length === 0, "solo el dueño edita");
    // sin conexión: sigue contando y se sincroniza
    await Z.c.setOffline(true); for (let i = 0; i < 5; i++) await add(z, 8); ok((await cnt(z)) === "48", "cuenta sin red " + (await cnt(z)));
    await z.waitForTimeout(800); await Z.c.setOffline(false);
    await x.waitForFunction(() => document.querySelector(".player.first .n")?.textContent === "48", null, { timeout: 30000 });
    // ruleta
    await x.click("text=Sortear la última pieza"); await x.waitForSelector(".wheel.done", { timeout: 12000 }); const won = await x.textContent(".wheel"); ok(["David", "Ana", "Luis <i>", "Abuela"].includes(won), "ruleta");
    // a los demás móviles les sale la misma ruleta con el mismo ganador
    for (const o of [a, z]) { await o.waitForSelector(".wheel.done", { timeout: 15000 }); ok((await o.textContent(".wheel")) === won, "mismo ganador en todos: " + won + " / " + (await o.textContent(".wheel"))); ok((await o.textContent(".draw-who")).startsWith("Lo ha sorteado"), "dice quién lo ha sorteado"); await o.keyboard.press("Escape"); await o.waitForSelector("dialog", { state: "detached" }); }
    await x.keyboard.press("Escape");
    // invitar
    await a.click("text=Invitar"); ok(await a.isVisible(".qr svg"), "qr"); await a.keyboard.press("Escape"); await a.waitForSelector("dialog", { state: "detached" });
    // recargar sigue en la mesa
    await a.reload(); await a.waitForSelector(".ticket"); await a.waitForSelector(".status.on");
    // salir
    await x.click("text=Salir de la mesa"); await x.click('[data-act="yes"]'); await x.waitForSelector("#mesa-code");
    await a.waitForFunction(() => !document.querySelector(".players").innerText.includes("Luis"), null, { timeout: 15000 });
    // volver a entrar
    await x.fill("#mesa-code", code); await x.click("button:has-text('Unirme')"); await x.waitForSelector(".ticket");
    await a.waitForFunction(() => document.querySelector(".players").innerText.includes("Luis"), null, { timeout: 15000 });
    // quitar invitado bajando de 0
    for (let i = 0; i < 6; i++) await a.click('[data-act="guest-minus"]'); await a.click('[data-act="guest-minus"]'); await a.click('[data-act="yes"]');
    await x.waitForFunction(() => !document.querySelector(".players").innerText.includes("Abuela"), null, { timeout: 15000 });
    // historial guarda la mesa
    await z.click('[data-tab="historial"]'); ok((await z.innerText(".row")).includes("Mesa de"), "mesa en historial");
    // cambiar nombre
    await a.click('[data-tab="contar"]'); await a.click("#gear"); await a.fill("#set-name", "Deivid"); await a.keyboard.press("Escape");
    await x.waitForFunction(() => document.querySelector(".players").innerText.includes("Deivid"), null, { timeout: 15000 });
    // borrar el nombre no te saca
    await a.click("#gear"); await a.fill("#set-name", ""); await a.keyboard.press("Escape"); ok((await st(a)).settings.name === "Deivid", "nombre vacío se ignora en mesa");
    // invitación a otra mesa estando en una
    await a.goto(B + "/?mesa=ABCDE"); await a.waitForSelector("text=Ya estás en una mesa"); await a.click("text=Cancelar"); ok((await st(a)).room.code === code, "sigue en su mesa");
    await A.c.close(); await Z.c.close(); await X.c.close();
  });

  await T("enlace de una mesa de otro día", async () => {
    const C = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", code = Array.from({ length: 5 }, () => C[Math.floor(Math.random() * C.length)]).join("");
    const P = (i, v) => ({ id: String(i).padStart(16, "0"), owner: String(i).padStart(16, "0"), name: i === 1 ? "Ayer" : "Hoy", n: 5, v, left: false, done: i === 1 });
    const api = (players) => fetch(B + "/api/mesa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, players }) });
    await api([P(1, Date.now() - 30 * 3600e3)]);
    const { c, p } = await open(); await p.goto(B + "/?mesa=" + code); await p.fill("#mesa-name", "Luis"); await p.click("button:has-text('Unirme')");
    await p.waitForSelector("text=No encuentro esa mesa"); ok(!(await p.$(".ticket")), "no entra con la gente de ayer");
    await api([P(2, Date.now())]); await p.click("button:has-text('Unirme')"); await p.waitForSelector(".ticket"); await p.waitForTimeout(4500);
    const names = await p.$$eval(".player", (l) => l.map((x) => x.textContent)); ok(names.some((t) => t.includes("Hoy")) && !names.some((t) => t.includes("Ayer")), "solo la de hoy " + JSON.stringify(names));
    await c.close();
  });

  await T("he acabado", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(9)]: D({ pieza: 60 }) }) });
    await add(p, 8); await add(p, 4);
    await p.click("#finish"); ok((await p.innerText("dialog")).includes("12 piezas"), "dice cuántas"); await p.click("text=Seguir comiendo"); await p.waitForSelector("dialog", { state: "detached" }); ok(await p.isVisible("#stage"), "cancelar sigue");
    await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])");
    ok(await p.isHidden("#stage") && await p.isHidden("#pad") && await p.isHidden("#finish"), "no se puede contar");
    ok((await p.textContent("#ended-count")) === "12" && (await p.textContent("#ended-hint")).includes("48 piezas del récord"), await p.textContent("#ended-hint"));
    await p.reload(); ok(await p.isVisible("#ended"), "sigue acabada al recargar");
    await p.click("text=Ver resumen y compartir"); ok((await p.inputValue("#day-n")) === "12", "resumen"); await p.keyboard.press("Escape"); await p.waitForSelector("dialog", { state: "detached" });
    await p.click("text=Seguir contando"); ok((await cnt(p)) === "12", "reabre"); for (let i = 0; i < 4; i++) await p.click("#undo"); ok((await cnt(p)) === "8", "deshacer al reabrir " + (await cnt(p)));
    await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])");
    await p.click("text=Empezar otra comida"); ok((await cnt(p)) === "0", "de cero"); ok(await p.isDisabled("#undo"), "no deshace la anterior");
    await add(p, 2); ok((await cnt(p)) === "2" && (await p.textContent("#hint")).includes("10 hoy"), await p.textContent("#hint"));
    await p.reload(); ok((await cnt(p)) === "2", "comida 2 persiste");
    await p.click('[data-tab="historial"]'); ok((await p.textContent(".row .n")) === "10", "el día suma las dos");
    await p.click(".row"); await p.fill("#day-n", "9"); await p.keyboard.press("Escape"); await p.waitForSelector("dialog", { state: "detached" }); await p.click('[data-tab="contar"]'); ok((await cnt(p)) === "1", "corregir quita de la actual " + (await cnt(p)));
    await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])"); await p.click('[data-tab="historial"]'); await p.click(".row"); await p.click('[data-act="delete"]'); await p.click('[data-act="yes"]'); await p.waitForSelector("dialog", { state: "detached" }); await p.click('[data-tab="contar"]'); await p.waitForSelector("#view-contar:not([hidden])"); ok(await p.isVisible("#stage") && (await cnt(p)) === "0", "borrar el día reinicia");
    await c.close();
  });

  await T("he acabado en la mesa", async () => {
    const A = await open(), Z = await open(); const a = A.p, z = Z.p;
    await add(a, 8); await a.click('[data-tab="mesa"]'); await a.fill("#mesa-name", "David"); await a.click("text=Crear mesa"); await a.waitForSelector(".status.on"); const code = (await a.textContent(".ticket .code")).trim();
    await a.click("text=Añadir a alguien sin móvil"); await a.fill("#guest-name", "Abuela"); await a.keyboard.press("Enter"); await a.waitForSelector("dialog", { state: "detached" });
    await z.goto(B + "/?mesa=" + code); await z.fill("#mesa-name", "Ana"); await z.click("button:has-text('Unirme')"); await z.waitForSelector(".ticket"); await z.click('[data-tab="contar"]'); await add(z, 4);
    await a.waitForSelector(".player:has-text('Ana'):has-text('4')", { timeout: 15000 });
    await a.click('#view-mesa [data-act="finish"]'); await a.click('[data-act="yes"]'); await a.waitForSelector("#ended:not([hidden])");
    await z.click('[data-tab="mesa"]'); await z.waitForFunction(() => /David\s+\(ha acabado\)/.test(document.querySelector(".players").innerText) && /Abuela\s+\(ha acabado\)/.test(document.querySelector(".players").innerText), null, { timeout: 15000 });
    ok(!(await z.innerText("#view-mesa")).includes("Mesa terminada"), "Ana sigue");
    await z.click('[data-tab="contar"]'); await add(z, 8); await z.click("#finish"); await z.click('[data-act="yes"]'); await z.waitForSelector("#ended:not([hidden])");
    await a.click('[data-tab="mesa"]'); await a.waitForSelector("text=Mesa terminada. Gana Ana con 12 piezas", { timeout: 15000 });
    await z.click("text=Seguir contando"); await a.waitForFunction(() => !document.querySelector("#view-mesa").innerText.includes("Mesa terminada"), null, { timeout: 15000 });
    await z.click("#finish"); await z.click('[data-act="yes"]'); await z.waitForSelector("#ended:not([hidden])");
    // otra comida: sale de la mesa pero los demás conservan su resultado
    await z.click("text=Empezar otra comida"); ok((await st(z)).room === null, "fuera de la mesa"); await a.waitForTimeout(3500); ok((await a.innerText(".players")).includes("Ana"), "sigue saliendo Ana"); ok((await a.innerText(".players")).includes("12"), "con sus 12");
    // acabado y creando mesa nueva: pregunta
    await a.click("text=Salir de la mesa"); await a.click('[data-act="yes"]'); await a.waitForSelector("#mesa-code"); await a.click("text=Crear mesa"); await a.waitForSelector("text=Ya habías acabado"); await a.click("dialog >> text=Cancelar"); await a.waitForSelector("dialog", { state: "detached" }); ok((await st(a)).room === null, "cancelar no crea");
    await a.click("text=Crear mesa"); await a.click("text=Con las 8 de antes"); await a.waitForSelector(".ticket"); ok((await a.innerText(".players")).includes("8"), "con 8");
    await a.click("text=Salir de la mesa"); await a.click('[data-act="yes"]'); await a.waitForSelector("#mesa-code"); await a.click("text=Crear mesa"); await a.click("text=Empezar de cero"); await a.waitForSelector(".ticket"); ok((await a.textContent(".player .n")) === "0", "de cero"); await a.click('[data-tab="contar"]'); ok((await cnt(a)) === "0", "contador 0");
    await A.c.close(); await Z.c.close();
  });

  await T("correcciones de la revisión", async () => {
    // escribir el total no rompe la comida terminada
    let { c, p } = await open();
    await add(p, 20);
    await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])"); await p.click("text=Empezar otra comida"); await add(p, 4); await p.click("#stage"); await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])");
    await p.click("text=Ver resumen"); await p.click("#day-n"); await p.waitForTimeout(80); await p.keyboard.type("26"); await p.keyboard.press("Escape"); await p.waitForSelector("dialog", { state: "detached" });
    ok(await p.isVisible("#ended") && (await p.textContent("#ended-count")) === "6", "25→26 deja 6 y acabada: " + (await p.textContent("#ended-count")));
    await p.click("text=Empezar otra comida"); await openToday(p); await p.click('[data-act="minus"]'); await p.click('[data-act="plus-one"]'); await p.keyboard.press("Escape"); await p.waitForSelector("dialog", { state: "detached" }); await p.click('[data-tab="contar"]'); await p.waitForSelector("#view-contar:not([hidden])"); ok((await cnt(p)) === "0", "menos y más deja 0: " + (await cnt(p)));
    // doble toque
    await add(p, 4); const q = await p.locator("#finish").boundingBox(); await p.mouse.dblclick(q.x + q.width / 2, q.y + q.height / 2, { delay: 30 }); await p.waitForTimeout(700); ok(await p.isVisible("dialog") && await p.isHidden("#ended"), "doble toque no acaba"); await p.click("text=Seguir comiendo"); await c.close();
    {
      const o = await open({ vp: { width: 390, height: 844 }, seed: seeded({ [daysAgo(2)]: D({ nigiri: 20, maki: 6 }) }) }), g = o.p;
      const dbl = async (l, fx) => { const q = await g.locator(l).first().boundingBox(); const X = q.x + q.width * fx, Y = q.y + q.height / 2; await g.touchscreen.tap(X, Y); await g.waitForTimeout(150); await g.touchscreen.tap(X, Y); await g.waitForTimeout(600); };
      await g.click('[data-tab="historial"]'); await g.waitForSelector(".row");
      for (const fx of [0.12, 0.5, 0.88]) { await dbl(".row", fx); ok((await g.inputValue("#day-n")) === "26", "doble toque en fila " + fx); await g.keyboard.press("Escape"); await g.waitForSelector("dialog", { state: "detached" }); }
      await g.click(".row"); await g.click("#day-n"); await g.waitForTimeout(80); await g.keyboard.press("End"); await g.keyboard.press("Backspace"); await g.keyboard.press("Backspace"); ok((await g.inputValue("#day-n")) === "", "vacío"); await g.click('[data-act="close-sheet"]'); await g.waitForSelector("dialog", { state: "detached" });
      { const t = (await st(g)).days[daysAgo(2)].types; ok(t.pieza === 26, "borrar dígitos y cerrar no pierde nada " + JSON.stringify(t)); }
      await g.click('[data-tab="contar"]'); await g.waitForSelector("#view-contar:not([hidden])"); await add(g, 4);
      for (const t of ["resume-meal", "new-meal"]) { await g.click("#finish"); await g.click('[data-act="yes"]'); await g.waitForSelector("#ended:not([hidden])"); await g.waitForTimeout(400); await dbl(`[data-act="${t}"]`, 0.5); ok((await st(g)).days[daysAgo(0)].types.pieza === 4, "doble toque en " + t + JSON.stringify((await st(g)).days[daysAgo(0)].types)); }
      await o.c.close();
    }
    {
      // OK del teclado al llegar por QR se une a esa mesa; volver antes de entregar la salida no pierde al invitado
      const O = await open(), G = await open(); const o = O.p, g = G.p;
      await o.click('[data-tab="mesa"]'); await o.fill("#mesa-name", "Zoe"); await o.click("text=Crear mesa"); await o.waitForSelector(".status.on"); const k = (await o.textContent(".ticket .code")).trim();
      await g.goto(B + "/?mesa=" + k); await g.fill("#mesa-name", "Gil"); await g.press("#mesa-name", "Enter"); await g.waitForSelector(".ticket"); ok((await g.textContent(".ticket .code")).trim() === k, "Intro se une a la del QR");
      await o.click("text=Añadir a alguien sin móvil"); await o.fill("#guest-name", "Abu"); await o.keyboard.press("Enter"); await o.waitForSelector("dialog", { state: "detached" }); await g.waitForSelector(".player:has-text('Abu')", { timeout: 15000 });
      await o.route("**/api/mesa", (r) => r.abort()); for (let i = 0; i < 7; i++) await o.click('[data-act="guest-plus"]'); await o.click("text=Salir de la mesa"); await o.click('[data-act="yes"]'); await o.waitForSelector("#mesa-code"); await o.waitForTimeout(400); await o.unroute("**/api/mesa");
      await o.fill("#mesa-code", k); await o.click("button:has-text('Unirme')"); await o.waitForSelector(".ticket"); await g.waitForFunction(() => [...document.querySelectorAll(".player")].some((p) => p.textContent.includes("Abu") && p.querySelector(".n").textContent === "7"), null, { timeout: 15000 }); ok(true);
      await O.c.close(); await G.c.close();
    }
    // ganador que sale tras acabar sigue saliendo; salir sin cobertura se entrega al volver; enlace a mesa inexistente no te echa
    const A = await open(), Z = await open(), X = await open(); const a = A.p, z = Z.p, x = X.p;
    await add(a, 8); await a.click('[data-tab="mesa"]'); await a.fill("#mesa-name", "Ana"); await a.click("text=Crear mesa"); await a.waitForSelector(".status.on"); const code = (await a.textContent(".ticket .code")).trim();
    for (const [pg, nm] of [[z, "Bob"], [x, "Cris"]]) { await add(pg, 2); await pg.goto(B + "/?mesa=" + code); await pg.fill("#mesa-name", nm); await pg.click("button:has-text('Unirme')"); await pg.waitForSelector(".ticket"); }
    await z.waitForFunction(() => document.querySelectorAll(".player").length === 3, null, { timeout: 15000 });
    await x.click("text=Añadir a alguien sin móvil"); await x.fill("#guest-name", "Abuela"); await x.keyboard.press("Enter"); await x.waitForSelector("dialog", { state: "detached" }); await x.click('[data-act="guest-plus"]');
    await x.goto(B + "/?mesa=ZZZZ9"); await x.click("text=Cambiar de mesa"); await x.waitForSelector("text=Sigues en " + code); ok((await st(x)).room.code === code && (await x.innerText(".players")).includes("Abuela"), "enlace malo no te saca");
    await a.click('#view-mesa [data-act="finish"]'); await a.click('[data-act="yes"]'); await a.waitForSelector("#ended:not([hidden])"); await a.click('[data-tab="mesa"]'); await a.click("text=Salir de la mesa"); await a.click('[data-act="yes"]'); await a.waitForSelector("#mesa-code");
    await z.waitForFunction(() => /Ana\s+\(ha acabado\)/.test(document.querySelector(".players").innerText), null, { timeout: 15000 });
    await X.c.setOffline(true); await x.click("text=Salir de la mesa"); await x.click('[data-act="yes"]'); await x.waitForSelector("#mesa-code"); await x.waitForTimeout(600); ok((await st(x)).leaving.length === 1, "salida pendiente"); await X.c.setOffline(false);
    await z.waitForFunction(() => !document.querySelector(".players").innerText.includes("Cris"), null, { timeout: 30000 }); await x.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).leaving.length === 0, KEY, { timeout: 20000 });
    await z.click('#view-mesa [data-act="finish"]'); await z.click('[data-act="yes"]'); await z.waitForSelector("#ended:not([hidden])"); await z.click('[data-tab="mesa"]'); await z.waitForSelector("text=Mesa terminada. Gana Ana con 8 piezas"); ok(true);
    // cambiar de mesa de verdad
    await x.fill("#mesa-name", "Cris"); await x.click("text=Crear mesa"); await x.waitForSelector(".status.on"); const c2 = (await x.textContent(".ticket .code")).trim(); await z.goto(B + "/?mesa=" + c2); await z.click("text=Cambiar de mesa"); await z.click("text=Empezar de cero"); await z.waitForFunction((k) => document.querySelector(".ticket .code")?.textContent.trim() === k, c2); ok((await st(z)).meal.done === false && (await z.innerText(".players")).includes("Bob"), "cambia de mesa");
    for (const o of [A, Z, X]) await o.c.close();
    // apaisado bajo
    for (const [vw, vh] of [[568, 320], [740, 320], [844, 340]]) { const o = await open({ vp: { width: vw, height: vh }, seed: seeded({ [daysAgo(0)]: D({ pieza: 188 }), [daysAgo(4)]: D({ maki: 200 }) }) }); const g = await o.p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { hint: r("#hint").bottom, pad: r("#pad").top, count: r("#count").top, top: r(".top").bottom, fin: r("#finish").bottom, tabs: r(".tabs").top }; }); ok(g.hint <= g.pad + 1 && g.count >= g.top - 6 && g.fin <= g.tabs + 1, "apaisado " + vw + JSON.stringify(g)); await o.p.screenshot({ path: tmp(`l-${bn}-${vw}.png`) }); await o.c.close(); }
  });

  await T("traer días por enlace", async () => {
    const data = Buffer.from(JSON.stringify({ app: "chuchi", v: 1, days: { [daysAgo(1)]: D({ maki: 46 }, { place: "Añoranza 寿司" }) } })).toString("base64url");
    const { c, p } = await open({ path: "/#traer=" + data }); await p.waitForSelector("text=¿Traer tus días aquí?"); ok(!p.url().includes("traer"), "url limpia"); await p.click('[data-act="yes"]'); await p.waitForSelector(".row"); ok((await p.innerText(".row")).includes("Añoranza 寿司") && (await p.textContent(".row .n")) === "46", "traído");
    await p.evaluate(() => location.hash = "traer=%%%mal"); await p.waitForSelector("text=no trae ninguna copia"); await c.close();
  });

  await T("cambio de día con la app abierta (5:00)", async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 760 }, locale: "es-ES", timezoneId: "Europe/Madrid", serviceWorkers: "block" });
    const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.clock.install({ time: new Date("2026-11-23T23:50:00+01:00") });
    await p.goto(B); await add(p, 8);
    await p.clock.setFixedTime(new Date("2026-11-24T00:30:00+01:00")); await p.click("#stage"); ok((await cnt(p)) === "9", "00:30 sigue en la misma cena");
    await p.clock.setFixedTime(new Date("2026-11-24T13:00:00+01:00")); await p.click("#stage"); ok((await cnt(p)) === "1", "día nuevo");
    const s = await st(p); ok(Object.keys(s.days).sort().join() === "2026-11-23,2026-11-24", Object.keys(s.days).join());
    await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])"); await p.clock.setFixedTime(new Date("2026-11-25T14:00:00+01:00")); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForSelector("#stage:not([hidden])"); ok((await cnt(p)) === "0", "acabada ayer, hoy empieza a 0");
    await c.close();
  });

  await T("datos corruptos y almacenamiento bloqueado", async () => {
    const r = await open({ seed: "{{{{" }); await r.p.click("#stage"); ok((await cnt(r.p)) === "1", "corrupto"); await r.c.close();
    const r2 = await open({ seed: '{"days":{"2026-11-01":{"types":{"maki":"x"}}},"undo":[1],"settings":{"theme":"rosa"}}' }); await r2.p.click("#stage"); ok((await cnt(r2.p)) === "1", "raro"); await r2.c.close();
    const c = await b.newContext({ serviceWorkers: "block" }); await c.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; });
    const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto(B); await p.click("#stage"); ok((await cnt(p)) === "1", "sin guardar"); ok(await p.isVisible("text=no deja guardar"), "avisa"); await c.close();
  });

  await T("límite 999", async () => {
    const { c, p } = await open({ seed: seeded({ [daysAgo(0)]: D({ pieza: 995 }) }) });
    await add(p, 8); ok((await cnt(p)) === "999", "999"); await p.click("#stage"); await p.waitForSelector("text=El máximo son 999");
    const w = await p.locator("#count").boundingBox(); ok(w.x >= 0 && w.x + w.width <= 390, "cabe 999"); await c.close();
  });

  await T("dos pestañas a la vez", async () => {
    const { c, p } = await open(); const q = await c.newPage(); await q.goto(B); await p.click("#stage"); await q.waitForFunction(() => document.querySelector("#count").textContent === "1"); await q.click("#stage"); await p.waitForFunction(() => document.querySelector("#count").textContent === "2"); ok(true); await c.close();
  });

  await T("atrás del navegador y tema", async () => {
    const { c, p } = await open(); await p.click('[data-tab="historial"]'); await p.click('[data-tab="mesa"]'); await p.goBack(); await p.waitForTimeout(150); ok(await p.isVisible("#view-historial"), "atrás"); await p.goBack(); await p.waitForTimeout(150); ok(await p.isVisible("#view-contar"), "atrás 2");
    await p.click("#gear"); await p.selectOption("#set-theme", "dark"); await p.keyboard.press("Escape"); await p.reload(); ok((await p.getAttribute("html", "data-theme")) === "dark", "oscuro"); await p.goto(B + "/privacidad"); ok(await p.isVisible("h1:has-text('Privacidad')"), "privacidad"); await c.close();
  });

  for (const vp of [[320, 480], [320, 568], [360, 640], [375, 667], [430, 932], [844, 390], [768, 1024], [1366, 768]]) {
    await T(`tamaño ${vp.join("x")}`, async () => {
      const { c, p } = await open({ vp: { width: vp[0], height: vp[1] }, seed: seeded({ [daysAgo(0)]: D({ pieza: 188 }), [daysAgo(4)]: D({ maki: 200 }, { place: "Sumo" }) }) });
      const bad = () => p.evaluate(() => {
        const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push("scroll-x");
        const r = (s) => document.querySelector(s)?.getBoundingClientRect();
        const els = ["#count", "#hint", "#stage", "#undo", "#gear", "#finish", ".tabs", "#plate", ".brand"].filter((s) => document.querySelector(s)?.offsetParent && r(s).height);
        for (const s of els) { const q = r(s); if (q.left < -1 || q.right > innerWidth + 1 || q.top < -1 || q.bottom > innerHeight + 1) out.push(s + JSON.stringify(q)); }
        const c = r("#count"), st = r("#stage"), pl = document.querySelector("#plate").offsetParent ? r("#plate") : null;
        if (c.height && c.top < st.top - 12) out.push("count se sale " + c.top + " " + st.top); if (pl && pl.height && pl.bottom > st.bottom + 1) out.push("plato se sale " + pl.bottom + " " + st.bottom);
        return out; });
      ok((await bad()).length === 0, (await bad()).join(" ; "));
      await p.screenshot({ path: tmp(`v-${bn}-${vp.join("x")}.png`) });
      await p.evaluate(() => location.hash = "contar"); await p.click("#finish"); await p.click('[data-act="yes"]'); await p.waitForSelector("#ended:not([hidden])"); await p.screenshot({ path: tmp(`e-${bn}-${vp.join("x")}.png`) });
      for (const t of ["open-today", "new-meal", "resume-meal"]) { const l = p.locator(`#ended [data-act="${t}"]`); await l.scrollIntoViewIfNeeded(); const q = await l.boundingBox(); ok(q.x >= 0 && q.x + q.width <= vp[0] && q.y >= 0 && q.y + q.height <= vp[1], "botón final " + t + JSON.stringify(q)); }
      { const q = await p.evaluate(() => { const e = document.querySelector("#ended"); e.scrollTop = 0; return [e.querySelector("h2").getBoundingClientRect().top, e.getBoundingClientRect().top]; }); ok(q[0] >= q[1] - 1, "título final cortado " + q); }
      await p.click('#ended [data-act="resume-meal"]');
      await p.click('[data-tab="historial"]'); const over = await p.evaluate(() => [...document.querySelectorAll("#view-historial *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length); ok(over === 0, "historial se sale");
      await openToday(p); await p.waitForTimeout(350); const d = await p.locator("dialog").boundingBox(); ok(d.y >= 0 && d.x >= 0 && d.x + d.width <= vp[0] + 1, "panel " + JSON.stringify(d)); await p.locator('[data-act="delete"]').scrollIntoViewIfNeeded(); ok(await p.isVisible('[data-act="delete"]'), "se llega al final del panel");
      await c.close();
    });
  }

  if (bn === "chrome")
    await T("sin conexión (service worker)", async () => {
      const { c, p } = await open({ sw: true }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(1500); await add(p, 8);
      await c.setOffline(true); await p.reload(); ok((await cnt(p)) === "8", "recarga offline"); await p.click("#stage"); ok((await cnt(p)) === "9", "cuenta offline");
      await p.goto(B + "/?mesa=ABCDE"); ok(await p.isVisible("#mesa-code"), "invitación offline"); await p.fill("#mesa-name", "Yo"); await p.click("button:has-text('Unirme')"); await p.waitForSelector("text=No hay conexión");
      await p.click("text=Crear mesa"); await p.waitForSelector(".ticket"); ok(await p.isVisible("text=Sin conexión por ahora"), "mesa creada offline"); await c.setOffline(false); await p.waitForSelector(".status.on", { timeout: 25000 });
      await p.goto(B + "/privacidad"); await c.close();
    });
  ok(errs.length === 0, "errores JS: " + [...new Set(errs)].join(" | "));
  await b.close();
}
console.log(`\n${pass} bien, ${fail} mal`);
process.exit(fail ? 1 : 0);
