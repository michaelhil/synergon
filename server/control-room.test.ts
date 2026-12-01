// The demo (newRoom "demo"): a control room laid out by the supervisor's clock in a room whose outline is not a
// rectangle; and room.set for outlines, on the real library.
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { sceneShape } from "./project-package.ts";
import { createViewingCheck } from "./assess.ts";
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom, openingSpan, roomWalls } from "../shared/room-shape.ts";
import type { RoomCatalog, RoomInstance } from "../shared/room.ts";

let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(mkdtempSync(join(tmpdir(), "control-room-")))).catalog; }, 120_000);
const demo = () => newRoom("00000000-0000-4000-8000-0000000000d1", "Control room", catalog, "demo");
function run(record: RoomRecord, id: string, args: object = {}) {
  const r = roomCommand(record, catalog, { id, args });
  return { record: r.record, result: r.result as any };
}
const refused = (record: RoomRecord, id: string, args: object) => { try { roomCommand(record, catalog, { id, args }); } catch (e) { if (e instanceof RoomError) return e.code + ": " + e.message; throw e; } return "accepted"; };
const release = (i: RoomInstance) => catalog.releases.find(r => r.id === i.release)!;
const corners = (i: RoomInstance) => footprint(i, release(i)).vertices;
const centre = (i: RoomInstance) => { const v = corners(i); return [v.reduce((s, p) => s + p[0], 0) / 4, v.reduce((s, p) => s + p[1], 0) / 4] as [number, number]; };
/** the hour of the clock a point stands at, seen from the supervisor desk facing north (12 o'clock) */
const hour = (from: [number, number], to: [number, number]) => ((Math.atan2(to[0] - from[0], to[1] - from[1]) * 6 / Math.PI) + 12) % 12;

describe("the demo: a control room", () => {
  test("eight walls, a double door in the middle of the rear wall, no window; it stores, parses and transfers", () => {
    const { scene } = demo(), room = scene.room;
    expect([room.width, room.depth, room.height]).toEqual([13.2, 12.2, 4]);
    expect(room.outline).toHaveLength(8);
    expect(roomWalls(room).map(w => w.name)).toEqual(["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]);
    const door = openingSpan(room, "door")!;
    expect(door.wall.name).toBe("south");
    expect((door.a[0] + door.b[0]) / 2).toBeCloseTo(room.width / 2, 9);
    expect(door.b[0] - door.a[0]).toBeCloseTo(2.4, 9);
    expect(room.window).toBeNull();
    expect(parseRoom(JSON.stringify(demo())).scene.room).toEqual(room);
    expect(sceneShape(JSON.parse(JSON.stringify(scene))).room).toEqual(room);
  });
  test("everything stands where the owner's clock puts it", () => {
    const { scene } = demo(), at = (id: string) => scene.instances.find(i => i.id === id)!;
    expect(scene.instances.filter(i => !release(i).layer).map(i => i.id)).toEqual(
      ["station-a", "station-b", "display-a", "wall-display", "desk-a", "desk-b", "supervisor-desk", "chair-a", "chair-b", "chair-s"]);
    expect(release(at("wall-display")).asset).toBe("video-wall");
    expect(release(at("supervisor-desk")).kind).toBe("desk");
    expect(release(at("chair-a")).kind).toBe("furniture");
    const supervisor = centre(at("supervisor-desk"));
    expect(supervisor[0]).toBeCloseTo(scene.room.width / 2, 1);
    expect(hour(supervisor, centre(at("wall-display")))).toBeCloseTo(0, 1);
    expect(hour(supervisor, centre(at("desk-a")))).toBeCloseTo(10, 1);
    expect(hour(supervisor, centre(at("desk-b")))).toBeCloseTo(2, 1);
    const a = centre(at("station-a")), b = centre(at("station-b"));
    expect(hour(supervisor, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])).toBeCloseTo(4, 1);
    for (const rig of ["station-a", "station-b"]) expect(at(rig).yaw).toBe(90);            // facing forward
    const door = openingSpan(scene.room, "door")!;
    expect(hour(supervisor, [(door.a[0] + door.b[0]) / 2, 0])).toBeCloseTo(6, 1);
    // the wall display's back is on the head wall, and it is the widest thing in the room
    const wall = corners(at("wall-display"));
    expect(Math.max(...wall.map(p => p[1]))).toBeCloseTo(scene.room.depth, 3);
    expect(Math.max(...wall.map(p => p[0])) - Math.min(...wall.map(p => p[0]))).toBeGreaterThan(7.2);
  });
  test("every asset stands inside the walls, and no two pieces of furniture share floor", () => {
    const { scene } = demo(), furniture = scene.instances.filter(i => !release(i).layer);
    for (const i of scene.instances) for (const [x, y] of corners(i)) expect([i.id, insideRoom(scene.room, x, y, 0.005)]).toEqual([i.id, true]);
    // separating axes of two rotated rectangles
    const apart = (p: [number, number][], q: [number, number][]) => [p, q].some(poly => poly.some((v, k) => {
      const w = poly[(k + 1) % 4]!, n = [w[1] - v[1], v[0] - w[0]], on = (s: [number, number][]) => s.map(c => c[0] * n[0]! + c[1] * n[1]!);
      return Math.max(...on(p)) <= Math.min(...on(q)) + 1e-9 || Math.max(...on(q)) <= Math.min(...on(p)) + 1e-9;
    }));
    for (const [k, i] of furniture.entries()) for (const j of furniture.slice(k + 1)) expect([i.id, j.id, apart(corners(i), corners(j))]).toEqual([i.id, j.id, true]);
  });
  test("six people: two seated in the rigs, the supervisor and the operator of desk B standing at their desks, two at the wall display", () => {
    const { scene } = demo();
    expect(scene.people.map(p => [p.id, p.seat ?? "standing"])).toEqual([["operator-a", "station-a"], ["operator-b", "station-b"],
      ["supervisor", "standing"], ["operator-c", "standing"], ["standing-1", "standing"], ["standing-2", "standing"]]);
    for (const p of scene.people) if (p.stand) expect([p.id, insideRoom(scene.room, p.stand.x, p.stand.y)]).toEqual([p.id, true]);
    expect(scene.people.find(p => p.id === "supervisor")!.stand!.aims!.look).toEqual({ instance: "wall-display", member: "S_screen" });
    // the supervisor desk is raised for a standing supervisor
    const desk = scene.instances.find(i => i.id === "supervisor-desk")!;
    expect(desk.pose.J_desk_height as number).toBeGreaterThan(0.2);
    // every person can be measured against the wall display
    for (const p of scene.people) expect(run(demo(), "person.measure", { person: p.id, to: { instance: "wall-display", member: "S_screen" } }).result.metres).toBeGreaterThan(3);
  });
  test("cabled: a spine and two branches of trays, every device fed, every installed cable told its trays", () => {
    const list = run(demo(), "layer.list").result;
    expect(list.paths.map((p: any) => [p.id, p.label])).toEqual([["T1", "Data tray"], ["T2", "Power tray"], ["T3", "Data tray, north branch"], ["T4", "Power tray, north branch"],
      ["T5", "Data tray, south branch"], ["T6", "Power tray, south branch"]]);
    for (const p of list.paths) expect(p.fill).toBeLessThan(p.limit);
    for (const device of ["station-a", "station-b", "desk-a", "desk-b", "supervisor-desk", "display-a", "wall-display"])
      expect([device, list.cables.some((c: any) => c.to.instance === device && c.system === "power")]).toEqual([device, true]);
    for (const c of list.cables) if (c.install === "fixed") expect([c.id, ["T1", "T2"].includes(c.via[0])]).toEqual([c.id, true]);
    const video = list.cables.find((c: any) => c.to.instance === "wall-display" && c.system === "video");
    expect([video.cable, video.via]).toEqual(["video-hdbaset", ["T1", "T3"]]);
  });
  test("the viewing check answers for both seats: their own monitors and the two placed displays", () => {
    const reply = createViewingCheck()(demo().scene, catalog, { id: "assessment.check", args: {} }) as any;
    expect(new Set(reply.findings.map((f: any) => f.key.subject.eye))).toEqual(new Set(["station-a", "station-b"]));
    const targets = new Set(reply.findings.map((f: any) => f.key.subject.target));
    for (const t of ["station-a/S_mon_screen", "station-b/S_mon_screen", "wall-display/S_screen", "display-a/S_screen"]) expect([t, targets.has(t)]).toEqual([t, true]);
    // the wall display is 7.2 m wide and both seats are 9 m from it: no nearer than half its larger dimension
    const ratio = reply.findings.filter((f: any) => f.key.check === "nureg0700r4.12.1.1.3.1-2" && f.key.subject.target === "wall-display/S_screen");
    expect(ratio.map((f: any) => f.word)).toEqual(["no checked eye outside", "no checked eye outside"]);
  });
  test("the small room is still there as a template of its own", () => {
    const { scene } = newRoom("00000000-0000-4000-8000-0000000000d2", "Small", catalog, "small");
    expect([scene.room.width, scene.room.depth, scene.room.outline, scene.room.window]).toEqual([8, 6, undefined, { offset: 0.65, width: 2 }]);
    expect(scene.people).toHaveLength(4);
  });
});

describe("room.set with an outline", () => {
  test("a wider box scales the outline; the door keeps its offset along its wall", () => {
    const wider = run(demo(), "room.set", { width: 26.4 }).record.scene.room;
    expect(wider.outline![1]).toEqual([23.4, 0]);
    expect(wider.door).toEqual({ wall: 0, offset: 3.9, width: 2.4 });
    expect(refused(demo(), "room.set", { width: 6 })).toMatch(/invalid_args.*(fit within the wall|outside the room)/);
  });
  test("an outline alone brings its own box; null returns to the rectangle; a window can be given and removed", () => {
    const empty = newRoom("00000000-0000-4000-8000-0000000000d3", "Empty", catalog);
    const l = run(empty, "room.set", { outline: [[0, 0], [9, 0], [9, 4], [5, 4], [5, 7], [0, 7]], window: null }).record;
    expect([l.scene.room.width, l.scene.room.depth, l.scene.room.window]).toEqual([9, 7, null]);
    const back = run(l, "room.set", { outline: null, window: { offset: 1, width: 2 } }).record.scene.room;
    expect([back.outline, back.width, back.depth, back.window]).toEqual([undefined, 9, 7, { offset: 1, width: 2 }]);
    // the L's walls in its order: south, east, north (the east part), east again (the step), north, west
    const onWall = run(l, "room.set", { door: { wall: 4, offset: 1, width: 1.2 }, window: { wall: 1, offset: 1, width: 1.5 } }).record.scene.room;
    expect([openingSpan(onWall, "door")!.wall.name, openingSpan(onWall, "door")!.a]).toEqual(["north", [4, 7]]);
    expect(openingSpan(onWall, "window")!.wall.name).toBe("east");
    expect(run(l, "undo").record.scene.room).toEqual(empty.scene.room);
  });
  test("what cannot be a room is refused with the reason", () => {
    const empty = newRoom("00000000-0000-4000-8000-0000000000d4", "Empty", catalog);
    expect(refused(empty, "room.set", { outline: [[0, 0], [0, 7], [9, 7], [9, 0]] })).toMatch(/counter-clockwise/);
    expect(refused(empty, "room.set", { outline: [[1, 0], [9, 0], [9, 7], [1, 7]] })).toMatch(/span the room's box/);
    expect(refused(empty, "room.set", { outline: [[0, 0], [9, 0], [9, 7], [0, 7]], door: { wall: 7, offset: 0, width: 1 } })).toMatch(/wall number from 0 to 3/);
    expect(refused(empty, "room.set", { door: { offset: 1, width: 1.2 }, window: { wall: 0, offset: 1.5, width: 2 } })).toMatch(/overlap/);
    // a person left outside a new outline
    expect(refused(demo(), "room.set", { outline: [[0, 0], [13.2, 0], [13.2, 6], [6, 6], [6, 12.2], [0, 12.2]] })).toMatch(/outside the room/);
  });
});
