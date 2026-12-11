// The demo in the browser (2026-12-01): a control room whose outline is not a rectangle. The page opens it without an
// error or a warning (two operator desks' lamps once asked for more texture units than a GPU gives a material); every
// person is drawn, the supervisor and the two desk operators seated in task chairs (the chair binding; probed); turning
// their chairs a little and back leaves every joint of everybody as it was, the fingers too; the plan draws the eight walls with the doorway open in the rear wall, two door leaves and no window;
// the 3D view builds one wall per side of the outline and cuts away those toward the camera; the room panel offers the
// doorway on its wall and no window; a width typed in the panel scales the outline and the walls are rebuilt. The object list
// nests each workstation's desk and chair and the person in the chair; a door added in the panel is drawn with its own swing;
// a drag of a chair in the plan moves its workstation, desk and chair together (step 5, pieces F and G). The viewer polish
// (step 5, lane A): every wall listed with where its thickness comes from in words (no "by rule"), each opening's place told
// from an end named by the compass, numbers with a point to the centimetre, the room's only door not removable; the plan draws
// each wall at its thickness; a workstation's row picks the workstation and the plan outlines all of it; an Alt-drag moves a
// chair alone. The last polish round (designer/second/DESIGN-LOOK-2.md N1, N2, S-c): a door added in the panel opens its
// wall's fold on it and says where it went, with Undo; the warning after a chair moved alone names the parts and the
// person and offers Undo; the switch ("Task chair alone": the part by its kind) decides what a plain drag moves, and Option (Alt) reverses it for
// one drag; what will move is outlined, and the card and the status line say so in one sentence each.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { readScene } from "./scene-read.ts";
import { windowOf } from "../shared/scene-view.ts";
import type { WorkstationPart } from "../shared/scene.ts";
import { inText, kindName } from "../shared/scene-words.ts";

const temp = mkdtempSync(join(tmpdir(), "synergon-control-room-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, ms = 120_000) {
  const t0 = Date.now();
  for (;;) { if (await page.evaluate(test).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error("Failed waiting for " + test + "; " + page.errors.slice(0, 3).join(" | ")); await Bun.sleep(100); }
}
const mouse = (page: Page, type: string, x: number, y: number, buttons = 1, modifiers = 0) => page.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, modifiers });
const post = async (path: string, body: object) => (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as Promise<any>;
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
  const read = () => readScene(site + "/api/scenes/" + scene + "/state");
  const state = await read(), room = state.view.room, people: { id: string; seat?: string; sit?: object; stand?: object }[] = state.view.people;
  assert.equal(room.outline!.length, 8, "the demo's room has eight walls");
  assert.equal(windowOf(state.view), undefined, "the demo's room has no window");
  assert.deepEqual(state.view.assets.filter((i: any) => /^(wall-display|supervisor-desk|desk-[ab]|station-[ab]|chair-[abs])$/.test(i.id)).map((i: any) => i.id).sort(),
    ["chair-a", "chair-b", "chair-s", "desk-a", "desk-b", "station-a", "station-b", "supervisor-desk", "wall-display"]);
  const page = await browser.page(site + "/workspaces/" + scene);
  await page.viewport(1440, 900);
  await wait(page, `(document.querySelector('.rv-stage')?.dataset.people ?? '').split(' ').filter(Boolean).length === ${people.length} && document.querySelector('.rv-stage').dataset.look === 'full'`);
  assert.deepEqual((await page.evaluate("document.querySelector('.rv-stage').dataset.people")).split(" ").sort(), people.map(p => p.id).sort());
  await Bun.sleep(1500);
  // the standing people: soles on the floor, no skin inside a part of an asset. The people seated in task chairs (the
  // supervisor and an operator at each operator desk): no skin deeper than 4 mm inside the mesh of any part of a desk or of
  // their chair, except the chair's cushion and backrest, which take the body's designed sink (the seat rule's compression
  // and the backrest's press: under 45 and 35 mm before the drawn flattening); hands at the keyboard, the forearms laid
  // clear of the worktop, feet on the floor, and nothing the chair binding had to say.
  type Probe = { id: string; seated?: string; sole_mm: number; inside: Record<string, number>; deepest_mm?: Record<string, number>; report: any };
  const probe = await page.evaluate("window.__synergonView.clearance(0)") as Probe[];
  assert.deepEqual(probe.filter(p => !p.seated).map(p => p.id).sort(), people.filter(p => p.stand).map(p => p.id).sort(), "every standing person probed");
  assert.deepEqual(probe.filter(p => p.seated).map(p => [p.id, p.seated]).sort(), people.filter(p => p.sit).map(p => [p.id, p.seat]).sort(), "every person on a chair probed");
  assert.deepEqual(people.filter(p => p.sit).map(p => p.id).sort(), ["operator-c", "operator-d", "supervisor"]);
  const SINK: Record<string, number> = { C_seat_cushion: 45, C_back_cushion: 35 };
  for (const p of probe) {
    if (!p.seated) {
      assert(Math.abs(p.sole_mm) <= 1, `${p.id}: lowest sole ${p.sole_mm} mm from the floor`);
      assert.deepEqual(p.inside, {}, `${p.id}: skin inside an asset's part: ${JSON.stringify(p.inside)}`);
      continue;
    }
    const designed = Object.keys(SINK).map(part => p.seated + "/" + part);
    assert.deepEqual(Object.keys(p.inside).filter(part => !designed.includes(part)), [], `${p.id}: skin inside a part of a desk or of its chair: ${JSON.stringify(p.deepest_mm)}`);
    for (const [part, limit] of Object.entries(SINK)) assert((p.deepest_mm?.[p.seated + "/" + part] ?? 0) <= limit, `${p.id}: ${p.deepest_mm?.[p.seated + "/" + part]} mm into ${part}, more than the designed sink`);
    assert(p.sole_mm > -1 && p.sole_mm < 3, `${p.id}: lowest sole ${p.sole_mm} mm from the floor`);
    const r = p.report;
    assert.deepEqual(r.notes, [], `${p.id}: the chair binding's notes`);
    assert.deepEqual([r.feet.leg_short_of_floor_mm.left, r.feet.leg_short_of_floor_mm.right], [0, 0], `${p.id}: feet reach the floor`);
    for (const side of ["left", "right"]) if (/D_keyboard$/.test(r.hands[side].on)) assert(r.hands.over_desk[side].forearm_underside_above_worktop_mm >= 8, `${p.id}: the ${side} forearm lies clear of the worktop`);
    assert(r.hands.right.on.endsWith("/D_keyboard"), `${p.id}: the right hand at the desk's keyboard, not ${r.hands.right.on}`);
  }
  // posed again and again: the three task chairs turned a little and back, four times, and every joint of everybody is where it
  // was (the finger clamp went on from the last solve until 2026-12-03: the supervisor's little fingers opened by 24 degrees more)
  type Joints = Record<string, Record<string, number[]>>;
  const joints = () => page.evaluate(`(() => { const out = {}; window.__synergonView.scene().traverse(o => { if (!o.isBone) return; let h = o; while (h && h.userData.roomOperator === undefined && h.userData.roomPerson === undefined) h = h.parent;
    if (h) (out[h.userData.roomOperator ?? h.userData.roomPerson] ??= {})[o.name] = o.quaternion.toArray(); }); return out; })()`) as Promise<Joints>;
  const hands = async () => Object.fromEntries((await page.evaluate("window.__synergonView.bodies()") as { id: string; hand: number[] }[]).map(b => [b.id, b.hand]));
  const still = await joints(), placed = await hands(), far = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]!));
  assert.equal(Object.keys(still).length, people.length);
  for (let k = 0; k < 4; k++) for (const p of people.filter(p => p.sit)) for (const value of [0.06, 0]) {
    const r = await post("/api/scenes/" + scene + "/command", { id: "pose.apply", args: { part: p.seat, values: { J_seat_swivel: value }, allowAssumed: true } });
    assert(r.ok, JSON.stringify(r).slice(0, 300));
    for (let n = 0; ; n++) { const at = (await hands())[p.id]; if (at && (far(at, placed[p.id]!) < 1e-5) === (value === 0)) break; assert(n < 200, `${p.id} did not follow its chair to ${value}`); await Bun.sleep(50); }
  }
  for (const [id, now] of Object.entries(await joints())) for (const [joint, q] of Object.entries(now)) {
    const deg = 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, x, i) => s + x * still[id]![joint]![i]!, 0)))) * 180 / Math.PI;
    assert(deg < 0.01, `${id}: ${joint} is ${deg.toFixed(2)} degrees from where it was before the chairs were turned and turned back`);
  }
  // the 3D view (the demo opens in it, in the lighting view): one wall per side, some cut away toward the camera
  const built = await page.evaluate("window.__synergonView.room()") as { walls: number; shown: number; lampSpots: number; lampShadows: number };
  assert.equal(built.walls, 8);
  assert(built.shown >= 3 && built.shown <= 6, `${built.shown} of 8 walls drawn: those away from the camera`);
  assert.equal(built.lampSpots, 4, "two operator desks, two spot lamps each");
  assert.equal(built.lampShadows, 2, "only the first two lamps cast a shadow of their own");
  // the plan
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelectorAll('.rv-plan .rv-wall').length > 0", 20_000);
  const plan = await page.evaluate(`(() => { const q = s => document.querySelectorAll('.rv-plan ' + s).length;
    return { walls: q('.rv-wall'), swings: q('.rv-swing'), leaves: q('.rv-leaf'), windows: q('.rv-window'), floor: document.querySelector('.rv-plan .rv-floor').getAttribute('d').split('L').length }; })()`);
  assert.deepEqual(plan, { walls: 9, swings: 2, leaves: 2, windows: 0, floor: 8 }, "eight walls (the rear one in two parts beside the doorway), a double door, no window");
  // each wall at its own thickness: the south wall's pieces are as deep as its thickness at the plan's scale
  const drawn = await page.evaluate(`(() => { const s = Number(document.querySelector('.rv-plan').dataset.scale); const b = document.querySelector('.rv-plan .rv-wall').getBBox(); return { s, h: b.height }; })()`) as { s: number; h: number };
  const south = state.view.walls[0]!;
  assert(Math.abs(drawn.h - Math.max(south.thickness * drawn.s, 3)) < 1, `the south wall drawn ${drawn.h.toFixed(1)} px deep, its thickness ${south.thickness} m is ${(south.thickness * drawn.s).toFixed(1)} px`);
  // the room panel: the doorway on its wall, no window; the outline's box
  await page.evaluate("[...document.querySelectorAll('.rm-object-row, .rm-row, button')].find(b => b.textContent.trim().startsWith('Room envelope'))?.click()");
  await wait(page, "[...document.querySelectorAll('.rm-help')].some(p => p.textContent.includes('8 walls'))", 20_000);
  const panel = await page.evaluate("document.querySelector('.rm-panel, aside, #panel, body').innerText") as string;
  assert(/Walls, doors and windows/i.test(panel) && /\bDoor 1\b/.test(panel) && !/\bWindow 1\b/.test(panel), "the panel offers the door on its wall and no window: " + panel.slice(0, 600));
  // the object list nests: the workstation, its desk and chair under it, the person in the chair under the chair
  const nested = await page.evaluate(`[...document.querySelectorAll('.rm-object-list')][0].innerText`) as string;
  assert(/Workstation A\s+Operator desk A\s+Chair, desk A\s+Operator D/.test(nested), "the object list nests workstation A: " + nested.slice(0, 300));
  // the walls' section: every wall listed, the thickness's source in words, the door's place from its wall's east end, numbers
  // with a point to the centimetre, and the room's only door not removable (and saying why)
  const walls = await page.evaluate(`(() => { const s = document.querySelector('.rm-walls'); s.querySelectorAll('details').forEach(d => d.open = true);
    return { folds: s.querySelectorAll('details').length, remove: s.querySelector('[aria-label="Remove Door 1"]')?.disabled, text: s.innerText, fields: [...s.querySelectorAll('input.rm-number')].map(i => i.value) }; })()`) as { folds: number; remove?: boolean; text: string; fields: string[] };
  assert.equal(walls.folds, 8, "every wall of the eight is listed, with or without an opening");
  assert.equal(walls.remove, true, "the room's only door cannot be removed");
  assert(/A room needs at least one door/.test(walls.text) && /From east end/.test(walls.text) && /Standard \(0\.\d\d m\)/.test(walls.text), "the walls' words: " + walls.text.slice(0, 500));
  assert(!/by rule|left end|Back to the rule|discover/i.test(walls.text), "no jargon in the walls' section: " + walls.text.slice(0, 500));
  assert(walls.fields.length > 10 && walls.fields.every(v => /^\d+\.\d\d$/.test(v)), "every field in metres to the centimetre with a point: " + walls.fields.join(" "));
  // a second door, added in the panel on wall-4 (the front wall): drawn with its own swing, listed in the panel
  await page.evaluate(`(() => { const s = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'wall-4')); s.value = 'wall-4'; s.dispatchEvent(new Event('change')); document.querySelector('[aria-label="Add a door"]').click(); })()`);
  await wait(page, "document.querySelectorAll('.rv-plan .rv-swing').length === 3", 20_000);
  const two = await read();
  assert.deepEqual(two.view.openings.map((o: { id: string; wall: { id: string } }) => [o.id, o.wall.id]), [["door-1", "wall-0"], ["door-2", "wall-4"]], "the new door is door-2 on wall-4");
  await wait(page, "/\\bDoor 2\\b/.test(document.body.innerText)", 20_000);
  await wait(page, "document.querySelector('[aria-label=\"Remove Door 1\"]')?.disabled === false", 20_000);
  // where it went: a notice with Undo in words, its wall's fold open on it and in view
  const door2 = two.view.openings.find((o: { id: string }) => o.id === "door-2") as any, wall4 = door2.wall;
  const shown = await page.evaluate(`(() => { const n = document.querySelector('.rm-notice'), b = document.querySelector('.rm-opening[data-opening="door-2"]'), r = b?.getBoundingClientRect(), s = document.querySelector('.rm-scroll').getBoundingClientRect();
    return { notice: n.hidden ? '' : n.innerText, open: !!b?.closest('details')?.open, seen: !!r && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 }; })()`) as { notice: string; open: boolean; seen: boolean };
  const from = (wall4.length - door2.to).toFixed(2);
  assert(new RegExp("^Door 2 added to (the [a-z-]+ wall|wall \\d+), " + from.replace(".", "\\.") + " m from (its [a-z-]+ end|the [a-z-]+ wall|the wall \\d+)\\s*Undo").test(shown.notice), "the notice says where door 2 went, with Undo: " + JSON.stringify(shown.notice));
  assert(shown.open && shown.seen, "the new door's wall is open on it, in view: " + JSON.stringify(shown));
  // a drag of chair A in the plan moves workstation A: desk and chair keep their places in it
  const ws = (v: any) => ["desk-a", "chair-a"].map(id => v.assets.find((a: { id: string }) => a.id === id)) as { x: number; y: number }[];
  const [desk0, chair0] = ws(two.view);
  const box = await page.evaluate(`(() => { const r = document.querySelector('.rv-plan [data-instance="chair-a"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
  await mouse(page, "mousePressed", box.x, box.y);
  for (let k = 1; k <= 10; k++) { await mouse(page, "mouseMoved", box.x + 4 * k, box.y); await Bun.sleep(16); }
  await mouse(page, "mouseReleased", box.x + 40, box.y, 0);
  for (let n = 0; ; n++) { const now = await read(); if (ws(now.view)[0]!.x !== desk0!.x) break; assert(n < 100, "the drag of chair A moved nothing"); await Bun.sleep(100); }
  const moved = await read(), [desk1, chair1] = ws(moved.view);
  assert(desk1!.x - desk0!.x > 0.1 && Math.abs(desk1!.y - desk0!.y) < 1e-6, "the desk moved east with its chair");
  assert(Math.abs((chair1!.x - desk1!.x) - (chair0!.x - desk0!.x)) < 1e-6 && Math.abs((chair1!.y - desk1!.y) - (chair0!.y - desk0!.y)) < 1e-6, "the chair kept its place at the desk");
  assert.deepEqual((moved.doc.parts["workstation-a"] as WorkstationPart).parts["chair-a"]!.at, (two.doc.parts["workstation-a"] as WorkstationPart).parts["chair-a"]!.at, "the chair's place in its workstation is unchanged");
  // the workstation's own row picks it: the row pressed, its desk the selection, the plan outlining the whole workstation and the
  // panel saying what Placement moves
  const row = "[...document.querySelectorAll('.rm-object-workstation')].find(b => b.textContent.trim() === 'Workstation A')";
  await page.evaluate(row + ".click()");
  await wait(page, `${row}?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.rv-plan .rv-group-bounds')`, 20_000);
  const placementText = await page.evaluate("document.querySelector('.rm-scroll').innerText") as string;
  const KEY = "(?:Option \\(Alt\\)|Alt)";
  // the words the page builds from the scene, not fixed in it: each part by its release's kind, the person and the parts by
  // their labels (shared/scene-words.ts)
  const { releases: catalog } = await (await fetch(site + "/api/catalog")).json() as { releases: { id: string; kind: string; label: string }[] };
  const asset = (id: string) => moved.view.assets.find((a: { id: string }) => a.id === id) as { label: string; release: string };
  const word = (id: string) => inText(kindName(catalog.find(r => r.id === asset(id).release)!));
  const deskWord = word("desk-a"), chairWord = word("chair-a"), sitter = (moved.view.people as { label: string; seat?: string }[]).find(p => p.seat === "chair-a")!.label;
  const re = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert(new RegExp("Drag in the plan to move all of Workstation A \\(" + re(deskWord + ", " + chairWord + " and " + sitter) + "\\); hold " + KEY + " to move the " + re(deskWord) + " or the " + re(chairWord) + " alone\\.").test(placementText), "the card says what Placement moves: " + placementText.slice(-900));
  // an Alt-drag of chair A, far enough that it no longer stands at its desk, moves the chair alone: the desk stays, the
  // chair's place in its workstation changes
  const [desk2, chair2] = ws(moved.view);
  const seat = await page.evaluate(`(() => { const r = document.querySelector('.rv-plan [data-instance="chair-a"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
  await mouse(page, "mousePressed", seat.x, seat.y, 1, 1);
  for (let k = 1; k <= 10; k++) { await mouse(page, "mouseMoved", seat.x, seat.y + 9 * k, 1, 1); await Bun.sleep(16); }
  await mouse(page, "mouseReleased", seat.x, seat.y + 90, 0, 1);
  for (let n = 0; ; n++) { const now = await read(); if (ws(now.view)[1]!.y !== chair2!.y) break; assert(n < 100, "the Alt-drag of chair A moved nothing"); await Bun.sleep(100); }
  const alone = await read(), [desk3, chair3] = ws(alone.view);
  assert(desk3!.x === desk2!.x && desk3!.y === desk2!.y, "the desk stayed where it was");
  assert(chair3!.y < chair2!.y - 0.1, "the chair moved south, alone");
  assert.notDeepEqual((alone.doc.parts["workstation-a"] as WorkstationPart).parts["chair-a"]!.at, (moved.doc.parts["workstation-a"] as WorkstationPart).parts["chair-a"]!.at, "the chair's place in its workstation changed");
  // the warning in the page's words, by the parts' and the person's names, no agent's instruction, with Undo
  await wait(page, "!document.querySelector('.rm-notice').hidden", 20_000);
  const warned = await page.evaluate("document.querySelector('.rm-notice').innerText") as string;
  assert(new RegExp("^" + re(asset("chair-a").label + " is no longer at " + asset("desk-a").label + ", so " + sitter + " no longer sits at it.") + "\\s*Undo").test(warned) && !/workstation-|chair-a|desk-a|Move /.test(warned), "the warning in words, with Undo: " + JSON.stringify(warned));
  await wait(page, `document.querySelector('.rm-version')?.textContent === 'Revision ${alone.doc.version}'`, 20_000);
  // N1: the switch decides what a plain drag moves; Option (Alt) reverses it for one drag; the outline shows what moves
  const pressAt = async (id: string) => await page.evaluate(`(() => { const r = document.querySelector('.rv-plan [data-instance="${id}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
  const outline = () => page.evaluate("({ group: document.querySelectorAll('.rv-plan .rv-group-bounds').length, own: document.querySelectorAll('.rv-plan .rv-selected-bounds').length })") as Promise<{ group: number; own: number }>;
  const halfDrag = async (id: string, alt: boolean) => { const p = await pressAt(id), m = alt ? 1 : 0; await mouse(page, "mousePressed", p.x, p.y, 1, m); for (let k = 1; k <= 8; k++) { await mouse(page, "mouseMoved", p.x + 3 * k, p.y, 1, m); await Bun.sleep(16); } return { p, m }; };
  const release = async ({ p, m }: { p: { x: number; y: number }; m: number }) => { await mouse(page, "mouseReleased", p.x + 24, p.y, 0, m); };
  // an edit seen by the server, then by the page (a scene that arrives during the next drag would end that drag)
  const until = async (moved: (v: any) => boolean, what: string) => { for (let n = 0; ; n++) { const now = await read(); if (moved(now.view)) { await wait(page, `document.querySelector('.rm-version')?.textContent === 'Revision ${now.doc.version}'`, 20_000); return now; } assert(n < 100, what); await Bun.sleep(100); } };
  await page.evaluate("[...document.querySelectorAll('.rm-object-row')].find(b => b.textContent.trim().startsWith('Chair, desk A'))?.click()");
  await wait(page, `[...document.querySelectorAll('.rm-segment')].some(b => b.textContent.trim() === ${JSON.stringify(chairWord[0]!.toUpperCase() + chairWord.slice(1) + " alone")})`, 20_000);
  const whole = await page.evaluate("({ card: document.querySelector('.rm-moves').innerText, help: document.querySelector('.rm-view-help').innerText })") as { card: string; help: string };
  assert(new RegExp("^Drag in the plan to move the whole workstation; hold " + KEY + " to move the " + re(chairWord) + " alone\\.$").test(whole.card), "the card, whole workstation: " + whole.card);
  assert(new RegExp("^Drag moves the workstation · Hold " + KEY + " to move the " + re(chairWord) + " alone$").test(whole.help), "the status line, whole workstation: " + whole.help);
  assert((await outline()).group > 0, "the whole workstation outlined while it is what a drag moves");
  await page.evaluate(`[...document.querySelectorAll('.rm-segment')].find(b => b.textContent.trim() === ${JSON.stringify(chairWord[0]!.toUpperCase() + chairWord.slice(1) + " alone")}).click()`);
  await wait(page, `document.querySelector('.rm-moves')?.innerText.startsWith(${JSON.stringify("Drag in the plan to move the " + chairWord + " alone")})`, 20_000);
  const single = await page.evaluate("({ card: [...document.querySelectorAll('.rm-scroll .rm-help')].filter(p => /Drag|Alt/.test(p.innerText)).map(p => p.innerText), help: document.querySelector('.rm-view-help').innerText })") as { card: string[]; help: string };
  assert.equal(single.card.length, 1, "one sentence in the card: " + JSON.stringify(single.card));
  assert(new RegExp("^Drag in the plan to move the " + re(chairWord) + " alone; hold " + KEY + " to move the whole workstation\\.$").test(single.card[0]!), "the card, the chair alone: " + single.card[0]);
  assert(new RegExp("^Drag moves the " + re(chairWord) + " alone · Hold " + KEY + " to move the workstation$").test(single.help), "the status line, the chair alone: " + single.help);
  { const o = await outline(); assert(o.group === 0 && o.own > 0, "the chair alone outlined, not its workstation: " + JSON.stringify(o)); }
  // a plain drag with the switch on: the chair alone, outlined alone while dragging
  const [desk4, chair4] = ws((await read()).view);
  let g = await halfDrag("chair-a", false);
  { const o = await outline(); assert(o.group === 0 && o.own > 0, "while the chair is dragged alone, only the chair is outlined: " + JSON.stringify(o)); }
  await release(g);
  const plain = await until(v => ws(v)[1]!.x !== chair4!.x, "the drag of chair A with the switch on moved nothing"), [desk5, chair5] = ws(plain.view);
  assert(desk5!.x === desk4!.x && desk5!.y === desk4!.y && chair5!.x - chair4!.x > 0.1, "a plain drag with the switch on moved the chair alone");
  // an Option (Alt) drag with the switch on: the whole workstation, outlined whole while dragging
  g = await halfDrag("chair-a", true);
  assert((await outline()).group > 0, "while the workstation is dragged with Option (Alt), all of it is outlined");
  await release(g);
  const reversed = await until(v => ws(v)[0]!.x !== desk5!.x, "the Option (Alt) drag with the switch on moved nothing"), [desk6, chair6] = ws(reversed.view);
  assert(desk6!.x - desk5!.x > 0.1 && Math.abs((chair6!.x - desk6!.x) - (chair5!.x - desk5!.x)) < 1e-6, "an Option (Alt) drag with the switch on moved the whole workstation");
  // a wider room: the outline follows its box, the walls are rebuilt
  const wider = await post("/api/scenes/" + scene + "/command", { id: "room.set", args: { width: 14.2 } });
  assert.equal(wider.ok ?? true, true, JSON.stringify(wider).slice(0, 300));
  await wait(page, "document.querySelector('.rv-plan .rv-dim-label')?.textContent === '14.20 m'", 20_000);
  const after = await read();
  assert.equal(Math.max(...after.view.room.outline!.map((p: number[]) => p[0])), 14.2);
  // a seated person's panel: its chair's card offers the gaze and the hands, and no grips or pedals
  await page.evaluate("[...document.querySelectorAll('.rm-object-row, .rm-row, button')].find(b => b.textContent.trim() === 'Supervisor')?.click()");
  await wait(page, "[...document.querySelectorAll('.rm-help')].some(p => p.textContent.includes(\"Seated in Supervisor's chair\"))", 20_000);
  const card = await page.evaluate("document.querySelector('.rm-panel, aside, #panel, body').innerText") as string;
  assert(/Looks at/.test(card) && /Right hand/.test(card) && /Stand up beside the chair/.test(card) && !/joystick|pedal/i.test(card), "the panel of a person on a chair: gaze, hands, stand up; no joystick or pedal");
  const noise = page.errors.filter(e => !/favicon|ERR_|net::/i.test(e));
  assert.deepEqual(noise.slice(0, 3), [], "the page logged errors or warnings");
  console.log(`the control-room demo: ${people.length} people drawn (three seated in task chairs at desks: no skin inside a part of a desk or chair beyond the cushion's and backrest's designed sink, feet on the floor, hands at the keyboard; every joint as it was after four turns of the chairs and back), eight walls in 3D (${built.shown} drawn, the others cut away), ${built.lampShadows} of ${built.lampSpots} lamps with a shadow of their own, the plan's nine wall parts and double door, the panel's door and no window, the object list nested, the walls' section in words (every wall, the compass end, the only door kept), each wall drawn at its thickness, a door added in the panel drawn with its swing, a door added in the panel opened and named with Undo, a chair dragged moves its workstation, the workstation's row picks it outlined, an Alt-drag moves the chair alone with a warning in words and Undo, the switch "<Part> alone" moves that part alone on a plain drag and the workstation on an Option (Alt) drag, outlined as it moves, with one sentence in the card and the status line, a wider room scales the outline, no error or warning on the page`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
