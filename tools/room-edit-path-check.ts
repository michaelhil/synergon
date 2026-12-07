// Editing and dragging in the scene page do only what the change needs (campaign release A, 2026-12-02). In headless Chrome at
// a device pixel ratio of 2, on the control-room demo:
//   kept panel     after every kind of edit by another client the panel, whose parts are kept until what they show changes, is
//                  the same as one built anew (nothing selected, an occupied station, a task chair, a standing person); and an
//                  unrelated edit leaves its nodes standing
//   dragging       a joint of an occupied station: the steps do not wait for read-backs from the graphics chip and are drawn at
//                  the moving camera's pixel ratio; the person follows; when the pointer rests and after the release the picture
//                  is sharp and the seat's sink map drawn anew; Escape brings back exactly the figure of before
//   shaders        with something selected, edits of other objects build no shader program
//   shadow maps    selecting, colours, labels and the grid keep them; moving an object redraws them
//   labels         no name tag is written while labels are hidden
//   pixel ratio    the picture follows the screen's
//   Add object     the page sends no place: the server puts it on free floor, and a room without any is said in words
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";

const temp = mkdtempSync(join(tmpdir(), "synergon-edit-path-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const post = async (path: string, body: unknown) => (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) })).json() as any;
const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} }), api = "/api/scenes/" + scene;
const read = async () => (await (await fetch(site + api + "/state")).json()) as any;
const edit = async (id: string, args: object) => { const r = await post(api + "/command", { id, args }); assert(r.ok, id + " " + JSON.stringify(r)); return r.version as number; };
const browser = await Browser.launch();

/** Counted from the page's start: what waits for the graphics chip, shader programs linked. (A read into a buffer does not wait.) */
const COUNT = `(() => { const c = window.__gl = { waits: 0, programs: 0 }, P = WebGL2RenderingContext.prototype, read = P.readPixels, link = P.linkProgram;
  P.readPixels = function (...a) { if (!this.getParameter(this.PIXEL_PACK_BUFFER_BINDING)) c.waits++; return read.apply(this, a); };
  P.linkProgram = function (...a) { c.programs++; return link.apply(this, a); };
  try { localStorage.setItem('synergon.live.on', '0'); } catch {} })()`;
/** The panel as a reader sees it: elements, texts, the state of every control. */
const PANEL = `(() => { const out = [], walk = n => { if (n.nodeType === 3) { if (n.data.trim()) out.push(n.data.trim()); return; } if (n.nodeType !== 1) return;
  const t = n.tagName.toLowerCase(), own = ['class', 'title', 'aria-label', 'aria-pressed', 'aria-valuetext', 'data-focus', 'hidden', 'min', 'max', 'step'].map(a => n.getAttribute(a) === null ? '' : a + '=' + n.getAttribute(a)).filter(Boolean).join(' ');
  out.push('<' + t + ' ' + own + (/^(input|select)$/.test(t) ? ' value=' + n.value + ' checked=' + !!n.checked + ' disabled=' + n.disabled : t === 'button' ? ' disabled=' + n.disabled : t === 'details' ? ' open=' + n.open : '') + '>');
  for (const k of n.childNodes) walk(k); };
  walk(document.querySelector('.rm-scroll')); return out; })()`;
const until = async (page: Page, what: string, test: string, ms = 60_000) => page.waitFor(test, what, ms);
const revision = (page: Page, v: number) => until(page, "revision " + v, `document.querySelector('.rm-version')?.textContent === 'Revision ${v}'`);
const still = (page: Page) => until(page, "a still view", "(async()=>{const n=window.__synergonView.counts().renders;await new Promise(r=>setTimeout(r,500));return window.__synergonView.counts().renders===n && document.querySelector('.rv-progress').hidden && document.querySelector('.rv-stage').dataset.look === 'full';})()");
const counts = (page: Page) => page.evaluate("({ ...window.__synergonView.counts(), ...window.__gl })") as Promise<{ renders: number; shadows: number; waits: number; programs: number }>;
const canvas = (page: Page) => page.evaluate("(() => { const c = document.querySelector('.rv-orbit canvas'); return c.width / c.clientWidth; })()") as Promise<number>;
const row = (page: Page, name: string) => page.evaluate(`[...document.querySelectorAll('.rm-object-row')].find(b => b.querySelector('span').textContent === ${JSON.stringify(name)}).click()`);
const mouse = (page: Page, type: string, x: number, y: number, buttons = 1) => page.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });

try {
  // person_idle=0: the figures are compared exactly (their motion has a check of its own)
  const page = await browser.page("about:blank");
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: COUNT });
  await page.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await page.call("Page.navigate", { url: site + "/workspaces/" + scene + "?person_idle=0" });
  await until(page, "seven people", "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7 && document.querySelector('.rv-stage').dataset.look === 'full'", 120_000);
  await still(page);

  // ---- the kept panel
  const s0 = await read(), at = (id: string) => s0.instances.find((i: any) => i.id === id), label = (id: string) => at(id).label as string;
  const chair = s0.people.find((p: any) => p.sit).seat as string, standing = s0.people.find((p: any) => p.stand);
  const edits: [string, string, object][] = [
    ["an unrelated object moved", "instances.move", { instance: "display-a", x: at("display-a").x + .05 }],
    ["the station moved", "instances.move", { instance: "station-a", y: at("station-a").y + .05 }],
    ["the chair moved", "instances.move", { instance: chair, yaw: at(chair).yaw + 2 }],
    ["a joint of the station", "pose.set", { instance: "station-a", member: "J_mon_height", value: .02 }],
    ["the seated person's body", "person.set", { person: s0.people.find((p: any) => p.seat === "station-a").id, body: { stature: 1800 } }],
    ["the standing person's spot", "person.set", { person: standing.id, stand: { heading: standing.stand.heading + 5 } }],
    ["the ceiling lights", "lighting.set", { ceiling: { intensity: 1.2, countX: 2 } }],
    ["one station's lamps and every lamp", "lighting.set", { lamps: { intensity: .8 } }],
    ["the room's width", "room.set", { width: s0.room.width + .5 }],
    ["a new object", "instances.add", { instance: "extra", label: "Extra display", release: at("display-a").release, x: 1.2, y: 1.2 }],
    ["a new person", "person.add", { stand: { x: 2.2, y: 1.2, heading: 90 } }],
    ["a person seated elsewhere removed", "person.remove", { person: s0.people.find((p: any) => p.seat === "station-b").id }],
    ["the new object removed", "instances.remove", { instance: "extra" }],
    ["undone", "undo", {}],
    ["everything back to neutral", "scene.reset", {}],
  ];
  // every disclosure open, so that what is behind it is compared too
  const open = async () => { await page.evaluate("document.querySelectorAll('.rm-scroll details').forEach(d => d.open = true)"); await Bun.sleep(40); };
  const settled = async () => { let last = ""; for (let i = 0; i < 100; i++) { const now = JSON.stringify(await page.evaluate(PANEL)); if (now === last && !now.includes("Measuring…")) return JSON.parse(now) as string[]; last = now; await Bun.sleep(60); } throw new Error("the panel does not settle"); };
  let compared = 0, v = s0.version;
  const same = async (what: string, who: string) => {
    const kept = await settled();
    await page.evaluate("window.__synergonPanel()");
    const anew = await settled(), k = kept.findIndex((line, i) => line !== anew[i]);
    assert(k < 0 && kept.length === anew.length, `${who} selected, after "${what}": the kept panel shows ${JSON.stringify(kept.slice(Math.max(0, k - 2), k + 2))}, one built anew ${JSON.stringify(anew.slice(Math.max(0, k - 2), k + 2))}`);
    compared++;
  };
  /** the demo as it opens, whatever the edits before made of it */
  const fresh = async () => { await post("/api/projects/command", { id: "demo.open", args: { scene } }); v = (await read()).version; await revision(page, v); };
  const choices: [string, () => Promise<unknown>][] = [["nothing", () => row(page, "Room envelope")], [label("station-a"), () => row(page, label("station-a"))], [label(chair), () => row(page, label(chair))], [standing.label, () => row(page, standing.label)]];
  for (const [who, choose] of choices) {
    await fresh(); await choose(); await open(); await same("selected", who);
    // an edit elsewhere leaves the nodes: their identity, not only their look
    await page.evaluate("window.__node = document.querySelector('.rm-scroll .rm-section:last-of-type') ?? document.querySelector('.rm-scroll').lastElementChild; true");
    for (const [what, id, args] of edits) {
      v = await edit(id, args); await revision(page, v);
      if (id === "instances.move" && (args as any).instance === "display-a") assert.equal(await page.evaluate("window.__node.isConnected"), true, who + ": an unrelated edit built the panel's last part anew");
      await open(); await same(what, who);
    }
  }
  await fresh();
  await row(page, "Room envelope"); await still(page);

  // ---- shadow maps, labels, shaders
  let a = await counts(page);
  await row(page, label("station-b")); await still(page); await page.evaluate(`document.querySelector('select[aria-label="Selected component"]')?.dispatchEvent(new Event('focus'))`);
  let b = await counts(page);
  assert(b.renders > a.renders, "a selection is drawn"); assert.equal(b.shadows, a.shadows, "selecting redrew the shadow maps");
  const programs = b.programs;
  for (let i = 0; i < 4; i++) await revision(page, v = await edit("instances.move", { instance: "display-a", x: at("display-a").x + .02 * i }));
  await still(page);
  a = await counts(page);
  assert(a.shadows > b.shadows, "a moved object redraws the shadow maps"); assert.equal(a.programs, programs, "edits while something is selected built shader programs");
  assert.equal(await page.evaluate("document.querySelectorAll('.rv-orbit-tag').length"), 0, "labels are hidden, yet name tags were written");
  const box = (name: string) => page.evaluate(`[...document.querySelectorAll('.rw-check')].find(e => e.textContent === '${name}').querySelector('input').click()`);
  await page.evaluate("document.querySelector('.rw-cog').click()"); await box("Object labels"); await box("Floor grid");
  await page.evaluate(`(() => { const s = document.querySelector('select[aria-label="Colours"]'); s.value = 'parts'; s.dispatchEvent(new Event('change')); })()`);
  await until(page, "the name tags", "document.querySelectorAll('.rv-orbit-tag').length === document.querySelector('.rv-orbit').dataset.objects.split(' ').length");
  await still(page); b = await counts(page);
  assert.equal(b.shadows, a.shadows, "labels, grid or colours redrew the shadow maps");
  await box("Object labels"); await box("Floor grid");
  await page.evaluate(`(() => { const s = document.querySelector('select[aria-label="Colours"]'); s.value = 'natural'; s.dispatchEvent(new Event('change')); })()`);
  await page.evaluate("document.querySelector('[aria-label=\"Close settings\"]').click()");
  assert.equal(await page.evaluate("document.querySelectorAll('.rv-orbit-tag').length"), 0, "hidden labels left their name tags");

  // ---- dragging a joint of an occupied station
  await row(page, label("station-a")); await open(); await still(page);
  await page.evaluate(`(() => { const s = document.querySelector('select[aria-label="Adjustment"]'); s.value = 'J_seat_slide'; if (!s.value) throw new Error('no seat slide'); s.dispatchEvent(new Event('change')); })()`);
  await open(); await still(page);
  const operator = s0.people.find((p: any) => p.seat === "station-a").id;
  const body = () => page.evaluate(`JSON.stringify(window.__synergonView.bodies().find(b => b.id === '${operator}'))`) as Promise<string>;
  const slider = await page.evaluate(`(() => { const r = document.querySelector('.rm-joint-controls input[type=range]'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(), f = (r.value - r.min) / (r.max - r.min); return { x: b.left + 8 + (b.width - 16) * f, y: b.top + b.height / 2, to: f < .5 ? 1 : -1, w: b.width }; })()`);
  assert.equal(await canvas(page), 2, "the still picture has the screen's pixels");
  const before = await body(), start = await counts(page), version = (await read()).version;
  // what the page has done by the last step but two, read in one call
  let dragged!: Awaited<ReturnType<typeof counts>> & { ratio: number };
  const drag = async () => { await mouse(page, "mousePressed", slider.x, slider.y); for (let k = 1; k <= 40; k++) { await mouse(page, "mouseMoved", slider.x + slider.to * slider.w * .25 * k / 40, slider.y); await Bun.sleep(16);
    if (k === 38) dragged = await page.evaluate("(() => { const c = document.querySelector('.rv-orbit canvas'); return { ...window.__synergonView.counts(), ...window.__gl, ratio: c.width / c.clientWidth }; })()"); } };
  await drag();
  assert.equal(dragged.ratio, 1, "a drag is drawn at the moving camera's pixel ratio");
  assert(dragged.renders - start.renders > 10, "the drag was drawn"); assert.equal(dragged.programs, start.programs, "the drag built shader programs");
  // (each step waited four times or more; a machine so slow that the drag rests between two steps may wait for one of them)
  assert(dragged.waits - start.waits < 12, `the drag's steps waited for the graphics chip ${dragged.waits - start.waits} times`);
  assert.notEqual(await body(), before, "the person follows the seat");
  await until(page, "a sharp picture while the pointer rests", "(() => { const c = document.querySelector('.rv-orbit canvas'); return c.width / c.clientWidth === 2; })()", 5000);
  await until(page, "the sink map drawn anew while the pointer rests", `window.__gl.waits > ${dragged.waits}`, 5000);
  const firstDrag = { renders: dragged.renders - start.renders, waits: dragged.waits - start.waits };
  // Escape: the figure of before, exactly
  await page.call("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await mouse(page, "mouseReleased", slider.x, slider.y, 0); await still(page);
  assert.equal(await body(), before, "Escape brings back the figure"); assert.equal((await read()).version, version, "a cancelled drag wrote nothing");
  // released: saved once, the sink map drawn anew, the figure the one that a page opened now draws
  const held = await counts(page);
  await drag(); await mouse(page, "mouseReleased", slider.x + slider.to * slider.w * .25, slider.y, 0);
  await revision(page, version + 1); await still(page);
  const after = await counts(page);
  assert(after.waits > held.waits, "after the release the seat's sink map is drawn anew"); assert.equal(await canvas(page), 2, "sharp after the release");
  const other = await browser.page("about:blank"); await other.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await other.call("Page.navigate", { url: site + "/workspaces/" + scene + "?person_idle=0" });
  await until(other, "the people in a new page", "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7 && document.querySelector('.rv-stage').dataset.look === 'full'", 120_000);
  const here = JSON.parse(await body()), there = (await other.evaluate(`window.__synergonView.bodies().find(b => b.id === '${operator}')`)) as any;
  for (const k of ["chest", "head", "hand", "foot"]) here[k].forEach((x: number, i: number) => assert(Math.abs(x - there[k][i]) < 1e-5, `${k} after the drag ${x}, in a new page ${there[k][i]}`));
  await other.close();

  // ---- the screen's pixel ratio changed under the page (the browser's zoom, which changes the size too; headless Chrome's
  // emulation of a new ratio alone gives a page no signal at all, so the move to another monitor is not tested here)
  await page.call("Emulation.setDeviceMetricsOverride", { width: 1300, height: 900, deviceScaleFactor: 1, mobile: false });
  await until(page, "the picture at the new screen's ratio", "(() => { const c = document.querySelector('.rv-orbit canvas'); return c.width / c.clientWidth === 1; })()", 5000);
  await page.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await until(page, "the picture at the first screen's ratio", "(() => { const c = document.querySelector('.rv-orbit canvas'); return c.width / c.clientWidth === 2; })()", 5000);

  // ---- design mode: the shadow maps kept, the kept panel the same as one built anew, no shader for its edits and outlines
  const designButton = "document.querySelector('.rw-tool[aria-label^=\"Design mode\"]')";
  await page.evaluate("document.querySelector('[aria-label=\"Close component controls\"]')?.click()");
  await row(page, label("station-a")); await still(page); a = await counts(page);
  await page.evaluate(designButton + ".click()"); await until(page, "the station's decisions", "!!document.querySelector('.dm-object.dm-picked[data-object=\"station-a\"] .dm-decision')", 10_000); await still(page);
  b = await counts(page); assert.equal(b.shadows, a.shadows, "switching design mode on redrew the shadow maps");
  const designEdits: [string, object][] = [
    ["the station's placement confirmed", { object: "station-a", decisions: ["placement"], to: "confirmed" }],
    ["its model assigned", { object: "station-a", decisions: ["model"], to: "delegated", owner: "Vendor", due: "2027-01-15", note: "Check the base" }],
    ["the room's door assigned", { object: "room", decisions: ["door"], to: "delegated", owner: "Architect" }],
    ["its model deficient, keeping its owner", { object: "station-a", decisions: ["model"], to: "deficient", note: "Too old" }],
    ["its model assigned again, to the owner it kept", { object: "station-a", decisions: ["model"], to: "delegated" }],
    ["the station reopened", { object: "station-a", to: "open" }],
    ["undone", {}],
  ];
  for (const [what, args] of designEdits) { v = await edit(what === "undone" ? "undo" : "design.set", args); await revision(page, v); await open(); await same(what, "design mode, " + label("station-a")); }
  // the assign form open, an owner typed, and an edit of somebody else
  await page.evaluate("document.querySelector('.dm-picked .dm-assign').click()"); await until(page, "the assign form", "!!document.querySelector('.dm-form')", 5000);
  await page.evaluate("(() => { const i = document.querySelector('[data-focus=dm-owner]'); i.value = 'Facilities'; i.dispatchEvent(new Event('input')); })()");
  v = await edit("design.set", { object: "room", decisions: ["floor"], to: "confirmed" }); await revision(page, v); await same("another object confirmed while the form is open", "design mode");
  assert.equal(await page.evaluate("document.querySelector('[data-focus=dm-owner]').value"), "Facilities", "the owner typed into the assign form was lost");
  await page.evaluate("[...document.querySelectorAll('.dm-form .rm-button')].find(b => b.textContent === 'Cancel').click()");
  // a filter (its objects listed open and outlined), the room unfolded by hand, and All again
  await page.evaluate("document.querySelector('[data-focus=dm-filter-open]').click()"); await until(page, "the unchecked listed", "document.querySelector('[data-focus=dm-filter-open]')?.getAttribute('aria-pressed') === 'true'", 5000);
  await open(); await same("the unchecked decisions listed", "design mode");
  await page.evaluate("document.querySelector('[data-focus=dm-filter-confirmed]').click()"); await until(page, "the confirmed listed too", "document.querySelector('[data-focus=dm-filter-confirmed]')?.getAttribute('aria-pressed') === 'true'", 5000);
  await page.evaluate("document.querySelector('[data-focus=\"dm-fold-room\"]').click()"); await open(); await same("two filters, the room folded by hand", "design mode");
  await page.evaluate("document.querySelector('[data-focus=dm-filter-all]').click()"); await until(page, "all listed", "document.querySelector('[data-focus=dm-filter-all]')?.getAttribute('aria-pressed') === 'true'", 5000);
  await page.evaluate("document.querySelector('[data-focus=\"dm-fold-room\"]').click()"); await open(); await same("all, the room unfolded by hand", "design mode");
  await still(page); const designed = await counts(page);
  assert.equal(designed.shadows, b.shadows, "design edits, undo or outlines redrew the shadow maps"); assert.equal(designed.programs, b.programs, "design edits or outlines built shader programs");
  await page.evaluate(designButton + ".click()"); await still(page);

  // ---- Add object: no x and y go out; the place is the server's. The demo has a free place for one more video wall, not for two
  await page.evaluate("document.querySelector('[aria-label=\"Close component controls\"]')?.click()"); await row(page, "Room envelope");
  const add = async () => { await page.evaluate("[...document.querySelectorAll('.rm-primary')].find(b => b.textContent === 'Add object').click()"); await until(page, "the library", "!!document.querySelector('.rm-library-form')", 5000);
    await page.evaluate("[...document.querySelectorAll('.rm-library-row')].find(b => /Video wall/i.test(b.textContent)).click()"); await page.evaluate("document.querySelector('.rm-library-form').requestSubmit()"); };
  const had = await read(); await add(); await revision(page, had.version + 1);
  const added = (await read()).instances.find((i: any) => !had.instances.some((j: any) => j.id === i.id));
  assert(added && added.x > 0 && added.y > 0 && added.x < had.room.width && added.y < had.room.depth && had.instances.every((i: any) => Math.hypot(i.x - added.x, i.y - added.y) > .3), "the added wall's place: " + JSON.stringify(added));
  await row(page, "Room envelope"); await add();
  await until(page, "the server's sentence", "/no free place/i.test(document.querySelector('.rm-notice:not([hidden])')?.textContent ?? '')", 8000);
  assert.equal((await read()).version, had.version + 1, "a refused object was added");

  assert.deepEqual(page.errors.filter(e => !/favicon|ERR_|net::/i.test(e)).slice(0, 3), [], "the page logged errors or warnings");
  console.log(`edit and drag path: ${compared} kept panels the same as built anew; a drag of ${firstDrag.renders} drawings with ${firstDrag.waits} waits for the graphics chip and no new shader, sharp and with its sink map when it rests; shadow maps kept for selection, labels, grid, colours and design mode, whose edits and outlines build no shader; no name tags while hidden; the pixel ratio follows the screen; an added object takes the server's free place, and a room without one says so`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
