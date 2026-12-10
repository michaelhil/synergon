// The demo in the browser (2026-12-01): a control room whose outline is not a rectangle. The page opens it without an
// error or a warning (two operator desks' lamps once asked for more texture units than a GPU gives a material); every
// person is drawn, the supervisor and the two desk operators seated in task chairs (the chair binding; probed); turning
// their chairs a little and back leaves every joint of everybody as it was, the fingers too; the plan draws the eight walls with the doorway open in the rear wall, two door leaves and no window;
// the 3D view builds one wall per side of the outline and cuts away those toward the camera; the room panel offers the
// doorway on its wall and no window; a width typed in the panel scales the outline and the walls are rebuilt.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { readScene } from "./scene-read.ts";
import { windowOf } from "../shared/scene-view.ts";

const temp = mkdtempSync(join(tmpdir(), "synergon-control-room-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, ms = 120_000) {
  const t0 = Date.now();
  for (;;) { if (await page.evaluate(test).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error("Failed waiting for " + test + "; " + page.errors.slice(0, 3).join(" | ")); await Bun.sleep(100); }
}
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
    const r = await post("/api/scenes/" + scene + "/command", { id: "pose.apply", args: { instance: p.seat, values: { J_seat_swivel: value }, allowAssumed: true } });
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
  // the room panel: the doorway on its wall, no window; the outline's box
  await page.evaluate("[...document.querySelectorAll('.rm-object-row, .rm-row, button')].find(b => b.textContent.trim().startsWith('Room envelope'))?.click()");
  await wait(page, "[...document.querySelectorAll('.rm-help')].some(p => p.textContent.includes('8 walls'))", 20_000);
  const panel = await page.evaluate("document.querySelector('.rm-panel, aside, #panel, body').innerText") as string;
  assert(/Doorway/.test(panel) && !/\bWindow\b/.test(panel), "the panel offers the doorway and no window");
  // a wider room: the outline follows its box, the walls are rebuilt
  const wider = await post("/api/scenes/" + scene + "/command", { id: "room.set", args: { width: 14.2 } });
  assert.equal(wider.ok ?? true, true, JSON.stringify(wider).slice(0, 300));
  await wait(page, "document.querySelector('.rv-plan .rv-dim-label')?.textContent === '14.20 m'", 20_000);
  const after = await read();
  assert.equal(Math.max(...after.view.room.outline!.map((p: number[]) => p[0])), 14.2);
  // a seated person's panel: its chair's card offers the gaze and the hands, and no grips or pedals
  await page.evaluate("[...document.querySelectorAll('.rm-object-row, .rm-row, button')].find(b => b.textContent.trim().startsWith('Supervisor') && !b.textContent.includes('desk') && !b.textContent.includes('chair'))?.click()");
  await wait(page, "[...document.querySelectorAll('.rm-help')].some(p => p.textContent.includes(\"Seated in Supervisor's chair\"))", 20_000);
  const card = await page.evaluate("document.querySelector('.rm-panel, aside, #panel, body').innerText") as string;
  assert(/Looks at/.test(card) && /Right hand/.test(card) && /Stand up beside the chair/.test(card) && !/joystick|pedal/i.test(card), "the panel of a person on a chair: gaze, hands, stand up; no joystick or pedal");
  const noise = page.errors.filter(e => !/favicon|ERR_|net::/i.test(e));
  assert.deepEqual(noise.slice(0, 3), [], "the page logged errors or warnings");
  console.log(`the control-room demo: ${people.length} people drawn (three seated in task chairs at desks: no skin inside a part of a desk or chair beyond the cushion's and backrest's designed sink, feet on the floor, hands at the keyboard; every joint as it was after four turns of the chairs and back), eight walls in 3D (${built.shown} drawn, the others cut away), ${built.lampShadows} of ${built.lampSpots} lamps with a shadow of their own, the plan's nine wall parts and double door, the panel's doorway and no window, a wider room scales the outline, no error or warning on the page`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
