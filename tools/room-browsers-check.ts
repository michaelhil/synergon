// The people in other browsers (2026-11-29). The owner's Firefox on a Mac drew every garment with its normal inside out
// (dark blotches, faceted and see-through shirts) while Chrome drew them right: Firefox there has neither ETC2 nor ASTC
// nor BC7, so the person's Basis textures are transcoded to BC1, and WebGL refuses a BC1 level 0 that is not whole 4 x 4
// blocks; the two weave detail maps (1024 x 1011 and 1024 x 1026) were never complete and sampled black. This check
// draws the demo's standing pair from the owner's viewpoint, in the lighting view and in daylight, in
//   1. Chrome as it is (ETC2 / ASTC on a Mac): the reference;
//   2. Chrome offered only the compressed formats Firefox on a Mac offers (S3TC and RGTC), as Firefox, Windows and Linux
//      desktops transcode;
//   3. Firefox and WebKit (Safari's engine; Playwright's builds), each when it is installed (`bunx playwright install
//      firefox webkit`); otherwise skipped with a note;
// and fails when a compressed texture upload is refused, or when a picture differs from Chrome's beyond what the formats'
// own rounding gives (block means over the people, tools/room-browsers-check.ts PARITY).
//   bun tools/room-browsers-check.ts [--keep <dir>]    (--keep writes the pictures as PNG files there)
import { chromium, firefox, webkit, type Browser, type Page } from "playwright";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveRoom } from "./room-serve.ts";
import { findChrome } from "./render.ts";

const keepAt = process.argv.indexOf("--keep"), KEEP = keepAt >= 0 ? process.argv[keepAt + 1]! : "";
if (KEEP) mkdirSync(KEEP, { recursive: true });
/** The owner's viewpoint of 2026-11-29 (beside the operator desk, the standing pair from the side): from, to, field of view. */
const OWNER = { from: [7.45, 2.35, 1.62], to: [6.3, 1.45, 1.3], fov: 32 };
const W = 960, H = 720, BLOCK = 24;
/** Block means (BLOCK x BLOCK pixels) of two pictures of the same view: the share of blocks whose mean differs by more than
 *  `level` (0-255, any channel) may be at most `share`. Measured 2026-11-29 at the owner's viewpoint on an M2: after the fix
 *  Chrome with Firefox's formats and Firefox both differ from Chrome by at most 1 level in any block, in both lights; before
 *  it 48.8 % of the blocks (lighting view; up to 166 levels) and 42.3 % (daylight; up to 84), and 178 refused uploads. */
const PARITY = { level: 12, share: 0.05 };

/** Before the page's scripts: every compressed upload's GL error recorded; with `s3tcOnly`, the formats Firefox on a Mac does
 *  not offer hidden (the KTX2 loader then picks BC1/BC3 as it does there). */
const initScript = (s3tcOnly: boolean) => `(() => {
  const hide = new Set(${JSON.stringify(s3tcOnly ? ["WEBGL_compressed_texture_etc", "WEBGL_compressed_texture_etc1", "WEBGL_compressed_texture_astc", "EXT_texture_compression_bptc", "WEBGL_compressed_texture_pvrtc", "WEBKIT_WEBGL_compressed_texture_pvrtc"] : [])});
  window.__uploadErrors = [];
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const P = C.prototype, ge = P.getExtension, gs = P.getSupportedExtensions;
    P.getExtension = function (n) { return hide.has(n) ? null : ge.call(this, n); };
    P.getSupportedExtensions = function () { return (gs.call(this) || []).filter(n => !hide.has(n)); };
    // three uploads a compressed texture with texStorage2D and compressedTexSubImage2D (WebGL 2), else compressedTexImage2D
    for (const [k, at] of [["compressedTexImage2D", [1, 2, 3, 4]], ["compressedTexSubImage2D", [1, 6, 4, 5]], ["texStorage2D", [1, 2, 3, 4]]]) {
      const f = P[k]; if (!f) continue;
      P[k] = function (...a) { f.apply(this, a); const e = this.getError(); if (e) window.__uploadErrors.push({ call: k, error: e, level: a[at[0]], format: a[at[1]], width: a[at[2]], height: a[at[3]] }); };
    }
  }
})();`;

type Shot = { name: string; means: number[]; errors: unknown[]; format: string; png?: Buffer };
async function draw(browser: Browser, name: string, site: string, scene: string, s3tcOnly: boolean): Promise<Shot[]> {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  // this machine only: every request to another host is stopped (tools/chrome.ts LOCAL_ONLY, for the Chromes of the other checks)
  await ctx.route(url => !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(url.hostname) && /^(https?|wss?):$/.test(url.protocol), route => route.abort("blockedbyclient"));
  await ctx.addInitScript(initScript(s3tcOnly));
  const p: Page = await ctx.newPage(), out: Shot[] = [];
  try {
    // still people: since 2026-12-02 they breathe and look about near the camera, and this compares pictures taken at different
    // moments (moving: up to 72 levels and 5.9 % of the blocks, failed 2 of 4 runs; still: at most 1 level in every run)
    await p.goto(`${site}/workspaces/${scene}?person_idle=0`);
    await p.waitForFunction(() => (document.querySelector(".rv-stage") as HTMLElement | null)?.dataset.people?.split(" ").filter(Boolean).length === 4, null, { timeout: 240_000 });
    await p.waitForFunction(() => (document.querySelector(".rv-stage") as HTMLElement).dataset.look === "full", null, { timeout: 120_000 });
    await p.evaluate(() => { const n = document.querySelector(".rm-notice") as HTMLElement | null; if (n) n.hidden = true; });
    await p.evaluate(o => (window as any).__synergonView.eye(o.from, o.to, o.fov), OWNER);
    for (const light of ["lighting", "daylight"]) {
      const dim = light === "lighting";
      if (await p.evaluate(() => document.querySelector(".rv-stage")!.classList.contains("rv-dim")) !== dim) {
        await p.evaluate(() => (document.querySelector(".rw-lighting") as HTMLElement).click());
        await p.waitForFunction(d => document.querySelector(".rv-stage")!.classList.contains("rv-dim") === d, dim, { timeout: 30_000 });
      }
      await p.waitForTimeout(1500);
      const r = await p.evaluate(B => {
        const f = (window as any).__synergonView.frame(false), { w, h, px } = f, cols = Math.floor(w / B), rows = Math.floor(h / B), means: number[] = [];
        for (let by = 0; by < rows; by++) for (let bx = 0; bx < cols; bx++) {
          const s = [0, 0, 0];
          for (let y = by * B; y < by * B + B; y++) for (let x = bx * B; x < bx * B + B; x++) { const i = ((h - 1 - y) * w + x) * 4; s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; }
          means.push(...s.map(v => Math.round(v / (B * B))));
        }
        const gl = document.querySelector(".rv-orbit canvas") as HTMLCanvasElement;
        return { means, errors: (window as any).__uploadErrors.slice(0, 5), count: (window as any).__uploadErrors.length, ext: (gl.getContext("webgl2")?.getSupportedExtensions() ?? []).filter(x => /compress/.test(x)).join(" ") };
      }, BLOCK);
      const shot: Shot = { name: `${name}, ${light}`, means: r.means, errors: r.count ? [`${r.count} refused`, ...r.errors] : [], format: r.ext };
      if (KEEP) shot.png = await p.locator(".rv-orbit canvas").screenshot();
      out.push(shot);
    }
  } finally { await ctx.close(); }
  return out;
}
function compare(a: Shot, b: Shot) {
  let over = 0, most = 0; const n = a.means.length / 3;
  for (let i = 0; i < n; i++) { const d = Math.max(...[0, 1, 2].map(c => Math.abs(a.means[3 * i + c]! - b.means[3 * i + c]!))); most = Math.max(most, d); if (d > PARITY.level) over++; }
  return { share: over / n, most };
}

const temp = mkdtempSync(join(tmpdir(), "synergon-room-browsers-"));
const service = await serveRoom({ port: 0, dataDir: temp, example: "small" }), site = service.url.origin;
const problems: string[] = [], notes: string[] = [];
const gpu = process.platform === "darwin" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
// Playwright holds its browsers on pipes too, so they end with this script; its own handlers for SIGTERM and SIGHUP close the
// browsers but then leave the script waiting (still running 30 s after SIGTERM, release review 2026-12-02): leave after them
for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => setTimeout(() => process.exit(143), 3000));
let chrome: Browser | null = null, fox: Browser | null = null, kit: Browser | null = null;
try {
  const { scene } = await (await fetch(site + "/api/projects/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify({ id: "demo.open", args: {} }) })).json() as { scene: string };
  chrome = await chromium.launch({ headless: true, executablePath: findChrome(), args: gpu });
  const ref = await draw(chrome, "Chrome", site, scene, false), s3tc = await draw(chrome, "Chrome with Firefox's texture formats", site, scene, true);
  let others = [s3tc];
  if (existsSync(firefox.executablePath())) { fox = await firefox.launch({ headless: true }); others.push(await draw(fox, "Firefox", site, scene, false)); }
  else notes.push("Firefox not installed (bunx playwright install firefox): Chrome with its texture formats stands in");
  if (existsSync(webkit.executablePath())) { kit = await webkit.launch({ headless: true }); others.push(await draw(kit, "WebKit", site, scene, false)); }
  else notes.push("WebKit not installed (bunx playwright install webkit): Safari's engine not drawn");
  for (const s of [...ref, ...others.flat()]) if (s.errors.length) problems.push(`${s.name}: compressed texture uploads refused (${s.format}): ${JSON.stringify(s.errors)}`);
  for (const set of others) for (const [i, s] of set.entries()) {
    const { share, most } = compare(ref[i]!, s);
    notes.push(`${s.name}: ${(share * 100).toFixed(1)} % of blocks differ from Chrome by more than ${PARITY.level} levels (the most ${most})`);
    if (share > PARITY.share) problems.push(`${s.name}: ${(share * 100).toFixed(1)} % of the picture's blocks differ from Chrome's by more than ${PARITY.level} levels (at most ${PARITY.share * 100} %)`);
  }
  if (KEEP) for (const s of [...ref, ...others.flat()]) if (s.png) await Bun.write(join(KEEP, s.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase() + ".png"), s.png);
} finally {
  await chrome?.close(); await fox?.close(); await kit?.close();
  service.close(); rmSync(temp, { recursive: true, force: true });
}
for (const n of notes) console.log(n);
if (problems.length) { for (const p of problems) console.log("FAIL " + p); process.exit(1); }
console.log("the standing pair drawn alike in Chrome, Chrome with Firefox's texture formats" + (fox ? ", Firefox" : "") + (kit ? ", WebKit" : "") + ", lighting view and daylight");
