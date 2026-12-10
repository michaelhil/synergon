// Releases of the editions (component library step 4). Every build of an edition is frozen as a release of the shared
// package (shared/components/src/release.ts): what the asset's component.toml and the build's lifted view say, a lock of every
// type it reaches, the GLB's checksum, the release format, and the build's own pin (<asset>@<version>#<build digest>) as its
// second key (`build`), so that every pin a scene, a named version, a saved assessment or a package holds still resolves.
// A stored scene names the releases it stands on (`pins`, beside its record in its file: server/project-store.ts). They are
// verified when the scene is opened; a pin that fails opens it read-only with a plain notice, and nothing is changed at read.
// The releases lie in <archive>/releases/<digest>.json, inside the folder the housekeeping never reads for names; a release
// goes with its build (the archive's discard).
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonical, open, type Pin, type Release } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog, type RoomEditions, type RoomRelease, type RoomScene } from "../shared/room.ts";

/** The folder of the releases beside an installation's builds. */
export const releasesFolder = (archive: string) => join(archive, "releases");
/** Written into a data folder when its stored scenes are first converted to name releases (server/housekeeping.ts): from then
 *  on every scene written names them; before, none does. */
export const CONVERTED = "releases-converted.json";
const short = (d: string) => d.slice(0, 12);
const FILE = /^[0-9a-f]{64}\.json$/;

/** The release store of an installation: the releases it ships written first (each verified, a file of one that was changed
 *  written again whole), then every stored release read and verified; one that cannot be read or does not verify is left out
 *  and counted, never stops the server. What a write left half done (a temporary file) is removed. */
export function openEditions(folder: string, shipped: Release[]) {
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) if (!FILE.test(name)) rmSync(join(folder, name), { recursive: true, force: true });
  for (const r of shipped) {
    const ok = open(r, { id: r.id, digest: r.digest });
    if ("problem" in ok) throw new Error("A shipped release does not verify: " + ok.problem);
    const file = join(folder, r.digest + ".json"), text = canonical(r);
    if (existsSync(file) && readFileSync(file, "utf8") === text) continue;
    const tmp = join(folder, "." + r.digest + "." + process.pid + ".tmp");
    try { writeFileSync(tmp, text); renameSync(tmp, file); } finally { rmSync(tmp, { force: true }); }
  }
  const byDigest = new Map<string, Release>();
  let skipped = 0;
  for (const name of readdirSync(folder)) {
    const digest = name.slice(0, 64);
    try {
      const raw = JSON.parse(readFileSync(join(folder, name), "utf8")), ok = open(raw, { id: typeof raw?.id === "string" ? raw.id : "?", digest });
      if ("problem" in ok) throw new Error(ok.problem);
      byDigest.set(digest, ok.release);
    } catch (e) { skipped++; console.error(JSON.stringify({ skipped: "releases", what: digest, why: String(e instanceof Error ? e.message : e).slice(0, 300) })); }
  }
  const ships = new Set(shipped.map(r => r.digest)), current = new Map(shipped.map(r => [r.id, r]));
  const editions: RoomEditions = {
    open(pin) {
      const r = byDigest.get(pin.digest);
      if (!r) return { problem: pin.id + " " + short(pin.digest) + " is not a release of this installation" };
      return r.id === pin.id ? { release: r } : { problem: "the release " + short(pin.digest) + " is of " + r.id + ", not of " + pin.id };
    },
    of(build) {
      const all = [...byDigest.values()].filter(r => r.build === build);
      return all.find(r => ships.has(r.digest)) ?? all.sort((a, b) => a.digest < b.digest ? -1 : 1)[0];
    },
    current(edition) {
      const now = current.get(edition);
      if (now) return now;
      // an edition renamed: the shipped release of the same version whose type names the old asset as an earlier name
      const at = edition.lastIndexOf("@"), asset = edition.slice(0, at), version = edition.slice(at + 1);
      const named = shipped.filter(r => r.id.endsWith("@" + version) && (r.names.type[r.type] ?? []).includes(asset));
      return named.length === 1 ? named[0] : undefined;
    },
    digests: build => [...byDigest.values()].filter(r => r.build === build).map(r => r.digest).sort(),
  };
  return {
    editions,
    /** Deletes the releases of a build that goes (never a shipped one). */
    drop(build: string) {
      for (const [digest, r] of byDigest) if (r.build === build && !ships.has(digest)) { byDigest.delete(digest); rmSync(join(folder, digest + ".json"), { force: true }); }
    },
    health: () => ({ releases: byDigest.size, skipped }),
  };
}

/** The catalogue as /api/catalog serves it: each build with the digests of the releases whose build it is (when it has
 *  any), by which a viewer resolves a scene's lock entry (shared/scene-view.ts catalogBuilds) as the server does. */
export function servedReleases(catalog: Pick<RoomCatalog, "releases" | "editions">): RoomRelease[] {
  return catalog.releases.map(r => { const releases = catalog.editions.digests(r.id); return releases.length ? { ...r, releases } : r; });
}

/** The pins a scene stands on: for each build it names, the pin it held for that build's release, else the release that
 *  build stands for now. A build without a release (made before releases, or brought by a package) has none, and its own pin
 *  resolves it as before. */
export function pinsFor(scene: Pick<RoomScene, "instances" | "people">, editions: RoomEditions, held: Pin[] = []): Pin[] {
  const out = new Map<string, Pin>();
  for (const build of sceneReleases(scene)) {
    const kept = held.find(p => { const r = editions.open(p); return "release" in r && r.release.build === build; });
    const r = kept ? undefined : editions.of(build);
    if (!kept && !r) continue;
    const pin = kept ?? { id: r!.id, digest: r!.digest };
    out.set(pin.digest, pin);
  }
  return [...out.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : a.digest < b.digest ? -1 : 1);
}

/** A stored file's pins as written: absent, or a list of {id, digest}. An entry not in that shape is kept with an empty
 *  digest, which verifies nothing, so that the scene opens read-only rather than being taken as unpinned. */
export function readPins(raw: unknown): Pin[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return [{ id: "", digest: "" }];
  return raw.map(p => p && typeof p === "object" && typeof p.id === "string" && typeof p.digest === "string" && /^[0-9a-f]{64}$/.test(p.digest) && Object.keys(p).length === 2 ? { id: p.id, digest: p.digest } : { id: "", digest: "" });
}
/** What a scene's pins say when it is opened: nothing when it can be edited, else the plain notice that opens it read-only.
 *  Every pin it names must open and verify in this installation's release store. A build no pin covers (a scene stored
 *  before releases, a build without one, an edit by a release that did not know pins) is read by its own pin, as before. */
export function pinNotice(pins: Pin[] | undefined, editions: RoomEditions): string | undefined {
  const problems: string[] = [];
  for (const pin of pins ?? []) {
    if (pin.digest === "") { problems.push("the scene's release list is damaged"); continue; }
    const r = editions.open(pin);
    if ("problem" in r) problems.push(r.problem);
  }
  if (!problems.length) return undefined;
  const listed = [...new Set(problems)];
  return "This scene opens read-only: it names releases this installation cannot verify (" + listed.slice(0, 3).join("; ") +
    (listed.length > 3 ? "; and " + (listed.length - 3) + " more" : "") + "). Nothing in it has been changed. Make a copy on an installation that has those releases, or ask for them to be installed.";
}
