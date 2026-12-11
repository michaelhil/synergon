// Several people per scene (2026-11-29): the demo's four, the commands, undo per person, the standing solve on the floor,
// and scenes of another format refused.
import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, roomCommand, type RoomRecord } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";
import { SCENE_FORMAT } from "../shared/scene.ts";
import { packageScene } from "./project-package.ts";
import type { RoomCatalog } from "../shared/room.ts";

let tmp = "", catalog: RoomCatalog;
beforeAll(async () => { tmp = mkdtempSync(join(tmpdir(), "room-people-")); catalog = (await loadRoomLibrary(join(tmp, "build"))).catalog; }, 120_000);   // not the folder itself: library-archive/ lies beside the build folder (T-01)
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const session = (record: RoomRecord) => {
  let current = record;
  const call = (id: string, args: object = {}) => { const r = roomCommand(current, catalog, { id, args }); current = r.record; return r.result as any; };
  return { call, get view() { return viewOf(current, catalog); }, get record() { return current; } };
};

test("the demo starts with four people: two seated operators and two standing at the desk, on the floor, eyes at standing height", () => {
  const s = session(newRoom("d2b0c1e4-3f5a-4b6c-8d7e-9f0a1b2c3d4e", "Demo", catalog, "small"));
  expect(s.record.doc.format).toBe(SCENE_FORMAT);
  expect(s.view.people.map(p => [p.id, p.seat ?? "stand"])).toEqual([["operator-a", "station-a"], ["operator-b", "station-b"], ["standing-1", "stand"], ["standing-2", "stand"]]);
  const [a, b, one, two] = s.view.people;
  expect(b.state.sex).toBe("female");
  expect(s.view.people.map(p => p.state.tone)).toEqual(["light", "light", "light", "light"]);       // the owner's choice for the demo
  expect(one.stand?.aims?.right_hand).toEqual({ mode: "point", target: { part: "desk-a", member: "S_big_screen_L" } });
  expect(one.state.posture).toBe("standing");
  // the seated eyes as before, both stations measurable
  for (const p of [a, b]) expect(s.call("person.measure", { person: p.id, to: { part: p.seat!, member: "S_mon_screen" } }).metres).toBeGreaterThan(.5);
  // standing eyes: above the floor at the body's standing eye height (P50 man 1756 mm tall: about 1.64 m; the woman lower)
  const eye = (id: string) => s.call("person.measure", { person: id, to: { part: "desk-a", member: "floor" } }).from.point as number[];
  const e1 = eye("standing-1"), e2 = eye("standing-2");
  expect(e1[2]).toBeGreaterThan(1.55); expect(e1[2]).toBeLessThan(1.7);
  expect(e2[2]).toBeGreaterThan(1.45); expect(e2[2]).toBeLessThan(e1[2]);
  // near their spots, in front of the desk's front edge (x 6.78), not in it
  expect(Math.hypot(e1[0] - one.stand!.x, e1[1] - one.stand!.y)).toBeLessThan(.25);
  expect(e1[0]).toBeLessThan(6.7); expect(e2[0]).toBeLessThan(6.7);
  // the pointed screen is in front of the pointing person's eyes and above the desk
  const screen = s.call("person.measure", { person: "standing-1", to: { part: "desk-a", member: "S_big_screen_L" } });
  expect(screen.metres).toBeGreaterThan(1); expect(screen.metres).toBeLessThan(2.2);
  expect(two.stand?.aims?.look).toEqual({ part: "desk-a", member: "S_big_screen_L" });
});

test("person commands: add seated and standing, move, aim at a screen and a person, remove, undo per person", () => {
  const s = session(newRoom("e1c2d3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f", "People", catalog, "small"));
  expect(() => s.call("person.add", { seat: "station-a" })).toThrow("already sits");
  const added = s.call("person.add", { person: "visitor", label: "Visitor", stand: { x: 2, y: 1.5, heading: 90 }, preset: "P5 woman" }).person;
  expect(added).toMatchObject({ id: "visitor", label: "Visitor", stand: { x: 2, y: 1.5, heading: 90 } });
  expect(added.state.posture).toBe("standing"); expect(added.state.sex).toBe("female");
  const v1 = s.view.version;
  s.call("person.set", { person: "visitor", stand: { x: 2.5 }, aims: { look: { person: "standing-1" }, left_hand: { mode: "point", target: { part: "Wall display", member: "S_screen" } } } });
  const moved = s.view.people.find(p => p.id === "visitor")!;
  expect(moved.stand).toMatchObject({ x: 2.5, y: 1.5, heading: 90, aims: { look: { person: "standing-1" }, left_hand: { mode: "point", target: { part: "wall-display", member: "S_screen" } } } });
  expect(() => s.call("person.set", { person: "visitor", aims: { look: { person: "visitor" } } })).toThrow("itself");
  expect(() => s.call("person.set", { person: "visitor", aims: { left_foot: { mode: "floor" } } })).toThrow("feet");
  expect(() => s.call("person.set", { person: "visitor", stand: { x: 40 } })).toThrow("outside the room");
  expect(() => s.call("person.add", { stand: { x: 1, y: 1 }, seat: "station-a" })).toThrow("not both");
  // the visitor sits down at a free station and stands up again
  s.call("person.remove", { person: "operator-b" });
  s.call("person.set", { person: "visitor", seat: "station-b" });
  expect(s.view.people.find(p => p.id === "visitor")).toMatchObject({ seat: "station-b", state: { posture: "operating" } });
  expect(s.view.people.find(p => p.id === "visitor")!.stand).toBeUndefined();
  s.call("person.set", { person: "visitor", stand: { x: 3, y: 2 } });
  expect(s.view.people.find(p => p.id === "visitor")).toMatchObject({ stand: { x: 3, y: 2 }, state: { posture: "standing" } });
  // undo is per person: the visitor's last edit, then operator B's removal (another key) is still undoable
  const undoable = s.call("state").undoable as number[];
  s.call("undo"); expect(s.view.people.find(p => p.id === "visitor")!.seat).toBe("station-b");
  s.call("undo"); expect(s.view.people.find(p => p.id === "visitor")!.stand?.x).toBe(2.5);
  s.call("undo"); expect(s.view.people.some(p => p.id === "operator-b")).toBe(true);
  expect(undoable.length).toBeGreaterThan(1);
  s.call("undo", { version: v1 + 1 }); s.call("undo", { version: v1 });
  expect(s.view.people.find(p => p.id === "visitor")).toBeUndefined();
  // a standing person's aim at a removed asset waits: the asset can be removed, the aim comes back with undo
  const removed = roomCommand(s.record, catalog, { id: "parts.remove", args: { part: "desk-a" } });
  expect(viewOf(removed.record, catalog).people.find(p => p.id === "standing-1")!.stand!.aims!.look).toEqual({ part: "desk-a", member: "S_big_screen_L" });
  expect((roomCommand(removed.record, catalog, { id: "person.measure", args: { person: "standing-1", to: { part: "station-a", member: "floor" } } }).result as any).metres).toBeGreaterThan(1);
  // a station goes with the person seated in it (step 5: a part goes with what it holds); the reply names the person, and
  // one undo brings both back, the person in the seat again
  const seated = s.view.people.find(p => p.id === "operator-a")!, gone = s.call("parts.remove", { part: "station-a" });
  expect(gone).toMatchObject({ part: { id: "station-a", removed: true }, removed: ["station-a"], people: [{ id: "operator-a", label: "Operator A" }] });
  expect(s.view.people.some(p => p.id === "operator-a") || s.view.assets.some(i => i.id === "station-a")).toBe(false);
  expect(s.record.history.at(-1)).toMatchObject({ command: "parts.remove", key: "part/station-a", keys: ["part/station-a", "person/operator-a"] });
  s.call("undo");
  expect(s.view.people.find(p => p.id === "operator-a")).toEqual(seated);
  expect(s.call("person.options", { person: "standing-1" }).postures).toEqual(["standing"]);
  expect(s.call("person.options", {}).presets).toContain("P5 woman");
});

test("a scene of another format is refused, in storage and in a project file; one of a newer release is refused as that", () => {
  const doc = newRoom("0f1e2d3c-4b5a-4968-8776-655443322110", "Now", catalog, "small").doc;
  // a scene of the flat form (any release before step 5: synergon-room/1 or /2) has no reader, stored or in a project file
  const flat = { schema: "synergon-room/2", id: doc.id, name: doc.name, version: 0, room: { width: 8, depth: 6, height: 2.8, door: { offset: 1, width: 1 }, window: null }, instances: [], people: [] };
  for (const old of [{ ...flat, schema: "synergon-room/1" }, flat]) {
    expect(() => parseRoom(JSON.stringify({ scene: old, history: [] }), catalog.editions)).toThrow("Unsupported stored scene format");
    expect(() => packageScene(old)).toThrow("Unsupported scene format");
  }
  expect(() => packageScene({ ...structuredClone(doc), format: "synergon-room/2" })).toThrow("Unsupported scene format");
  expect(packageScene(structuredClone(doc))).toEqual(doc);
  expect(() => packageScene({ ...doc, crowd: [] })).toThrow("newer Synergon");
});
