// The demo in the browser (2026-12-01): a control room whose outline is not a rectangle. The page opens it without an
// error or a warning (two operator desks' lamps once asked for more texture units than a GPU gives a material); every
// person is drawn; the plan draws the eight walls with the doorway open in the rear wall, two door leaves and no window;
// the 3D view builds one wall per side of the outline and cuts away those toward the camera; the room panel offers the
// doorway on its wall and no window; a width typed in the panel scales the outline and the walls are rebuilt.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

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
  const read = async () => { const raw = await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any; return { scene: raw.scene ?? raw }; };
  const state = await read(), room = state.scene.room, people: { id: string; stand?: object }[] = state.scene.people;
  assert.equal(room.outline.length, 8, "the demo's room has eight walls");
  assert.equal(room.window, null);
  assert.deepEqual(state.scene.instances.filter((i: any) => /^(wall-display|supervisor-desk|desk-[ab]|station-[ab]|chair-[abs])$/.test(i.id)).map((i: any) => i.id).sort(),
    ["chair-a", "chair-b", "chair-s", "desk-a", "desk-b", "station-a", "station-b", "supervisor-desk", "wall-display"]);
  const page = await browser.page(site + "/workspaces/" + scene);
  await page.viewport(1440, 900);
  await wait(page, `(document.querySelector('.rv-stage')?.dataset.people ?? '').split(' ').filter(Boolean).length === ${people.length}`);
  assert.deepEqual((await page.evaluate("document.querySelector('.rv-stage').dataset.people")).split(" ").sort(), people.map(p => p.id).sort());
  await Bun.sleep(1500);
  // the standing people: soles on the floor, no skin inside a part of the desk they stand at
  const probe = await page.evaluate("window.__synergonView.clearance(0)") as { id: string; sole_mm: number; inside: Record<string, number> }[];
  assert.equal(probe.length, people.filter(p => p.stand).length, "every standing person probed");
  for (const p of probe) {
    assert(Math.abs(p.sole_mm) <= 1, `${p.id}: lowest sole ${p.sole_mm} mm from the floor`);
    assert.deepEqual(p.inside, {}, `${p.id}: skin inside an asset's part: ${JSON.stringify(p.inside)}`);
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
  assert.equal(Math.max(...after.scene.room.outline.map((p: number[]) => p[0])), 14.2);
  const noise = page.errors.filter(e => !/favicon|ERR_|net::/i.test(e));
  assert.deepEqual(noise.slice(0, 3), [], "the page logged errors or warnings");
  console.log(`the control-room demo: ${people.length} people drawn, eight walls in 3D (${built.shown} drawn, the others cut away), ${built.lampShadows} of ${built.lampSpots} lamps with a shadow of their own, the plan's nine wall parts and double door, the panel's doorway and no window, a wider room scales the outline, no error or warning on the page`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
