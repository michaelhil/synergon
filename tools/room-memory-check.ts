// What the 3D room holds only while it needs it (2026-12-03), in headless Chrome on the control-room demo:
//   decoders      the people's decoder workers end a while after the last file they decoded (here 2 s instead of the
//                 [runtime] decoders_keep of a visitor), every one of them
//   pictures      the pictures behind the textures drawn (the assets' decoded pictures, the levels of the people's textures,
//                 the body masks) are let go of once the graphics chip has them, and none was ever uploaded empty
//   shadow maps   no colour picture of four bytes a texel beside a shadow's depth map
//   still works   a click selects a person and an asset (picking reads the geometry the page keeps);
//                 a person of another package added afterwards is loaded and drawn: the workers start again and end again;
//                 a close view exchanges a package's textures for the whole ones: again, and their levels go as well
//   lost context  the graphics context lost and given back: the pictures are fetched again before anything is drawn, the
//                 picture is the same, and they are let go of again
// Says its counts in the last line.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const KEEP_S = 2;
/** A scene of one's own in daylight is drawn: at most this share of the view is the background colour (60 % on 2026-12-03; drawn empty, nearly all). */
const DAY_BARE = 0.8, THREE_RED = 1028;
/** In every page before its scripts: the workers made and ended (a transcoder is terminated; a meshopt decoder is told to
 *  end itself with a message that has no `id`), and the storage of every 2D texture of a shadow map's size. */
const HOOK = String.raw`(() => { if (window.top !== window) return;
  const X = window.__held = { made: 0, ended: 0, storage: [] }, W = window.Worker;
  window.Worker = class extends W {
    constructor(...a) { super(...a); X.made++; }
    terminate() { if (!this.__ended) { this.__ended = true; X.ended++; } super.terminate(); }
    postMessage(m, ...r) { if (m && typeof m === 'object' && !Object.keys(m).length && !this.__ended) { this.__ended = true; X.ended++; } return super.postMessage(m, ...r); }
  };
  // a depth map is given its room with texStorage2D, a render target's colour picture with texImage2D and no data
  const P = WebGL2RenderingContext.prototype, f = P.texStorage2D, g = P.texImage2D, note = (w, h, format) => { if (w === h && (w === 2048 || w === 512)) X.storage.push(w + ' 0x' + format.toString(16)); };
  P.texStorage2D = function (target, levels, format, w, h) { if (levels === 1) note(w, h, format); return f.apply(this, arguments); };
  P.texImage2D = function (target, level, format, w, h, border, form, type, data) { if (arguments.length >= 9 && level === 0 && data == null) note(w, h, format); return g.apply(this, arguments); };
})()`;
const temp = mkdtempSync(join(tmpdir(), "synergon-memory-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin, browser = await Browser.launch();
const post = async (path: string, body: object) => { const r = await (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as any; assert(r.ok ?? r.scene, JSON.stringify(r).slice(0, 300)); return r; };
interface Held { pictures: { pictures: number; gone: number; empty: number }; decoders: { running: boolean; starts: number } | null }
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
  const page = await browser.page("about:blank");
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  await page.viewport(1280, 880);
  await page.call("Page.navigate", { url: `${site}/workspaces/${scene}?person_idle=0&decoders_keep=${KEEP_S}` });
  const held = () => page.evaluate("window.__synergonView.memory()") as Promise<Held>;
  const workers = () => page.evaluate("({ made: window.__held.made, ended: window.__held.ended })") as Promise<{ made: number; ended: number }>;
  /** Everybody placed, with the textures the view needs, and nothing drawn any more. */
  const settled = async (people: number, what: string) => {
    await page.waitFor(`(() => { const l = window.__synergonView?.people() ?? [], s = document.querySelector('.rv-stage'); return l.length === ${people} && l.every(p => p.shown && !p.loading) && s.dataset.operatorDetail === 'full' && s.dataset.look === 'full'; })()`, what, 120_000);
    await page.waitFor("(async () => { const n = window.__synergonView.counts().renders; await new Promise(r => setTimeout(r, 500)); const s = document.querySelector('.rv-stage'); return window.__synergonView.counts().renders === n && s.dataset.operatorDetail === 'full' && s.dataset.look === 'full'; })()", what + ", at rest", 60_000);
  };
  /** The decoders' workers have ended, every one that was made. */
  const idle = async (what: string) => {
    await page.waitFor("window.__synergonView.memory().decoders?.running === false", "the decoders' workers ended " + what, 30_000);
    const w = await workers(); assert.equal(w.ended, w.made, `${w.made - w.ended} of ${w.made} decoder workers are still there ${what}`);
    return w;
  };
  /** Every picture that is drawn has left the page; none was uploaded empty. */
  const lean = async (what: string, least: number) => {
    const h = await held();
    assert(h.pictures.gone >= least, `${h.pictures.gone} of ${h.pictures.pictures} pictures let go of ${what}, at least ${least} expected`);
    assert.equal(h.pictures.empty, 0, "a texture was uploaded while its picture was gone, " + what);
    return h.pictures;
  };
  const frame = "(() => { const f = window.__synergonView.frame(), o = []; for (let i = 0; i < f.px.length; i += 4 * 97) o.push(f.px[i], f.px[i + 1], f.px[i + 2]); return o; })()";

  // ---- the room as it opens
  await settled(7, "the demo's seven people");
  const first = await idle("after the demo loaded");
  assert(first.made >= 5, `${first.made} decoder workers were made for the demo's people`);
  assert.equal((await held()).decoders!.starts, 1, "the decoders were started once for the whole demo");
  const opened = await lean("in the full look", 40);
  const storage = await page.evaluate("window.__held.storage") as string[];
  assert(storage.filter(s => s === "2048 0x81a6").length >= 2, "the room's two shadow maps were not found: " + storage.join(", "));
  assert.deepEqual(storage.filter(s => /0x8058$/.test(s)), [], "a shadow map has a colour picture of four bytes a texel");
  assert.equal(storage.filter(s => s === "2048 0x8229").length, storage.filter(s => s === "2048 0x81a6").length, "each shadow map has one colour picture of one byte a texel: " + storage.join(", "));

  // ---- picking: a click on a person and on an asset selects them
  await page.evaluate(`(() => { const s = window.__synergonView.scene(), was = s.onAfterRender; s.onAfterRender = function (r, sc, camera) { if (camera.layers.isEnabled(0) && !camera.isCubeCamera) window.__camera = camera; return was.apply(this, arguments); }; window.__synergonView.redraw(); })()`);
  await page.waitFor("!!window.__camera", "a drawing of the view", 10_000);
  const selection = () => page.evaluate("(() => { const v = window.__synergonView.link(); return [v.selected ?? null, v.member ?? null]; })()") as Promise<[string | null, string | null]>;
  const click = async (x: number, y: number) => {
    const mouse = (type: string) => page.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await mouse("mousePressed"); await mouse("mouseReleased");
  };
  /** Where a point of the room's scene (three's frame) is on the screen. */
  const onScreen = (point: string) => page.evaluate(`(() => { const p = (${point}), c = document.querySelector('.rv-orbit canvas').getBoundingClientRect(); if (!p) return null; p.project(window.__camera); return [c.left + (p.x + 1) / 2 * c.width, c.top + (1 - p.y) / 2 * c.height]; })()`) as Promise<[number, number] | null>;
  const personAt = (id: string) => onScreen(`(() => { let at = null; window.__synergonView.scene().traverse(o => { if (o.name === 'person' && (o.userData.roomPerson ?? o.userData.roomOperator) === ${JSON.stringify(id)}) o.traverse(b => { if (b.isBone && b.name === 'spine_03') at = b.getWorldPosition(b.position.clone()); }); }); return at; })()`);
  const people = (await (await fetch(`${site}/api/scenes/${scene}/state`)).json() as any).people as { id: string; seat?: string; stand?: object }[];
  const standing = people.find(p => p.stand)!, at = await personAt(standing.id);
  assert(at, "the standing person's chest was not found in the scene");
  await click(at[0], at[1]);
  await page.waitFor(`window.__synergonView.link().selected === ${JSON.stringify("@person/" + standing.id)}`, `a click on ${standing.id} selecting that person (selected: ${JSON.stringify(await selection())})`, 10_000);
  const wall = await onScreen(`(() => { let at = null; window.__synergonView.scene().traverse(o => { if (!at && o.isMesh && o.userData.roomInstance === 'wall-display' && /screen/i.test(o.material.name ?? '')) { o.geometry.computeBoundingBox(); at = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld); } }); return at; })()`);
  assert(wall, "the wall display's screen was not found in the scene");
  await click(wall[0], wall[1]);
  await page.waitFor("window.__synergonView.link().selected === 'wall-display'", `a click on the wall display selecting it (selected: ${JSON.stringify(await selection())})`, 10_000);
  await settled(7, "the selection drawn");

  // ---- the graphics context lost in the full look and given back: the same picture, from pictures fetched again
  const was = await page.evaluate(frame) as number[];
  const models = () => page.evaluate("performance.getEntriesByType('resource').filter(e => /model\\.glb(\\?|$)/.test(e.name)).length") as Promise<number>;
  const fetched = await models();
  /** The context lost and given back; `twice`: lost again as soon as it is back, while the pictures are being fetched again. */
  const lose = (twice: boolean) => page.evaluate(`(async () => { const c = document.querySelector('.rv-orbit canvas'), x = c.getContext('webgl2').getExtension('WEBGL_lose_context');
    for (let i = 0; i < ${twice ? 2 : 1}; i++) { const told = new Promise(r => c.addEventListener('webglcontextlost', r, { once: true })), back = new Promise(r => c.addEventListener('webglcontextrestored', r, { once: true })); x.loseContext(); await told; await new Promise(r => setTimeout(r, 150)); x.restoreContext(); await back; } })()`);
  await lose(false);
  await page.waitFor("document.querySelector('.rv-stage').dataset.look !== 'full'", "the view building again", 10_000);
  await settled(7, "the full look after a lost context");
  const is = await page.evaluate(frame) as number[], off = is.filter((v, i) => Math.abs(v - was[i]!) > 2).length;
  assert.equal(is.length, was.length); assert(off < is.length * .001, `${off} of ${is.length} values differ after a lost context`);
  const again = await lean("after a lost context", opened.gone), refill = (await page.evaluate("window.__synergonView.memory().refill")) as { ms: number; pictures: number };
  assert.equal(refill.pictures, opened.gone, "every picture let go of came back before the view was drawn again");
  assert.equal(await models(), fetched, "an asset's model file was fetched again for its pictures (they come from the file the page keeps)");
  assert.equal((await held()).decoders!.starts, 2, "the decoders were started again for the pictures a lost context needs");
  await idle("after a lost context");
  // lost again while the pictures are being fetched again: the same picture once they are all there
  await lose(true);
  await page.waitFor("document.querySelector('.rv-stage').dataset.look !== 'full'", "the view building again after a second loss", 10_000);
  await settled(7, "the full look after a context lost twice");
  const twice = await page.evaluate(frame) as number[], off2 = twice.filter((v, i) => Math.abs(v - was[i]!) > 2).length;
  assert(off2 < twice.length * .001, `${off2} of ${twice.length} values differ after a context lost twice`);
  await lean("after a context lost twice", opened.gone);
  await idle("after a context lost twice");

  // ---- a person of another package, added now: its files are decoded by workers started for it
  const made = (await workers()).made, starts = (await held()).decoders!.starts;
  await post(`/api/scenes/${scene}/command`, { id: "person.add", args: { person: "visitor", stand: { x: 6, y: 3, heading: 90 }, style: "clay", sex: "female" } });
  await settled(8, "the person added after the release");
  assert((await page.evaluate("window.__synergonView.families().held.map(f => f.name)") as string[]).includes("clay-f"), "the added person's package is held");
  assert((await workers()).made > made, "no decoder worker was started for the added person");
  assert.equal((await held()).decoders!.starts, starts + 1, "the decoders were started once for the added person");
  await idle("after a person was added");
  const visitor = await personAt("visitor");
  assert(visitor, "the added person's chest was not found in the scene");
  await click(visitor[0], visitor[1]);
  await page.waitFor("window.__synergonView.link().selected === '@person/visitor'", `a click on the added person selecting it (selected: ${JSON.stringify(await selection())})`, 10_000);

  // ---- close to a person: its package's whole textures take the half-size ones' place, and their levels go as well
  await page.evaluate(`(() => { const v = window.__synergonView, e = v.people().find(p => p.id === ${JSON.stringify(standing.id)}).eyes; v.eye([e[0] + .75, e[1] - .9, e[2] + .1], [e[0], e[1], e[2] - .25], 45); })()`);
  await page.waitFor(`window.__synergonView.people().find(p => p.id === ${JSON.stringify(standing.id)}).whole`, "the whole textures of a person drawn close", 60_000);
  await settled(8, "the close view");
  const close = await lean("in a close view, with a package's whole textures", again.gone);
  const last = await idle("after the whole textures arrived");
  const errors = [...new Set(page.errors)]; assert.deepEqual(errors, []);

  // ---- a scene of one's own opens in daylight: the ceiling's shadow map is never drawn, and must not be made (three samples its
  // own empty depth texture then; a map made before it is drawn into leaves the shadow sampler with a colour texture, and in Chrome
  // every draw that samples it fails: the room was drawn empty)
  const own = (await post("/api/projects/command", { id: "project.create", args: { name: "Daylight room", template: "demo" } })).scene as string;      // the demo's room, as one's own
  const day = await browser.page("about:blank");
  await day.call("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  await day.viewport(1280, 880);
  await day.call("Page.navigate", { url: `${site}/workspaces/${own}?person_idle=0` });
  await day.waitFor("(() => { const s = document.querySelector('.rv-stage'); return s?.dataset.look === 'full' && s.dataset.operatorDetail === 'full'; })()", "a scene of one's own in its full look", 120_000);
  await day.waitFor("(async () => { const n = window.__synergonView.counts().renders; await new Promise(r => setTimeout(r, 500)); return window.__synergonView.counts().renders === n; })()", "a scene of one's own, at rest", 60_000);
  const daylight = await day.evaluate(`(() => { const v = window.__synergonView, f = v.frame(); let bare = 0, n = 0;
    for (let i = 0; i < f.px.length; i += 4 * 31) { n++; if (Math.abs(f.px[i] - 238) <= 1 && Math.abs(f.px[i + 1] - 238) <= 1 && Math.abs(f.px[i + 2] - 232) <= 1) bare++; }
    const maps = []; v.scene().traverse(o => { if (o.isDirectionalLight && o.castShadow) maps.push(o.shadow.autoUpdate ? (o.shadow.map?.texture.format ?? null) : (o.shadow.map ? "made" : null)); });
    return { bare: bare / n, maps, lamps: document.querySelector('.rw-lighting')?.getAttribute('aria-pressed') }; })()`) as { bare: number; maps: (number | string | null)[]; lamps: string | null };
  assert.equal(daylight.lamps, "false", "a scene of one's own opened in the lighting view");
  assert(daylight.bare < DAY_BARE, `a scene of one's own in daylight is drawn empty: ${(100 * daylight.bare).toFixed(1)} % of the view is the background colour`);
  assert.deepEqual(daylight.maps, [THREE_RED, null], "the key's shadow map with its one-byte colour picture, the ceiling's not made in daylight: " + JSON.stringify(daylight.maps));
  assert.deepEqual([...new Set(day.errors)], []);
  console.log(`Room memory: ${first.made} decoder workers ended ${KEEP_S} s after the demo's last file, and again after a lost context (also lost twice in a row), an added person and a package's whole textures (${last.made} made in all, none left); ${opened.gone} of ${opened.pictures} pictures let go of after their upload, ${close.gone} of ${close.pictures} in a close view, none uploaded empty; shadow maps without their four-byte colour picture (${storage.filter(s => /0x8229$/.test(s)).length}); clicks select a person, an asset and the added person; ${off} of ${is.length} values differ after a lost context (pictures back in ${refill.ms} ms, no model file fetched again), ${off2} after it was lost twice; a scene of one's own drawn in daylight (${(100 * daylight.bare).toFixed(0)} % background), its ceiling's shadow map not made`);
} finally { await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true }); }
