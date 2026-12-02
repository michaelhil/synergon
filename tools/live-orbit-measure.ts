// What orbiting costs with live screen content, on a running Synergon (local or public) and an existing scene, in
// headless or headed Chrome (headed: real site isolation and the real compositor; on macOS the window opens in the background, behind other work).
// Per variant (which screens show content, the lighting view, the Settings switch) the camera is first still, then
// orbits (a slow continuous drag), and a performance trace of the orbit is summarised: busy time per process and
// thread, and the costliest events (self time) on the busiest threads. Content variants are set with content.set from
// the scene's own block (the same sources, so the same app runs: no new Leitbild run).
//   bun tools/live-orbit-measure.ts --site http://127.0.0.1:4471 --scene <id> [--headed] [--seconds 5]
//     [--variants all,day,off,leitbild,desk,ife,fieldwork] [--size 1280x800] [--dpr 2] [--trace <dir>] [--json <file>]
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { Page } from "./render.ts";

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf("--" + name); return i >= 0 ? process.argv[i + 1]! : fallback; };
const SITE = arg("site", "http://127.0.0.1:4173"), SCENE = arg("scene", ""), HEADED = process.argv.includes("--headed");
const SECONDS = Number(arg("seconds", "5")), TRACE = arg("trace", ""), JSON_OUT = arg("json", "");
const [W, H] = arg("size", "1280x800").split("x").map(Number) as [number, number], DPR = Number(arg("dpr", "2"));
const VARIANTS = arg("variants", "all,day,off,leitbild,desk,ife,fieldwork").split(",");
if (!SCENE) throw new Error("--scene <id> is required");
const sleep = (ms: number) => Bun.sleep(ms);
const api = SITE + "/api/scenes/" + SCENE;

function chrome(): string {
  if (process.env.SYNERGON_CHROME) return process.env.SYNERGON_CHROME;
  const cache = join(homedir(), "Library", "Caches", "ms-playwright");
  for (const d of readdirSync(cache).filter(x => x.startsWith("chromium-")).sort().reverse())
    for (const sub of readdirSync(join(cache, d))) {
      const p = join(cache, d, sub, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
      if (existsSync(p)) return p;
    }
  throw new Error("no Chrome for Testing in the Playwright cache");
}
const profile = mkdtempSync(join(tmpdir(), "synergon-orbit-"));
const flags = ["--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${W},${H + (HEADED ? 88 : 0)}`, "--window-position=0,0",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
  ...arg("chrome-flags", "").split(/\s+/).filter(Boolean)];
// headed on macOS: opened in the background (open -g), behind whatever is in front, so it never takes focus from other work
const BG = HEADED && process.platform === "darwin";
const child = BG ? spawn("open", ["-g", "-n", "-a", chrome().replace(/\/Contents\/MacOS\/[^/]+$/, ""), "--args", ...flags, "about:blank"], { stdio: "ignore" })
  : spawn(chrome(), [...(HEADED ? [] : ["--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1"]), ...flags, "about:blank"], { stdio: "ignore", detached: true });
// the browser goes with this process, however it ends
const reap = () => { try { if (BG) spawnSync("pkill", ["-9", "-f", "--", `user-data-dir=${profile}`]); else process.kill(-child.pid!, "SIGKILL"); } catch { /* gone */ } };
process.on("exit", reap); process.on("SIGINT", () => process.exit(130)); process.on("SIGTERM", () => process.exit(143));
let port = 0;
for (let i = 0; i < 1200 && !port; i++) { try { port = Number((await Bun.file(join(profile, "DevToolsActivePort")).text()).split("\n")[0]); } catch { await sleep(25); } }
if (!port) throw new Error("Chrome did not open a debugging port");

/** A browser-level CDP session (tracing, process info). */
async function browserSession() {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map<number, (m: any) => void>(), events: any[] = [];
  ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } else if (m.method) events.push(m); };
  const call = (method: string, params: object = {}) => new Promise<any>((res, rej) => { pending.set(++id, m => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); });
  return { call, events, close: () => ws.close() };
}
const B = await browserSession();
async function processCpu(): Promise<Record<string, number>> {
  const r = await B.call("SystemInfo.getProcessInfo");
  const out: Record<string, number> = {};
  for (const p of r.processInfo as { type: string; id: number; cpuTime: number }[]) out[p.type + ":" + p.id] = p.cpuTime;
  return out;
}

async function command(id: string, args: object, expectedVersion?: number) {
  const r = await fetch(api + "/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: SITE },
    body: JSON.stringify({ id, args, ...(expectedVersion !== undefined ? { expectedVersion } : {}) }) });
  return await r.json() as any;
}
const state = async () => await (await fetch(api + "/state")).json() as any;
const FULL = (await state()).content;
if (!FULL?.shows) throw new Error("the scene shows no content");
const pick = (keep: (instance: string, screen: string) => boolean) => {
  const shows: Record<string, Record<string, unknown>> = {};
  for (const [i, screens] of Object.entries(FULL.shows as Record<string, Record<string, { source: string }>>))
    for (const [s, v] of Object.entries(screens)) if (keep(i, s)) (shows[i] ??= {})[s] = v;
  const used = new Set(Object.values(shows).flatMap(x => Object.values(x).map((v: any) => v.source)));
  return { sources: Object.fromEntries(Object.entries(FULL.sources).filter(([k]) => used.has(k))), shows };
};
const CONTENT: Record<string, () => unknown> = {
  all: () => FULL, day: () => FULL, off: () => FULL, still: () => FULL,
  leitbild: () => pick(i => i === "desk-a" || i === "wall-display"),
  desk: () => pick(i => i === "desk-a"),
  desknomap: () => pick((i, s) => i === "desk-a" && s !== "S_big_screen_L"),
  maps: () => pick((i, s) => (i === "desk-a" && s === "S_big_screen_L") || i === "wall-display"),
  ife: () => pick(i => i === "display-a"),
  fieldwork: () => pick(i => i.startsWith("station-")),
};
async function setContent(content: unknown) {
  const s = await state();
  if (JSON.stringify(s.content) === JSON.stringify(content)) return;
  const r = await command("content.set", { content }, s.version);
  if (!r.ok) throw new Error("content.set: " + JSON.stringify(r).slice(0, 300));
}

async function open(variant: string): Promise<Page> {
  const target: any = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const p = new Page(ws, target.id, port);
  await p.call("Runtime.enable"); await p.call("Page.enable"); await p.call("Performance.enable");
  if (HEADED && !BG) await p.call("Page.bringToFront");
  if (!HEADED) await p.call("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await p.call("Page.navigate", { url: SITE + "/" });
  await sleep(500);
  await p.evaluate(`localStorage.setItem("synergon.live.on", ${JSON.stringify(variant === "off" ? "0" : "1")})`);
  await p.call("Page.navigate", { url: SITE + "/workspaces/" + SCENE + arg("query", "") });
  await p.waitFor("!!document.querySelector('.rv-orbit canvas') && Math.max(document.querySelector('.rv-orbit').dataset.objects?.split(' ').length ?? 0, document.querySelectorAll('.rv-orbit-tag').length) >= 5", "the scene", 60_000);
  await p.evaluate(`(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __long.push(e.duration); }).observe({ type: "longtask" }); })()`);
  return p;
}
const live = (p: Page) => p.evaluate("window.__synergonLive ? window.__synergonLive() : {}") as Promise<Record<string, { state: string; picture: boolean; displayed: boolean; parked: boolean; rate: number | null }>>;
async function settle(p: Page, variant: string) {
  if (variant === "off") { await sleep(4000); return; }
  const t0 = Date.now();
  for (;;) {
    const d = await live(p), states = Object.values(d).map(e => e.state);
    if (states.length && states.every(s => s === "live" || s === "showing" || s === "ended" || s === "refused" || s === "flat_only")) break;
    if (Date.now() - t0 > 45_000) { console.log("  (not all live after 45 s: " + JSON.stringify(Object.fromEntries(Object.entries(d).map(([k, e]) => [k, e.state]))) + ")"); break; }
    await sleep(500);
  }
  await sleep(4000);  // shaders, first pictures, Leitbild's map tiles
}
async function lighting(p: Page, lamps: boolean) {
  const pressed = await p.evaluate("document.querySelector('.rw-lighting')?.getAttribute('aria-pressed')");
  if ((pressed === "true") !== lamps && pressed !== null) { await p.evaluate("document.querySelector('.rw-lighting').click()"); await sleep(2500); }
}
const metrics = async (p: Page) => Object.fromEntries(((await p.call("Performance.getMetrics")).metrics as { name: string; value: number }[]).map(m => [m.name, m.value]));
const renders = (p: Page) => p.evaluate("window.__synergonRenders ? window.__synergonRenders() : {renders:0,content:0,renderMs:0,uploads:0}") as Promise<{ renders: number; content: number; part?: number; renderMs: number; uploads: number; movingRatio?: number }>;

async function orbit(p: Page, seconds: number) {
  const r = await p.evaluate("(() => { const b = document.querySelector('.rv-orbit canvas').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()") as [number, number];
  const move = (type: string, x: number, y: number) => p.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await move("mouseMoved", r[0], r[1]); await move("mousePressed", r[0], r[1]);
  const end = performance.now() + seconds * 1000;
  let i = 0;
  while (performance.now() < end) { i++; void move("mouseMoved", r[0] + 120 * Math.sin(i / 40), r[1] + 12 * Math.sin(i / 70)); await sleep(16); }
  await move("mouseReleased", r[0] + 120 * Math.sin(i / 40), r[1]);
}

const CATEGORIES = ["toplevel", "blink", "cc", "gpu", "viz", "v8", "devtools.timeline", "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame", "renderer.scheduler", "benchmark", "loading", "rail"];
async function measure(p: Page, seconds: number, during?: () => Promise<void>, traceFile?: string) {
  const [m0, c0, cpu0] = await Promise.all([metrics(p), renders(p), processCpu()]);
  const l0 = await p.evaluate("__long.length") as number;
  if (traceFile) await B.call("Tracing.start", { transferMode: "ReturnAsStream", traceConfig: { includedCategories: CATEGORIES, recordMode: "recordUntilFull" } });
  // one loop per window (a token, so the previous window's loop cannot keep pushing into this one)
  await p.evaluate(`(() => { const token = window.__frameToken = (window.__frameToken || 0) + 1; window.__frames = []; let last = performance.now(); const f = t => { if (window.__frameToken !== token) return; __frames.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
  const t0 = performance.now();
  if (during) await during(); else await sleep(seconds * 1000);
  const wall = (performance.now() - t0) / 1000;
  await p.evaluate("window.__frameToken++");
  let trace: any = null;
  if (traceFile) {
    const done = new Promise<string>(res => { const t = setInterval(() => { const e = B.events.find(x => x.method === "Tracing.tracingComplete"); if (e) { clearInterval(t); B.events.length = 0; res(e.params.stream); } }, 50); });
    await B.call("Tracing.end");
    const stream = await done;
    let text = "";
    for (;;) { const r = await B.call("IO.read", { handle: stream, size: 4 << 20 }); text += r.base64Encoded ? Buffer.from(r.data, "base64").toString() : r.data; if (r.eof) break; }
    await B.call("IO.close", { handle: stream });
    writeFileSync(traceFile, text);
    trace = summarise(JSON.parse(text), wall);
  }
  const [m1, c1, cpu1] = await Promise.all([metrics(p), renders(p), processCpu()]);
  const frames = (await p.evaluate("__frames.slice(1)") as number[]).sort((a, b) => a - b);
  const long = (await p.evaluate(`__long.slice(${l0})`)) as number[];
  const q = (k: number) => frames.length ? +frames[Math.min(frames.length - 1, Math.floor(k * frames.length))]!.toFixed(1) : null;
  const n = c1.renders - c0.renders, cpu: Record<string, number> = {};
  for (const [k, v] of Object.entries(cpu1)) { const type = k.split(":")[0]!; cpu[type] = (cpu[type] ?? 0) + 100 * (v - (cpu0[k] ?? 0)) / wall; }
  for (const k of Object.keys(cpu)) cpu[k] = Math.round(cpu[k]!);
  return {
    seconds: +wall.toFixed(1), fps: +(frames.length / wall).toFixed(1), frameP50: q(0.5), frameP95: q(0.95), frameMax: frames.length ? +frames.at(-1)!.toFixed(1) : null,
    longTasks: long.length, longTaskMax: Math.round(Math.max(0, ...long)), mainThreadPct: +(100 * (m1.TaskDuration! - m0.TaskDuration!) / wall).toFixed(1),
    rendersPerS: +(n / wall).toFixed(1), renderMsMean: n ? +((c1.renderMs - c0.renderMs) / n).toFixed(2) : 0,
    uploadsPerS: +(((c1.uploads ?? 0) - (c0.uploads ?? 0)) / wall).toFixed(1), partRendersPerS: +(((c1.part ?? 0) - (c0.part ?? 0)) / wall).toFixed(1),
    movingRatio: c1.movingRatio ?? null, cpuPct: cpu, trace,
  };
}

/** Busy share per process and thread (top-level tasks), and the costliest events by self time on the busiest threads. */
function summarise(json: any, wall: number) {
  const events: any[] = Array.isArray(json) ? json : json.traceEvents;
  const pname = new Map<number, string>(), tname = new Map<string, string>(), labels = new Map<number, string>();
  for (const e of events) if (e.ph === "M") {
    if (e.name === "process_name") pname.set(e.pid, e.args.name);
    if (e.name === "process_labels") labels.set(e.pid, e.args.labels);
    if (e.name === "thread_name") tname.set(e.pid + ":" + e.tid, e.args.name);
  }
  // a renderer is named by the site its events mention most
  const hosts = new Map<number, Map<string, number>>();
  for (const e of events) if (e.args && e.ph !== "M") {
    const found = JSON.stringify(e.args).match(/https?:\/\/[a-z0-9.-]+(?::\d+)?/g);
    if (!found) continue;
    const m = hosts.get(e.pid) ?? hosts.set(e.pid, new Map()).get(e.pid)!;
    for (const u of found) if (!u.includes("w3.org")) m.set(u, (m.get(u) ?? 0) + 1);
  }
  for (const [pid, m] of hosts) if (/Renderer/.test(pname.get(pid) ?? "")) labels.set(pid, [...m].sort((a, b) => b[1] - a[1])[0]![0].replace(/^https?:\/\//, ""));
  const byThread = new Map<string, any[]>();
  for (const e of events) if (e.ph === "X" && typeof e.dur === "number") { const k = e.pid + ":" + e.tid; (byThread.get(k) ?? byThread.set(k, []).get(k)!).push(e); }
  const threads: { key: string; name: string; busyPct: number; top: [string, number][] }[] = [];
  for (const [k, list] of byThread) {
    list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    const stack: any[] = [], self = new Map<string, number>();
    let busy = 0;
    for (const e of list) {
      while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
      if (stack.length) { const parent = stack.at(-1); parent.__child = (parent.__child ?? 0) + Math.min(e.dur, parent.ts + parent.dur - e.ts); }
      else busy += e.dur;
      stack.push(e);
    }
    for (const e of list) self.set(e.name, (self.get(e.name) ?? 0) + Math.max(0, e.dur - (e.__child ?? 0)));
    const [pid] = k.split(":").map(Number);
    const name = `${pname.get(pid!) ?? "?"}${labels.get(pid!) ? " [" + labels.get(pid!) + "]" : ""} ${pid} / ${tname.get(k) ?? "?"}`;
    const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, us]) => [n, +(us / 1000 / wall).toFixed(1)] as [string, number]);
    threads.push({ key: k, name, busyPct: +(busy / 1000 / wall / 10).toFixed(1), top });
  }
  threads.sort((a, b) => b.busyPct - a.busyPct);
  return threads.filter(t => t.busyPct >= 2).slice(0, 14);
}

const results: Record<string, unknown> = {};
if (TRACE) mkdirSync(TRACE, { recursive: true });
try {
  for (const variant of VARIANTS) {
    await setContent(CONTENT[variant]!());
    const p = await open(variant);
    await settle(p, variant);
    if (variant === "day") await lighting(p, false);
    const d = await live(p);
    const states = Object.fromEntries(Object.entries(d).map(([k, e]) => [k.replace(/\/S_/, "/"), e.state + (e.picture ? "/pic" : e.displayed ? "/frame" : e.parked ? "/parked" : "")]));
    if (process.argv.includes("--bench")) {
      // Synergon's own render, waited for on the GPU: full, without the shadow-map update, at pixel ratio 1
      const bench: Record<string, unknown> = {};
      for (const [name, o] of [["full", {}], ["noShadowUpdate", { shadows: false }], ["dpr1", { pixelRatio: 1 }], ["dpr1NoShadow", { pixelRatio: 1, shadows: false }],
        ["noArea", { hide: ["RectAreaLight"] }], ["noSpot", { hide: ["SpotLight"] }], ["noAreaNoSpot", { hide: ["RectAreaLight", "SpotLight"] }], ["full2", {}]] as const)
        bench[name] = await p.evaluate(`window.__synergonBench(30, ${JSON.stringify(o)})`);
      // a picture-only render of a part of the view leaves the same pixels as the full render (the kept buffer)
      bench.partVsFull = await p.evaluate(`(async () => {
        const c = document.querySelector('.rv-orbit canvas'), gl = c.getContext('webgl2');
        const raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const read = () => { const a = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
        await raf(); const A = read(), cw = c.clientWidth, ch = c.clientHeight;
        window.__synergonContent([cw * 0.3 + 0.37, ch * 0.25 + 0.61, cw * 0.62 + 0.2, ch * 0.7 + 0.45]); await raf(); const B = read();
        let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++;
        return { differing: n, of: A.length };
      })()`);
      for (const [k, v] of Object.entries(bench)) console.log(`${variant.padEnd(9)} bench ${k.padEnd(14)} ${JSON.stringify(v)}`);
      (results as any)[variant + ":bench"] = bench;
    }
    const still = await measure(p, SECONDS);
    const orbiting = await measure(p, SECONDS, () => orbit(p, SECONDS), TRACE ? join(TRACE, `${HEADED ? "headed" : "headless"}-${variant}.json`) : undefined);
    results[variant] = { states, still, orbiting };
    const o = orbiting, s = still;
    console.log(`${variant.padEnd(9)} still ${s.fps} fps, ${s.rendersPerS} r/s (${s.partRendersPerS} part), main ${s.mainThreadPct} %, long ${s.longTasks} | orbit ${o.fps} fps, p50/p95/max ${o.frameP50}/${o.frameP95}/${o.frameMax} ms, long ${o.longTasks} (max ${o.longTaskMax}), main ${o.mainThreadPct} %, render ${o.renderMsMean} ms, moving ratio ${o.movingRatio} | CPU ${JSON.stringify(o.cpuPct)}`);
    if (o.trace) for (const t of o.trace.slice(0, 10)) console.log(`    ${String(t.busyPct).padStart(5)} %  ${t.name}: ${t.top.slice(0, 5).map(([n, v]: [string, number]) => n + " " + v).join(", ")}`);
    await p.close();
  }
} finally {
  await setContent(FULL).catch(e => console.log("restore: " + e));
  B.close(); await sleep(300); reap();
  rmSync(profile, { recursive: true, force: true });
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ site: SITE, headed: HEADED, size: [W, H], dpr: HEADED ? "native" : DPR, seconds: SECONDS, results }, null, 2));
process.exit(0);
