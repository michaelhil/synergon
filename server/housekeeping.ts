// House rules of an installation (owner, 2026-12-02: no old builds on the server, keep it lean): when a release has been live
// for ten minutes, its stored scenes follow to the current builds of their assets (server/room-builds.ts), and the builds that
// nothing on the disk names any more are deleted.
//
// Not earlier: a deploy that fails its checks goes back to the release before within minutes, and that release must find the
// scenes and the builds as it left them. Until then nothing on the disk changes but the new builds laid beside the old ones.
// Every step can be interrupted and done again: a scene is either the old file or the new one, and a build goes receipt first.
// What is not finished is tried again every ten minutes and after every start.
//
// Releases (component library step 4): the first round of an installation that has them rewrites every stored scene and named
// version once, to name the releases it stands on. Before that round changes anything, it makes one full copy of the projects
// folder (COPY, below); nothing converts until that copy is complete, and the copy stays until the owner removes it. It is a
// copy of the scenes' files only: what builds it names are not kept for it (the rewrite changes no build, so the copy names
// the builds of the release it was taken under, which the same round keeps or moves on from as for every scene).
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { RoomCatalog } from "../shared/room.ts";
import { LIMITS } from "./limits.ts";
import type { ProjectStore } from "./project-store.ts";

export interface House {
  /** Scenes and named versions moved to current builds in this run, and adjustments set to a limit of the new build. */
  moved: number; limited: number;
  /** Scenes and named versions that only came to name their releases, and names that followed an earlier name (was). */
  pinned: number; renamed: number;
  /** Releases deleted: of builds that are gone, named by nothing stored. */
  releases: number;
  /** Scenes that stay on their builds because something of them would be lost. */
  stay: number;
  /** Scenes with something to move that someone has open: moved at a later round. An open scene that is current does not count. */
  open: number;
  /** Builds deleted, and builds kept because a scene, a saved assessment or a package still names them. */
  deleted: number; kept: number;
  /** Why the round ended early, if it did ("copy": the copy before releases could not be made, and nothing was converted). */
  stopped?: "disk" | "error" | "copy";
  done: boolean;
}
/** The one copy of the projects folder made before the stored scenes are first rewritten to name releases. */
export const COPY = "copy-before-releases";
/** The copy, made once: in a folder beside it first, then renamed, with what it holds counted in its receipt. True when it is
 *  there and complete. A copy that was interrupted is made again. */
export function copyBeforeReleases(dataDir: string, log: (what: object) => void): boolean {
  const final = join(dataDir, COPY), receipt = join(final, "copied.json");
  if (existsSync(receipt)) return true;
  const projects = join(dataDir, "projects"), stage = join(dataDir, "." + COPY + "-stage");
  rmSync(stage, { recursive: true, force: true }); rmSync(final, { recursive: true, force: true });
  try {
    cpSync(projects, join(stage, "projects"), { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    const copied = files(join(stage, "projects"), () => false), scenes = copied.filter(p => p.includes(sep + "scenes" + sep)).length;
    writeFileSync(join(stage, "copied.json"), JSON.stringify({ at: new Date().toISOString(), files: copied.length, scenes, from: "projects" }));
    renameSync(stage, final);
    log({ copied: COPY, files: copied.length, scenes });
    return true;
  } catch (e) {
    rmSync(stage, { recursive: true, force: true });
    console.error("housekeeping: the copy before releases could not be made:", e);
    return false;
  }
}
const pause = () => new Promise<void>(go => { setTimeout(go, LIMITS.housePauseMs).unref?.(); });
const files = (dir: string, skip: (path: string) => boolean): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  return skip(path) ? [] : e.isDirectory() ? files(path, skip) : e.isFile() ? [path] : [];
});

/** One round. `viewers`: how many pages have a scene open. */
export async function keepHouse(o: { dataDir: string; catalog: RoomCatalog; store: ProjectStore; viewers: (scene: string) => number; stopped?: () => boolean; log?: (what: object) => void }): Promise<House> {
  const { dataDir, catalog, store } = o, stopped = o.stopped ?? (() => false), log = o.log ?? (what => console.log(JSON.stringify(what))), archive = catalog.archive;
  const house: House = { moved: 0, limited: 0, pinned: 0, renamed: 0, releases: 0, stay: 0, open: 0, deleted: 0, kept: 0, done: false };
  // the archive of another data folder (a test, a tool) may be needed by scenes that this one does not hold
  if (!archive || !archive.folder.startsWith(dataDir + sep)) return { ...house, done: true };
  // the copy before releases is a copy of files that name the same builds as the ones it was taken from: it holds no build
  const aside = (path: string) => path === archive.folder || path === join(dataDir, "build") || relative(dataDir, path).startsWith("rooms-v1.sqlite") || path === join(dataDir, COPY) || path === join(dataDir, "." + COPY + "-stage");
  try {
    // release B's one copy of the project folders from before the first move (its scenes have moved since and were looked at); goes
    // with release E's first round, and this line with the release after it
    for (const name of readdirSync(dataDir)) if (/^\.?before-/.test(name)) { rmSync(join(dataDir, name), { recursive: true, force: true }); log({ deleted: name }); }
    // nothing converts to releases without the copy of the projects as they were before
    if (catalog.editions && !copyBeforeReleases(dataDir, log)) { house.stopped = "copy"; log({ house }); return house; }
    for (const item of store.renewals()) {
      await pause();
      if (stopped()) return house;
      let r: ReturnType<typeof item.renew>;
      try { r = item.renew(!!item.scene && o.viewers(item.scene) > 0); } catch (e) {
        if ((e as { code?: string }).code === "ENOSPC") throw e;
        console.error("housekeeping:", e); r = { state: "stays", limited: 0 };   // one damaged file stops nobody else
      }
      if (r.state === "moved") house.moved++;
      if (r.state === "pinned") house.pinned++;
      house.renamed += r.renamed ?? 0;
      if (r.state === "open") house.open++;
      if (r.state === "stays") house.stay++;
      house.limited += r.limited;
    }
    // What nothing names is deleted. The proof and the deletion are one step as far as anyone can see: from here on every
    // write of the store is looked at as well (store.watch), so that a name written after its file was read counts too.
    const editions = catalog.editions, oldReleases = new Set(editions?.old() ?? []);
    const old = new Set(archive.old()), unnamed = new Set([...old, ...oldReleases]), look = (text: string) => { for (const m of text.matchAll(/[0-9a-f]{64}/g)) unnamed.delete(m[0]); };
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
      for (const digest of unnamed) if (old.has(digest)) { archive.discard(digest); house.deleted++; await pause(); if (stopped()) return house; }
      // a release goes when nothing stored names it and none of its builds is left
      for (const digest of unnamed) if (oldReleases.has(digest) && editions) {
        if (editions.release(digest)?.keys.some(k => catalog.releases.some(b => b.id === k))) continue;
        editions.discard(digest); house.releases++;
      }
    } finally { unwatch(); }
    house.kept = old.size - house.deleted;
    house.done = !house.open;
  } catch (e) {
    const full = (e as { code?: string }).code === "ENOSPC";
    house.stopped = full ? "disk" : "error";
    if (!full) console.error("housekeeping:", e);
  }
  if (house.moved || house.pinned || house.stay || house.deleted || house.releases || house.stopped) log({ house });
  return house;
}
