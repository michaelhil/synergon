// An open scene page comes back by itself after the server restarted behind the web server (2026-12-02: it retried once, got
// the web server's 502 and stayed on "Reconnecting" for good, so every release stranded the open pages). In headless Chrome,
// through a stand-in for the web server: the server stops, the page says "Reconnecting"; another client edits while the page is
// cut off; the page shows that edit and the next one, without a reload. Also: a scene that holds an asset which the page's
// catalogue does not know yet (a newer release of the server) is shown with it; and `undoable` in the stream's events sets the
// Undo button without another request.
// Then the same page as it is released, on the public server as it is bundled: a stream ended at its 512 KB comes back at once with
// its token, which frees the old stream's place (the visitor's other five are taken), and once; the server stopped and started as
// another release, which the page says, with an offer to reload; and
// the Undo button of a scene at a revision that was not edited since, from the first event alone.
import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { buildRoomRelease } from "./room-dist.ts";
import { LIMITS } from "../server/limits.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-reconnect-"));
const start = () => serveRoom({ port: 0, dataDir: temp, example: "small" });
let service: Awaited<ReturnType<typeof serveRoom>> | null = await start();
/** A live stream handed on by a stand-in. The server that stops resets the connection, which ends the page's stream, as it does
 *  behind a web server (an errored stream would be logged by Bun instead). */
function passOn(body: ReadableStream<Uint8Array>, change: (bytes: Uint8Array) => Uint8Array) {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      for (;;) {
        const next = await reader.read().catch(() => null);
        if (!next || next.done) { try { c.close(); } catch { /* the page has gone */ } return; }
        const bytes = change(next.value);
        if (bytes.byteLength) { c.enqueue(bytes); return; }
      }
    },
    cancel: () => reader.cancel().catch(() => {}),
  });
}
/** What the stand-in does: which release it hides from the catalogue, what it adds to the events, and what it saw. */
let hidden = "", undoable: boolean | undefined, down = 0;
const asked: string[] = [];
const proxy = Bun.serve({ port: 0, hostname: "127.0.0.1", reusePort: false, idleTimeout: 0, async fetch(req) {
  const u = new URL(req.url), body = req.method === "POST" ? await req.text() : undefined;
  if (u.pathname.startsWith("/api/")) asked.push(req.method + " " + u.pathname.replace(/^.*\/(?=[^/]+$)/, "") + (body && u.pathname.endsWith("/command") ? " " + JSON.parse(body).id : ""));
  const bad = () => { if (u.pathname.endsWith("/live")) down++; return new Response("bad gateway", { status: 502 }); };
  if (!service) return bad();
  const headers = new Headers(req.headers), to = service.url.origin;
  headers.set("host", service.url.host); headers.set("accept-encoding", "identity"); if (headers.get("origin")) headers.set("origin", to);
  const r = await fetch(to + u.pathname + u.search, { method: req.method, headers, body, signal: req.signal }).catch(() => null);
  if (!r) return bad();
  const out = new Headers(r.headers); for (const h of ["content-encoding", "content-length", "transfer-encoding"]) out.delete(h);
  if (u.pathname === "/api/catalog" && hidden) { const c = await r.json() as any; return Response.json({ releases: c.releases.filter((x: any) => x.id !== hidden) }); }
  if (!u.pathname.endsWith("/live")) return new Response(r.body, { status: r.status, headers: out });
  // each snapshot event with the `undoable` this check wants, or the server's own
  const text = new TextDecoder(), enc = new TextEncoder(); let rest = "";
  return new Response(passOn(r.body!, bytes => {
    const blocks = (rest + text.decode(bytes, { stream: true })).split("\n\n"); rest = blocks.pop()!;
    return enc.encode(blocks.map(block => block.replace(/(event: snapshot\ndata: )(.*)/, (_, head, data) => head + JSON.stringify({ ...JSON.parse(data), ...(undoable === undefined ? {} : { undoable }) })) + "\n\n").join(""));
  }), { status: r.status, headers: out });
} });
const site = `http://127.0.0.1:${proxy.port}`;
const post = async (path: string, body: unknown) => (await fetch(service!.url.origin + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) })).json() as any;
const browser = await Browser.launch();

async function publicServer(): Promise<string> {
  const release = join(temp, "release"), data = join(temp, "public"), VISITOR = "203.0.113.7";
  const built = Bun.spawnSync([process.execPath, "build", join(import.meta.dir, "..", "server", "room-public.ts"), "--target", "bun", "--outfile", join(release, "server", "server.js")]);
  assert.equal(built.exitCode, 0, built.stderr.toString());
  await buildRoomRelease(release);
  let process_: Bun.Subprocess<"ignore", "pipe", "inherit"> | null = null, port = 0;
  const up = async (revision: string) => {
    const p = Bun.spawn([process.execPath, join(release, "server", "server.js"), "--mode", "local", "--revision", revision, "--port", String(port), "--data", data], { stdin: "ignore", stdout: "pipe", stderr: "inherit", env: { ...process.env, SYNERGON_DEMO_CONTENT: "off" } });
    let told = ""; const reader = p.stdout.getReader();
    while (!/"listening":\d+/.test(told)) { const { value, done } = await reader.read(); if (done) throw new Error("the public server did not start: " + told); told += new TextDecoder().decode(value); }
    reader.releaseLock(); port = Number(/"listening":(\d+)/.exec(told)![1]); process_ = p;
  };
  await up("one");
  /** what the page asked of the API, and each stream it opened: its query, the answer, when */
  const calls: string[] = [], opened: { query: string; status: number; at: number }[] = []; let ended = 0;
  const site = Bun.serve({ port: 0, hostname: "127.0.0.1", reusePort: false, idleTimeout: 0, async fetch(req) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith("/api/")) { const f = join(release, /^\/(workspaces\/.*)?$/.test(u.pathname) ? "index.html" : u.pathname); return existsSync(f) ? new Response(Bun.file(f)) : new Response("Not found", { status: 404 }); }
    const live = u.pathname.endsWith("/live"), body = req.method === "POST" ? await req.text() : undefined;
    if (u.pathname.endsWith("/command")) calls.push(JSON.parse(body!).id);
    const headers = new Headers(req.headers); headers.set("host", "127.0.0.1:" + port); headers.set("x-forwarded-for", VISITOR); if (headers.get("origin")) headers.set("origin", "http://127.0.0.1:" + port);
    if (live) headers.set("accept-encoding", "identity");      // the whole scene in each event: 512 KB in about forty edits
    const r = await fetch("http://127.0.0.1:" + port + u.pathname + u.search, { method: req.method, headers, body, signal: req.signal, decompress: false } as RequestInit).catch(() => null);
    if (live) opened.push({ query: u.search, status: r?.status ?? 502, at: Date.now() });
    if (!r) return new Response("bad gateway", { status: 502 });
    if (!live || !r.ok) return new Response(r.body, { status: r.status, headers: r.headers });
    const text = new TextDecoder(); let tail = "";
    return new Response(passOn(r.body!, bytes => { tail = (tail + text.decode(bytes, { stream: true })).slice(-400); if (tail.includes("event: end")) { ended ||= Date.now(); tail = ""; } return bytes; }), { status: 200, headers: r.headers });
  } });
  const others = new AbortController();
  try {
    let from = 0;      // every edit from an address of its own: the limits per visitor are not what is tested
    const send = async (path: string, body: unknown) => { from++; return await (await fetch("http://127.0.0.1:" + port + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", "x-forwarded-for": `10.1.${from}.1` }, body: JSON.stringify(body) })).json() as any; };
    const { scene } = await send("/api/projects/command", { id: "demo.open", args: {} }), path = "/api/scenes/" + scene;
    const state = await (await fetch("http://127.0.0.1:" + port + path + "/state")).json() as any, item = state.instances.find((i: any) => i.id === "display-a");
    let n = 0; const move = async () => { const r = await send(path + "/command", { id: "instances.move", args: { instance: item.id, x: item.x - .001 * ++n } }); assert(r.ok, JSON.stringify(r)); return r.version as number; };
    // in the plan: this is about the stream, not the picture
    const page = await browser.page("http://127.0.0.1:" + site.port + "/workspaces/" + scene + "#" + new URLSearchParams({ view: JSON.stringify({ mode: "plan", selected: null, member: null }) })); await page.viewport(1200, 800);
    const revision = (v: number, ms = 20_000) => page.waitFor(`document.querySelector('.rm-version')?.textContent === 'Revision ${v}'`, "revision " + v + " on the public server", ms);
    const undoOff = () => page.evaluate("document.querySelector('[title=\"Undo latest change\"]').disabled") as Promise<boolean>;
    const live = () => page.waitFor("document.querySelector('.rm-live')?.textContent === 'Live'", "Live on the public server", 40_000);
    await live(); await revision(await move()); assert.equal(await undoOff(), false);
    // the visitor's other places are taken: a reconnect that did not free the page's own would be refused
    for (let i = 1; i < LIMITS.streamsPerVisitor; i++) { const r = await fetch("http://127.0.0.1:" + port + path + "/live", { headers: { "x-forwarded-for": VISITOR, "accept-encoding": "gzip" }, signal: others.signal, decompress: false } as RequestInit); assert.equal(r.status, 200); void r.body!.pipeTo(new WritableStream(), { signal: others.signal }).catch(() => {}); }
    const refused = await fetch("http://127.0.0.1:" + port + path + "/live", { headers: { "x-forwarded-for": VISITOR } }); assert.equal(refused.status, 429, "all places of the visitor are taken");
    let last = 0, edits = 0; while (!ended && edits < 80) { last = await move(); edits++; await Bun.sleep(25); }
    assert(ended, "the stream was not ended at its budget after " + edits + " edits");
    last = await move(); await revision(last); await live();
    assert.equal(opened.length, 2, "streams opened: " + JSON.stringify(opened));
    assert.match(opened[1]!.query, /^\?resume=[0-9a-f]{24}$/); assert.equal(opened[1]!.status, 200, "the reconnect at the budget");
    const gap = opened[1]!.at - ended; assert(gap < 900, "the page came back " + gap + " ms after the end event");
    assert(!calls.includes("state"), "the page asked what can be undone, though the events say it: " + calls.join());
    // the server stopped and started on its port; the token is not used again
    others.abort(); process_!.kill("SIGTERM"); await process_!.exited; await page.waitFor("document.querySelector('.rm-live')?.textContent === 'Reconnecting'", "Reconnecting on the public server");
    await up("two"); const missed = await move(); await revision(missed, 40_000); await live();
    // it came back to another release: the page is told, not reloaded under its reader's eyes; a hidden one would reload itself
    await page.evaluate("window.before = true"); const reload = "[...document.querySelectorAll('.rm-notice:not([hidden]) button')].find(b => b.textContent === 'Reload this page')";
    await page.waitFor(reload, "the offer to reload after a new release", 5000); assert.equal(await page.evaluate("window.before"), true);
    await page.evaluate(reload + ".click()"); await page.waitFor("window.before === undefined && document.querySelector('.rm-live')?.textContent === 'Live'", "the page loaded again", 40_000); await revision(missed);
    assert.equal(await page.evaluate("!!" + reload), false, "the new page is of the new release");
    assert.deepEqual(opened.slice(2).map(o => o.query).filter(Boolean), [], "a resume token was sent twice");
    // a scene whose revision is not 0 and which has nothing to undo: known from the first event, at the page's own revision
    await send("/api/projects/command", { id: "demo.open", args: { scene } }); await revision(missed + 1); assert.equal(await undoOff(), true, "Undo after the demo was reset");
    calls.length = 0; await page.call("Page.reload"); await live(); await revision(missed + 1); await page.waitFor("document.querySelector('[title=\"Undo latest change\"]').disabled", "Undo not offered from the first event", 5000);
    assert.deepEqual(calls.filter(c => c === "state"), [], "a page that opens asks what can be undone");
    assert.deepEqual(page.errors.filter(e => !/favicon|ERR_|net::|502|Failed to load resource/i.test(e)).slice(0, 3), [], "the page logged errors or warnings on the public server");
    await page.close();
    return `on the public server a stream ended at its budget after ${edits} edits came back in ${gap} ms with its token while the visitor's other ${LIMITS.streamsPerVisitor - 1} places were taken, and again after a restart`;
  } finally { others.abort(); site.stop(true); (process_ as Bun.Subprocess | null)?.kill("SIGKILL"); }
}
try {
  const workspace = ((await (await fetch(service.url.origin + "/api/workspaces")).json()) as any).workspaces[0].id;
  const scene = ((await (await fetch(service.url.origin + "/api/workspaces/" + workspace)).json()) as any).projects[0].scenes[0].id, api = "/api/scenes/" + scene;
  const state = async () => (await (await fetch(service!.url.origin + api + "/state")).json()) as any;
  const edit = async (id: string, args: object) => { const r = await post(api + "/command", { id, args }); assert(r.ok, JSON.stringify(r)); return r.version as number; };
  // a release that nothing in the scene uses, not known to the page when it opens
  const used = new Set((await state()).instances.map((i: any) => i.release));
  hidden = ((await (await fetch(service.url.origin + "/api/catalog")).json()) as any).releases.find((r: any) => !r.retained && !r.layer && !used.has(r.id) && r.kind === "display").id;
  const page = await browser.page(site + "/workspaces/" + scene); await page.viewport(1280, 860);
  const revision = (v: number, ms = 20_000) => page.waitFor(`document.querySelector('.rm-version')?.textContent === 'Revision ${v}'`, "revision " + v, ms);
  const says = (text: string, ms = 20_000) => page.waitFor(`document.querySelector('.rm-live')?.textContent === '${text}'`, text, ms);
  const undo = () => page.evaluate("document.querySelector('[title=\"Undo latest change\"]').disabled") as Promise<boolean>;
  await says("Live", 60_000);
  const shown = (id: string) => page.waitFor(`document.querySelector('.rv-orbit')?.dataset.objects?.split(' ').includes('${id}') && document.querySelector('.rv-stage').dataset.look === 'full'`, id + " drawn", 60_000);
  await shown("display-a");
  const item = (await state()).instances.find((i: any) => i.id === "display-a");
  await revision(await edit("instances.move", { instance: "display-a", x: item.x + .1 }));
  await page.waitFor("!document.querySelector('[title=\"Undo latest change\"]').disabled", "Undo offered");

  // the server stops; the web server answers 502; somebody edits while the page is cut off
  const old = service; service = null; old.close();
  await says("Reconnecting");
  const stopped = Date.now();
  while (down < 2) { assert(Date.now() - stopped < 15_000, "the page did not try again: " + down + " tries"); await Bun.sleep(50); }
  service = await start();
  const missed = await edit("instances.move", { instance: "display-a", x: item.x + .2 }), back = Date.now();
  await revision(missed, 32_000);
  const took = (Date.now() - back) / 1000;
  await says("Live");
  assert.equal(await page.evaluate("document.querySelector('.rm-drawing').dataset.resyncs"), "1");
  // ... and the stream carries the next edit, which places an asset of a release the page has never heard of
  hidden = "";
  const release = ((await (await fetch(service.url.origin + "/api/catalog")).json()) as any).releases.find((r: any) => !r.retained && !r.layer && !used.has(r.id) && r.kind === "display").id;
  await revision(await edit("instances.add", { instance: "newer", label: "Newer display", release, x: 1, y: 1 }));
  await shown("newer");
  assert.match(await page.evaluate("document.querySelector('.rm-object-list').innerText"), /Newer display/);

  // the events say whether something can be undone; nothing is asked for it (the stream is opened anew for it)
  undoable = false;
  const second = service; service = null; second.close(); await says("Reconnecting"); service = await start();
  await says("Live", 32_000);
  asked.length = 0;
  let v = await edit("instances.move", { instance: "display-a", x: item.x + .3 }); await revision(v);
  assert.equal(await undo(), true, "undoable false: Undo is not offered");
  undoable = true;
  v = await edit("instances.move", { instance: "display-a", x: item.x + .4 }); await revision(v);
  assert.equal(await undo(), false, "undoable true: Undo is offered");
  // the page's own edit: one command, its scene comes over the stream
  await page.evaluate("document.querySelector('[title=\"Undo latest change\"]').click()"); await revision(v + 1);
  await Bun.sleep(700);
  assert.deepEqual(asked.filter(a => !/seen|health/.test(a)), ["POST command undo"], "no request besides the edit itself");

  assert.deepEqual(page.errors.filter(e => !/favicon|ERR_|net::|502|Failed to load resource/i.test(e)).slice(0, 3), [], "the page logged errors or warnings");
  await page.close();
  const said = await publicServer();
  console.log(`an open scene page comes back after a server restart: ${down} tries answered 502, the missed edit shown ${took.toFixed(1)} s after the server was back, the next edits live, an asset of a newer release drawn; Undo follows the events, without a request; ${said}`);
} finally {
  await browser.close(); service?.close(); proxy.stop(true); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
