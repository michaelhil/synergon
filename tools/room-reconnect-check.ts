// An open scene page comes back by itself after the server restarted behind the web server (2026-12-02: it retried once, got
// the web server's 502 and stayed on "Reconnecting" for good, so every release stranded the open pages). In headless Chrome,
// through a stand-in for the web server: the server stops, the page says "Reconnecting"; another client edits while the page is
// cut off; the page shows that edit and the next one, without a reload. Also: a scene that holds an asset which the page's
// catalogue does not know yet (a newer release of the server) is shown with it; and `undoable` in the stream's events sets the
// Undo button without another request, while a server that does not send it is asked.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-reconnect-"));
const start = () => serveRoom({ port: 0, dataDir: temp, example: "small" });
let service: Awaited<ReturnType<typeof serveRoom>> | null = await start();
/** What the stand-in does: which release it hides from the catalogue, what it adds to the events, and what it saw. */
let hidden = "", undoable: unknown, down = 0;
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
  // each snapshot event with the `undoable` this check wants, or without one, as an older server sends it
  const text = new TextDecoder(), enc = new TextEncoder(); let rest = "";
  return new Response(r.body!.pipeThrough(new TransformStream({ transform(chunk, c) {
    const blocks = (rest + text.decode(chunk, { stream: true })).split("\n\n"); rest = blocks.pop()!;
    for (const block of blocks) c.enqueue(enc.encode(block.replace(/(event: snapshot\ndata: )(.*)/, (_, head, data) => head + JSON.stringify({ ...JSON.parse(data), undoable })) + "\n\n"));
  } })), { status: r.status, headers: out });
} });
const site = `http://127.0.0.1:${proxy.port}`;
const post = async (path: string, body: unknown) => (await fetch(service!.url.origin + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) })).json() as any;
const browser = await Browser.launch();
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
  const shown = (id: string) => page.waitFor(`document.querySelector('.rv-orbit')?.dataset.objects?.split(' ').includes('${id}')`, id + " drawn", 60_000);
  await shown("display-a");
  const item = (await state()).instances.find((i: any) => i.id === "display-a");
  await revision(await edit("instances.move", { instance: "display-a", x: item.x + .1 }));
  await page.waitFor("!document.querySelector('[title=\"Undo latest change\"]').disabled", "Undo offered");
  assert(asked.includes("POST command state"), "an older server is asked what can be undone");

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

  // a server whose events say whether something can be undone is not asked again (the stream is opened anew for it)
  undoable = [];
  const second = service; service = null; second.close(); await says("Reconnecting"); service = await start();
  await says("Live", 32_000);
  asked.length = 0;
  let v = await edit("instances.move", { instance: "display-a", x: item.x + .3 }); await revision(v);
  assert.equal(await undo(), true, "undoable []: Undo is not offered");
  undoable = [v];
  v = await edit("instances.move", { instance: "display-a", x: item.x + .4 }); await revision(v);
  assert.equal(await undo(), false, "undoable [version]: Undo is offered");
  // the page's own edit: one command, its scene comes over the stream
  await page.evaluate("document.querySelector('[title=\"Undo latest change\"]').click()"); await revision(v + 1);
  await Bun.sleep(700);
  assert.deepEqual(asked.filter(a => !/seen|health/.test(a)), ["POST command undo"], "no request besides the edit itself");

  assert.deepEqual(page.errors.filter(e => !/favicon|ERR_|net::|502|Failed to load resource/i.test(e)).slice(0, 3), [], "the page logged errors or warnings");
  console.log(`an open scene page comes back after a server restart: ${down} tries answered 502, the missed edit shown ${took.toFixed(1)} s after the server was back, the next edits live, an asset of a newer release drawn; Undo follows the events, without a request`);
} finally {
  await browser.close(); service?.close(); proxy.stop(true); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
