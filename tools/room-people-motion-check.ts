// The people of a scene breathe, blink and move their eyes (2026-12-02: in the scene editor they had always stood still).
// In the control-room demo in headless Chrome: nothing moves or is drawn in the whole-room view, where a breath is under a
// pixel; near a person (an operator in a rig who faces the half-turn where a world azimuth wraps, the supervisor in a task
// chair, a standing person who points) the chest, the head and the eyes move within a person's small range, the feet stay,
// a blink comes; the picture put together from redrawn parts is the one a whole render gives; back in the whole-room view
// every pose is the still one again, to the micrometre; a system set to less motion and ?person_idle=0 keep people still.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-people-motion-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, ms = 120_000) {
  const t0 = Date.now();
  for (;;) { if (await page.evaluate(test).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error("Failed waiting for " + test + "; " + page.errors.slice(0, 3).join(" | ")); await Bun.sleep(100); }
}
interface Body { id: string; moving: boolean; eyes: number[]; blink: number; chest: number[]; head: number[]; foot: number[] }
const bodies = (page: Page) => page.evaluate("window.__synergonView.bodies()") as Promise<Body[]>;
/** Everybody's drawn skin as check sums: two equal ones are the same to 0.01 mm in every point. */
const skins = (page: Page) => page.evaluate("Object.fromEntries(window.__synergonView.people().map(p => [p.id, window.__synergonView.skin(p.id)]))") as Promise<Record<string, Record<string, [number, number]>>>;
const renders = async (page: Page, ms: number) => { const n = () => page.evaluate("window.__synergonView.counts().renders") as Promise<number>; const a = await n(); await Bun.sleep(ms); return await n() - a; };
const open = async (url: string) => {
  const page = await browser.page(url); await page.viewport(1440, 900);
  await wait(page, "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7 && document.querySelector('.rv-stage').dataset.look === 'full'");
  // the last person's whole textures, the live screens' pictures: until nothing is drawn any more
  await wait(page, "(async()=>{const n=window.__synergonView.counts().renders;await new Promise(r=>setTimeout(r,800));return window.__synergonView.counts().renders===n;})()");
  return page;
};
/** The view from 1.6 m beside a person's eyes, a little above, at its chest. */
const near = async (page: Page, id: string) => page.evaluate(`(() => { const v = window.__synergonView, e = v.people().find(p => p.id === ${JSON.stringify(id)}).eyes; v.eye([e[0] + 1.1, e[1] + 1.1, e[2] + .25], [e[0], e[1], e[2] - .25], 45); })()`);
const spread = (list: number[][]) => Math.hypot(...[0, 1, 2].map(k => Math.max(...list.map(p => p[k]!)) - Math.min(...list.map(p => p[k]!)))) * 1000;
try {
  const { scene } = await (await fetch(site + "/api/projects/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify({ id: "demo.open", args: {} }) })).json() as any;
  const url = site + "/workspaces/" + scene, page = await open(url), still = await bodies(page), skin = await skins(page);
  assert.deepEqual(still.filter(b => b.moving).map(b => b.id), [], "nobody moves in the whole-room view");
  assert.equal(await renders(page, 1500), 0, "the whole-room view at rest draws nothing");
  const said: string[] = [];
  let blinks = 0;
  for (const id of ["operator-a", "supervisor", "standing-1"]) {
    await near(page, id);
    await wait(page, `window.__synergonView.bodies().find(b => b.id === ${JSON.stringify(id)}).moving`, 10_000);
    const seen: Body[] = []; const t0 = Date.now(), before = blinks;
    while (Date.now() - t0 < 7000 || (blinks === before && Date.now() - t0 < 40_000)) {
      const b = (await bodies(page)).find(b => b.id === id)!;
      if (b.blink > .5 && (seen.at(-1)?.blink ?? 0) <= .5) blinks++;
      seen.push(b); await Bun.sleep(25);
    }
    assert(blinks > before, `${id}: no blink in 40 s`);
    const chest = spread(seen.map(b => b.chest)), head = spread(seen.map(b => b.head)), foot = spread(seen.map(b => b.foot)), open = seen.filter(b => b.blink < .02);
    const yaw = Math.max(...open.map(b => b.eyes[0]!)) - Math.min(...open.map(b => b.eyes[0]!));
    assert(chest > 1.5 && chest < 15, `${id}: the chest moved ${chest.toFixed(1)} mm`);
    assert(head > 3 && head < 40, `${id}: the head moved ${head.toFixed(1)} mm`);      // the solver's head spring at long steps: 180 mm
    assert(foot < 1, `${id}: a foot moved ${foot.toFixed(1)} mm`);
    assert(yaw > .2 && yaw < 30, `${id}: the eyes turned ${yaw.toFixed(1)} deg`);      // the long way round at the azimuth's wrap: 68 deg
    said.push(`${id} chest ${chest.toFixed(0)}, head ${head.toFixed(0)} mm, eyes ${yaw.toFixed(0)} deg`);
    // what the page shows (parts redrawn, shadow maps up to half a second old) against a whole render of the same pose
    const d = await page.evaluate(`(() => { const v = window.__synergonView, g = document.querySelector('.rv-orbit canvas').getContext('webgl2'), w = g.drawingBufferWidth, h = g.drawingBufferHeight, a = new Uint8Array(w * h * 4);
      g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, a); v.redraw(); const b = v.frame(false).px; let n = 0, lo = 255, hi = 0; for (let i = 0; i < a.length; i++) { if (Math.abs(a[i] - b[i]) > 12) n++; if (i % 4 === 1) { lo = Math.min(lo, b[i]); hi = Math.max(hi, b[i]); } } return { share: n / a.length, range: hi - lo }; })()`) as { share: number; range: number };
    assert(d.range > 100, `${id}: the picture is nearly blank`);
    assert(d.share < .004, `${id}: the parts redrawn differ from a whole render in ${(d.share * 100).toFixed(2)} % of the values`);
  }
  const m = await page.evaluate("window.__synergonView.motion()") as { body: number; eyes: number; paused: number };
  assert(m.body > 20 && m.eyes > 3, `renders for moving people: ${JSON.stringify(m)}`);
  // a system set to less motion: still at once, near as they are
  await page.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await wait(page, "window.__synergonView.motion().moving.length === 0", 5000);
  await Bun.sleep(500); assert.equal(await renders(page, 1200), 0, "less motion asked for: nothing is drawn near a person at rest");
  await page.call("Emulation.setEmulatedMedia", { features: [] });
  await wait(page, "window.__synergonView.motion().moving.length > 0", 5000);
  // the whole room again: the still poses, exactly
  await page.evaluate("window.__synergonView.leaveEye()");
  await wait(page, "window.__synergonView.motion().moving.length === 0", 5000);
  assert.deepEqual(await skins(page), skin, "the skin of everybody, the fingers too, is the still pose's again");
  for (const b of await bodies(page)) { const a = still.find(s => s.id === b.id)!; for (const k of ["chest", "head", "foot", "eyes"] as const) b[k].forEach((x, i) => assert(Math.abs(x - a[k][i]!) < 1e-6, `${b.id}: ${k} is ${x}, the still pose has ${a[k][i]}`)); }
  const off = await open(url + "?person_idle=0");
  await near(off, "supervisor"); await Bun.sleep(1500);
  assert.equal(await renders(off, 1500), 0, "?person_idle=0: still near a person");
  assert.deepEqual((await off.evaluate("window.__synergonView.motion()")).moving, []);
  assert.deepEqual([...page.errors, ...off.errors].filter(e => !/favicon|ERR_|net::/i.test(e)).slice(0, 3), [], "the page logged errors or warnings");
  console.log(`people move when near: ${said.join("; ")}; ${blinks} blinks, feet still; ${m.body} renders of bodies and ${m.eyes} of eyes alone, the same picture as whole renders; the whole-room view, less motion and ?person_idle=0 draw nothing and hold the still poses`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
