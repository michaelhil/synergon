// House rules of an installation (owner, 2026-12-02: no old builds on the server, keep it lean): when a release has been live
// for ten minutes, its stored scenes follow to the current builds of their assets (server/room-builds.ts), and the builds that
// nothing on the disk names any more are deleted.
//
// Not earlier: a deploy that fails its checks goes back to the release before within minutes, and that release must find the
// scenes and the builds as it left them. Until then nothing on the disk changes but the new builds laid beside the old ones.
// Every step can be interrupted and done again: the copy has its name only when it is whole, a scene is either the old file or
// the new one, and a build goes receipt first. What is not finished is tried again every ten minutes and after every start.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { currentBuild, ROOM_SCHEMA_V1, type RoomCatalog } from "../shared/room.ts";
import { sync } from "./durable.ts";
import { LIMITS } from "./limits.ts";
import type { ProjectStore } from "./project-store.ts";

export interface House {
  /** Scenes and named versions moved to current builds in this run, and adjustments set to a limit of the new build. */
  moved: number; limited: number;
  /** Scenes that stay on their builds because something of them would be lost. */
  stay: number;
  /** Scenes with something to move that someone has open: moved at a later round. An open scene that is current does not count. */
  open: number;
  /** Builds deleted, and builds kept because a scene, a saved assessment or a package still names them. */
  deleted: number; kept: number;
  /** Why the round ended early, if it did. */
  stopped?: "disk" | "error";
  done: boolean;
}
const pause = () => new Promise<void>(go => { setTimeout(go, LIMITS.housePauseMs).unref?.(); });
const files = (dir: string, skip: (path: string) => boolean): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  return skip(path) ? [] : e.isDirectory() ? files(path, skip) : e.isFile() ? [path] : [];
});

/** Does a stored scene or named version name an older build of an edition that has a current one, or an older scene format? */
async function outdated(dataDir: string, catalog: RoomCatalog, stopped: () => boolean): Promise<boolean> {
  for (const path of files(join(dataDir, "projects"), () => false)) {
    if (!/[\\/](scenes|versions)[\\/][^\\/]+\.json$/.test(path)) continue;
    await pause();
    if (stopped()) return false;
    const text = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (text.includes(ROOM_SCHEMA_V1)) return true;
    for (const [pin] of text.matchAll(/[a-z0-9][a-z0-9._-]*@[A-Za-z0-9._-]+#[0-9a-f]{64}/g)) { const now = currentBuild(catalog, pin); if (now && now.id !== pin) return true; }
  }
  return false;
}

/** The one copy of the project folders from before the first move, beside them: <data>/before-<time>/projects. It is made once,
 *  is never read by the server, and is deleted by release C. */
async function copyBefore(dataDir: string, log: (what: object) => void, stopped: () => boolean): Promise<boolean> {
  if (readdirSync(dataDir).some(n => n.startsWith("before-"))) return true;
  const from = join(dataDir, "projects"), stage = join(dataDir, ".before-stage"), all = files(from, () => false), started = Date.now();
  const bytes = all.reduce((n, f) => n + statSync(f).size, 0), disk = statfsSync(dataDir);
  if (disk.bavail * disk.bsize - 2 * bytes < LIMITS.diskMinFreeBytes) return false;
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(join(stage, "projects"), { recursive: true, mode: 0o700 });
  for (const [n, path] of all.entries()) {
    if (n % 20 === 19) { await pause(); if (stopped()) return false; }
    if (!existsSync(path)) continue;                    // removed since (a moved project folder is copied where it is now, or not at all)
    const to = join(stage, "projects", relative(from, path));
    mkdirSync(dirname(to), { recursive: true });
    const fd = openSync(to, "wx", 0o600);
    try { writeFileSync(fd, readFileSync(path)); fsyncSync(fd); } finally { closeSync(fd); }
  }
  renameSync(stage, join(dataDir, "before-" + new Date().toISOString().replace(/[:.]/g, "-"))); sync(dataDir);
  log({ before: { files: all.length, bytes, ms: Date.now() - started } });
  return true;
}

/** One round. `viewers`: how many pages have a scene open. */
export async function keepHouse(o: { dataDir: string; catalog: RoomCatalog; store: ProjectStore; viewers: (scene: string) => number; stopped?: () => boolean; log?: (what: object) => void }): Promise<House> {
  const { dataDir, catalog, store } = o, stopped = o.stopped ?? (() => false), log = o.log ?? (what => console.log(JSON.stringify(what))), archive = catalog.archive;
  const house: House = { moved: 0, limited: 0, stay: 0, open: 0, deleted: 0, kept: 0, done: false };
  // the archive of another data folder (a test, a tool) may be needed by scenes that this one does not hold
  if (!archive || !archive.folder.startsWith(dataDir + sep)) return { ...house, done: true };
  const before = archive.folder, aside = (path: string) => path === before || path === join(dataDir, "build") || /^(\.?before-|rooms-v1\.sqlite)/.test(relative(dataDir, path));
  try {
    if (await outdated(dataDir, catalog, stopped) && !await copyBefore(dataDir, log, stopped)) return { ...house, ...(stopped() ? {} : { stopped: "disk" as const }) };
    for (const item of store.renewals()) {
      await pause();
      if (stopped()) return house;
      let r: ReturnType<typeof item.renew>;
      try { r = item.renew(!!item.scene && o.viewers(item.scene) > 0); } catch (e) {
        if ((e as { code?: string }).code === "ENOSPC") throw e;
        console.error("housekeeping:", e); r = { state: "stays", limited: 0 };   // one damaged file stops nobody else
      }
      if (r.state === "moved") house.moved++;
      if (r.state === "open") house.open++;
      if (r.state === "stays") house.stay++;
      house.limited += r.limited;
    }
    // What nothing names is deleted. The proof and the deletion are one step as far as anyone can see: from here on every
    // write of the store is looked at as well (store.watch), so that a name written after its file was read counts too.
    const old = new Set(archive.old()), unnamed = new Set(old), look = (text: string) => { for (const m of text.matchAll(/[0-9a-f]{64}/g)) unnamed.delete(m[0]); };
    const unwatch = store.watch(look);
    try {
      for (const name of readdirSync(dataDir)) if (name.startsWith(".project-stage-")) rmSync(join(dataDir, name), { recursive: true, force: true });   // of a stopped start: the store makes and ends them in one step
      for (const path of files(dataDir, aside)) {
        if (!unnamed.size) break;
        await pause();
        if (stopped()) return house;
        if (existsSync(path)) look(readFileSync(path, "latin1"));
      }
      // one at a time, for the same reason as above: 44 rig builds in one go kept another request waiting for 337 ms. A name
      // written in a pause takes its build off the list.
      for (const digest of unnamed) { archive.discard(digest); house.deleted++; await pause(); if (stopped()) return house; }
    } finally { unwatch(); }
    house.kept = old.size - house.deleted;
    house.done = !house.open;
  } catch (e) {
    const full = (e as { code?: string }).code === "ENOSPC";
    house.stopped = full ? "disk" : "error";
    if (!full) console.error("housekeeping:", e);
  }
  if (house.moved || house.stay || house.deleted || house.stopped) log({ house });
  return house;
}
