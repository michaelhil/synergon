import { describe, expect, test } from "bun:test";
import { insideRoom, outlineOutside, outlineProblem, roomArea, roomChords, roomOutline, roomWalls, scaleOutline, type XY } from "../shared/room-shape.ts";
import { doorClearance } from "../shared/room-geometry.ts";
import type { AssetPlace, RoomRelease } from "../shared/room.ts";

type Room = Parameters<typeof roomWalls>[0];
const rect: Room = { width: 8, depth: 6 };
// the control room's outline: eight walls, the door in the middle of the rear wall
const OCT: XY[] = [[1.5, 0], [11.7, 0], [13.2, 1.5], [13.2, 10.2], [10.8, 12.2], [2.4, 12.2], [0, 10.2], [0, 1.5]];
const oct: Room = { width: 13.2, depth: 12.2, outline: OCT };
/** A doorway on a wall of a room: from offset to offset + width along it from its first corner (as roomShape places it). */
const doorway = (room: Room, wall: number, offset: number, width: number) => ({ id: "door", wall: roomWalls(room)[wall]!, from: offset, to: offset + width });
const near = (a: number[], b: number[]) => a.forEach((v, k) => expect(v).toBeCloseTo(b[k]!, 9));

describe("a rectangle, as rooms have always been stored", () => {
  test("its outline runs counter-clockwise from the south-west corner; the walls are named by the side they close", () => {
    expect(roomOutline(rect)).toEqual([[0, 0], [8, 0], [8, 6], [0, 6]]);
    expect(roomWalls(rect).map(w => w.name)).toEqual(["south", "east", "north", "west"]);
    expect(roomWalls(rect).map(w => w.length)).toEqual([8, 6, 8, 6]);
    expect(roomArea(rect)).toBe(48);
  });
});

describe("a room with an outline", () => {
  test("walls are numbered in the outline's order and named by the side they close", () => {
    const walls = roomWalls(oct);
    expect(walls.map(w => w.name)).toEqual(["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]);
    expect(walls[0]!.length).toBeCloseTo(10.2, 9); expect(walls[4]!.length).toBeCloseTo(8.4, 9);
    expect(roomArea(oct)).toBeCloseTo(13.2 * 12.2 - 2 * (1.5 * 1.5 / 2) - 2 * (2.4 * 2 / 2), 9);
  });
  test("a point is in the room or not: the cut-off corners are outside, the walls themselves inside", () => {
    expect(insideRoom(oct, 6.6, 5.2)).toBe(true);
    expect(insideRoom(oct, 0.3, 0.3)).toBe(false);        // behind the south-west corner's cut
    expect(insideRoom(oct, 12.6, 11.9)).toBe(false);      // behind the angled front wall
    expect(insideRoom(oct, 13.2, 5)).toBe(true);          // on the east wall
    expect(insideRoom(oct, 13.3, 5)).toBe(false);
  });
  test("the grid's lines are cut to the room", () => {
    expect(roomChords(oct, 1)).toEqual([[0.5, expect.closeTo(10.2 + 2 / 2.4, 9)]]);
    expect(roomChords(oct, 6)).toEqual([[0, 12.2]]);
    expect(roomChords(oct, 1, true)).toEqual([[0.5, 12.7]]);
  });
  test("the walls' outer faces meet in mitred corners", () => {
    const out = outlineOutside(rect, 0.1);
    near(out.flat(), [-0.1, -0.1, 8.1, -0.1, 8.1, 6.1, -0.1, 6.1]);
    for (const [x, y] of outlineOutside(oct, 0.1)) expect(insideRoom(oct, x, y)).toBe(false);
  });
  test("an outline must be counter-clockwise, simple, long-sided and span the room's box", () => {
    expect(outlineProblem(OCT, 13.2, 12.2)).toBeNull();
    expect(outlineProblem([...OCT].reverse(), 13.2, 12.2)).toMatch(/counter-clockwise/);
    expect(outlineProblem(OCT, 14, 12.2)).toMatch(/span the room's box/);
    expect(outlineProblem([[0, 0], [4, 0]], 4, 4)).toMatch(/3 to 32 points/);
    expect(outlineProblem([[0, 0], [4, 4], [4, 0], [0, 4]], 4, 4)).toMatch(/crosses itself|counter-clockwise/);
    expect(outlineProblem([[0, 0], [4, 0], [4, 4], [0.1, 4], [0, 4]], 4, 4)).toMatch(/at least 0.2 m/);
    expect(outlineProblem([[0, 0], [4, 0], [4, "4"], [0, 4]], 4, 4)).toMatch(/\[x, y\]/);
  });
  test("an outline scales with its box", () => {
    const wider = scaleOutline(OCT, [13.2, 12.2], [26.4, 12.2]);
    expect(wider[1]).toEqual([23.4, 0]); expect(outlineProblem(wider, 26.4, 12.2)).toBeNull();
  });
});

describe("the doorway's clearance on any wall", () => {
  const release = { id: "box@1#x", footprint: { min: [-0.5, -0.5], max: [0.5, 0.5] } } as unknown as RoomRelease;
  // the room's door (its id "door": its edges are door/threshold and its jambs) and one box standing at x, y
  const scene = (room: Room, x: number, y: number, door = room === rect ? doorway(rect, 0, 1, 1.2) : doorway(room, 0, 3.9, 2.4)) => ({ door,
    assets: [{ id: "a", label: "A", release: release.id, x, y, yaw: 0, pose: {} }] as AssetPlace[] });
  test("on a rectangle's south wall it is what it always was", () => {
    const s = scene(rect, 1.6, 2), c = doorClearance(s.door, s.assets, s.assets[0]!, [release]);
    expect(c.metres).toBeCloseTo(1.5, 9); expect(c.opening.metres).toBeCloseTo(1.2, 9);
    expect(c.opening.edges).toEqual(["door/west-jamb", "door/east-jamb"]); expect(c.opening.points).toEqual([[1, 0], [2.2, 0]]);
  });
  test("on an outline's rear wall the points are in room metres", () => {
    const s = scene(oct, 6.6, 2), c = doorClearance(s.door, s.assets, s.assets[0]!, [release]);
    expect(c.metres).toBeCloseTo(1.5, 9);
    near(c.opening.points.flat(), [5.4, 0, 7.8, 0]);
    expect(c.opening.edges).toEqual(["door/west-jamb", "door/east-jamb"]);
  });
  test("on a wall that does not run east: a box in the doorway narrows it, measured along that wall", () => {
    // the door on the east wall (wall 2, running north from (13.2, 1.5)), 2 m from its first corner, 2 m wide: y 3.5 to 5.5
    const room = oct, east = doorway(oct, 2, 2, 2);
    const far = scene(room, 11, 4.5, east), c = doorClearance(far.door, far.assets, far.assets[0]!, [release]);
    expect(c.metres).toBeCloseTo(13.2 - 11.5, 9); expect(c.opening.metres).toBeCloseTo(2, 9);
    near(c.opening.points.flat(), [13.2, 3.5, 13.2, 5.5]);
    expect(c.opening.edges).toEqual(["door/first-jamb", "door/second-jamb"]);
    const inDoor = scene(room, 13.2, 4.2, east), d = doorClearance(inDoor.door, inDoor.assets, inDoor.assets[0]!, [release]);
    expect(d.metres).toBe(0);
    expect(d.opening.metres).toBeCloseTo(5.5 - 4.7, 9);      // the box covers y 3.7 to 4.7: the clear part is north of it
    near(d.opening.points.flat(), [13.2, 4.7, 13.2, 5.5]);
    expect(d.opening.blockers).toEqual(["a"]);
  });
});
