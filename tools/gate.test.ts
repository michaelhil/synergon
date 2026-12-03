// The gate around `bun run check` (tools/gate.ts): one check at a time, a time limit that ends what it started, the sleeps of the
// Mac, and the receipt that a release asks for.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveFolder } from "./dist.ts";
import { distDigest, failedChecks, holdLock, lockHolder, receiptRefusal, receiptsFor, runTool, sleepsIn, workingTree, writeReceipt, type CheckReceipt } from "./gate.ts";

const dir = mkdtempSync(join(tmpdir(), "gate-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (what: () => boolean, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await Bun.sleep(20)) if (what()) return true; return what(); };

describe("one check at a time", () => {
  const GATE = JSON.stringify(join(import.meta.dir, "gate.ts"));
  const holder = async (file: string, extra = "") => {
    const p = Bun.spawn([process.execPath, "-e", `import { holdLock, runTool } from ${GATE}; const l = await holdLock({ file: ${JSON.stringify(file)}, command: "bun run check --stand-in" }); l.note("after 'types'"); console.log("held"); ${extra} await Bun.sleep(60000);`], { stdout: "pipe", stderr: "inherit" });
    const r = p.stdout.getReader(), d = new TextDecoder(); let text = ""; while (!text.includes("held")) { const { value, done } = await r.read(); if (done) throw new Error("no lock"); text += d.decode(value); }
    return p;
  };
  test("a second one is told who runs, and gets the lock the moment the first is killed outright", async () => {
    const file = join(dir, "a.lock"), first = await holder(file), said: string[] = [];
    expect(lockHolder(file)).toMatchObject({ pid: first.pid, command: "bun run check --stand-in", now: "after 'types'" });
    await expect(holdLock({ file, command: "second", waitMs: 0 })).rejects.toThrow(`another check is running: pid ${first.pid} in `);
    const waiting = holdLock({ file, command: "third", say: (l) => said.push(l) });
    expect(await until(() => said.length > 0)).toBe(true);
    expect(said[0]).toContain("waiting: another check is running on this Mac: pid"); expect(said[0]).toContain("now: after 'types'");
    first.kill("SIGKILL"); await first.exited;
    const t = performance.now(), l = await waiting;
    expect(performance.now() - t).toBeLessThan(2000);
    expect(lockHolder(file)?.pid).toBe(process.pid);
    l.release(); expect(lockHolder(file)).toBeNull();
    const again = await holdLock({ file, command: "fourth", waitMs: 0 }); again.release();
  }, 30_000);
  test("a killed check takes the tool it was running with it", async () => {
    const pidFile = join(dir, "tool.pid"), first = await holder(join(dir, "b.lock"), `void runTool(["bash", "-c", "sleep 47 & echo $! > ${pidFile}; wait"], { limitMs: 60000 });`);
    let pid = 0; expect(await until(() => { try { pid = Number(readFileSync(pidFile, "utf8")); return pid > 0; } catch { return false; } })).toBe(true);
    expect(alive(pid)).toBe(true);
    first.kill("SIGKILL"); await first.exited;
    expect(await until(() => !alive(pid))).toBe(true);
  }, 30_000);
});

describe("a time limit that ends a tool", () => {
  test("a tool in time", async () => { const r = await runTool(["bash", "-c", "echo out; echo err >&2; exit 3"], { limitMs: 10_000 }); expect([r.ok, r.status, r.hung, r.stdout]).toEqual([false, 3, null, "out\n"]); expect(r.out).toContain("err"); });
  test("one that ignores SIGTERM, with a child of its own: both gone after the grace, and the message says what it did last", async () => {
    const f = join(dir, "stubborn.pids");
    const r = await runTool(["bash", "-c", `trap '' TERM; (trap '' TERM; echo $BASHPID >> ${f}; while :; do sleep 0.2; done) & echo $! > ${f}; echo "step 4: waiting for the tags"; wait; while :; do sleep 0.2; done`], { limitMs: 700, graceMs: 500 });
    expect(r.ok).toBe(false); expect(r.hung).toBe("no end after 1 s, so it hangs; stopped. The last it said: step 4: waiting for the tags");
    expect(r.seconds).toBeLessThan(5);
    const pids = readFileSync(f, "utf8").split("\n").map(Number).filter(Boolean);
    expect(pids.length).toBeGreaterThan(0); expect(await until(() => pids.every((p) => !alive(p)))).toBe(true);
  }, 20_000);
  test("a program that does not exist", async () => { const r = await runTool(["/no/such/program"], { limitMs: 5000 }); expect(r.ok).toBe(false); expect(r.out).toContain("/no/such/program"); });
});

test("the Mac's sleeps from pmset's log", () => {
  const log = ["2026-12-02 16:15:33 +0100 Sleep               \tEntering Sleep state due to 'Sleep Service Back to Sleep':TCPKeepAlive=active", "2026-12-02 16:16:17 +0100 DarkWake            \tDarkWake from Deep Idle", "2026-12-02 16:17:00 +0100 Assertions          \tPID 1 'x'",
    "2026-12-02 16:17:50 +0100 Sleep               \tEntering Sleep state due to 'Clamshell Sleep':TCPKeepAlive=active", "2026-12-02 16:18:29 +0100 Wake                \tWake from Deep Idle"].join("\n"), at = (t: string) => Date.parse(`2026-12-02T${t}+01:00`);
  expect(sleepsIn(log, at("16:00:00"), at("16:30:00")).map((s) => s.why)).toEqual(["Sleep Service Back to Sleep", "Clamshell Sleep"]);
  expect(sleepsIn(log, at("16:17:00"), at("16:30:00"))).toEqual([{ from: "2026-12-02T15:17:50.000Z", until: "2026-12-02T15:18:29.000Z", why: "Clamshell Sleep" }]);
  expect(sleepsIn(log, at("16:18:00"), at("16:18:10"))).toHaveLength(1);   // started in a sleep
  expect(sleepsIn(log, at("16:19:00"), at("16:30:00"))).toEqual([]);
});

describe("the receipt", () => {
  const base: CheckReceipt = { format: 1, result: "passed", complete: true, commit: "abc1234", tree: "t1", treeAtEnd: "t1", command: "check", started: "2026-12-02T18:00:00.000Z", finished: "2026-12-02T18:09:00.000Z", seconds: 540, versions: { bun: "1", chrome: "1", system: "1" },
    power: { start: "AC Power", end: "AC Power" }, sleeps: [], timingsVoid: false, checks: [{ name: "types", result: "ok", summary: "", seconds: 4 }, { name: "live screen content", result: "ok", summary: "", seconds: 40 }], dist: { revision: "abc1234", built: "2026-12-02T18:05:00Z", digest: "d1" } };
  const failed: CheckReceipt = { ...base, result: "failed", checks: [...base.checks.slice(0, 1), { name: "live screen content", result: "FAIL", summary: "", seconds: 40 }, { name: "several people", result: "FAIL", summary: "", seconds: 40 }] };
  const ask = (r: CheckReceipt[], forced: string[] = [], dist: string | null = "d1") => receiptRefusal(r, { dist, forced });
  test("only a whole, passed run on these files and this dist/ allows a release", () => {
    expect(ask([base])).toBeNull();
    expect(ask([])).toContain("there is no receipt of a whole `bun run check`");
    expect(ask([{ ...base, treeAtEnd: "t2" }])).toContain("files changed while the check");
    expect(ask([{ ...base, result: "aborted" }])).toContain("did not reach its end (last: live screen content)");
    expect(ask([{ ...base, dist: null }])).toContain("built no dist/");
    expect(ask([base], [], "d2")).toContain("dist/ is not the one that was checked");
    expect(ask([base], [], null)).toContain("dist/ is not the one that was checked");
  });
  test("the last run counts; an earlier pass does not", () => { expect(ask([base, failed])).toContain("failed: live screen content, several people"); expect(ask([failed, base])).toBeNull(); });
  test("--force-check must name exactly the failed checks", () => {
    expect(ask([failed], ["live screen content", "several people"])).toBeNull();
    expect(ask([failed], ["live screen content"])).toContain("failed: several people. Fix it, or");
    expect(ask([failed], ["live screen content", "several people", "types"])).toContain("--force-check names types, which did not fail");
    expect(ask([base], ["types"])).toContain("(nothing failed)");
    expect(ask([{ ...failed, treeAtEnd: "t2" }], ["live screen content", "several people"])).toContain("files changed");
    expect(failedChecks(failed)).toEqual(["live screen content", "several people"]);
  });
  test("kept in a folder, found by the tree; runs with --fast or of one asset do not count", () => {
    const d = join(dir, "receipts");
    writeReceipt(base, d); writeReceipt({ ...failed, started: "2026-12-02T19:00:00.000Z" }, d); writeReceipt({ ...base, started: "2026-12-02T20:00:00.000Z", complete: false }, d); writeReceipt({ ...base, started: "2026-12-02T21:00:00.000Z", tree: "t2" }, d);
    writeFileSync(join(d, "20270101T000000Z-broken.json"), "{");
    expect(readdirSync(d)).toContain("20261202T180000Z-full-passed.json");
    expect(receiptsFor("t1", d).map((r) => r.result)).toEqual(["passed", "failed"]); expect(receiptsFor(null, d)).toEqual([]); expect(receiptsFor("t1", join(dir, "none"))).toEqual([]);
  });
});

test("the hash of a distribution: every file and name counts, the deploy's own receipt does not", () => {
  const d = join(dir, "dist"); mkdirSync(join(d, "wiki"), { recursive: true }); expect(distDigest(d)).toBeNull();
  writeFileSync(join(d, "version.json"), "{}"); writeFileSync(join(d, "wiki", "a.html"), "a"); const one = distDigest(d);
  writeFileSync(join(d, "deploy-receipt.json"), "{}"); expect(distDigest(d)).toBe(one);
  writeFileSync(join(d, "wiki", "a.html"), "b"); expect(distDigest(d)).not.toBe(one);
});

test("the hash of the working folder is the commit's tree when nothing changed, and leaves the repository alone", () => {
  const git = (...a: string[]) => Bun.spawnSync(["git", "-C", join(import.meta.dir, ".."), ...a]).stdout.toString().trim();
  if (!git("rev-parse", "HEAD")) return;   // an export without a repository
  const staged = git("diff", "--cached", "--name-only"), tree = workingTree();
  expect(tree).toMatch(/^[0-9a-f]{40}$/); expect(git("diff", "--cached", "--name-only")).toBe(staged);
  expect(tree === git("rev-parse", "HEAD^{tree}")).toBe(git("status", "--porcelain") === "");
});

test("the stand-in site: a request the browser left is not a failure of the server's, a server that does not answer is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-stand-in-")), up = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch() { await Bun.sleep(1000); return new Response("texture"); } });
  const site = serveFolder(dir, "/", { api: "http://127.0.0.1:" + up.port });
  try {
    const leave = new AbortController(), left = fetch(site.origin + "/api/library/x/a.top.bin", { signal: leave.signal }).catch((e) => e.name);
    await Bun.sleep(200); leave.abort(); expect(await left).toBe("AbortError"); await Bun.sleep(300);
    expect(site.log).toEqual([]);
    expect((await fetch(site.origin + "/api/library/x/b.top.bin")).status).toBe(200);
    await up.stop(true);
    expect((await fetch(site.origin + "/api/library/x/c.top.bin")).status).toBe(502);
    expect(site.log.map((l) => l.status)).toEqual([200, 502]);
  } finally { await site.server.stop(true); await up.stop(true); rmSync(dir, { recursive: true, force: true }); }
}, 20_000);
