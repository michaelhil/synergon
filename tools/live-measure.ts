// What a room with its live screens costs in a browser: one visit of a scene, measured from outside (CPU and memory of
// the browser's processes) and from inside (the page's own frame clock, and the `rate` messages each framed page hears).
// The one measuring tool for live screens since the review of 2026-12-05; it replaces live-orbit-measure.ts and
// live-pictures-measure.ts. Wiki: 50-implementation/timeline-and-performance.md, "How to measure".
//
//   bun tools/live-measure.ts [address] [--engine chromium|webkit|firefox] [--take <label>] [--screens 16]
//                             [--out <file.jsonl>] [--browser <executable>]
//   bun tools/live-measure.ts table <file.jsonl> ...        one line per measured window
//
//   address    a scene's page, or a homepage (path /), whose *Open demo* is then pressed.
//              Default http://127.0.0.1:4173/ (`bun run serve`).
//   --engine   Playwright's build of the engine (`bunx playwright install chromium|webkit|firefox`). Chromium is the
//              newest whole Chrome for Testing in Playwright's cache, in its new headless mode (the real compositor,
//              not the headless shell the checks draw with); --browser names another executable of the engine.
//   --screens  how many live frames the scene is expected to make (0 = do not wait for any). A demo opens with its
//              pictures since 2026-12-05: give the address of a scene whose simulations were started (Leitbild's
//              offsite-power, then Fieldwork's quarry-yard, fill the 16 screens of the demo)
//   --out      rows are appended there; default work/live-measure/<engine>.jsonl (work/ is never committed)
//
// One visit, about four minutes, always headless and silent (no window, no focus taken, no sound):
//   start     the room drawn (data-look="full"), the frames made, every screen showing
//   bytes     what each framed site fetched (Resource Timing), 26 s after the room was drawn
//   A, B      rest, 20 s each, 32 s and 65 s after the room was drawn
//   O1, W1    an orbit drag of 20 s (±200 px, a move every 16 ms), then the wake: CPU per quarter second for 4 s and
//             when each framed page was told its rate again
//   C, D      rest, 20 s each, at 130 s and 190 s (a simulation's alarms stand by then)
//   O2, W2, E a late orbit of 10 s, its wake, 10 s of rest
//   sites, F  which process is which site (0.9 s of work in one document of each), then 8 s of rest with them named
// CPU is % of one core summed over the browser's processes; memory is the footprint Activity Monitor shows. macOS only
// (the figures come from libproc). Measure a server you may load: a local one, or the public site with its measuring
// lock held and at most three visits (wiki). Say engine, number of visits and the machine's load with every figure.
import { dlopen, FFIType, ptr } from "bun:ffi";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chromium, firefox, webkit, type Browser, type BrowserContext, type Frame } from "playwright-core";
import { ROOT } from "./timeline.ts";

const HEADER = readFileSync(import.meta.path, "utf8").split("\n"), USAGE = HEADER.slice(5, HEADER.findIndex(l => !l.startsWith("//"))).map(l => l.slice(3)).join("\n");
const ENGINES = { chromium, webkit, firefox };
type Engine = keyof typeof ENGINES;
const sleep = (ms: number) => Bun.sleep(ms);
const sh = (c: string, a: string[]) => spawnSync(c, a, { encoding: "utf8", maxBuffer: 1 << 26 }).stdout ?? "";
const timed = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p.catch(() => null), new Promise<null>(r => setTimeout(() => r(null), ms))]);
const host = (u: string) => { try { return new URL(u).hostname; } catch { return "?"; } };
const pageName = (u: string) => { try { const x = new URL(u); return x.hostname + " " + (x.searchParams.get("view") ?? x.pathname.split("/").at(-1)!.slice(0, 24)); } catch { return "?"; } };
const machine = () => ({ at: new Date().toISOString(), load: sh("sysctl", ["-n", "vm.loadavg"]).replace(/[{}]/g, "").trim().split(/\s+/).map(Number),
  power: sh("pmset", ["-g", "batt"]).split("\n").slice(0, 2).join(" | ").replace(/\s+/g, " ") });

// ---- the browser's processes: CPU seconds and footprint (rusage_info_v4), by kind -------------------------------
interface P { pid: number; rssMb: number; command: string }
interface Usage { at: number; by: Map<number, { kind: string; cpu: number; mb: number; rssMb: number }> }
let rusage: ((pid: number) => { cpu: number; mb: number } | null) | null = null;
function processUsage(pid: number) {
  if (!rusage) {
    const proc = dlopen("libproc.dylib", { proc_pid_rusage: { args: [FFIType.i32, FFIType.i32, FFIType.ptr], returns: FFIType.i32 } });
    const mach = dlopen("libSystem.B.dylib", { mach_timebase_info: { args: [FFIType.ptr], returns: FFIType.i32 } });
    const timebase = new Uint32Array(2); mach.symbols.mach_timebase_info(ptr(timebase));
    rusage = id => {
      const b = new BigUint64Array(40);
      if (proc.symbols.proc_pid_rusage(id, 4, ptr(b))) return null;
      const s = (i: number) => Number(b[i]!) * timebase[0]! / timebase[1]! / 1e9;
      return { cpu: s(2) + s(3), mb: Number(b[9]!) / 1048576 };
    };
  }
  return rusage(pid);
}
const psAll = (): P[] => sh("ps", ["-axo", "pid=,rss=,command="]).split("\n").map(l => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(m => !!m)
  .map(m => ({ pid: +m[1]!, rssMb: Math.round(+m[2]! / 1024), command: m[3]! }));
/** `mine` says which processes are this run's and of what kind. */
function usage(mine: (p: P) => string | null): Usage {
  const by: Usage["by"] = new Map();
  for (const p of psAll()) { const kind = mine(p); if (!kind) continue; const u = processUsage(p.pid); if (u) by.set(p.pid, { kind, rssMb: p.rssMb, ...u }); }
  return { at: performance.now(), by };
}
/** CPU as % of one core between two snapshots, per process and per kind; memory at the second. */
function cost(a: Usage, b: Usage, site: (pid: number) => string | undefined = () => undefined) {
  const s = (b.at - a.at) / 1000, each: { pid: number; kind: string; site?: string; cpu: number; mb: number }[] = [], byKind: Record<string, number> = {};
  for (const [pid, z] of b.by) {
    const cpu = (z.cpu - (a.by.get(pid)?.cpu ?? 0)) / s * 100;
    each.push({ pid, kind: z.kind, site: site(pid), cpu: +cpu.toFixed(1), mb: Math.round(z.mb) });
    byKind[z.kind] = +((byKind[z.kind] ?? 0) + cpu).toFixed(1);
  }
  each.sort((x, y) => y.cpu - x.cpu);
  const all = [...b.by.values()];
  return { seconds: +s.toFixed(2), total: +each.reduce((t, p) => t + p.cpu, 0).toFixed(1), byKind, footprintMb: Math.round(all.reduce((t, p) => t + p.mb, 0)),
    rssMb: all.reduce((t, p) => t + p.rssMb, 0), processes: b.by.size, each: each.filter(p => p.cpu >= 0.5 || p.mb >= 150) };
}

// ---- scripts run in the pages -------------------------------------------------------------------------------------
/** Before every document's own scripts: silence (no sound reaches the machine in any engine), a count of the animation
 *  frames the document asks for, and a passive record of the `rate` messages it hears and of the top page's presses. */
const INIT = `(() => { if (window.__mz) return;
  const silent = { blocked: 0, muted: 0 }, mz = window.__mz = { rates: [], ups: [], downs: [], types: {}, raf: 0, silent };
  try { const connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (target, ...rest) {
    if (typeof AudioDestinationNode !== "undefined" && target instanceof AudioDestinationNode && typeof AudioContext !== "undefined" && target.context instanceof AudioContext) { silent.blocked++; return target; }
    return connect.call(this, target, ...rest); }; } catch (e) {}
  try { const quiet = el => { if (el instanceof HTMLMediaElement && !(el.muted && el.volume === 0)) { el.muted = true; try { el.volume = 0; } catch (e) {} silent.muted++; } };
    const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { quiet(this); return play.call(this); };
    for (const type of ["play", "playing", "loadedmetadata", "volumechange"]) document.addEventListener(type, e => quiet(e.target), true); } catch (e) {}
  try { if (window.speechSynthesis) SpeechSynthesis.prototype.speak = function () {}; } catch (e) {}
  try { const r = window.requestAnimationFrame; window.requestAnimationFrame = function (cb) { mz.raf++; return r.call(window, cb); }; } catch (e) {}
  try { performance.setResourceTimingBufferSize(4000); } catch (e) {}
  addEventListener("message", e => { const d = e.data; if (!d || typeof d !== "object" || typeof d.type !== "string") return; mz.types[d.type] = (mz.types[d.type] || 0) + 1;
    if (d.type === "rate") { mz.rates.push([Date.now(), d.fps]); if (mz.rates.length > 600) mz.rates.splice(0, 300); } }, true);
  if (window.top === window) { addEventListener("pointerup", () => mz.ups.push(Date.now()), true); addEventListener("pointerdown", () => mz.downs.push(Date.now()), true); } })();`;
/** The top page's frame clock for one window: started (or reset), read, stopped, so that none of it runs between windows. */
const PROBE = `(() => { if (window.__gp) { const p = window.__gp; p.t.length = 0; p.lag.length = 0; p.long.length = 0; p.pend.length = 0; p.moves = 0; if (!p.on) { p.on = true; requestAnimationFrame(p.f); } return "reset"; }
  const p = window.__gp = { t: [], lag: [], long: [], pend: [], moves: 0, on: true }; let hb = performance.now();
  const f = () => { if (!p.on) return; const n = performance.now(); p.t.push(n); if (p.pend.length) { for (const e of p.pend) p.lag.push(n - e); p.pend.length = 0; } requestAnimationFrame(f); }; p.f = f; requestAnimationFrame(f);
  addEventListener("pointermove", e => { p.moves++; p.pend.push(e.timeStamp); }, true);
  setInterval(() => { const n = performance.now(); if (n - hb > 50) p.long.push(+(n - hb).toFixed(0)); hb = n; }, 8);
  return "new"; })()`;
const READ = `(() => { const p = window.__gp; if (!p) return JSON.stringify(null); const t = p.t, g = []; for (let i = 1; i < t.length; i++) g.push(t[i] - t[i - 1]); g.sort((a, b) => a - b);
  const q = (a, f) => a.length ? +a[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1) : null; const lag = p.lag.slice().sort((a, b) => a - b);
  const span = t.length > 1 ? t[t.length - 1] - t[0] : 0;
  return JSON.stringify({ frames: t.length, fps: span ? +((t.length - 1) / span * 1000).toFixed(1) : 0, gapMs: { p50: q(g, .5), p95: q(g, .95), p99: q(g, .99), max: q(g, 1) },
    over: { "25": g.filter(x => x > 25).length, "50": g.filter(x => x > 50).length, "100": g.filter(x => x > 100).length },
    moves: p.moves, inputToFrameMs: lag.length ? { p50: q(lag, .5), p95: q(lag, .95), max: q(lag, 1) } : null, mainGapsOver50: { n: p.long.length, max: p.long.length ? Math.max(...p.long) : 0 } }); })()`;
const STOP = `(() => { if (window.__gp) window.__gp.on = false; return "ok"; })()`;
const STATE = `(() => { const st = document.querySelector(".rv-stage"), fr = [...document.querySelectorAll(".rv-frames iframe")]; const n = {}; for (const f of fr) n[f.dataset.state || "?"] = (n[f.dataset.state || "?"] || 0) + 1;
  return JSON.stringify({ look: (st && st.dataset.look) || "", frames: fr.length, states: n, shown: fr.filter(f => f.style.display !== "none" && f.style.opacity !== "0").length,
    parked: fr.filter(f => f.style.opacity === "0").length, hidden: fr.filter(f => f.style.display === "none").length, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, visibility: document.visibilityState }); })()`;
const RESOURCES = `(() => { const nav = performance.getEntriesByType("navigation")[0], rs = performance.getEntriesByType("resource");
  const row = e => [e.name, e.initiatorType, e.transferSize || 0, e.encodedBodySize || 0, e.decodedBodySize || 0];
  return JSON.stringify([...(nav ? [row(nav)] : []), ...rs.map(row)]); })()`;
const RATES = `JSON.stringify(window.__mz ? { rates: window.__mz.rates, ups: window.__mz.ups, downs: window.__mz.downs, types: window.__mz.types } : null)`;
const RAF = `JSON.stringify([Date.now(), window.__mz ? window.__mz.raf : -1])`;
const BURN = `(() => { const t = performance.now(); let x = 0; while (performance.now() - t < 900) x += Math.sqrt(x + 1); return "burnt"; })()`;

// ---- one line per measured window from the rows of earlier visits -------------------------------------------------
function table(files: string[]) {
  for (const f of files) {
    console.log("\n## " + f);
    for (const l of readFileSync(f, "utf8").split("\n").filter(Boolean)) {
      const r = JSON.parse(l);
      if (r.name === "start") console.log(`take ${r.take} (${r.engine}): room drawn ${r.drawnS?.toFixed(1)} s; every screen showing ${r.allShowingS?.toFixed?.(1) ?? "-"} s; load ${r.machine?.load?.[0]}; ${r.machine?.power}`);
      else if (r.cpuPer250ms) { const w = r.rows.filter((x: any) => x.wokeMs != null).map((x: any) => x.wokeMs).sort((a: number, b: number) => a - b); console.log(`take ${r.take} ${r.name}: woken ${w.length} of ${r.rows.length} documents, first ${w[0]} last ${w.at(-1)} ms; CPU per 250 ms ${r.cpuPer250ms.join(",")}`); }
      else if (r.cpu && r.page) {
        const sites: Record<string, number> = {};
        for (const p of r.cpu.each) if (p.site) sites[p.site] = +((sites[p.site] ?? 0) + p.cpu).toFixed(1);
        console.log(`take ${r.take} ${String(r.name).padEnd(34)} age ${String(r.ageS).padStart(3)} load ${r.load?.[0]} | ${String(r.page.fps).padStart(5)} fps p95 ${r.page.gapMs?.p95} max ${r.page.gapMs?.max} >50ms ${r.page.over?.["50"]} >100ms ${r.page.over?.["100"]}` +
          ` | CPU ${String(r.cpu.total).padStart(5)} ${JSON.stringify(r.cpu.byKind)}${Object.keys(sites).length ? " sites " + JSON.stringify(sites) : ""} | ${r.cpu.footprintMb} MB` +
          ` | frames asked/s ${JSON.stringify(r.framesAsked)}`);
      }
    }
  }
}

/** The newest whole Chrome for Testing in Playwright's cache (where tools/render.ts looks too), if there is one. */
function wholeChromium(): string | undefined {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), "Library", "Caches", "ms-playwright");
  for (const d of existsSync(cache) ? readdirSync(cache).filter(x => x.startsWith("chromium-")).sort().reverse() : [])
    for (const sub of readdirSync(join(cache, d))) { const p = join(cache, d, sub, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"); if (existsSync(p)) return p; }
  return undefined;
}

// ---- one visit ----------------------------------------------------------------------------------------------------
async function visit(o: { address: string; engine: Engine; take: string; screens: number; out: string; browser?: string }) {
  if (process.platform !== "darwin") throw new Error("macOS only: the process figures come from libproc");
  const type = ENGINES[o.engine], before = new Set(psAll().map(p => p.pid));
  const profile = mkdtempSync(join(tmpdir(), "synergon-live-measure-")), view = { viewport: { width: 1470, height: 879 }, deviceScaleFactor: 2 };
  let ctx: BrowserContext, browser: Browser | null = null, mine: (p: P) => string | null;
  if (o.engine === "chromium") {
    ctx = await chromium.launchPersistentContext(profile, { headless: true, ...(o.browser ?? wholeChromium() ? { executablePath: o.browser ?? wholeChromium() } : { channel: "chromium" }), ...view,
      args: ["--mute-audio", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
    mine = p => before.has(p.pid) || !p.command.includes(profile) ? null : /--type=renderer/.test(p.command) ? "renderer" : /--type=gpu-process/.test(p.command) ? "gpu"
      : /--type=utility.*network/i.test(p.command) ? "network" : /--type=/.test(p.command) ? "other" : "browser";
  } else {
    // Playwright's own build: its processes are those started from its folder since this run began
    const home = dirname(o.browser ?? type.executablePath()).replace(new RegExp(`(/${o.engine}-\\d+)/.*$`), "$1");
    browser = await type.launch({ headless: true, ...(o.browser ? { executablePath: o.browser } : {}),
      ...(o.engine === "firefox" ? { firefoxUserPrefs: { "media.volume_scale": "0.0", "fission.autostart": true } } : {}) });
    ctx = await browser.newContext(view);
    mine = o.engine === "firefox"
      ? p => before.has(p.pid) || !p.command.includes(home) ? null : /gpu-helper/i.test(p.command) ? "gpu" : /-isForBrowser/.test(p.command) ? "content" : /plugin-container|-contentproc/.test(p.command) ? "utility" : "browser"
      : p => { if (before.has(p.pid) || !p.command.includes(home)) return null; const t = /com\.apple\.WebKit\.(\w+)/.exec(p.command)?.[1]; return t === "WebContent" ? "page" : t === "GPU" ? "graphics" : t === "Networking" ? "network" : "app"; };
  }
  let ended = false;
  const end = async () => {
    if (ended) return; ended = true;
    try { await ctx.close(); } catch { /* gone */ }
    try { await browser?.close(); } catch { /* gone */ }
    await sleep(500);
    for (const p of psAll()) if (mine(p)) { try { process.kill(p.pid, "SIGKILL"); } catch { /* gone */ } }
    rmSync(profile, { recursive: true, force: true });
  };
  const hard = setTimeout(() => { console.error("hard stop after 340 s"); void end().finally(() => process.exit(3)); }, 340_000);
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => { void end().finally(() => process.exit(130)); });
  mkdirSync(dirname(o.out), { recursive: true });
  const rec = (row: object) => appendFileSync(o.out, JSON.stringify({ engine: o.engine, take: o.take, ...row }) + "\n");
  try {
    await ctx.addInitScript({ content: INIT });
    const page = ctx.pages()[0] ?? await ctx.newPage(), ev = (x: string): Promise<any> => page.evaluate(x);
    const kids = () => page.frames().slice(1).filter((f: Frame) => /^https?:/.test(f.url())).map((f: Frame) => ({ url: f.url(), top: f.parentFrame() === page.mainFrame(), ev: (x: string): Promise<any> => f.evaluate(x) }));
    const m0 = machine();
    console.log(`${o.engine} ${(browser ?? ctx.browser())?.version() ?? ""}, take ${o.take}, ${o.address}; machine ${JSON.stringify(m0)}`);
    let T = Date.now();
    const log = (...a: unknown[]) => console.log(`[${((Date.now() - T) / 1000).toFixed(1).padStart(6)} s]`, ...a.map(x => typeof x === "string" ? x : JSON.stringify(x)));
    await page.goto(o.address, { waitUntil: "commit" });
    if (new URL(o.address).pathname === "/") { await page.locator("#home-demo").click({ timeout: 30_000 }); T = Date.now(); }
    // ---- start-up: the room drawn, the frames made, every screen showing
    let drawn = 0, made = 0, live = 0, st: any = null;
    for (let i = 0; i < 480 && !(drawn && live); i++) {
      await sleep(250);
      try { st = JSON.parse(await ev(STATE)); } catch { continue; }
      const t = (Date.now() - T) / 1000;
      if (!drawn && st.look === "full") drawn = t;
      if (!made && st.frames >= o.screens) made = t;
      if (!live && drawn && st.frames >= o.screens && (st.states.showing ?? 0) === st.frames) live = t;
      if (drawn && !live && t - drawn > 24) break;
    }
    if (!drawn) throw new Error("the room was not drawn in 120 s: " + JSON.stringify(st));
    log(`room drawn ${drawn.toFixed(1)} s, ${o.screens} frames made ${made.toFixed(1)} s, every screen showing ${live ? live.toFixed(1) + " s" : "NOT within 24 s of the room"}; state ${JSON.stringify(st)}`);
    rec({ name: "start", drawnS: drawn, framesMadeS: made, allShowingS: live || null, state: st, machine: m0 });
    const D = T + drawn * 1000, until = (s: number) => sleep(Math.max(0, D + s * 1000 - Date.now()));
    const sites = new Map<number, string>(), site = (pid: number) => sites.get(pid), use = () => usage(mine);
    // ---- bytes: each framed document's own record of what it fetched from its site
    await until(26);
    { const byHost: Record<string, { docs: number; requests: number; wireKB: number; unpackedKB: number; scriptKB: number }> = {};
      for (const k of kids()) {
        const r = await timed(k.ev(RESOURCES), 4000); if (!r) continue;
        const h = host(k.url), b = byHost[h] ??= { docs: 0, requests: 0, wireKB: 0, unpackedKB: 0, scriptKB: 0 }; b.docs++;
        for (const e of JSON.parse(r) as [string, string, number, number, number][]) { if (host(e[0]) !== h) continue; b.requests++; b.wireKB += e[3] / 1000; b.unpackedKB += e[4] / 1000; if (/\.js(\?|$)/.test(e[0])) b.scriptKB += e[4] / 1000; }
      }
      for (const b of Object.values(byHost)) { b.wireKB = Math.round(b.wireKB); b.unpackedKB = Math.round(b.unpackedKB); b.scriptKB = Math.round(b.scriptKB); }
      rec({ name: "bytes by framed site", byHost }); log("bytes by framed site:", byHost); }
    // ---- a window: the page's frame clock, the processes' cost, and how many animation frames each site's documents asked for
    async function window_(name: string, ms: number, act?: () => Promise<void>) {
      const docs = kids(), raf = () => Promise.all([timed(ev(RAF), 2000), ...docs.map(k => timed(k.ev(RAF), 2000))]), r0 = await raf();
      await ev(PROBE);
      const u0 = use(), t0 = Date.now(), age = (t0 - D) / 1000;
      if (act) await act(); else await sleep(ms);
      const u1 = use(), frames = JSON.parse(await ev(READ)); await ev(STOP);
      const r1 = await raf(), framesAsked: Record<string, number> = {};
      [{ url: o.address }, ...docs].forEach((k, i) => {
        const a = r0[i] ? JSON.parse(r0[i]) : null, b = r1[i] ? JSON.parse(r1[i]) : null; if (!a || !b || a[1] < 0) return;
        const key = i ? host(k.url) : "room page"; framesAsked[key] = Math.round((framesAsked[key] ?? 0) + (b[1] - a[1]) / ((b[0] - a[0]) / 1000));
      });
      const c = cost(u0, u1, site), load = machine().load;
      rec({ name, ageS: +age.toFixed(0), page: frames, cpu: c, load, framesAsked });
      log(`== ${name} (age ${age.toFixed(0)} s, load ${load[0]}): ${frames.fps} fps (gap p50 ${frames.gapMs.p50} p95 ${frames.gapMs.p95} max ${frames.gapMs.max}; over 50 ms ${frames.over["50"]}, over 100 ms ${frames.over["100"]})` +
        (frames.inputToFrameMs ? `; input to frame p50 ${frames.inputToFrameMs.p50} p95 ${frames.inputToFrameMs.p95}` : ""));
      log(`   CPU ${c.total} % of a core ${JSON.stringify(c.byKind)}; memory ${c.footprintMb} MB footprint (${c.rssMb} MB resident); ${c.processes} processes`);
      log("   each: " + c.each.map(p => `${p.kind}${p.site ? "(" + p.site + ")" : ""}#${p.pid} ${p.cpu}% ${p.mb}MB`).join(", "));
      log("   animation frames asked per second (the room page's include this tool's 60): " + JSON.stringify(framesAsked));
    }
    async function orbit(ms: number) {
      const box = (await page.locator(".rv-orbit canvas").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2, t0 = Date.now();
      await page.mouse.move(x, y); await page.mouse.down();
      while (Date.now() - t0 < ms) { await page.mouse.move(Math.round(x + 200 * Math.sin((Date.now() - t0) / 1500)), y); await sleep(16); }
      await page.mouse.up();
    }
    /** After the release: CPU in quarter seconds for 4 s, then each framed page's `rate` messages against the release. */
    async function wake(name: string) {
      const steps: number[] = []; let a = use();
      for (let i = 0; i < 16; i++) { await sleep(250); const b = use(); steps.push(Math.round(cost(a, b).total)); a = b; }
      const top = JSON.parse(await ev(RATES)), up: number = top?.ups?.at(-1) ?? 0, down: number = top?.downs?.at(-1) ?? 0, rows: any[] = [];
      for (const k of kids()) {
        const r = await timed(k.ev(RATES), 3000), z = r ? JSON.parse(r) : null;
        if (!z) { rows.push({ page: host(k.url), answered: false }); continue; }
        const paused = z.rates.find((x: number[]) => x[0] >= down && x[0] < up && x[1] === 0), woke = z.rates.find((x: number[]) => x[0] >= up && x[1] > 0);
        rows.push({ page: pageName(k.url), answered: true, pausedMs: paused ? paused[0] - down : null, wokeMs: woke ? woke[0] - up : null, rateNow: z.rates.at(-1)?.[1] ?? null });
      }
      const woke = rows.filter(r => r.wokeMs != null).map(r => r.wokeMs as number).sort((x, y) => x - y);
      rec({ name, cpuPer250ms: steps, rows });
      log(`== ${name}: ${rows.length} documents (${rows.filter(r => r.answered).length} answered); told rate 0 during the drag ${rows.filter(r => r.pausedMs != null).length}; woken after the release ${woke.length}, first ${woke[0] ?? "-"} ms, last ${woke.at(-1) ?? "-"} ms`);
      log(`   CPU per quarter second after the release: ${steps.join(", ")}`);
    }
    await until(32); await window_("A rest at 32 s", 20_000);
    await until(65); await window_("B rest at 65 s", 20_000);
    await window_("O1 orbit 20 s", 20_000, () => orbit(20_000)); await wake("W1 wake after the 20 s orbit");
    await until(130); await window_("C rest at 130 s", 20_000);
    await until(190); await window_("D rest at 190 s", 20_000);
    await window_("O2 orbit 10 s (late)", 10_000, () => orbit(10_000)); await wake("W2 wake after the 10 s orbit");
    await window_("E rest after the late orbit", 10_000);
    // ---- which process is which site: 0.9 s of work in the room page and in one document of each framed site
    const name = async (label: string, run: (x: string) => Promise<any>) => {
      const a = use(); await timed(run(BURN), 4000);
      const busiest = cost(a, use()).each.filter(p => p.cpu > 75)[0];
      if (busiest && !sites.has(busiest.pid)) sites.set(busiest.pid, label);
      await sleep(150);
    };
    await name("room page", ev);
    for (const [h, k] of new Map(kids().map(k => [host(k.url), k]))) await name(h, k.ev);
    rec({ name: "process sites", sites: [...sites] }); log("process sites:", [...sites]);
    await window_("F rest at the end (processes named)", 8_000);
    const silence = await ev(`JSON.stringify(window.__mz ? window.__mz.silent : null)`);
    rec({ name: "end", state: JSON.parse(await ev(STATE)), silence, machine: machine() }); log("end; silence:", silence, "rows in", o.out);
  } catch (e) { console.error("FAILED:", e); process.exitCode = 1; }
  finally { await end(); clearTimeout(hard); console.log("processes of this run left:", psAll().filter(p => mine(p)).length); }
}

if (import.meta.main) {
  const args = process.argv.slice(2), VALUED = ["--engine", "--take", "--screens", "--out", "--browser"];
  const opt = (n: string, fallback = "") => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? "" : fallback; };
  const rest = args.filter((a, i) => !a.startsWith("--") && !VALUED.includes(args[i - 1] ?? ""));
  const unknown = args.filter(a => a.startsWith("--") && !VALUED.includes(a) && a !== "--help");
  if (args.includes("--help") || unknown.length) { console.log(USAGE); process.exit(unknown.length ? 2 : 0); }
  if (rest[0] === "table") { table(rest.slice(1)); process.exit(0); }
  const engine = opt("--engine", "chromium") as Engine, screens = Number(opt("--screens", "0"));
  if (!(engine in ENGINES) || !Number.isInteger(screens) || screens < 0 || rest.length > 1) { console.error(USAGE); process.exit(2); }
  await visit({ address: rest[0] ?? "http://127.0.0.1:4173/", engine, take: opt("--take", "1"), screens,
    out: resolve(opt("--out", join(ROOT, "work", "live-measure", engine + ".jsonl"))), browser: opt("--browser") || undefined });
  process.exit(process.exitCode ?? 0);
}
