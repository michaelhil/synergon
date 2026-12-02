// A command that runs when this process is gone, however it ended (SIGKILL and a crash included): a small shell waits on a pipe
// whose other end only this process holds, and the system closes that pipe. For children that cannot hold such a pipe themselves:
// a Chrome opened with `open -g`, the tool of a check that was killed, and the built server, which must not end with its own stdin
// (systemd gives it /dev/null; three servers of 29 November were found still running, their starter long gone, debt report T-05).
import { spawn } from "node:child_process";

/** `script` gets `args` as $1, $2, …; the returned function calls it off. */
export function whenGone(script: string, ...args: string[]): () => void {
  if (process.platform === "win32") return () => {};
  const w = spawn("/bin/sh", ["-c", `trap "" HUP INT TERM; read -r line && exit 0; ${script}`, "synergon-watcher", ...args], { stdio: ["pipe", "ignore", "ignore"], detached: true });
  w.on("error", () => {}); w.stdin!.on("error", () => {});
  w.unref(); (w.stdin as { unref?: () => void }).unref?.();
  return () => { w.stdin!.end("ended\n"); };
}
/** Shell: ends a process and everything it started that still hangs from it. */
export const KILL_TREE = 'k() { for c in $(pgrep -P "$1"); do k "$c"; done; kill -9 "$1" 2>/dev/null; }; k "$1"';
