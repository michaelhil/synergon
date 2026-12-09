// Releases of the editions (component library step 4). Every build of an edition is frozen as a release of the shared
// package (shared/components/src/release.ts): what the asset's component.toml and the build's lifted view say, a lock of every
// type it reaches, the GLB's checksum, the package's digest, and the build's own pin (<asset>@<version>#<build digest>) as
// its second key, so that every pin a scene, a named version, a saved assessment or a package holds still resolves.
// A stored scene names the releases it stands on (`pins`, beside its record in its file: server/project-store.ts). They are
// verified when the scene is opened; a pin that fails opens it read-only with a plain notice, and nothing is changed at read.
// The releases lie in <archive>/releases/<digest>.json, inside the folder the housekeeping never reads for names, so that a
// release is kept while a stored file names it and deleted with the builds otherwise (server/housekeeping.ts).
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { canonical, keepRelease, open, storedReleases, type Release } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog, type RoomEditions, type RoomScene, type ScenePin } from "../shared/room.ts";

/** The folder of the releases beside an installation's builds. */
export const releasesFolder = (archive: string) => join(archive, "releases");
const short = (d: string) => d.slice(0, 12);

/** The release store of an installation: the releases it ships written first (each verified), then every stored release
 *  read and verified; one that cannot be read or does not verify is left out and counted, never stops the server. */
export function openEditions(folder: string, shipped: Release[]): RoomEditions & { health(): { releases: number; skipped: number } } {
  for (const r of shipped) {
    const ok = open(r, { id: r.id, digest: r.digest });
    if ("problem" in ok) throw new Error("A shipped release does not verify: " + ok.problem);
    // a file of it that was changed or cut short is written again from the release
    const file = join(folder, r.digest + ".json");
    if (existsSync(file) && readFileSync(file, "utf8") !== canonical(r)) rmSync(file);
    keepRelease(folder, r);
  }
  const byDigest = new Map<string, Release>();
  let skipped = 0;
  for (const digest of storedReleases(folder)) {
    try {
      const raw = JSON.parse(readFileSync(join(folder, digest + ".json"), "utf8")), ok = open(raw, { id: typeof raw?.id === "string" ? raw.id : "?", digest });
      if ("problem" in ok) throw new Error(ok.problem);
      byDigest.set(digest, ok.release);
    } catch (e) { skipped++; console.error(JSON.stringify({ skipped: "releases", what: digest, why: String(e instanceof Error ? e.message : e).slice(0, 300) })); }
  }
  const ships = new Set(shipped.map(r => r.digest)), current = new Map(shipped.map(r => [r.id, r]));
  const byKey = (build: string) => [...byDigest.values()].filter(r => r.keys.includes(build)).sort((a, b) => a.digest < b.digest ? -1 : 1);
  return {
    folder,
    open(pin) {
      const r = byDigest.get(pin.digest);
      if (!r) return { problem: pin.id + " " + short(pin.digest) + " is not a release of this installation" };
      return r.id === pin.id ? { release: r } : { problem: "the release " + short(pin.digest) + " is of " + r.id + ", not of " + pin.id };
    },
    of(build) { return byKey(build).find(r => ships.has(r.digest)) ?? byKey(build)[0]; },
    current(edition) {
      const now = current.get(edition);
      if (now) return now;
      // an edition renamed: the shipped release of the same version whose type names the old asset as an earlier name
      const at = edition.lastIndexOf("@"), asset = edition.slice(0, at), version = edition.slice(at + 1);
      const named = shipped.filter(r => r.id.endsWith("@" + version) && (r.names.type[r.type] ?? []).includes(asset));
      return named.length === 1 ? named[0] : undefined;
    },
    release: digest => byDigest.get(digest),
    old: () => [...byDigest.keys()].filter(d => !ships.has(d)),
    discard(digest) {
      if (ships.has(digest)) throw new Error("A shipped release is never discarded");
      byDigest.delete(digest); rmSync(join(folder, digest + ".json"), { force: true });
    },
    health: () => ({ releases: byDigest.size, skipped }),
  };
}

/** The pins a scene stands on: for each build it names, the pin it held for that build's release, else the release that
 *  build stands for now. A build without a release (made before releases, or brought by a package) has none, and its own pin
 *  resolves it as before. Undefined in an installation without releases. */
export function pinsFor(scene: Pick<RoomScene, "instances" | "people">, catalog: Pick<RoomCatalog, "editions">, held: ScenePin[] = []): ScenePin[] | undefined {
  const editions = catalog.editions;
  if (!editions) return undefined;
  const out = new Map<string, ScenePin>();
  for (const build of sceneReleases(scene)) {
    const kept = held.find(p => { const r = editions.open(p); return "release" in r && r.release.keys.includes(build); });
    const r = kept ? undefined : editions.of(build);
    if (!kept && !r) continue;
    const pin = kept ?? { id: r!.id, digest: r!.digest };
    out.set(pin.digest, pin);
  }
  return [...out.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : a.digest < b.digest ? -1 : 1);
}

/** A stored file's pins as written (server/project-store.ts): absent, or a list of {id, digest}. One that is not in that
 *  shape is kept as a pin that verifies nothing, so that the scene opens read-only rather than being taken as unpinned. */
export function readPins(raw: unknown): ScenePin[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return [{ id: "?", digest: "" }];
  return raw.map(p => p && typeof p === "object" && typeof p.id === "string" && typeof p.digest === "string" && /^[0-9a-f]{64}$/.test(p.digest) && Object.keys(p).length === 2 ? { id: p.id, digest: p.digest } : { id: "?", digest: "" });
}
/** What a scene's pins say when it is opened: nothing when it can be edited, else the plain notice that opens it read-only.
 *  Every pin it names must open and verify in this installation's release store. A build no pin covers (a scene stored
 *  before releases, a build without one, an edit of a release that did not know pins) is read by its own pin, as before. */
export function pinNotice(pins: ScenePin[] | undefined, catalog: Pick<RoomCatalog, "editions">): string | undefined {
  const problems: string[] = [];
  for (const pin of pins ?? []) {
    const r = catalog.editions ? catalog.editions.open(pin) : { problem: pin.id + " " + short(pin.digest) + ": this installation keeps no releases" };
    if ("problem" in r) problems.push(r.problem);
  }
  if (!problems.length) return undefined;
  return "This scene opens read-only: it names releases this installation cannot verify (" + [...new Set(problems)].slice(0, 3).join("; ") +
    (problems.length > 3 ? "; and " + (problems.length - 3) + " more" : "") + "). Nothing in it has been changed. Make a copy on an installation that has those releases, or ask for them to be installed.";
}
