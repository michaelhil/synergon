// No Chrome outlives the tool that started it (tools/chrome.ts), and no page that hangs holds a tool for ever (Page.call in
// tools/render.ts). Each case starts a stand-in tool that opens a page in its own Chrome, ends that tool in one way, and
// counts the processes that still use its profile folder.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { sweepProfiles } from "./chrome.ts";

const TOOL = `
  import { Browser } from ${JSON.stringify(join(import.meta.dir, "render.ts"))};
  import { spawn } from "node:child_process";
  const how = process.env.HOW, b = await Browser.launch(), p = await b.page("data:text/html,<p>hello"), chrome = b.chrome;
  const said = await p.evaluate("document.body.textContent");
  let helper = 0; if (how === "helper") { const h = spawn("sleep", ["30"], { stdio: "ignore", detached: true }); h.unref(); helper = h.pid; }
  console.log(JSON.stringify({ pid: chrome.child.pid, profile: chrome.profile, said, helper }));
  if (how === "close") { await b.close(); process.exit(0); }
  if (how === "leave") process.exit(3);
  if (how === "throw") throw new Error("a check that breaks");
  if (how === "hang") {
    const t = performance.now(), errors = [];
    await p.evaluate("new Promise(() => {})", 400).catch(e => errors.push(e.message));
    await p.evaluate("for (;;);", 400).catch(e => errors.push(e.message));
    await p.waitFor("document.body", "the body of a page that hangs", 300).catch(e => errors.push(e.message));
    process.kill(chrome.child.pid, "SIGKILL");
    await p.evaluate("1").catch(e => errors.push(e.message));
    console.log(JSON.stringify({ errors, ms: performance.now() - t })); await b.close(); process.exit(0);
  }
  await new Promise(() => {});`;
/** Processes whose command line names this profile folder (Chrome and its helpers). */
const users = (profile: string) => Bun.spawnSync(["pgrep", "-f", "--", `user-data-dir=${profile}`]).stdout.toString().trim().split("\n").filter(Boolean).length;
async function start(how: string, env: Record<string, string> = {}) {
  const p = Bun.spawn([process.execPath, "-e", TOOL], { stdout: "pipe", stderr: "ignore", env: { ...process.env, ...env, HOW: how } });
  const r = p.stdout.getReader(), d = new TextDecoder(); let text = "";
  const line = async () => { while (!text.includes("\n")) { const { value, done } = await r.read(); if (done) throw new Error("the stand-in tool ended without a word: " + text); text += d.decode(value); } const i = text.indexOf("\n"), l = text.slice(0, i); text = text.slice(i + 1); return JSON.parse(l); };
  const first = await line() as { pid: number; profile: string; said: string; helper: number };
  return { p, line, ...first };
}
/** Milliseconds until nothing uses the profile any more, or -1 after 5 s. */
async function goneAfter(profile: string) { const t = performance.now(); while (performance.now() - t < 5000) { if (!users(profile)) return Math.round(performance.now() - t); await Bun.sleep(20); } return -1; }

for (const [name, how, signal] of [["SIGTERM", "wait", "SIGTERM"], ["SIGINT", "wait", "SIGINT"], ["SIGKILL", "wait", "SIGKILL"], ["SIGKILL while another child of the tool lives on", "helper", "SIGKILL"],
  ["process.exit without close()", "leave", ""], ["an error nobody caught", "throw", ""], ["close()", "close", ""]] as const) test(`no Chrome is left after ${name}`, async () => {
  const t = await start(how);
  expect(t.said).toBe("hello");
  if (signal) { expect(users(t.profile)).toBeGreaterThan(0); process.kill(t.p.pid, signal); }
  await t.p.exited;
  const ms = await goneAfter(t.profile);
  if (process.env.SHOW) console.log(`${name}: every process gone after ${ms} ms, profile ${existsSync(t.profile) ? "left for the next launch" : "removed"}`);
  if (t.helper) process.kill(t.helper, "SIGKILL");
  if (ms < 0) { try { process.kill(-t.pid, "SIGKILL"); } catch { /* gone */ } rmSync(t.profile, { recursive: true, force: true }); }   // a failing case leaves no Chrome either
  expect(ms).toBeGreaterThanOrEqual(0);
  // only a tool that is killed outright cannot remove the folder itself; the next launch does
  if (signal === "SIGKILL") { expect(sweepProfiles()).toContain(basename(t.profile)); }
  expect(existsSync(t.profile)).toBe(false);
}, 60_000);

test("what cannot hold a pipe of ours ends with us all the same, and is left alone when called off", async () => {
  const run = async (end: string) => {
    const p = Bun.spawn([process.execPath, "-e", `import { whenGone, KILL_TREE } from ${JSON.stringify(join(import.meta.dir, "lifeline.ts"))}; import { spawn } from "node:child_process";
      const c = spawn("bash", ["-c", "sleep 41 & wait"], { stdio: "ignore", detached: true }); c.unref(); const off = whenGone(KILL_TREE, String(c.pid)); console.log(c.pid); ${end}`], { stdout: "pipe", stderr: "inherit" });
    const { value } = await p.stdout.getReader().read(), pid = Number(new TextDecoder().decode(value).trim());
    return { p, pid, alive: () => { try { process.kill(pid, 0); return true; } catch { return false; } } };
  };
  const killed = await run("await new Promise(() => setInterval(() => {}, 1000));"); expect(killed.alive()).toBe(true); killed.p.kill("SIGKILL"); await killed.p.exited;
  for (let i = 0; i < 100 && killed.alive(); i++) await Bun.sleep(20); expect(killed.alive()).toBe(false);
  const calledOff = await run("off(); await new Promise((r) => setTimeout(r, 300));"); await calledOff.p.exited; await Bun.sleep(300);
  expect(calledOff.alive()).toBe(true); process.kill(-calledOff.pid, "SIGKILL");   // its whole group at once: bash ends by itself when its sleep does
}, 30_000);

test("a page that hangs, and a browser that dies, end the wait with a message", async () => {
  const t = await start("hang", { SYNERGON_ANSWER_MS: "1500" }), { errors, ms } = await t.line() as { errors: string[]; ms: number };
  await t.p.exited;
  expect(errors[0]).toBe("the page has not answered for 0.4 s (it hangs): Runtime.evaluate of new Promise(() => {})");
  expect(errors[1]).toContain("has not answered for 0.4 s (it hangs): Runtime.evaluate of for (;;);");
  expect(errors[2]).toContain("timeout waiting for the body of a page that hangs (the page has not answered for");
  expect(errors[3]).toContain("the browser or its page is gone");
  expect(ms).toBeLessThan(15_000);
}, 60_000);

test("the sweep removes only folders whose note names two ended processes", () => {
  const dir = mkdtempSync(join(tmpdir(), "sweep-test-")), ended = Bun.spawnSync(["true"]).pid;
  const folder = (name: string, note?: object) => { mkdirSync(join(dir, name)); if (note) writeFileSync(join(dir, name, "synergon-owner.json"), JSON.stringify(note)); };
  try {
    folder("synergon-render-old", { tool: ended, chrome: ended });
    folder("synergon-render-tool-runs", { tool: process.pid, chrome: ended });
    folder("synergon-render-chrome-runs", { tool: ended, chrome: process.pid });
    folder("synergon-render-no-note"); folder("synergon-scene-data"); folder("synergon-render-odd-note", {}); folder("someone-else", { tool: ended, chrome: ended });
    expect(sweepProfiles(dir)).toEqual(["synergon-render-old"]);
    for (const f of ["synergon-render-tool-runs", "synergon-render-chrome-runs", "synergon-render-no-note", "synergon-scene-data", "synergon-render-odd-note", "someone-else"]) expect(existsSync(join(dir, f))).toBe(true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
