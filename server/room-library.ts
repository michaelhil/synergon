// The local installation publishes exact asset releases. The same bytes supply the viewer, the
// numeric command solver and the digest. A changed dependency produces a different release pin.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { build } from "../generator/build.ts";
import { ROOT } from "../tools/timeline.ts";
import { writeFolder } from "./durable.ts";
import { body, read, release, type Release } from "../shared/components/src/index.ts";
import { createRoomLibrary, releaseInventory, type Roles } from "./room-installed.ts";
import { openEditions, releasesFolder } from "./room-releases.ts";

/** The editions this installation builds: the one place in general code that names an asset. What each one is comes from its
 *  asset's roles, never from its name. Each row is an asset and a version; where its sources lie follows from them
 *  (editionSources). The order is the order the library lists them in, so the first edition that states a role is the one a
 *  furnished scene takes (server/room-model.ts). Each build is frozen as a release when it is built (editionRelease). */
export const editions = [
  { asset: "rig-b", version: "1" },
  { asset: "floor-display", version: "1" },
  { asset: "floor-display", version: "2" },
  { asset: "wall-display", version: "1" },
  { asset: "wall-display", version: "2" },
  { asset: "operator-desk", version: "1" },
  { asset: "supervisor-desk", version: "1" },
  { asset: "video-wall", version: "1" },
  { asset: "task-chair", version: "1" },
  { asset: "floor-box", version: "1" },
  { asset: "distribution-board", version: "1" },
  { asset: "equipment-rack", version: "1" },
  { asset: "wall-display", version: "3" },
  { asset: "sit-stand-desk", version: "1" },
  { asset: "sit-stand-desk", version: "2" },
  { asset: "bookcase", version: "1" },
] as const;

/** Where an edition is built from: assets/<asset>/releases/<version>/params and /spec where those folders exist, else the
 *  asset's own params and spec. Both paths are absolute. */
export function editionSources({ asset, version }: { asset: string; version: string }) {
  const from = (what: "params" | "spec") => { const kept = join(ROOT, "assets", asset, "releases", version, what); return existsSync(kept) ? kept : join(ROOT, "assets", asset, what); };
  return { paramsDir: from("params"), specDir: from("spec") };
}

/** What each asset is, from its component.toml (shared/components): its roles, and what Synergon reads of it beside them
 *  (its [carried.synergon] table). Keyed by asset, not by edition, so that kept builds of an edition dropped from the table
 *  still open. One file carries it beside the built files (room-roles.json, tools/room-dist.ts), since the public server
 *  never reads assets/. */
export function assetRoles(): Roles {
  const lib = read([join(ROOT, "assets")]);
  return Object.fromEntries([...lib.comps].map(([id, c]) => {
    const own = body(lib, id).carried.filter(x => x.owner === "synergon").map(x => x.data);
    return [id, { roles: c.roles, ...(own.length ? { carried: Object.assign({}, ...own) } : {}) }];
  }));
}

/** An edition's build frozen as a release (component library step 4): the asset's component.toml and the build's lifted view
 *  (`lifted`, generator/lift.ts), read as one library; its id is the edition, its second key the build's own pin. A build the
 *  package finds an error in is not released, and not installed either. */
export function editionRelease(o: { asset: string; version: string; lifted: string; build: string; assets?: string }): Release {
  const edition = o.asset + "@" + o.version, lib = read([o.assets ?? join(ROOT, "assets"), o.lifted]);
  const r = release(lib, o.asset, { id: edition, build: edition + "#" + o.build });
  if (Array.isArray(r)) throw new Error(edition + " cannot be released: " + r.map(f => f.where + " " + f.text).join("; "));
  return r;
}

function collect(dir: string, prefix: string, files: Map<string, Buffer>) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith(".")) continue;
    const name = prefix + item.name, path = join(dir, item.name);
    if (item.isDirectory()) collect(path, name + "/", files);
    else if (item.isFile()) files.set(name, readFileSync(path));
  }
}

/** The person packages an asset's editions carry: those of the person model (its folder below) when its roles include station, else none. */
export function peopleFiles(asset: string, roles: Roles) {
  const files = new Map<string, Buffer>();
  if (Object.hasOwn(roles, asset) && roles[asset]!.roles.includes("station")) collect(join(ROOT, "assets", "manikin"), "manikin/", files);
  return files;
}

/** Builds the current editions from source. Earlier builds stay in <data>/library-archive until the stored scenes have
 *  followed to the current ones (server/housekeeping.ts); one that a scene or a saved assessment still needs is kept and
 *  marked retained. */
export async function loadRoomLibrary(buildDir: string) {
  const roles = assetRoles(), library = createRoomLibrary({ roles });
  const archive = join(dirname(buildDir), "library-archive"), current = new Set<string>(), frozen: Release[] = [];
  mkdirSync(archive, { recursive: true });
  const keep = (id: string, digest: string, payload: Map<string, Buffer>) => {
    if (existsSync(join(archive, digest))) return;
    const stage = mkdtempSync(join(archive, ".stage-"));
    try {
      writeFolder(stage, [...payload, [".pin", Buffer.from(id)]]);
      renameSync(stage, join(archive, digest));
    } finally { rmSync(stage, { recursive: true, force: true }); }
  };
  // The build left by the previous start may be what saved scenes are pinned to: keep it before rebuilding.
  for (const edition of editions) {
    const { asset, version } = edition, name = asset + "@" + version, dir = join(buildDir, name);
    const glb = join(dir, asset + ".glb"), manifest = join(dir, asset + ".manifest.json");
    if (!existsSync(glb) || !existsSync(manifest)) continue;
    const payload = new Map([["model.glb", readFileSync(glb)], ["manifest.json", readFileSync(manifest)], ...peopleFiles(asset, roles)]);
    const { digest } = releaseInventory(payload);
    keep(name + "#" + digest, digest, payload);
  }
  for (const edition of editions) {
    const { asset, version } = edition, name = asset + "@" + version;
    const built = await build({ asset, ...editionSources(edition), outDir: join(buildDir, name), quiet: true });
    if (!built.ok) throw new Error(name + ": " + built.messages.join("\n"));
    const payload = new Map([["model.glb", readFileSync(built.glbPath)], ["manifest.json", readFileSync(built.manifestPath)], ...peopleFiles(asset, roles)]);
    const { digest } = releaseInventory(payload), id = name + "#" + digest;
    frozen.push(editionRelease({ asset, version, lifted: join(buildDir, name, "lifted"), build: digest }));
    library.install(id, payload);
    current.add(id);
    keep(id, digest, payload);
  }
  for (const digest of readdirSync(archive)) {
    if (!/^[0-9a-f]{64}$/.test(digest) || !existsSync(join(archive, digest, ".pin"))) continue;
    // an earlier build that is damaged is left out: the scenes that need it say so when they are opened, the rest works
    try {
      const id = readFileSync(join(archive, digest, ".pin"), "utf8");
      if (current.has(id) || !id.endsWith("#" + digest)) continue;
      const payload = new Map<string, Buffer>();
      collect(join(archive, digest), "", payload);
      payload.delete(".pin");
      library.install(id, payload);
    } catch (e) { console.error(JSON.stringify({ skipped: "editions", what: digest, why: String(e instanceof Error ? e.message : e).slice(0, 300) })); }
  }
  for (const item of library.catalog.releases) if (!current.has(item.id)) item.retained = true;
  const shipped = new Set([...current].map(id => id.slice(-64)));
  library.catalog.shipped = current;
  library.catalog.archive = {
    folder: archive,
    old: () => readdirSync(archive).filter(d => /^[0-9a-f]{64}$/.test(d) && !shipped.has(d)),
    discard(digest) {
      if (shipped.has(digest)) throw new Error("A current edition is never discarded");
      // its releases go with it
      const pin = library.catalog.releases.find(r => r.digest === digest)?.id;
      if (pin) store.drop(pin);
      library.remove(digest); rmSync(join(archive, digest), { recursive: true, force: true });
    },
    releases: () => store.releases(),
  };
  const store = openEditions(releasesFolder(archive), frozen);
  library.catalog.editions = store.editions;
  return Object.assign(library, { shipped: frozen });
}
