// The guards of the public server (server/room-public.ts and the scene API behind it), over real HTTP: what never reaches a
// command, what one sender, one network block and everyone together may do, the disk, a slow body, the switch of a release.
// Ported on 2026-12-02 from the tests of the single-station server, which were the only ones of these guards (audit T-07), before
// that server was deleted. room-public.test.ts has the others: the creation limit through every door, reads charged as reads,
// the stream's byte budget, the library's files, damaged files, the data folder.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blockKey, RateWindow, visitorKey } from "./http-guards.ts";
import type { Limits } from "./limits.ts";
import { cleanName, isId, NameError } from "./names.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "synergon-guards-"))), running: Bun.Subprocess[] = [];
afterAll(async () => { for (const p of running) p.kill("SIGKILL"); await Promise.all(running.map(p => p.exited)); rmSync(root, { recursive: true, force: true }); });
let made = 0;
/** A release folder without assets whose server has other limits: the real server, started by a file that changes them first. */
function release(limits: Partial<Limits> = {}, folder = join(root, "release-" + ++made)) {
  mkdirSync(join(folder, "server", "library"), { recursive: true });
  writeFileSync(join(folder, "server", "room-catalog.json"), "[]");
  writeFileSync(join(folder, "server", "room-roles.json"), "{}");
  writeFileSync(join(folder, "server", "room-releases.json"), "[]");
  writeFileSync(join(folder, "version.json"), JSON.stringify({ revision: folder.split("/").at(-1) }));
  writeFileSync(join(folder, "server", "server.js"), `import { LIMITS } from ${JSON.stringify(join(import.meta.dir, "limits.ts"))};
Object.assign(LIMITS, ${JSON.stringify({ diskMinFreeBytes: 0, diskMinFreeFraction: 0, ...limits })});
await import(${JSON.stringify(join(import.meta.dir, "room-public.ts"))});\n`);
  return folder;
}
async function start(limits: Partial<Limits> = {}, o: { script?: string; mode?: "local" | "deployed"; data?: string } = {}) {
  const script = o.script ?? join(release(limits), "server", "server.js"), data = o.data ?? join(root, "data-" + ++made);
  const p = Bun.spawn([process.execPath, script, "--mode", o.mode ?? "local", "--port", "0", "--data", data], { env: process.env, stdout: "pipe", stderr: "inherit" });
  running.push(p);
  let said = "", port = 0; const reader = p.stdout.getReader();
  const hear = async () => { const { value, done } = await reader.read(); if (!done) said += new TextDecoder().decode(value); return !done; };
  while (!port && await hear()) port = Number(/"listening":(\d+)/.exec(said)?.[1] ?? 0);
  const base = "http://127.0.0.1:" + port;
  const send = (path: string, body: unknown, ip = "203.0.113.9", headers: Record<string, string> = {}) => fetch(base + path, { method: "POST",
    headers: { "content-type": "application/json", "x-synergon": "1", "x-forwarded-for": ip, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const status = async (r: Promise<Response>) => { const a = await r; return [a.status, (await a.json().catch(() => null))?.error?.code]; };
  const scene = async () => (await (await send("/api/projects/command", { id: "workspace.create", args: {} }, "192.0.2.200")).json()).scene as string;
  return { p, port, base, send, status, scene, rest: async () => { while (await hear()); return said; }, stop: async () => { p.kill(); await p.exited; } };
}
type Server = Awaited<ReturnType<typeof start>>;
const edit = (s: Server, scene: string, ip: string, n = 0) => s.status(s.send("/api/scenes/" + scene + "/command", { id: "lighting.set", args: { ceiling: { intensity: 1 + n / 100 } } }, ip));

/** One live stream: opened, its status, and whether its text so far holds a pattern. */
async function stream(s: Server, scene: string, ip: string) {
  const ctl = new AbortController(), r = await fetch(s.base + "/api/scenes/" + scene + "/live", { headers: { "x-forwarded-for": ip, "accept-encoding": "identity" }, signal: ctl.signal });
  let text = "", ended = false;
  const code = r.ok ? undefined : (await r.json()).error.code as string;
  if (r.ok) void (async () => { try { const reader = r.body!.getReader(); for (;;) { const { done, value } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); } } catch { /* closed here */ } ended = true; })();
  return { status: r.status, code, has: async (pattern: RegExp) => { for (const t0 = Date.now(); Date.now() - t0 < 3000; await Bun.sleep(10)) if (pattern.test(text)) return true; return false; }, get ended() { return ended; }, close: () => ctl.abort() };
}

describe("requests that never reach a command", () => {
  test("header, content type, JSON, shape, method, host, origin; a refused command is still HTTP 200", async () => {
    const s = await start(), scene = await s.scene(), path = "/api/scenes/" + scene + "/command", good = { id: "state", args: {} };
    const raw = (headers: Record<string, string>, body = JSON.stringify(good)) => s.status(fetch(s.base + path, { method: "POST", headers, body }));
    expect(await raw({ "content-type": "application/json" })).toEqual([403, "header"]);
    expect(await raw({ "x-synergon": "1", "content-type": "text/plain" })).toEqual([415, "content_type"]);
    expect(await raw({ "x-synergon": "1", "content-type": "application/json" }, "{not json")).toEqual([400, "json"]);
    for (const wrong of [{}, [], { id: 5 }, { ...good, session: "x" }]) expect(await s.status(s.send(path, wrong))).toEqual([400, "invalid_command"]);
    expect((await fetch(s.base + path)).status).toBe(405);
    expect(await s.status(fetch(s.base + "/api/health", { headers: { host: "rebound.example:4173" } }))).toEqual([403, "host"]);
    expect(await s.status(s.send(path, good, undefined, { origin: "https://elsewhere.example" }))).toEqual([403, "origin"]);
    expect(await s.status(s.send(path, good, undefined, { origin: s.base }))).toEqual([200, undefined]);
    for (const id of ["nothing.here", "constructor", "__proto__"]) expect(await s.status(s.send(path, { id, args: {} }))).toEqual([200, "unknown_command"]);
    await s.stop();
  });
  test("MCP: no batch, no prototype names, no other origin, no other content type, no GET; and no header is asked for", async () => {
    const s = await start(), scene = await s.scene(), path = "/api/scenes/" + scene + "/mcp", list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const post = async (body: unknown, headers: Record<string, string> = {}) => { const r = await fetch(s.base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }); return [r.status, (await r.json()).error?.code]; };
    expect(await post(list)).toEqual([200, undefined]);
    expect(await post([list, list])).toEqual([400, -32600]);
    for (const name of ["constructor", "__proto__", "toString"]) expect(await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } })).toEqual([200, -32602]);
    expect(await post({ jsonrpc: "2.0", id: 1, method: "constructor" })).toEqual([200, -32601]);
    expect(await post(list, { origin: "https://elsewhere.example" })).toEqual([403, "origin"]);
    expect(await post(list, { "content-type": "text/plain" })).toEqual([415, "content_type"]);
    expect((await fetch(s.base + path)).status).toBe(405);
    await s.stop();
  });
  test("only a random UUID reaches the store; every other scene or workspace address is 404", async () => {
    const s = await start(), scene = await s.scene();
    expect((await fetch(s.base + "/api/scenes/" + scene + "/state")).status).toBe(200);
    for (const id of [scene.toUpperCase(), scene + "0", "..%2f..%2fetc%2fpasswd", "%2e%2e", "constructor", "playground", "a".repeat(400), "00000000-0000-4000-8000-000000000000"])
      for (const address of ["/api/scenes/" + id + "/state", "/api/workspaces/" + id]) expect([address.slice(0, 80), (await fetch(s.base + address)).status]).toEqual([address.slice(0, 80), 404]);
    expect([isId(scene), isId(scene.toUpperCase()), isId(scene + "\n"), isId(null)]).toEqual([true, false, false, false]);
    await s.stop();
  });
  test("a body too large, declared or sent in pieces; a body that does not arrive in time", async () => {
    const s = await start({ bodyTimeoutMs: 300 }), scene = await s.scene(), path = "/api/scenes/" + scene + "/command", big = JSON.stringify({ id: "state", args: {}, pad: "x".repeat(65 * 1024) });
    expect((await s.send(path, big)).status).toBe(413);
    const pieces = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < big.length; i += 8192) c.enqueue(new TextEncoder().encode(big.slice(i, i + 8192))); c.close(); } });
    expect((await fetch(s.base + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: pieces })).status).toBe(413);
    const first = await new Promise<string>(resolve => void Bun.connect({ hostname: "127.0.0.1", port: s.port, socket: {
      open(sock) { sock.write(`POST ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Synergon: 1\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"id":`); },
      data(_sock, d) { resolve(new TextDecoder().decode(d).split("\r\n")[0]!); }, close() { resolve("closed"); }, error() { resolve("error"); } } }));
    expect(first).toBe("HTTP/1.1 408 Request Timeout");
    expect((await fetch(s.base + "/api/health")).status).toBe(200);
    await s.stop();
  });
});

describe("how much one sender may do", () => {
  test("live streams: per visitor (an IPv6 /64), per network block and in all; a closed one frees its place; heartbeats arrive", async () => {
    const s = await start({ streamsPerVisitor: 2, streamsPerBlock: 3, streamsTotal: 5, heartbeatMs: 60 }), scene = await s.scene(), open = (ip: string) => stream(s, scene, ip);
    const own = [await open("2001:db8:1:2::5"), await open("2001:db8:1:2:aaaa::9")], third = await open("2001:db8:1:2::7");
    expect([...own.map(x => x.status), third.status, third.code]).toEqual([200, 200, 429, "too_many_streams"]);
    expect(await own[0]!.has(/: heartbeat\n\n/)).toBe(true);
    const neighbour = await open("2001:db8:1:3::1"), crowded = await open("2001:db8:1:4::1");                      // the same /48: three in all
    expect([neighbour.status, crowded.status]).toEqual([200, 429]);
    const others = [await open("198.51.100.1"), await open("198.51.101.1")], late = await open("198.51.102.1");
    expect([...others.map(x => x.status), late.status, late.code]).toEqual([200, 200, 503, "too_many_streams"]);
    own[0]!.close(); await Bun.sleep(100);
    const again = await open("198.51.102.1");
    expect(again.status).toBe(200);
    for (const x of [...own, neighbour, ...others, again]) x.close();
    await s.stop();
  });
  test("edits: per visitor, per network block and in all; reads go on", async () => {
    const s = await start({ editsPerMinutePerVisitor: 3, editsPerSecondPerBlock: 4, editsPerSecondTotal: 6 }), scene = await s.scene();
    await Bun.sleep(1100);                                                                                                 // the scene's own creation is out of the second
    const answers: unknown[] = []; for (let n = 1; n < 5; n++) answers.push((await edit(s, scene, "203.0.113.7", n))[0]);
    expect(answers).toEqual([200, 200, 200, 429]);
    expect(await edit(s, scene, "203.0.113.7", 9)).toEqual([429, "rate_limited"]);
    expect(await s.status(s.send("/api/scenes/" + scene + "/command", { id: "state", args: {} }, "203.0.113.7"))).toEqual([200, undefined]);
    expect((await edit(s, scene, "203.0.113.8", 5))[0]).toBe(200); expect((await edit(s, scene, "203.0.113.10", 6))[0]).toBe(429);   // the block's four
    await Bun.sleep(1100);
    const all: unknown[] = []; for (let n = 0; n < 7; n++) all.push((await edit(s, scene, "198.51." + (100 + n) + ".1", 10 + n))[0]);
    expect(all).toEqual([200, 200, 200, 200, 200, 200, 429]);
    await s.stop();
  });
  test("a nearly full disk takes no edit and still answers", async () => {
    const data = join(root, "data-full"), before = await start({}, { data }), scene = await before.scene(); await before.stop();
    for (const limits of [{ diskMinFreeBytes: Number.MAX_SAFE_INTEGER }, { diskMinFreeFraction: 1.1 }]) {
      const s = await start(limits, { data });
      expect(await edit(s, scene, "203.0.113.7")).toEqual([507, "disk_low"]);
      expect(await s.status(s.send("/api/scenes/" + scene + "/command", { id: "state", args: {} }))).toEqual([200, undefined]);
      await s.stop();
    }
  });
  test("new scenes: per network block and hour, in all per day, and in all on the server", async () => {
    const create = (s: Server, ip: string) => s.status(s.send("/api/projects/command", { id: "workspace.create", args: {} }, ip));
    const s = await start({ workspacesPerHourPerBlock: 2, workspacesPerDayTotal: 3 });
    const ips = ["203.0.113.1", "203.0.113.2", "203.0.113.3", "198.51.100.1", "192.0.2.1"], got: unknown[] = []; for (const ip of ips) got.push(await create(s, ip));
    expect(got).toEqual([[200, undefined], [200, undefined], [429, "rate_limited"], [200, undefined], [429, "rate_limited"]]);
    await s.stop();
    const full = await start({ workspacesMax: 2 });                                                                       // the shared example is the first
    expect([await create(full, "203.0.113.1"), await create(full, "203.0.113.2")]).toEqual([[200, undefined], [503, "full"]]);
    await full.stop();
  });
});

test("a release switch: the server started through `current` exits when `current` moves, and the next start serves the new release with the same scenes", async () => {
  const site = join(root, "site"), at = (name: string) => join(site, "releases", name), current = join(site, "current"), data = join(site, "data");
  mkdirSync(join(site, "releases"), { recursive: true });
  release({ releaseWatchMs: 50 }, at("a")); release({ releaseWatchMs: 50 }, at("b"));
  symlinkSync(at("a"), current);
  const script = join(current, "server", "server.js"), a = await start({}, { script, mode: "deployed", data }), scene = await a.scene();
  expect((await (await fetch(a.base + "/api/health")).json()).revision).toBe("a");
  expect((await edit(a, scene, "203.0.113.7"))[0]).toBe(200);
  await Bun.sleep(200); expect(a.p.exitCode).toBeNull();                                                                   // it stays while nothing moves
  symlinkSync(at("b"), current + ".next"); renameSync(current + ".next", current);                                         // as deploy/synergon-deploy-gate.sh does
  expect(await a.p.exited).toBe(0);
  expect(await a.rest()).toContain(JSON.stringify({ release_changed: { from: at("a"), to: at("b") } }));
  const b = await start({}, { script, mode: "deployed", data });
  expect((await (await fetch(b.base + "/api/health")).json()).revision).toBe("b");
  expect((await (await fetch(b.base + "/api/scenes/" + scene + "/state")).json()).version).toBe(1);
  await b.stop();
  // a server whose `current` already points elsewhere at its start leaves at once (--release names the link the unit watches)
  const stale = Bun.spawn([process.execPath, join(at("a"), "server", "server.js"), "--mode", "deployed", "--port", "0", "--data", data, "--release", current], { stdout: "pipe" });
  expect([await stale.exited, (await new Response(stale.stdout).text()).includes("release_changed")]).toEqual([0, true]);
}, 30_000);

describe("who a sender is, and names", () => {
  test("visitor key: the forwarded address only from loopback, IPv6 by /64; its network block", () => {
    expect(visitorKey("127.0.0.1", "203.0.113.7")).toBe("203.0.113.7");
    expect(visitorKey("127.0.0.1", "10.0.0.1, 203.0.113.7")).toBe("203.0.113.7");
    expect(visitorKey("192.0.2.4", "203.0.113.7")).toBe("192.0.2.4");
    expect(visitorKey("::1", "2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(visitorKey("::1", "2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(visitorKey("::ffff:127.0.0.1", "::ffff:198.51.100.9")).toBe("198.51.100.9");
    expect([blockKey("203.0.113.7"), blockKey("2001:db8:1:2::/64")]).toEqual(["203.0.113.0/24", "2001:db8:1::/48"]);
  });
  test("a sliding window", () => {
    const w = new RateWindow(2, 1000);
    expect([w.hit("a", 0), w.hit("a", 500), w.hit("a", 900), w.hit("b", 900), w.hit("a", 1001), w.hit("a", 1002)]).toEqual([true, true, false, true, true, false]);
    w.sweep(10_000); expect(w.count("a", 1002)).toBe(0);
  });
  test("a name: trimmed, without control and direction marks, 1 to 80 characters", () => {
    expect(cleanName("  a  b ")).toBe("a  b");
    expect(cleanName("a‮b\u0007c ")).toBe("abc");
    expect(cleanName(undefined, "dflt")).toBe("dflt");
    for (const wrong of ["", "‎", "x".repeat(81), 5]) expect(() => cleanName(wrong)).toThrow(NameError);
    expect(Array.from(cleanName("\u{1F600}".repeat(80)))).toHaveLength(80);                                                      // characters, not bytes
  });
});
