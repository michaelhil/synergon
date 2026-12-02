// What opening a scene costs, from the address to fully ready, measured in a real Chrome (headless by default; --headed for a visible window) over CDP:
// cold (a fresh profile) and warm (a second tab in the same profile). Per run: the milestones below (ms from the
// navigation's start), bytes by type and cache state, main-thread long tasks and the time the page spent in WebGL
// shader compile and link calls. Prints a table of medians and writes JSON (and, with --trace, one Chrome trace).
//
//   bun tools/startup-measure.ts --url <scene link> [--runs 3] [--headed] [--json <file>] [--trace <dir>]
//   bun tools/startup-measure.ts --home <origin> ...      the homepage's Open demo (each click resets the browser's demo
//                                                         scene, which on a site with demo content starts new app runs)
//
// Milestones, all observable on any installation (nothing in the page has to cooperate):
//   ttfb       navigation responseStart                    script   the room app started (body.room-app)
//   shell      the editor shell (scene, catalog, meta in)  frame3d  the first WebGL draw in the 3D view
//   assets     every instance's label drawn in the 3D view (each label is drawn after its model in a full render)
//   lighting   the lighting view switched on (.rv-dim: its shaders are built)
//   operator   the operator seated and shown (data-seated-host)
//   full       the operator with its whole textures (data-operator-detail="full"; the same as operator on a page that
//              draws the operator whole at once and so never sets the attribute)
//   screen1    the first live screen showing                screens  all of them showing
//   ready      everything above and the progress card gone
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { readdirSync, existsSync } from "node:fs";

const arg = (name: string, fallback = "") => { const i = process.argv.indexOf("--" + name); return i >= 0 ? process.argv[i + 1]! : fallback; };
const URL_ = arg("url"), HOME = arg("home"), RUNS = Number(arg("runs", "3")), HEADLESS = !process.argv.includes("--headed");   // headless unless asked: a headed window takes focus from the owner's work
const JSON_OUT = arg("json"), TRACE = arg("trace"), TIMEOUT = Number(arg("timeout", "90000")), SCREENS = Number(arg("screens", "-1"));
const WARM = Number(arg("warm", "1"));
const NOSCREENS = process.argv.includes("--no-screens");
/** --throttle <rtt ms>,<Mbit/s>: the page's own requests (not the framed apps) as over a slower link. */
const THROTTLE = arg("throttle").split(",").filter(Boolean).map(Number);
if (!URL_ && !HOME) { console.error("--url <scene link> or --home <origin>"); process.exit(2); }
const sleep = (ms: number) => Bun.sleep(ms);

function chrome() {
  if (process.env.SYNERGON_CHROME) return process.env.SYNERGON_CHROME;
  const cache = join(homedir(), "Library", "Caches", "ms-playwright");
  for (const d of readdirSync(cache).filter(x => x.startsWith("chromium-")).sort().reverse())
    for (const sub of readdirSync(join(cache, d))) {
      const p = join(cache, d, sub, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
      if (existsSync(p)) return p;
    }
  throw new Error("no Chrome for Testing in the Playwright cache; set SYNERGON_CHROME");
}

/** The page-side probe, installed before any page script: milestone times (epoch ms), long tasks, GL call times. */
const PROBE = String.raw`(() => {
  if (window.top !== window) return;
  const M = window.__m = { t: {}, long: [], gl: { compileMs: 0, linkMs: 0, statusMs: 0, programs: 0, shaders: 0, draws: 0, firstDraw: 0, texMs: 0, bufMs: 0 }, tags: [], shows: {}, origin: performance.timeOrigin };
  const now = () => performance.timeOrigin + performance.now();
  const mark = k => { if (!M.t[k]) M.t[k] = now(); };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) M.long.push([performance.timeOrigin + e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {}
  const wrap = (proto, name, key, extra) => { const f = proto[name]; if (!f) return; proto[name] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { M.gl[key] += performance.now() - t; extra?.(a); } }; };
  for (const P of [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype].filter(Boolean)) {
    wrap(P, "compileShader", "compileMs", () => M.gl.shaders++);
    wrap(P, "linkProgram", "linkMs", () => M.gl.programs++);
    wrap(P, "getProgramParameter", "statusMs"); wrap(P, "getShaderParameter", "statusMs"); wrap(P, "getProgramInfoLog", "statusMs"); wrap(P, "getShaderInfoLog", "statusMs");
    wrap(P, "texImage2D", "texMs"); wrap(P, "texSubImage2D", "texMs"); wrap(P, "compressedTexImage2D", "texMs"); wrap(P, "texStorage2D", "texMs"); wrap(P, "compressedTexSubImage2D", "texMs");
    wrap(P, "bufferData", "bufMs");
    for (const d of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const f = P[d]; if (!f) continue;
      P[d] = function (...a) { if (this.canvas?.closest?.(".rv-orbit")) { M.gl.draws++; if (!M.gl.firstDraw) M.gl.firstDraw = now(); } return f.apply(this, a); };
    }
  }
  let lastTags = -1;
  const look = () => {
    const b = document.body; if (!b) return;
    if (b.classList.contains("room-app")) mark("script");
    if (document.querySelector(".rm-shell")) mark("shell");
    const stage = document.querySelector(".rv-stage");
    if (stage?.classList.contains("rv-dim")) mark("lighting");
    if (stage?.dataset.seatedHost) mark("operator");
    if (stage?.dataset.operatorDetail) M.detail = true;
    if (stage?.dataset.operatorDetail === "full") mark("full");
    // the objects drawn: their ids on the view since 2026-12-02, a name tag each before (releases are compared with each other)
    const ids = document.querySelector(".rv-orbit")?.dataset.objects, n = ids === undefined ? document.querySelectorAll(".rv-orbit-tag").length : ids ? ids.split(" ").length : 0;
    if (n !== lastTags) { lastTags = n; M.tags.push([now(), n]); }
    const p = document.querySelector(".rv-progress");
    if (p) { const text = p.hidden ? "" : p.textContent; if (M.progress?.at(-1)?.[1] !== text) (M.progress ??= []).push([now(), text]); }
    for (const f of document.querySelectorAll("iframe[data-key]")) {
      const s = M.shows[f.dataset.key] ??= {};
      if (!s.framed) s.framed = now();
      if (f.dataset.state && !s[f.dataset.state]) s[f.dataset.state] = now();
    }
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-seated-host", "data-operator-detail", "data-objects", "data-state", "hidden"], characterData: true });
})();`;

class Cdp {
  private id = 0; private pending = new Map<number, (m: any) => void>(); private listeners: ((m: any) => void)[] = [];
  constructor(private ws: WebSocket) {
    ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.id && this.pending.has(m.id)) { this.pending.get(m.id)!(m); this.pending.delete(m.id); } else for (const l of this.listeners) l(m); };
  }
  static async open(url: string) { const ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); return new Cdp(ws); }
  on(l: (m: any) => void) { this.listeners.push(l); }
  call(method: string, params: object = {}, sessionId?: string): Promise<any> {
    return new Promise((res, rej) => { const id = ++this.id; this.pending.set(id, m => m.error ? rej(new Error(method + ": " + JSON.stringify(m.error))) : res(m.result)); this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  }
  close() { this.ws.close(); }
}

async function launch(profile: string) {
  const flags = ["--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=1600,1000",
    "--force-device-scale-factor=2", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-features=Translate,OptimizationHints,MediaRouter", ...(HEADLESS ? ["--headless=new"] : []), "about:blank"];
  // headed on macOS: opened in the background (open -g) at the screen's far corner, so it never takes focus from other work
  const bg = !HEADLESS && process.platform === "darwin";
  const app = chrome().replace(/\/Contents\/MacOS\/[^/]+$/, "");
  const child = bg ? spawn("open", ["-g", "-n", "-a", app, "--args", "--window-position=3000,2000", ...flags], { stdio: "ignore" }) : spawn(chrome(), flags, { stdio: "ignore", detached: true });
  let port = 0;
  for (let i = 0; i < 1200 && !port; i++) { try { port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(25); } }
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as { webSocketDebuggerUrl: string };
  const cdp = await Cdp.open(version.webSocketDebuggerUrl);
  return { cdp, close: async () => { cdp.close(); try { if (bg) spawnSync("pkill", ["-9", "-f", "--", `user-data-dir=${profile}`]); else process.kill(-child.pid!, "SIGKILL"); } catch { /* gone */ } await sleep(300); } };
}

interface Req { url: string; type: string; mime: string; status: number; bytes: number; body: number; cache: string; start: number; end: number; protocol?: string; encoding?: string }

async function run(cdp: Cdp, label: string, trace?: string) {
  const { targetId } = await cdp.call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.call("Target.attachToTarget", { targetId, flatten: true });
  const reqs = new Map<string, Req>(); let wallBase = 0, tsBase = 0;
  const traceChunks: unknown[] = [];
  cdp.on(m => {
    if (m.method === "Tracing.dataCollected") { traceChunks.push(...m.params.value); return; }
    if (m.sessionId !== sessionId) return;
    const p = m.params;
    if (m.method === "Network.requestWillBeSent") {
      if (!wallBase) { wallBase = p.wallTime * 1000; tsBase = p.timestamp; }
      reqs.set(p.requestId, { url: p.request.url, type: p.type ?? "", mime: "", status: 0, bytes: 0, body: 0, cache: "", start: wallBase + (p.timestamp - tsBase) * 1000, end: 0 });
    } else if (m.method === "Network.responseReceived") {
      const r = reqs.get(p.requestId); if (!r) return;
      r.type = p.type; r.mime = p.response.mimeType; r.status = p.response.status; r.protocol = p.response.protocol;
      r.encoding = p.response.headers["content-encoding"] ?? p.response.headers["Content-Encoding"] ?? "";
      r.cache = p.response.fromDiskCache ? "disk" : p.response.fromServiceWorker ? "sw" : p.response.fromPrefetchCache ? "prefetch" : p.response.status === 304 ? "304" : "net";
    } else if (m.method === "Network.requestServedFromCache") {
      const r = reqs.get(p.requestId); if (r) r.cache = "memory";
    } else if (m.method === "Network.dataReceived") {
      const r = reqs.get(p.requestId); if (r) r.body += p.dataLength;
    } else if (m.method === "Network.loadingFinished") {
      const r = reqs.get(p.requestId); if (r) { r.bytes = p.encodedDataLength; r.end = wallBase + (p.timestamp - tsBase) * 1000; }
    }
  });
  await cdp.call("Network.enable", {}, sessionId); await cdp.call("Page.enable", {}, sessionId);
  if (THROTTLE.length === 2) await cdp.call("Network.emulateNetworkConditions", { offline: false, latency: THROTTLE[0], downloadThroughput: THROTTLE[1]! * 125000, uploadThroughput: 20 * 125000 }, sessionId); await cdp.call("Runtime.enable", {}, sessionId);
  await cdp.call("Page.addScriptToEvaluateOnNewDocument", { source: PROBE }, sessionId);
  if (trace) await cdp.call("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8.execute", "blink.user_timing", "loading", "gpu", "disabled-by-default-v8.cpu_profiler"], recordMode: "recordContinuously" } });
  const evaluate = async (expression: string) => (await cdp.call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value;
  const t0 = Date.now();
  if (HOME) {
    await cdp.call("Page.navigate", { url: HOME.replace(/\/$/, "") + "/" }, sessionId);
    for (let i = 0; i < 400 && !(await evaluate("!!document.querySelector('#home-demo') && !!document.querySelector('nav + .home-error')").catch(() => false)); i++) await sleep(25);
    await evaluate("window.__click = performance.timeOrigin + performance.now(); localStorage.setItem('__click', String(window.__click)); document.querySelector('#home-demo').click()");
  } else await cdp.call("Page.navigate", { url: URL_ }, sessionId);
  // done: the card is gone after the operator sat and the assets were drawn, and every live screen shows (or timeout)
  let m: any = null;
  const end = Date.now() + TIMEOUT;
  for (;;) {
    m = await evaluate(`(() => { const m = window.__m; if (!m) return null; const s = document.querySelector('.rv-stage');
      const p = document.querySelector('.rv-progress'); return { ...m, nav: performance.getEntriesByType('navigation')[0]?.toJSON(), click: Number(localStorage.getItem('__click') || 0),
      url: location.href, instances: window.__inst ?? null, cardHidden: !p || p.hidden, frames: document.querySelectorAll('iframe[data-key]').length }; })()`).catch(() => null);
    if (m?.t.operator && (!m.detail || m.t.full) && m.cardHidden && m.tags.length) {
      const shows = Object.values(m.shows) as any[], want = NOSCREENS ? 0 : SCREENS >= 0 ? SCREENS : m.frames;
      if (shows.filter(s => s.showing).length >= want && m.frames >= want) { await sleep(500); break; }
    }
    if (Date.now() > end) { console.error(label + ": timeout; partial result"); break; }
    await sleep(50);
  }
  const final = await evaluate(`({ detail: !!window.__m.detail, tags: window.__m.tags, long: window.__m.long, gl: window.__m.gl, shows: window.__m.shows, t: window.__m.t, progress: window.__m.progress,
    heap: performance.memory?.usedJSHeapSize, origin: performance.timeOrigin, nav: performance.getEntriesByType('navigation')[0]?.toJSON() })`);
  if (trace) {
    const done = new Promise<void>(r => cdp.on(x => { if (x.method === "Tracing.tracingComplete") r(); }));
    await cdp.call("Tracing.end"); await done;
    writeFileSync(trace, JSON.stringify({ traceEvents: traceChunks }));
  }
  await cdp.call("Target.closeTarget", { targetId });
  // times relative to the first navigation start (the homepage's, on the --home path)
  const navStart = HOME ? (wallBase || final.origin) : final.origin;
  const rel = (t: number) => t ? Math.round(t - navStart) : null;
  const maxTags = Math.max(0, ...final.tags.map((x: number[]) => x[1]));
  const shows = Object.values(final.shows) as any[];
  const showing = shows.map(s => s.showing).filter(Boolean).sort((a: number, b: number) => a - b);
  const milestones: Record<string, number | null> = {
    click: m?.click ? rel(m.click) : null,
    ttfb: rel(final.origin + final.nav.responseStart), script: rel(final.t.script), shell: rel(final.t.shell), frame3d: rel(final.gl.firstDraw),
    assets: maxTags ? rel(final.tags.find((x: number[]) => x[1] === maxTags)?.[0] ?? 0) : null, lighting: rel(final.t.lighting), operator: rel(final.t.operator), full: rel(final.detail ? final.t.full : final.t.operator),
    screen1: showing.length ? rel(showing[0]) : null, screens: showing.length && showing.length === shows.length ? rel(showing.at(-1)) : null,
    ready: rel(Math.max(...(final.progress ?? []).filter((x: any[]) => x[1] === "").map((x: any[]) => x[0]), 0)),
  };
  const list = [...reqs.values()].filter(r => !r.url.startsWith("data:"));
  const kind = (r: Req) => /\.glb(\?|$)/.test(r.url) ? "glb" : /\.ktx2(\?|$)/.test(r.url) ? "ktx2" : /\.bin(\?|$)/.test(r.url) ? "bin" : /\/api\/library\/.*\.json/.test(r.url) || /\.avatar\.json|manifest\.json/.test(r.url) ? "asset-json" : /\/api\//.test(r.url) ? "api" : /\.wasm(\?|$)/.test(r.url) ? "wasm" : r.type === "Script" ? "js" : r.type === "Stylesheet" ? "css" : r.type === "Document" ? "html" : r.type.toLowerCase() || "other";
  const bytes: Record<string, { n: number; wire: number; body: number; cached: number }> = {};
  for (const r of list) { const k = kind(r), b = bytes[k] ??= { n: 0, wire: 0, body: 0, cached: 0 }; b.n++; b.wire += r.bytes; b.body += r.body; if (r.cache !== "net") b.cached++; }
  const longs = (final.long as [number, number][]).filter(([t]) => t >= navStart);
  return {
    label, url: m?.url, milestones, gl: final.gl, heapMB: final.heap ? +(final.heap / 2 ** 20).toFixed(1) : null,
    longTasks: longs.length, longTaskMs: Math.round(longs.reduce((a, [, d]) => a + d, 0)), longest: Math.round(Math.max(0, ...longs.map(([, d]) => d))),
    requests: list.length, wireKB: Math.round(list.reduce((a, r) => a + r.bytes, 0) / 1024), bytes,
    waterfall: list.map(r => ({ k: kind(r), url: r.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 110), s: Math.round(r.start - navStart), e: r.end ? Math.round(r.end - navStart) : null, kb: +(r.bytes / 1024).toFixed(1), body: +(r.body / 1024).toFixed(1), cache: r.cache, st: r.status, enc: r.encoding, proto: r.protocol })),
    progress: (final.progress ?? []).map(([t, text]: [number, string]) => [rel(t), text]), wall: Date.now() - t0,
  };
}

const results: any[] = [];
if (TRACE) mkdirSync(TRACE, { recursive: true });
for (let i = 0; i < RUNS; i++) {
  const profile = mkdtempSync(join(tmpdir(), "synergon-startup-"));
  const b = await launch(profile);
  try {
    results.push(await run(b.cdp, "cold", TRACE && i === 0 ? join(TRACE, "cold.json") : undefined));
    for (let w = 0; w < WARM; w++) results.push(await run(b.cdp, "warm", TRACE && i === 0 && w === 0 ? join(TRACE, "warm.json") : undefined));
  } finally { await b.close(); rmSync(profile, { recursive: true, force: true }); }
  const last = results.slice(-1 - WARM);
  for (const r of last) console.error(r.label, JSON.stringify(r.milestones), "wire", r.wireKB, "KB", "long", r.longTasks, r.longTaskMs + "ms");
}
const median = (xs: number[]) => { const s = xs.filter(x => x !== null && x !== undefined).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)]! : null; };
const keys = Object.keys(results[0].milestones);
console.log(["state", ...keys, "wireKB", "req", "long#", "longMs", "compile+linkMs", "statusMs"].join("\t"));
for (const label of ["cold", "warm"]) {
  const rs = results.filter(r => r.label === label); if (!rs.length) continue;
  console.log([label, ...keys.map(k => median(rs.map(r => r.milestones[k]))), median(rs.map(r => r.wireKB)), median(rs.map(r => r.requests)), median(rs.map(r => r.longTasks)), median(rs.map(r => r.longTaskMs)),
    median(rs.map(r => Math.round(r.gl.compileMs + r.gl.linkMs))), median(rs.map(r => Math.round(r.gl.statusMs)))].join("\t"));
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(results, null, 1));
process.exit(0);
