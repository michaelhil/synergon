// The one-time rewrite of a store to name releases (component library step 4), for a COPY of a store's folder: to see on real
// data, before a release, what the server's first round will do. Every stored scene and named version follows to the current
// releases and comes to name them (its pins), by the same code as the server's housekeeping (server/project-store.ts
// renewals, server/room-builds.ts). It takes the data folder's lock (a running server holds it) and writes the marker that
// lets scenes name their releases (server/room-releases.ts CONVERTED); it makes no copy of its own.
//
//   bun tools/room-releases.ts --data <copy of the rooms folder> --release <release folder>   the public server's layout
//   bun tools/room-releases.ts --data <copy of a data folder> --local                         a local installation
//
// What it prints is comparable with step 0 (work/component-library/step0/COUNTS.md): the projects, scene files, named versions,
// empty and demo scenes counted on the disk by walking the folder, beside what the store read. It exits 1 when the two differ,
// when the store or the release store skipped anything, when a second run would change anything, or when the store's own
// self-check finds a scene it cannot read, one on a build not installed, or one that opens read-only.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { editionOf, sceneReleases, type RoomCatalog, type RoomScene } from "../shared/room.ts";
import { lockDataFolder } from "../server/data-lock.ts";
import { DEMO_WORKSPACE, ProjectStore } from "../server/project-store.ts";
import { CONVERTED } from "../server/room-releases.ts";

/** `moved`: of the converted, those that also went to other builds (the rest only came to name their releases). */
interface Tally { read: number; converted: number; moved: number; unchanged: number; refused: number; unreadable: number }
const tally = (): Tally => ({ read: 0, converted: 0, moved: 0, unchanged: 0, refused: 0, unreadable: 0 });
const outcome = (state: string): keyof Tally => state === "same" ? "unchanged" : state === "stays" ? "refused" : state === "unreadable" ? "unreadable" : "converted";
/** What step 0 counted. */
interface Counts { projects: number; scenes: number; versions: number; empty: number; demo: number }

/** The scene a stored file holds: a scene file's record, or a named version's scene. Undefined when it cannot be read. */
function sceneIn(file: string): RoomScene | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const scene = raw?.record?.scene ?? raw?.scene;
    return scene && Array.isArray(scene.instances) && Array.isArray(scene.people) ? scene : undefined;
  } catch { return undefined; }
}
const jsonFiles = (dir: string) => existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith(".json")).map(n => join(dir, n)) : [];
/** The store counted on the disk, without the store: every folder with a project.json, its scene files and named versions
 *  (a project's own folders are not searched for more projects, the rest is). */
const OWN = new Set(["scenes", "versions", "dependencies"]);
function onDisk(projects: string): Counts {
  const c: Counts = { projects: 0, scenes: 0, versions: 0, empty: 0, demo: 0 };
  const walk = (dir: string) => {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (entries.some(e => e.name === "project.json" && e.isFile())) {
      c.projects++;
      let demo = false; try { demo = JSON.parse(readFileSync(join(dir, "project.json"), "utf8")).workspace === DEMO_WORKSPACE; } catch { /* counted, not read */ }
      for (const f of jsonFiles(join(dir, "scenes"))) { c.scenes++; if (demo) c.demo++; if (sceneIn(f)?.instances.length === 0) c.empty++; }
      c.versions += jsonFiles(join(dir, "versions")).length;
    }
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith(".") && !OWN.has(e.name.toLowerCase())) walk(join(dir, e.name));
  };
  if (existsSync(projects)) walk(projects);
  return c;
}

export async function convert(o: { data: string; release?: string; local?: boolean }) {
  const data = resolve(o.data), unlock = lockDataFolder(data, 0);
  try {
    let catalog: RoomCatalog, releases: { releases: number; skipped: number } | undefined;
    if (o.release) { const lib = (await import("../server/room-public-library.ts")).openPublicRoomLibrary(resolve(o.release), data); catalog = lib.catalog; releases = lib.health().releases; }
    else if (o.local) catalog = (await (await import("../server/room-library.ts")).loadRoomLibrary(join(data, "build"))).catalog;
    else throw new Error("Give --release <release folder> for the public layout, or --local.");
    const disk = onDisk(join(data, "projects"));
    writeFileSync(join(data, CONVERTED), JSON.stringify({ at: new Date().toISOString(), by: "tools/room-releases.ts" }));
    const store = new ProjectStore(data, catalog, () => {}, !!o.release);
    const installed = new Set(catalog.releases.map(r => r.id));
    const out = {
      disk,
      read: { projects: 0, scenes: 0, versions: 0, empty: 0, demo: 0 } as Counts,
      skipped: store.health().skipped,
      releases,
      scenes: tally(), versions: tally(), demo: tally(), other: tally(),
      editions: {} as Record<string, Tally>,
      /** every build a scene or version names before: installed here, and the release it stands for (its second key) */
      pins: { builds: 0, installed: 0, released: 0 },
      renamed: 0, limited: 0,
      /** files a second run would write (none), and what the store's self-check finds after */
      again: 0,
      selfCheck: undefined as unknown,
      ok: false,
    };
    for (const item of store.renewals()) {
      if (!item.file) { out.read.projects++; item.renew(); continue; }
      const version = !item.scene, before = sceneIn(item.file);
      const r = item.renew(), k = outcome(r.state);
      if (version) out.read.versions++; else { out.read.scenes++; if (item.demo) out.read.demo++; if (before?.instances.length === 0) out.read.empty++; }
      out.renamed += r.renamed ?? 0; out.limited += r.limited;
      for (const t of [version ? out.versions : out.scenes, item.demo ? out.demo : out.other]) { t.read++; t[k]++; if (r.state === "moved") t.moved++; }
      const builds = before ? sceneReleases(before) : [];
      for (const b of builds) { out.pins.builds++; if (installed.has(b)) out.pins.installed++; if (catalog.editions.of(b)) out.pins.released++; }
      for (const e of new Set(builds.map(editionOf))) { const t = out.editions[e] ??= tally(); t.read++; t[k]++; if (r.state === "moved") t.moved++; }
    }
    for (const item of store.renewals()) if (item.file && item.renew().state !== "same") out.again++;
    await store.selfCheck(0, () => false);
    const check = store.health().selfCheck!;
    out.selfCheck = check;
    out.skipped = store.health().skipped;
    out.ok = (Object.keys(disk) as (keyof Counts)[]).every(k => disk[k] === out.read[k]) && Object.values(out.skipped).every(n => n === 0) &&
      !releases?.skipped && out.again === 0 && check.unreadable === 0 && check.readOnly === 0 && check.missingEdition === 0;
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
