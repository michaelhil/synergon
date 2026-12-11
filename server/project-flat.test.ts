// The synergon-project/1 package's converter (server/project-flat.ts, until K's /2): every template, as a package carries
// it flat, turns into a well-formed scene of parts, and back unchanged but for the declared differences (the people in the
// room's order; a window measured from its wall's first corner).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, type RoomTemplate } from "./room-model.ts";
import { lockOffers } from "./scene-lock.ts";
import { cablingOf, packageDocOf, packageSceneOf } from "./project-flat.ts";
import { ends } from "../shared/components/src/place.ts";
import { openingSpan } from "../shared/room-shape.ts";
import type { RoomCatalog, RoomScene } from "../shared/room.ts";
import { formProblems } from "../shared/scene-rules.ts";
import { sceneTree } from "../shared/scene.ts";

const dir = mkdtempSync(join(tmpdir(), "project-flat-"));
let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A flat scene with its openings as spans (where they are, however stored) and its people by id. */
const comparable = (s: RoomScene) => {
  const { door, window, ...room } = s.room;
  return { ...s, room: { ...room, door: openingSpan(s.room, "door"), window: openingSpan(s.room, "window") }, people: [...s.people].sort((a, b) => a.id < b.id ? -1 : 1) };
};

describe("the package's flat scene", () => {
  for (const template of ["empty", "small", "demo"] as RoomTemplate[]) test(template + ": a well-formed scene of parts, and back unchanged", () => {
    const flat = packageSceneOf(newRoom("00000000-0000-4000-8000-0000000000b" + template.length, "T", catalog, template).doc, catalog.editions);
    const doc = packageDocOf(flat, catalog.editions);
    expect(formProblems(doc)).toEqual([]);
    const offers = lockOffers(doc, catalog.editions), tree = sceneTree(doc, offers);
    expect(tree.findings).toEqual([]);
    expect(ends(tree, doc.connections ?? {}, offers)).toEqual([]);
    const back = packageSceneOf(doc, catalog.editions);
    expect(comparable(back)).toEqual(comparable(flat));
    // seats in the tree's order, then the standing
    const seated = back.people.filter(p => p.seat !== undefined).map(p => p.seat!), order = back.instances.map(i => i.id);
    expect(seated).toEqual([...seated].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    expect(back.people.findIndex(p => p.stand)).toBe(back.people.some(p => p.stand) ? seated.length : -1);
  });  test("lenient read of the flat cabling block: none is empty, a malformed block is null", () => {
    expect(cablingOf({})).toEqual({});
    expect(cablingOf({ layers: { cabling: { paths: 3 } } })).toBeNull();
  });
  test("a cabling path's own kind is kept exactly, both ways (REVIEW-BC-2 b3)", () => {
    const flat = packageSceneOf(newRoom("00000000-0000-4000-8000-0000000000c2", "T", catalog, "demo").doc, catalog.editions);
    const paths = (flat.layers!.cabling as { paths: Record<string, { kind: string }> }).paths, ids = Object.keys(paths);
    expect(ids.length).toBeGreaterThan(1);
    paths[ids[0]!]!.kind = "trunking"; paths[ids[1]!]!.kind = "duct";
    const doc = packageDocOf(flat, catalog.editions);
    expect(formProblems(doc)).toEqual([]);
    expect([(doc.parts[ids[0]!] as { way: string }).way, (doc.parts[ids[1]!] as { way: string }).way]).toEqual(["trunking", "duct"]);
    expect(comparable(packageSceneOf(doc, catalog.editions))).toEqual(comparable(flat));
  });
  test("refuses what it cannot carry over: two parts with one id, a room without a door (REVIEW-BC-2 b2, b4)", () => {
    const flat = packageSceneOf(newRoom("00000000-0000-4000-8000-0000000000c1", "T", catalog, "small").doc, catalog.editions);
    const clash = structuredClone(flat), person = clash.people[0]!;
    person.id = clash.instances[0]!.id;
    expect(() => packageDocOf(clash, catalog.editions)).toThrow("Two parts of the scene are called " + person.id);
    const doc = packageDocOf(flat, catalog.editions);
    for (const wall of Object.values((doc.parts.room as { parts: Record<string, { parts?: Record<string, { kind: string }> }> }).parts))
      for (const [id, o] of Object.entries(wall.parts ?? {})) if (o.kind === "door") delete wall.parts![id];
    expect(() => packageSceneOf(doc, catalog.editions)).toThrow("has no door");
  });
});
