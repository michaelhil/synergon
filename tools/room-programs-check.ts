// The shader programs of the 3D view (2026-12-03). A program is what a first visit waits for: 0.1 to 0.7 s each on a machine that has
// never seen it, so that a few more of them in a release are seconds more. In the control-room demo in headless Chrome:
//   counts        programs linked and drawn before all seven people are there (LINKED, DRAWN below; 50 and 41 before the queue)
//   the queue     nothing is drawn with a program that is not finished yet, but the six that make the studio environment
//   the table     switching the light, another ceiling grid, a third and a fourth desk link no program (light-table.ts)
//   a first visit with a driver made slow (each program "ready" only SLOW_MS after it was asked for): the whole room in the first look
//                 before the first person, its grid included; nobody in it before everything of them is built; the fade, and a camera
//                 move that ends it at once; then the full look, and nothing drawn at rest
//   a returning one, its browser's caches full: never a drawing in the first look (not on a CI runner, which compiles in software)
// Says its counts in the last line; a release that needs more programs changes LINKED and DRAWN with its reason.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const LINKED = 39, DRAWN = 38, SLOW_MS = 120;
const HOOK = (slow: number) => String.raw`(() => { if (window.top !== window) return;
  const P = WebGL2RenderingContext.prototype, X = window.__programs = { linked: 0, drawn: 0, early: [], before: null }, at = new WeakMap(), seen = new WeakSet(), names = new WeakMap(), text = new WeakMap(); let cur = null;
  const wrap = (n, f) => { const g = P[n]; P[n] = function (...a) { return f.call(this, g, a); }; }, DONE = 0x91B1, status = P.getProgramParameter;
  wrap('shaderSource', function (g, a) { text.set(a[0], (/SHADER_NAME (\S+)/.exec(a[1]) ?? [])[1] ?? (/LAB_\w+|PMREM\w*/.exec(a[1]) ?? [])[0] ?? ''); return g.apply(this, a); });
  wrap('attachShader', function (g, a) { names.set(a[0], text.get(a[1]) || names.get(a[0]) || ''); return g.apply(this, a); });
  wrap('linkProgram', function (g, a) { X.linked++; at.set(a[0], performance.now()); return g.apply(this, a); });
  wrap('getProgramParameter', function (g, a) { return a[1] === DONE && performance.now() - at.get(a[0]) < ${slow} ? false : g.apply(this, a); });
  wrap('useProgram', function (g, a) { cur = a[0]; return g.apply(this, a); });
  for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(n, function (g, a) {
    if (cur && !seen.has(cur)) { seen.add(cur); X.drawn++; if (performance.now() - at.get(cur) < ${slow} || !status.call(this, cur, DONE)) X.early.push(names.get(cur)); } return g.apply(this, a); });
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
async function open(scene: string, slow = 0, query = "") {
  const page = await browser.page("about:blank"); await page.viewport(1280, 860);
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: HOOK(slow) }); await page.call("Page.navigate", { url: `${site}/workspaces/${scene}?person_idle=0${query}` });
  return page;
}
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });

  // a first visit, the driver slow: the room in the first look, then the people, then the fade
  const slow = await open(scene, SLOW_MS);
  await slow.waitFor(FULL, "the full look behind a slow driver", 180_000); await still(slow);
  const s = await programs(slow), drawnFirst = (await counts(slow)).first;
  assert(drawnFirst > 0, "the room was never drawn in the first look");
  assert.deepEqual(s.room, { people: 0, look: "first" }, "the whole room stands before the first person, in the first look");
  assert(s.veil && s.veil.people >= 1, "the first look fades out over the full one, the people first: " + JSON.stringify(s.veil));
  assert(!await slow.evaluate("document.querySelector('.rv-first-look')"), "the first look's last picture stays over the view");
  const early = s.early.filter(n => !/^PMREM/.test(n));
  assert(early.length <= 3, "drawn with programs that were not finished: " + s.early.join(", "));      // the studio environment's three lit ones
  await slow.close();

  // a camera move ends the fade at once
  const moved = await open(scene, SLOW_MS);
  await moved.waitFor("document.querySelector('.rv-first-look')", "the fade", 180_000);
  await moved.evaluate("(() => { const c = window.__synergonView.camera(), m = { ...c, position: [c.position[0] + .2, c.position[1], c.position[2]] }; window.__synergonView.setCamera(m); const e = document.querySelector('.rv-orbit canvas'); e.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true, clientX: 700, clientY: 400 })); })()");
  await moved.waitFor("!document.querySelector('.rv-first-look')", "the fade ended by a camera move", 400);
  await moved.close();

  // the grid is in the first look (held there: ?look=first)
  const held = await open(scene, 0, "&look=first");
  await held.waitFor("document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7", "the people in a room held in the first look", 120_000);
  assert.equal(await held.evaluate("document.querySelector('.rv-stage').dataset.look"), "first");
  const lines = await held.evaluate(`(() => { const v = window.__synergonView, grid = v.scene().getObjectByName('room-grid'), a = v.frame().px, b = (grid.visible = false, v.frame().px); grid.visible = true; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 3) n++; return n; })()`) as number;
  assert(lines > 1000, `the first look's grid covers ${lines} pixels`);
  await held.close();

  // counts, and what a change of the light or another desk builds
  const page = await open(scene);
  await page.waitFor(FULL, "the demo", 120_000); await still(page);
  const p = await programs(page), { linked, drawn } = p.before;
  assert(linked <= LINKED && drawn <= DRAWN, `${linked} programs linked and ${drawn} drawn before all seven people are there (${LINKED} and ${DRAWN} allowed)`);
  const n0 = (await counts(page)).renders; await Bun.sleep(1200); assert.equal((await counts(page)).renders, n0, "the view at rest draws nothing");
  const state = await (await fetch(`${site}/api/scenes/${scene}/state`)).json() as any, desk = state.instances.find((i: any) => i.id === "desk-a").release, command = (id: string, args: object) => post(`/api/scenes/${scene}/command`, { id, args });
  const before = (await programs(page)).linked, dim = (on: boolean) => page.waitFor(`document.querySelector('.rv-stage').classList.contains('rv-dim') === ${on}`, on ? "the lighting view" : "daylight", 3000);
  await page.evaluate("document.querySelector('.rw-lighting').click()"); await dim(false); await page.evaluate("document.querySelector('.rw-lighting').click()"); await dim(true);
  await command("lighting.set", { ceiling: { countX: 3, countY: 2 } }); await command("lighting.set", { ceiling: { on: false } }); await command("lighting.set", { ceiling: { on: true } });
  for (const [id, x, y] of [["desk-c", 6.6, 8.5], ["desk-d", 3.5, 10.5]] as const) { await command("instances.add", { release: desk, instance: id, x, y }); await page.waitFor(`document.querySelector('.rv-orbit').dataset.objects.split(' ').includes('${id}')`, id + " drawn", 30_000); }
  await still(page);
  assert.equal((await programs(page)).linked - before, 0, "programs linked by the light's switch, the ceiling's changes and two more desks");
  // a returning visitor: a scene opened again, every cache full; a busy machine gets three tries
  if (!process.env.CI) { let seen = 1; for (let k = 0; k < 3 && seen; k++) { const again = await open(scene); await again.waitFor(FULL, "the demo again", 120_000); seen = (await counts(again)).first; await again.close(); } assert.equal(seen, 0, "a returning visitor saw the first look three times"); }
  const errors = [...new Set(page.errors)]; assert.deepEqual(errors, []);
  console.log(`Programs: ${linked} linked, ${drawn} drawn before all seven people are there (${LINKED}, ${DRAWN} allowed); none for daylight, the ceiling, a third and a fourth desk; a slow driver's room stood in the first look before the first person (${drawnFirst} drawings), and a returning visitor never saw it`);
} finally { await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true }); }
process.exit(0);
