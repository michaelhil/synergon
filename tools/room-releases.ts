// The one-time rewrite of a store to name releases (component library step 4), meant for a copy of a store's folder: to see on
// real data, before a release, what the server's first round will do. Every stored scene and named version follows to the
// current releases and comes to name them (its pins), by the same code as the server's housekeeping (server/project-store.ts
// renewals, server/room-builds.ts). It takes the data folder's lock (a running server holds it), and it begins as the server's
// first round does: the copy of the projects with its manifest, checked, then the marker (server/housekeeping.ts
// copyBeforeReleases). So even on the live folder, with the service stopped, there is a way back.
//
//   bun tools/room-releases.ts --data <copy of the rooms folder> --release <release folder>   the public server's layout
//   bun tools/room-releases.ts --data <copy of a data folder> --local                         a local installation
//
// What it prints is comparable with step 0 (work/component-library/step0/COUNTS.md): the projects (project.json files), scene
// files, named versions, empty and demo scenes counted on the disk by walking the folder, beside what the store read, and the
// entries directly in projects/ (project folders and workspaces.json, each one entry), which is what a listing of it counts. Every file under projects/ is
// classified: one the store does not read (a project folder without project.json, one in a dot folder or inside another's
// scenes/, a scene file ending .JSON, anything else) is listed by its path. It exits 1 when any file is unread, when the counts
// differ, when the store or the release store skipped anything, when any scene or version is refused (it stays on its builds:
// each listed by its path with the reason), when a second run would change or refuse anything (counted apart), or when the
// store's own self-check, before the conversion (`before`) or after it, finds a scene or version it cannot read, one on a build
// not installed, or one that opens read-only, or when a build a scene or version names is not installed here. A scene that
// names no releases yet and stands on a build not installed is refused, never moved (server/project-store.ts gone).
// There is no flag to accept a refusal: a refused scene is a question for the owner before the release.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { editionOf, sceneReleases, type RoomCatalog, type RoomScene } from "../shared/room.ts";
import { lockDataFolder } from "../server/data-lock.ts";
import { copyBeforeReleases } from "../server/housekeeping.ts";
import { DEMO_WORKSPACE, ProjectStore, type Renewal } from "../server/project-store.ts";
import { sceneShapeOk } from "../server/room-model.ts";

/** `moved`: of the converted, those that also went to other builds (the rest only came to name their releases). */
interface Tally { read: number; converted: number; moved: number; unchanged: number; refused: number; unreadable: number }
const tally = (): Tally => ({ read: 0, converted: 0, moved: 0, unchanged: 0, refused: 0, unreadable: 0 });
const outcome = (state: string): keyof Tally => state === "same" ? "unchanged" : state === "stays" ? "refused" : state === "unreadable" ? "unreadable" : "converted";
/** What step 0 counted. */
interface Counts { projects: number; scenes: number; versions: number; empty: number; demo: number }

/** The scene a stored file holds: a scene file's record, or a named version's scene. Undefined when it cannot be read, or its
 *  assets and people are not as the store reads them (server/room-model.ts sceneShapeOk). */
function sceneIn(file: string): Pick<RoomScene, "instances" | "people"> | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const scene: unknown = raw?.record?.scene ?? raw?.scene;
    return sceneShapeOk(scene) ? scene : undefined;
  } catch { return undefined; }
}
const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(join(dir, e.name)) : [join(dir, e.name)]);
/** The store counted on the disk, without the store: every file named project.json is a project, every .json file (any case)
 *  in a folder named scenes or versions (any case) a scene or a named version, wherever it lies. */
function onDisk(files: string[]): Counts {
  const c: Counts = { projects: 0, scenes: 0, versions: 0, empty: 0, demo: 0 };
  for (const f of files) {
    const folder = basename(dirname(f)).toLowerCase(), json = f.toLowerCase().endsWith(".json");
    if (basename(f) === "project.json") c.projects++;
    else if (json && folder === "versions") c.versions++;
    else if (json && folder === "scenes") {
      c.scenes++;
      if (sceneIn(f)?.instances.length === 0) c.empty++;
      try { if (JSON.parse(readFileSync(join(dirname(dirname(f)), "project.json"), "utf8")).workspace === DEMO_WORKSPACE) c.demo++; } catch { /* no project of its own */ }
    }
  }
  return c;
}

export async function convert(o: { data: string; release?: string; local?: boolean }) {
  const data = resolve(o.data), unlock = lockDataFolder(data, 0);
  try {
    let catalog: RoomCatalog, releases: { releases: number; skipped: number } | undefined;
    if (o.release) { const lib = (await import("../server/room-public-library.ts")).openPublicRoomLibrary(resolve(o.release), data); catalog = lib.catalog; releases = lib.health().releases; }
    else if (o.local) catalog = (await (await import("../server/room-library.ts")).loadRoomLibrary(join(data, "build"))).catalog;
    else throw new Error("Give --release <release folder> for the public layout, or --local.");
    const root = join(data, "projects"), files = existsSync(root) ? all(root) : [], disk = onDisk(files), entries = existsSync(root) ? readdirSync(root, { withFileTypes: true }) : [];
    if (!copyBeforeReleases(data, what => console.error(JSON.stringify(what)))) throw new Error("The copy of the projects could not be made or checked: nothing was converted.");
    const store = new ProjectStore(data, catalog, () => {}, !!o.release);
    // every file the store reads: each project's own files, its scenes and named versions, and the list of workspaces
    const read = new Set<string>([join(root, "workspaces.json")]);
    for (const p of store.list()) for (const name of ["project.json", "project.md", "assessment.json", join("dependencies", "embedded.json")]) read.add(join(root, p.folder, name));
    for (const item of store.renewals()) if (item.file) read.add(item.file);
    const installed = new Set(catalog.releases.map(r => r.id));
    // the store's look at every scene and version as it is, before anything converts
    await store.selfCheck(0, () => false);
    const before = store.selfCheckCounts()!;
    const out = {
      disk,
      /** the entries directly in projects/: folders (projects, and anything else) and files (workspaces.json) */
      entries: { all: entries.length, folders: entries.filter(e => e.isDirectory()).length, files: entries.filter(e => !e.isDirectory()).length },
      read: { projects: 0, scenes: 0, versions: 0, empty: 0, demo: 0 } as Counts,
      /** files under projects/ the store does not read, by path */
      unread: files.filter(f => !read.has(f)).map(f => relative(root, f)),
      skipped: store.skippedCounts(),
      releases,
      scenes: tally(), versions: tally(), demo: tally(), other: tally(),
      editions: {} as Record<string, Tally>,
      /** every build a scene or version names before: installed here, and the release it stands for (its second key) */
      pins: { builds: 0, installed: 0, released: 0 },
      renamed: 0, limited: 0,
      /** files a second run would write (none), scenes and versions it refuses again (they stay on their builds), and what the
       *  store's self-check finds after */
      again: 0, refusedAgain: 0,
      /** every scene and version refused, by its path, with why (the first run's, and any the second run refuses that the first did not);
       *  also each one that could not be read, or on which the conversion failed, so that the report is always written */
      refused: [] as { file: string; why: string }[],
      /** the store's self-check before the conversion, and after it */
      before,
      selfCheck: undefined as unknown,
      ok: false,
    };
    /** Each file named once per reason: the path under projects/ (a project's own files by its folder) and why. */
    const list = (file: string, why: string) => { if (!out.refused.some(x => x.file === file && x.why === why)) out.refused.push({ file, why }); };
    const failed = (e: unknown) => "the conversion failed on it: " + (e instanceof Error ? e.message : String(e));
    /** One renewal, which never ends the run: a file it fails on is listed with why (a fault of the store, not of the file, too). */
    const renew = (item: { renew: () => Renewal }, file: string): Renewal => { try { return item.renew(); } catch (e) { list(file, failed(e)); return { state: "unreadable", limited: 0 }; } };
    for (const item of store.renewals()) {
      if (!item.file) { out.read.projects++; renew(item, item.folder ? relative(root, item.folder) || "." : "(a project)"); continue; }
      const version = !item.scene, file = relative(root, item.file);
      // everything read of the file, and its renewal, inside the catch: whatever is in it, it is listed and the report is written
      let before: Pick<RoomScene, "instances" | "people"> | undefined, r: Renewal, builds: string[], editions: string[];
      try { before = sceneIn(item.file); r = item.renew(); builds = before ? sceneReleases(before) : []; editions = [...new Set(builds.map(editionOf))]; }
      catch (e) { list(file, failed(e)); before = undefined; r = { state: "unreadable", limited: 0 }; builds = []; editions = []; }
      const k = outcome(r.state);
      if (r.state === "stays") list(file, r.why ?? "it stays on its builds");
      if (r.state === "unreadable" && !out.refused.some(x => x.file === file)) list(file, "it could not be read: not JSON, or a scene whose assets and people are not as a stored scene's must be");
      if (version) out.read.versions++; else { out.read.scenes++; if (item.demo) out.read.demo++; if (before?.instances.length === 0) out.read.empty++; }
      out.renamed += r.renamed ?? 0; out.limited += r.limited;
      for (const t of [version ? out.versions : out.scenes, item.demo ? out.demo : out.other]) { t.read++; t[k]++; if (r.state === "moved") t.moved++; }
      for (const b of builds) { out.pins.builds++; if (installed.has(b)) out.pins.installed++; if (catalog.editions.of(b)) out.pins.released++; }
      for (const e of editions) { const t = out.editions[e] ??= tally(); t.read++; t[k]++; if (r.state === "moved") t.moved++; }
    }
    for (const item of store.renewals()) if (item.file) {
      const file = relative(root, item.file), r = renew(item, file);
      if (r.state === "stays") { out.refusedAgain++; if (!out.refused.some(x => x.file === file)) out.refused.push({ file, why: r.why ?? "it stays on its builds" }); }
      else if (r.state !== "same" && r.state !== "unreadable") out.again++;   // one it cannot read is listed above
    }
    await store.selfCheck(0, () => false);
    const check = store.selfCheckCounts()!;
    out.selfCheck = check;
    out.skipped = store.skippedCounts();
    out.ok = !out.unread.length && (Object.keys(disk) as (keyof Counts)[]).every(k => disk[k] === out.read[k]) && Object.values(out.skipped).every(n => n === 0) &&
      !releases?.skipped && !out.refused.length && out.refusedAgain === 0 && out.again === 0 && [out.scenes, out.versions].every(t => t.refused === 0 && t.unreadable === 0) &&
      check.unreadable === 0 && check.readOnly === 0 && check.missingEdition === 0 &&
      before.unreadable === 0 && before.readOnly === 0 && before.missingEdition === 0 && out.pins.installed === out.pins.builds;
    return out;
  } finally { unlock(); }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { data: { type: "string" }, release: { type: "string" }, local: { type: "boolean" } } });
  if (!values.data) { console.error("usage: bun tools/room-releases.ts --data <copy of a data folder> (--release <release folder> | --local)"); process.exit(2); }
  try {
    const result = await convert({ data: values.data, release: values.release, local: values.local });
    console.log(JSON.stringify(result, null, 1));
    process.exit(result.ok ? 0 : 1);
  } catch (e) { console.error(e instanceof Error ? e.message : e); process.exit(1); }
}
