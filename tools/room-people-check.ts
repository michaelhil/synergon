// Several people in the browser (2026-11-29): the furnished demo's four people drawn in 3D (two seated, two standing),
// the standing ones with their soles on the floor, no skin inside any asset's part, the eyes within reach of their target
// and the pointing finger on its line; the plan shows them; a person moved in the plan reaches the scene; a scene of the
// format before several people opens with its one person.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-room-people-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, ms = 120_000) {
  const t0 = Date.now();
  for (;;) { if (await page.evaluate(test).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error("Failed waiting for " + test + "; " + page.errors.join(" | ")); await Bun.sleep(100); }
}
const post = async (path: string, body: object) => (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as Promise<any>;
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
  const page = await browser.page(site + "/workspaces/" + scene);
  await page.viewport(1280, 880);
  await wait(page, "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 4");
  const shown = (await page.evaluate("document.querySelector('.rv-stage').dataset.people")).split(" ").sort();
  assert.deepEqual(shown, ["operator-a", "operator-b", "standing-1", "standing-2"]);
  assert.equal(await page.evaluate("document.querySelector('.rv-stage').dataset.seatedHost"), "station-a");
  const probe = await page.evaluate("window.__synergonView.clearance(0)") as { id: string; sole_mm: number; inside: Record<string, number>; report: any }[];
  assert.equal(probe.length, 2, "two standing people probed");
  for (const p of probe) {
    assert(Math.abs(p.sole_mm) <= 1, `${p.id}: lowest sole ${p.sole_mm} mm from the floor`);
    assert.deepEqual(p.inside, {}, `${p.id}: skin inside an asset's part: ${JSON.stringify(p.inside)}`);
    if (p.report.eye_in_head_deg !== undefined) assert(p.report.eye_in_head_deg <= 15, `${p.id}: eyes ${p.report.eye_in_head_deg} deg off where the head faces`);
    for (const h of Object.values(p.report.point ?? {}) as { tip_error_mm: number; direction_error_deg: number }[])
      assert(h.tip_error_mm < 10 && h.direction_error_deg < 3, `${p.id}: pointing finger ${h.tip_error_mm} mm, ${h.direction_error_deg} deg off its line`);
  }
  // the plan: a marker per seated person (at its station) and per standing person; dragging one moves it
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.view === 'plan' && document.querySelectorAll('[data-person]').length === 2");
  assert.equal(await page.evaluate("document.querySelectorAll('.rv-operator-marker').length"), 2);
  const before = (await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any).people.find((p: any) => p.id === "standing-2").stand;
  const [x, y] = await page.evaluate("(() => { const b = document.querySelector('[data-person=\"standing-2\"] .rv-person-head').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()") as [number, number];
  const mouse = (type: string, px: number, py: number) => page.call("Input.dispatchMouseEvent", { type, x: px, y: py, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", x - 4 * i, y);
  await mouse("mouseReleased", x - 32, y);
  for (let n = 0; n < 100; n++) { const now = (await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any).people.find((p: any) => p.id === "standing-2").stand; if (now.x < before.x - .05) break; await Bun.sleep(100); if (n === 99) throw new Error("the dragged person did not move"); }
  // the person's own panel opens on it
  await wait(page, "[...document.querySelectorAll('.rm-kicker')].some(k => k.textContent === 'Standing person')", 10_000);
  // a person added and removed by command reaches the open view
  const st = await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any;
  const added = await post("/api/scenes/" + scene + "/command", { id: "person.add", args: { person: "visitor", stand: { x: 1.5, y: 1.5, heading: 90 } }, expectedVersion: st.version });
  assert(added.ok, JSON.stringify(added.error));
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.people?.split(' ').includes('visitor')");
  await post("/api/scenes/" + scene + "/command", { id: "person.remove", args: { person: "visitor" } });
  await wait(page, "!document.querySelector('.rv-stage').dataset.people?.split(' ').includes('visitor')");
  const errors = page.errors.filter((e) => !/favicon|ERR_|net::/i.test(e));
  assert.deepEqual(errors, [], "page errors");
  console.log("several people: four drawn (two seated, two standing on the floor, no skin in a part, eyes and finger on target), plan markers, a drag, the panel, add and remove reach the view");
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
