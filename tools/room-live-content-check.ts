// Live screen content in two real browsers against a local server and the fake app page (tools/live-provider.ts):
// frames over the desk's screens, the stacking that keeps the room orbiting, Use (click, drag and wheel reach the
// page, square on and at an oblique angle in the operator's eye view), the three ways out, a second browser following
// agent commands without reloading frames, Restart and Undo, the loading rule, Not answering, the viewers' reports,
// the Settings switch, Save picture without tab capture, and a lost graphics context; then the picture path on the
// rig's curved monitor: pictures drawn into the screen and hidden behind the seat, one redraw per content tick with a
// still camera, the sheets drawn alone and pixel-identical to a whole render, screen light, Save picture with the
// pictures, rate 0 out of sight, Use on a picture screen, a lost context, and the plate for pages without pictures on a
// curved screen. Prints `ok <step>` or `FAIL <step>: …`; exit
// code 1 on any failure.
//   bun tools/room-live-content-check.ts
// As on the CI runner (software WebGL; 8 to 15 min): CI=1 SYNERGON_CHROME_FLAGS="--use-angle=swiftshader
// --enable-unsafe-swiftshader" bun tools/room-live-content-check.ts. THROTTLE=<n> slows the browsers' CPU n times;
// TIMES=1 adds the elapsed time to every line.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { startLiveProvider } from "./live-provider.ts";
import { FRAMES } from "../viewer/src/room-frames.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";   // run alone, as the header says, it opened real third-party pages and failed (T-09)

const t0 = performance.now();
const temp = mkdtempSync(join(tmpdir(), "synergon-live-content-"));
const provider = startLiveProvider({ port: 0 });
const views = ["one", "two", "three", "four", "five", "map"].map(id => ({ id, label: id[0]!.toUpperCase() + id.slice(1) }));
const apps = [{ id: "fake", label: "Fake", origin: provider.url.origin, items: [
  { id: "demo", label: "Demo item", page: "/app?run={run}&item={item}&view={view}", views },
  { id: "silent", label: "Silent item", page: "/silent?run={run}&item={item}&view={view}", views: [{ id: "one", label: "One" }] },
  { id: "broken", label: "Broken item", page: "/refused?run={run}&item={item}&view={view}", views: [{ id: "map", label: "Map" }] },
  { id: "pictures", label: "Picture item", page: "/pictures?run={run}&item={item}&view={view}", views: [...views, { id: "card", label: "Colour card" }] },
] }];
const service = await serveRoom({ port: 0, dataDir: temp, apps, example: "small" });
const site = service.url.origin;
const browsers = [await Browser.launch(), await Browser.launch()];
let failures = 0;
const step = (ok: boolean, what: string, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? `: ${detail}` : ""}${process.env.TIMES ? ` [${((performance.now() - t0) / 1000).toFixed(0)} s]` : ""}`);
  return ok;
};
/** CI runners draw WebGL in software, several times slower than a desktop: every wait stretches there. */
const SLOW = process.env.CI ? 4 : 1;
async function until<T>(page: Page, expr: string, ms = 8000): Promise<T | null> {
  const end = Date.now() + ms * SLOW;
  while (Date.now() < end) {
    const v = await page.evaluate(expr).catch(() => null);
    if (v) return v as T;
    await Bun.sleep(60);
  }
  return null;
}
const sleep = (ms: number) => Bun.sleep(ms);
/** Waits for the element, then clicks it; a missing element fails the step that checks its effect, not the whole run. */
async function press(page: Page, expr: string): Promise<void> {
  if (await until(page, `!!(${expr})`)) await page.evaluate(`(${expr}).click()`);
  else console.error("live screen content: not found to click: " + expr.slice(0, 120));
}
const debug = (p: Page) => p.evaluate("window.__synergonLive ? window.__synergonLive() : {}") as Promise<Record<string, {
  state: string; loads: number; framed: boolean; displayed: boolean; hole: boolean; run: string | null; href: string | null; point: [number, number] | null; operable: boolean }>>;
/** Page px of a frame's layout point (u, v): through the frame's own transform. */
const framePoint = (p: Page, key: string, u: number, v: number) => p.evaluate(`(() => {
  const f = document.querySelector('.rv-frames iframe[data-key="${key}"]'); if (!f) return null;
  const m = new DOMMatrix(f.style.transform), q = m.transformPoint(new DOMPoint(${u}, ${v}, 0, 1)), r = f.parentElement.getBoundingClientRect();
  return [r.left + q.x / q.w, r.top + q.y / q.w]; })()`) as Promise<[number, number] | null>;
const sheetPoint = async (p: Page, key: string) => {
  const d = (await debug(p))[key], r = await p.evaluate("(() => { const b = document.querySelector('.rv-orbit').getBoundingClientRect(); return [b.left, b.top]; })()") as [number, number];
  return d?.point ? [r[0] + d.point[0], r[1] + d.point[1]] as [number, number] : null;
};
/** A point on a live screen that nothing stands in front of (a grid over the frame, tested by the page's own pick). */
async function aim(p: Page, key: string, u0 = 0.5, v0 = 0.5): Promise<[number, number] | null> {
  const end = Date.now() + 6000 * SLOW;
  do { const q = await aimOnce(p, key, u0, v0); if (q) return q; await Bun.sleep(200); } while (Date.now() < end);
  return null;
}
async function aimOnce(p: Page, key: string, u0: number, v0: number): Promise<[number, number] | null> {
  const size = await p.evaluate(`(() => { const f = document.querySelector('.rv-frames iframe[data-key="${key}"]'); return f ? [parseFloat(f.style.width), parseFloat(f.style.height)] : null; })()`) as [number, number] | null;
  if (!size) return null;
  const tries: [number, number][] = [[u0, v0]];
  for (const v of [0.5, 0.65, 0.8, 0.35, 0.2]) for (const u of [0.5, 0.35, 0.65, 0.2, 0.8]) tries.push([u, v]);
  for (const [u, v] of tries) {
    const q = await framePoint(p, key, u * size[0], v * size[1]);
    if (q && (await p.evaluate(`document.elementFromPoint(${q[0]}, ${q[1]}) === document.querySelector('.rv-orbit canvas') && window.__synergonLiveAt(${q[0]}, ${q[1]}).screen`)) === key) return q;
  }
  return null;
}
/** Select a scene object from the panel's list (closing a docked component card first). */
async function objectRow(p: Page, name: string) {
  await p.evaluate(`document.querySelector('.rm-scroll [title="Close component controls"]')?.click()`);
  const row = `[...document.querySelectorAll('.rm-object-row')].find(b => b.textContent.includes(${JSON.stringify(name)}))`;
  if (!await until(p, `!!${row}`, 4000)) throw new Error("no row " + name + " in the panel: " + await p.evaluate("document.querySelector('.rm-scroll')?.innerText.slice(0, 400)"));
  await press(p, `${row}`);
}
const view = async (p: Page, name: string) => {
  await press(p, `document.querySelector('[aria-label="Views"]')`);
  await until(p, `[...document.querySelectorAll('.rw-choice')].some(b => b.textContent.startsWith('${name}'))`, 3000);
  await press(p, `[...document.querySelectorAll('.rw-choice')].find(b => b.textContent.startsWith('${name}'))`);
  await steady(p);
};
const mouse = (p: Page, type: string, x: number, y: number, extra: object = {}) =>
  p.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra });
async function click(p: Page, x: number, y: number, count = 1) {
  for (let c = 1; c <= count; c++) { await mouse(p, "mousePressed", x, y, { clickCount: c }); await mouse(p, "mouseReleased", x, y, { clickCount: c }); }
}
async function drag(p: Page, from: [number, number], to: [number, number], steps = 8) {
  await mouse(p, "mouseMoved", from[0], from[1], { buttons: 0, button: "none" });
  await mouse(p, "mousePressed", from[0], from[1]);
  for (let i = 1; i <= steps; i++) await mouse(p, "mouseMoved", from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps);
  await mouse(p, "mouseReleased", to[0], to[1]);
}
const wheel = (p: Page, x: number, y: number, deltaY: number) => p.call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
const key = async (p: Page, k: string, code: number) => {
  await p.call("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: k.length === 1 ? "Key" + k.toUpperCase() : k, windowsVirtualKeyCode: code });
  await p.call("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k.length === 1 ? "Key" + k.toUpperCase() : k, windowsVirtualKeyCode: code });
};
const events = async () => (await (await fetch(provider.url.origin + "/events")).json() as { events: { type: string; page: string; view: string; target?: string }[] }).events;
const clearEvents = () => fetch(provider.url.origin + "/events", { method: "DELETE" });
const transforms = (p: Page) => p.evaluate("JSON.stringify([...document.querySelectorAll('.rv-frames iframe')].map(f => f.style.transform))") as Promise<string>;
/** Where every live screen is drawn: the frames' transforms and the screens' centres (also of screens out of sight). */
const placement = (p: Page) => p.evaluate("JSON.stringify([[...document.querySelectorAll('.rv-frames iframe')].map(f => f.style.transform), Object.values(window.__synergonLive()).map(e => e.point)])") as Promise<string>;
/** Waits until the view stops moving (a view turn has finished): two reads a beat apart agree. Returns the transforms. */
async function steady(p: Page): Promise<string> {
  const end = Date.now() + 8000 * SLOW;
  let last = await placement(p);
  while (Date.now() < end) {
    await Bun.sleep(250 * SLOW);
    const now = await placement(p);
    if (now === last) break;
    last = now;
  }
  return transforms(p);
}
/** Resolves after the page has drawn `n` more frames, however long they take. The first frame that draws something
 *  new (the seated operator, the first hole a live screen cuts) builds its shaders on the page's main thread when the
 *  browser cannot build them in the background (no KHR_parallel_shader_compile: software WebGL on a CI runner). There
 *  that stalls the page, and the frames it hosts, for 20 s to over a minute: longer than any of the waits below. */
const frames = (p: Page, n = 2) => p.evaluate(`new Promise(r => { let k = ${n}; const f = () => --k > 0 ? requestAnimationFrame(f) : r(true); requestAnimationFrame(f); })`);
/** The opened scene is fully drawn: the seated operator (when the scene has one) is bound and has been drawn. */
async function drawn(p: Page, person: boolean) {
  if (person && !await until(p, `!!document.querySelector('.rv-stage').dataset.seatedHost`, 60_000)) throw new Error("the operator was not seated");
  if (person && !await until(p, "document.querySelector('.rv-stage').dataset.look === 'full'", 120_000)) throw new Error("the view never had its full look");
  await frames(p);
}
/** Records every text the notice shows from now on: a notice hides itself after 12 s, which one stalled frame on a
 *  slow runner can outlast between two polls. */
const watchNotices = (p: Page) => p.evaluate(`(() => { window.__notices = []; const n = document.querySelector('.rm-notice');
  new MutationObserver(() => { if (!n.hidden && n.innerText) __notices.push(n.innerText); }).observe(n, { childList: true, subtree: true, characterData: true, attributes: true }); })()`);
/** The latest notice text matching `re` since watchNotices, waiting for it. */
const noticed = (p: Page, re: RegExp, ms = 8000) => until<string>(p, `window.__notices.findLast(t => ${re}.test(t)) || null`, ms);
/** One of these screens shows its page and the page has drawn its hole since (see frames). */
async function holesDrawn(p: Page, keys: string[]) {
  await until(p, `(() => { const d = window.__synergonLive(); return ${JSON.stringify(keys)}.some(k => d[k]?.hole); })()`, 10_000);
  await frames(p);
}
const loads = async (p: Page) => Object.values(await debug(p)).reduce((n, e) => n + e.loads, 0);

try {
  const workspaces = (await (await fetch(site + "/api/workspaces")).json() as { workspaces: { id: string }[] }).workspaces;
  const tree = await (await fetch(site + "/api/workspaces/" + workspaces[0]!.id)).json() as { projects: { scenes: { id: string }[] }[] };
  const sceneId = tree.projects[0]!.scenes[0]!.id, api = site + "/api/scenes/" + sceneId;
  const command = async (id: string, args: object) => await (await fetch(api + "/command", { method: "POST",
    headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify({ id, args }) })).json() as { ok: boolean; version: number; result: any; error?: any };
  const contentList = async () => await (await fetch(api + "/content")).json() as { screens: { instance: string; screen: string; seen: { viewer: string; state: string; run?: string }[] }[] };
  // person_idle=0: this check counts what live content alone redraws (moving people have room-people-motion-check.ts)
  const A = await browsers[0]!.page(site + "/workspaces/" + sceneId + "?liveTimeouts=fast&person_idle=0");
  await A.viewport(1280, 860);
  if (process.env.THROTTLE) await A.call("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
  const ready = "!!document.querySelector('.rv-orbit canvas') && document.querySelector('.rv-orbit').dataset.objects?.split(' ').length >= 5 && !!window.__synergonLive";
  if (!await until(A, ready, 30_000)) throw new Error("the scene did not open in 3D");
  const seated = (await command("state", {})).result.scene.people.some((p: { seat?: string }) => p.seat !== undefined);
  await drawn(A, seated);
  await watchNotices(A);
  await A.evaluate("window.__keys = []; addEventListener('keydown', e => __keys.push(e.key))");

  // 1. Operator desk › Screens › Fake › Demo item: five frames, Starting…, then holes; the keyboard panel keeps its picture
  await objectRow(A, "Operator desk");
  await until(A, `[...document.querySelectorAll('summary')].some(s => s.textContent.startsWith('Screens'))`);
  await A.evaluate(`(() => { const s = [...document.querySelectorAll('summary')].find(s => s.textContent.startsWith('Screens')); s.parentElement.open = true;
    const pick = document.querySelector('select[aria-label="Screens"]'); pick.value = 'item:fake/demo'; pick.dispatchEvent(new Event('change')); })()`);
  const starting = await until<Record<string, { state: string }>>(A, `(() => { const d = window.__synergonLive(); const k = Object.keys(d).filter(k => k.startsWith('desk-a/')); return k.length === 5 && k.some(x => d[x].state === 'starting') ? d : null; })()`, 6000);
  const desk = ["S_big_screen_L", "S_big_screen_R", "S_small_screen_1", "S_small_screen_2", "S_small_screen_3"].map(s => "desk-a/" + s);
  await holesDrawn(A, desk);
  const live = await until(A, `(() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.every(k => d[k]?.state === 'showing' && d[k].hole) && !d['desk-a/S_keyboard_touch']; })()`, 10_000);
  await frames(A, 4);   // the notice comes a few frames after the distribution
  const notice = await noticed(A, /on 5 screens/) ?? "";
  step(!!starting && !!live && (await A.evaluate("document.querySelectorAll('.rv-frames iframe').length")) === 5 && /Demo item on 5 screens of Operator desk/.test(notice) && /Undo/.test(notice),
    "Screens › Demo item: five frames, Starting… then live holes, keyboard panel kept, notice with Undo", notice.replace(/\s+/g, " ") + `; starting ${!!starting}, live ${!!live}; ${JSON.stringify(Object.fromEntries(Object.entries(await debug(A)).map(([k, d]) => [k, d.state + (d.hole ? " hole" : "")])))}`);
  // D1: the desk faces away in the opening view, so these screens went live out of sight (the fake app, like Leitbild,
  // says live only after drawing, which rate 0 stops); only after that were they told rate 0
  const unseen = await A.evaluate(`(() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.every(k => !d[k].displayed); })()`);
  const rates = (await events()).filter(e => e.type === "message:rate").map(e => (e as unknown as { fps: number }).fps);
  step(!!live && unseen && rates.includes(0), "screens out of sight still go live, and are told rate 0 only afterwards", `rates ${rates.join(",")}; live ${!!live}, unseen ${unseen}`);
  // D2: the notice's Undo undoes the edit it announced, by its recorded version; another edit hides the notice
  await A.evaluate(`window.__sent = []; const f0 = window.fetch; window.fetch = (u, o) => { if (o?.body) __sent.push(String(o.body)); return f0(u, o); }`);
  await press(A, `[...document.querySelectorAll('.rm-notice button')].find(b => b.textContent === 'Undo')`);
  const undone = await until(A, `Object.keys(window.__synergonLive()).filter(k => k.startsWith('desk-a/')).length === 0`, 4000);
  const undoBody = JSON.parse((await A.evaluate(`__sent.find(b => b.includes('"undo"')) || 'null'`)) as string) as { args?: { version?: unknown } } | null;
  await A.evaluate("window.__notices = []");
  await A.evaluate(`(() => { const s = [...document.querySelectorAll('summary')].find(s => s.textContent.startsWith('Screens')); s.parentElement.open = true;
    const pick = document.querySelector('select[aria-label="Screens"]'); pick.value = 'item:fake/demo'; pick.dispatchEvent(new Event('change')); })()`);
  const again = await noticed(A, /on 5 screens/);
  // the desk faces away in this view: the notice says so and offers Look, which turns the view to the desk
  await press(A, `[...document.querySelectorAll('.rm-notice button')].find(b => b.textContent === 'Look')`);
  const looked = await until(A, `document.querySelector('.rv-stage').dataset.focusedAsset === 'desk-a' && (() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.some(k => d[k]?.displayed); })()`, 6000);
  step(!!again && /face away/.test(again) && !!looked, "after a distribution out of sight the notice says the screens face away, and Look turns the view to them", (again ?? "").replace(/\s+/g, " "));
  const other = (await command("state", {})).result.scene.instances.find((i: { id: string }) => i.id === "station-b");
  await command("instances.move", { instance: "station-b", x: other.x + 0.01 });
  const hidden = await until(A, `document.querySelector('.rm-notice').hidden`, 3000);
  await until(A, `(() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.every(k => d[k]?.state === 'showing'); })()`, 10_000);
  step(!!undone && typeof undoBody?.args?.version === "number" && !!again && !!hidden,
    "the notice's Undo undoes the announced edit by its version; a later edit hides the notice", JSON.stringify(undoBody));
  // see the desk's screens (Look focused the desk already)
  if (!await A.evaluate(`document.querySelector('.rv-stage').dataset.focusedAsset === 'desk-a'`)) {
    await press(A, `document.querySelector('[aria-label="View scope"]')`);
    await until(A, `document.querySelector('[aria-label="Focus on Operator desk"]')`);
    await press(A, `document.querySelector('[aria-label="Focus on Operator desk"]')`);
  }
  await until(A, `(() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.every(k => d[k]?.displayed); })()`, 8000);
  await sleep(400);
  await A.screenshot(join(temp, "desk.png"));

  // 1b. nobody here: a viewer nobody has touched for FRAMES.idleRestMs tells every page rate 0, as a hidden tab does
  // (Leitbild then holds its demo Run); the next input wakes them. The page's clock is moved on, not waited out.
  const inSightRates = `${JSON.stringify(desk)}.map(k => window.__synergonLive()[k].rate)`;
  const awakeBefore = await A.evaluate(`${inSightRates}.every(r => r > 0)`);
  const zeros = async () => (await events()).filter(e => e.type === "message:rate" && (e as unknown as { fps: number }).fps === 0).length, zerosBefore = await zeros();
  await A.evaluate(`(() => { const now = performance.now.bind(performance); window.__realNow = now; performance.now = () => now() + ${FRAMES.idleRestMs + 1000}; })()`);
  const rested = await until(A, `Object.values(window.__synergonLive()).every(d => d.rate === 0)`, 3000);
  const restMessages = (await zeros()) - zerosBefore;
  const noteShown = `(() => { const n = document.querySelector('.rv-rest-note'); return !!n && !n.hidden && n.getBoundingClientRect().height > 0 && getComputedStyle(n).pointerEvents === 'none' ? n.innerText : null; })()`;
  const note = await until<string>(A, noteShown, 2000);
  await A.screenshot(join(temp, "resting.png"));
  await mouse(A, "mouseMoved", 640, 120, { buttons: 0, button: "none" });
  const woken = await until(A, `${inSightRates}.every(r => r > 0)`, 3000);
  const noteGone = await A.evaluate(`!${noteShown}`);
  await A.evaluate("performance.now = window.__realNow");
  step(!!awakeBefore && !!rested && restMessages > 0 && !!note && /resting/.test(note) && !!woken && !!noteGone,
    "a viewer nobody has touched for a while rests every page and says so; the next pointer move wakes the ones in sight and the note goes",
    `awake before ${!!awakeBefore}, rested ${!!rested}, rate-0 messages ${restMessages}, note ${JSON.stringify(note)}, woken ${!!woken}, note gone ${!!noteGone}; rates ${JSON.stringify(await A.evaluate(inSightRates))}`);

  // 2. stacking: the canvas above the layer, the layer no stacking context, every frame inert
  const stacking = await A.evaluate(`(() => { const c = document.querySelector('.rv-orbit canvas'), l = document.querySelector('.rv-frames'), cs = getComputedStyle(c), ls = getComputedStyle(l);
    // in sight: below 0, by distance (room-screen-order-check.ts); parked or hidden: none
    const under = f => { const z = getComputedStyle(f).zIndex; return z === 'auto' || Number(z) < 0; };
    l.scrollLeft = 1e4; l.scrollTop = 1e4; const scrolled = l.scrollLeft + ',' + l.scrollTop; l.scrollLeft = 0; l.scrollTop = 0;
    return { canvas: cs.zIndex + '/' + cs.position, layer: [ls.zIndex, ls.transform, ls.opacity, ls.filter, ls.pointerEvents].join('/'), before: l.nextElementSibling === c, scrolled,
      inert: [...l.querySelectorAll('iframe')].every(f => f.hasAttribute('inert') && f.tabIndex === -1 && under(f)) }; })()`);
  // the layer cannot be scrolled (a page scrolling itself into view slid every frame off its screen in Firefox)
  step(stacking.canvas === "1/relative" && stacking.layer === "auto/none/1/none/none" && stacking.before && stacking.inert && stacking.scrolled === "0,0", "stacking: canvas z-index 1, layer without a stacking context and not scrollable, frames inert", JSON.stringify(stacking));

  // 3. an orbit drag that starts on a hole moves the camera and reaches no page
  const bigL = desk[0]!, centre = (await sheetPoint(A, bigL))!;
  await clearEvents();
  const before3 = await transforms(A);
  await drag(A, centre, [centre[0] + 60, centre[1] + 15]);
  await sleep(400);
  const pageEvents3 = (await events()).filter(e => /pointer|click|wheel|drag/.test(e.type));
  step(before3 !== await transforms(A) && pageEvents3.length === 0, "an orbit drag over a live screen orbits the room; the page hears nothing", `${pageEvents3.length} page events`);

  // 4. double-click the big left screen: Use; click, drag and wheel reach the page; the camera does not move
  const target = (await aim(A, bigL))!;
  await click(A, target[0], target[1], 2);
  const entered = await until(A, `document.querySelector('.rv-stage').dataset.liveUse === '${bigL}'`, 3000);
  const settled = await steady(A);
  await clearEvents();
  const button = (await framePoint(A, bigL, 140, 144))!;
  await sleep(350);
  await click(A, button[0], button[1]);
  const mapFrom = (await framePoint(A, bigL, 700, 380))!, mapTo = (await framePoint(A, bigL, 820, 440))!;
  await drag(A, mapFrom, mapTo, 10);
  await wheel(A, mapTo[0], mapTo[1], -240);
  await sleep(500);
  const e4 = (await events()).filter(e => e.view === "one");
  const got = (t: string) => e4.some(e => e.type === t && (t !== "click" || e.target === "ack"));
  const bar = await A.evaluate("document.querySelector('.rv-use-bar')?.innerText || ''") as string;
  step(!!entered && got("click") && got("pointerdown") && got("drag") && got("wheel") && settled === await transforms(A) && /Using One/.test(bar),
    "Use by double-click: the page gets the click, a map drag and the wheel; the room camera stays", e4.map(e => e.type).join(","));

  // 5. three ways out; afterwards keys reach Synergon and every frame is inert again
  async function outAndKeys(how: string) {
    const left = await until(A, `!document.querySelector('.rv-stage').dataset.liveUse`, 3000);
    await sleep(450);
    await A.evaluate("window.__keys = []");
    await key(A, "k", 75);
    const keys = await A.evaluate("window.__keys.join('')");
    const inert = await A.evaluate(`[...document.querySelectorAll('.rv-frames iframe')].every(f => f.hasAttribute('inert') && f.tabIndex === -1 && !(Number(f.style.zIndex) >= 0 && f.style.zIndex))`);
    return step(!!left && keys === "k" && inert, "leave Use by " + how + ": keys reach Synergon, frames inert", `keys ${JSON.stringify(keys)}`);
  }
  await press(A, `document.querySelector('.rv-use-done')`);
  await outAndKeys("Done");
  // open the big screen's card first, so that a selecting click would be seen
  await A.evaluate(`(() => { const pick = document.querySelector('select[aria-label="Selected component"]'); if (pick) { pick.value = 'S_big_screen_L'; pick.dispatchEvent(new Event('change')); } })()`);
  await until(A, `document.querySelector('.rm-component-card[data-component="S_big_screen_L"]')`, 3000);
  const restBefore = await steady(A);
  const t5 = (await aim(A, bigL))!;
  await click(A, t5[0], t5[1], 2);
  await until(A, `document.querySelector('.rv-stage').dataset.liveUse`, 3000); await sleep(600);
  const corner = await A.evaluate("(() => { const r = document.querySelector('.rv-orbit').getBoundingClientRect(); return [r.left + 30, r.bottom - 40]; })()") as [number, number];
  await drag(A, corner, [corner[0] + 80, corner[1] - 20]);
  const outside = await outAndKeys("a press on the 3D view");
  await steady(A);
  step(outside && restBefore === await transforms(A) && !!await A.evaluate(`document.querySelector('.rm-component-card[data-component="S_big_screen_L"]')`),
    "the press that leaves Use neither orbits nor selects");
  await click(A, t5[0], t5[1], 2);
  await until(A, `document.querySelector('.rv-stage').dataset.liveUse`, 3000); await sleep(600);
  await key(A, "Escape", 27);   // focus is in the page; the fake app sends leave for an Esc it did not use
  await outAndKeys("the page's leave (Esc in the page)");

  // 5b. somebody who operated a screen for longer than the idle time is here: leaving Use (by the page's own leave, whose
  // input never reached Synergon) does not rest the screens, not even for a moment. The clock is moved on as in 1b, and
  // stays so until this page is loaded again in step 8 (the camera glides back meanwhile: its timers never see time go back).
  await click(A, t5[0], t5[1], 2);
  const used5b = await until(A, `document.querySelector('.rv-stage').dataset.liveUse`, 3000); await sleep(600);
  await A.evaluate(`(() => { const n = document.querySelector('.rv-rest-note'); window.__restsSeen = 0;
    window.__restWatch = new MutationObserver(() => { if (!n.hidden) window.__restsSeen++; }); window.__restWatch.observe(n, { attributes: true, attributeFilter: ['hidden'] });
    const now = performance.now.bind(performance); performance.now = () => now() + ${FRAMES.idleRestMs + 1000}; })()`);
  await sleep(FRAMES.tickMs * 3);   // in Use, the idle time long past: nothing rests
  const zeros5b = await zeros();
  await key(A, "Escape", 27);
  const left5b = await until(A, `!document.querySelector('.rv-stage').dataset.liveUse`, 3000);
  await sleep(FRAMES.useGlideMs + FRAMES.tickMs * 3);
  const rests5b = await A.evaluate("window.__restWatch.disconnect(), window.__restsSeen") as number;
  const awake5b = await until(A, `${inSightRates}.every(r => r > 0)`, 3000);
  step(!!used5b && !!left5b && rests5b === 0 && !!awake5b, "leaving Use after the idle time does not rest the screens",
    `rest notes shown ${rests5b}, in sight awake ${!!awake5b}, rate-0 messages ${(await zeros()) - zeros5b}`);

  // 4b. oblique: Use in the operator's eye view keeps the view; the wall display seen from the seat, at its own angle
  await command("content.show", { instance: "wall-display", screen: "S_screen", item: "demo", app: "fake", view: "map" });
  await A.evaluate(`document.querySelector('[aria-label="Return to whole scene"]')?.click()`);
  await until(A, `!document.querySelector('.rv-stage').dataset.focusedAsset`, 5000);
  await press(A, `document.querySelector('[aria-label="Operator’s eye"]')`);
  await until(A, `document.querySelector('.rv-orbit').dataset.camera === 'operator'`, 8000);
  const ts = "wall-display/S_screen";
  await until(A, `(() => { const d = window.__synergonLive()['${ts}']; return d && d.displayed && d.hole; })()`, 8000);
  await sleep(400);
  const tsPoint = await aim(A, ts);
  const obliqueShot = join(temp, "oblique.png");
  await A.screenshot(obliqueShot);
  let oblique = false, detail4b = "touchscreen not in view";
  if (tsPoint) {
    await click(A, tsPoint[0], tsPoint[1], 2);
    const inUse = await until(A, `document.querySelector('.rv-stage').dataset.liveUse === '${ts}'`, 3000);
    await sleep(450);
    const keep = await transforms(A);
    await clearEvents();
    const b = (await framePoint(A, ts, 140, 144))!, m0 = (await framePoint(A, ts, 640, 400))!, m1 = (await framePoint(A, ts, 760, 470))!;
    await click(A, b[0], b[1]); await drag(A, m0, m1, 10); await wheel(A, m1[0], m1[1], 200);
    await sleep(500);
    const ev = (await events()).filter(e => e.view === "map");
    const skew = await A.evaluate(`(() => { const f = document.querySelector('.rv-frames iframe[data-key="${ts}"]'); const m = new DOMMatrix(f.style.transform); return Math.abs(m.m12) + Math.abs(m.m21) + Math.abs(m.m14) + Math.abs(m.m24); })()`) as number;
    oblique = !!inUse && ev.some(e => e.type === "click" && e.target === "ack") && ev.some(e => e.type === "drag") && ev.some(e => e.type === "wheel") && keep === await transforms(A) && skew > 1e-3;
    detail4b = ev.map(e => e.type).join(",") + "; skew " + skew.toFixed(4);
    await A.evaluate(`document.querySelector('.rv-use-done')?.click()`);
    await until(A, `!document.querySelector('.rv-stage').dataset.liveUse`, 2000);
  }
  step(oblique, "Use at an oblique angle (operator's eye, the wall display): click, drag and wheel reach the page; the view is kept", detail4b);
  await press(A, `document.querySelector('[aria-label="Operator’s eye"]')`);
  await until(A, `document.querySelector('.rv-orbit').dataset.camera !== 'operator'`, 3000);

  // 6. a second browser follows content.move and instances.move within 2 s; no frame reloads in either
  const B = await browsers[1]!.page(site + "/workspaces/" + sceneId + "?person_idle=0");
  if (process.env.THROTTLE) await B.call("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
  await B.viewport(1280, 860);
  if (!await until(B, ready, 30_000)) throw new Error("the second browser did not open the scene");
  await drawn(B, seated);
  // the west view shows all five desk screens
  await view(A, "Left"); await view(B, "Left");
  await holesDrawn(B, desk);   // before B is timed
  await until(B, `(() => { const d = window.__synergonLive(); return ${JSON.stringify(desk)}.every(k => d[k]?.state === 'showing'); })()`, 10_000);
  const loadsA = await loads(A), loadsB = await loads(B), hrefs = await debug(B);
  const t6 = Date.now();
  await command("content.move", { from: { instance: "desk-a", screen: "S_big_screen_L" }, to: { instance: "desk-a", screen: "S_big_screen_R" } });
  const followed = await until(B, `(() => { const d = window.__synergonLive(); return d['desk-a/S_big_screen_L']?.href === ${JSON.stringify(hrefs["desk-a/S_big_screen_R"]!.href)} && d['desk-a/S_big_screen_R']?.href === ${JSON.stringify(hrefs[bigL]!.href)}; })()`, 2000);
  const tMove = Date.now() - t6;
  const deskBefore = await transforms(A);
  const state = await command("state", {});
  const deskRow = state.result.scene.instances.find((i: { id: string }) => i.id === "desk-a");
  await command("instances.move", { instance: "desk-a", x: deskRow.x - 0.3 });
  const movedA = await until(A, `JSON.stringify([...document.querySelectorAll('.rv-frames iframe')].map(f => f.style.transform)) !== ${JSON.stringify(deskBefore)}`, 2000);
  await sleep(300);
  step(!!followed && !!movedA && await loads(A) === loadsA && await loads(B) === loadsB,
    "a second browser follows content.move within 2 s; instances.move moves the frames; no frame reloads", `${tMove} ms; loads A ${loadsA}→${await loads(A)}, B ${loadsB}→${await loads(B)}`);

  // 6b. a show moved to a screen that shows nothing takes its frame along: the same element, not loaded again; and back
  const wallKey = "wall-display/S_screen", spareKey = "display-a/S_screen", frameOf = (k: string) => `document.querySelector('.rv-frames iframe[data-key="${k}"]')`;
  const wallLoads = (await debug(A))[wallKey]?.loads;
  await A.evaluate(`window.__movedFrame = ${frameOf(wallKey)}`);
  await command("content.move", { from: { instance: "wall-display", screen: "S_screen" }, to: { instance: "display-a", screen: "S_screen" } });
  const went = await until(A, `(() => { const d = window.__synergonLive(); return !d['${wallKey}'] && d['${spareKey}']?.framed; })()`, 3000);
  const same = await A.evaluate(`!!window.__movedFrame && ${frameOf(spareKey)} === window.__movedFrame`);
  await sleep(300);
  const spareLoads = (await debug(A))[spareKey]?.loads;
  await command("content.move", { from: { instance: "display-a", screen: "S_screen" }, to: { instance: "wall-display", screen: "S_screen" } });
  const cameBack = await until(A, `(() => { const d = window.__synergonLive(); return !d['${spareKey}'] && d['${wallKey}']?.framed; })()`, 3000);
  const sameBack = await A.evaluate(`!!window.__movedFrame && ${frameOf(wallKey)} === window.__movedFrame`);
  await sleep(300);
  step(!!went && !!same && !!cameBack && !!sameBack && wallLoads === 1 && spareLoads === 1 && (await debug(A))[wallKey]?.loads === 1,
    "a show moved to an empty screen does not load again", `same frame ${!!same}, and back ${!!sameBack}; loads ${wallLoads}→${spareLoads}→${(await debug(A))[wallKey]?.loads}`);

  // 7. Restart gives a new run; Undo brings the old one back
  const runBefore = (await debug(A))[bigL]!.run;
  await A.evaluate(`document.querySelector('[aria-label="Return to whole scene"]')?.click()`);
  await until(A, `!document.querySelector('.rv-stage').dataset.focusedAsset`, 5000);
  await objectRow(A, "Operator desk");
  const restart = `[...document.querySelectorAll('details')].find(d => d.querySelector('summary')?.textContent.startsWith('Screens'))?.querySelector('.rm-live-actions button')`;
  if (!await until(A, `!!${restart}`, 4000)) throw new Error("no Restart in Operator desk › Screens: " + await A.evaluate("document.querySelector('.rm-scroll').innerText.slice(0, 600)"));
  await press(A, `${restart}`);
  const restarted = await until<string>(A, `(() => { const r = window.__synergonLive()['${bigL}']?.run; return r && r !== ${JSON.stringify(runBefore)} ? r : null; })()`, 6000);
  const told = await noticed(A, /Restarted Demo item/);
  await press(A, `[...document.querySelectorAll('.rm-notice button')].find(b => b.textContent === 'Undo')`);
  const back = await until(A, `window.__synergonLive()['${bigL}']?.run === ${JSON.stringify(runBefore)}`, 6000);
  step(!!restarted && !!told && !!back, "Restart: a new run on every screen and a notice; its Undo: the old run again", `${runBefore} → ${restarted}; ${(told ?? "").replace(/\s+/g, " ")}`);

  // 8. a page from another origin waits for Show; after Show and a reload it loads at once; a silent app page is Not answering
  const wall = "wall-display/S_screen";
  await command("content.show", { instance: "wall-display", url: provider.url.origin + "/page" });
  const waits = await until(A, `window.__synergonLive()['${wall}']?.state === 'awaiting_click' && !window.__synergonLive()['${wall}'].framed`, 4000);
  await objectRow(A, "Wall display");
  await until(A, `document.querySelector('select[aria-label="Selected component"]')`);
  await A.evaluate(`(() => { const pick = document.querySelector('select[aria-label="Selected component"]'); pick.value = 'S_screen'; pick.dispatchEvent(new Event('change')); })()`);
  const plate = await until<string>(A, `(() => { const s = document.querySelector('.rm-component-card .rm-live-status'); return s && s.innerText; })()`, 4000);
  await A.evaluate(`[...document.querySelectorAll('.rm-component-card .rm-live-status button')].find(b => b.textContent === 'Show')?.click()`);
  const shown = await until(A, `window.__synergonLive()['${wall}']?.state === 'showing'`, 6000);
  await A.call("Page.reload");
  await until(A, ready, 30_000);
  await drawn(A, seated);
  const atOnce = await until(A, `window.__synergonLive()['${wall}']?.framed && window.__synergonLive()['${wall}'].state !== 'awaiting_click'`, 6000);
  await holesDrawn(A, [wall, ...desk]);   // before the silent page's timeout is waited for
  await command("content.show", { instance: "display-a", item: "silent", app: "fake" });
  const silent = await until(A, `window.__synergonLive()['display-a/S_screen']?.state === 'not_answering'`, 8000);
  step(!!waits && /Content from localhost/.test(plate ?? "") && !!shown && !!atOnce && !!silent,
    "another site waits with Content from … and Show, then loads at once after a reload; a silent app page is Not answering", (plate ?? "") + `; waits ${!!waits}, shown ${!!shown}, at once ${!!atOnce}, silent ${!!silent}; ${JSON.stringify(Object.fromEntries(Object.entries(await debug(A)).filter(([k]) => !k.startsWith("desk-a")).map(([k, d]) => [k, d.state + (d.framed ? " framed" : "")])))}`);
  // a refused view: Synergon's own sentence (never the app's raw error text), Retry reloads that screen, Restart stays
  await command("content.show", { instance: "station-b", screen: "S_ts_screen", item: "broken", app: "fake" });
  await until(A, `window.__synergonLive()['station-b/S_ts_screen']?.state === 'refused'`, 6000);
  await objectRow(A, "Station B");
  await until(A, `document.querySelector('select[aria-label="Selected component"]')`);
  await A.evaluate(`(() => { const pick = document.querySelector('select[aria-label="Selected component"]'); pick.value = 'S_ts_screen'; pick.dispatchEvent(new Event('change')); })()`);
  const refusedLine = await until<string>(A, `(() => { const s = document.querySelector('.rm-component-card .rm-live-status'); return s && /could not start/.test(s.innerText) ? s.innerText : null; })()`, 4000);
  const loads0 = (await debug(A))["station-b/S_ts_screen"]?.loads ?? 0;
  await A.evaluate(`document.querySelector('.rv-frames iframe[data-key="station-b/S_ts_screen"]').dataset.mark = '1'`);
  await press(A, `[...document.querySelectorAll('.rm-component-card .rm-live-status button')].find(b => b.textContent === 'Retry')`);
  const reloaded = await until(A, `(() => { const f = document.querySelector('.rv-frames iframe[data-key="station-b/S_ts_screen"]'); return f && !f.dataset.mark && window.__synergonLive()['station-b/S_ts_screen'].state === 'refused'; })()`, 6000);
  const plainSentence = !!refusedLine && !/AJAX|Error|503|\/map/.test(refusedLine) && /Retry/.test(refusedLine) && /Restart/.test(refusedLine);
  step(plainSentence && !!reloaded, "a refused view says \"This view could not start.\" with Retry (reloads the screen) and Restart; no raw app error", `${(refusedLine ?? "").replace(/\s+/g, " ")}; loads before ${loads0}`);
  await command("content.clear", { instance: "station-b" });

  // 9. content.list: seen showing from both browsers with the app's run id
  const runNow = (await debug(B))[bigL]!.run;
  let seen: { viewer: string; state: string; run?: string }[] = [];
  for (let n = 0; n < 40; n++) {
    seen = (await contentList()).screens.find(s => s.instance === "desk-a" && s.screen === "S_big_screen_L")?.seen ?? [];
    if (seen.filter(s => s.state === "showing" && s.run === runNow).length >= 2) break;
    await sleep(150);
  }
  step(seen.filter(s => s.state === "showing" && s.run === runNow).length >= 2, "content.list shows seen: showing from both browsers with the app's run id", JSON.stringify(seen));

  // 10. the Settings switch removes every frame and reports off
  await press(A, `document.querySelector('[aria-label="Settings"]')`);
  await until(A, `[...document.querySelectorAll('.rw-check')].some(e => e.textContent === 'Live screen content')`);
  await press(A, `[...document.querySelectorAll('.rw-check')].find(e => e.textContent === 'Live screen content').querySelector('input')`);
  const gone = await until(A, `document.querySelectorAll('.rv-frames iframe').length === 0`, 3000);
  let off = false;
  for (let n = 0; n < 30 && !off; n++) {
    const s = (await contentList()).screens.find(s => s.instance === "desk-a" && s.screen === "S_big_screen_L")?.seen ?? [];
    off = s.some(x => x.state === "off") && s.some(x => x.state === "showing");
    if (!off) await sleep(150);
  }
  step(!!gone && off, "Settings › Live screen content off: no frames, and this browser reports off");
  await press(A, `[...document.querySelectorAll('.rw-check')].find(e => e.textContent === 'Live screen content').querySelector('input')`);
  await A.evaluate(`document.querySelector('[aria-label="Close settings"]')?.click()`);

  // 11. Save picture without tab capture: live screens become plates, never transparent holes
  // B (another browser) has not accepted the site: it waits, and is accepted through the card, as a person would
  const waitsB = await until(B, `window.__synergonLive()['${wall}']?.state === 'awaiting_click'`, 4000);
  await view(B, "Front");
  await objectRow(B, "Wall display");
  await until(B, `document.querySelector('select[aria-label="Selected component"]')`);
  await B.evaluate(`(() => { const pick = document.querySelector('select[aria-label="Selected component"]'); pick.value = 'S_screen'; pick.dispatchEvent(new Event('change')); })()`);
  await until(B, `[...document.querySelectorAll('.rm-live-status button')].some(b => b.textContent === 'Show')`, 3000);
  await press(B, `[...document.querySelectorAll('.rm-live-status button')].find(b => b.textContent === 'Show')`);
  await until(B, `(() => { const d = window.__synergonLive()['${wall}']; return d && d.displayed && d.hole; })()`, 6000);
  await sleep(300);
  const wallPoint = (await debug(B))[wall]?.point;
  await B.call("Page.setDownloadBehavior", { behavior: "allow", downloadPath: temp });
  await press(B, `document.querySelector('[aria-label="Save picture"]')`);
  const saved = await until<string>(B, `(() => { const t = document.querySelector('.rm-notice')?.innerText || ''; return /Room picture saved/.test(t) ? t : null; })()`, 15_000);
  let png: string | undefined;
  for (let n = 0; n < 50 * SLOW && !png; n++) { png = readdirSync(temp).find(f => f.endsWith(".png") && !["desk.png", "oblique.png", "resting.png"].includes(f)); if (!png) await sleep(100); }
  let pixel: number[] | null = null;
  if (png && wallPoint) {
    const b64 = readFileSync(join(temp, png)).toString("base64");
    pixel = await B.evaluate(`(async () => { const img = new Image(); img.src = 'data:image/png;base64,${b64}'; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const stage = document.querySelector('.rv-stage').getBoundingClientRect(), orbit = document.querySelector('.rv-orbit').getBoundingClientRect(), k = img.width / stage.width;
      const px = Math.round((orbit.left - stage.left + ${wallPoint[0]}) * k), py = Math.round((orbit.top - stage.top + ${wallPoint[1]}) * k + 0.12 * 0);
      const d = x.getImageData(px - 20, py + 25, 1, 1).data; return [...d]; })()`);
  }
  step(!!waitsB && !!saved && /shown as labels/.test(saved) && !!pixel && pixel[3] === 255 && pixel[0]! < 90 && pixel[1]! < 90,
    "Save picture without tab capture: live screens saved as labelled plates (opaque), with the note", `pixel ${JSON.stringify(pixel)}; ${saved}`);

  // 12. a lost graphics context: the 3D view comes back with the environment and plates
  await view(A, "Front");
  const silentKey = "display-a/S_screen";
  await until(A, `(() => { const d = window.__synergonLive()['${silentKey}']; return d && d.state === 'not_answering' && d.point; })()`, 8000);
  await frames(A);
  const sample = () => A.evaluate(`(() => { const c = document.querySelector('.rv-orbit canvas'), x = document.createElement('canvas'); x.width = c.width; x.height = c.height;
    const g = x.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, x.width, x.height).data; let lit = 0;
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 0 && (d[i] + d[i + 1] + d[i + 2]) > 30) lit++;
    const p = window.__synergonLive()['${silentKey}']?.point, k = c.width / c.clientWidth, q = p ? g.getImageData(Math.round(p[0] * k), Math.round(p[1] * k), 1, 1).data : null;
    return { lit, plate: q ? [...q] : null }; })()`) as Promise<{ lit: number; plate: number[] | null }>;
  const before12 = await sample();
  await A.screenshot(join(temp, "context-before.png"));
  // the programs are built anew, a few at a time: the view says when its full look is back (it took 0.6 s on a busy machine, and a fixed
  // 0.3 s looked too early). It says so from the loss on, not only from the restore: the canvas is empty between the two
  const said = await A.evaluate(`(async () => { let said = ''; document.querySelector('.rv-orbit canvas').addEventListener('webglcontextlost', () => { said = document.querySelector('.rv-stage').dataset.look; }, { once: true });
    await window.__synergonLoseContext(); return said; })()`) as string;
  await until(A, "document.querySelector('.rv-stage').dataset.look === 'full'", 10_000);
  const after12 = await sample();
  await A.screenshot(join(temp, "context-after.png"));
  const dark = (q: number[] | null) => !!q && q[3] === 255 && q[0]! < 70 && q[1]! < 70 && q[2]! < 80;
  step(after12.lit > before12.lit * 0.9 && dark(before12.plate) && dark(after12.plate) && said === "loading", "lost graphics context: the view is drawn again with its environment and plates",
    `said at the loss: ${said}; lit samples ${before12.lit} → ${after12.lit}; plate ${JSON.stringify(before12.plate)} → ${JSON.stringify(after12.plate)}`);

  // 14. pictures on the rig's curved monitor: Station A alone, from behind its seat. The second browser is closed first:
  // its own picture pages would otherwise keep sending (it sees the monitors) and be counted with A's.
  await B.close();
  const mon = "station-a/S_mon_screen", mon2 = "station-b/S_mon_screen";
  const renders = (p: Page) => p.evaluate("window.__synergonRenders()") as Promise<{ renders: number; content: number; ticks: number }>;
  const rendersPerS = async (p: Page, ms: number) => { const a = await renders(p); await sleep(ms); const b = await renders(p); return (b.renders - a.renders) * 1000 / ms; };
  const sentOf = async (v: string) => ((await (await fetch(provider.url.origin + "/events")).json()) as { frames: Record<string, { sent?: number }> }).frames["/pictures?" + v]?.sent ?? 0;
  const focus = async (p: Page, label: string) => {
    await p.evaluate(`document.querySelector('[aria-label="Return to whole scene"]')?.click()`);
    await until(p, `!document.querySelector('.rv-stage').dataset.focusedAsset`, 5000);
    await press(p, `document.querySelector('[aria-label="View scope"]')`);
    await press(p, `document.querySelector('[aria-label=${JSON.stringify("Focus on " + label)}]')`);
    await until(p, `!!document.querySelector('.rv-stage').dataset.focusedAsset`, 5000);
  };
  /** Points over a screen (page px) from its projected corners, each marked with whether the screen itself is the
   *  nearest thing there (the page's own pick, with depth). */
  const screenGrid = (p: Page, key: string) => p.evaluate(`(() => { const d = window.__synergonLive()[${JSON.stringify(key)}]; if (!d || !d.corners) return [];
    const c = d.corners, b = document.querySelector('.rv-orbit').getBoundingClientRect(), out = [];
    for (let i = 1; i < 16; i++) for (let j = 1; j < 6; j++) { const u = i / 16, v = j / 6;
      const top = [c[0][0] + (c[1][0] - c[0][0]) * u, c[0][1] + (c[1][1] - c[0][1]) * u], bot = [c[3][0] + (c[2][0] - c[3][0]) * u, c[3][1] + (c[2][1] - c[3][1]) * u];
      const x = b.left + top[0] + (bot[0] - top[0]) * v, y = b.top + top[1] + (bot[1] - top[1]) * v, any = window.__synergonLiveAt(x, y).any || '';
      out.push([x, y, any.startsWith(${JSON.stringify(key)} + ':')]); }
    return out; })()`) as Promise<[number, number, boolean][]>;
  const pixels = (p: Page, pts: [number, number, boolean][]) => p.evaluate(`(() => { const c = document.querySelector('.rv-orbit canvas'), b = c.getBoundingClientRect(), x = document.createElement('canvas');
    x.width = c.width; x.height = c.height; const g = x.getContext('2d'); g.drawImage(c, 0, 0); const k = c.width / b.width;
    return ${JSON.stringify(pts)}.map(([px, py]) => [...g.getImageData(Math.round((px - b.left) * k), Math.round((py - b.top) * k), 1, 1).data]); })()`) as Promise<number[][]>;
  const moved = (a: number[], b: number[]) => Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!) > 24;
  /** Share of the screen's own points whose colour changed between two reads, and of the points something hides. */
  async function change(p: Page, key: string) {
    const grid = await screenGrid(p, key), before = await pixels(p, grid);
    await sleep(700);
    const after = await pixels(p, grid), own = grid.map((g, i) => [g[2], moved(before[i]!, after[i]!)] as const);
    const share = (mine: boolean) => { const set = own.filter(o => o[0] === mine); return { n: set.length, changed: set.length ? set.filter(o => o[1]).length / set.length : 0 }; };
    return { grid, screen: share(true), hidden: share(false), after };
  }
  const saturated = (q: number[] | undefined) => !!q && Math.max(q[0]!, q[1]!, q[2]!) - Math.min(q[0]!, q[1]!, q[2]!) > 60;
  await command("content.show", { instance: "station-a", screen: "S_mon_screen", item: "pictures", app: "fake" });
  await focus(A, "Station A");
  await view(A, "Back");
  const pictured = await until(A, `(() => { const d = window.__synergonLive()['${mon}']; return d && d.picture && d.corners && d.state === 'showing' ? d : null; })()`, 15_000) as Record<string, unknown> | null;
  await frames(A, 3);
  const c14 = await change(A, mon);
  const flatFrame = await A.evaluate(`(() => { const f = document.querySelector('.rv-frames iframe[data-key="${mon}"]'); return !f || f.style.opacity !== '0' || f.style.transform !== 'translate(0px, 0px)' || window.__synergonLive()['${mon}'].displayed; })()`);
  step(!!pictured && pictured.curved === true && !flatFrame && c14.screen.n >= 20 && c14.screen.changed >= 0.8 && c14.hidden.n >= 3 && c14.hidden.changed <= 0.1,
    "a picture page on the rig's curved monitor: drawn into the screen (its pixels change), hidden behind the seat, its frame parked",
    `screen ${c14.screen.n} points, ${Math.round(c14.screen.changed * 100)} % changed; hidden ${c14.hidden.n}, ${Math.round(c14.hidden.changed * 100)} % changed; flat frame ${flatFrame}; ${JSON.stringify(pictured && pictured.pictures)}`);
  await A.screenshot(join(temp, "curved.png"));
  // no redraw storm: with a still camera, one redraw per content tick (10 a second), also with a second picture screen
  const still1 = await rendersPerS(A, 2000);
  // the picture-only render (picture-render.ts), the monitor seen from behind its seat: with a still camera and nothing but
  // pictures changing, the sheet is drawn alone and the whole scene is not walked once per picture (until 2026-12-03 every
  // content tick walked all 458 meshes of the demo, 7 to 8 ms of script each); and what the sheet alone draws is, pixel for
  // pixel, what a whole render draws then
  type Counted = { walks: number; screens: number; content: number; fallbacks: Record<string, number> };
  const a16 = await A.evaluate("window.__synergonRenders()") as Counted;
  await sleep(3000);
  const b16 = await A.evaluate("window.__synergonRenders()") as Counted;
  const walks16 = (b16.walks - a16.walks) / 3, alone16 = (b16.screens - a16.screens) / 3;
  await A.evaluate("window.__synergonProveAlone(12)");
  const alone = `window.__synergonProofs().filter(p => p.kind === "alone")`;
  const proofs16 = (await until<{ differ: number; drawn: number; most: number }[]>(A, `(() => { const p = ${alone}; return p.filter(q => q.drawn > 0).length >= 3 ? p : null; })()`, 6000)) ?? await A.evaluate(alone) as { differ: number; drawn: number; most: number }[];
  await A.evaluate("window.__synergonProveAlone(0)");
  step(alone16 >= 5 && walks16 <= 3 && proofs16.length >= 3 && proofs16.every(p => p.differ === 0) && proofs16.filter(p => p.drawn > 0).length >= 2,
    "pictures alone: a still camera draws the picture sheets alone, walks the scene at most 3 times a second, and the sheets alone are pixel-identical to a whole render",
    `${alone16.toFixed(1)} drawn alone/s, ${walks16.toFixed(1)} walks/s, fallbacks ${JSON.stringify(b16.fallbacks)}; proofs ${proofs16.map(p => `${p.differ} of ${p.drawn} drawn px differ (most ${p.most})`).join("; ")}`);
  await command("content.show", { instance: "station-b", screen: "S_mon_screen", item: "pictures", app: "fake" });
  await A.evaluate(`document.querySelector('[aria-label="Return to whole scene"]')?.click()`);
  await until(A, `!document.querySelector('.rv-stage').dataset.focusedAsset`, 5000);
  await view(A, "Left");
  await until(A, `(() => { const d = window.__synergonLive(); return d['${mon}']?.picture && d['${mon}'].point && d['${mon2}']?.picture && d['${mon2}'].point; })()`, 15_000);
  await sleep(500);
  const still2 = await rendersPerS(A, 2500);
  const pictureRates = Object.values(await debug(A)).filter(d => (d as { picture?: boolean }).picture).map(d => (d as { rate?: number }).rate);
  step(still1 >= 6 && still1 <= 11.5 && still2 >= 6 && still2 <= 11.5 && pictureRates.length === 2 && pictureRates.every(r => r === 10),
    "no redraw storm: a still camera redraws once per content tick (one or two picture screens at 10 a second)", `${still1.toFixed(1)} and ${still2.toFixed(1)} renders/s; rates ${pictureRates.join(",")}`);
  // screen light from the pictures' mean colour (no read-back): applied at most twice a second
  const light = await until<number[]>(A, `window.__synergonLive()['${mon}']?.light`, 3000);
  step(!!light && light.length === 3 && saturated(light), "screen light takes the picture's mean colour", JSON.stringify(light));
  // rate 0 out of sight: only the freestanding display in view; the picture pages stop and nothing is redrawn
  await clearEvents();
  const displayLabel = (await command("state", {})).result.scene.instances.find((i: { id: string }) => i.id === "display-a").label;
  await focus(A, displayLabel);
  await until(A, `(() => { const d = window.__synergonLive(); return !d['${mon}'].point && !d['${mon2}'].point && d['${mon}'].rate === 0 && d['${mon2}'].rate === 0; })()`, 5000);
  await sleep(1500);
  const sentA = await sentOf("one"), sentB = await sentOf("two"), away = await rendersPerS(A, 2200);
  const sentA2 = await sentOf("one"), sentB2 = await sentOf("two");
  const toldZero = (await events()).filter(e => e.type === "message:rate" && (e as unknown as { fps: number }).fps === 0 && e.page === "/pictures").length;
  step(toldZero >= 2 && sentA2 === sentA && sentB2 === sentB && away <= 0.5, "out of sight: picture pages told rate 0 send nothing, and nothing is redrawn",
    `rate 0 told ${toldZero}×; sent ${sentA}→${sentA2}, ${sentB}→${sentB2}; ${away.toFixed(1)} renders/s`);
  // Save picture: the pictures are in the canvas, so the saved picture has them (no tab capture, no labels). The screen shows a
  // plain colour card for this step: the pattern's white bars and counter lay on the sampled points in 25 to 35 % of 60 reads
  // (10 of the 11 failures of this check in the log; release review, 2026-12-02), and white is not a picture's colour here.
  const showing = (v: string) => `(() => { const d = window.__synergonLive()['${mon}']; return d && d.picture && d.corners && d.rate === 10 && d.state === 'showing' && (d.href ?? '').includes('view=${v}') && d.pictures?.uploads >= 3 ? d : null; })()`;
  await command("content.show", { instance: "station-a", screen: "S_mon_screen", item: "pictures", app: "fake", view: "card" });
  await focus(A, "Station A");
  await view(A, "Back");
  const carded = await until(A, showing("card"), 15_000);
  await sleep(600);
  const onScreen = (await screenGrid(A, mon)).filter(g => g[2]);
  await A.call("Page.setDownloadBehavior", { behavior: "allow", downloadPath: temp });
  const pngsBefore = new Set(readdirSync(temp).filter(f => f.endsWith(".png")));
  await watchNotices(A);   // (the page was reloaded since)
  await press(A, `document.querySelector('[aria-label="Save picture"]')`);
  const savedA = await noticed(A, /Room picture saved/, 15_000);
  let png2: string | undefined;
  for (let n = 0; n < 50 * SLOW && !png2; n++) { png2 = readdirSync(temp).find(f => f.endsWith(".png") && !pngsBefore.has(f) && !["curved.png"].includes(f)); if (!png2) await sleep(100); }
  let savedPixels: number[][] = [];
  if (png2 && onScreen.length) {
    const b64 = readFileSync(join(temp, png2)).toString("base64");
    savedPixels = await A.evaluate(`(async () => { const img = new Image(); img.src = 'data:image/png;base64,${b64}'; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const stage = document.querySelector('.rv-stage').getBoundingClientRect(), k = img.width / stage.width;
      return ${JSON.stringify(onScreen)}.map(([px, py]) => [...x.getImageData(Math.round((px - stage.left) * k), Math.round((py - stage.top) * k), 1, 1).data]); })()`);
  }
  step(!!carded && !!savedA && !/labels/.test(savedA) && savedPixels.length >= 20 && savedPixels.filter(saturated).length >= savedPixels.length * 0.8,
    "Save picture includes the pictures on the curved monitor (no labels, no tab capture)", `${(savedA ?? "").replace(/\s+/g, " ")}; ${savedPixels.filter(saturated).length}/${savedPixels.length} picture pixels`);
  await command("content.show", { instance: "station-a", screen: "S_mon_screen", item: "pictures", app: "fake", view: "one" });
  await until(A, showing("one"), 15_000);
  // Use on a picture screen: the parked frame is raised flat in front of the view and gets the click; Done parks it again
  const usePoint = await (async () => { for (const g of onScreen) if (await A.evaluate(`window.__synergonLiveAt(${g[0]}, ${g[1]}).screen === '${mon}'`)) return g; return null; })();
  let used = false, detailUse = "no point on the monitor to double-click";
  if (usePoint) {
    await click(A, usePoint[0], usePoint[1], 2);
    const inUse = await until(A, `document.querySelector('.rv-stage').dataset.liveUse === '${mon}'`, 3000);
    await steady(A);
    const raised = await A.evaluate(`(() => { const f = document.querySelector('.rv-frames iframe[data-key="${mon}"]'); return !!f && f.style.opacity === '' && f.style.zIndex === '2' && f.style.transform.startsWith('matrix3d'); })()`);
    await clearEvents();
    const b = await framePoint(A, mon, 140, 144);
    if (b) await click(A, b[0], b[1]);
    await sleep(500);
    const clicked = (await events()).some(e => e.page === "/pictures" && e.type === "click" && e.target === "ack");
    await press(A, `document.querySelector('.rv-use-done')`);
    await until(A, `!document.querySelector('.rv-stage').dataset.liveUse`, 3000);
    await steady(A);
    const parked = await A.evaluate(`(() => { const f = document.querySelector('.rv-frames iframe[data-key="${mon}"]'); const d = window.__synergonLive()['${mon}']; return !!f && f.style.opacity === '0' && f.style.transform === 'translate(0px, 0px)' && f.hasAttribute('inert') && d.picture && !d.displayed; })()`);
    used = !!inUse && raised && clicked && parked;
    detailUse = `use ${!!inUse}, raised ${raised}, click ${clicked}, parked again ${parked}`;
  }
  step(used, "Use on a picture screen: the frame is raised flat in front of the view, takes the click, and is parked again after Done", detailUse);
  // a lost graphics context: the picture is uploaded again and keeps moving
  await A.evaluate("window.__synergonLoseContext()");
  await sleep(400);
  const c15 = await change(A, mon);
  step(c15.screen.n >= 20 && c15.screen.changed >= 0.8 && c15.after.filter((q, i) => c15.grid[i]![2] && saturated(q)).length >= c15.screen.n * 0.6,
    "after a lost graphics context the picture is drawn again and keeps moving", `${Math.round(c15.screen.changed * 100)} % of ${c15.screen.n} changed, ${c15.after.filter((q, i) => c15.grid[i]![2] && saturated(q)).length} in colour`);
  // pages without pictures on a curved screen: an app view (ready without pixels) and a plain page (no greeting) get
  // the plate "This page cannot be shown on a curved screen", never a flat frame
  await command("content.show", { instance: "station-a", screen: "S_mon_screen", item: "demo", app: "fake", view: "five" });
  const appFlat = await until(A, `(() => { const d = window.__synergonLive()['${mon}']; return d && d.state === 'flat_only' && !d.framed && !d.picture; })()`, 6000);
  await command("content.show", { instance: "station-a", screen: "S_mon_screen", url: provider.url.origin + "/page" });
  const sawFrame = await A.evaluate(`(() => { window.__flatSeen = false; const t = setInterval(() => { const f = document.querySelector('.rv-frames iframe[data-key="${mon}"]'); if (f && f.style.opacity !== '0' && f.style.display !== 'none') __flatSeen = true; }, 50); setTimeout(() => clearInterval(t), 6000); return true; })()`);
  const pageFlat = await until(A, `(() => { const d = window.__synergonLive()['${mon}']; return d && d.state === 'flat_only' && !d.framed; })()`, 8000);
  // (Station A is in focus: its panel shows its Screens section)
  const card = await until<string>(A, `(() => { const s = [...document.querySelectorAll('.rm-live-status')].map(e => e.innerText).find(t => /curved/.test(t)); return s || null; })()`, 3000);
  step(!!appFlat && !!pageFlat && !!sawFrame && !(await A.evaluate("window.__flatSeen")) && !!card,
    "pages without pictures on a curved screen show the plate (app view and plain page), never a flat frame", `app ${!!appFlat}, page ${!!pageFlat}; ${(card ?? "").replace(/\s+/g, " ")}`);
  await command("content.clear", { instance: "station-a" }); await command("content.clear", { instance: "station-b" });

  // 12b. the crash guard: a tab whose page ends while it shows live frames (here Page.crash; on an iPhone, Safari ending
  // a page that uses too much memory and loading it again) comes back with live content off, the switch unticked and
  // the status line saying why; ticked again, the frames return; an ordinary reload then keeps them
  await command("content.show", { instance: "desk-a", app: "fake", item: "demo" });
  const C = await browsers[1]!.page(site + "/workspaces/" + sceneId + "?liveTimeouts=fast");
  await C.viewport(1280, 860);
  const showingC = `(() => { const d = window.__synergonLive?.(); return !!d && Object.values(d).some(x => x.state === 'showing' && x.framed); })()`;
  const liveC = await until(C, showingC, 30_000);
  const markedC = await C.evaluate(`sessionStorage.getItem('synergon.live.showing') === '1'`);
  void C.call("Page.crash").catch(() => {});
  await sleep(500);
  await C.call("Page.reload");
  const offC = await until(C, `!!window.__synergonLive && Object.values(window.__synergonLive()).some(x => x.state === 'off') && document.querySelectorAll('.rv-frames iframe').length === 0 && localStorage.getItem('synergon.live.on') === '0'`, 30_000);
  await objectRow(C, "Operator desk");
  const whyC = await until<string>(C, `[...document.querySelectorAll('.rm-live-status')].map(e => e.innerText).find(t => /turned off for this browser: the page closed while showing it/.test(t)) || null`, 4000);
  await press(C, `document.querySelector('[aria-label="Settings"]')`);
  const tickC = `[...document.querySelectorAll('.rw-check')].find(e => e.textContent === 'Live screen content')?.querySelector('input')`;
  const untickedC = await until(C, `${tickC} && !${tickC}.checked`, 4000);
  await press(C, tickC);
  const backC = await until(C, showingC, 30_000);
  await C.call("Page.reload");
  await sleep(1500);
  const keptC = await until(C, showingC, 30_000) && await C.evaluate(`localStorage.getItem('synergon.live.on') === '1'`);
  step(!!liveC && !!markedC && !!offC && !!whyC && !!untickedC && !!backC && !!keptC,
    "a tab whose page ended while showing live frames loads again with live content off and says why; ticked, they return; a reload keeps them",
    `live ${!!liveC}, marked ${!!markedC}, off ${!!offC}, sentence ${!!whyC}, unticked ${!!untickedC}, back ${!!backC}, kept after a reload ${!!keptC}` + (C.errors.length ? "; " + C.errors.join(" | ") : ""));
  await C.close();
  await command("content.clear", { instance: "desk-a" });

  // 13. nothing logged
  const errs = [...new Set([...A.errors, ...B.errors])];
  step(errs.length === 0, "no errors or warnings in either browser", errs.join(" | "));
  console.log(`screens: ${join(temp, "desk.png")}, ${obliqueShot}`);
} catch (e) {
  step(false, "run", e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  for (const b of browsers) await b.close();
  service.close(); provider.close();
  if (!process.env.KEEP) rmSync(temp, { recursive: true, force: true });
}
console.log(`live screen content: ${failures ? failures + " failure(s)" : "all steps passed"} in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(failures ? 1 : 0);
