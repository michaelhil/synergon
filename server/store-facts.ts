// The data folders and their facts (DESIGN-v6 section 9, DESIGN-v7 I3, I4 and the amendments). A release keeps its store in
// <data>/scene-1 (scene-1: the format of rooms made of parts); the release before step 5 keeps `rooms`, which this release never
// opens. <data>/store-facts.json lies outside every store and says when a store was made and what became of an old one:
//   { "scene-1": { "created": "<ISO>", "release": "<release>" },
//     "rooms":   { "wipe": { "release": "<release>", "hidden": ".rooms-wiped-<release>", "state": "intent|renamed|removed", "at": "<ISO>" } } }
// It is written by this module alone, atomically (a temporary file, then a rename).
//
// No start ever deletes anything on its own. `rooms` is wiped only by a release whose version.json says "wipe": ["rooms"] (one
// flag, `bun run deploy --wipe-old-data`, after the owner's word), in deployed mode, once per folder, after the server listens
// and its first self-check found the store clean, on proof that `rooms` is the old store (its step 4 marker older than this
// store), under a strict lock, by literal names, with the intent stored before the rename. Or by the administrator command:
//   bun /srv/synergon/current/server/store-facts.js wipe --data /var/lib/synergon     (with the server stopped)
// which does the same steps 1 to 8 with the same checks; the server removes the hidden folder (step 9) at its next start.
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import { lockDataFolder, lockExisting } from "./data-lock.ts";

/** The store of this release, and the old store it may wipe: literal names, never computed. */
export const STORE = "scene-1", OLD = "rooms";
export const FACTS = "store-facts.json";
/** Step 4's marker in the old store (written at its first round): its `at` must be older than this store. */
export const MARKER = "releases-converted.json";
const HIDDEN = /^\.rooms-wiped-[A-Za-z0-9._+-]{1,120}$/;
export const hiddenName = (release: string) => ".rooms-wiped-" + release;

export type WipeState = "intent" | "renamed" | "removed";
export interface WipeFact { release: string; hidden: string; state: WipeState; at: string }
export interface Facts { [folder: string]: { created?: string; release?: string; wipe?: WipeFact } }
/** The health's word for the old data (DESIGN-v7 amendments m7). `refused` is only the running process's own word. */
export type OldData = "kept" | "intent, untouched" | "interrupted" | "wiping" | "wiped" | "refused" | "facts unreadable" | "facts incomplete";

export class FactsUnreadable extends Error { override name = "FactsUnreadable"; }
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const iso = (x: unknown) => typeof x === "string" && !Number.isNaN(Date.parse(x));

/** The facts, or null when there is no file. Throws FactsUnreadable for a file that cannot be read or is malformed: never
 *  read as "no fact". */
export function readFacts(data: string): Facts | null {
  const file = join(data, FACTS);
  if (!lstatSync(file, { throwIfNoEntry: false })) return null;
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new FactsUnreadable(FACTS + " cannot be read: " + String(e instanceof Error ? e.message : e)); }
  const bad = () => new FactsUnreadable(FACTS + " is malformed");
  if (!plain(raw)) throw bad();
  for (const f of Object.values(raw)) {
    if (!plain(f)) throw bad();
    if (f.created !== undefined && !iso(f.created)) throw bad();
    if (f.release !== undefined && typeof f.release !== "string") throw bad();
    const w = f.wipe;
    if (w !== undefined && (!plain(w) || typeof w.release !== "string" || typeof w.hidden !== "string" || !["intent", "renamed", "removed"].includes(String(w.state)) || !iso(w.at))) throw bad();
  }
  return raw as Facts;
}
/** Writes the facts: a temporary file beside it, flushed, then renamed over it. */
export function writeFacts(data: string, facts: Facts) {
  const file = join(data, FACTS), tmp = join(data, "." + FACTS + "." + process.pid + ".tmp");
  try {
    const fd = openSync(tmp, "w", 0o600);
    try { writeFileSync(fd, JSON.stringify(facts, null, 1) + "\n"); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, file);
  } finally { rmSync(tmp, { force: true }); }
}
/** Read, change, write. */
function change(data: string, edit: (facts: Facts) => void) { const facts = readFacts(data) ?? {}; edit(facts); writeFacts(data, facts); }

/** Called by a start before it takes the store's folder (which makes it): a start that finds no folder records the store's
 *  creation first, unless a creation is recorded already (a start killed between the two keeps its time). Never written for
 *  a folder that exists. Throws when the facts cannot be read or written: the start stops before the folder is made. */
export function noteCreation(data: string, release: string, store = STORE, now = new Date()) {
  if (lstatSync(join(data, store), { throwIfNoEntry: false })) return;
  mkdirSync(data, { recursive: true, mode: 0o700 });   // the data folder itself (a new installation): never a store
  const facts = readFacts(data) ?? {};
  if (facts[store]?.created) return;
  facts[store] = { ...facts[store], created: now.toISOString(), release };
  writeFacts(data, facts);
}

const present = (path: string) => !!lstatSync(path, { throwIfNoEntry: false });
/** The hidden folders of earlier wipes in <data>. */
const hiddenFolders = (data: string) => readdirSync(data).filter(n => n.startsWith(".rooms-wiped-"));
/** Whether `path`'s real path is `dir`'s or inside it. */
const within = (path: string, dir: string) => { const p = realpathSync(path), d = realpathSync(dir); return p === d || p.startsWith(d + sep); };

/** The health's two words: `oldData` from the facts (and, for an intent, which folders are there), `oldFolder` from `rooms`
 *  alone. `refused`: this process refused the flag at this start. */
export function oldDataWords(data: string, refused = false): { oldData: OldData; oldFolder: "present" | "absent"; data: string } {
  const oldFolder = present(join(data, OLD)) ? "present" : "absent", say = (oldData: OldData) => ({ oldData, oldFolder, data: STORE }) as const;
  let facts: Facts | null;
  try { facts = readFacts(data); } catch { return say("facts unreadable"); }
  if (present(join(data, STORE)) && !facts?.[STORE]?.created) return say("facts incomplete");
  const w = facts?.[OLD]?.wipe;
  if (!w) return say(refused ? "refused" : "kept");
  if (w.state === "removed") return say("wiped");
  if (w.state === "renamed") return say("wiping");
  const rooms = oldFolder === "present", hidden = present(join(data, w.hidden));
  return say(rooms && !hidden ? (refused ? "refused" : "intent, untouched") : !rooms && hidden ? "wiping" : "interrupted");
}

/** What the wipe needs to know of the running release. */
export interface WipeOptions {
  data: string;
  /** this release's folder (real path) and its name (the folder's name under releases/) */
  release: string;
  /** <root>/current of the release layout; null without one (the wipe is then refused) */
  current: string | null;
  /** what is wrong with the store as opened (catalogue, every scene read, none read-only), or undefined when it is clean */
  storeProblem: () => string | undefined;
}
export type WipeResult = { done: "nothing" | "wiped" | "renamed" } | { refused: string; interrupted?: boolean };

/** Steps 1 to 8: from the facts to the rename of `rooms` to its hidden name. Synchronous, so that steps 4 to 8 run as one (only
 *  a kill stops between them). `flagged`: this release's version.json asks for the wipe, or the administrator does. Step 9
 *  (removeHidden) is the caller's, for a result "renamed". */
export function wipeOld(o: WipeOptions, flagged: boolean): WipeResult {
  const { data } = o, rooms = join(data, OLD), store = join(data, STORE), name = basename(o.release);
  // 1. the facts
  let facts: Facts | null;
  try { facts = readFacts(data); } catch (e) { return { refused: (e as Error).message }; }
  const created = facts?.[STORE]?.created;
  const w = facts?.[OLD]?.wipe;
  if (w?.state === "removed") return { done: "nothing" };
  if (w?.state === "renamed") return { done: "renamed" };
  if (w?.state === "intent") {
    const hasRooms = present(rooms), hidden = present(join(data, w.hidden));
    if (!hasRooms && hidden) { change(data, f => { f[OLD]!.wipe = { ...w, state: "renamed", at: new Date().toISOString() }; }); return { done: "renamed" }; }   // the crash came after the rename
    if (!(hasRooms && !hidden)) return { refused: "the wipe was interrupted, and both or neither of " + OLD + " and " + w.hidden + " are there: the owner decides", interrupted: true };
    // nothing was touched: any flagged release, and the administrator command, may go on from step 2
  }
  if (!flagged) return { done: "nothing" };
  if (!present(store) || !created) return { refused: "the facts are incomplete: " + STORE + " has no recorded creation" };
  if (!o.current) return { refused: "this server runs outside a release layout (no current link)" };
  // 2. the store as opened
  const problem = o.storeProblem();
  if (problem) return { refused: "the store is not clean: " + problem };
  if (!lstatSync(store).isDirectory()) return { refused: STORE + " is not a real folder" };
  // 3. rooms is the old store
  const st = lstatSync(rooms, { throwIfNoEntry: false });
  if (!st) return { refused: OLD + " is not there" };
  if (!st.isDirectory()) return { refused: OLD + " is not a real folder (a link or a file)" };
  if (within(store, rooms)) return { refused: STORE + " lies inside " + OLD };
  if (within(rooms, store)) return { refused: OLD + " is the store or lies inside it" };
  let marked: number;
  try { const m = JSON.parse(readFileSync(join(rooms, MARKER), "utf8")); marked = typeof m?.at === "string" ? Date.parse(m.at) : NaN; } catch { return { refused: OLD + " has no readable marker " + MARKER }; }
  if (!(marked < Date.parse(created))) return { refused: "the marker of " + OLD + " is not older than " + STORE + " (made " + created + "): it is not the old store" };
  const earlier = hiddenFolders(data);
  if (earlier.length) return { refused: "an earlier wipe's folder is still there: " + earlier[0] };
  // 4 to 8, as one synchronous run
  let unlock: () => void;
  try { unlock = lockExisting(rooms); } catch (e) { return { refused: OLD + " cannot be locked strictly (a server may still use it): " + String(e instanceof Error ? e.message : e) }; }
  try {
    let now: string;
    try { now = realpathSync(o.current); } catch { return { refused: o.current + " cannot be read" }; }
    if (now !== realpathSync(o.release)) return { refused: o.current + " no longer points at this release" };
    const hidden = hiddenName(name);
    change(data, f => { f[OLD] = { ...f[OLD], wipe: { release: name, hidden, state: "intent", at: new Date().toISOString() } }; });
    renameSync(rooms, join(data, hidden));
    change(data, f => { f[OLD]!.wipe = { ...f[OLD]!.wipe!, state: "renamed", at: new Date().toISOString() }; });
  } finally { unlock(); }
  return { done: "renamed" };
}

/** Step 9, for a fact in state "renamed", by any release whatever its version.json says: the hidden folder, checked again, is
 *  removed in the background (never rmSync), then the fact says "removed". It never acts on `rooms` itself. */
export async function removeHidden(data: string): Promise<WipeResult> {
  let facts: Facts | null;
  try { facts = readFacts(data); } catch (e) { return { refused: (e as Error).message }; }
  const w = facts?.[OLD]?.wipe;
  if (w?.state !== "renamed") return { done: "nothing" };
  if (!HIDDEN.test(w.hidden) || w.hidden !== hiddenName(w.release)) return { refused: "the hidden name in the facts is not " + hiddenName(w.release) };
  const path = join(data, w.hidden), st = lstatSync(path, { throwIfNoEntry: false });
  if (st) {
    if (!st.isDirectory()) return { refused: w.hidden + " is not a real folder" };
    if (dirname(path) !== data) return { refused: w.hidden + " does not lie directly in the data folder" };
    if (present(join(data, STORE)) && (within(path, join(data, STORE)) || within(join(data, STORE), path))) return { refused: w.hidden + " is the store, or holds it" };
    await rm(path, { recursive: true, force: true });
  }
  change(data, f => { f[OLD]!.wipe = { ...f[OLD]!.wipe!, state: "removed", at: new Date().toISOString() }; });
  return { done: "wiped" };
}

/** The release folder of a running bundle (server/<file>.js), and its layout's `current`, as server/room-public.ts finds them. */
export function releaseOf(script: string): { release: string; current: string | null } {
  const release = realpathSync(dirname(dirname(script)));
  return { release, current: basename(dirname(release)) === "releases" ? join(dirname(dirname(release)), "current") : null };
}

/** The administrator's command: steps 1 to 8 with the server stopped. It takes the store's data lock (so it refuses while a
 *  server holds it) and refuses when the store is not there (it never makes it); step 2 opens the catalogue and reads every
 *  scene as the server does. */
async function administer(args: string[]) {
  const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (args[0] !== "wipe" || !opt("--data")) { console.error("usage: store-facts.js wipe --data <data folder>"); return 2; }
  const data = realpathSync(opt("--data")!), store = join(data, STORE);
  if (!lstatSync(store, { throwIfNoEntry: false })?.isDirectory()) { console.error("refused: " + store + " is not there; start the release first"); return 1; }
  let unlock: () => void;
  try { unlock = lockDataFolder(store, 0); } catch (e) { console.error("refused: " + String(e instanceof Error ? e.message : e)); return 1; }
  try {
    const { release, current } = releaseOf(process.argv[1]!);
    const { openPublicRoomLibrary } = await import("./room-public-library.ts"), { ProjectStore } = await import("./project-store.ts");
    const library = openPublicRoomLibrary(release, store), projects = new ProjectStore(store, library.catalog, () => {}, true);
    await projects.selfCheck(0, () => false);
    const storeProblem = () => storeProblemOf(projects.health(), library.health());
    const r = wipeOld({ data, release, current, storeProblem }, true);
    console.log(JSON.stringify({ oldData: "refused" in r ? "refused" : r.done, ...("refused" in r ? { why: r.refused } : {}) }));
    if ("refused" in r) return 1;
    console.log(r.done === "renamed" ? "renamed " + OLD + "; the server removes it at its next start" : "nothing to do");
    return 0;
  } finally { unlock(); }
}
/** What the health of a store just opened says is wrong for a wipe: not every scene read, one read-only or on a missing edition,
 *  a file skipped, a release record unread; undefined when clean. Reads the public health's yes or no as well as numbers. */
export function storeProblemOf(store: { skipped?: Record<string, number | boolean>; selfCheck?: Record<string, unknown> }, library: { releases?: { skipped?: number } }): string | undefined {
  const c = store.selfCheck, wrong: string[] = [];
  if (c?.done !== true) return "its self-check is not done";
  for (const k of ["unreadable", "missingEdition", "readOnly"]) if (c[k] !== 0 && c[k] !== false) wrong.push("selfCheck." + k);
  for (const [k, n] of Object.entries(store.skipped ?? {})) if (n !== 0 && n !== false) wrong.push("skipped." + k);
  if ((library.releases?.skipped ?? 0) > 0) wrong.push("library.releases.skipped");
  return wrong.length ? wrong.join(", ") : undefined;
}

if (import.meta.main) process.exit(await administer(process.argv.slice(2)));
