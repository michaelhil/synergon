// The local installation publishes exact asset releases. The same bytes supply the viewer, the
// numeric command solver and the digest. A changed dependency produces a different release pin.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { build } from "../generator/build.ts";
import { ROOT } from "../tools/timeline.ts";
import { writeFolder } from "./durable.ts";
import { body, read } from "../shared/components/src/index.ts";
import { createRoomLibrary, releaseInventory, type Carried, type Roles } from "./room-installed.ts";

/** The editions this installation builds: the one place in general code that names an asset. What each one is comes from its
 *  asset's roles, never from its name. Each row is an asset and a version; where its sources lie follows from them
 *  (editionSources). The order is the order the library lists them in, so the first edition that states a role is the one a
 *  furnished scene takes (server/room-model.ts). The digest each build gets is computed when it is built (step 4 of the
 *  component library programme writes it here, with a lock). */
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
] as const;

/** Where an edition is built from: assets/<asset>/releases/<version>/params and /spec where those folders exist, else the
 *  asset's own params and spec. Undefined is the asset's own. */
export function editionSources({ asset, version }: { asset: string; version: string }) {
  const own = (what: "params" | "spec") => { const dir = join(ROOT, "assets", asset, "releases", version, what); return existsSync(dir) ? dir : undefined; };
  return { paramsDir: own("params"), specDir: own("spec") };
}

/** Each asset's roles, from its component.toml (shared/components). Keyed by asset, not by edition, so that kept builds
 *  of an edition dropped from the table still open. They travel beside the built files (tools/room-dist.ts), since the
 *  public server never reads assets/. */
export function assetRoles(): Roles {
  return Object.fromEntries([...read([join(ROOT, "assets")]).comps].map(([id, c]) => [id, c.roles]));
}
/** What Synergon reads of each asset beside its roles: the [carried.synergon] table of its component.toml, keyed and
 *  travelling like the roles (room-carried.json beside room-roles.json). */
export function assetCarried(): Carried {
  const lib = read([join(ROOT, "assets")]);
  return Object.fromEntries([...lib.comps.keys()].flatMap(id => {
    const own = body(lib, id).carried.filter(c => c.owner === "synergon").map(c => c.data);
    return own.length ? [[id, Object.assign({}, ...own)]] : [];
  }));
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
  if (Object.hasOwn(roles, asset) && roles[asset]!.includes("station")) collect(join(ROOT, "assets", "manikin"), "manikin/", files);
  return files;
}

/** Builds the current editions from source. Earlier builds stay in <data>/library-archive until the stored scenes have
 *  followed to the current ones (server/housekeeping.ts); one that a scene or a saved assessment still needs is kept and
 *  marked retained. */
export async function loadRoomLibrary(buildDir: string) {
  const roles = assetRoles(), library = createRoomLibrary({ roles, carried: assetCarried() });
  const archive = join(dirname(buildDir), "library-archive"), current = new Set<string>();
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
      library.remove(digest); rmSync(join(archive, digest), { recursive: true, force: true });
    },
  };
  return library;
}
