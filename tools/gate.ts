// What makes `bun run check` a gate a release can stand on (release review, 2026-12-02): one check at a time on this Mac, a
// time limit that really ends a tool, the facts about the machine, and a receipt that `bun run deploy` asks for.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { ROOT } from "./timeline.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------------------------------------ one check at a time
/** In a fixed folder, not $TMPDIR: that differs between a terminal, an app and a sandbox, and the lock must be one for the Mac. */
export const LOCK_FILE = process.env.SYNERGON_CHECK_LOCK || (process.platform === "win32" ? join(tmpdir(), "synergon-check.lock") : "/tmp/synergon-check.lock");
export interface Holder { pid: number; root: string; command: string; started: string; now?: string }
const whoFile = (file: string) => file + ".who.json";
export function lockHolder(file = LOCK_FILE): Holder | null { try { return JSON.parse(readFileSync(whoFile(file), "utf8")); } catch { return null; } }

/** Takes the machine-wide lock, waiting (and saying for whom) up to `waitMs`. The lock is an exclusive SQLite transaction on a
 *  small file: the operating system lets go of it when this process ends, however it ends, so nothing has to be cleaned up.
 *  Full checks that overlapped another session's failed in 6 of 9 runs, alone in 7 of 18 (1 and 2 December 2026). */
export async function holdLock(o: { file?: string; command: string; waitMs?: number; say?: (line: string) => void }): Promise<{ note(now: string): void; release(): void }> {
  const file = o.file ?? LOCK_FILE, say = o.say ?? ((l) => console.log(l)), until = Date.now() + (o.waitMs ?? 2 * 3600_000);
  const db = new Database(file, { create: true });
  db.exec("PRAGMA busy_timeout = 0");
  for (let told = 0; ; await sleep(500)) {
    try { db.exec("BEGIN EXCLUSIVE"); break; }
    catch (e: any) {
      if (!/SQLITE_BUSY/.test(String(e.code)) && !/locked/.test(String(e.message))) { db.close(); throw e; }
      const h = lockHolder(file), min = h ? Math.round((Date.now() - Date.parse(h.started)) / 60000) : 0;
      const who = h ? `pid ${h.pid} in ${h.root} (${h.command}, for ${min} min${h.now ? `, now: ${h.now}` : ""})` : "a run that has not said who it is";
      if (Date.now() >= until) { db.close(); throw new Error(`another check is running: ${who}`); }
      if (Date.now() - told > 60_000) { told = Date.now(); say(`waiting: another check is running on this Mac: ${who}. Two at a time make each other fail on time limits.`); }
    }
  }
  const me: Holder = { pid: process.pid, root: ROOT, command: o.command, started: new Date().toISOString() };
  const note = (now?: string) => { try { writeFileSync(whoFile(file), JSON.stringify({ ...me, now })); } catch { /* only the message of a waiting check */ } };
  note();
  let held = true;
  const release = () => { if (!held) return; held = false; rmSync(whoFile(file), { force: true }); try { db.exec("ROLLBACK"); db.close(); } catch { /* ending anyway */ } };
  process.on("exit", release);
  return { note, release };
}

// ------------------------------------------------------------------------------------------------ running a tool
const children = (): [number, number][] => (spawnSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).stdout ?? "").trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number) as [number, number]);
/** A process and everything it started that still hangs from it. */
export function processTree(root: number): number[] { const rows = children(), out = [root]; for (let i = 0; i < out.length; i++) for (const [p, parent] of rows) if (parent === out[i]) out.push(p); return out; }
const signal = (pids: number[], s: NodeJS.Signals) => { for (const p of pids) try { process.kill(p, s); } catch { /* gone */ } };
const running = new Set<ChildProcess>();
/** For a check that is itself stopped: its tools end with it. */
export function endTools() { for (const c of running) if (c.pid) signal(processTree(c.pid), "SIGKILL"); running.clear(); }

/** A shell that ends the tool in hand when this process is killed outright (its pipe then closes): the next check gets the lock
 *  at that moment and must not share the machine with the rest of this one. */
let orphanWatch: ChildProcess | null = null;
function watchOrphans(pid: number | "") {
  if (process.platform === "win32") return;
  orphanWatch ??= (() => {
    const w = spawn("/bin/sh", ["-c", 'trap "" HUP INT TERM; k() { for c in $(pgrep -P "$1"); do k "$c"; done; kill -9 "$1" 2>/dev/null; }; p=; while read -r l; do p=$l; done; [ -z "$p" ] || k "$p"', "synergon-check-watcher"], { stdio: ["pipe", "ignore", "ignore"], detached: true });
    w.unref(); (w.stdin as any)?.unref?.(); w.stdin?.on("error", () => {}); w.on("error", () => {});
    return w;
  })();
  orphanWatch.stdin?.write(`${pid}\n`);
}

export interface Ran { ok: boolean; status: number | null; out: string; stdout: string; seconds: number; hung: string | null }
/** Runs a tool to its end, or to `limitMs`: then SIGTERM to it and everything it started, and SIGKILL to what is left after
 *  `graceMs` (spawnSync's timeout sends one SIGTERM and then waits without end: a script with Playwright browsers was still there
 *  30 s later). `hung` then says what the tool printed last. The limits are safety nets, several times the usual duration, not
 *  speed limits: a busy Mac must not fail a check (debt report T-04). */
export async function runTool(cmd: string[], o: { limitMs: number; graceMs?: number; cwd?: string; env?: Record<string, string | undefined> }): Promise<Ran> {
  const t = performance.now(), child = spawn(cmd[0], cmd.slice(1), { cwd: o.cwd ?? ROOT, env: { ...process.env, ...o.env }, stdio: ["ignore", "pipe", "pipe"] });
  running.add(child); if (child.pid) watchOrphans(child.pid);
  let out = "", stdout = "", hung: string | null = null, failed = "";
  child.stdout!.setEncoding("utf8").on("data", (s: string) => { out += s; stdout += s; });
  child.stderr!.setEncoding("utf8").on("data", (s: string) => { out += s; });
  const status = await new Promise<number | null>((resolve) => {
    let grace: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      const last = out.trimEnd().split("\n").at(-1)?.trim().slice(0, 300);
      hung = `no end after ${Math.round(o.limitMs / 1000)} s, so it hangs; stopped. The last it said: ${last || "nothing"}`;
      const tree = child.pid ? processTree(child.pid) : [];
      signal(tree, "SIGTERM");
      grace = setTimeout(() => { signal([...new Set([...tree, ...(child.pid ? processTree(child.pid) : [])])], "SIGKILL"); setTimeout(() => resolve(null), 2000); }, o.graceMs ?? 5000);
    }, o.limitMs);
    const done = (code: number | null) => { clearTimeout(timer); clearTimeout(grace); resolve(code); };
    // the rest of the output comes before "close"; a grandchild that keeps the output open must not hold the check
    child.on("close", done); child.on("exit", (code) => setTimeout(() => done(code), 2000));
    child.on("error", (e) => { failed = e.message; clearTimeout(timer); resolve(null); });
  });
  running.delete(child); watchOrphans("");
  if (failed) out += `\n${cmd[0]}: ${failed}`;
  return { ok: status === 0 && !hung, status, out, stdout, seconds: (performance.now() - t) / 1000, hung };
}

// ------------------------------------------------------------------------------------------------ the machine
const say1 = (cmd: string, args: string[], env?: Record<string, string>) => { const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 60_000, maxBuffer: 1 << 28, env: env ? { ...process.env, ...env } : process.env }); return r.status === 0 ? r.stdout.trim() : ""; };
/** "AC Power", "Battery Power" (macOS), or "unknown". */
export const powerSource = () => /'([^']+)'/.exec(process.platform === "darwin" ? say1("pmset", ["-g", "batt"]) : "")?.[1] ?? "unknown";
/** Keeps the Mac from idling to sleep while this process runs (a closed lid still sleeps). */
export function stayAwake() { if (process.platform === "darwin") { const c = spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore", detached: true }); c.on("error", () => {}); c.unref(); } }

export interface Sleep { from: string; until: string; why: string }
/** The sleeps that overlap the time from `start` to `end` (ms), from the text of `pmset -g log`. */
export function sleepsIn(log: string, start: number, end: number): Sleep[] {
  const out: Sleep[] = []; let from: { at: number; why: string } | null = null;
  const add = (until: number) => { if (from && until > start && from.at < end) out.push({ from: new Date(from.at).toISOString(), until: new Date(until).toISOString(), why: from.why }); from = null; };
  for (const line of log.split("\n")) {
    const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d) (Sleep|Wake|DarkWake)\s+(.*)$/.exec(line);
    if (!m) continue;
    const at = Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`);
    if (m[5] === "Sleep") from ??= { at, why: /'([^']+)'/.exec(m[6])?.[1] ?? "unknown reason" }; else add(at);
  }
  if (from) add(end);
  return out;
}
/** The Mac's sleeps since `start`. The log takes 5 s to read, so it is read only when the system says it has woken since. */
export function sleepsSince(start: number): Sleep[] {
  if (process.platform !== "darwin") return [];
  const woke = Number(/sec = (\d+)/.exec(say1("sysctl", ["-n", "kern.waketime"]))?.[1] ?? 0) * 1000;
  if (woke < start) return [];
  const found = sleepsIn(say1("pmset", ["-g", "log"]), start, Date.now());
  return found.length ? found : [{ from: "unknown", until: new Date(woke).toISOString(), why: "the system woke during the run; its log names no sleep" }];
}
export const versions = (chrome: string | null) => ({ bun: `${Bun.version}+${Bun.revision.slice(0, 9)}`, chrome: chrome ? say1(chrome, ["--version"]) : "none", system: `${process.platform} ${process.arch} ${say1("uname", ["-r"])}` });

// ------------------------------------------------------------------------------------------------ what was checked
const git = (args: string[], env?: Record<string, string>) => say1("git", ["-C", ROOT, ...args], env) || null;
/** The git tree of the working folder as it is now, with changed and new files and without ignored ones; for a clean checkout it
 *  is the commit's own tree. Written to a temporary index and object store: the repository is not touched. */
export function workingTree(): string | null {
  const index = git(["rev-parse", "--path-format=absolute", "--git-path", "index"]), objects = git(["rev-parse", "--path-format=absolute", "--git-path", "objects"]);
  if (!index || !objects) return null;
  const dir = mkdtempSync(join(tmpdir(), "synergon-tree-"));
  try {
    if (existsSync(index)) copyFileSync(index, join(dir, "index"));
    mkdirSync(join(dir, "objects"));
    const env = { GIT_INDEX_FILE: join(dir, "index"), GIT_OBJECT_DIRECTORY: join(dir, "objects"), GIT_ALTERNATE_OBJECT_DIRECTORIES: objects };
    if (spawnSync("git", ["-C", ROOT, "add", "-A"], { env: { ...process.env, ...env } }).status !== 0) return null;
    return git(["write-tree"], env);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
/** One hash over every file of a distribution, its path and its bytes; the deploy's own receipt is not part of it. */
export function distDigest(dist: string): string | null {
  if (!existsSync(join(dist, "version.json"))) return null;
  const files: string[] = [], walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(relative(dist, p).split(sep).join("/")); } };
  walk(dist);
  const h = createHash("sha256");
  for (const f of files.filter((x) => x !== "deploy-receipt.json").sort()) h.update(f).update("\0").update(createHash("sha256").update(readFileSync(join(dist, f))).digest()).update("\0");
  return h.digest("hex");
}

// ------------------------------------------------------------------------------------------------ the receipt
export interface CheckReceipt {
  format: 1; result: "passed" | "failed" | "aborted";
  /** true for a whole `bun run check`: without --fast, --asset and --build */
  complete: boolean;
  commit: string | null; tree: string | null; treeAtEnd: string | null;
  command: string; started: string; finished: string; seconds: number;
  versions: { bun: string; chrome: string; system: string };
  power: { start: string; end: string };
  /** a run with a sleep says nothing about times, and a limit may have failed for that alone */
  sleeps: Sleep[]; timingsVoid: boolean;
  checks: { name: string; result: "ok" | "warn" | "FAIL"; summary: string; seconds: number }[];
  /** the distribution the run built and checked */
  dist: { revision: string; built: string; digest: string } | null;
}
export const RECEIPTS = join(ROOT, "work", "check-receipts");
export function writeReceipt(r: CheckReceipt, dir = RECEIPTS): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${r.started.replace(/[-:]/g, "").replace(/\.\d+/, "")}-${r.complete ? "full" : "part"}-${r.result}.json`);
  writeFileSync(file, JSON.stringify(r, null, 1) + "\n");
  for (const old of readdirSync(dir).filter((f) => f.endsWith(".json")).sort().slice(0, -40)) rmSync(join(dir, old), { force: true });
  return file;
}
/** The receipts of whole runs on this tree, oldest first. */
export function receiptsFor(tree: string | null, dir = RECEIPTS): CheckReceipt[] {
  if (!tree || !existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().flatMap((f) => { try { const r = JSON.parse(readFileSync(join(dir, f), "utf8")); return r.format === 1 && r.complete && r.tree === tree ? [r as CheckReceipt] : []; } catch { return []; } });
}
export const failedChecks = (r: CheckReceipt) => [...new Set(r.checks.filter((c) => c.result === "FAIL").map((c) => c.name))];
/** Why the last whole check of this tree does not allow its release, or null. `forced`: the failed checks the releaser accepts by
 *  name (`--force-check`); they must be exactly the ones that failed, so nobody waves through a failure they have not read. */
export function receiptRefusal(receipts: CheckReceipt[], want: { dist: string | null; forced: string[] }): string | null {
  const r = receipts.at(-1);
  if (!r) return "there is no receipt of a whole `bun run check` of exactly these files (work/check-receipts/). Run `bun run deploy --dry-run` (or `bun run check`) first";
  if (r.treeAtEnd !== r.tree) return `files changed while the check of ${r.started} ran, so it says nothing about either state; run it again`;
  if (r.result === "aborted") return `the check of ${r.started} did not reach its end${r.checks.length ? ` (last: ${r.checks.at(-1)!.name})` : ""}; run it again`;
  const failed = failedChecks(r), open = failed.filter((n) => !want.forced.includes(n)), odd = want.forced.filter((n) => !failed.includes(n));
  if (open.length) return `the check of ${r.started} failed: ${open.join(", ")}. Fix it, or, having read why it failed, release in spite of it with --force-check ${JSON.stringify(failed.join(","))}; that is written into the deploy receipt`;
  if (odd.length) return `--force-check names ${odd.join(", ")}, which did not fail in the check of ${r.started}${failed.length ? ` (failed: ${failed.join(", ")})` : " (nothing failed)"}`;
  if (!r.dist) return `the check of ${r.started} built no dist/`;
  if (r.dist.digest !== want.dist) return `dist/ is not the one that was checked at ${r.started} (${r.dist.revision}, built ${r.dist.built}): it was built again or changed since; run the check again`;
  return null;
}
