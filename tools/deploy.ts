// bun run deploy [--dry-run] [--allow-lint] [--allow-dirty] [--no-images] [--force-check "<name>,<name>"]
// bun run deploy --stored            read only: after the first round of housekeeping of the live release, wait for it and the
//                                    server's check after it, and check the stored data: every scene and version opens, nothing
//                                    stays on its build or is refused, every count 0
// bun run deploy --wipe-old-data     a deploy whose release wipes the old data folder <data>/rooms once (server/store-facts.ts):
//                                    only after the owner's word, only for the code the owner accepted (HEAD must be the
//                                    live release's revision), only while the live server reports the store scene-1 clean,
//                                    oldData kept and oldFolder present. It passes --wipe rooms to bun run check (hence
//                                    "wipe": ["rooms"] in dist/version.json); with --prepared too, dist/version.json must say so
// bun run deploy --prepared          upload, switch and check a dist/ that a `--dry-run` of the same commit has just built
//                                    and checked (the CI runs the two as separate steps, so that the deploy key is on disk
//                                    only while the network part runs; security review S9)
//   --config <file>  another settings file (default deploy.config.json), for a test server
//   --force-check "<name>,<name>"  release although these checks failed: exactly the failed ones, as the refusal prints them
//                    (with --prepared too). Written into the receipt and the timeline. Nothing else gets past a failed check.
//
// Publishes the viewer, the model and the wiki (the folder dist/ that `bun run dist` assembles) to a plain static web
// server over SSH. Every deployment is a new, complete release folder; the live site is a symlink that is switched to the
// new folder in one atomic step, checked over HTTPS, and switched back if the check fails. Settings: deploy.config.json.
//
//   (a) refuse unless: `bun run wiki lint` passes (or --allow-lint); the git working tree has no
//       uncommitted change (or --allow-dirty; a folder that is not a git repository yet counts as uncommitted)
//   (b) bun run build; bun run render --set wiki (skipped with --no-images); bun run wiki index; bun run wiki build. If
//       these steps changed a committed file (regenerated images, the index), stop unless --allow-dirty: the site would
//       not match the commit. Then bun run check, which builds dist/ (tools/dist.ts, verified from the root / in headless
//       Chromium) and checks that very dist/, so nothing is built after the checks. Its receipt (work/check-receipts/,
//       tools/gate.ts) must say that every check passed on these files and that dist/ is still the one it checked;
//       --prepared asks for the same receipt.
//   (c) ssh <host> mkdir -p <remoteRoot>/releases; rsync -az --delete dist/ to <remoteRoot>/releases/<UTC time>-<revision>/
//   (d) ln -sfn <release> <remoteRoot>/current.tmp && mv -T <remoteRoot>/current.tmp <remoteRoot>/current
//   (e) over HTTPS: <publicUrl> is 200 and HTML (https://synergon.mightwork.ai/); <publicUrl>version.json equals
//       dist/version.json; the GLB under <publicUrl>asset/ has the local size and SHA-256; <publicUrl>wiki/ and two wiki
//       pages are 200;
//       <publicUrl>server/server.js does not answer 200 (the server's code is in the release but never served); and for
//       a release with a server (version.json has a `server` entry) <publicUrl>api/health reports the deployed revision
//       within 20 s, polled every second (any 404 or other answer after 20 s fails and switches back), then, read only,
//       the scene API: the health's format, GET api/workspaces (the shared workspace), its tree with a scene, that
//       scene's meta, api/catalog (the editions pinned in version.json), api/commands, llms.txt and the homepage's
//       release-entry (sceneChecks; a release from before the scene API, returned to, is checked by its health). Before the
//       switch, a release with a server first asks <publicUrl>api/health: a 404 means the web server has no route for
//       the API, hence no 404 rule for server/ either, and the deploy stops before the upload (run setup-server.sh
//       --apply on the host first). On any failure the symlink goes back to the previous release, that is checked again, and the command
//       exits non-zero; unless the failed release may have written data that the previous one cannot read (version.json
//       writes, switchBackRefusal): then it stays live, and the command says so and what to do. The previous release's
//       version.json is read before the switch, so that this is said before anything changes. After a successful check every
//       other release folder is deleted: only the live release stays on the server (the owner, 2026-12-02). To go back, deploy
//       the older commit again (about ten minutes with the check).
//   (f) prints a summary and writes dist/deploy-receipt.json.
//
//   --dry-run    do every local step for real, then print the exact remote commands and HTTPS checks without running them
//
// What this script expects of the server; it never reads or changes web-server configuration:
//   - `host` is an SSH alias (~/.ssh/config) that logs in without a password prompt and may write under remoteRoot;
//     the server has rsync and GNU coreutils (mv -T).
//   - a static file server serves the directory <remoteRoot>/current (following the symlink, resolved per request) at
//     the URL path of publicUrl (the root /; a sub-path works too), serves index.html for a folder and redirects a
//     folder without its trailing slash (and, under a sub-path, the sub-path without its slash). Recommended: the header
//     X-Robots-Tag: noindex.
//   - for a release with a server: <publicUrl>server/* answers 404 and <publicUrl>api/* goes to the Synergon server
//     (the path is not changed); the service restarts from the new release by itself after the switch.
//     The site block for Caddy is deploy/synergon.caddy; the host is set up by deploy/setup-server.sh.
// Server layout:
//   <remoteRoot>/releases/<YYYYMMDDTHHMMSSZ>-<revision>/   one folder per deployment, never changed after upload
//   <remoteRoot>/current -> <remoteRoot>/releases/<…>      what the web server shows
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, timeline } from "./timeline.ts";
import { sourceRevision } from "./version.ts";
import { lintWiki, formatFinding } from "./wiki.ts";
import { distDigest, failedChecks, receiptRefusal, receiptsFor, workingTree } from "./gate.ts";
import { SCENE_FORMAT } from "../shared/scene.ts";
import { frameSrcMeta } from "../server/live-apps.ts";

interface Config { host: string; remoteRoot: string; publicUrl: string }
interface Check { what: string; url: string; ok: boolean; detail: string; required: boolean }
interface Step { step: string; seconds: number; ok: boolean; note?: string }

const args = process.argv.slice(2), flag = (n: string) => args.includes(n);
const dryRun = flag("--dry-run"), allowLint = flag("--allow-lint"), allowDirty = flag("--allow-dirty"), noImages = flag("--no-images"), prepared = flag("--prepared");
const known = ["--dry-run", "--allow-lint", "--allow-dirty", "--no-images", "--config", "--prepared", "--force-check", "--stored", "--wipe-old-data"];
const wipeOldData = flag("--wipe-old-data");
const configArg = args.includes("--config") ? args[args.indexOf("--config") + 1] : undefined;
const forcedArg = args.includes("--force-check") ? args[args.indexOf("--force-check") + 1] ?? "" : undefined, forced = (forcedArg ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/** The distribution to publish (another one only in tools/deploy-tests/switch-back.test.sh). */
const DIST = process.env.SYNERGON_DIST_TEST_DIR || join(ROOT, "dist");
const RELEASE_NAME = /^\d{8}T\d{6}Z-[A-Za-z0-9._+-]+$/;
const SSH_OPTS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20"];
const t0 = performance.now(), steps: Step[] = [];
const secs = (from: number) => (performance.now() - from) / 1000;
const q = (s: string) => (/^[A-Za-z0-9_./:=@%+-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);   // shell quoting for printed and remote commands
const say = (s = "") => console.log(s);
const heading = (s: string) => say(`\n── ${s}`);
function stop(message: string, code = 1): never { console.error(`\ndeploy: ${message}`); timeline("deploy failed", secs(t0), message.split("\n")[0]); process.exit(code); }

if (import.meta.main && forcedArg !== undefined && (!forced.length || forcedArg.startsWith("--"))) stop('--force-check needs the names of the failed checks, for example --force-check "live screen content"', 2);
if (import.meta.main) for (const a of args.filter((x) => x !== configArg && x !== forcedArg)) if (!known.includes(a)) stop(`unknown option ${a} (known: ${known.join(", ")})`, 2);

// ------------------------------------------------------------------------------------------------ configuration
export function loadConfig(): Config {
  const file = configArg ? resolve(ROOT, configArg) : join(ROOT, "deploy.config.json");
  if (!existsSync(file)) stop(`${configArg ?? "deploy.config.json"} is missing (host, remoteRoot, publicUrl)`);
  const c = JSON.parse(readFileSync(file, "utf8"));
  const bad: string[] = [];
  if (typeof c.host !== "string" || !/^[A-Za-z0-9._@-]+$/.test(c.host)) bad.push("host must be an SSH alias or user@host without spaces");
  if (typeof c.remoteRoot !== "string" || !/^\/[A-Za-z0-9._/-]+[A-Za-z0-9._-]$/.test(c.remoteRoot) || c.remoteRoot.split("/").filter(Boolean).length < 2 || c.remoteRoot.includes("..")) bad.push("remoteRoot must be an absolute folder at least two levels deep, such as /srv/synergon");
  if (typeof c.publicUrl !== "string" || !/^(https:\/\/[^/]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)\/(.+\/)?$/.test(c.publicUrl)) bad.push("publicUrl must start with https:// (plain http only for a local test server) and end with /");
  if (bad.length) stop("deploy.config.json: " + bad.join("; "));
  return { host: c.host, remoteRoot: c.remoteRoot, publicUrl: c.publicUrl };
}

// ------------------------------------------------------------------------------------------------ running things
/** A local command, its output shown as it runs. */
function local(step: string, cmd: string[]): boolean {
  heading(`${step}: ${cmd.map(q).join(" ")}`);
  const s = performance.now(), r = spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, stdio: "inherit", env: process.env });
  const ok = r.status === 0;
  steps.push({ step, seconds: secs(s), ok }); timeline(`deploy: ${step}${ok ? "" : " failed"}`, secs(s), cmd.join(" "));
  return ok;
}
/** Every remote command that was (or, in a dry run, would be) run, in order. */
const remoteLog: string[] = [];
function sshCommand(cfg: Config, command: string) { return ["ssh", ...SSH_OPTS, cfg.host, command]; }
/** A command on the server. In a dry run it is printed, not run, and `dry` is returned in place of its output. */
function remote(cfg: Config, command: string, opts: { dry?: string; mayFail?: boolean } = {}): { ok: boolean; out: string } {
  const cmd = sshCommand(cfg, command), shown = cmd.map(q).join(" ");
  remoteLog.push(shown);
  if (dryRun) { say(`  would run: ${shown}`); return { ok: true, out: opts.dry ?? "" }; }
  say(`  $ ${shown}`);
  const r = spawnSync(cmd[0], cmd.slice(1), { encoding: "utf8" });
  if (r.status !== 0 && !opts.mayFail) stop(`remote command failed (exit ${r.status}): ${shown}\n${(r.stderr || r.stdout || "").trim()}`);
  return { ok: r.status === 0, out: (r.stdout ?? "").trim() };
}

// ------------------------------------------------------------------------------------------------ the server side
const releasesDir = (cfg: Config) => `${cfg.remoteRoot}/releases`;
/** Atomic switch of the symlink `current` to an absolute release path. */
const switchCommand = (cfg: Config, target: string, quote = true) => `ln -sfn ${quote ? q(target) : target} ${q(cfg.remoteRoot + "/current.tmp")} && mv -T ${q(cfg.remoteRoot + "/current.tmp")} ${q(cfg.remoteRoot + "/current")}`;
function currentRelease(cfg: Config, dry: string): string | null {
  // the link is written with an absolute target; a relative one (made by hand) is read relative to remoteRoot
  const r = remote(cfg, `readlink ${q(cfg.remoteRoot + "/current")} || true`, { dry });
  const target = (r.out.startsWith("/") ? r.out : r.out ? `${cfg.remoteRoot}/${r.out}` : "").replace(/\/+$/, "").replace(/\/\.\//g, "/");
  return target.startsWith(releasesDir(cfg) + "/") && RELEASE_NAME.test(target.slice(releasesDir(cfg).length + 1)) ? target : null;
}
function listReleases(cfg: Config, dry: string[]): string[] {
  const r = remote(cfg, `ls -1 ${q(releasesDir(cfg))}`, { dry: dry.join("\n") });
  return r.out.split("\n").map((s) => s.trim()).filter((s) => RELEASE_NAME.test(s)).sort();
}

// ------------------------------------------------------------------------------------------------ checking the live site
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string, opts: { redirect?: RequestRedirect } = {}) {
  return fetch(url, { redirect: opts.redirect ?? "follow", headers: { "cache-control": "no-cache", "user-agent": "synergon-deploy-check" }, signal: AbortSignal.timeout(30000) });
}
/** How long the server of a new release may take to answer. */
export const HEALTH_MS = 20_000;
/** Checks of the live site. `expect` says what version.json must be and how big the model is; `healthMs` is shorter only in the
 *  tests of these checks, which wait it out twice. */
/** `expect.back`: the release switched back to after a failed deploy; its health may lack counts that came after it (storedData). */
export async function verifySite(cfg: Config, expect: { version: any; glb: { path: string; bytes: number; sha256: string }; wikiPages: string[]; back?: boolean }, healthMs = HEALTH_MS): Promise<Check[]> {
  const u = cfg.publicUrl, bust = `?check=${Date.now()}`, out: Check[] = [];
  const attempt = async (what: string, url: string, required: boolean, fn: () => Promise<string | true>) => {
    let detail = "";
    for (let i = 0; i < 3; i++) {
      try { const r = await fn(); if (r === true) { out.push({ what, url, ok: true, detail: "ok", required }); return; } detail = r; }
      catch (e: any) { detail = e?.message ?? String(e); }
      await sleep(1000);
    }
    out.push({ what, url, ok: false, detail, required });
  };
  const html = (what: string, url: string, required = true) => attempt(what, url, required, async () => {
    const r = await get(url), type = r.headers.get("content-type") ?? "", body = await r.text();
    if (r.status !== 200) return `HTTP ${r.status}`;
    if (!type.includes("text/html")) return `content-type ${type || "missing"}`;
    return /<html/i.test(body) ? true : "the answer is not an HTML page";
  });
  await html("viewer page", u);
  // live screen content: a release limits what its frames may load with the meta tag made from server/live-apps.json, on the homepage and on a scene's page alike, and with no other policy
  await attempt("frame-src meta tag of server/live-apps.json (homepage and workspaces/<id>)", u, true, async () => {
    for (const p of ["", "workspaces/deploy-check"]) {
      const r = await get(u + p + bust), body = await r.text();
      if (p && r.status !== 200) continue;   // a scene's page that is not the viewer page has its own (warning) check below
      if (body.split("Content-Security-Policy").length !== 2 || !body.includes(frameSrcMeta())) return `${u + p} does not carry exactly ${frameSrcMeta()}`;
    }
    return true;
  });
  await attempt("version.json is the expected one", u + "version.json" + bust, true, async () => {
    const r = await get(u + "version.json" + bust);
    if (r.status !== 200) return `HTTP ${r.status}`;
    const live = await r.json();
    return JSON.stringify(live) === JSON.stringify(expect.version) ? true : `live ${live?.short ?? "?"} (built ${live?.built ?? "?"}), expected ${expect.version.short} (built ${expect.version.built})`;
  });
  await attempt("model (GLB): size and SHA-256", u + expect.glb.path, true, async () => {
    const r = await get(u + expect.glb.path);
    if (r.status !== 200) return `HTTP ${r.status}`;
    const buf = Buffer.from(await r.arrayBuffer()), sha = createHash("sha256").update(buf).digest("hex");
    return buf.length === expect.glb.bytes && sha === expect.glb.sha256 ? true : `${buf.length} bytes, sha256 ${sha.slice(0, 12)}…; expected ${expect.glb.bytes} bytes, ${expect.glb.sha256.slice(0, 12)}…`;
  });
  await html("wiki start page", u + "wiki/");
  for (const p of expect.wikiPages) await html(`wiki page ${p}`, u + "wiki/" + p);
  // the server's code is in every release with a server, and the web server must never hand it out
  await attempt("server code not served (server/server.js, server/, server)", u + "server/server.js", true, async () => {
    for (const p of ["server/server.js", "server/", "server"]) {
      const r = await get(u + p + bust, { redirect: "manual" }); await r.arrayBuffer();
      if (r.status === 200) return `HTTP 200 for ${u + p}: the server's code is public; is the 404 rule for server/ in the web server's site block?`;
    }
    return true;
  });
  if (expect.version.server) {
    const health = await serverHealth(u, expect.version.revision, healthMs);
    out.push(health);
    // the scene API of this release (read only: the deploy never writes to the live site)
    if (health.ok) out.push(...(await sceneChecks(u, expect.version.server, !expect.back)));
  }
  // server behaviour the site relies on; reported, but not a reason to roll back
  const base = u.replace(/\/$/, "");
  if (new URL(u).pathname !== "/") {   // a site under a sub-path: the sub-path without its slash leads to the one with it
    await attempt(`${new URL(base).pathname} redirects to ${new URL(u).pathname}`, base, false, async () => {
      const r = await get(base, { redirect: "manual" }), to = r.headers.get("location") ?? "";
      return r.status >= 301 && r.status <= 308 && new URL(to, base).href === u ? true : `HTTP ${r.status}${to ? ` to ${to}` : ""}`;
    });
  }
  // a scene's address is a page of the viewer (the web server hands out index.html for workspaces/*)
  await attempt("workspaces/<scene id> gives the viewer page", u + "workspaces/deploy-check", false, async () => {
    const r = await get(u + "workspaces/deploy-check"), type = r.headers.get("content-type") ?? "", body = await r.text();
    return r.status === 200 && type.includes("text/html") && /<html/i.test(body) ? true : `HTTP ${r.status}${type ? `, ${type}` : ""}`;
  });
  await attempt("wiki without the trailing slash redirects to wiki/", u + "wiki", false, async () => {
    const r = await get(u + "wiki", { redirect: "manual" }), to = r.headers.get("location") ?? "";
    return r.status >= 301 && r.status <= 308 && new URL(to, u + "wiki").href === u + "wiki/" ? true : `HTTP ${r.status}${to ? ` to ${to} (resolves to ${new URL(to, u + "wiki").href})` : ""}`;
  });
  await attempt("X-Robots-Tag: noindex", u, false, async () => { const h = (await get(u)).headers.get("x-robots-tag") ?? ""; return /noindex/i.test(h) ? true : `header ${h ? `is '${h}'` : "missing"} (the pages also carry a robots meta tag)`; });
  return out;
}
/** The order of the first rollout (design step 1): the host's route first, then a release with a server. */
export const FIRST_ROLLOUT = "the web server has no /api/ route, so it has no 404 rule for /server/ either, and this release would make server/server.js public. Order of the first rollout: (1) on the host, deploy/setup-server.sh --apply (the Caddy route and the 404 rule, then the service); (2) then deploy a release with server/; (3) then the health check passes. Nothing was switched.";
/** Before the switch (the old release still live): a release with a server needs the API route on the host. A 404 (no route) or no
 *  answer stops the deploy; 200 (an older server) or 502/503 (the route without a running service, as before the first server release) go on. */
export async function routeProbe(cfg: Pick<Config, "publicUrl">): Promise<{ ok: boolean; status: number | null; detail: string }> {
  const url = cfg.publicUrl + "api/health";
  try {
    const r = await fetch(url, { headers: { "cache-control": "no-cache", "user-agent": "synergon-deploy-check" }, signal: AbortSignal.timeout(10000), redirect: "manual" });
    await r.arrayBuffer();
    if (r.status === 404) return { ok: false, status: 404, detail: `GET ${url} answered 404: ${FIRST_ROLLOUT}` };
    return { ok: true, status: r.status, detail: `GET ${url} answered ${r.status}: the route is there` };
  } catch (e: any) { return { ok: false, status: null, detail: `GET ${url} did not answer (${e?.message ?? e}); without it the 404 rule for server/ cannot be confirmed, so nothing was switched` }; }
}
/** The Synergon server of a release: <publicUrl>api/health must report `revision` within 20 s (polled every second; the server of the release that was
 *  live before keeps answering until it notices the switch and systemd starts the new one). A 404 fails at once (the route has gone); anything else
 *  after 20 s (502, another revision) is a failure. */
async function serverHealth(u: string, revision: string, healthMs: number): Promise<Check> {
  const url = u + "api/health", within = `${healthMs / 1000} s`, what = `server: api/health reports revision ${revision} within ${within}`, t = Date.now();
  let detail = "no answer";
  for (;;) {
    try {
      const r = await fetch(url, { headers: { "cache-control": "no-cache", "user-agent": "synergon-deploy-check" }, signal: AbortSignal.timeout(5000) }), body = await r.text();
      if (r.status === 404) return { what, url, ok: false, detail: "HTTP 404: the web server has no route for the API", required: true };
      if (r.status === 200) {
        const live = (() => { try { return JSON.parse(body); } catch { return null; } })();
        if (live?.revision === revision) return { what, url, ok: true, detail: `ok after ${((Date.now() - t) / 1000).toFixed(1)} s`, required: true };
        detail = live ? `reports revision ${live.revision}` : "HTTP 200 but not JSON";
      } else detail = `HTTP ${r.status}`;
    } catch (e: any) { detail = e?.message ?? String(e); }
    if (Date.now() - t >= healthMs) return { what, url, ok: false, detail: `${detail} after ${within}`, required: true };
    await sleep(1000);
  }
}
/** The format of the scene API whose routes sceneChecks reads. */
export const ROOM_FORMAT = SCENE_FORMAT;
/** How long the stored data's check may take: it is asked every second until the server says it is done. The server opens every
 *  stored scene and named version once, 20 ms apart (LIMITS.selfCheckPauseMs): 112 scenes take about 3 s, so this ceiling is
 *  for some 20 000 of them. */
export const SELF_CHECK_MS = 600_000;
/** How long `--stored` waits for the first round of housekeeping (ten minutes after a start) and the check after it. */
export const STORED_MS = 30 * 60_000;
/** What a server's health says of its stored data (server/project-store.ts health and selfCheck, server/room-public-library.ts):
 *  every count of what it could not read (`store.skipped`), what its own look at every stored scene and named version found
 *  (`store.selfCheck`: unreadable, on a missing edition, read-only) and the stored releases it skipped. Each count must be 0
 *  (or false, where the public site says yes or no).
 *  `all` (the release being deployed, or the live one after its first round): every count must be there too, one missing is
 *  wrong. Otherwise (the release switched back to after a failed deploy) a count it does not report is named and does not
 *  fail: a release made before the count was there cannot report it. `done`: the look at every scene is over. */
/** The kinds of file the store counts when it cannot read one (server/project-store.ts health `skipped`). */
const SKIPPED_KINDS = ["projects", "scenes", "workspaces", "embedded"];
export function storedData(h: any, all = false): { done: boolean; wrong: string[]; unreported: string[] } {
  const c = h?.store?.selfCheck, skipped = h?.store?.skipped, wrong: string[] = [], unreported: string[] = [];
  const counts: [string, unknown][] = [
    // every kind of file the store reads, each required (an empty store.skipped reports none), and any other kind it names
    ...[...new Set([...SKIPPED_KINDS, ...(skipped && typeof skipped === "object" ? Object.keys(skipped) : [])])].map(k => [`store.skipped.${k}`, skipped?.[k]] as [string, unknown]),
    ["store.selfCheck.unreadable", c?.unreadable], ["store.selfCheck.missingEdition", c?.missingEdition], ["store.selfCheck.readOnly", c?.readOnly],
    ["library.releases.skipped", h?.library?.releases?.skipped],
  ];
  // the public site gives the store's counts as yes or no (store.skipped.*, selfCheck.*): false is as good as 0; a release before
  // that (e8c2690, switched back to) gives numbers
  for (const [what, n] of counts) if (n === undefined) (all ? wrong : unreported).push(all ? `${what} not reported` : what); else if (n !== 0 && n !== false) wrong.push(`${what} ${JSON.stringify(n)}`);
  return { done: c === undefined || c.done === true, wrong, unreported };
}
/** What the health says of the last round of housekeeping (server/room-api.ts health `store.house`): done, not stopped, no release record unread, and
 *  nothing stays on its build (the public site says yes or no, a local server a number; either is read). Each missing field
 *  is wrong. */
export function roundDone(h: any): string[] {
  const house = h?.store?.house, wrong: string[] = [];
  if (house?.done !== true) wrong.push(`store.house.done ${JSON.stringify(house?.done ?? "not reported")}`);
  if (house?.stopped !== undefined) wrong.push(`store.house.stopped ${JSON.stringify(house.stopped)}`);
  if (house?.unread === true) wrong.push("store.house.unread: a release record cannot be read, so nothing was deleted");
  if (house?.stay !== 0 && house?.stay !== false) wrong.push(house?.stay === true ? "store.house.stay: some stay on their builds" : `store.house.stay ${JSON.stringify(house?.stay ?? "not reported")}`);
  return wrong;
}
/** Asks for the health every second until `ready` says it is the one to judge, then judges it. `waiting`: why it is not ready
 *  yet, if the health says (said to `say` each time it changes, and with the failure when the time is up). */
async function judgeStored(u: string, ms: number, ready: (h: any) => boolean, what: string, judge: (h: any) => { wrong: string[]; unreported: string[] }, waiting: (h: any) => string | undefined = () => undefined, say: (line: string) => void = () => {}): Promise<true | string | { note: string }> {
  let why: string | undefined;
  for (const t = Date.now(); ; await sleep(1000)) {
    const r = await get(u + "api/health"), h: any = r.status === 200 ? await r.json().catch(() => null) : (await r.arrayBuffer(), null);
    if (h && ready(h)) {
      const s = judge(h);
      if (s.wrong.length) return s.wrong.join(", ");
      return s.unreported.length ? { note: `ok; not reported by this release: ${s.unreported.join(", ")}` } : true;
    }
    const now = h ? waiting(h) : undefined;
    if (now && now !== why) say(`waiting: ${now}`);
    why = now;
    if (Date.now() - t >= ms) return `${what} was not done after ${Math.round(ms / 1000)} s${why ? `; ${why}` : ""}`;
  }
}
/** Why the first round and the check after it are not ready to judge, as far as the health says: never a count. */
export function storedWaiting(h: any): string | undefined {
  const house = h?.store?.house, c = h?.store?.selfCheck;
  if (house?.round === undefined) return "no round of housekeeping yet (the first comes ten minutes after the start)";
  if (house.done !== true && house.stopped === undefined && house.unread !== true) return house.scenesOpen === true ? "a round not done: scenes open (it is tried again ten minutes later)" : "a round not done";
  if (c?.round !== house.round || c?.done !== true) return "the check after the round is running";
  return undefined;
}
/** After the first round of housekeeping of a release (ten minutes after its start): waits for a round that is done or stopped
 *  and the server's look at the data after it (`store.house.round`, `store.selfCheck.round`), then the same checks as after the
 *  switch, every count required, and the round's (roundDone). Read only. `bun run deploy --stored`, in the release runbook. */
export async function verifyStored(u: string, ms = STORED_MS, o: { say?: (line: string) => void } = {}): Promise<Check> {
  const r = await judgeStored(u, ms, h => h?.store?.house?.round >= 1 && (h.store.house.done === true || h.store.house.stopped !== undefined || h.store.house.unread === true) && h.store.selfCheck?.round === h.store.house.round && h.store.selfCheck.done === true,
    "the first round of housekeeping and the check after it", h => { const s = storedData(h, true); return { wrong: [...s.wrong, ...roundDone(h)], unreported: [] }; }, storedWaiting, o.say);
  return { what: "server: after its first round of housekeeping, every stored scene and version opens and can be edited, every stored release verifies", url: u + "api/health", ok: r === true || typeof r === "object", detail: r === true ? "ok" : typeof r === "object" ? r.note : r, required: true };
}
/** The public scene API, read only: health format, the stored data as this release reads it, the shared workspace and one of its
 *  scenes, the installed editions, the command catalogue, the agent guide and the homepage. Every check is required. */
async function sceneChecks(u: string, server: { format: string; releases: { id: string; digest: string }[]; commands?: string[] }, all: boolean, selfCheckMs = SELF_CHECK_MS): Promise<Check[]> {
  const out: Check[] = [];
  const read = async (url: string) => {
    const r = await get(url), body: any = r.status === 200 ? await r.json().catch(() => null) : (await r.arrayBuffer(), null);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    if (body === null) throw new Error("HTTP 200 but not JSON");
    return body;
  };
  const check = async (what: string, url: string, fn: () => Promise<string | true | { note: string }>) => {
    try { const r = await fn(), ok = r === true || typeof r === "object"; out.push({ what, url, ok, detail: r === true ? "ok" : typeof r === "object" ? r.note : r, required: true }); return ok; }
    catch (e: any) { out.push({ what, url, ok: false, detail: e?.message ?? String(e), required: true }); return false; }
  };
  await check(`server: api/health reports the format ${server.format}`, u + "api/health", async () => {
    const h = await read(u + "api/health");
    return h.format === server.format ? true : `reports format ${h.format}`;
  });
  // the server's own look at every stored scene and version (server/project-store.ts selfCheck), what it could not read, and the
  // release store (component library step 4): every count it reports 0 (storedData)
  await check("server: every stored scene opens and can be edited, every stored release verifies", u + "api/health", () => judgeStored(u, selfCheckMs, h => storedData(h).done, "the stored data's check", h => storedData(h, all)));
  let ws = "", scene = "";
  const listed = await check("server: api/workspaces lists the shared workspace", u + "api/workspaces", async () => {
    const body = await read(u + "api/workspaces");
    if (!Array.isArray(body?.workspaces)) return "HTTP 200 but not a list of workspaces";
    if (body.workspaces.length !== 1 || typeof body.workspaces[0]?.id !== "string") return `expected the shared workspace alone, got ${body.workspaces.length} workspace(s)`;
    ws = body.workspaces[0].id;
    return true;
  });
  if (listed) await check("server: the shared workspace's tree has a scene", u + "api/workspaces/" + ws, async () => {
    const tree = await read(u + "api/workspaces/" + encodeURIComponent(ws));
    if (tree?.id !== ws || !Array.isArray(tree?.projects)) return "not the tree of the shared workspace";
    scene = tree.projects.flatMap((p: any) => Array.isArray(p?.scenes) ? p.scenes : [])[0]?.id ?? "";
    return scene ? true : "the shared workspace holds no scene (the server makes one at its first start)";
  });
  if (scene) await check("server: scene metadata names its workspace", u + "api/scenes/" + scene + "/meta", async () => {
    const meta = await read(u + "api/scenes/" + encodeURIComponent(scene) + "/meta");
    return meta?.id === scene && meta?.workspace?.id === ws && typeof meta?.project?.id === "string" ? true : "metadata does not match the scene";
  });
  await check("server: installed public room editions", u + "api/catalog", async () => {
    const { releases } = await read(u + "api/catalog");
    return Array.isArray(releases) && server.releases.every((pin) => releases.some((r: any) => r.id === pin.id && r.digest === pin.digest && String(r.modelUrl).startsWith("/api/library/")))
      ? true : "the catalog differs from version.json or its files are not under /api/library/";
  });
  await check("server: public scene command catalogue", u + "api/commands", async () => {
    const { commands } = await read(u + "api/commands");
    if (!Array.isArray(commands) || commands.some((c: any) => typeof c?.id !== "string" || c.id.startsWith("project."))) return "not a list of scene commands, or project commands in the scene catalogue";
    const served = commands.map((c: any) => c.id as string).sort();
    // the target's own list (version.json server.commands, written by tools/dist.ts); a release without one is the one
    // before rooms were made of parts, checked as then
    if (Array.isArray(server.commands)) return JSON.stringify(served) === JSON.stringify([...server.commands].sort()) ? true : `differs from version.json's server.commands: served ${served.filter((c) => !server.commands!.includes(c)).join(", ") || "nothing more"}, missing ${server.commands.filter((c) => !served.includes(c)).join(", ") || "nothing"}`;
    return ["instances.move", "assessment.run"].every((id) => served.includes(id)) ? true : "room or assessment commands missing";
  });
  await check("agent guide, homepage and public screening source", u + "llms.txt", async () => {
    const guide = await get(u + "llms.txt"), text = guide.ok ? await guide.text() : "";
    const home = await (await get(u)).text(), source = await get(u + "standards/workstation-screening.md");
    if (!text.includes("/api/scenes/") || text.includes("/api/room")) return `the agent guide (HTTP ${guide.status}) does not describe /api/scenes/`;
    if (!home.includes("/release-entry.js?v=")) return "the homepage does not load /release-entry.js?v=<tag>";
    return source.ok && (await source.text()).includes("#") ? true : `public criteria source HTTP ${source.status}`;
  });
  return out;
}
/** What the receipt records about the server, from the checks of one release. */
function serverStatus(checks: Check[], version: any): string {
  const c = checks.find((x) => x.what.startsWith("server: api/health"));
  if (!version.server) return "no server in this release";
  if (!c) return "not checked";
  return c.ok ? `running revision ${version.revision}` : `FAILED: ${c.detail}`;
}
const printChecks = (checks: Check[]) => { for (const c of checks) say(`  ${c.ok ? "ok  " : c.required ? "FAIL" : "warn"} ${c.what}${c.ok ? (c.detail !== "ok" ? ` (${c.detail})` : "") : `: ${c.detail}`}  (${c.url})`); };
const failedRequired = (checks: Check[]) => checks.filter((c) => !c.ok && c.required);
function printPlannedChecks(cfg: Config, glbPath: string, pages: string[], source: string, server: { revision: string } | null) {
  const u = cfg.publicUrl;
  for (const [what, url] of [["200, HTML", u], [`equals ${source}`, u + "version.json"], [`size and SHA-256 given in ${source}`, u + glbPath], ["200, HTML", u + "wiki/"], ...pages.map((p) => ["200, HTML", u + "wiki/" + p]), ["anything but 200 (the server's code is never served)", u + "server/server.js"], ["anything but 200 (also without the file name)", u + "server/"], ["anything but 200 (also without the slash)", u + "server"]]) say(`  would check: GET ${url}  → ${what}`);
  say(`  would check: GET ${u} and ${u}workspaces/deploy-check  → exactly the meta tag ${frameSrcMeta()} `);
  if (server) say(`  would check: GET ${u}api/health  → revision ${server.revision} within 20 s, asked every second (404 at once, or 502 or another revision after 20 s: a failure)`);
  if (server) {
    for (const [what, url] of [[`format ${ROOM_FORMAT}`, u + "api/health"], ["the shared workspace alone", u + "api/workspaces"], ["its projects, at least one scene", u + "api/workspaces/<shared id>"],
      ["the scene's workspace and project", u + "api/scenes/<scene id>/meta"], [`the editions pinned in ${source}, files under /api/library/`, u + "api/catalog"],
      [`exactly the command ids of ${source}'s server.commands (a release without them: instances.move and assessment.run), no project.* command`, u + "api/commands"], ["describes /api/scenes/", u + "llms.txt"], ["loads /release-entry.js?v=<tag>", u], ["200 with the criteria", u + "standards/workstation-screening.md"]])
      say(`  would check: GET ${url}  → ${what} (read only)`);
  }
  else say(`  (no api/health check: ${source} has no server entry)`);
  for (const [what, url] of [...(new URL(u).pathname !== "/" ? [["redirect to " + u + " (warning only)", u.replace(/\/$/, "")]] : []), ["the viewer page, 200 HTML (warning only)", u + "workspaces/deploy-check"], ["redirect to wiki/ (warning only)", u + "wiki"], ["X-Robots-Tag noindex (warning only)", u]]) say(`  would check: GET ${url}  → ${what}`);
}

// ------------------------------------------------------------------------------------------------ the way back of a failed deploy
/** Why the site must not go back from a release that failed its checks to the one before it (both version.json contents), or null:
 *  what was saved in between may hold something the older one cannot read, and a scene would no longer open, or the server not
 *  start.  The server itself changes nothing that is stored in its
 *  first ten minutes (server/housekeeping.ts), so the question is only about what people saved. */
export function switchBackRefusal(failed: { writes?: unknown }, target: { reads?: unknown }, failedName: string, targetName: string): string | null {
  const list = (x: unknown) => Array.isArray(x) ? x.map(String) : [], has = list(target.reads), lacks = list(failed.writes).filter((f) => !has.includes(f));
  return lacks.length ? `refusing to switch back: the new release ${failedName} writes ${lacks.join(", ")} into stored data and ${targetName} cannot read ${lacks.length > 1 ? "them" : "it"} (writes and reads in their version.json), so scenes saved since might not open there. Deploy a fixed release instead.` : null;
}

// ------------------------------------------------------------------------------------------------ the wipe of the old data
/** What the owner runs as an administrator when the flag cannot be used (server/store-facts.ts). */
export const ADMIN_WIPE = "sudo systemctl stop synergon-server && sudo -u synergon /opt/synergon/runtime/bun /srv/synergon/current/server/store-facts.js wipe --data /var/lib/synergon; sudo systemctl start synergon-server";
/** The health words under which a deploy with --wipe-old-data may go on (DESIGN-v7 amendments m7). */
export const WIPE_MAY = ["kept", "intent, untouched", "refused"];
/** Why --wipe-old-data must not be used now, or null: HEAD must be the live release's revision (the owner said yes to that
 *  code, and the wipe acts before the deploy's checks finish), and the live server must report the store scene-1, clean,
 *  oldData kept (or untouched, or refused) and the old folder present. Read only. */
export async function wipeGuard(u: string, head: { revision: string; dirty: boolean }): Promise<string | null> {
  const why: string[] = [];
  try {
    const live = await (await get(u + "version.json?check=" + Date.now())).json() as any;
    if (head.dirty || live?.revision !== head.revision) why.push(`HEAD is ${head.revision}${head.dirty ? " with uncommitted changes" : ""}, the live release is ${live?.revision ?? "unknown"}: deploy the accepted code first, then deploy that same commit again with the flag`);
  } catch (e: any) { why.push("the live version.json cannot be read: " + (e?.message ?? e)); }
  try {
    const h = await (await get(u + "api/health")).json() as any, stored = storedData(h, true);
    if (h?.data !== "scene-1") why.push(`the live server reports the data folder ${h?.data ?? "nothing"}, not scene-1`);
    if (stored.wrong.length) why.push("the live store is not clean: " + stored.wrong.join(", "));
    if (!WIPE_MAY.includes(h?.oldData)) why.push(`the live server reports oldData ${JSON.stringify(h?.oldData ?? null)}`);
    if (h?.oldFolder !== "present") why.push(`the live server reports oldFolder ${JSON.stringify(h?.oldFolder ?? null)}`);
  } catch (e: any) { why.push("the live health cannot be read: " + (e?.message ?? e)); }
  return why.length ? why.join("; ") : null;
}
/** The deploy's flags must be the ones dist/version.json was built with: "wipe": ["rooms"] exactly when --wipe-old-data. */
export function flagsRefusal(version: { wipe?: unknown }, wipe: boolean): string | null {
  const has = JSON.stringify(version.wipe ?? []), want = JSON.stringify(wipe ? ["rooms"] : []);
  return has === want ? null : `dist/version.json says "wipe": ${has} and the command line ${wipe ? "has" : "lacks"} --wipe-old-data: build dist/ again with the same flags`;
}

// ------------------------------------------------------------------------------------------------ deploy
async function doDeploy(cfg: Config) {
  if (wipeOldData) {
    heading("--wipe-old-data: HEAD and the live server");
    const refused = await wipeGuard(cfg.publicUrl, sourceRevision());
    if (refused) stop(`refusing --wipe-old-data: ${refused}.\nIf the flag cannot be used, an administrator can wipe by hand on the accepted release:\n  ${ADMIN_WIPE}`);
    say("  HEAD is the live revision; the live store is scene-1, clean, the old data kept and its folder present");
  }
  let checked: ReturnType<typeof requireReceipt>;
  if (prepared) {
    // (a) and (b) ran in the --dry-run before this; dist/ must be that build of this very commit, unchanged since
    heading("prepared: dist/ from the dry run of this commit");
    const rev = sourceRevision(), v = JSON.parse(readFileSync(join(ROOT, "dist", "version.json"), "utf8"));
    if (dryRun) stop("--prepared and --dry-run do not go together", 2);
    if (!rev.repository || rev.dirty || v.revision !== rev.revision || v.dirty) stop(`--prepared needs dist/ built by a dry run of the clean commit ${rev.revision}; dist/ is from ${v.revision}${v.dirty ? " with uncommitted changes" : ""}. Run 'bun run deploy --dry-run' first.`);
    say(`  dist/ is ${v.short}`);
    checked = requireReceipt();
  } else checked = await prepare();
  await publish(cfg, checked);
}
/** The whole check that this release stands on (tools/gate.ts): of exactly these files, every check passed or named with
 *  --force-check, and dist/ still the one it built. Returns what the deploy receipt says about it. Before 2026-12-02 `--prepared`
 *  compared only the commit in dist/version.json, so nothing proved that a check had passed. */
function requireReceipt(since = 0) {
  const receipts = receiptsFor(workingTree()).filter((x) => Date.parse(x.started) >= since), last = receipts.at(-1);
  // --allow-lint accepts the wiki's errors in the check's results as well
  if (allowLint && last && failedChecks(last).includes("wiki lint") && !forced.includes("wiki lint")) forced.push("wiki lint");
  const refused = receiptRefusal(receipts, { dist: distDigest(DIST), forced });
  if (refused) stop(`refusing to deploy: ${refused}`);
  const r = receipts.at(-1)!, earlier = receipts.slice(0, -1).filter((x) => x.result === "failed");
  say(`  receipt: check of ${r.started}, ${r.seconds} s, ${r.checks.length} results, ${failedChecks(r).length} failed; ${r.power.start}${r.timingsVoid ? "; the Mac slept during it" : ""}`);
  // a check that passes at the second try is a flaky check, and worth a line in the log
  for (const x of earlier) say(`  note: an earlier check of the same files (${x.started}) failed: ${failedChecks(x).join(", ")}`);
  if (forced.length) { say(`  RELEASED IN SPITE OF FAILED CHECKS (--force-check): ${forced.join(", ")}`); timeline("deploy: checks forced", null, forced.join(", ")); }
  steps.push({ step: "check receipt", seconds: r.seconds, ok: !forced.length, note: forced.length ? `failed, forced with --force-check: ${forced.join(", ")}` : `passed at ${r.finished}` });
  return { started: r.started, seconds: r.seconds, commit: r.commit, tree: r.tree, result: r.result, versions: r.versions, power: r.power, sleeps: r.sleeps, forced,
    failed: r.checks.filter((c) => c.result === "FAIL"), earlierFailures: earlier.map((x) => ({ started: x.started, failed: failedChecks(x) })) };
}
/** (a) and (b): everything that runs on this machine, before anything is sent anywhere. */
async function prepare() {
  // (a) refuse early, and say every reason at once
  heading("preflight: working tree, wiki lint");
  const reasons: string[] = [];
  const rev = sourceRevision(), porcelain = () => (rev.repository ? spawnSync("git", ["-C", ROOT, "status", "--porcelain"], { encoding: "utf8" }).stdout.trim() : "");
  const before = porcelain();
  if (!rev.repository) (allowDirty ? say : (m: string) => reasons.push(m))("the folder is not a git repository yet, so what would be published is not a commit" + (allowDirty ? " (allowed by --allow-dirty)" : "; commit it first or pass --allow-dirty"));
  else if (rev.dirty) (allowDirty ? say : (m: string) => reasons.push(m))(`the working tree has uncommitted changes${allowDirty ? " (allowed by --allow-dirty)" : "; commit them or pass --allow-dirty"}:\n    ${before.split("\n").slice(0, 12).join("\n    ")}${before.split("\n").length > 12 ? "\n    …" : ""}`);
  else say(`  working tree clean at ${rev.revision}`);
  const s = performance.now(), lint = lintWiki();
  steps.push({ step: "wiki lint", seconds: secs(s), ok: !lint.errors, note: lint.summary });
  if (lint.errors) {
    const shown = lint.findings.filter((f) => f.level === "error").slice(0, 10).map(formatFinding);
    (allowLint ? say : (m: string) => reasons.push(m))(`wiki lint: ${lint.summary}${allowLint ? " (allowed by --allow-lint)" : "; fix the pages or pass --allow-lint"}\n    ${shown.join("\n    ")}${lint.errors > 10 ? `\n    … ('bun run wiki lint' lists all ${lint.errors})` : ""}`);
  } else say(`  wiki lint: ${lint.summary}`);
  if (reasons.length) stop(`refusing to deploy:\n  - ${reasons.join("\n  - ")}`);

  // (b) build everything locally; dist/ is built and checked by the check, the last step
  for (const [step, cmd] of [
    ["build", ["bun", "run", "build"]],
    ...(noImages ? [] : [["documentation images", ["bun", "run", "render", "--set", "wiki"]]]),
    ["wiki index", ["bun", "run", "wiki", "index"]],
    ["wiki build", ["bun", "run", "wiki", "build", "--quiet", ...(allowLint ? ["--allow-broken"] : [])]],
  ] as [string, string[]][]) if (!local(step, cmd)) stop(`'${cmd.join(" ")}' failed; nothing was uploaded`);
  if (noImages) say("\n(--no-images: the documentation images were not regenerated; the committed ones are published)");
  unchanged();
  const since = Date.now(), ok = local("check", ["bun", "run", "check", ...(wipeOldData ? ["--wipe", "rooms"] : [])]);
  unchanged();
  heading(`the check's receipt${ok ? "" : " (bun run check failed, see above)"}`);
  return requireReceipt(since);   // of this run, not of an earlier one of the same files
  function unchanged() {
    const after = porcelain();
    if (!rev.repository || after === before) return;
    const changed = after.split("\n").filter((l) => l && !before.split("\n").includes(l));
    (allowDirty ? say : (m: string) => stop(m))(`the build changed committed files, so the site would not match revision ${rev.revision}${allowDirty ? " (allowed by --allow-dirty)" : "; commit them and run 'bun run deploy' again (or pass --allow-dirty)"}:\n    ${changed.slice(0, 12).join("\n    ")}`);
  }
}
/** (b2) to (f): the route probe, upload, switch, checks, switch back on failure, prune, receipt. */
export async function publish(cfg: Config, checked: ReturnType<typeof requireReceipt> | null) {

  // what was built
  const dist = DIST, version = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
  if (!version.model) stop("dist/version.json has no model entry");
  const flags = flagsRefusal(version, wipeOldData);
  if (flags) stop("refusing to deploy: " + flags);
  const glbPath = `asset/${version.model.asset}.glb`, glbBuf = readFileSync(join(dist, glbPath));
  const glb = { path: glbPath, bytes: glbBuf.length, sha256: createHash("sha256").update(glbBuf).digest("hex") };
  if (glb.sha256 !== version.model.sha256) stop(`dist/${glbPath} does not match the hash in dist/version.json`);
  const wikiPages = ["README.html", "50-implementation/deployment.html", "00-overview/summary.html", "40-method/pipeline.html"].filter((p) => existsSync(join(dist, "wiki", p))).slice(0, 2);
  const stamp = version.built.replace(/[-:]/g, "").replace(/\.\d+/, ""), name = `${stamp}-${version.revision}${version.dirty ? "-dirty" : ""}`;
  if (!RELEASE_NAME.test(name)) stop(`cannot form a release name from dist/version.json (got '${name}')`);
  const release = `${releasesDir(cfg)}/${name}`;
  heading(`upload to ${cfg.host}:${release}${dryRun ? " (dry run: printed, not run)" : ""}`);
  say(`  version ${version.short}; model ${glb.bytes.toLocaleString("en")} bytes, sha256 ${glb.sha256.slice(0, 16)}…`);

  // (b2) a release with a server needs the host's API route (and with it the 404 rule for server/) before anything is switched
  if (version.server) {
    heading("before the switch: the host's route for the API");
    if (dryRun) say(`  would check: GET ${cfg.publicUrl}api/health  → anything but 404 (no answer or 404: stop, upload and switch nothing; ${FIRST_ROLLOUT.split(". Order")[0]})`);
    else {
      const p = await routeProbe(cfg);
      say(`  ${p.ok ? "ok  " : "STOP"} ${p.detail}`);
      if (!p.ok) stop(p.detail);
    }
  }

  // (c) upload
  let s2 = performance.now();
  remote(cfg, `mkdir -p ${q(releasesDir(cfg))}`);
  const previous = currentRelease(cfg, `${releasesDir(cfg)}/<previous release, if any>`);
  const exists = remote(cfg, `test -e ${q(release)} && echo exists || true`, { dry: "" }).out === "exists";
  if (exists) stop(`${release} already exists on the server; releases are never overwritten`);
  // the receipt of the dry run (the host's alias, the remote commands) is not part of the site: releases made with --prepared
  // carried it, and /deploy-receipt.json answered 200 on 2026-12-02
  rmSync(join(dist, "deploy-receipt.json"), { force: true });
  const rsync = ["rsync", "-az", "--delete", "-e", ["ssh", ...SSH_OPTS].join(" "), DIST === join(ROOT, "dist") ? "dist/" : DIST + "/", `${cfg.host}:${release}/`], rsyncShown = rsync.map(q).join(" ");
  remoteLog.push(rsyncShown);
  if (dryRun) say(`  would run: ${rsyncShown}`);
  else {
    say(`  $ ${rsyncShown}`);
    const r = spawnSync(rsync[0], rsync.slice(1), { cwd: ROOT, stdio: "inherit" });
    if (r.status !== 0) { remote(cfg, `rm -rf -- ${q(release)}`, { mayFail: true }); stop(`rsync failed (exit ${r.status}); the partial upload was removed and the live site is unchanged`); }
  }
  remote(cfg, `chmod -R u+rwX,go+rX,go-w ${q(release)} && test -f ${q(release + "/version.json")} && test -f ${q(release + "/index.html")}`);
  if (!dryRun) { steps.push({ step: "upload", seconds: secs(s2), ok: true }); timeline("deploy: upload", secs(s2), `${cfg.host}:${release}`); }

  // (c2) the way back, asked while the old release is still live: if the site fails its checks, may it go back?
  let previousVersion: any = null, noWayBack: string | null = null;
  if (dryRun) remote(cfg, `cat ${releasesDir(cfg)}/<previous release>/version.json`);
  else if (previous) {
    const read = remote(cfg, `cat ${q(previous + "/version.json")}`).out;
    try { previousVersion = JSON.parse(read); } catch { stop(`${previous}/version.json is not JSON, so nothing says what the live release can read; nothing was switched`); }
    noWayBack = switchBackRefusal(version, previousVersion, name, previous.slice(releasesDir(cfg).length + 1));
    if (noWayBack) say(`\n  NO WAY BACK after this switch: ${noWayBack}`);
  }

  // (d) switch
  if (wipeOldData) say(`\n  command: bun run deploy ${args.join(" ")}: this release wipes the old data folder rooms once, after its first self-check (server/store-facts.ts)`);
  heading(`switch ${cfg.remoteRoot}/current → ${name}${previous ? ` (was ${previous.slice(releasesDir(cfg).length + 1)})` : dryRun ? "" : " (first release)"}`);
  remote(cfg, switchCommand(cfg, release));

  // (e) check the live site; go back on failure
  heading(`check ${cfg.publicUrl}`);
  const receipt: any = { deployed: new Date().toISOString(), command: ["bun run deploy", ...args].join(" "), dryRun, host: cfg.host, remoteRoot: cfg.remoteRoot, publicUrl: cfg.publicUrl, release: name, releasePath: release, previous, version, glb, check: checked, noWayBack, steps, remoteCommands: remoteLog, checks: [] as Check[], pruned: [] as string[], result: "" };
  const writeReceipt = () => writeFileSync(join(dist, "deploy-receipt.json"), JSON.stringify(receipt, null, 1) + "\n");
  if (dryRun) {
    printPlannedChecks(cfg, glbPath, wikiPages, "dist/version.json", version.server ? { revision: version.revision } : null);
    say(`  if a required check fails, unless this release writes something that the previous one does not read: ${switchCommand(cfg, releasesDir(cfg) + "/<previous release>", false)}, then the same checks against its version.json`);
    say(`  after the checks pass: list ${releasesDir(cfg)} and delete every release but the live one:`);
    remote(cfg, `ls -1 ${q(releasesDir(cfg))}`);
    remote(cfg, `rm -rf -- ${releasesDir(cfg)}/<other release> …`);
    receipt.result = "dry run: nothing was changed on the server"; writeReceipt();
    say(`\ndry run finished in ${secs(t0).toFixed(1)} s: every local step ran; the ${remoteLog.length} remote commands above were not run. Receipt: dist/deploy-receipt.json`);
    timeline("deploy dry run", secs(t0), `${name}; ${remoteLog.length} remote commands printed`);
    return;
  }
  s2 = performance.now();
  const checks = await verifySite(cfg, { version, glb, wikiPages });
  printChecks(checks); receipt.checks = checks; receipt.server = serverStatus(checks, version);
  steps.push({ step: "verify", seconds: secs(s2), ok: !failedRequired(checks).length });
  if (failedRequired(checks).length) {
    if (!previous) { receipt.result = "FAILED checks; no previous release to go back to, the new release stays live"; writeReceipt(); stop(`the live site failed ${failedRequired(checks).length} check(s) and there is no previous release to return to; ${name} stays live. Is the web server configured (see the header of tools/deploy.ts)?`); }
    if (noWayBack) { receipt.result = `FAILED checks; NOT switched back: ${noWayBack}`; writeReceipt(); stop(`the new release ${name} failed ${failedRequired(checks).length} check(s) and stays live: ${noWayBack}\nIf the data folder is known to hold nothing from this release, an administrator can switch by hand: ${switchCommand(cfg, previous)}`); }
    heading(`switching back to ${previous.slice(releasesDir(cfg).length + 1)}`);
    remote(cfg, switchCommand(cfg, previous));
    const prevVersion = previousVersion;
    const again = await verifySite(cfg, { version: prevVersion, glb: { path: `asset/${prevVersion.model.asset}.glb`, bytes: prevVersion.model.bytes, sha256: prevVersion.model.sha256 }, wikiPages: ["README.html"], back: true });
    printChecks(again);
    receipt.result = `FAILED checks; switched back to ${previous} (${failedRequired(again).length ? "which ALSO fails its checks" : "which passes its checks"})`; receipt.switchBackChecks = again; receipt.switchBackServer = serverStatus(again, prevVersion); writeReceipt();
    stop(`the new release failed its checks; ${receipt.result}. The failed release ${name} is left on the server for inspection.`);
  }

  // only the live release stays (now that it is known to work, and only if it is still the live one)
  const all = listReleases(cfg, []), drop = currentRelease(cfg, "") === release ? all.filter((r) => r !== name) : [];
  if (drop.length) remote(cfg, `rm -rf -- ${drop.map((r) => q(`${releasesDir(cfg)}/${r}`)).join(" ")}`);
  receipt.pruned = drop;

  // (f) summary
  receipt.result = "live"; writeReceipt();
  const warn = checks.filter((c) => !c.ok && !c.required);
  say(`\ndeployed ${name} in ${secs(t0).toFixed(1)} s: ${cfg.publicUrl} serves version ${version.short}`);
  say(`  previous release: ${previous ? previous.slice(releasesDir(cfg).length + 1) : "none"}; releases on the server: ${all.length - drop.length}${drop.length ? `, ${drop.length} other(s) deleted` : ""}`);
  say(`  server: ${receipt.server}`);
  if (checked?.forced.length) say(`  released in spite of failed check(s), named with --force-check: ${checked.forced.join(", ")}`);
  if (warn.length) say(`  ${warn.length} warning(s) about the server configuration: ${warn.map((c) => c.what).join("; ")}`);
  say("  receipt: dist/deploy-receipt.json");
  timeline("deploy", secs(t0), `${name} live at ${cfg.publicUrl}; ${checks.filter((c) => c.ok).length}/${checks.length} checks ok${checked?.forced.length ? `; FORCED past failed: ${checked.forced.join(", ")}` : ""}`);
}

if (import.meta.main) {
  const cfg = loadConfig();
  if (flag("--stored")) {
    const c = await verifyStored(cfg.publicUrl, STORED_MS, { say: line => console.log(line) });
    console.log(`${c.ok ? "ok  " : "FAIL"} ${c.what}: ${c.detail}`);
    process.exit(c.ok ? 0 : 1);
  }
  await doDeploy(cfg);
  process.exit(0);
}
