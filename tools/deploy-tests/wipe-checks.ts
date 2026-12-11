// Local test of the data folders, their facts and the one wipe of the old store (server/store-facts.ts; DESIGN-v6 section 9,
// DESIGN-v7 I3, I4 and the amendments): every refusal, the successful wipe, each crash state, a second start, the administrator
// command and a `rooms` made again, on temporary folders and a temporary release layout of dist/ (run `bun run dist` first).
// Nothing outside a temporary folder is touched; no network beyond 127.0.0.1.
//   bun tools/deploy-tests/wipe-checks.ts
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FACTS, MARKER, hiddenName, noteCreation, oldDataWords, readFacts, removeHidden, STORE, wipeOld, writeFacts, type WipeOptions } from "../../server/store-facts.ts";
import { lockDataFolder } from "../../server/data-lock.ts";

const ROOT = join(import.meta.dir, "..", ".."), dist = process.env.SYNERGON_DIST_TEST_DIR || join(ROOT, "dist");
const T = mkdtempSync(join(tmpdir(), "wipe-test-"));
let pass = 0, fail = 0, n = 0;
const expect = (what: string, cond: boolean, detail = "") => { cond ? pass++ : fail++; console.log(`  ${cond ? "ok  " : "FAIL"} ${what}${!cond && detail ? `: ${detail}` : ""}`); };
const RELEASE = "20261212T000000Z-abc1234";
const at = (iso: string) => new Date(iso);

/** A data folder with the old store (its marker at `marker`), the store made at `created`, and a release layout whose current
 *  points at RELEASE. */
function fixture(o: { marker?: string | null; created?: string | null; store?: boolean; facts?: boolean } = {}) {
  const base = join(T, "f" + ++n), data = join(base, "data"), rooms = join(data, "rooms");
  const release = join(base, "srv", "releases", RELEASE), current = join(base, "srv", "current");
  mkdirSync(join(rooms, "projects"), { recursive: true }); mkdirSync(release, { recursive: true }); symlinkSync(release, current);
  writeFileSync(join(rooms, "projects", "old.json"), "{}");
  if (o.marker !== null) writeFileSync(join(rooms, MARKER), JSON.stringify({ at: o.marker ?? "2026-12-09T10:00:00.000Z", checked: true }));
  if (o.store !== false) mkdirSync(join(data, STORE));
  if (o.facts !== false) writeFacts(data, o.created === null ? {} : { [STORE]: { created: o.created ?? "2026-12-12T09:00:00.000Z", release: RELEASE } });
  const opts: WipeOptions = { data, release, current, storeProblem: () => undefined };
  return { data, rooms, release, current, opts, hidden: join(data, hiddenName(RELEASE)), state: () => readFacts(data)?.rooms?.wipe?.state };
}
const refused = (r: ReturnType<typeof wipeOld>, re: RegExp) => "refused" in r && re.test(r.refused);
const said = (r: unknown) => JSON.stringify(r);

console.log("wipe checks test (folders in " + T + ", removed at the end)");
console.log("1. the store's creation is recorded before its folder, and never invented");
{
  const data = join(T, "c1"); mkdirSync(data);
  noteCreation(data, RELEASE, STORE, at("2026-12-12T09:00:00Z"));
  expect("a start that finds no store records its creation first", readFacts(data)?.[STORE]?.created === "2026-12-12T09:00:00.000Z" && !existsSync(join(data, STORE)));
  // a start killed between the facts write and the mkdir, then started again: the recorded time is kept
  noteCreation(data, RELEASE, STORE, at("2026-12-12T10:00:00Z"));
  expect("a start that finds the creation and no folder keeps the recorded time", readFacts(data)?.[STORE]?.created === "2026-12-12T09:00:00.000Z");
  const unlock = lockDataFolder(join(data, STORE)); unlock();
  expect("the folder is then made", lstatSync(join(data, STORE)).isDirectory());
  const other = join(T, "c2"); mkdirSync(join(other, STORE), { recursive: true });
  noteCreation(other, RELEASE);
  expect("never written for a folder that is there", !existsSync(join(other, FACTS)) && oldDataWords(other).oldData === "facts incomplete");
  const broken = join(T, "c3"); mkdirSync(broken); writeFileSync(join(broken, FACTS), "{not json");
  let threw = false; try { noteCreation(broken, RELEASE); } catch { threw = true; }
  expect("an unreadable facts file stops the start before the folder is made", threw && !existsSync(join(broken, STORE)));
  // the killed start, then a later wipe: allowed
  const f = fixture({ store: false, facts: false });
  noteCreation(f.data, RELEASE, STORE, at("2026-12-12T09:00:00Z")); lockDataFolder(join(f.data, STORE))();
  expect("after such a start a later wipe is allowed", said(wipeOld(f.opts, true)) === said({ done: "renamed" }), said(readFacts(f.data)));
}

console.log("2. refusals on the server's side");
{
  let f = fixture({ marker: null });
  expect("no marker", refused(wipeOld(f.opts, true), /no readable marker/) && existsSync(f.rooms));
  f = fixture({ marker: "2026-12-12T09:30:00.000Z" });
  expect("a marker newer than the store's creation (a rooms made after the store)", refused(wipeOld(f.opts, true), /not older/) && existsSync(f.rooms));
  f = fixture(); renameSync(f.rooms, f.rooms + "-real"); symlinkSync(f.rooms + "-real", f.rooms);
  expect("rooms a link", refused(wipeOld(f.opts, true), /not a real folder/) && existsSync(f.rooms + "-real/projects/old.json"));
  f = fixture(); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: "x", hidden: hiddenName("x"), state: "removed", at: "2026-12-12T09:10:00.000Z" } } });
  expect("a wipe fact present (removed): nothing is done", said(wipeOld(f.opts, true)) === said({ done: "nothing" }) && existsSync(f.rooms) && oldDataWords(f.data).oldData === "wiped");
  f = fixture(); writeFileSync(join(f.data, FACTS), "{\"scene-1\": 3}");
  expect("an unreadable or malformed facts file", refused(wipeOld(f.opts, true), /malformed/) && oldDataWords(f.data).oldData === "facts unreadable" && existsSync(f.rooms));
  f = fixture({ created: null });
  expect("a missing creation (facts incomplete)", refused(wipeOld(f.opts, true), /incomplete/) && oldDataWords(f.data).oldData === "facts incomplete");
  f = fixture({ facts: false });
  expect("a missing facts file while the store exists (facts incomplete)", refused(wipeOld(f.opts, true), /incomplete/) && oldDataWords(f.data).oldData === "facts incomplete");
  f = fixture();
  const holder = Bun.spawn([process.execPath, "-e", `const { lockDataFolder } = await import(${JSON.stringify(join(ROOT, "server", "data-lock.ts"))}); lockDataFolder(${JSON.stringify(f.rooms)}); console.log("held"); await Bun.sleep(60000);`], { stdout: "pipe" });
  const reader = holder.stdout.getReader(); await reader.read();
  expect("a failed strict lock (a server of the old release still holds rooms)", refused(wipeOld(f.opts, true), /cannot be locked/) && existsSync(f.rooms) && f.state() === undefined);
  holder.kill(); await holder.exited;
  f = fixture();
  expect("no release layout (no current)", refused(wipeOld({ ...f.opts, current: null }, true), /release layout/) && existsSync(f.rooms));
  f = fixture(); rmSync(f.current); mkdirSync(join(f.release, "..", "other")); symlinkSync(join(f.release, "..", "other"), f.current);
  expect("current no longer points at this release (read again under the lock)", refused(wipeOld(f.opts, true), /no longer points/) && existsSync(f.rooms) && f.state() === undefined);
  f = fixture();
  expect("a store that is not clean (a scene read-only)", refused(wipeOld({ ...f.opts, storeProblem: () => "selfCheck.readOnly" }, true), /not clean/) && existsSync(f.rooms));
  f = fixture(); mkdirSync(join(f.data, ".rooms-wiped-older"));
  expect("an earlier wipe's hidden folder in the data folder", refused(wipeOld(f.opts, true), /earlier wipe/) && existsSync(f.rooms));
  f = fixture();
  expect("without the flag nothing is done", said(wipeOld(f.opts, false)) === said({ done: "nothing" }) && existsSync(f.rooms) && oldDataWords(f.data).oldData === "kept" && oldDataWords(f.data, true).oldData === "refused");
}

console.log("3. the wipe, its restarts and its crash states");
{
  let f = fixture();
  expect("health before: kept, present", said(oldDataWords(f.data)) === said({ oldData: "kept", oldFolder: "present", data: STORE }));
  expect("steps 1 to 8: rooms renamed to its hidden name, the fact says renamed", said(wipeOld(f.opts, true)) === said({ done: "renamed" }) && !existsSync(f.rooms) && existsSync(f.hidden) && f.state() === "renamed" && oldDataWords(f.data).oldData === "wiping");
  expect("step 9: the hidden folder removed, the fact says removed", said(await removeHidden(f.data)) === said({ done: "wiped" }) && !existsSync(f.hidden) && f.state() === "removed");
  expect("health after: wiped, absent", said(oldDataWords(f.data)) === said({ oldData: "wiped", oldFolder: "absent", data: STORE }));
  expect("a second start does nothing", said(wipeOld(f.opts, true)) === said({ done: "nothing" }) && said(await removeHidden(f.data)) === said({ done: "nothing" }));
  mkdirSync(join(f.rooms, "projects"), { recursive: true }); writeFileSync(join(f.rooms, MARKER), JSON.stringify({ at: "2026-12-09T10:00:00.000Z" }));
  expect("a rooms made again afterwards is never wiped by the flag (only oldFolder says so)", said(wipeOld(f.opts, true)) === said({ done: "nothing" }) && existsSync(f.rooms) && said(oldDataWords(f.data)) === said({ oldData: "wiped", oldFolder: "present", data: STORE }));

  // intent, rooms there, hidden folder not: nothing was touched; any flagged release may go on
  f = fixture(); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: "20261211T000000Z-0000001", hidden: hiddenName("20261211T000000Z-0000001"), state: "intent", at: "2026-12-12T09:10:00.000Z" } } });
  expect("intent, untouched: the health says so, and the release without the flag does nothing", oldDataWords(f.data).oldData === "intent, untouched" && said(wipeOld(f.opts, false)) === said({ done: "nothing" }) && existsSync(f.rooms));
  expect("intent, untouched: a flagged release (another one) redoes steps 2 to 8 under its own name", said(wipeOld(f.opts, true)) === said({ done: "renamed" }) && existsSync(f.hidden) && readFacts(f.data)?.rooms?.wipe?.release === RELEASE);
  // intent, rooms gone, hidden folder there: the crash came after the rename
  f = fixture(); renameSync(f.rooms, f.hidden); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: RELEASE, hidden: hiddenName(RELEASE), state: "intent", at: "2026-12-12T09:10:00.000Z" } } });
  expect("intent after the rename: treated as renamed by any release, flag or not", oldDataWords(f.data).oldData === "wiping" && said(wipeOld(f.opts, false)) === said({ done: "renamed" }) && f.state() === "renamed");
  expect("... and step 9 removes it", said(await removeHidden(f.data)) === said({ done: "wiped" }) && !existsSync(f.hidden));
  // intent, both there or neither: refused, interrupted
  f = fixture(); mkdirSync(f.hidden); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: RELEASE, hidden: hiddenName(RELEASE), state: "intent", at: "2026-12-12T09:10:00.000Z" } } });
  let r = wipeOld(f.opts, true);
  expect("intent with both folders: refused and interrupted, nothing removed", "refused" in r && !!r.interrupted && oldDataWords(f.data).oldData === "interrupted" && existsSync(f.rooms) && existsSync(f.hidden));
  rmSync(f.hidden, { recursive: true }); rmSync(f.rooms, { recursive: true });
  r = wipeOld(f.opts, true);
  expect("intent with neither folder: refused and interrupted", "refused" in r && !!r.interrupted && oldDataWords(f.data).oldData === "interrupted");
  // renamed, on a release without the flag (any release does step 9); a name that is not the fact's own is refused
  f = fixture(); renameSync(f.rooms, f.hidden); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: RELEASE, hidden: hiddenName(RELEASE), state: "renamed", at: "2026-12-12T09:10:00.000Z" } } });
  expect("renamed: step 9 by a release without the flag", said(wipeOld(f.opts, false)) === said({ done: "renamed" }) && said(await removeHidden(f.data)) === said({ done: "wiped" }) && !existsSync(f.hidden));
  f = fixture(); writeFacts(f.data, { ...readFacts(f.data), rooms: { wipe: { release: RELEASE, hidden: "../data", state: "renamed", at: "2026-12-12T09:10:00.000Z" } } });
  expect("step 9 refuses a hidden name that is not .rooms-wiped-<release>", refused(await removeHidden(f.data), /hidden name/) && existsSync(f.rooms));
}

// ---- 4. through the built server, on a release layout of dist/: the flag in version.json, local mode, the administrator
if (!existsSync(join(dist, "server", "server.js")) || !existsSync(join(dist, "server", "store-facts.js"))) {
  expect("dist/ has server/server.js and server/store-facts.js (run bun run dist first)", false);
} else {
  const layout = (name: string, wipe: boolean) => {
    const base = join(T, "srv-" + name), release = join(base, "releases", RELEASE);
    mkdirSync(release, { recursive: true });
    // links to dist/, but the bundles themselves copied: Bun runs a script by its real path, which must lie in the release
    for (const e of readdirSync(dist)) if (e !== "version.json" && e !== "server") symlinkSync(join(dist, e), join(release, e));
    mkdirSync(join(release, "server"));
    for (const e of readdirSync(join(dist, "server"))) e.endsWith(".js") ? copyFileSync(join(dist, "server", e), join(release, "server", e)) : symlinkSync(join(dist, "server", e), join(release, "server", e));
    const v = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
    if (wipe) v.wipe = ["rooms"]; else delete v.wipe;
    writeFileSync(join(release, "version.json"), JSON.stringify(v));
    symlinkSync(release, join(base, "current"));
    return { release, current: join(base, "current") };
  };
  const oldStore = (data: string) => { mkdirSync(join(data, "rooms", "projects"), { recursive: true }); writeFileSync(join(data, "rooms", MARKER), JSON.stringify({ at: "2026-12-09T10:00:00.000Z", checked: true })); };
  const start = async (from: string, data: string, mode = "deployed") => {
    const free = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() }), port = free.port; free.stop(true);
    const p = Bun.spawn([process.execPath, join(from, "server", "server.js"), "--mode", mode, "--port", String(port), "--host", "127.0.0.1", "--data", data], { cwd: tmpdir(), stdout: "pipe", stderr: "pipe" });
    let out = ""; const r = p.stdout.getReader(), d = new TextDecoder();
    void (async () => { for (;;) { const { done, value } = await r.read(); if (done) return; out += d.decode(value); } })();
    for (const t = Date.now(); !out.includes('"listening"') && Date.now() - t < 30000; await Bun.sleep(100)) if (p.exitCode !== null) break;
    const health = async () => (await fetch(`http://127.0.0.1:${port}/api/health`)).json() as Promise<any>;
    const until = async (ok: (h: any) => boolean) => { let h: any; for (const t = Date.now(); Date.now() - t < 30000; await Bun.sleep(200)) { h = await health().catch(() => null); if (h && ok(h)) return h; } return h; };
    return { p, health, until, out: () => out, stop: async () => { p.kill(); await p.exited; } };
  };
  const flagged = layout("flagged", true), plain = layout("plain", false);
  // the flagged release: rooms wiped after the first self-check, then a restart, then a rooms made again
  {
    console.log("4. through the built server: the flag in version.json");
    const data = join(T, "d-flagged"); mkdirSync(data); oldStore(data);
    let s = await start(flagged.current, data);
    const h = await s.until(h => h.oldData === "wiped");
    expect("the flagged release wipes rooms once its first self-check is done", h?.oldData === "wiped" && h.oldFolder === "absent" && h.data === STORE && !existsSync(join(data, "rooms")) && !readdirSync(data).some(e => e.startsWith(".rooms-wiped-")), said(h) + s.out().slice(-600));
    expect("the store scene-1 and the facts file are kept", existsSync(join(data, STORE, "projects")) && readFacts(data)?.rooms?.wipe?.state === "removed");
    await s.stop();
    oldStore(data);
    s = await start(flagged.current, data);
    const again = await s.until(h => h.store?.selfCheck?.done === true);
    await Bun.sleep(500);
    expect("a second start, and a rooms made again: never wiped (oldData wiped, oldFolder present)", again?.oldData === "wiped" && (await s.health()).oldFolder === "present" && existsSync(join(data, "rooms", MARKER)), said(again));
    await s.stop();
  }
  // local mode: the flag is refused, whatever starts the server
  {
    console.log("5. local mode");
    const data = join(T, "d-local"); mkdirSync(data); oldStore(data);
    const s = await start(flagged.current, data, "local");
    const h = await s.until(h => h.oldData === "refused");
    expect("the flag is refused in local mode, rooms untouched", h?.oldData === "refused" && existsSync(join(data, "rooms", MARKER)) && /refused in local mode/.test(s.out()), said(h) + s.out().slice(-400));
    await s.stop();
  }
  // the administrator command, on a release without the flag
  {
    console.log("6. the administrator command");
    const data = join(T, "d-admin"); mkdirSync(data); oldStore(data);
    const admin = () => Bun.spawnSync([process.execPath, join(plain.current, "server", "store-facts.js"), "wipe", "--data", data], { cwd: tmpdir() });
    const none = join(T, "d-admin-none"); mkdirSync(none); oldStore(none);
    const early = Bun.spawnSync([process.execPath, join(plain.current, "server", "store-facts.js"), "wipe", "--data", none], { cwd: tmpdir() });
    expect("refused without the store (it never makes it)", early.exitCode !== 0 && !existsSync(join(none, STORE)) && existsSync(join(none, "rooms")), early.stderr.toString());
    let s = await start(plain.current, data);
    const h = await s.until(h => h.store?.selfCheck?.done === true);
    expect("a release without the flag keeps rooms (oldData kept, oldFolder present)", h?.oldData === "kept" && h.oldFolder === "present", said(h));
    const busy = admin();
    expect("refused while a server holds the store", busy.exitCode !== 0 && existsSync(join(data, "rooms")), busy.stdout.toString() + busy.stderr.toString());
    await s.stop();
    const r = admin();
    expect("with the server stopped: steps 1 to 8, rooms renamed", r.exitCode === 0 && !existsSync(join(data, "rooms")) && readFacts(data)?.rooms?.wipe?.state === "renamed", r.stdout.toString() + r.stderr.toString());
    s = await start(plain.current, data);
    const w = await s.until(h => h.oldData === "wiped");
    expect("the server removes the hidden folder at its next start: the same fact as a flagged wipe", w?.oldData === "wiped" && !readdirSync(data).some(e => e.startsWith(".rooms-wiped-")), said(w));
    await s.stop();
  }
}
rmSync(T, { recursive: true, force: true });
console.log(`\nwipe checks test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
