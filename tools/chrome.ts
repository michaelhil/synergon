// Starts Chrome so that it ends with the tool that started it, however that tool ends, and leaves no profile folder.
// Every tool here that starts its own Chrome uses launchChrome (tools/browser-lifeline.test.ts kills a parent to prove it).
//
// Why: five Chromes of 25 November 2026 were still running a week later, each at 2 % of a core, and on 2026-12-02 a tool
// stopped with SIGTERM or SIGKILL still left its Chrome behind (debt report T-05): Chrome is started in its own process
// group, so that close() can end the whole group, and nothing told it that its parent was gone.
//
// The lifelines, each covering what the one before it cannot:
//   1. close(): SIGTERM, then SIGKILL for the group after a second, then the profile folder.
//   2. an exit handler, and handlers for SIGINT, SIGTERM and SIGHUP that lead to it: the same, at once.
//   3. --remote-debugging-pipe: Chrome reads commands from a pipe whose other end only this process holds. When this
//      process ends in any way (SIGKILL, a crash), the system closes the pipe and Chrome ends by itself (20 to 42 ms
//      after either signal, also with another child of the tool still running; release review, 2026-12-02). Commands
//      still travel over the port (DevToolsActivePort); nothing is ever sent through the pipe.
//      A window opened with `open -g` (a measurement in a headed Chrome, which must not take the focus) is started by the
//      system and can hold no pipe of ours: there tools/lifeline.ts waits on such a pipe and ends that Chrome.
//   4. the profile folder that (3) leaves behind carries the process ids of its tool and its Chrome; the next launch
//      removes the folders whose tool and Chrome are both gone. Folders without that note are never touched.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { whenGone } from "./lifeline.ts";

const OWNER = "synergon-owner.json";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };
const remove = (dir: string) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* a file still being written: the next launch removes the folder */ } };

export interface Chrome { child: ChildProcess; port: number; profile: string; close(): Promise<void> }
/** Chromes of this process that are not closed yet: what the exit handler ends. The entries also keep the pipes referenced. */
const open = new Set<{ end: () => void }>();
let watching = false;
function watchExit() {
  if (watching) return;
  watching = true;
  process.on("exit", () => { for (const c of [...open]) c.end(); });
  // a tool with its own handler for a signal decides itself when to leave
  for (const [signal, number] of [["SIGHUP", 1], ["SIGINT", 2], ["SIGTERM", 15]] as const) process.on(signal, () => { if (process.listenerCount(signal) === 1) process.exit(128 + number); });
}

/** Removes the profile folders whose note names a tool and a Chrome that are both gone. Returns their names. */
export function sweepProfiles(dir = tmpdir()): string[] {
  const gone: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith("synergon-")) continue;
    try {
      const { tool, chrome } = JSON.parse(readFileSync(join(dir, name, OWNER), "utf8"));
      if (!Number.isInteger(tool) || !Number.isInteger(chrome) || alive(tool) || alive(chrome)) continue;
      remove(join(dir, name)); gone.push(name);
    } catch { /* no note: not a profile of ours, or of a tool from before the note */ }
  }
  return gone;
}

/** What a Chrome of the checks may reach: this machine only. Every request to another host goes to a proxy that does not exist
 *  and fails (Chrome sends loopback, localhost and [::1], past any proxy), so that no check, and no live screen of a scene it
 *  opens, ever calls a site outside. */
export const LOCAL_ONLY = "--proxy-server=http://127.0.0.1:9";
/** Starts `binary` with `flags` (the page to open last) and a new profile folder, and waits for its debugging port. It reaches
 *  this machine only (LOCAL_ONLY) unless `outside`: a measurement of a page elsewhere (tools/startup-measure.ts --url), a look
 *  at the public site (tools/render.ts Browser.launch). `background` (macOS, a headed Chrome): opened behind other work with
 *  `open -g`. */
export async function launchChrome(o: { binary: string; flags: string[]; prefix?: string; background?: boolean; outside?: boolean }): Promise<Chrome> {
  sweepProfiles(); watchExit();
  const profile = mkdtempSync(join(tmpdir(), o.prefix ?? "synergon-render-"));
  const flags = ["--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, ...(o.outside ? [] : [LOCAL_ONLY]), ...o.flags];
  let child: ChildProcess, callOff = () => {};
  if (o.background) {
    child = spawn("open", ["-g", "-n", "-a", o.binary.replace(/\/Contents\/MacOS\/[^/]+$/, ""), "--args", ...flags], { stdio: "ignore" });
    callOff = whenGone('pkill -9 -f -- "user-data-dir=$1"; sleep 1; rm -rf -- "$1"', profile);
  } else {
    child = spawn(o.binary, ["--remote-debugging-pipe", ...flags], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    // held open and never used; an error on them is Chrome ending
    for (const pipe of [child.stdio[3], child.stdio[4]] as any[]) { pipe?.on?.("error", () => {}); pipe?.unref?.(); }
    (child.stdio[4] as any)?.resume?.();
  }
  let failed = ""; child.on("error", (e) => { failed = e.message; });
  try { writeFileSync(join(profile, OWNER), JSON.stringify({ tool: process.pid, chrome: child.pid ?? process.pid, command: basename(process.argv[1] ?? "") })); } catch { /* only the sweep needs it */ }

  const running = () => child.exitCode === null && child.signalCode === null;
  const kill = () => {
    if (o.background) { spawnSync("pkill", ["-9", "-f", "--", `user-data-dir=${profile}`]); return; }
    if (!child.pid || !running()) return;
    if (process.platform === "win32") { child.kill("SIGKILL"); return; }
    try { process.kill(-child.pid, "SIGKILL"); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e; }
  };
  const entry = { child, end: () => { open.delete(entry); try { kill(); } catch { /* leaving anyway */ } remove(profile); } };
  open.add(entry);
  const close = async () => {
    if (!open.has(entry)) return;
    if (!o.background) {
      child.kill();
      // a busy software GPU can keep Chromium alive after SIGTERM; the group holds this launch alone
      for (let i = 0; i < 10 && running(); i++) await sleep(100);
    }
    kill();
    for (let i = 0; i < 20 && running() && !o.background; i++) await sleep(50);
    open.delete(entry); remove(profile); callOff();
  };

  // A warm start takes well under a second; a cold start on a fresh CI runner can take several (a 5 s limit failed there
  // once), so wait up to 30 s.
  let port = 0;
  for (let i = 0; i < 1200 && !port && !failed && (o.background || running()); i++) { try { port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(25); } }
  if (!port) {
    const why = failed || (o.background || running() ? "Chromium did not open a debugging port within 30 s" : `Chromium ended before it opened a debugging port (code ${child.exitCode}, signal ${child.signalCode})`);
    await close(); throw new Error(`${why} (${existsSync(o.binary) ? o.binary : o.binary + " does not exist"})`);
  }
  return { child, port, profile, close };
}
