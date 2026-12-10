// For tests only: the release store of a catalogue a test makes by hand (RoomRelease records with no library behind them).
// Each build gets one release of its edition, so that a scene of parts can lock what it places, and the release offers its
// type's frames (D_floor and the build's datums) and ports, as a built release's frozen sections do. The product never
// imports this file; a test that needs the real releases loads the library (server/room-library.ts loadRoomLibrary).
import { createHash } from "node:crypto";
import type { Release } from "../shared/components/src/index.ts";
import { editionOf, type RoomCatalog, type RoomEditions, type RoomRelease } from "../shared/room.ts";

const editionOfBuild = (r: RoomRelease) => editionOf(r.id) || r.asset + "@" + r.version;
/** The release a test gives a hand-made build: its edition's id, a digest of its build pin, and its frames and ports. */
export function testRelease(r: RoomRelease): Release {
  const frames: Record<string, { parent: string }> = { D_floor: { parent: "origin" } };
  for (const m of r.members) if (m.id.startsWith("D_")) frames[m.id] = { parent: "origin" };
  for (const p of r.ports ?? []) frames[p.id] = { parent: "origin" };
  const ports = Object.fromEntries((r.ports ?? []).map(p => [p.id, { count: p.count }]));
  return { id: editionOfBuild(r), digest: createHash("sha256").update("test release\n" + r.id).digest("hex"), build: r.id, type: r.asset,
    names: { type: {} }, component: { types: [{ id: r.asset, more: { frames, ports } }] } } as unknown as Release;
}
/** The releases of a hand-made catalogue's builds, read from its list each time (a test may install more). */
export function testEditions(catalog: Pick<RoomCatalog, "releases">): RoomEditions {
  const all = () => catalog.releases.map(testRelease);
  return {
    open(pin) {
      const r = all().find(x => x.digest === pin.digest);
      if (!r) return { problem: pin.id + " " + pin.digest.slice(0, 12) + " is not a release of this installation" };
      return r.id === pin.id ? { release: r } : { problem: "the release " + pin.digest.slice(0, 12) + " is of " + r.id + ", not of " + pin.id };
    },
    of: build => all().find(r => r.build === build),
    current: edition => { const b = catalog.releases.find(r => !r.retained && editionOfBuild(r) === edition); return b && testRelease(b); },
    digests: build => all().filter(r => r.build === build).map(r => r.digest),
  };
}
/** A hand-made catalogue with its builds' releases. */
export function withReleases<C extends RoomCatalog>(catalog: C): C {
  const out = { ...catalog };
  out.editions = testEditions(out);
  return out;
}
/** An installation's editions with a test release for each build of its catalogue that has none: a build a test installs
 *  by hand (a changed copy, say) stands for one an installation's library would bring with its release. */
export function withTestReleases(base: RoomEditions, catalog: Pick<RoomCatalog, "releases">): RoomEditions {
  const extra = testEditions(catalog);
  return {
    open: pin => { const r = base.open(pin); return "release" in r ? r : extra.open(pin); },
    of: build => base.of(build) ?? extra.of(build),
    current: edition => base.current(edition) ?? extra.current(edition),
    digests: build => base.digests(build).length ? base.digests(build) : extra.digests(build),
  };
}
