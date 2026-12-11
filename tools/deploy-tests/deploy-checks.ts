// Local test of the live-site checks of tools/deploy.ts (builder D, step 1): verifySite() against local stand-ins
// for the production site, built from dist/ (run `bun run dist` first). No SSH, no network beyond 127.0.0.1.
//   bun tools/deploy-tests/deploy-checks.ts
import { readFileSync, readdirSync, statSync, mkdtempSync, symlinkSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { verifySite, verifyStored, routeProbe, switchBackRefusal, wipeGuard, flagsRefusal, FIRST_ROLLOUT, HEALTH_MS } from "../deploy.ts";
import { READS, currentVersion } from "../version.ts";
import { serveFolder } from "../dist.ts";

const dist = process.env.SYNERGON_DIST_TEST_DIR || join(import.meta.dir, "..", "..", "dist");
const version = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
if (!version.server?.format) throw new Error("dist/version.json has no server entry: run bun run dist first");
const glbBuf = readFileSync(join(dist, "asset", `${version.model.asset}.glb`));
const glb = { path: `asset/${version.model.asset}.glb`, bytes: glbBuf.length, sha256: createHash("sha256").update(glbBuf).digest("hex") };
const wikiPages = ["README.html"], WAIT_MS = 5000;
let pass = 0, fail = 0;
const expect = (what: string, cond: boolean, detail = "") => { cond ? pass++ : fail++; console.log(`  ${cond ? "ok  " : "FAIL"} ${what}${!cond && detail ? `: ${detail}` : ""}`); };

/** A stand-in Synergon server: answers /api/health with `status` and `revision()`, and the read-only scene API that the checks of the live
 *  site ask besides the health: the shared workspace, its tree, one scene's meta, the catalog and the command catalogue. `workspaces` false:
 *  no hierarchy (404), as the server of a release before it. `stored`: its health's counts of the stored data (default: all 0,
 *  every count reported, the first round of housekeeping done and checked after). */
const WS = "00000000-0000-4000-8000-000000000001", PROJECT = "6f1c2a3e-5b7d-4c9a-8e0f-1a2b3c4d5e6f", SCENE = "7a2d3b4f-6c8e-4dab-9f10-2b3c4d5e6f70";
// the public site's health: no count that grows with the store, yes or no instead (selfCheck.readOnly, house.stay and
// limited); a local server gives the numbers
const STORED = { library: { releases: { releases: 12, skipped: 0 } }, store: { skipped: { projects: false, scenes: false, workspaces: false, embedded: false }, selfCheck: { unreadable: false, missingEdition: false, readOnly: false, round: 1, done: true }, house: { stay: false, limited: false, kept: 0, done: true, scenesOpen: false, round: 1 } } };
function fakeApi(status: () => number, revision: () => string, workspaces = true, stored: object = STORED) {
  return Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) {
    const p = new URL(req.url).pathname;
    if (p === "/api/health") return Response.json({ ok: true, revision: revision(), format: version.server?.format, mode: "deployed", ...stored }, { status: status() });
    if (p === "/api/catalog") return Response.json({ releases: version.server?.releases.map((r: { id: string; digest: string }) => ({ ...r, modelUrl: `/api/library/${r.digest}/model.glb` })) });
    if (p === "/api/commands") return Response.json({ commands: (version.server?.commands ?? []).map((id: string) => ({id})) });
    if (!workspaces) return new Response("not found", { status: 404 });
    if (p === "/api/workspaces") return Response.json({ workspaces: [{ id: WS, name: "Shared" }] });
    if (p === `/api/workspaces/${WS}`) return Response.json({ id: WS, name: "Shared", projects: [{ id: PROJECT, name: "Control room", scenes: [{ id: SCENE, name: "Control room" }] }] });
    if (p === `/api/scenes/${SCENE}/meta`) return Response.json({ id: SCENE, name: "Control room", version: 0, liveConnections: 0, workspace: { id: WS, name: "Shared" }, project: { id: PROJECT, name: "Control room" } });
    return new Response("not found", { status: 404 });
  } });
}
async function run(name: string, site: { origin: string }, v: any, back = false) {
  const cfg = { host: "unused", remoteRoot: "/srv/synergon", publicUrl: `${site.origin}/` };
  // the wait for a server that never answers is 20 s on the live site and 5 s here: cases 4 and 5 wait it out (debt report T-13)
  const t = performance.now(), checks = await verifySite(cfg, { version: v, glb, wikiPages, back }, WAIT_MS);
  const secs = (performance.now() - t) / 1000;
  console.log(`${name} (${secs.toFixed(1)} s)`);
  return { checks, secs, failed: checks.filter((c) => !c.ok && c.required), get: (s: string) => checks.find((c) => c.what.startsWith(s)) };
}
const noServer = (() => { const { server, ...v } = version; return v; })();
// the same release as it was before the server: a folder of links to dist/ with a version.json without the server entry
const oldDist = mkdtempSync(join(tmpdir(), "deploy-checks-"));
for (const f of readdirSync(dist)) if (f !== "version.json") symlinkSync(join(dist, f), join(oldDist, f));
writeFileSync(join(oldDist, "version.json"), JSON.stringify(noServer, null, 1) + "\n");

// 1. a release without a server entry, today's site (no API route): no health check, server.js not served
{
  const s = serveFolder(oldDist, "/");
  const r = await run("1. release without a server, site without the API route", s, noServer);
  expect("all required checks pass", r.failed.length === 0, r.failed.map((c) => c.what + ": " + c.detail).join("; "));
  expect("no api/health check", !r.get("server: api/health"));
  expect("server/server.js checked", r.get("server code not served")?.ok === true);
  s.server.stop(true);
}
// 2. a release with a server, host not set up yet (no route: api/health 404). Security review M4: the deploy asks before
//    the switch and stops; if it got that far anyway, the 404 after the switch is a failure (the deploy switches back).
{
  const s = serveFolder(oldDist, "/");                     // today's site: no API route, so api/health is a 404
  const p = await routeProbe({ publicUrl: `${s.origin}/` });
  console.log("2. release with a server, host not set up (api/health 404)");
  expect("the probe before the switch says stop", p.ok === false && p.status === 404, p.detail);
  expect("naming the order of the first rollout", p.detail.includes(FIRST_ROLLOUT) && /setup-server\.sh --apply/.test(p.detail), p.detail);
  const r = await run("   ... and after a switch", s, version);
  const h = r.get("server: api/health");
  expect("a 404 after the switch fails at once (and switches back)", h?.ok === false && h.required && /404/.test(h.detail) && r.secs < 10, `${h?.detail}; ${r.secs} s`);
  s.server.stop(true);
  const dead = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() }), port = dead.port; dead.stop(true);
  const routed = serveFolder(dist, "/", { api: `http://127.0.0.1:${port}` });       // the route, no service yet: 502
  const q = await routeProbe({ publicUrl: `${routed.origin}/` });
  expect("with the route but no service yet (502) the deploy goes on", q.ok === true && q.status === 502, q.detail);
  routed.server.stop(true);
  const gone = await routeProbe({ publicUrl: `http://127.0.0.1:${port}/` });
  expect("no answer at all: stop (the 404 rule cannot be confirmed)", gone.ok === false && gone.status === null, gone.detail);
}
// 3. route and server, the old server answers for 3 s with the previous revision, then the new one
{
  const t0 = Date.now(), api = fakeApi(() => 200, () => (Date.now() - t0 < 3000 ? "0000000" : version.revision));
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const r = await run("3. old server first, then the new revision", s, version);
  expect("all required checks pass", r.failed.length === 0, r.failed.map((c) => c.what + ": " + c.detail).join("; "));
  expect("health ok after the switch", /^ok after/.test(r.get("server: api/health")?.detail ?? ""), r.get("server: api/health")?.detail);
  s.server.stop(true); api.stop(true);
}
// 4. route, but the service does not run (502 from the proxy): failure after the whole wait
{
  const dead = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() }), port = dead.port; dead.stop(true);
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${port}` });
  const r = await run("4. route without a running service (502)", s, version);
  const h = r.get("server: api/health");
  expect("health check fails (so the deploy switches back)", h?.ok === false && h.required, h?.detail);
  expect("after the whole wait, which is 20 s on the live site", HEALTH_MS === 20_000 && r.secs >= WAIT_MS / 1000 - 1 && r.secs < WAIT_MS / 1000 + 10, `${r.secs} s`);
  expect("says 502", /HTTP 502 after 5 s/.test(h?.detail ?? ""), h?.detail);
  s.server.stop(true);
}
// 5. the server keeps reporting another revision: failure
{
  const api = fakeApi(() => 200, () => "fedcba9");
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const r = await run("5. a server that reports another revision", s, version);
  const h = r.get("server: api/health");
  expect("health check fails, naming the revision", h?.ok === false && /reports revision fedcba9 after 5 s/.test(h.detail), h?.detail);
  s.server.stop(true); api.stop(true);
}
// 6. a web server that hands out server/server.js: failure, also for a release without a server entry
{
  const files = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) {
    const p = decodeURIComponent(new URL(req.url).pathname);
    let f = join(oldDist, p.replace(/^\//, ""));
    try { if (statSync(f).isDirectory()) { if (!p.endsWith("/")) return new Response(null, { status: 301, headers: { location: p + "/" } }); f = join(f, "index.html"); } return new Response(Bun.file(f), { headers: f.endsWith(".html") ? { "content-type": "text/html; charset=utf-8" } : {} }); } catch { return new Response("no", { status: 404 }); }
  } });
  const r = await run("6. web server without the 404 rule for server/", { origin: `http://127.0.0.1:${files.port}` }, noServer);
  const c = r.get("server code not served");
  expect("server.js check fails and is required", c?.ok === false && c.required, c?.detail);
  expect("it is the only failure", r.failed.length === 1, r.failed.map((x) => x.what).join("; "));
  files.stop(true);
}
// 7. a server that answers its health but has no workspace hierarchy (a release before it): the deploy must not call it good
{
  const api = fakeApi(() => 200, () => version.revision, false);
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const r = await run("7. a server without the workspace hierarchy", s, version);
  const w = r.get("server: api/workspaces");
  expect("the list of workspaces fails and is required", w?.ok === false && w.required && /HTTP 404/.test(w.detail), w?.detail);
  expect("health itself is fine", r.get("server: api/health reports revision")?.ok === true);
  s.server.stop(true); api.stop(true);
}
// 8. the scene API in a good server: every read passes, the deploy only reads, and no removed address is asked
{
  const asked: string[] = [], inner = fakeApi(() => 200, () => version.revision), api = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) { asked.push(`${req.method} ${new URL(req.url).pathname}`); return inner.fetch(req); } });
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const r = await run("8. what the checks ask of the server", s, version);
  const names = ["server: api/health reports the format", "server: every stored scene opens", "server: api/workspaces", "server: the shared workspace's tree", "server: scene metadata", "server: installed public room editions", "server: public scene command catalogue", "agent guide, homepage"];
  expect("the hierarchy, a scene's meta, catalog, commands and guide are checked and ok", names.every((n) => r.get(n)?.ok === true), r.checks.map((c) => `${c.what}: ${c.detail}`).join("; "));
  expect("all required checks pass", r.failed.length === 0, r.failed.map((c) => c.what + ": " + c.detail).join("; "));
  expect("the deploy only reads", asked.every((a) => a.startsWith("GET ")), asked.join(", "));
  expect("no scene is opened live or edited", !asked.some((a) => /\/(live|command|mcp|state)$/.test(a)), asked.join(", "));
  expect("no removed address is asked", !asked.some((a) => a.includes("/api/room") || ["/api/live", "/api/command", "/api/mcp"].some((p) => a.endsWith(" " + p))), asked.join(", "));
  s.server.stop(true); api.stop(true); inner.stop(true);
}
// 9. the stored data: a scene that opens read-only (a release it names does not verify) or a project the server could not read
// fails the deploy; the release deployed must report every count; a server of a release before the counts, switched back to,
// is judged by what it reports
// the public site says yes or no of what it could not read; e8c2690 gave numbers, which the switch back still reads
const E8C2690 = { library: { editions: 12, kept: 0, skipped: { editions: 0, receipts: 0 }, repaired: 0 }, store: { skipped: { projects: 0, scenes: 0, workspaces: 0, embedded: 0 }, selfCheck: { unreadable: 0, missingEdition: 0, done: true } } };
for (const [name, stored, ok, detail, back] of [
  ["a stored scene that opens read-only", { ...STORED, store: { ...STORED.store, selfCheck: { ...STORED.store.selfCheck, readOnly: true } } }, false, "store.selfCheck.readOnly true"],
  ["a project.json the server could not read", { ...STORED, store: { ...STORED.store, skipped: { ...STORED.store.skipped, projects: true } } }, false, "store.skipped.projects true"],
  ["an empty store.skipped", { ...STORED, store: { ...STORED.store, skipped: {} } }, false, "store.skipped.projects not reported, store.skipped.scenes not reported, store.skipped.workspaces not reported, store.skipped.embedded not reported"],
  ["stored scenes that could not be read", { ...STORED, store: { ...STORED.store, selfCheck: { ...STORED.store.selfCheck, unreadable: true } } }, false, "store.selfCheck.unreadable true"],
  ["stored scenes on a build not installed", { ...STORED, store: { ...STORED.store, selfCheck: { ...STORED.store.selfCheck, missingEdition: true } } }, false, "store.selfCheck.missingEdition true"],
  ["the health of e8c2690, switched back to, with a scene it could not read", { ...E8C2690, store: { ...E8C2690.store, skipped: { ...E8C2690.store.skipped, scenes: 2 } } }, false, "store.skipped.scenes 2", true],
  ["the health of e8c2690, switched back to", E8C2690, true, "ok; not reported by this release: store.selfCheck.readOnly, library.releases.skipped", true],
  ["the health of e8c2690 as the release deployed", E8C2690, false, "store.selfCheck.readOnly not reported, library.releases.skipped not reported"],
] as const) {
  const api = fakeApi(() => 200, () => version.revision, true, stored);
  const s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const r = await run("9. " + name, s, version, back === true);
  const c = r.get("server: every stored scene opens");
  expect(`the stored data check ${ok ? "passes" : "fails, is required"} and says ${detail}`, c?.ok === ok && c.required && c.detail === detail, c?.detail);
  s.server.stop(true); api.stop(true);
}
// 9b. after the first round of housekeeping (`deploy --stored`): passes when the check after that round is done, waits otherwise
{
  const good = fakeApi(() => 200, () => version.revision), early = fakeApi(() => 200, () => version.revision, true, { ...STORED, store: { ...STORED.store, selfCheck: { ...STORED.store.selfCheck, round: 0 } } });
  const ok = await verifyStored(`http://127.0.0.1:${good.port}/`, 3000), wait = await verifyStored(`http://127.0.0.1:${early.port}/`, 3000);
  console.log("9b. the stored data after the first round");
  expect("passes after the round and its check", ok.ok && ok.detail === "ok", ok.detail);
  expect("fails while the check after the round has not run", !wait.ok && /was not done after 3 s/.test(wait.detail), wait.detail);
  good.stop(true); early.stop(true);
  // a round that stopped, or one in which a scene stays on its build, or a release that does not report a count: each fails, by name
  const store = STORED.store;
  for (const [name, st, detail] of [
    ["a round that stopped on an error", { ...store, house: { ...store.house, done: false, stopped: "error" } }, "store.house.done false, store.house.stopped \"error\""],
    ["a scene stays on its build", { ...store, house: { ...store.house, stay: true } }, "store.house.stay: some stay on their builds"],
    ["a local server's numbers: one stays", { ...store, selfCheck: { ...store.selfCheck, readOnly: 0 }, house: { ...store.house, stay: 1 } }, "store.house.stay 1"],
    ["a release without the read-only count", { ...store, selfCheck: { unreadable: 0, missingEdition: 0, round: 1, done: true } }, "store.selfCheck.readOnly not reported"],
  ] as const) {
    const api = fakeApi(() => 200, () => version.revision, true, { ...STORED, store: st });
    const c = await verifyStored(`http://127.0.0.1:${api.port}/`, 3000);
    expect(`fails: ${name}`, !c.ok && c.detail === detail, c.detail);
    api.stop(true);
  }
  // a round not done because scenes are open: it waits, says why (yes or no, no count), and fails when the time is up
  {
    const open = fakeApi(() => 200, () => version.revision, true, { ...STORED, store: { ...store, house: { ...store.house, done: false, scenesOpen: true } } }), said: string[] = [];
    const c = await verifyStored(`http://127.0.0.1:${open.port}/`, 3000, { say: l => said.push(l) });
    expect("waits for a round with scenes open and says so", !c.ok && /was not done after 3 s; a round not done: scenes open/.test(c.detail) && said.length === 1 && /scenes open/.test(said[0]!), c.detail + " | " + said.join(" | "));
    open.stop(true);
  }
}
// 10. the way back of a failed deploy: never to a release that cannot read what the failed one may have written
{
  console.log("10. switching back and what a release reads and writes (version.json)");
  const r = (reads: string[], writes: string[] = []) => ({ reads, writes });
  expect("a version.json made now reads all it writes", JSON.stringify(currentVersion().reads) === JSON.stringify(READS) && currentVersion().writes.every((w) => READS.includes(w)), JSON.stringify(currentVersion()));
  const why = switchBackRefusal(r(["content", "scene-3"], ["content", "scene-3"]), r(["content"], ["content"]), "new-a", "older-b");
  expect("refused when it may have written what the other does not read, by name", !!why && /new-a writes scene-3 into stored data and older-b cannot read it/.test(why), String(why));
  expect("what it only reads does not hold it back (the reader ships first)", switchBackRefusal(r(["content", "scene-3"], ["content"]), r(["content"]), "n", "t") === null);
  expect("allowed between releases that read the same, and to one that reads more", switchBackRefusal(r(["content"]), r(["content"]), "n", "t") === null && switchBackRefusal(r(["content"]), r(["content", "next"]), "n", "t") === null);
}
// 11. live screen content: a release carries the frame-src meta tag of server/live-apps.json
{
  const bare = mkdtempSync(join(tmpdir(), "deploy-checks-meta-"));
  for (const f of readdirSync(oldDist)) if (f !== "index.html") symlinkSync(join(oldDist, f), join(bare, f));
  writeFileSync(join(bare, "index.html"), readFileSync(join(dist, "index.html"), "utf8").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, ""));
  const s = serveFolder(bare, "/");
  const r = await run("11. a page without the frame-src meta tag", s, noServer);
  const c = r.get("frame-src meta tag");
  expect("the meta tag check fails and is required", c?.ok === false && c.required, c?.detail);
  const good = serveFolder(oldDist, "/"), ok = await run("   ... and the built page", good, noServer);
  expect("the built page passes", ok.get("frame-src meta tag")?.ok === true, ok.get("frame-src meta tag")?.detail);
  s.server.stop(true); good.server.stop(true); rmSync(bare, { recursive: true, force: true });
}
// 12. the command list of the target's version.json: served exactly, or the check fails
{
  const api = fakeApi(() => 200, () => version.revision), s = serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` });
  const other = { ...version, server: { ...version.server, commands: [...version.server.commands, "rooms.fly"] } };
  const r = await run("12. a release whose server serves another command list than its version.json", s, other);
  const c = r.get("server: public scene command catalogue");
  expect("the command check fails, naming what is missing", c?.ok === false && c.required && /missing rooms\.fly/.test(c.detail), c?.detail);
  const today = { ...version, server: { ...version.server, commands: undefined } };
  const t = await run("   ... and a target without a list (the release before step 5) is checked for instances.move", s, today);
  expect("without a list: instances.move asked for", t.get("server: public scene command catalogue")?.ok === false && /missing/.test(t.get("server: public scene command catalogue")?.detail ?? ""), t.get("server: public scene command catalogue")?.detail);
  s.server.stop(true); api.stop(true);
}
// 13. --wipe-old-data: HEAD the live revision, the live store scene-1 and clean, oldData kept, the old folder present; and the
//     flags of dist/version.json equal the command line
{
  console.log("13. the deploy's side of --wipe-old-data");
  const words = (w: object) => ({ ...STORED, data: "scene-1", oldData: "kept", oldFolder: "present", ...w });
  const site = (w: object) => { const api = fakeApi(() => 200, () => version.revision, true, words(w)); return { api, s: serveFolder(dist, "/", { api: `http://127.0.0.1:${api.port}` }) }; };
  const head = { revision: version.revision, dirty: false };
  const guard = async (w: object, h = head) => { const { api, s } = site(w); try { return await wipeGuard(`${s.origin}/`, h); } finally { s.server.stop(true); api.stop(true); } };
  expect("allowed: HEAD live, scene-1 clean, kept, present", (await guard({})) === null);
  for (const ok of ["intent, untouched", "refused"]) expect(`allowed with oldData "${ok}"`, (await guard({ oldData: ok })) === null);
  expect("refused: HEAD is not the live revision", /HEAD is 0000000, the live release is/.test((await guard({}, { revision: "0000000", dirty: false })) ?? ""));
  expect("refused: HEAD with uncommitted changes", /uncommitted/.test((await guard({}, { ...head, dirty: true })) ?? ""));
  expect("refused: the live data folder is not scene-1", /not scene-1/.test((await guard({ data: undefined })) ?? ""));
  expect("refused: the live store is not clean", /not clean/.test((await guard({ store: { ...STORED.store, selfCheck: { ...STORED.store.selfCheck, readOnly: true } } })) ?? ""));
  for (const no of ["wiped", "wiping", "interrupted", "facts unreadable", "facts incomplete"]) expect(`refused with oldData "${no}"`, /oldData/.test((await guard({ oldData: no })) ?? ""));
  expect("refused: the old folder absent", /oldFolder "absent"/.test((await guard({ oldFolder: "absent" })) ?? ""));
  expect("flags: dist/version.json with the wipe and the flag", flagsRefusal({ wipe: ["rooms"] }, true) === null && flagsRefusal({}, false) === null);
  expect("flags: refused when dist/version.json and the command line differ, either way", /lacks --wipe-old-data/.test(flagsRefusal({ wipe: ["rooms"] }, false) ?? "") && /has --wipe-old-data/.test(flagsRefusal({}, true) ?? ""));
}
rmSync(oldDist, { recursive: true, force: true });
console.log(`\ndeploy checks test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
