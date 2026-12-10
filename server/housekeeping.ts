// House rules of an installation (owner, 2026-12-02: no old builds on the server, keep it lean): when a release has been live
// for ten minutes, its stored scenes follow to the current builds of their assets (server/room-builds.ts), and the builds that
// nothing on the disk names any more are deleted.
//
// Not earlier: a deploy that fails its checks goes back to the release before within minutes, and that release must find the
// scenes and the builds as it left them. Until then nothing on the disk changes but the new builds laid beside the old ones.
// Every step can be interrupted and done again: a scene is either the old file or the new one, and a build goes receipt first.
// What is not finished is tried again every ten minutes and after every start.
//
// Releases (component library step 4): the first round of a data folder rewrites every stored scene and named version once, to
// name the releases it stands on. Before it changes anything it makes one full copy of the projects folder (COPY, below), then
// writes the marker (CONVERTED, server/room-releases.ts) outside it; from the marker on, every scene written names its releases,
// and no copy is made again, so that the copy is always of the data as it was before. The copy stays until the owner removes it
// (after the next release, on the owner's word). While it is there the builds it names are kept like any other's, so that a
// scene put back from it opens on the builds it names; it is read for names, never converted.
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import type { RoomCatalog } from "../shared/room.ts";
import { LIMITS } from "./limits.ts";
import type { ProjectStore } from "./project-store.ts";
import { CONVERTED } from "./room-releases.ts";

export interface House {
  /** Scenes and named versions moved to current builds in this run, and adjustments set to a limit of the new build. */
  moved: number; limited: number;
  /** Scenes and named versions that only came to name their releases, and names that followed an earlier name (was). */
  pinned: number; renamed: number;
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
const STAGE = "." + COPY + "-stage", MANIFEST = "manifest.json";
/** Every file of a folder by its path inside it, with its sha256, and the totals. */
function measure(dir: string): { files: number; bytes: number; sha256: Record<string, string> } {
  const sha256: Record<string, string> = {}; let bytes = 0;
  for (const path of files(dir, () => false).sort()) { const data = readFileSync(path); bytes += data.length; sha256[relative(dir, path).split(sep).join("/")] = createHash("sha256").update(data).digest("hex"); }
  return { files: Object.keys(sha256).length, bytes, sha256 };
}
/** What differs between two measures: the paths missing, added or changed, at most a few named. */
function differs(want: ReturnType<typeof measure>, got: ReturnType<typeof measure>): string | undefined {
  const paths = [...new Set([...Object.keys(want.sha256), ...Object.keys(got.sha256)])].filter(p => want.sha256[p] !== got.sha256[p]);
  return paths.length ? `${paths.length} file(s) differ (${paths.slice(0, 3).join(", ")}${paths.length > 3 ? ", …" : ""})` : undefined;
}
/** The copy, made once, before the marker: in a folder beside it first, with a manifest of every file it was taken from (its
 *  path and sha256), then renamed, so that a copy that is there is complete (one that was interrupted is made again). Before
 *  the marker is written, in one synchronous step (nothing of the server writes in between): the copy must hold exactly what
 *  its manifest says, or it is left for the owner and nothing is converted; and it must be the projects folder as it is now.
 *  A copy of an earlier state (a start that stopped between the copy and the marker, and edits since, under the release
 *  before), or one whose manifest has no sha256 per file (of an earlier kind), is made again: nothing converts before the
 *  marker, so the projects are still the data as it was before. A data
 *  folder with the marker is converted and never copied again. True when the folder may be converted. */
export function copyBeforeReleases(dataDir: string, log: (what: object) => void): boolean {
  const marker = join(dataDir, CONVERTED), final = join(dataDir, COPY), stage = join(dataDir, STAGE), from = join(dataDir, "projects");
  if (existsSync(marker)) return true;
  try {
    const now = measure(from);
    for (let made = false; ; made = true) {
      if (!existsSync(final)) {
        rmSync(stage, { recursive: true, force: true });
        cpSync(from, join(stage, "projects"), { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
        writeFileSync(join(stage, MANIFEST), JSON.stringify({ files: now.files, bytes: now.bytes, at: new Date().toISOString(), sha256: now.sha256 }));
        renameSync(stage, final);
        log({ copied: COPY, files: now.files, bytes: now.bytes });
      }
      const want = JSON.parse(readFileSync(join(final, MANIFEST), "utf8"));
      // a manifest of an earlier kind, without a sha256 per file, cannot say what the copy holds: made again (no marker yet)
      if (!want.sha256 || typeof want.sha256 !== "object") {
        if (made) throw new Error("the copy made now has no sha256 in its manifest");
        log({ copyRemade: COPY, why: "its manifest has no sha256 per file" });
        rmSync(final, { recursive: true, force: true });
        continue;
      }
      const got = measure(join(final, "projects"));
      if (got.files !== want.files || got.bytes !== want.bytes)
        throw new Error(`the copy holds ${got.files} files and ${got.bytes} bytes, its manifest says ${want.files} and ${want.bytes}`);
      const wrong = differs({ files: want.files, bytes: want.bytes, sha256: want.sha256 }, got);
      if (wrong) throw new Error("the copy does not hold what its manifest says: " + wrong);
      const since = differs(got, now);
      if (!since) { writeFileSync(marker, JSON.stringify({ at: new Date().toISOString(), copy: COPY, checked: true, files: want.files, bytes: want.bytes })); return true; }
      if (made) throw new Error("the copy made now differs from the projects: " + since);
      log({ copyRemade: COPY, why: "the projects changed since the copy: " + since });
      rmSync(final, { recursive: true, force: true });
    }
  } catch (e) {
    rmSync(stage, { recursive: true, force: true });
    console.error("housekeeping: the copy before releases could not be made:", e);
    return false;
  }
}
/** What the marker says of the copy: true when the copy was checked against its manifest and the projects before it was written. */
export function copyChecked(dataDir: string): boolean {
  try { return JSON.parse(readFileSync(join(dataDir, CONVERTED), "utf8")).checked === true; } catch { return false; }
}
const pause = () => new Promise<void>(go => { setTimeout(go, LIMITS.housePauseMs).unref?.(); });
const files = (dir: string, skip: (path: string) => boolean): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  return skip(path) ? [] : e.isDirectory() ? files(path, skip) : e.isFile() ? [path] : [];
});

/** One round. `viewers`: how many pages have a scene open. */
export async function keepHouse(o: { dataDir: string; catalog: RoomCatalog; store: ProjectStore; viewers: (scene: string) => number; stopped?: () => boolean; log?: (what: object) => void }): Promise<House> {
  const { dataDir, catalog, store } = o, stopped = o.stopped ?? (() => false), log = o.log ?? (what => console.log(JSON.stringify(what))), archive = catalog.archive;
  const house: House = { moved: 0, limited: 0, pinned: 0, renamed: 0, stay: 0, open: 0, deleted: 0, kept: 0, done: false };
  // the archive of another data folder (a test, a tool) may be needed by scenes that this one does not hold
  if (!archive || !archive.folder.startsWith(dataDir + sep)) return { ...house, done: true };
  // the copy before releases is read for names like the projects (a scene put back from it must find its builds); its stage is not
  const aside = (path: string) => path === archive.folder || path === join(dataDir, "build") || relative(dataDir, path).startsWith("rooms-v1.sqlite") || path === join(dataDir, STAGE);
  try {
    // release B's one copy of the project folders from before the first move (its scenes have moved since and were looked at); goes
    // with release E's first round, and this line with the release after it
    for (const name of readdirSync(dataDir)) if (/^\.?before-/.test(name)) { rmSync(join(dataDir, name), { recursive: true, force: true }); log({ deleted: name }); }
    // nothing converts to releases without the copy of the projects as they were before
    if (!copyBeforeReleases(dataDir, log)) { house.stopped = "copy"; log({ house }); return house; }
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
  if (house.moved || house.pinned || house.stay || house.deleted || house.stopped) log({ house });
  return house;
}
