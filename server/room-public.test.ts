// The public server as it is released (server/room-public.ts, bundled), on a real library: its limits through every door, the
// library's files, the live channel's budget and the place it frees, damaged files, the port and the data folder.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cpSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DEMO_WORKSPACE } from "./project-store.ts";
import { LIMITS } from "./limits.ts";
import { releaseInventory } from "./room-installed.ts";
import { assetRoles, loadRoomLibrary } from "./room-library.ts";
import { releaseLibrary } from "./room-public-library.ts";

const root = mkdtempSync(join(tmpdir(), "synergon-public-")), release = join(root, "release"), running: Bun.Subprocess[] = [];
type Pin = { id: string; digest: string };
let pins: Pin[] = [], people = "";   // people: the digest the person packages are served under
/** Where a file of an edition is served, below /api/library/. */
const address = (digest: string, name: string) => name.startsWith("manikin/") && !name.startsWith("manikin/params/") ? people + "/" + name.slice(8) : digest + "/" + name;
beforeAll(async () => {
  mkdirSync(join(release, "server"), { recursive: true });
  const built = Bun.spawnSync([process.execPath, "build", join(import.meta.dir, "room-public.ts"), "--target", "bun", "--outfile", join(release, "server", "server.js")]);
  expect(built.exitCode).toBe(0);
  const { catalog, onDisk, shipped } = await loadRoomLibrary(join(root, "library", "build"));
  for (const [name, bytes] of onDisk()) { const path = join(releaseLibrary(release), name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); }
  pins = catalog.releases.map(({ id, digest }) => ({ id, digest }));
  people = catalog.releases.find(r => r.people)!.peopleUrl!.split("/")[2]!;
  writeFileSync(join(release, "server", "room-catalog.json"), JSON.stringify(pins));
  writeFileSync(join(release, "server", "room-roles.json"), JSON.stringify(assetRoles()));
  writeFileSync(join(release, "server", "room-releases.json"), JSON.stringify(shipped));
  mkdirSync(join(release, "server", "standards"));
  cpSync(join(import.meta.dir, "..", "wiki", "85-standards", "checks"), join(release, "server", "standards", "checks"), { recursive: true });
}, 120_000);
afterAll(async () => { for (const p of running) p.kill("SIGKILL"); await Promise.all(running.map(p => p.exited)); rmSync(root, { recursive: true, force: true }); });

async function start(data: string, o: { port?: number; from?: string } = {}) {
  const p = Bun.spawn([process.execPath, join(o.from ?? release, "server", "server.js"), "--mode", "local", "--port", String(o.port ?? 0), "--data", data],
    { env: process.env, stdout: "pipe", stderr: "pipe" });
  running.push(p);
  let said = "", port = 0; const reader = p.stdout.getReader();
  while (!port) { const { value, done } = await reader.read(); if (done) break; said += new TextDecoder().decode(value); port = Number(/"listening":(\d+)/.exec(said)?.[1] ?? 0); }
  const base = "http://127.0.0.1:" + port + "/api/";
  const answer = async (r: Response) => ({ status: r.status, body: await r.json() as any });
  return { p, port, base,
    get: async (path: string, ip = "203.0.113.9") => answer(await fetch(base + path, { headers: { "x-forwarded-for": ip } })),
    post: async (path: string, body: unknown, ip = "203.0.113.9") => answer(await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", "x-forwarded-for": ip }, body: JSON.stringify(body) })),
    errors: () => new Response(p.stderr).text(),
    stop: async () => { p.kill(); await p.exited; } };
}
// Tests marked concurrent wait more than they work: each has its own server, data folder and senders.
type Server = Awaited<ReturnType<typeof start>>;
/** A new sender each time, so that the limits per visitor and block are not what is tested. */
let sender = 0;
const ip = () => { sender++; return "10." + (sender >> 8 & 255) + "." + (sender & 255) + ".1"; };
const project = (s: Server, id: string, args: object = {}, who = ip()) => s.post("projects/command", { id, args }, who);
const rpc = (s: Server, path: string, name: string, args: object = {}, who = ip(), id: unknown = 1) => s.post(path, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, who);
const newDemo = async (s: Server) => (await project(s, "demo.open")).body.scene as string;
const data = (name: string) => join(root, "data-" + name);

describe("limits through every door", () => {
  test.concurrent("one visitor makes ten workspaces an hour, by command and MCP together; the hidden demo workspace takes no project", async () => {
    const s = await start(data("create")), who = "198.51.100.1";
    let made = 0, last: any;
    for (let n = 0; n < 16; n++, await Bun.sleep(110)) {
      if (n % 2) { const r = await project(s, "workspace.create", {}, who); if (r.status === 200) made++; else last = r; }
      // the JSON-RPC message's own id must not be taken for a command's name
      else { const r = await rpc(s, "projects/mcp", "workspace_create", {}, who, n % 4 ? "project.list" : n); if (!r.body.result.isError) made++; else expect(r.body.result.structuredContent.error.code).toBe("rate_limited"); }
    }
    expect(made).toBe(LIMITS.workspacesPerHourPerVisitor);
    expect([last.status, last.body.error.code]).toEqual([429, "rate_limited"]);
    for (const [tool, args] of [["demo_open", {}], ["project_create", {}], ["project_scene", { project: (await s.get("projects")).body.projects[0].id }]] as const) {
      expect((await rpc(s, "projects/mcp", tool, args, who)).body.result.structuredContent.error.code).toBe("rate_limited");
      await Bun.sleep(110);
    }
    // a refused name costs nothing of the allowance
    const other = "198.51.101.1";
    expect((await project(s, "workspace.create", { name: "" }, other)).status).toBeGreaterThanOrEqual(400);
    const scene = await newDemo(s), own = (await project(s, "project.open", { scene })).body.id;
    expect((await project(s, "project.create", { workspace: DEMO_WORKSPACE, name: "Mine" })).status).toBe(403);
    expect((await rpc(s, "projects/mcp", "project_create", { workspace: DEMO_WORKSPACE })).body.result.structuredContent.error.code).toBe("not_here");
    expect((await project(s, "project.scene", { project: own })).status).toBe(403);
    expect((await project(s, "workspace.rename", { workspace: DEMO_WORKSPACE, name: "Taken" })).status).toBe(403);
    expect((await project(s, "demo.open", { scene })).body).toEqual({ scene, reset: true });
    await s.stop();
  }, 60_000);

  test.concurrent("what only reads is charged as a read: 60 edits a minute stay, whatever the open viewers ask", async () => {
    const s = await start(data("reads")), scene = await newDemo(s), who = "198.51.102.1", path = "scenes/" + scene + "/command";
    const statuses: number[] = [], reads: number[] = [];
    for (let n = 0; n < 62; n++, await Bun.sleep(110)) {
      statuses.push((await s.post(path, { id: "instances.move", args: { instance: "desk-a", x: 3 + n / 1000 } }, who)).status);
      // three viewers of the release before, each asking for `state` after the change
      if (n < 60) for (const id of ["state", "state", "content.list"]) reads.push((await s.post(path, { id, args: {} }, who)).status);
    }
    expect(statuses.slice(0, 60).every(x => x === 200)).toBe(true);
    expect(statuses.slice(60)).toEqual([429, 429]);
    expect(reads.every(x => x === 200)).toBe(true);
    for (const [id, args] of [["discover", {}], ["layer.list", {}], ["measure.distance", { from: { instance: "desk-a", member: "floor" }, to: { instance: "desk-b", member: "floor" } }], ["assessment.check", { viewer: "station-b" }], ["history.list", {}]] as const)
      expect([id, (await s.post(path, { id, args }, who)).status]).toEqual([id, 200]);
    for (const method of ["initialize", "tools/list", "ping"]) expect((await s.post("scenes/" + scene + "/mcp", { jsonrpc: "2.0", id: 1, method, params: {} }, who)).status).toBe(200);
    expect((await rpc(s, "scenes/" + scene + "/mcp", "state", {}, who)).status).toBe(200);
    expect((await rpc(s, "scenes/" + scene + "/mcp", "undo", {}, who)).status).toBe(429);
    expect((await project(s, "scene.rename", { scene, name: "Other" }, who)).status).toBe(429);
    // and the reads have an end of their own
    const more: number[] = [];
    for (let n = 0; n < LIMITS.postReadsPerMinutePerVisitor - 150; n++, await Bun.sleep(20)) more.push((await s.post(path, { id: "history.list", args: {} }, who)).status);
    expect(more).toContain(429);
    expect((await s.post(path, { id: "history.list", args: {} }, "198.51.103.1")).status).toBe(200);
    await s.stop();
  }, 60_000);
});

describe("the live channel", () => {
  const open = async (s: Server, scene: string, who: string, o: { resume?: string; last?: string; encoding?: string } = {}) => {
    const stop = new AbortController(), r = await fetch(s.base + "scenes/" + scene + "/live" + (o.resume ? "?resume=" + o.resume : ""), { signal: stop.signal,
      headers: { "x-forwarded-for": who, "accept-encoding": o.encoding ?? "identity", ...(o.last ? { "last-event-id": o.last } : {}) } });
    const v = { status: r.status, text: "", ended: false, encoding: r.headers.get("content-encoding"), close: () => stop.abort() };
    if (r.ok) void (async () => { const reader = r.body!.getReader(), d = new TextDecoder(); try { for (;;) { const { value, done } = await reader.read(); if (done) break; v.text += d.decode(value, { stream: true }); } } catch { /* closed here */ } v.ended = true; })();
    return v;
  };
  const until = async (what: () => boolean | Promise<boolean>, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await Bun.sleep(10)) if (await what()) return true; return false; };
  /** Edits whose scene gets larger each time, so that a plain stream reaches its budget soon. */
  const heavy = async (s: Server, scene: string, edits: number) => {
    for (let n = 0; n < edits; n++, await Bun.sleep(25)) {
      const paths = Object.fromEntries(Array.from({ length: 10 }, (_, p) => ["H" + p, { kind: "tray", points: Array.from({ length: 60 }, (_, k) => [1 + (k * 7 + n) % 50 / 10.1, 1 + (k * 13 + p) % 40 / 10.1, -0.2]), section: [0.3, 0.06], carries: ["data"] }]));
      expect((await s.post("scenes/" + scene + "/command", { id: "layer.set", args: { paths } }, ip())).body.ok).toBe(true);
    }
  };
  test.concurrent("a stream ends after its budget; the token of its last event frees its place at once, by address or by Last-Event-ID, once", async () => {
    const s = await start(data("token")), scene = await newDemo(s), who = "198.51.104.1";
    const all = await Promise.all(Array.from({ length: LIMITS.streamsPerVisitor }, () => open(s, scene, who)));
    expect(all.every(v => v.status === 200)).toBe(true);
    expect((await open(s, scene, who)).status).toBe(429);
    await heavy(s, scene, 16);
    expect(await until(() => all.every(v => v.ended))).toBe(true);
    const tokens = all.map(v => /\n\nid: (end\.([0-9a-f]{24}))\nevent: end\ndata: \{"resume":"\2"\}\n\n$/.exec(v.text)!);
    expect(tokens.every(Boolean)).toBe(true);
    expect(new Set(tokens.map(t => t[2])).size).toBe(all.length);
    // the server ended them, so their bytes may still wait somewhere: without the token every place stays taken
    expect((await open(s, scene, who)).status).toBe(429);
    expect((await open(s, scene, who, { resume: "0".repeat(24) })).status).toBe(429);
    const again = await open(s, scene, who, { resume: tokens[0]![2] });
    expect(again.status).toBe(200);
    expect((await open(s, scene, who, { resume: tokens[0]![2] })).status).toBe(429);
    expect((await open(s, scene, who, { last: tokens[1]![1] })).status).toBe(200);     // what a browser's own reconnect sends
    expect((await open(s, scene, who, { last: "12" })).status).toBe(429);              // a scene version is no token
    // a client that goes away while its stream is open frees its place by itself
    again.close();
    expect(await until(async () => { const v = await open(s, scene, who); return v.status === 200; })).toBe(true);
    await s.stop();
  }, 60_000);
  test.concurrent("compressed, the same changes are a small part of the budget, and every viewer ends with the same scene", async () => {
    const s = await start(data("gzip")), scene = await newDemo(s), zipped = await open(s, scene, "198.51.105.1", { encoding: "gzip" }), plain = await open(s, scene, "198.51.105.2");
    expect([zipped.encoding, plain.encoding]).toEqual(["gzip", null]);
    for (let n = 0; n < 60; n++, await Bun.sleep(25)) await s.post("scenes/" + scene + "/command", { id: "instances.move", args: { instance: "desk-a", x: 3 + n / 100 } }, ip());
    expect(await until(() => plain.ended)).toBe(true);
    expect(zipped.ended).toBe(false);
    const snapshots = zipped.text.split("event: snapshot\ndata: ").slice(1).map(t => JSON.parse(t.split("\n\n")[0]!));
    expect(snapshots.map(x => x.version)).toEqual(Array.from({ length: 61 }, (_, n) => n));
    expect(snapshots.map(x => x.undoable)).toEqual([false, ...Array.from({ length: 60 }, () => true)]);
    expect(snapshots.at(-1)).toEqual({ ...(await s.get("scenes/" + scene + "/state")).body, undoable: true });
    expect(zipped.text.startsWith("retry: " + LIMITS.retryMs + "\nevent: viewer\n")).toBe(true);
    // stopping: the last words send the browser's own reconnect away until the next server is up
    await s.stop();
    expect(await until(() => zipped.ended)).toBe(true);
    expect(zipped.text.endsWith(": restarting\nretry: " + LIMITS.restartRetryMs + "\n\n")).toBe(true);
  }, 60_000);
});

describe("the library's files", () => {
  const filesOf = (pin: Pin) => JSON.parse(readFileSync(join(releaseLibrary(release), pin.digest, "inventory.json"), "utf8")).map((f: { path: string }) => address(pin.digest, f.path)) as string[];
  const ask = async (s: Server, paths: string[], who: string, encoding = "zstd") => {
    const statuses: number[] = [];
    for (let n = 0; n < paths.length; n += 32) statuses.push(...await Promise.all(paths.slice(n, n + 32).map(async p => {
      const r = await fetch(s.base + "library/" + p, { headers: { "x-forwarded-for": who, "accept-encoding": encoding }, decompress: false } as RequestInit);
      await r.arrayBuffer();
      return r.status;
    })));
    return statuses;
  };
  test.concurrent("four tabs that open every file of the demo at once pass; a scripted mass download is stopped, and only for its sender", async () => {
    const s = await start(data("files")), demo = pins.flatMap(filesOf), who = "198.51.106.1";
    expect(demo.length).toBeGreaterThan(200);   // more than the about 120 a page asks for
    const tabs = await Promise.all([0, 1, 2, 3].map(() => ask(s, demo, who)));
    expect(new Set(tabs.flat())).toEqual(new Set([200]));
    const greedy = "198.51.107.1", statuses: number[] = [];
    for (let round = 0; round * demo.length < LIMITS.libraryFilesPerMinutePerVisitor * 1.2; round++) statuses.push(...await ask(s, demo, greedy));
    expect(statuses.filter(x => x === 200).length).toBe(LIMITS.libraryFilesPerMinutePerVisitor);
    expect(statuses.at(-1)).toBe(429);
    const refused = await fetch(s.base + "library/" + demo[0], { headers: { "x-forwarded-for": greedy } });
    expect(refused.headers.get("retry-after")).toBe("30");
    expect(refused.headers.get("cache-control")).toBe("no-store");   // the files are immutable for a year; a refusal must not be
    expect(new Set(await ask(s, demo.slice(0, 64), "198.51.108.1"))).toEqual(new Set([200]));
    await s.stop();
  }, 60_000);
  test("opening many editions again and again leaves the server's memory bounded", async () => {
    const dir = data("editions"); let s = await start(dir); await s.stop();
    const rig = pins.find(p => p.id.startsWith("rig-b@"))!, from = join(releaseLibrary(release), rig.digest), archive = join(dir, "rooms", "public-library-v1"), editions = [rig];
    const names = JSON.parse(readFileSync(join(from, "inventory.json"), "utf8")).map((f: { path: string }) => f.path) as string[];
    for (let k = 1; k <= 5; k++) {
      // a rebuilt rig as the archive has many of: one changed description, the same person files
      const payload = new Map(names.map(n => [n, readFileSync(join(from, n))]));
      payload.set("manifest.json", Buffer.concat([payload.get("manifest.json")!, Buffer.from("\n".repeat(k))]));
      const { bytes, digest } = releaseInventory(payload), id = "rig-b@1#" + digest;
      for (const n of names) { const path = join(archive, digest, n); mkdirSync(dirname(path), { recursive: true }); if (n === "manifest.json") writeFileSync(path, payload.get(n)!); else linkSync(join(from, n), path); }
      writeFileSync(join(archive, digest, "inventory.json"), bytes);
      writeFileSync(join(archive, "pins", createHash("sha256").update(id).digest("hex") + ".json"), JSON.stringify({ id, digest }));
      editions.push({ id, digest });
    }
    s = await start(dir);
    const resident = () => Number(Bun.spawnSync(["ps", "-o", "rss=", "-p", String(s.p.pid)]).stdout.toString()) / 1024;
    const round = async () => { for (const e of editions) for (const encoding of ["zstd", "gzip"]) expect(new Set(await ask(s, names.map(n => address(e.digest, n)), ip(), encoding))).toEqual(new Set([200])); };
    await round();
    const first = resident();
    await round(); await round();
    // the release before grew by about 45 MB with every edition (204 to 490 MB, data review S5)
    expect(resident() - first).toBeLessThan(60);
    await s.stop();
  }, 120_000);
});

describe("damaged and newer files", () => {
  const pinFile = (id: string) => createHash("sha256").update(id).digest("hex") + ".json";
  const clean = data("clean"), dir = data("harm"), archive = join(dir, "rooms", "public-library-v1"), projects = join(dir, "rooms", "projects");
  let mine: { workspace: string; scene: string }, second = "";
  beforeAll(async () => {
    const s = await start(clean);
    mine = (await project(s, "workspace.create", { template: "demo", name: "Mine" })).body;
    second = (await project(s, "project.scene", { project: (await s.get("workspaces/" + mine.workspace)).body.projects[0].id, name: "Second" })).body.scene;
    await s.stop();
  }, 60_000);
  const under = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? under(join(d, e.name)) : [join(d, e.name)]);
  const sceneFile = () => under(projects).find(f => f.includes("scenes/" + mine.scene))!;
  /** An edition that was published once and is no longer shipped: only the archive has it. */
  const retained = (id: string, files: Record<string, Buffer>) => {
    const payload = new Map(Object.entries(files)), inv = releaseInventory(payload), pin = id + "#" + inv.digest, folder = join(archive, inv.digest);
    mkdirSync(folder, { recursive: true });
    for (const [n, b] of payload) writeFileSync(join(folder, n), b);
    writeFileSync(join(folder, "inventory.json"), inv.bytes); writeFileSync(join(archive, "pins", pinFile(pin)), JSON.stringify({ id: pin, digest: inv.digest }));
    return folder;
  };
  const box = () => { const p = pins.find(p => p.id.startsWith("floor-box@"))!, at = join(releaseLibrary(release), p.digest);
    return { "model.glb": readFileSync(join(at, "model.glb")), "manifest.json": Buffer.concat([readFileSync(join(at, "manifest.json")), Buffer.from("\n")]) }; };
  const flip = (file: string) => { const b = readFileSync(file); b[b.length >> 1]! ^= 1; writeFileSync(file, b); };
  // the public site says of the store only whether something could not be read (yes or no); of the library, how many editions
  const none = { library: { editions: 0, receipts: 0 }, store: { projects: false, scenes: false, workspaces: false, embedded: false }, repaired: 0 };
  const cases: [string, () => void, { library?: object; store?: object; repaired?: number; scene?: number; scenes?: number }][] = [
    ["nothing wrong", () => { retained("floor-box@1", box()); }, {}],
    ["one flipped byte in an edition nobody uses", () => flip(join(retained("floor-box@1", box()), "model.glb")), { library: { editions: 1 } }],
    ["a power cut in an old install: an empty file", () => truncateSync(join(retained("floor-box@1", box()), "model.glb"), 0), { library: { editions: 1 } }],
    ["an edition of a newer kind", () => { retained("people@1", { "manifest.json": Buffer.from('{"schema":"synergon-people/1","asset":"people"}') }); }, { library: { editions: 1 } }],
    ["an empty receipt of an edition no longer shipped", () => { retained("floor-box@1", box()); for (const f of readdirSync(join(archive, "pins"))) if (!pins.some(p => pinFile(p.id) === f)) truncateSync(join(archive, "pins", f), 0); }, { library: { receipts: 1 } }],
    ["a flipped byte and an empty receipt of editions this release ships: put right from the release", () => { const [a, b] = pins; flip(join(archive, a!.digest, "model.glb")); truncateSync(join(archive, "pins", pinFile(b!.id)), 0); }, { repaired: 2 }],
    ["an empty scene file", () => truncateSync(sceneFile(), 0), { store: { scenes: true }, scene: 422, scenes: 1 }],
    ["a scene of a newer format", () => { const f = sceneFile(), d = JSON.parse(readFileSync(f, "utf8")); d.record.scene.schema = "synergon-room/3"; writeFileSync(f, JSON.stringify(d)); }, { store: { scenes: true }, scene: 422, scenes: 1 }],
    ["one project's empty project.json", () => truncateSync(under(projects).find(f => f.endsWith("project.json") && f.includes("My project"))!, 0), { store: { projects: true }, scene: 404, scenes: -1 }],
    ["an empty workspaces.json", () => truncateSync(join(projects, "workspaces.json"), 0), { store: { workspaces: true } }],
  ];
  for (const [what, harm, expected] of cases) test(what, async () => {
    rmSync(dir, { recursive: true, force: true }); cpSync(clean, dir, { recursive: true }); harm();
    const s = await start(dir);
    try {
      expect(s.port).toBeGreaterThan(0);
      let health: any; for (const t = Date.now(); Date.now() - t < 5000; await Bun.sleep(20)) { health = (await s.get("health")).body; if (health.store.selfCheck?.done) break; }
      expect(health.ok).toBe(true);
      const { library, store } = health;
      expect({ library: library.skipped, store: store.skipped, repaired: library.repaired }).toEqual({ library: { ...none.library, ...expected.library }, store: { ...none.store, ...expected.store }, repaired: expected.repaired ?? 0 });
      // what could not be read is public, how much the site holds is not
      expect(Object.keys(store).sort()).toEqual(["conversion", "selfCheck", "skipped"]);
      expect(store.conversion).toEqual({ marker: false, copyChecked: false, copy: false });   // before the first round: not even how many name no releases
      expect(Object.keys(store.selfCheck).sort()).toEqual(["done", "missingEdition", "readOnly", "round", "unreadable"]);
      expect(store.selfCheck.done).toBe(true);
      expect([typeof store.selfCheck.unreadable, typeof store.selfCheck.missingEdition, typeof store.selfCheck.readOnly]).toEqual(["boolean", "boolean", "boolean"]);
      expect(store.selfCheck.unreadable).toBe(expected.store !== undefined && "scenes" in expected.store);
      expect((await s.get("scenes/" + mine.scene + "/state")).status).toBe(expected.scene ?? 200);
      if (what === "an empty scene file") expect(statSync(sceneFile()).size).toBe(0);   // left as it is, for whoever repairs it
      // the neighbour, the menu and everyone else go on
      if (expected.scenes !== -1) {
        expect((await s.get("scenes/" + second + "/state")).status).toBe(200);
        const tree = (await s.get("workspaces/" + mine.workspace)).body;
        expect(tree.projects[0].scenes.map((x: { name: string }) => x.name)).toEqual(expected.scenes === 1 ? ["Second"] : ["Control room", "Second"]);
      }
      const fresh = await project(s, "workspace.create", { template: "demo" });
      expect(fresh.status).toBe(200);
      expect((await s.get("scenes/" + fresh.body.scene + "/state")).status).toBe(200);
      if (what.includes("workspaces.json")) {
        // the list is written again with what is known, and the damaged one kept beside it
        expect((await s.get("workspaces/" + mine.workspace)).status).toBe(200);
        expect(readdirSync(projects).some(f => f.startsWith("workspaces.json.damaged-"))).toBe(true);
        expect((await s.get("health")).body.store.skipped.workspaces).toBe(false);
      }
      if (expected.repaired) for (const p of pins) expect(createHash("sha256").update(readFileSync(join(archive, p.digest, "model.glb"))).digest("hex")).toBe(createHash("sha256").update(readFileSync(join(releaseLibrary(release), p.digest, "model.glb"))).digest("hex"));
    } finally { await s.stop(); }
  }, 30_000);
});

describe("one server", () => {
  test.concurrent("a second server on the same port, or on the same data folder, is refused; after a kill -9 the next one starts", async () => {
    const dir = data("one"), s = await start(dir);
    const samePort = await start(data("other"), { port: s.port });
    expect(samePort.port).toBe(0);
    expect(await samePort.p.exited).not.toBe(0);
    expect(await samePort.errors()).toContain("EADDRINUSE");
    const sameFolder = await start(dir);
    expect(await sameFolder.p.exited).toBe(3);
    expect(await sameFolder.errors()).toContain("Another Synergon server (process " + s.p.pid + ") uses the data folder");
    s.p.kill("SIGKILL"); await s.p.exited;
    const next = await start(dir);
    expect((await next.get("health")).body.ok).toBe(true);
    await next.stop();
  }, 60_000);
});
