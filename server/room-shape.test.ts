import { describe, expect, test } from "bun:test";
import { insideRoom, openingProblem, openingSpan, outlineOutside, outlineProblem, roomArea, roomChords, roomOutline, roomWalls, scaleOutline, wallRuns, type XY } from "../shared/room-shape.ts";
import { doorClearance } from "../shared/room-geometry.ts";
import type { RoomDimensions, AssetPlace, RoomRelease } from "../shared/room.ts";

const rect: RoomDimensions = { width: 8, depth: 6, height: 2.8, door: { offset: 1, width: 1.2 }, window: { offset: 0.65, width: 2 } };
// the control room's outline: eight walls, the door in the middle of the rear wall
const OCT: XY[] = [[1.5, 0], [11.7, 0], [13.2, 1.5], [13.2, 10.2], [10.8, 12.2], [2.4, 12.2], [0, 10.2], [0, 1.5]];
const oct: RoomDimensions = { width: 13.2, depth: 12.2, height: 4, outline: OCT, door: { wall: 0, offset: 3.9, width: 2.4 }, window: null };
const near = (a: number[], b: number[]) => a.forEach((v, k) => expect(v).toBeCloseTo(b[k]!, 9));

describe("a rectangle, as rooms have always been stored", () => {
  test("its outline runs counter-clockwise from the south-west corner; the walls are named by the side they close", () => {
    expect(roomOutline(rect)).toEqual([[0, 0], [8, 0], [8, 6], [0, 6]]);
    expect(roomWalls(rect).map(w => w.name)).toEqual(["south", "east", "north", "west"]);
    expect(roomWalls(rect).map(w => w.length)).toEqual([8, 6, 8, 6]);
    expect(roomArea(rect)).toBe(48);
  });
  test("the door is on the south wall and the window on the north wall, both measured east from the west corner", () => {
    const door = openingSpan(rect, "door")!, win = openingSpan(rect, "window")!;
    expect([door.wall.name, door.a, door.b]).toEqual(["south", [1, 0], [2.2, 0]]);
    expect(win.wall.name).toBe("north");
    near([...win.a, ...win.b].sort((p, q) => p - q), [0.65, 2.65, 6, 6]);
    expect(wallRuns(rect, roomWalls(rect)[0]!)).toEqual([[0, 1], [2.2, 8]]);
    expect(wallRuns(rect, roomWalls(rect)[1]!)).toEqual([[0, 6]]);
  });
  test("an opening must fit its wall", () => {
    expect(openingProblem(rect, "door", { offset: 7, width: 1.2 })).toMatch(/fit within the wall/);
    expect(openingProblem(rect, "window", { offset: 0, width: 8 })).toBeNull();
    expect(openingProblem(rect, "door", { offset: 0, width: 1, wall: 4 })).toMatch(/wall number from 0 to 3/);
    expect(openingProblem(rect, "door", { offset: 5.2, width: 1, wall: 1 })).toMatch(/fit within the wall/);   // the east wall is 6 m
  });
});

describe("a room with an outline", () => {
  test("walls are numbered in the outline's order; an opening is measured along its wall from the wall's first corner", () => {
    const walls = roomWalls(oct);
    expect(walls.map(w => w.name)).toEqual(["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]);
    expect(walls[0]!.length).toBeCloseTo(10.2, 9); expect(walls[4]!.length).toBeCloseTo(8.4, 9);
    const door = openingSpan(oct, "door")!;
    near([...door.a, ...door.b], [5.4, 0, 7.8, 0]);
    expect(openingSpan(oct, "window")).toBeNull();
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
  const scene = (room: RoomDimensions, x: number, y: number) => ({ door: { id: "door", ...openingSpan(room, "door")! },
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
    const room: RoomDimensions = { ...oct, door: { wall: 2, offset: 2, width: 2 } };
    const far = scene(room, 11, 4.5), c = doorClearance(far.door, far.assets, far.assets[0]!, [release]);
    expect(c.metres).toBeCloseTo(13.2 - 11.5, 9); expect(c.opening.metres).toBeCloseTo(2, 9);
    near(c.opening.points.flat(), [13.2, 3.5, 13.2, 5.5]);
    expect(c.opening.edges).toEqual(["door/first-jamb", "door/second-jamb"]);
    const inDoor = scene(room, 13.2, 4.2), d = doorClearance(inDoor.door, inDoor.assets, inDoor.assets[0]!, [release]);
    expect(d.metres).toBe(0);
    expect(d.opening.metres).toBeCloseTo(5.5 - 4.7, 9);      // the box covers y 3.7 to 4.7: the clear part is north of it
    near(d.opening.points.flat(), [13.2, 4.7, 13.2, 5.5]);
    expect(d.opening.blockers).toEqual(["a"]);
  });
});
