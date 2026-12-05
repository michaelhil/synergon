// The apps of live screen content in server/live-apps.json, refreshed from the app itself. Local tool only: Synergon's
// server never calls an app (server/no-outbound.test.ts), so an app's item list reaches it as a reviewed commit.
//
//   bun run live-apps refresh <app id> [--from http://127.0.0.1:43100]
//   bun run live-apps check [--site <Synergon origin>]
//
// refresh: GETs the app's `list` path from the given origin (or the configured one), reads {format: "live-surfaces/1",
// items} (an optional label is ignored), checks the items exactly as the server will at start-up, rewrites that app's
// `items` in server/live-apps.json (its id, label, origin and list stay), prints what changed, and scans the result
// for the names that must never enter the repository. Review the diff, then commit it.
//
// check: the contract probe (wiki: 50-implementation/screen-protocol.md). Reads the other sites, changes nothing:
//   - the list each app serves equals the committed copy (else: `refresh`, review, commit, release);
//   - each app's page answers 200 with a `frame-ancestors` that names Synergon's origin (--site; default: the origin of
//     publicUrl in deploy.config.json);
//   - no page of the demo's default content forbids Synergon to frame it.
// Run it by hand before a deploy and whenever a screen says *Not answering*. It exits 1 when a line fails, so a deploy
// script can call it; it is not part of `bun run check`, which must pass with every other site down.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bannedIn } from "./banned.ts";
import { ROOT } from "./timeline.ts";
import { checkItems, checkLiveApps } from "../server/live-apps.ts";
import { appPage, embeddable, LIVE, type LiveApps, type LiveItem } from "../shared/room-content.ts";

export const FILE = join(ROOT, "server", "live-apps.json");

/** The file's text with one app's items replaced; throws on a bad answer or a banned name. */
export function refreshed(text: string, appId: string, answer: unknown): { text: string; before: LiveItem[]; after: LiveItem[] } {
  const settings = checkLiveApps(JSON.parse(text), true), app = settings.apps.find(a => a.id === appId);
  if (!app) throw new Error("server/live-apps.json has no app " + appId + " (it has " + (settings.apps.map(a => a.id).join(", ") || "none") + ")");
  const a = answer as { format?: unknown; items?: unknown } | null;
  if (!a || typeof a !== "object" || a.format !== "live-surfaces/1") throw new Error("the answer is not {format: \"live-surfaces/1\", items}");
  const items = checkItems(a.items, app, "answer.items");
  const next = { ...settings, apps: settings.apps.map(x => x.id === appId ? { ...x, items } : x) };
  checkLiveApps(next, true);
  const out = JSON.stringify(next, null, 2) + "\n", banned = bannedIn(out, ROOT);
  if (banned.length) throw new Error("the new list contains " + banned.length + " name(s) that must never enter the repository; nothing written");
  return { text: out, before: app.items, after: items };
}

/** One line per added, removed or changed item and view. */
export function describeChange(before: LiveItem[], after: LiveItem[]): string[] {
  const lines: string[] = [], old = new Map(before.map(i => [i.id, i]));
  for (const item of after) {
    const was = old.get(item.id);
    if (!was) { lines.push("+ item " + item.id + " (" + item.label + "): " + item.views.map(v => v.id).join(", ")); continue; }
    old.delete(item.id);
    if (was.label !== item.label) lines.push("~ item " + item.id + " label: " + was.label + " → " + item.label);
    if (was.page !== item.page) lines.push("~ item " + item.id + " page: " + was.page + " → " + item.page);
    const views = new Map(was.views.map(v => [v.id, v.label]));
    item.views.forEach((v, n) => {
      if (!views.has(v.id)) lines.push("+ view " + item.id + "/" + v.id + " (" + v.label + ")");
      else if (views.get(v.id) !== v.label) lines.push("~ view " + item.id + "/" + v.id + " label: " + views.get(v.id) + " → " + v.label);
      if (was.views[n]?.id !== v.id && views.has(v.id)) lines.push("~ view " + item.id + "/" + v.id + " moved to place " + (n + 1));
      views.delete(v.id);
    });
    for (const v of views.keys()) lines.push("- view " + item.id + "/" + v);
  }
  for (const id of old.keys()) lines.push("- item " + id);
  return lines;
}

/** Whether a page's answer lets `site` frame it: "named" (its frame-ancestors lists the origin), "open" (no framing
 *  header at all) or the reason it does not. A frame-ancestors directive overrides X-Frame-Options, as in a browser. */
export function framing(headers: { get(name: string): string | null }, site: string): "named" | "open" | string {
  const policies = (headers.get("content-security-policy") ?? "").split(",").map(p => p.split(";").map(d => d.trim().split(/\s+/)).find(d => d[0]?.toLowerCase() === "frame-ancestors")).filter(d => !!d);
  if (!policies.length) { const x = headers.get("x-frame-options"); return x ? "X-Frame-Options: " + x : "open"; }
  const u = new URL(site), names = (src: string) => src === "*" || src === u.protocol || src === u.origin || (src.endsWith(":*") && src.slice(0, -2) === u.protocol + "//" + u.hostname);
  const bad = policies.find(d => !d.slice(1).some(names));
  return bad ? "frame-ancestors " + (bad.slice(1).join(" ") || "'none'") + " does not name " + u.origin : "named";
}

export interface ProbeLine { ok: boolean; what: string; detail: string }
/** The contract probe: one line per thing checked. `get` is fetch, or a test's stand-in. */
export async function probe(settings: LiveApps, site: string, get: (url: string) => Promise<Response> = url => fetch(url, { headers: { accept: "text/html,application/json" }, signal: AbortSignal.timeout(15_000) })): Promise<ProbeLine[]> {
  const lines: ProbeLine[] = [];
  const line = async (what: string, run: () => Promise<string>) => { try { lines.push({ ok: true, what, detail: await run() }); } catch (e) { lines.push({ ok: false, what, detail: e instanceof Error ? e.message : String(e) }); } };
  const page = async (url: string, mustName: boolean) => {
    const r = await get(url), how = framing(r.headers, site);
    if (r.status !== 200) throw new Error("HTTP " + r.status);
    if (how !== "named" && (mustName || how !== "open")) throw new Error(how === "open" ? "no frame-ancestors: an app page names the sites that may frame it" : how);
    return how === "named" ? "frame-ancestors names " + site : "no framing header (any site may frame it)";
  };
  for (const app of settings.apps) {
    if (app.list) await line(app.id + ": the list it serves equals server/live-apps.json", async () => {
      const r = await get(new URL(app.list!, app.origin).href);
      if (r.status !== 200) throw new Error("HTTP " + r.status);
      const answer = await r.json() as { format?: unknown; items?: unknown } | null;
      if (!answer || answer.format !== "live-surfaces/1") throw new Error("the answer is not {format: \"live-surfaces/1\", items}");
      const changes = describeChange(app.items, checkItems(answer.items, app, "answer.items"));
      if (changes.length) throw new Error(changes.length + " difference(s): " + changes.join("; ") + " (bun run live-apps refresh " + app.id + ")");
      return app.items.length + " item(s), " + app.items.reduce((n, i) => n + i.views.length, 0) + " view(s)";
    });
    const item = app.items[0]!, address = appPage(app, item, item.views[0]!.id, "a".repeat(LIVE.nameLength));
    await line(app.id + ": its page may be framed by Synergon", () => address.ok ? page(address.href, true) : Promise.reject(new Error(address.why)));
  }
  for (const url of new Set((settings.demo ?? []).flatMap(d => d.url ? [embeddable(d.url)] : [])))
    await line("demo page " + new URL(url).origin + new URL(url).pathname + (new URL(url).search ? "?…" : "") + " may be framed by Synergon", () => page(url, false));
  return lines;
}

if (import.meta.main) {
  const args = process.argv.slice(2), from = args.indexOf("--from") >= 0 ? args[args.indexOf("--from") + 1] : undefined;
  const site = args.indexOf("--site") >= 0 ? args[args.indexOf("--site") + 1] : undefined;
  const [command, appId] = args.filter((a, n) => !["--from", "--site"].includes(a) && !["--from", "--site"].includes(args[n - 1] ?? ""));
  if (command === "check") {
    const config = join(ROOT, "deploy.config.json");
    let origin = "";
    try { origin = new URL(site ?? (existsSync(config) ? JSON.parse(readFileSync(config, "utf8")).publicUrl : "")).origin; } catch { /* said below */ }
    if (!origin) { console.error("live-apps check: give Synergon's origin with --site <origin> (no publicUrl in deploy.config.json)"); process.exit(2); }
    const lines = await probe(checkLiveApps(JSON.parse(readFileSync(FILE, "utf8")), true), origin);
    for (const l of lines) console.log((l.ok ? "ok    " : "FAIL  ") + l.what + ": " + l.detail);
    const failed = lines.filter(l => !l.ok).length;
    console.log("live-apps check for " + origin + ": " + (failed ? failed + " of " + lines.length + " failed" : "all " + lines.length + " passed"));
    process.exit(failed ? 1 : 0);
  }
  if (command !== "refresh" || !appId) { console.error("usage: bun run live-apps refresh <app id> [--from <origin>]\n       bun run live-apps check [--site <Synergon origin>]"); process.exit(2); }
  try {
    const text = readFileSync(FILE, "utf8"), app = checkLiveApps(JSON.parse(text), true).apps.find(a => a.id === appId);
    if (!app?.list) throw new Error(app ? appId + " has no list path in server/live-apps.json" : "no app " + appId);
    const url = new URL(app.list, from ?? app.origin);
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error("GET " + url.href + ": HTTP " + response.status);
    const { text: next, before, after } = refreshed(text, appId, await response.json());
    const changes = describeChange(before, after);
    if (!changes.length && next === text) { console.log("live-apps: " + appId + " is up to date (" + after.length + " item(s), from " + url.href + ")"); process.exit(0); }
    writeFileSync(FILE, next);
    console.log("live-apps: " + appId + " refreshed from " + url.href + " (" + after.length + " item(s)); banned-name scan: none found");
    for (const line of changes) console.log("  " + line);
    console.log("Review `git diff server/live-apps.json`, then commit it.");
  } catch (e) {
    console.error("live-apps: " + (e instanceof Error ? e.message : String(e)));
    process.exit(1);
  }
}
