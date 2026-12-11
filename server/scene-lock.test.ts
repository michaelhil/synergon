// A scene's lock against the installation's releases: what each shipped release offers a scene's tree, from its frozen
// sections, and the D_floor rule every asset is placed by (DESIGN-v6 section 2: in every release D_floor has the identity
// rotation and no joint moves it, so placing by D_floor gives the numbers of placing by the floor anchor).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Release } from "../shared/components/src/index.ts";
import { editions, loadRoomLibrary } from "./room-library.ts";
import { lockBuild, lockOffers, releaseOffer } from "./scene-lock.ts";
import { servedReleases } from "./room-releases.ts";
import { catalogBuilds } from "../shared/scene-view.ts";
import { editionOf } from "../shared/room.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "synergon-lock-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const frames = (r: Release) => {
  const own = (r.component as { types: { id: string; more?: { frames?: Record<string, { parent?: string; rot?: number[]; joint?: unknown }> } }[] }).types.find(t => t.id === r.type)!;
  return own.more?.frames ?? {};
};
/** The rotation of a frame in its type's origin: the product of the rotations on its way up. */
function rotationOf(all: Record<string, { parent?: string; rot?: number[] }>, name: string): number[] {
  let q = [0, 0, 0, 1];
  for (let f = all[name], i = 0; f && i < 999; f = all[f.parent ?? "origin"], i++) {
    const [x1, y1, z1, w1] = f.rot ?? [0, 0, 0, 1], [x2, y2, z2, w2] = q as [number, number, number, number];
    q = [w1! * x2 + x1! * w2 + y1! * z2 - z1! * y2, w1! * y2 - x1! * z2 + y1! * w2 + z1! * x2, w1! * z2 + x1! * y2 - y1! * x2 + z1! * w2, w1! * w2 - x1! * x2 - y1! * y2 - z1! * z2];
  }
  return q;
}

describe("the lock's releases", () => {
  test("the viewer resolves every release's lock entry to the build the server does, from the catalogue it is served", () => {
    const { editions } = library.catalog, viewer = catalogBuilds(servedReleases(library.catalog)), server = lockBuild(editions);
    // every release of every build, retained ones too, by its edition: both sides give that build, or the invariant
    // (a release's id is its build's edition) is broken
    let n = 0;
    for (const b of library.catalog.releases) for (const digest of editions.digests(b.id)) {
      const pin = { id: editionOf(b.id), digest };
      expect([pin.id, viewer(pin), server(pin)]).toEqual([pin.id, b.id, b.id]);
      n++;
    }
    expect(n).toBeGreaterThanOrEqual(library.shipped.length);
    // an entry that does not open here: both sides give its edition's current build; an edition not here: both nothing
    for (const r of library.shipped) {
      const pin = { id: r.id, digest: "0".repeat(64) };
      expect([pin.id, viewer(pin), server(pin)]).toEqual([pin.id, editions.current(r.id)!.build, editions.current(r.id)!.build]);
    }
    const none = { id: "no-such-asset@1", digest: "0".repeat(64) };
    expect([viewer(none), server(none)]).toEqual([undefined, undefined]);
  });
  test("every shipped release has D_floor, with the identity rotation and no joint that moves it", () => {
    expect(library.shipped.length).toBe(editions.length);
    for (const r of library.shipped) {
      const o = releaseOffer(r), all = frames(r);
      expect([r.id, !!o.frames.D_floor]).toEqual([r.id, true]);
      expect([r.id, o.frames.D_floor!.moves]).toEqual([r.id, false]);
      const q = rotationOf(all, "D_floor");
      expect([r.id, Math.abs(Math.abs(q[3]!) - 1) < 1e-12 && q.slice(0, 3).every(v => Math.abs(v) < 1e-12)]).toEqual([r.id, true]);
    }
  });
  test("a release offers its own frames and ports, each port with its count", () => {
    const desk = library.shipped.find(r => r.id === "operator-desk@1")!, o = releaseOffer(desk);
    const build = library.catalog.releases.find(b => b.id === desk.build)!;
    expect(Object.keys(o.ports).sort()).toEqual((build.ports ?? []).map(p => p.id).sort());
    for (const p of build.ports ?? []) expect(o.ports[p.id]!.count).toBe(p.count);
    for (const m of build.members.filter(m => m.id.startsWith("D_"))) expect(o.frames[m.id]).toBeDefined();
  });
  test("a lock entry opens its release and its build; one that does not open answers nothing", () => {
    const editions = library.catalog.editions, desk = library.shipped.find(r => r.id === "operator-desk@1")!;
    const lock = [{ id: desk.id, digest: desk.digest }, { id: "rack@9", digest: "0".repeat(64) }];
    expect(lockBuild(editions)(lock[0]!)).toBe(desk.build);
    expect(lockBuild(editions)(lock[1]!)).toBeUndefined();
    expect(editions.digests(desk.build!)).toContain(desk.digest);
    expect(editions.digests("rack@9#" + "0".repeat(64))).toEqual([]);
    const offerOf = lockOffers({ lock }, editions);
    expect(offerOf(desk.id)).toEqual(releaseOffer(desk));
    expect(offerOf("rack@9")).toBeUndefined();
    expect(offerOf("chair@1")).toBeUndefined();
  });
});
