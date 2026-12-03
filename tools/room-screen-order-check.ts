// Live screens that overlap in the picture (2026-12-03): the wall display's page was drawn over the screens of an operator
// desk standing in front of it. Every frame lies under the one canvas, a hole shows whatever is there, and the frames were
// stacked in the order the scene lists its screens. This check puts plain-coloured pages (tools/live-provider.ts) on the
// control-room demo: red on the wall display, green on both desks (desk A comes before the wall display in that order,
// desk B after it), and on one desk screen a page that paints nothing. Then, from parallel and perspective views in which
// a desk stands in front of the wall display, it reads the browser's own picture at points over every screen: wherever
// the 3D view says a screen is the nearest thing, the picture must show that screen's page.
//   bun tools/room-screen-order-check.ts [--keep <dir>]    (--keep writes the pictures there)
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { startLiveProvider } from "./live-provider.ts";
process.env.SYNERGON_DEMO_CONTENT = "off";

const keepAt = process.argv.indexOf("--keep"), KEEP = keepAt >= 0 ? process.argv[keepAt + 1]! : "";
const t0 = performance.now(), temp = mkdtempSync(join(tmpdir(), "synergon-screen-order-")), provider = startLiveProvider();
const views = ["red", "green", "clear"].map(id => ({ id, label: id }));
const service = await serveRoom({ port: 0, dataDir: temp, example: "demo",
  apps: [{ id: "fake", label: "Fake", origin: provider.url.origin, items: [{ id: "demo", label: "Demo item", page: "/app?run={run}&item={item}&view={view}", views }] }] });
const browser = await Browser.launch(), site = service.url.origin;
const WALL = "wall-display/S_screen", SHOWS: Record<string, "red" | "green" | "clear"> = {
  "desk-a/S_big_screen_L": "green", "desk-a/S_big_screen_R": "green", [WALL]: "red", "desk-b/S_big_screen_L": "green", "desk-b/S_big_screen_R": "clear",
};
let failures = 0;
const step = (ok: boolean, what: string, detail = "") => { if (!ok) failures++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? `: ${detail}` : ""}`); };

/** Points over every live screen in sight (its corners at the last render): is the screen itself the nearest thing there
 *  (the 3D view's own pick), which other live screens lie behind it, and the colour the browser shows. */
const READ = (png: string) => `(async () => {
  const img = new Image(); await new Promise((r, e) => { img.onload = r; img.onerror = e; img.src = "data:image/png;base64,${png}"; });
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
  const b = document.querySelector(".rv-orbit").getBoundingClientRect(), d = window.__synergonLive(), out = [];
  const inside = (q, x, y) => { let s = 0; for (let k = 0; k < 4; k++) { const [a, z] = [q[k], q[(k + 1) % 4]], t = Math.sign((z[0] - a[0]) * (y - a[1]) - (z[1] - a[1]) * (x - a[0])); if (s && t && t !== s) return false; s = t || s; } return true; };
  for (const [key, e] of Object.entries(d)) { if (!e.corners || !e.displayed || !e.hole) continue;
    const q = e.corners;
    for (let i = 1; i < 10; i++) for (let j = 1; j < 5; j++) { const u = i / 10, v = j / 5;
      const at = k => (q[0][k] * (1 - u) + q[1][k] * u) * (1 - v) + (q[3][k] * (1 - u) + q[2][k] * u) * v, x = at(0), y = at(1), px = b.left + x, py = b.top + y;
      if (px < b.left + 2 || py < 2 || px > innerWidth - 2 || py > innerHeight - 2 || document.elementFromPoint(px, py) !== document.querySelector(".rv-orbit canvas")) continue;
      // a point and two neighbours on the same screen: not on the edge of something in front
      if (![[0, 0], [5, 5], [-5, -5]].every(([dx, dy]) => (window.__synergonLiveAt(px + dx, py + dy).any || "").startsWith(key + ":"))) continue;
      out.push({ key, over: Object.entries(d).filter(([k, o]) => k !== key && o.corners && o.displayed && inside(o.corners, x, y)).map(([k]) => k), rgb: [...g.getImageData(Math.round(px), Math.round(py), 1, 1).data].slice(0, 3) });
    } }
  return out; })()`;
type Read = { key: string; over: string[]; rgb: [number, number, number] }[];
const shows = ([r, g, b]: [number, number, number]) => r > 60 && r > 3 * g && r > 3 * b ? "red" : g > 40 && g > 3 * r && g > 3 * b ? "green" : Math.max(r, g, b) - Math.min(r, g, b) < 40 ? "clear" : `rgb ${r},${g},${b}`;

try {
  const workspace = (await (await fetch(site + "/api/workspaces")).json() as { workspaces: { id: string }[] }).workspaces[0]!.id;
  const scene = (await (await fetch(site + "/api/workspaces/" + workspace)).json() as { projects: { scenes: { id: string }[] }[] }).projects[0]!.scenes[0]!.id;
  const command = async (id: string, args: object) => {
    const r = await (await fetch(site + "/api/scenes/" + scene + "/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify({ id, args }) })).json() as { ok: boolean; result: any; error?: unknown };
    if (!r.ok) throw new Error(id + " " + JSON.stringify(args) + ": " + JSON.stringify(r.error));
    return r.result;
  };
  for (const [key, view] of Object.entries(SHOWS)) { const [instance, screen] = key.split("/"); await command("content.show", { instance, screen, app: "fake", item: "demo", view }); }
  // no people: what they hide is the 3D view's own depth (tested elsewhere), and picking through them takes minutes
  for (const { id } of (await command("state", {})).scene.people as { id: string }[]) await command("person.remove", { person: id });
  const page = await browser.page(`${site}/workspaces/${scene}?liveTimeouts=fast`);
  await page.viewport(1280, 860);
  await page.waitFor("document.querySelector('.rv-stage')?.dataset.look === 'full'", "the full look", 120_000);
  await page.waitFor(`(() => { const d = window.__synergonLive(); return ${JSON.stringify(Object.keys(SHOWS))}.every(k => d[k]?.state === 'showing'); })()`, "every page showing", 60_000);
  const order = await page.evaluate("[...document.querySelectorAll('.rv-frames iframe')].map(f => f.dataset.key)") as string[];
  step(order.indexOf("desk-a/S_big_screen_R") < order.indexOf(WALL) && order.indexOf(WALL) < order.indexOf("desk-b/S_big_screen_L"),
    "the page holds desk A's frames before the wall display's and desk B's after it (both cases are tested)", order.join(" "));

  /** A screen's centre, in the renderer's frame (Y up). */
  const centre = (key: string) => page.evaluate(`(() => { const s = window.__synergonView.scene(); let at = null; s.updateMatrixWorld(true);
    s.traverse(o => { if (at || o.name !== ${JSON.stringify(key.split("/")[1])} || !o.geometry) return; let n = o; while (n && !n.userData.roomInstance) n = n.parent;
      if (n?.userData.roomInstance !== ${JSON.stringify(key.split("/")[0])}) return; o.geometry.computeBoundingBox(); at = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld).toArray(); });
    return at; })()`) as Promise<[number, number, number]>;
  const wall = await centre(WALL), camera = await page.evaluate("window.__synergonView.camera()") as { position: number[]; target: number[] };
  const seen = new Set<string>(), wrong: string[] = [];
  for (const desk of ["desk-a/S_big_screen_R", "desk-b/S_big_screen_L"]) {
    const at = await centre(desk), away = at.map((v, i) => v - wall[i]!), length = Math.hypot(...away);
    for (const [name, back, side, up] of [["parallel", 1.6, 0, 0], ["parallel, from above", 1.6, 0.2, 0.4], ["perspective", 1.3, 0, 0], ["perspective, from the side", 1.5, 0.35, 0.1], ["perspective, further back", 2.6, -0.4, 0.3]] as const) {
      const from = at.map((v, i) => v + away[i]! / length * back); from[0]! += side; from[1]! += up;
      // the perspective view takes points in the room's frame (z up): x, −z, y of the renderer's
      const room = (p: number[]) => JSON.stringify([p[0], -p[2]!, p[1]]);
      await page.evaluate(name.startsWith("parallel") ? `window.__synergonView.setCamera(${JSON.stringify({ ...camera, zoom: 3, position: from, target: at })})` : `window.__synergonView.eye(${room(from)}, ${room(at)}, 60)`);
      // the view at rest: no page has moved for a while
      await page.waitFor(`(async () => { const f = () => [...document.querySelectorAll('.rv-frames iframe')].map(f => f.style.transform + f.style.zIndex).join(), a = f(); await new Promise(r => setTimeout(r, 600)); return f() === a; })()`, "a view at rest", 30_000);
      const { data } = await page.call("Page.captureScreenshot", { format: "png" }) as { data: string };
      if (KEEP) await page.screenshot(join(KEEP, `${desk.split("/")[0]}-${name.replace(/\W+/g, "-")}.png`));
      const read = await page.evaluate(READ(data)) as Read, bad = read.filter(p => shows(p.rgb) !== SHOWS[p.key]);
      for (const p of read) for (const o of p.over) seen.add(p.key + " over " + o);
      if (!read.length) wrong.push(`${desk}, ${name}: no live screen in sight`);
      if (bad.length) wrong.push(`${desk}, ${name}: ${bad.length} of ${read.length} points, e.g. ${bad[0]!.key} (${SHOWS[bad[0]!.key]}) shows ${shows(bad[0]!.rgb)}`);
    }
  }
  const pairs = ["desk-a/S_big_screen_R over " + WALL, "desk-b/S_big_screen_L over " + WALL, "desk-b/S_big_screen_R over " + WALL];
  step(pairs.every(p => seen.has(p)), "the views show screens of both desks in front of the wall display, also the page without a background", [...seen].join("; "));
  step(wrong.length === 0, "wherever a screen is the nearest thing, the picture shows its own page", wrong.join(" | "));
  step(page.errors.length === 0, "nothing logged", [...new Set(page.errors)].join(" | "));
} catch (e) {
  step(false, "run", e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  await browser.close(); service.close(); provider.close();
  rmSync(temp, { recursive: true, force: true });
}
console.log(`screen order: ${failures ? failures + " failure(s)" : "all steps passed"} in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(failures ? 1 : 0);
