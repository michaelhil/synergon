// A released page that is not of the live release loads itself again before its app starts (viewer/release-entry.js), in headless
// Chrome, against a stand-in for the web server that can hand out a page of an older release, as a browser's kept copy would be:
// the homepage and a scene page, once each; never in a loop while page and server differ; not when they agree; and the app starts
// when the server does not answer. A page shown again from the browser's memory (pageshow, persisted) is compared too.
import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser } from "./render.ts";
import { buildRoomRelease } from "./room-dist.ts";

const release = mkdtempSync(join(tmpdir(), "synergon-release-")); mkdirSync(join(release, "server"), { recursive: true });
await buildRoomRelease(release, "one");
const html = readFileSync(join(release, "index.html"), "utf8"), tag = '<meta name="synergon-release" content="one">';
assert.equal(html.split(tag).length, 2, "the page does not name its release once");
/** what the stand-in does: the release of the page it hands out, the server's, and how the server answers */
let page = (_load: number) => "one", live = "one", health: "ok" | "down" | "silent" = "ok", loads = 0;
const site = Bun.serve({ port: 0, hostname: "127.0.0.1", reusePort: false, idleTimeout: 0, async fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === "/api/health") {
    if (health === "silent") await Bun.sleep(20_000);
    return health === "down" ? new Response("bad gateway", { status: 502 }) : Response.json({ ok: true, revision: live }, { headers: { "cache-control": "no-store" } });
  }
  if (path.startsWith("/api/")) return new Response("Not found", { status: 404 });
  if (path === "/" || path.startsWith("/workspaces/")) return new Response(html.replace(tag, tag.replace("one", page(++loads))), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  const file = join(release, path); return existsSync(file) ? new Response(Bun.file(file)) : new Response("Not found", { status: 404 });
} });
const browser = await Browser.launch(), origin = `http://127.0.0.1:${site.port}`;
/** Opens the address in a new tab, waits until its app starts, and says how often the page was loaded. */
async function open(path: string, what: string) {
  loads = 0; const tab = await browser.page(origin + path);
  await tab.waitFor(path === "/" ? "performance.getEntriesByType('resource').some(e => e.name.includes('/home.js'))" : "!!document.querySelector('link[href^=\"/room.css\"]')", what + ": the app starts", 15_000);
  await Bun.sleep(1200); return { tab, loads };
}
const shown = `document.querySelector('meta[name="synergon-release"]').content`;
try {
  for (const path of ["/", "/workspaces/0b1c2d3e-0000-4000-8000-000000000000"]) {
    page = () => "one"; live = "one"; health = "ok";
    let r = await open(path, "same release"); assert.equal(r.loads, 1, path + ": a page of the live release was loaded again"); await r.tab.close();
    page = n => n === 1 ? "one" : "two"; live = "two";
    r = await open(path, "older page"); assert.equal(r.loads, 2, path + ": an older page is loaded again once"); assert.equal(await r.tab.evaluate(shown), "two"); await r.tab.close();
    page = () => "one";
    r = await open(path, "page and server differ"); assert.equal(r.loads, 2, path + ": loaded again and again while a deploy switches"); await r.tab.close();
    for (const how of ["down", "silent"] as const) { health = how; r = await open(path, "server " + how); assert.equal(r.loads, 1, path + ": loaded again with the server " + how); await r.tab.close(); }
  }
  // kept whole in the browser's memory while a release came
  page = () => live; live = "one"; health = "ok";
  const { tab } = await open("/", "kept page"); live = "two";
  await tab.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))");
  await tab.waitFor(shown + " === 'two'", "the kept page loaded again", 10_000); await tab.close();
  console.log("release of the page: an older page loads itself again once before its app starts (homepage, scene), never in a loop, and the app starts without an answer");
} finally { await browser.close(); site.stop(true); rmSync(release, { recursive: true, force: true }); }
