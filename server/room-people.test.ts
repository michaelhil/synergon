// Several people per scene (2026-11-29): the demo's four, the commands, undo per person, the standing solve on the floor,
// and scenes of the format before several people (one `person`) migrated on every way in.
import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, roomCommand, type RoomRecord } from "./room-model.ts";
import { sceneShape } from "./project-package.ts";
import { ROOM_SCHEMA, ROOM_SCHEMA_V1, type RoomCatalog } from "../shared/room.ts";

let tmp = "", catalog: RoomCatalog;
beforeAll(async () => { tmp = mkdtempSync(join(tmpdir(), "room-people-")); catalog = (await loadRoomLibrary(join(tmp, "build"))).catalog; }, 120_000);   // not the folder itself: library-archive/ lies beside the build folder (T-01)
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const session = (record: RoomRecord) => {
  let current = record;
  const call = (id: string, args: object = {}) => { const r = roomCommand(current, catalog, { id, args }); current = r.record; return r.result as any; };
  return { call, get scene() { return current.scene; }, get record() { return current; } };
};

test("the demo starts with four people: two seated operators and two standing at the desk, on the floor, eyes at standing height", () => {
  const s = session(newRoom("d2b0c1e4-3f5a-4b6c-8d7e-9f0a1b2c3d4e", "Demo", catalog, "small"));
  expect(s.scene.schema).toBe(ROOM_SCHEMA);
  expect(s.scene.people.map(p => [p.id, p.seat ?? "stand"])).toEqual([["operator-a", "station-a"], ["operator-b", "station-b"], ["standing-1", "stand"], ["standing-2", "stand"]]);
  const [a, b, one, two] = s.scene.people;
  expect(b.state.sex).toBe("female");
  expect(s.scene.people.map(p => p.state.tone)).toEqual(["light", "light", "light", "light"]);       // the owner's choice for the demo
  expect(one.stand?.aims?.right_hand).toEqual({ mode: "point", target: { instance: "desk-a", member: "S_big_screen_L" } });
  expect(one.state.posture).toBe("standing");
  // the seated eyes as before, both stations measurable
  for (const p of [a, b]) expect(s.call("person.measure", { person: p.id, to: { instance: p.seat!, member: "S_mon_screen" } }).metres).toBeGreaterThan(.5);
  // standing eyes: above the floor at the body's standing eye height (P50 man 1756 mm tall: about 1.64 m; the woman lower)
  const eye = (id: string) => s.call("person.measure", { person: id, to: { instance: "desk-a", member: "floor" } }).from.point as number[];
  const e1 = eye("standing-1"), e2 = eye("standing-2");
  expect(e1[2]).toBeGreaterThan(1.55); expect(e1[2]).toBeLessThan(1.7);
  expect(e2[2]).toBeGreaterThan(1.45); expect(e2[2]).toBeLessThan(e1[2]);
  // near their spots, in front of the desk's front edge (x 6.78), not in it
  expect(Math.hypot(e1[0] - one.stand!.x, e1[1] - one.stand!.y)).toBeLessThan(.25);
  expect(e1[0]).toBeLessThan(6.7); expect(e2[0]).toBeLessThan(6.7);
  // the pointed screen is in front of the pointing person's eyes and above the desk
  const screen = s.call("person.measure", { person: "standing-1", to: { instance: "desk-a", member: "S_big_screen_L" } });
  expect(screen.metres).toBeGreaterThan(1); expect(screen.metres).toBeLessThan(2.2);
  expect(two.stand?.aims?.look).toEqual({ instance: "desk-a", member: "S_big_screen_L" });
});

test("person commands: add seated and standing, move, aim at a screen and a person, remove, undo per person", () => {
  const s = session(newRoom("e1c2d3f4-5a6b-4c7d-8e9f-0a1b2c3d4e5f", "People", catalog, "small"));
  expect(() => s.call("person.add", { seat: "station-a" })).toThrow("already sits");
  const added = s.call("person.add", { person: "visitor", label: "Visitor", stand: { x: 2, y: 1.5, heading: 90 }, preset: "P5 woman" }).person;
  expect(added).toMatchObject({ id: "visitor", label: "Visitor", stand: { x: 2, y: 1.5, heading: 90 } });
  expect(added.state.posture).toBe("standing"); expect(added.state.sex).toBe("female");
  const v1 = s.scene.version;
  s.call("person.set", { person: "visitor", stand: { x: 2.5 }, aims: { look: { person: "standing-1" }, left_hand: { mode: "point", target: { instance: "Wall display", member: "S_screen" } } } });
  const moved = s.scene.people.find(p => p.id === "visitor")!;
  expect(moved.stand).toMatchObject({ x: 2.5, y: 1.5, heading: 90, aims: { look: { person: "standing-1" }, left_hand: { mode: "point", target: { instance: "wall-display", member: "S_screen" } } } });
  expect(() => s.call("person.set", { person: "visitor", aims: { look: { person: "visitor" } } })).toThrow("itself");
  expect(() => s.call("person.set", { person: "visitor", aims: { left_foot: { mode: "floor" } } })).toThrow("feet");
  expect(() => s.call("person.set", { person: "visitor", stand: { x: 40 } })).toThrow("outside the room");
  expect(() => s.call("person.add", { stand: { x: 1, y: 1 }, seat: "station-a" })).toThrow("not both");
  // the visitor sits down at a free station and stands up again
  s.call("person.remove", { person: "operator-b" });
  s.call("person.set", { person: "visitor", seat: "station-b" });
  expect(s.scene.people.find(p => p.id === "visitor")).toMatchObject({ seat: "station-b", state: { posture: "operating" } });
  expect(s.scene.people.find(p => p.id === "visitor")!.stand).toBeUndefined();
  s.call("person.set", { person: "visitor", stand: { x: 3, y: 2 } });
  expect(s.scene.people.find(p => p.id === "visitor")).toMatchObject({ stand: { x: 3, y: 2 }, state: { posture: "standing" } });
  // undo is per person: the visitor's last edit, then operator B's removal (another key) is still undoable
  const undoable = s.call("state").undoable as number[];
  s.call("undo"); expect(s.scene.people.find(p => p.id === "visitor")!.seat).toBe("station-b");
  s.call("undo"); expect(s.scene.people.find(p => p.id === "visitor")!.stand?.x).toBe(2.5);
  s.call("undo"); expect(s.scene.people.some(p => p.id === "operator-b")).toBe(true);
  expect(undoable.length).toBeGreaterThan(1);
  s.call("undo", { version: v1 + 1 }); s.call("undo", { version: v1 });
  expect(s.scene.people.find(p => p.id === "visitor")).toBeUndefined();
  // a standing person's aim at a removed asset waits: the asset can be removed, the aim comes back with undo
  const removed = roomCommand(s.record, catalog, { id: "instances.remove", args: { instance: "desk-a" } });
  expect(removed.record.scene.people.find(p => p.id === "standing-1")!.stand!.aims!.look).toEqual({ instance: "desk-a", member: "S_big_screen_L" });
  expect((roomCommand(removed.record, catalog, { id: "person.measure", args: { person: "standing-1", to: { instance: "station-a", member: "floor" } } }).result as any).metres).toBeGreaterThan(1);
  // a station someone sits at cannot be removed
  expect(() => s.call("instances.remove", { instance: "station-a" })).toThrow("Operator A sits at");
  expect(s.call("person.options", { person: "standing-1" }).postures).toEqual(["standing"]);
  expect(s.call("person.options", {}).presets).toContain("P5 woman");
});

const V1 = (person: unknown) => ({ schema: ROOM_SCHEMA_V1, id: "0f1e2d3c-4b5a-4968-8776-655443322110", name: "Old", version: 2,
  room: { width: 8, depth: 6, height: 2.8, door: { offset: 1, width: 1.2 }, window: { offset: 3, width: 2 } },
  instances: [{ id: "station-a", label: "Station A", release: catalog.releases.find(r => r.seat)!.id, x: 3, y: 3, yaw: 90, pose: {} }], person });

test("a stored scene of the format before several people opens: the one person becomes operator, its history undoes", () => {
  const state = structuredClone(newRoom("x", "x", catalog, "small").scene.people[0].state);
  const record = parseRoom(JSON.stringify({ scene: V1({ host: "station-a", state }), history: [
    { version: 1, command: "instances.add", key: "instance/station-a", before: null, index: 0 },
    { version: 2, command: "person.set", key: "person", before: null }] }));
  expect(record.scene.schema).toBe(ROOM_SCHEMA);
  expect(record.scene.people).toEqual([{ id: "operator", label: "Operator", seat: "station-a", state }]);
  expect(record.history[1].key).toBe("person/operator");
  const s = session(record);
  s.call("undo", { version: 2 });
  expect(s.scene.people).toEqual([]);
  expect(parseRoom(JSON.stringify({ scene: V1(null), history: [], historyStart: 2 })).scene.people).toEqual([]);
});

test("a project file's scene of the format before several people imports; a scene of a newer release is refused honestly", () => {
  const state = structuredClone(newRoom("x", "x", catalog, "small").scene.people[0].state);
  const scene = sceneShape(V1({ host: "station-a", state }));
  expect(scene.schema).toBe(ROOM_SCHEMA);
  expect(scene.people[0]).toMatchObject({ id: "operator", seat: "station-a" });
  expect(() => sceneShape({ ...scene, crowd: [] })).toThrow("newer Synergon");
  // what an installation from before several people says of a scene of this format: `people` is a field it does not know
  const older = ["schema", "id", "name", "version", "room", "instances", "person", "lighting", "content"];
  expect(Object.keys(scene).filter(k => !older.includes(k))).toEqual(["people"]);
});
