// The room of a scene of parts: its walls' and openings' numbers (roomShape), its changes (resizeRoom) and the slider's
// lower limit (roomMinimum). Where they replace arithmetic of the release before step 5, they are compared with it.
import { describe, expect, test } from "bun:test";
import raw from "../assets/manikin/params/runtime-scene.toml";
import { outlineOutside, openingSpan, resizeRoom, ROOM_RULES, roomMinimum, roomShape, ruleThickness, shapeProblems, shapeRuns, wallRuns, type XY } from "./room-shape.ts";
import { stripRuntime } from "./runtime-params.ts";
import { openingDecision } from "./room-design.ts";
import type { OpeningPart, RoomPart } from "./scene.ts";

const door = (offset: number, width: number, more: Partial<OpeningPart> = {}): OpeningPart => ({ kind: "door", at: { pos: [offset, 0, 0] }, width, ...more });
const window_ = (offset: number, width: number, more: Partial<OpeningPart> = {}): OpeningPart => ({ kind: "window", at: { pos: [offset, 0, 0] }, width, ...more });
/** A box room 8 × 6 × 2.8: a door on the south wall, a window on the north wall (wall-2 runs from the east corner). */
const box = (): RoomPart => ({ kind: "room", width: 8, depth: 6, height: 2.8, parts: {
  "wall-0": { kind: "wall", parts: { "door-1": door(1, 1.2) } }, "wall-1": { kind: "wall" },
  "wall-2": { kind: "wall", parts: { "window-1": window_(3, 2) } }, "wall-3": { kind: "wall" } } });
const demo = (stripRuntime(raw) as { demo: { room: { size: [number, number]; height: number; outline: XY[]; door: [number, number] } } }).demo.room;
const outlined = (): RoomPart => ({ kind: "room", width: demo.size[0], depth: demo.size[1], height: demo.height, outline: demo.outline.map(([x, y]) => [x, y]),
  parts: Object.fromEntries(demo.outline.map((_, k) => ["wall-" + k, k === 0 ? { kind: "wall", parts: { "door-1": door(demo.door[0], demo.door[1]) } } : { kind: "wall" }])) as RoomPart["parts"] });
const ok = (r: ReturnType<typeof resizeRoom>) => { if ("problem" in r) throw new Error(r.problem); return r; };

describe("the rules", () => {
  test("the records hold the numbers the release before step 5 drew with", () => {
    const { outline_points, ...rest } = ROOM_RULES;
    expect(rest).toEqual({ wall_thickness: 0.10, wall_thickness_share: 0.018, window_sill_share: 0.34, window_head_share: 0.77, door_head_share: 0.82, door_head_max: 2.4, double_door: 1.8, fit_tolerance: 1e-9, outline_side: 0.2 });
    expect(outline_points).toEqual([3, 32]);
  });
});

describe("roomShape", () => {
  test("walls by id, each with the rule's thickness when none is set, and openings with the rule's sill and head", () => {
    const s = roomShape(box()), t = Math.min(.10, Math.min(8, 6) * .018);
    expect(s.walls.map(w => [w.id, w.thickness, w.by])).toEqual([0, 1, 2, 3].map(k => ["wall-" + k, t, "rule"]));
    const [d, w] = s.openings;
    expect([d!.id, d!.sill, d!.head, d!.leaves]).toEqual(["door-1", 0, Math.min(2.8 * .82, 2.4), 1]);
    expect([w!.id, w!.sill, w!.head]).toEqual(["window-1", 2.8 * .34, 2.8 * .77]);
  });
  test("an opening's room ends are the wall's first corner plus along × offset, as openingSpan gives them", () => {
    const s = roomShape(box()), legacy = { width: 8, depth: 6, door: { offset: 1, width: 1.2, wall: 0 }, window: { offset: 3, width: 2, wall: 2 } };
    for (const [o, key] of [[s.openings[0]!, "door"], [s.openings[1]!, "window"]] as const) {
      const span = openingSpan(legacy, key)!;
      expect([o.from, o.to, o.a, o.b]).toEqual([span.from, span.to, span.a, span.b]);
    }
    expect(shapeRuns(s, s.walls[0]!)).toEqual(wallRuns({ ...legacy, window: null }, s.walls[0]! as never));
  });
  test("with one thickness for every wall, the outer outline is today's, bit for bit (the box and the demo's outline)", () => {
    for (const room of [box(), outlined()]) expect(roomShape(room).outer).toEqual(outlineOutside(room, ruleThickness(room)));
    const r = { ...box(), wall_thickness: 0.3 };
    expect(roomShape(r).outer).toEqual(outlineOutside(r, 0.3));
  });
  test("a wall's own thickness, else the room's, else the rule; the corners mitred where its outer line meets its neighbours'", () => {
    const r = { ...box(), wall_thickness: 0.2 };
    r.parts["wall-1"] = { kind: "wall", thickness: 0.5 };
    const s = roomShape(r);
    expect(s.walls.map(w => [w.thickness, w.by])).toEqual([[0.2, "room"], [0.5, "wall"], [0.2, "room"], [0.2, "room"]]);
    const want = [[-0.2, -0.2], [8.5, -0.2], [8.5, 6.2], [-0.2, 6.2]];
    s.outer.forEach((p, k) => { expect(p[0]).toBeCloseTo(want[k]![0]!, 12); expect(p[1]).toBeCloseTo(want[k]![1]!, 12); });
  });
  test("set heights and sills, and a door as wide as double_door drawn with two leaves", () => {
    const r = box();
    r.parts["wall-0"]!.parts!["door-1"] = door(1, 1.8, { height: 2.1 });
    r.parts["wall-2"]!.parts!["window-1"] = window_(3, 2, { sill: 0.9, height: 1.2 });
    const [d, w] = roomShape(r).openings;
    expect([d!.head, d!.leaves, d!.set]).toEqual([2.1, 2, { height: true, sill: false }]);
    expect([w!.sill, w!.head, w!.set]).toEqual([0.9, 0.9 + 1.2, { height: true, sill: true }]);
  });
  test("what is wrong: an opening off its wall, overlapping, above the ceiling, a head not above its sill, no door", () => {
    const r = box();
    r.parts["wall-0"]!.parts!["door-2"] = door(1.5, 1);
    r.parts["wall-1"]!.parts = { "window-2": window_(5.5, 1) };
    r.parts["wall-3"]!.parts = { "window-3": window_(1, 1, { sill: 2, height: 1 }) };
    expect(shapeProblems(r)).toEqual(["window-2 does not fit wall-1 (6 m long)", "window-3: its head is above the ceiling (2.8 m)", "door-1 and door-2 overlap on wall-0"]);
    const none = box(); delete none.parts["wall-0"]!.parts;
    expect(shapeProblems(none)).toEqual(["a room has at least one door"]);
  });
});

describe("resizeRoom", () => {
  test("an opening whose wall's first corner stays keeps its offset; one whose corner moves keeps its place in the room", () => {
    const r = ok(resizeRoom(box(), { width: 9.3, depth: 7 })).room, s = roomShape(r);
    expect(r.parts["wall-0"]!.parts!["door-1"]!.at.pos).toEqual([1, 0, 0]);
    // the north wall runs from the east corner: its window is measured again, and stays where it was in the room
    expect(r.parts["wall-2"]!.parts!["window-1"]!.at.pos[0]).toBe(4.3);
    expect(s.openings[1]!.a[0]).toBeCloseTo(5, 12);
    expect(s.openings[1]!.a[1]).toBe(7);
  });
  test("no drift: a room resized back and forth many times stores the offsets it started with", () => {
    let r = box();
    for (let k = 0; k < 40; k++) r = ok(resizeRoom(r, { width: k % 2 ? 8 : 8 + 0.1 * (k + 1) / 3 })).room;
    expect(r).toEqual(box());
  });
  test("an opening within the tolerance of a wall's end is stored flush; one past it refuses with the reason", () => {
    const r = box();
    r.parts["wall-1"]!.parts = { "window-2": window_(4 + 4e-10, 2) };
    expect(ok(resizeRoom(r, { width: 8.5 })).room.parts["wall-1"]!.parts!["window-2"]!.at.pos[0]).toBe(4);
    expect(resizeRoom(box(), { width: 3 })).toEqual({ problem: "window-1 does not fit wall-2 (3 m long)." });
  });
  test("a scaled outline moves its openings with their walls; an outline of another wall count must name every opening's wall", () => {
    const r = ok(resizeRoom(outlined(), { width: demo.size[0] + 1 })).room, s = roomShape(r);
    expect([r.outline!.length, Math.max(...r.outline!.map(p => p[0]))]).toEqual([demo.outline.length, demo.size[0] + 1]);
    // the rear wall stays on its line and its first corner moves along it: the door keeps its place in the room
    const was = roomShape(outlined()).openings[0]!, now = s.openings[0]!;
    for (const k of [0, 1] as const) { expect(now.a[k]).toBeCloseTo(was.a[k], 9); expect(now.b[k]).toBeCloseTo(was.b[k], 9); }
    expect(resizeRoom(box(), { outline: [[0, 0], [8, 0], [8, 6], [0, 6], [0, 3]] })).toEqual({ problem: expect.stringContaining("name the new wall of every opening (door-1, window-1)") });
    const walled = box(); walled.parts["wall-1"]!.thickness = 0.3; walled.wall_thickness = 0.15;
    const five = ok(resizeRoom(walled, { outline: [[0, 0], [8, 0], [8, 6], [4, 6], [0, 6]], openings: { "door-1": { wall: "wall-0" }, "window-1": { wall: "wall-3", offset: 1 } } }));
    expect(five.dropped).toEqual(["wall-1 thickness 0.3"]);
    expect([five.room.wall_thickness, Object.keys(five.room.parts)]).toEqual([0.15, ["wall-0", "wall-1", "wall-2", "wall-3", "wall-4"]]);
    expect(five.room.parts["wall-3"]!.parts!["window-1"]!.at.pos[0]).toBe(1);
  });
  test("thickness by wall or for the room, heights and sills by opening; null goes back to the rule", () => {
    const r = ok(resizeRoom(box(), { walls: { "*": { thickness: 0.2 }, "wall-1": { thickness: 0.4 } }, openings: { "window-1": { sill: 1, height: 1.2 } } })).room;
    expect([r.wall_thickness, r.parts["wall-1"]!.thickness, r.parts["wall-2"]!.parts!["window-1"]]).toEqual([0.2, 0.4, window_(3, 2, { sill: 1, height: 1.2 })]);
    const back = ok(resizeRoom(r, { walls: { "*": { thickness: null }, "wall-1": { thickness: null } }, openings: { "window-1": { sill: null, height: null } } })).room;
    expect(back).toEqual(box());
    expect(resizeRoom(box(), { openings: { "door-1": { sill: 0.1 } } })).toEqual({ problem: "door-1: a door has no sill." });
    expect(resizeRoom(box(), { walls: { "wall-7": { thickness: 0.2 } } })).toEqual({ problem: "The room has no wall wall-7 (its walls are wall-0 to wall-3)." });
    expect(resizeRoom(box(), { height: 2, openings: { "window-1": { sill: 1, height: 1.2 } } })).toEqual({ problem: "window-1: its head is above the ceiling (2 m)." });
  });
});

describe("an opening's design decision", () => {
  test("its words from the stored offset, its basis its room ends: a resize that leaves it in place changes nothing", () => {
    const before = roomShape(box()).openings[1]!, after = roomShape(ok(resizeRoom(box(), { width: 9.3 })).room).openings[1]!;
    expect(openingDecision(before)).toEqual({ id: "window-1", label: "window-1", value: "2.00 m wide, wall 2, 3.00 m from its right end (seen from inside)", basis: "5.00, 6.00 – 3.00, 6.00" });
    expect([openingDecision(after).value, openingDecision(after).basis]).toEqual(["2.00 m wide, wall 2, 4.30 m from its right end (seen from inside)", "5.00, 6.00 – 3.00, 6.00"]);
  });
});

describe("roomMinimum", () => {
  test("a box: the largest end of an opening along the side that moves", () => {
    expect([roomMinimum(box(), 0), roomMinimum(box(), 1)]).toEqual([5, 0]);
    const r = box(); r.parts["wall-1"]!.parts = { "window-2": window_(2, 1.5) };
    expect(roomMinimum(r, 1)).toBe(3.5);
    expect("room" in resizeRoom(r, { depth: 3.5 }) && !("room" in resizeRoom(r, { depth: 3.49 }))).toBe(true);
  });
  test("an outline: the smallest size resizeRoom accepts, to the micrometre", () => {
    const r = outlined(), m = roomMinimum(r, 0);
    expect("room" in resizeRoom(r, { width: m })).toBe(true);
    expect("room" in resizeRoom(r, { width: m - 2e-6 })).toBe(false);
  });
});
