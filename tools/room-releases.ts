// The one-time rewrite of a store to name releases (component library step 4), run on a copy of the store's folder: every
// stored scene and named version follows to the current releases and comes to name them (its pins), by the same code as the
// server's housekeeping (server/project-store.ts renewals, server/room-builds.ts). Prints what it read and did, in all and per
// edition. A second run changes nothing.
//
//   bun tools/room-releases.ts --data <rooms folder> --release <release folder> [--dry-run]   the public server's layout
//   bun tools/room-releases.ts --data <data folder> --local [--dry-run]                       a local installation (builds from source)
//
// --dry-run writes no scene, version or copy: it says what a run would do (opening the library may still lay its files and
// releases into the store's archive, as a start of the server does). Without it, the projects folder is first copied whole to
// <data>/copy-before-releases (server/housekeeping.ts), and nothing is converted unless that copy is complete. Never on a
// folder a running server uses.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { editionOf, sceneReleases, type RoomCatalog, type RoomScene } from "../shared/room.ts";
import { copyBeforeReleases, COPY } from "../server/housekeeping.ts";
import { ProjectStore } from "../server/project-store.ts";
import { pinNotice } from "../server/room-releases.ts";

/** `moved`: of the converted, those that also went to other builds (the rest only came to name their releases); a dry run cannot tell them apart. */
interface Tally { read: number; converted: number; moved: number; unchanged: number; refused: number; unreadable: number }
const tally = (): Tally => ({ read: 0, converted: 0, moved: 0, unchanged: 0, refused: 0, unreadable: 0 });
const outcome = (state: string): keyof Tally => state === "same" ? "unchanged" : state === "stays" ? "refused" : state === "unreadable" ? "unreadable" : "converted";

/** The scene a stored file holds: a scene file's record, or a named version's scene. Undefined when it cannot be read. */
function sceneIn(file: string): RoomScene | undefined {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const scene = raw?.record?.scene ?? raw?.scene;
    return scene && Array.isArray(scene.instances) && Array.isArray(scene.people) ? scene : undefined;
  } catch { return undefined; }
}

export async function convert(o: { data: string; release?: string; local?: boolean; dryRun?: boolean; log?: (what: object) => void }) {
  const data = resolve(o.data), log = o.log ?? (() => {});
  let catalog: RoomCatalog;
  if (o.release) catalog = (await import("../server/room-public-library.ts")).openPublicRoomLibrary(resolve(o.release), data).catalog;
  else if (o.local) catalog = (await (await import("../server/room-library.ts")).loadRoomLibrary(join(data, "build"))).catalog;
  else throw new Error("Give --release <release folder> for the public layout, or --local.");
  if (!catalog.editions) throw new Error("This release keeps no releases (no server/room-releases.json): there is nothing to convert to.");
  const store = new ProjectStore(data, catalog, () => {}, !!o.release);
  const installed = new Set(catalog.releases.map(r => r.id));
  const out = {
    run: o.dryRun ? "dry run" : "converted",
    scenes: tally(), versions: tally(), demo: tally(), other: tally(),
    editions: {} as Record<string, Tally>,
    /** every build a scene or version names before: installed here, and the release it stands for (its second key) */
    pins: { builds: 0, installed: 0, released: 0 },
    renamed: 0, limited: 0,
    copy: undefined as string | undefined,
  };
  if (!o.dryRun) {
    if (!copyBeforeReleases(data, log)) throw new Error("The copy of the projects could not be made: nothing was converted.");
    out.copy = join(data, COPY);
  }
  const items = store.renewals().filter(i => i.file);
  for (const item of items) {
    const file = item.file!, version = !item.scene, before = existsSync(file) ? sceneIn(file) : undefined;
    const r = item.renew(!!o.dryRun), k = outcome(r.state === "open" ? "converted" : r.state);
    out.renamed += r.renamed ?? 0; out.limited += r.limited;
    for (const t of [version ? out.versions : out.scenes, item.demo ? out.demo : out.other]) { t.read++; t[k]++; if (r.state === "moved") t.moved++; }
    const builds = before ? sceneReleases(before) : [];
    for (const b of builds) { out.pins.builds++; if (installed.has(b)) out.pins.installed++; if (catalog.editions.of(b)) out.pins.released++; }
    for (const e of new Set(builds.map(editionOf))) { const t = out.editions[e] ??= tally(); t.read++; t[k]++; if (r.state === "moved") t.moved++; }
  }
  // after a run: what each file now names opens and verifies, and every build it places is installed
  const after = { pinned: 0, unpinned: 0, readOnly: 0, missingBuild: 0, unreadable: 0 };
  if (!o.dryRun) for (const item of store.renewals().filter(i => i.file)) {
    const scene = sceneIn(item.file!);
    if (!scene) { after.unreadable++; continue; }
    const pins = store.pinsOf(item.file!);
    if (pins) after.pinned++; else after.unpinned++;
    if (pinNotice(pins, catalog)) after.readOnly++;
    if (sceneReleases(scene).some(b => !installed.has(b))) after.missingBuild++;
  }
  return { ...out, ...(o.dryRun ? {} : { after }) };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { data: { type: "string" }, release: { type: "string" }, local: { type: "boolean" }, "dry-run": { type: "boolean" } } });
  if (!values.data) { console.error("usage: bun tools/room-releases.ts --data <folder> (--release <release folder> | --local) [--dry-run]"); process.exit(2); }
  const result = await convert({ data: values.data, release: values.release, local: values.local, dryRun: values["dry-run"], log: what => console.error(JSON.stringify(what)) });
  console.log(JSON.stringify(result, null, 1));
}
