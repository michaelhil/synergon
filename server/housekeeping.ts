// House rules of an installation (owner, 2026-12-02: no old builds on the server, keep it lean): when a release has been live
// for ten minutes, its stored scenes follow to the current builds of their assets (server/room-builds.ts), and the builds that
// nothing on the disk names any more are deleted.
//
// Not earlier: a deploy that fails its checks goes back to the release before within minutes, and that release must find the
// scenes and the builds as it left them. Until then nothing on the disk changes but the new builds laid beside the old ones.
// Every step can be interrupted and done again: a scene is either the old file or the new one, and a build goes receipt first.
// What is not finished is tried again every ten minutes and after every start.
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { RoomCatalog } from "../shared/room.ts";
import { LIMITS } from "./limits.ts";
import type { ProjectStore } from "./project-store.ts";

export interface House {
  /** Scenes and named versions moved to current builds in this run, and adjustments set to a limit of the new build. */
  moved: number; limited: number;
  /** Names that followed an earlier name (was). */
  renamed: number;
  /** Scenes that stay on their builds because something of them would be lost. */
  stay: number;
  /** Scenes with something to move that someone has open: moved at a later round. An open scene that is current does not count. */
  open: number;
  /** Builds deleted, and builds kept because a scene, a saved assessment or a package still names them. */
  deleted: number; kept: number;
  /** Why the round ended early, if it did. */
  stopped?: "disk" | "error";
  /** A release record could not be read, so no build was deleted: a record that cannot be read cannot say which build it
   *  names (DESIGN-v6 section 7, REVIEW-D B2). No scene was followed either: a scene whose history carries that release would
   *  have its history ended there, for a fault that may be repaired (REVIEW-D-COMPLETE-2 m-d). The round is not done until
   *  it can be read or is removed; the records are read again at every round, so a repaired one counts at the next round,
   *  without a restart (REVIEW-D-2 m-g). */
  unread: boolean;
  done: boolean;
}
const pause = () => new Promise<void>(go => { setTimeout(go, LIMITS.housePauseMs).unref?.(); });
const files = (dir: string, skip: (path: string) => boolean): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  return skip(path) ? [] : e.isDirectory() ? files(path, skip) : e.isFile() ? [path] : [];
});

/** One round. `viewers`: how many pages have a scene open. */
export async function keepHouse(o: { dataDir: string; catalog: RoomCatalog; store: ProjectStore; viewers: (scene: string) => number; stopped?: () => boolean; log?: (what: object) => void }): Promise<House> {
  const { dataDir, catalog, store } = o, stopped = o.stopped ?? (() => false), log = o.log ?? (what => console.log(JSON.stringify(what))), archive = catalog.archive;
  const house: House = { moved: 0, limited: 0, renamed: 0, stay: 0, open: 0, deleted: 0, kept: 0, unread: false, done: false };
  // the archive of another data folder (a test, a tool) may be needed by scenes that this one does not hold
  if (!archive || !archive.folder.startsWith(dataDir + sep)) return { ...house, done: true };
  const aside = (path: string) => path === archive.folder || path === join(dataDir, "build");
  try {
    // release B's one copy of the project folders from before the first move (its scenes have moved since and were looked at); goes
    // with release E's first round, and this line with the release after it
    for (const name of readdirSync(dataDir)) if (/^\.?before-/.test(name)) { rmSync(join(dataDir, name), { recursive: true, force: true }); log({ deleted: name }); }
    // the release records not yet read are read again first (REVIEW-D-2 m-g): one repaired while the server runs counts in
    // this round, for the scenes it opens as for the names it gives. While one cannot be read, nothing moves and nothing is
    // deleted (REVIEW-D-COMPLETE-2 m-d): a scene whose history carries its release would lose its undo there for good.
    if (archive.releases().skipped > 0) { house.unread = true; house.kept = archive.old().length; log({ house }); return house; }
    for (const item of store.renewals()) {
      await pause();
      if (stopped()) return house;
      let r: ReturnType<typeof item.renew>;
      try { r = item.renew(!!item.scene && o.viewers(item.scene) > 0); } catch (e) {
        if ((e as { code?: string }).code === "ENOSPC") throw e;
        console.error("housekeeping:", e); r = { state: "stays", limited: 0 };   // one damaged file stops nobody else
      }
      if (r.state === "moved") house.moved++;
      house.renamed += r.renamed ?? 0;
      if (r.state === "open") house.open++;
      if (r.state === "stays") house.stay++;
      house.limited += r.limited;
    }
    // What nothing names is deleted. The proof and the deletion are one step as far as anyone can see: from here on every
    // write of the store is looked at as well (store.watch), so that a name written after its file was read counts too.
    // One text rule (DESIGN-v6 section 7): a 64-hex string names a build when it is the build's digest, or the digest of a
    // release of that build (a scene of parts names its releases: in its lock, its history, saved runs, packages). Every
    // release record that can be read says which build it is of, in the catalogue or not; while any cannot be read, nothing
    // is deleted.
    const releases = archive.releases(), named = releases.named, old = new Set(archive.old());
    if (releases.skipped > 0) { house.unread = true; house.kept = old.size; log({ house }); return house; }
    const unnamed = new Set(old), look = (text: string) => { for (const m of text.matchAll(/[0-9a-f]{64}/g)) { unnamed.delete(m[0]); const b = named.get(m[0]); if (b) unnamed.delete(b); } };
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
      // written in a pause takes its build off the list. Its releases go with it (archive.discard).
      for (const digest of unnamed) { archive.discard(digest); house.deleted++; await pause(); if (stopped()) return house; }
    } finally { unwatch(); }
    house.kept = old.size - house.deleted;
    house.done = !house.open;
  } catch (e) {
    const full = (e as { code?: string }).code === "ENOSPC";
    house.stopped = full ? "disk" : "error";
    if (!full) console.error("housekeeping:", e);
  }
  if (house.moved || house.stay || house.deleted || house.stopped || house.unread) log({ house });
  return house;
}
