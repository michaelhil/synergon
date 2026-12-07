// The shader programs of the 3D view (2026-12-03). A program is what a first visit waits for: 0.1 to 0.7 s each on a machine that has
// never seen it, so that a few more of them in a release are seconds more. In the control-room demo in headless Chrome:
//   counts        programs linked and drawn before all seven people are there (LINKED, DRAWN below; 50 and 41 before the queue)
//   the queue     nothing is drawn with a program that is not finished yet, but the six that make the studio environment
//   the table     switching the light, another ceiling grid, a third and a fourth desk link no program (light-table.ts)
//   a first visit with a driver made slow (each program "ready" only SLOW_MS after it was asked for): the whole room in the first look
//                 before the first person, its grid included; nobody in it before everything of them is built; the fade, and a camera
//                 move that ends it at once; then the full look, and nothing drawn at rest
//   poses         whoever is drawn stands or sits as they stay: no joint of anybody moves after the drawing they first appear in, also of two
//                 who look at each other and of one who points at a screen (until 2026-12-03 the pointing man of the demo stood with his
//                 arms down for 2 to 3 s on a first visit and then jumped)
//   a lost graphics context, in the full look and in the middle of a first visit, given back at once and later, and a program that cannot be
//                 built: the full look comes, and nothing is drawn after it
//   edits         somebody stands up, and another edit comes before the programs for that are there: the full look comes back
//   a camera that never rests: the people come all the same, and the frames that held the view for over 100 ms are few
//   design mode   switching it on links one program for its six looks and one for their edge lines (the outlines' two), confirming, assigning, outlining, the badges-only look and a desk added
//                 none; every asset and the room wear a look; switching it off gives the same picture as before; ten times on and off
//                 leave the graphics chip's geometries and textures as they were
// `bun tools/room-programs-check.ts <case> ...` runs some of them (the names of CASES).
//   a returning one, its browser's caches full: never a drawing in the first look (not on a CI runner, which compiles in software)
// Says its counts in the last line; a release that needs more programs changes LINKED and DRAWN with its reason.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";

const LINKED = 39, DRAWN = 38, SLOW_MS = 120;
/** Every drawing of the view: where each drawn person's joints are; kept when one moved by more than 0.05 mm. */
const POSES = String.raw`(() => { if (window.top !== window) return; const X = window.__poses = {}, hook = () => { const s = window.__synergonView?.scene?.(); if (!s) { setTimeout(hook, 5); return; }
  s.onAfterRender = (r, _s, camera) => { if (!camera.layers.isEnabled(0)) return; s.traverseVisible(o => { const id = o.userData.roomPerson ?? o.userData.roomOperator; if (id === undefined || o.name !== 'person') return;
    let drawn = false; const now = {}; o.traverse(b => { if (b.isSkinnedMesh && b.visible && b.layers.mask) drawn = true; if (b.isBone) now[b.name] = b.matrixWorld.elements.slice(12, 15); }); if (!drawn) return;
    const l = X[id] ??= [], last = l.at(-1)?.now; let far = 0, joint = ''; if (last) for (const n in now) { const d = Math.hypot(...now[n].map((v, k) => v - last[n][k])); if (d > far) { far = d; joint = n; } } if (!last || far > 5e-5) l.push({ joint, mm: Math.round(far * 1000), now }); }); }; }; hook(); })()`;
const HOOK = (slow: number) => String.raw`(() => { if (window.top !== window) return;
  const P = WebGL2RenderingContext.prototype, X = window.__programs = { linked: 0, drawn: 0, early: [], before: null, names: [] }, at = new WeakMap(), seen = new WeakSet(), names = new WeakMap(), text = new WeakMap(); let cur = null;
  const wrap = (n, f) => { const g = P[n]; P[n] = function (...a) { return f.call(this, g, a); }; }, DONE = 0x91B1, status = P.getProgramParameter;
  wrap('shaderSource', function (g, a) { text.set(a[0], (/SHADER_NAME (\S+)/.exec(a[1]) ?? [])[1] ?? (/LAB_\w+|PMREM\w*/.exec(a[1]) ?? [])[0] ?? ''); return g.apply(this, a); });
  wrap('attachShader', function (g, a) { names.set(a[0], text.get(a[1]) || names.get(a[0]) || ''); return g.apply(this, a); });
  wrap('linkProgram', function (g, a) { X.linked++; X.names.push(names.get(a[0])); at.set(a[0], performance.now()); return g.apply(this, a); });
  wrap('getProgramParameter', function (g, a) { return a[1] === DONE && performance.now() - at.get(a[0]) < (window.__slow ?? ${slow}) ? false : g.apply(this, a); });
  wrap('useProgram', function (g, a) { cur = a[0]; return g.apply(this, a); });
  for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(n, function (g, a) {
    if (cur && !seen.has(cur)) { seen.add(cur); X.drawn++; if (performance.now() - at.get(cur) < (window.__slow ?? ${slow}) || !status.call(this, cur, DONE)) X.early.push(names.get(cur)); } return g.apply(this, a); });
  new MutationObserver(() => { const s = document.querySelector('.rv-stage'), o = document.querySelector('.rv-orbit'); if (!s || !o) return; const people = (s.dataset.people ?? '').split(' ').filter(Boolean).length, objects = (o.dataset.objects ?? '').split(' ').filter(Boolean).length;
    X.room ??= objects >= 10 ? { people, look: s.dataset.look } : undefined; if (people === 7) X.before ??= { linked: X.linked, drawn: X.drawn }; if (document.querySelector('.rv-first-look')) X.veil ??= { people, at: performance.now() }; })
    .observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-people', 'data-objects', 'data-look', 'style'] }); })()`;
const temp = mkdtempSync(join(tmpdir(), "synergon-programs-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin, browser = await Browser.launch();
const post = async (path: string, body: object) => { const r = await (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as any; assert(r.ok ?? r.scene, JSON.stringify(r).slice(0, 300)); return r; };
const FULL = "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7 && document.querySelector('.rv-stage').dataset.look === 'full'";
const programs = (page: Page) => page.evaluate("window.__programs") as Promise<{ linked: number; drawn: number; early: string[]; before: { linked: number; drawn: number }; room?: { people: number; look: string }; veil?: { people: number } }>;
const counts = (page: Page) => page.evaluate("window.__synergonView.counts()") as Promise<{ renders: number; first: number }>;
const still = (page: Page) => page.waitFor(`(async () => { const n = window.__synergonView.counts().renders; await new Promise(r => setTimeout(r, 500)); return window.__synergonView.counts().renders === n && ${FULL}; })()`, "a view at rest", 60_000);
/** Nobody's joints moved after the drawing they first appeared in. */
async function posed(page: Page, what: string) {
  const all = await page.evaluate("Object.fromEntries(Object.entries(window.__poses).map(([id, l]) => [id, l.slice(1).map(p => p.joint + ' ' + p.mm + ' mm')]))") as Record<string, string[]>;
  assert.equal(Object.keys(all).length, 7, what + ": seven people drawn"); assert.deepEqual(Object.entries(all).filter(([, l]) => l.length), [], what + ": somebody was drawn in another pose first");
}
/** The view's graphics context lost and given back: `ms` after the page was told, at once for 0. */
const lose = (page: Page, ms: number) => page.evaluate(`(async () => { const c = document.querySelector('.rv-orbit canvas'), x = window.__lose ??= c.getContext('webgl2').getExtension('WEBGL_lose_context'), told = new Promise(r => c.addEventListener('webglcontextlost', r, { once: true })); x.loseContext(); await told; await new Promise(r => setTimeout(r, ${ms})); x.restoreContext(); })()`);
async function open(scene: string, slow = 0, query = "", script = "") {
  const page = await browser.page("about:blank"); await page.viewport(1280, 860);
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: HOOK(slow) }); await page.call("Page.addScriptToEvaluateOnNewDocument", { source: POSES + ";" + script }); await page.call("Page.navigate", { url: `${site}/workspaces/${scene}?person_idle=0${query}` });
  return page;
}
const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
let numbers = "";
const CASES: Record<string, () => Promise<void>> = {
  /** a first visit, the driver slow: the room in the first look, then the people, then the fade */
  first: async () => {
    const slow = await open(scene, SLOW_MS);
    await slow.waitFor(FULL, "the full look behind a slow driver", 180_000); await still(slow);
    const s = await programs(slow), drawnFirst = (await counts(slow)).first;
    assert(drawnFirst > 0, "the room was never drawn in the first look");
    assert.deepEqual(s.room, { people: 0, look: "first" }, "the whole room stands before the first person, in the first look");
    assert(s.veil && s.veil.people >= 1, "the first look fades out over the full one, the people first: " + JSON.stringify(s.veil));
    assert(!await slow.evaluate("document.querySelector('.rv-first-look')"), "the first look's last picture stays over the view");
    const early = s.early.filter(n => !/^PMREM/.test(n));
    assert(early.length <= 3, "drawn with programs that were not finished: " + s.early.join(", "));      // the studio environment's three lit ones
    await posed(slow, "a first visit");
    await slow.close();
    numbers += `; a slow driver's room stood in the first look before the first person (${drawnFirst} drawings)`;
  },
  /** two who look at each other, the graphics context lost and given back while they are built */
  lost: async () => {
    const other = await post("/api/projects/command", { id: "demo.open", args: {} }), set = (person: string, aims: object) => post(`/api/scenes/${other.scene}/command`, { id: "person.set", args: { person, aims } });
    await set("standing-1", { look: { person: "standing-2" } }); await set("standing-2", { look: { person: "standing-1" } });
    for (const [people, ms] of [[0, 0], [2, 0], [1, 1000]] as const) {
      const pair = await open(other.scene, SLOW_MS), what = `a context lost with ${people} people there and given back ${ms ? "a second later" : "at once"}`;
      await pair.waitFor(people ? `document.querySelector('.rv-stage')?.dataset.people?.split(' ').length >= ${people}` : "window.__programs.linked >= 12", what, 60_000);
      await lose(pair, ms); await pair.waitFor("document.querySelector('.rv-stage').dataset.look !== 'full'", "the view building again", 10_000);
      await pair.waitFor(FULL, "the full look after " + what, 60_000); await still(pair); await posed(pair, what + ", two who look at each other");
      await pair.close();
    }
  },
  /** somebody stands up, and another edit comes before the program for that is there */
  edits: async () => {
    // (alone in the room: whoever stands needs the shadow on the floor, which nobody there had)
    const { scene: alone } = await post("/api/projects/command", { id: "demo.open", args: {} }), command = (id: string, args: object) => post(`/api/scenes/${alone}/command`, { id, args });
    const all = (await (await fetch(`${site}/api/scenes/${alone}/state`)).json()) as any; for (const p of all.people) if (p.id !== "operator-a") await command("person.remove", { person: p.id });
    const ONE = "document.querySelector('.rv-stage')?.dataset.people === 'operator-a' && document.querySelector('.rv-stage').dataset.look === 'full'", page = await open(alone);
    await page.waitFor(ONE, "one person and the full look", 60_000); await page.evaluate("window.__slow = 900");
    await command("person.set", { person: "operator-a", stand: { x: 6, y: 6, heading: 90 } }); await Bun.sleep(350); const chair = all.instances.find((i: any) => i.id === "display-a"); await command("instances.move", { instance: "display-a", x: chair.x + .1 });
    await Bun.sleep(1200); await page.waitFor(ONE, "the full look after somebody stood up and something moved", 20_000);
    const n = (await counts(page)).renders; await Bun.sleep(800); assert.equal((await counts(page)).renders, n, "the view at rest draws nothing"); await page.close();
  },
  /** a camera that never rests: the queue does not wait for it for ever */
  moving: async () => {
    const page = await open(scene, SLOW_MS); await page.waitFor("!!window.__synergonView?.camera()", "the view", 30_000);
    await page.evaluate("(() => { let a = 0; window.__spin = setInterval(() => { const v = window.__synergonView, c = v.camera(); a += .01; const r = Math.hypot(c.position[0] - c.target[0], c.position[2] - c.target[2]); v.setCamera({ ...c, position: [c.target[0] + r * Math.cos(a), c.position[1], c.target[2] + r * Math.sin(a)] }); document.querySelector('.rv-orbit canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: a % .02 < .01 ? 1 : -1, bubbles: true, cancelable: true, clientX: 640, clientY: 430 })); }, 30); })()");
    await page.waitFor(FULL, "everybody, the camera never resting", 30_000); assert(await page.evaluate("window.__spin > 0"));
    await page.close();
  },
  /** a camera move ends the fade at once */
  fade: async () => {
    const moved = await open(scene, SLOW_MS);
    await moved.waitFor("document.querySelector('.rv-first-look')", "the fade", 180_000);
    await moved.evaluate("(() => { const c = window.__synergonView.camera(), m = { ...c, position: [c.position[0] + .2, c.position[1], c.position[2]] }; window.__synergonView.setCamera(m); const e = document.querySelector('.rv-orbit canvas'); e.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true, clientX: 700, clientY: 400 })); })()");
    await moved.waitFor("!document.querySelector('.rv-first-look')", "the fade ended by a camera move", 400);
    await moved.close();
  },
  /** the grid is in the first look (held there: ?look=first) */
  grid: async () => {
    const held = await open(scene, 0, "&look=first");
    await held.waitFor("document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7", "the people in a room held in the first look", 120_000);
    assert.equal(await held.evaluate("document.querySelector('.rv-stage').dataset.look"), "first");
    const lines = await held.evaluate(`(() => { const v = window.__synergonView, grid = v.scene().getObjectByName('room-grid'), a = v.frame().px, b = (grid.visible = false, v.frame().px); grid.visible = true; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 3) n++; return n; })()`) as number;
    assert(lines > 1000, `the first look's grid covers ${lines} pixels`);
    await held.close();
  },
  /** counts, and what a change of the light or another desk builds; the context lost in the full look; a returning visitor */
  counts: async () => {
    // (the wall display's model comes late: whoever looks and points at it waits for it)
    const state = await (await fetch(`${site}/api/scenes/${scene}/state`)).json() as any, release = (id: string) => state.instances.find((i: any) => i.id === id).release as string, wall = release("wall-display").split("#")[1]!;
    const page = await open(scene, 0, "", `(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (String(u.url ?? u).includes("${wall}/model.glb")) { window.__late = true; await new Promise(d => setTimeout(d, 3000)); } return r; }; })()`);
    await page.waitFor(FULL, "the demo", 120_000); assert(await page.evaluate("window.__late"), "the wall display's model was not held back"); await still(page);
    const p = await programs(page), { linked, drawn } = p.before;
    assert(linked <= LINKED && drawn <= DRAWN, `${linked} programs linked and ${drawn} drawn before all seven people are there (${LINKED} and ${DRAWN} allowed)`);
    await posed(page, "a returning visit");
    const n0 = (await counts(page)).renders; await Bun.sleep(1200); assert.equal((await counts(page)).renders, n0, "the view at rest draws nothing");
    const desk = release("desk-a"), command = (id: string, args: object) => post(`/api/scenes/${scene}/command`, { id, args });
    const before = (await programs(page)).linked, dim = (on: boolean) => page.waitFor(`document.querySelector('.rv-stage').classList.contains('rv-dim') === ${on}`, on ? "the lighting view" : "daylight", 3000);
    await page.evaluate("document.querySelector('.rw-lighting').click()"); await dim(false); await page.evaluate("document.querySelector('.rw-lighting').click()"); await dim(true);
    await command("lighting.set", { ceiling: { countX: 3, countY: 2 } }); await command("lighting.set", { ceiling: { on: false } }); await command("lighting.set", { ceiling: { on: true } });
    for (const [id, x, y] of [["desk-c", 6.6, 8.5], ["desk-d", 3.5, 10.5]] as const) { await command("instances.add", { release: desk, instance: id, x, y }); await page.waitFor(`document.querySelector('.rv-orbit').dataset.objects.split(' ').includes('${id}')`, id + " drawn", 30_000); }
    await still(page);
    assert.equal((await programs(page)).linked - before, 0, "programs linked by the light's switch, the ceiling's changes and two more desks");
    // a returning visitor: a scene opened again, every cache full; a busy machine gets three tries
    if (!process.env.CI) { let seen = 1; for (let k = 0; k < 3 && seen; k++) { const again = await open(scene); await again.waitFor(FULL, "the demo again", 120_000); seen = (await counts(again)).first; await again.close(); } assert.equal(seen, 0, "a returning visitor saw the first look three times"); }
    const errors = [...new Set(page.errors)]; assert.deepEqual(errors, []);
    // the context lost in the full look: the same picture again
    const picture = "(() => { const f = window.__synergonView.frame(), o = []; for (let i = 0; i < f.px.length; i += 4 * 997) o.push(f.px[i], f.px[i + 1], f.px[i + 2]); return o; })()";
    const was = await page.evaluate(picture) as number[]; await lose(page, 150); await page.waitFor("document.querySelector('.rv-stage').dataset.look !== 'full'", "the view building again", 10_000);
    await page.waitFor(FULL, "the full look after a lost context", 120_000); await still(page);
    const is = await page.evaluate(picture) as number[], off = is.filter((v, i) => Math.abs(v - was[i]!) > 2).length;
    assert(off < is.length * .001, `${off} of ${is.length} values differ after a lost context`);
    numbers = `${linked} linked, ${drawn} drawn before all seven people are there (${LINKED}, ${DRAWN} allowed); none for daylight, the ceiling, a third and a fourth desk${numbers}; a returning visitor never saw it`;
  },
  /** design mode: one program for its six looks, one for their edge lines and two for its outlines, none for its edits, outlines or the badges-only look,
   *  a badge over each object, outlines drawn, the same picture after it is off */
  design: async () => {
    const { scene: own } = await post("/api/projects/command", { id: "demo.open", args: {} }), command = (id: string, args: object) => post(`/api/scenes/${own}/command`, { id, args });
    const page = await open(own); await page.waitFor(FULL, "the demo", 120_000); await still(page);
    const picture = "(() => { const f = window.__synergonView.frame(), o = []; for (let i = 0; i < f.px.length; i += 4 * 997) o.push(f.px[i], f.px[i + 1], f.px[i + 2]); return o; })()";
    const worn = "(() => { let n = 0; window.__synergonView.scene().traverse(o => { if (o.isMesh && /^design-/.test(o.material.name)) n++; }); return n; })()";
    const was = await page.evaluate(picture) as number[], before = (await programs(page)).linked, button = "document.querySelector('.rw-tool[aria-label^=\"Design mode\"]')";
    await page.evaluate(button + ".click()"); await page.waitFor(worn + " > 100", "the room in design mode's looks", 30_000); await still(page);
    const switched = await programs(page) as any, on = switched.linked;
    assert(on - before <= 4, `switching design mode on linked ${on - before} programs (four allowed: the looks' one, the edge lines' one, the outlines' two): ${switched.names.slice(before).join(", ")}`);
    // the outline's colour (--dm-outline, #2563eb) in the picture: none before a row is pressed, a line round the objects after
    const blue = "(() => { const f = window.__synergonView.frame(); let n = 0; for (let i = 0; i < f.px.length; i += 4) if (f.px[i] < 70 && Math.abs(f.px[i + 1] - 99) < 30 && f.px[i + 2] > 200) n++; return n; })()";
    const unlined = await page.evaluate(blue) as number;
    assert(await page.evaluate("document.querySelectorAll('span.rv-dm-badge').length") as number >= 5, "a badge over each object");
    await command("design.set", { object: "desk-a", decisions: ["placement"], to: "confirmed" }); await command("design.set", { object: "room", decisions: ["floor"], to: "delegated", owner: "Architect" });
    await page.waitFor("!!document.querySelector('[data-focus=\"dm-show-waiting:architect\"]')", "the waiting group", 10_000);
    // a badge picks its object (the review one line, its decisions next), and back to the list
    await page.evaluate("document.querySelector('span.rv-dm-badge[data-instance=desk-a]').click()"); await page.waitFor("!!document.querySelector('.dm-review-compact') && !!document.querySelector('.dm-decisions')", "desk A picked by its badge", 10_000);
    await page.evaluate("document.querySelector('[data-focus=dm-back]').click()"); await page.waitFor("!!document.querySelector('[data-focus=dm-show-open]')", "the to-do list again", 10_000);
    await page.evaluate("document.querySelector('[data-focus=dm-show-open]').click()");
    await page.waitFor("document.querySelector('[data-focus=dm-show-open]')?.getAttribute('aria-pressed') === 'true'", "the unchecked group shown", 10_000); await still(page);
    { const p = await programs(page) as any; assert.equal(p.linked - on, 0, "programs linked by design edits and outlines: " + p.names.slice(on).join(", ")); }
    const lined = await page.evaluate(blue) as number;
    assert(lined > unlined + 1000, `the outlines drew ${lined - unlined} pixels of their colour`);
    // the badges-only look: every mesh with its own material, and back, without a program
    await page.evaluate("document.querySelector('[data-focus=dm-look-badges]').click()"); await page.waitFor(worn + " === 0", "the badges-only look", 10_000);
    await page.evaluate("document.querySelector('[data-focus=dm-look-colours]').click()"); await page.waitFor(worn + " > 100", "the colours again", 10_000); await still(page);
    assert.equal((await programs(page)).linked - on, 0, "programs linked by the badges-only look");
    await page.evaluate(button + ".click()"); await page.waitFor(worn + " === 0", "every mesh with its own material again", 10_000); await still(page);
    const is = await page.evaluate(picture) as number[], off = is.filter((v, i) => Math.abs(v - was[i]!) > 2).length;
    assert(off < is.length * .002, `${off} of ${is.length} values differ after design mode was switched off`);
    const memory = "JSON.stringify((({ geometries, textures }) => ({ geometries, textures }))(window.__synergonView.families().memory))", held = await page.evaluate(memory);
    for (let k = 0; k < 10; k++) { await page.evaluate(button + ".click()"); await page.waitFor(worn + " > 100", "design mode on again", 10_000); await page.evaluate(button + ".click()"); await page.waitFor(worn + " === 0", "design mode off again", 10_000); }
    await still(page); assert.equal(await page.evaluate(memory), held, "geometries and textures after design mode was switched on and off ten times");
    const desk = ((await (await fetch(`${site}/api/scenes/${own}/state`)).json()) as any).instances.find((i: any) => i.id === "desk-a").release;
    await page.evaluate(button + ".click()"); await page.waitFor(worn + " > 100", "design mode on", 10_000);
    await command("instances.add", { release: desk, instance: "desk-e", x: 6.6, y: 8.5 }); await page.waitFor("document.querySelector('.rv-orbit').dataset.objects.split(' ').includes('desk-e')", "a desk added", 30_000); await still(page);
    assert.equal((await programs(page)).linked - on, 0, "programs linked by a desk added while design mode is on");
    assert.deepEqual([...new Set(page.errors)], []);
    numbers += `; design mode ${on - before} programs on, none for its edits and outlines (${lined - unlined} outline pixels)`;
    await page.close();
  },
  /** a program that cannot be built keeps nobody waiting */
  broken: async () => {
    const broken = await open(scene, 0, "", "(() => { const P = WebGL2RenderingContext.prototype, f = P.shaderSource; P.shaderSource = function (s, t) { return f.call(this, s, /SHADER_NAME wood_light/.test(t) && /fragColor|FragColor/.test(t) ? 'broken' : t); }; })()");
    await broken.waitFor(FULL, "the full look with a program that cannot be built", 120_000);
    assert(broken.errors.some(e => /wood_light|Shader Error/.test(e)), "the broken program is reported");
  },
};
try {
  const asked = process.argv.slice(2), times: string[] = [];
  for (const [name, run] of Object.entries(CASES)) if (!asked.length || asked.includes(name)) { const t = Date.now(); await run(); times.push(`${name} ${Math.round((Date.now() - t) / 1000)} s`); }
  console.log("Programs: " + (numbers || "cases") + " (" + times.join(", ") + ")");
} finally { await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true }); }
process.exit(0);
