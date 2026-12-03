// What live pictures cost, measured in headless Chrome on the furnished example scene with the fake picture page
// (tools/live-provider.ts /pictures): for 0, 2 (the two rig monitors) and 8 picture screens (the rig monitors, the
// desk's five displays and the wall display) at 10 and 30 pictures a second, with the camera still and orbiting, and
// with every picture screen out of sight. Per case: the page's main-thread busy share, renders a second (of them
// picture-only), the frame interval p50/p95 and the slowest render while orbiting, long tasks, the upload call per
// picture, Chrome's CPU over all its processes (pages, GPU, the picture pages), the page's JS heap and the picture
// memory. Prints a table and writes JSON. With --fieldwork <origin> (a local Fieldwork, e.g. http://127.0.0.1:4396)
// the screens show Fieldwork's single views instead (the rig monitors camera:EX-04 and camera:GC-02), as an app item
// whose run is the Fieldwork room.
//   bun tools/live-pictures-measure.ts [--dpr 2] [--seconds 5] [--json <file>] [--fieldwork <origin>] [--rates 10,30]
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { startLiveProvider } from "./live-provider.ts";

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf("--" + name); return i >= 0 ? process.argv[i + 1]! : fallback; };
const DPR = Number(arg("dpr", "2")), SECONDS = Number(arg("seconds", "5")), JSON_OUT = arg("json", ""), FIELDWORK = arg("fieldwork", "");
const RATES = arg("rates", "10,30").split(",").map(Number);
const W = 1600, H = 1000;

// no demo content (it would put real pages on the other screens): only the screens measured show anything
process.env.SYNERGON_DEMO_CONTENT = "off";
const temp = mkdtempSync(join(tmpdir(), "synergon-pictures-"));
const provider = startLiveProvider({ port: 0 });
const views = (FIELDWORK ? ["camera:EX-04", "camera:GC-02", "camera:HT-12", "camera:SP-03", "camera:HT-21", "wall", "map", "queue"]
  : ["one", "two", "three", "four", "five", "six", "seven", "eight"]).map(id => ({ id, label: id }));
const apps = [{ id: "fake", label: "Fake", origin: FIELDWORK ? new URL(FIELDWORK).origin : provider.url.origin, items: [
  { id: "pictures", label: "Picture item", page: FIELDWORK ? "/?room={run}&role=observer&view={view}&embed=1" : "/pictures?run={run}&item={item}&view={view}", views }] }];
const service = await (serveRoom as (o: object) => ReturnType<typeof serveRoom>)({ port: 0, dataDir: temp, apps });
const site = service.url.origin;
const browser = await Browser.launch();
const sleep = (ms: number) => Bun.sleep(ms);
const workspaces = (await (await fetch(site + "/api/workspaces")).json() as { workspaces: { id: string }[] }).workspaces;
const tree = await (await fetch(site + "/api/workspaces/" + workspaces[0]!.id)).json() as { projects: { scenes: { id: string }[] }[] };
const sceneId = tree.projects[0]!.scenes[0]!.id, api = site + "/api/scenes/" + sceneId;
const command = async (id: string, args: object) => await (await fetch(api + "/command", { method: "POST",
  headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify({ id, args }) })).json() as { ok: boolean; result: any };

/** Chrome's CPU seconds over all its processes (browser, GPU, every renderer, the picture pages included). */
async function chromeCpu(): Promise<number> {
  const version = await (await fetch(`http://127.0.0.1:${browser.port}/json/version`)).json() as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const reply = await new Promise<any>(res => { ws.onmessage = e => res(JSON.parse(String(e.data))); ws.send(JSON.stringify({ id: 1, method: "SystemInfo.getProcessInfo" })); });
  ws.close();
  return (reply.result?.processInfo ?? []).reduce((a: number, p: { cpuTime: number }) => a + p.cpuTime, 0);
}
const metrics = async (p: Page) => Object.fromEntries(((await p.call("Performance.getMetrics")).metrics as { name: string; value: number }[]).map(m => [m.name, m.value]));
const counts = (p: Page) => p.evaluate("window.__synergonRenders()") as Promise<{ renders: number; content: number; renderMs: number; ticks: number; uploads: number; uploadMs: number }>;
const live = (p: Page) => p.evaluate("window.__synergonLive()") as Promise<Record<string, { point: unknown; picture: boolean; rate: number | null; pictures: { width: number; height: number; received: number; uploads: number } | null }>>;

async function open(fps: number) {
  const p = await browser.page(site + "/workspaces/" + sceneId + "?livePictureFps=" + fps);
  await p.call("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await p.call("Performance.enable");
  await p.waitFor("!!document.querySelector('.rv-orbit canvas') && Math.max(document.querySelector('.rv-orbit').dataset.objects?.split(' ').length ?? 0, document.querySelectorAll('.rv-orbit-tag').length) >= 5 && !!window.__synergonLive && !!window.__synergonRenders", "the scene", 60_000);
  await p.waitFor("!!document.querySelector('.rv-stage').dataset.seatedHost", "the operator", 60_000);
  await p.waitFor("document.querySelector('.rv-stage').dataset.look === 'full'", "the full look", 120_000);
  await p.evaluate(`(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __long.push(e.duration); }).observe({ type: "longtask" }); })()`);
  return p;
}
async function chooseView(p: Page, name: string) {
  await p.evaluate(`document.querySelector('[aria-label="Views"]').click()`);
  await sleep(200);
  await p.evaluate(`[...document.querySelectorAll('.rw-choice')].find(b => b.textContent.startsWith(${JSON.stringify(name)}))?.click()`);
  await sleep(600);
}
async function window_(p: Page, seconds: number, during?: () => Promise<void>) {
  const [m0, c0, cpu0] = await Promise.all([metrics(p), counts(p), chromeCpu()]);
  const l0 = await p.evaluate("__long.length") as number;
  await p.evaluate(`(() => { window.__frames = []; let last = performance.now(); const f = t => { __frames.push(t - last); last = t; if (!window.__stopFrames) requestAnimationFrame(f); }; window.__stopFrames = false; requestAnimationFrame(f); })()`);
  const t0 = performance.now();
  if (during) await during(); else await sleep(seconds * 1000);
  const wall = (performance.now() - t0) / 1000;
  await p.evaluate("window.__stopFrames = true");
  const [m1, c1, cpu1] = await Promise.all([metrics(p), counts(p), chromeCpu()]);
  const frames = (await p.evaluate("__frames.slice(1)") as number[]).sort((a, b) => a - b);
  const long = (await p.evaluate(`__long.slice(${l0})`)) as number[];
  const q = (k: number) => frames.length ? +frames[Math.min(frames.length - 1, Math.floor(k * frames.length))]!.toFixed(1) : null;
  const renders = c1.renders - c0.renders;
  return {
    seconds: +wall.toFixed(1),
    mainThreadPct: +(100 * (m1.TaskDuration! - m0.TaskDuration!) / wall).toFixed(1),
    chromeCpuPct: +(100 * (cpu1 - cpu0) / wall).toFixed(0),
    rendersPerS: +(renders / wall).toFixed(1), pictureRendersPerS: +((c1.content - c0.content) / wall).toFixed(1),
    renderMsMean: renders ? +((c1.renderMs - c0.renderMs) / renders).toFixed(2) : 0,
    ticksPerS: +((c1.ticks - c0.ticks) / wall).toFixed(1), uploadsPerS: +((c1.uploads - c0.uploads) / wall).toFixed(1),
    uploadMsPerPicture: c1.uploads > c0.uploads ? +((c1.uploadMs - c0.uploadMs) / (c1.uploads - c0.uploads)).toFixed(3) : null,
    frameP50: q(0.5), frameP95: q(0.95), frameMax: frames.length ? +frames.at(-1)!.toFixed(1) : null,
    longTasks: long.length, longTaskMs: Math.round(long.reduce((a, b) => a + b, 0)),
    jsHeapMB: +(m1.JSHeapUsedSize! / 2 ** 20).toFixed(1),
  };
}
/** Orbit: a slow continuous drag over the 3D view, one mouse move per 16 ms. */
async function orbit(p: Page, seconds: number) {
  const r = await p.evaluate("(() => { const b = document.querySelector('.rv-orbit canvas').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()") as [number, number];
  const move = (type: string, x: number, y: number) => p.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await move("mouseMoved", r[0], r[1]); await move("mousePressed", r[0], r[1]);
  const end = performance.now() + seconds * 1000;
  let i = 0;
  while (performance.now() < end) { i++; void move("mouseMoved", r[0] + 120 * Math.sin(i / 40), r[1] + 12 * Math.sin(i / 70)); await sleep(16); }
  await move("mouseReleased", r[0] + 120 * Math.sin(i / 40), r[1]);
}

const RIGS = [{ instance: "station-a", screen: "S_mon_screen" }, { instance: "station-b", screen: "S_mon_screen" }];
const EIGHT = [...RIGS, ...["S_big_screen_L", "S_big_screen_R", "S_small_screen_1", "S_small_screen_2", "S_small_screen_3"].map(screen => ({ instance: "desk-a", screen })),
  { instance: "wall-display", screen: "S_screen" }];
const results: Record<string, unknown>[] = [];
try {
  // the view in which most of the eight screens are in sight
  for (const [count, set] of [[0, []], [2, RIGS], [8, EIGHT]] as const) {
    for (const src of (await command("content.list", {})).result.sources as { id: string }[]) await command("content.clear", { source: src.id });
    for (const [n, s] of set.entries()) await command("content.show", { ...s, item: "pictures", app: "fake", view: views[n]!.id });
    for (const fps of count ? RATES : [0]) {
      const p = await open(fps || 10);
      let best = "", most = -1;
      for (const v of ["Left", "Front", "Right", "Back", "Overview"]) {
        await chooseView(p, v); await sleep(800);
        const d = await live(p), inView = Object.values(d).filter(e => e.point).length;
        const r = await p.evaluate(`(() => { const d = window.__synergonLive(); return ${JSON.stringify(RIGS.map(s => s.instance + "/" + s.screen))}.filter(k => d[k]?.point).length; })()`) as number;
        const score = count ? inView * 10 + r : 0;
        if (score > most) { most = score; best = v; }
        if (!count) break;
      }
      await chooseView(p, best);
      await sleep(FIELDWORK ? 8000 : 3000);   // pictures flowing, shaders built (Fieldwork: the room joined, cameras drawing)
      const d = await live(p);
      const shown = Object.entries(d).filter(([, e]) => e.point && e.picture).map(([k]) => k);
      const pictureMB = Object.values(d).reduce((a, e) => a + (e.pictures ? e.pictures.width * e.pictures.height * 4 * (4 / 3 + 1) / 2 ** 20 : 0), 0);
      const still = await window_(p, SECONDS);
      const orbiting = await window_(p, SECONDS, () => orbit(p, SECONDS));
      // out of sight: the freestanding display alone in view (it shows no picture); every other asset is out of scope
      let away = null;
      if (count) {
        await p.evaluate(`document.querySelector('[aria-label="View scope"]').click()`); await sleep(300);
        const label = (await command("state", {})).result.scene.instances.find((i: { id: string }) => i.id === "display-a").label;
        await p.evaluate(`document.querySelector('[aria-label=${JSON.stringify("Focus on " + label)}]').click()`);
        await sleep(2500);
        const received = async () => Object.values(await live(p)).reduce((a, e) => a + (e.pictures?.received ?? 0), 0);
        const got0 = await received();
        const sent0 = (await (await fetch(provider.url.origin + "/events")).json() as { frames: Record<string, { sent: number }> }).frames;
        away = { ...(await window_(p, SECONDS)), inSight: Object.values(await live(p)).filter(e => e.point).length,
          rates: [...new Set(Object.values(await live(p)).map(e => e.rate))] };
        const sent1 = (await (await fetch(provider.url.origin + "/events")).json() as { frames: Record<string, { sent: number }> }).frames;
        (away as Record<string, unknown>).picturesSentPerS = +(Object.keys(sent1).reduce((a, k) => a + (sent1[k]!.sent - (sent0[k]?.sent ?? 0)), 0) / SECONDS).toFixed(1);
        (away as Record<string, unknown>).picturesReceivedPerS = +(((await received()) - got0) / SECONDS).toFixed(1);
      }
      const row = { screens: count, fps: count ? fps : 0, view: best, inSight: shown.length, pictureMB: +pictureMB.toFixed(1),
        sizes: [...new Set(Object.values(d).filter(e => e.pictures).map(e => e.pictures!.width + "x" + e.pictures!.height))], still, orbiting, away };
      results.push(row);
      console.log(JSON.stringify(row));
      await p.close();
    }
  }
} finally {
  await browser.close(); service.close(); provider.close();
  rmSync(temp, { recursive: true, force: true });
}
const fmt = (r: any, k: string) => r[k] ?? "";
console.log(`\n${FIELDWORK ? "Fieldwork " + FIELDWORK + ". " : ""}DPR ${DPR}, ${W}x${H}, ${SECONDS} s windows. still: main %, renders/s (picture), Chrome CPU % | orbit: frame p50/p95/max ms, renders/s, main %, long tasks | away: renders/s, pictures sent/s`);
for (const r of results as any[]) {
  console.log(`${String(r.screens).padStart(2)} screens @${String(r.fps).padStart(2)} (${r.inSight} in sight, ${r.pictureMB} MB) | still ${fmt(r.still, "mainThreadPct")} %, ${r.still.rendersPerS} (${r.still.pictureRendersPerS}), CPU ${r.still.chromeCpuPct} %, upload ${r.still.uploadMsPerPicture ?? "-"} ms, render ${r.still.renderMsMean} ms`
    + ` | orbit ${r.orbiting.frameP50}/${r.orbiting.frameP95}/${r.orbiting.frameMax} ms, ${r.orbiting.rendersPerS}/s, ${r.orbiting.mainThreadPct} %, CPU ${r.orbiting.chromeCpuPct} %, long ${r.orbiting.longTasks} (${r.orbiting.longTaskMs} ms), render ${r.orbiting.renderMsMean} ms`
    + (r.away ? ` | away ${r.away.rendersPerS}/s, sent ${r.away.picturesSentPerS}/s, received ${r.away.picturesReceivedPerS}/s, main ${r.away.mainThreadPct} %, CPU ${r.away.chromeCpuPct} %, in sight ${r.away.inSight}` : ""));
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ dpr: DPR, width: W, height: H, seconds: SECONDS, results }, null, 2));
process.exit(0);
