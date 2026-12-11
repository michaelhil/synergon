// The room of a scene of parts: its walls' and openings' numbers (roomShape), its changes (resizeRoom) and the slider's
// lower limit (roomMinimum). Where they replace arithmetic of the release before step 5, they are compared with it.
import { describe, expect, test } from "bun:test";
import raw from "../assets/manikin/params/runtime-scene.toml";
import { doorSwings, nullWithoutRule, openingLabel, outlineOutside, placeOpening, swingsCross, resizeRoom, ROOM_RULES, roomMinimum, roomShape, ruleThickness, shapeProblems, shapeRuns, wallEndWords, wallRunOn, wallWords, type XY } from "./room-shape.ts";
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
    const { outline_points, opening_return, door_min_width, window_min_width, door_swing_step, door_swing_segments, ...rest } = ROOM_RULES;
    expect(rest).toEqual({ wall_thickness: 0.10, wall_thickness_share: 0.018, window_sill_share: 0.34, window_head_share: 0.77, door_head_share: 0.82, door_head_max: 2.4, window_sash_share: 0.34, double_door: 1.8, fit_tolerance: 1e-9, outline_side: 0.2 });
    expect(outline_points).toEqual([3, 32]);
    // the new opening placement (step 5 designer gate M6)
    expect([opening_return, door_min_width, window_min_width]).toEqual([0.3, 0.8, 0.5]);
    // and its doors' swings kept apart (second design look S-a)
    expect([door_swing_step, door_swing_segments]).toEqual([0.01, 16]);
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
  test("an opening's room ends are the wall's first corner plus along × offset; a wall's runs are the stretches between its openings", () => {
    const s = roomShape(box()), [d, w] = s.openings;
    expect([d!.from, d!.to, d!.a, d!.b]).toEqual([1, 2.2, [1, 0], [2.2, 0]]);
    // the north wall runs west from the east corner: 3 m along it is x = 5
    expect([w!.from, w!.to, w!.a, w!.b]).toEqual([3, 5, [5, 6], [3, 6]]);
    expect(shapeRuns(s, s.walls[0]!)).toEqual([[0, 1], [2.2, 8]]);
    expect(shapeRuns(s, s.walls[1]!)).toEqual([[0, 6]]);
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
  test("each wall runs on to the mitred corner of its outer face; with one thickness, by today's t·tan(θ/2) bit for bit", () => {
    // one thickness: the demo's outline and the box, as the 3D walls were drawn before step 5
    for (const room of [box(), outlined()]) {
      const s = roomShape(room), n = s.walls.length, t = ruleThickness(room);
      const turn = (a: XY, b: XY) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
      s.walls.forEach((w, i) => expect(wallRunOn(s.walls, i)).toEqual([Math.max(0, t * Math.tan(turn(s.walls[(i + n - 1) % n]!.along, w.along) / 2)), Math.max(0, t * Math.tan(turn(w.along, s.walls[(i + 1) % n]!.along) / 2))]));
    }
    // each wall its own thickness: the outer face's ends are the outline's mitred corners (where the run-on is not 0)
    const r = outlined();
    [0.1, 0.3, 0.15, 0.05, 0.2, 0.25, 0.12, 0.4].forEach((thickness, k) => { r.parts[`wall-${k}`] = { kind: "wall", thickness }; });
    const s = roomShape(r), n = s.walls.length;
    s.walls.forEach((w, i) => {
      const [before, after] = wallRunOn(s.walls, i), face = (along: number): XY => [w.a[0] + w.along[0] * along - w.inward[0] * w.thickness, w.a[1] + w.along[1] * along - w.inward[1] * w.thickness];
      for (const [run, at, corner] of [[before, -before, s.outer[i]!], [after, w.length + after, s.outer[(i + 1) % n]!]] as const) {
        if (!(run > 0)) continue;
        const p = face(at); expect(p[0]).toBeCloseTo(corner[0], 12); expect(p[1]).toBeCloseTo(corner[1], 12);
      }
    });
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
  test("no drift, for any sizes: thousands of resizes to sizes off the nanometre grid, then back, store what they started with", () => {
    let seed = 42;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const start = box(); start.parts["wall-3"]!.parts = { "door-2": door(0.7, 0.9) };
    let r = start;
    for (let k = 0; k < 3000; k++) r = ok(resizeRoom(r, { width: 8 + random() * 3 + 1e-12 * random(), depth: 6 + random() * 2 + 1e-12 * random() })).room;
    expect(ok(resizeRoom(r, { width: 8, depth: 6 })).room).toEqual(start);
  });
  test("an outline room: thousands of resizes, off the grid or in millimetres, never refuse, and the outline and the door come back", () => {
    for (const grid of [0, 1000]) {
      let seed = 7;
      const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
      const size = (base: number, spread: number) => { const v = base + random() * spread + 1e-12 * random(); return grid ? Math.round(v * grid) / grid : v; };
      const start = outlined();
      let r = start;
      for (let k = 0; k < 3000; k++) r = ok(resizeRoom(r, { width: size(11.5, 5), depth: size(10, 4) })).room;
      const back = ok(resizeRoom(r, { width: start.width, depth: start.depth })).room;
      expect([back.width, back.depth]).toEqual([start.width, start.depth]);
      // a corner at 0 or on the box's far side comes back exactly, one inside the box to within 1e-7 m (each scale builds on the last)
      back.outline!.forEach(([x, y], k) => {
        const [x0, y0] = start.outline![k]!;
        for (const [v, v0, far] of [[x, x0, start.width], [y, y0, start.depth]] as const) {
          if (v0 === 0 || v0 === far) expect(v).toBe(v0); else expect(Math.abs(v - v0)).toBeLessThan(1e-7);
        }
      });
      const offset = (room: RoomPart) => room.parts["wall-0"]!.parts!["door-1"]!.at.pos[0];
      expect(Math.abs(offset(back) - offset(start))).toBeLessThan(1e-7);
    }
  });
  test("a malformed outline is reported, never thrown on", () => {
    for (const outline of [[1, 2, 3, 4], "abcd", [[0, 0], null, [8, 6], [0, 6]], []]) {
      const r = { ...box(), outline } as unknown as RoomPart;
      let found: string[] = [];
      expect(() => { found = shapeProblems(r); }).not.toThrow();
      expect(found.length).toBe(1);
      expect(found[0]).toMatch(/^(The outline needs 3 to 32 points|Each outline point is \[x, y\] in metres)\.$/);
      expect(resizeRoom(box(), { outline: outline as never })).toHaveProperty("problem");
    }
    expect(resizeRoom(box(), { walls: { "wall-0": null as never } })).toEqual({ problem: "A wall's change is { thickness: <metres above 0> or null for the rule }." });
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
    // flush at the far end: stored on the nanometre grid, its end within the tolerance of the wall's
    const far = box(); far.parts["wall-1"]!.parts = { "window-2": window_(6 - 1.3 - 3e-10, 1.3) };
    const at = ok(resizeRoom(far, { width: 8.5 })).room.parts["wall-1"]!.parts!["window-2"]!.at.pos[0];
    expect([at, Math.abs(at + 1.3 - 6) <= ROOM_RULES.fit_tolerance]).toEqual([4.7, true]);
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

describe("adding and removing openings, in the same function the viewer's preview uses", () => {
  test("a new id with kind, wall, offset and width adds it; null removes one; the last door refuses to go", () => {
    const added = ok(resizeRoom(box(), { openings: { "door-2": { kind: "door", wall: "wall-1", offset: 0.5, width: 0.9, label: "Side door" } } })).room;
    expect(added.parts["wall-1"]!.parts).toEqual({ "door-2": door(0.5, 0.9, { label: "Side door" }) });
    expect(ok(resizeRoom(added, { openings: { "door-1": null, "window-1": null } })).room.parts["wall-0"]!.parts).toBeUndefined();
    expect(resizeRoom(box(), { openings: { "door-1": null } })).toEqual({ problem: "a room has at least one door." });
    expect(resizeRoom(box(), { openings: { "door-9": null } })).toEqual({ problem: "The room has no opening door-9." });
    // without an offset a new opening is placed on its wall (placeOpening); an offset without a width is refused
    expect(resizeRoom(box(), { openings: { "door-2": { kind: "door", offset: 1 } } })).toEqual({ problem: "A new opening door-2 needs kind (door or window) and wall, and with an offset its width (without an offset it is placed on its wall)." });
    expect(resizeRoom(box(), { openings: { "door-2": { kind: "door", wall: "wall-1", offset: 1 } } })).toEqual({ problem: "A new opening door-2 needs kind (door or window) and wall, and with an offset its width (without an offset it is placed on its wall)." });
    expect(resizeRoom(box(), { openings: { "wall-9": { kind: "door", wall: "wall-1", offset: 0, width: 1 } } })).toEqual({ problem: expect.stringContaining("not room or wall-<n>") });
    expect(resizeRoom(box(), { openings: { "door-1": { kind: "window" } } })).toEqual({ problem: "door-1 is a door: an opening keeps its kind." });
    expect(resizeRoom(box(), { openings: { "door-2": { kind: "door", wall: "wall-0", offset: 1.5, width: 1 } } })).toEqual({ problem: "door-1 and door-2 overlap on wall-0." });
  });
});

describe("an outline is checked on read", () => {
  test("one that crosses itself, or does not span its box, is a problem of the room", () => {
    const crossed = { ...box(), outline: [[0, 0], [8, 6], [8, 0], [0, 6]] as [number, number][] };
    expect(shapeProblems(crossed)).toContain("The outline crosses itself.");
    const small = { ...box(), outline: [[0, 0], [4, 0], [4, 3], [0, 3]] as [number, number][] };
    expect(shapeProblems(small)).toContain("The outline must span the room's box: x from 0 to width, y from 0 to depth.");
  });
});

describe("an opening's design decision", () => {
  test("its words from the wall's left end seen from inside, as the panel shows it; its basis its room ends: a resize that leaves it in place changes nothing", () => {
    const shape = roomShape(box()), resized = roomShape(ok(resizeRoom(box(), { width: 9.3 })).room);
    const before = openingDecision(shape.openings[1]!, shape.walls), after = openingDecision(resized.openings[1]!, resized.walls);
    // the north wall runs east to west; seen from inside, its left end is the west corner, 3 m from the window
    expect(before).toEqual({ id: "window-1", label: "Window 1", value: "2.00 m wide, north wall, 3.00 m from its left end (seen from inside)", basis: "5.00, 6.00 – 3.00, 6.00" });
    expect(after).toEqual(before);
  });
  test("a wall is named by its side where people read it; one of two walls on the same side by its number from 1, never its id", () => {
    expect(roomShape(box()).walls.map(w => wallWords(w, roomShape(box()).walls))).toEqual(["south wall", "east wall", "north wall", "west wall"]);
    // an L-shaped room: two walls close the north side and two the east side
    const l = { ...box(), outline: [[0, 0], [8, 0], [8, 3], [5, 3], [5, 6], [0, 6]] as [number, number][] }, walls = roomShape(l).walls;
    expect(walls.map(w => wallWords(w, walls))).toEqual(["south wall", "wall 2", "wall 3", "wall 4", "wall 5", "west wall"]);
    expect(openingDecision(roomShape(l).openings.find(o => o.kind === "door")!, walls).value).toMatch(/^[0-9.]+ m wide, south wall, /);
  });
  test("the end a place along a wall is told from: its left end seen from inside, by the compass, or by the wall it meets", () => {
    const walls = roomShape(box()).walls;
    // the south wall runs west to east: seen from inside, its left end is the east end; the north wall's is the west end
    expect(walls.map(w => wallEndWords(w, walls))).toEqual(["east end", "north end", "west end", "south end"]);
    // a chamfered corner: the diagonal wall from (8, 5) to (7, 6) meets the north wall at its left end
    const cut = { ...box(), outline: [[0, 0], [8, 0], [8, 5], [7, 6], [0, 6]] as [number, number][] }, cw = roomShape(cut).walls;
    expect(cw.map(w => wallEndWords(w, cw))).toEqual(["east end", "north end", "the north wall", "west end", "south end"]);
  });
  test("an opening flush at its wall's far end is 0.00 m from that end, never -0.00", () => {
    // a window on the octagon's east wall, flush at its far end: its length less its end is a float's breadth below 0 (-4e-16)
    const r = outlined(), w = roomShape(r).walls[3]!, width = w.length * 0.2;
    r.parts["wall-3"] = { kind: "wall", parts: { "window-9": window_(w.length - width, width) } };
    const o = roomShape(r).openings.find(o => o.id === "window-9")!;
    expect(o.wall.length - o.to).toBeLessThan(0);
    expect(openingDecision(roomShape(r).openings.find(o => o.id === "window-9")!, roomShape(r).walls).value).toMatch(/, 0\.00 m from its left end/);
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

describe("placeOpening: a new door or window without an offset (step 5 designer gate M6)", () => {
  const R = ROOM_RULES, keep = R.opening_return;
  test("the same rule on every wall of a box and of the demo's outline: never closer than the return to a corner or another opening", () => {
    for (const room of [box(), outlined()]) for (const kind of ["door", "window"] as const) {
      const shape = roomShape(room);
      for (const wall of shape.walls) {
        let r = room;
        for (let k = 0; k < 20; k++) {
          const got = resizeRoom(r, { openings: { ["new-" + k]: { kind, wall: wall.id } } });
          if ("problem" in got) { expect(got.problem).toStartWith("No room for another " + kind + " on "); break; }
          r = got.room;
        }
        const on = roomShape(r).openings.filter(o => o.wall.index === wall.index && o.id.startsWith("new-")).sort((a, b) => a.from - b.from);
        const all = roomShape(r).openings.filter(o => o.wall.index === wall.index).sort((a, b) => a.from - b.from);
        for (const o of on) {
          expect(o.from).toBeGreaterThanOrEqual(keep - 1e-9);
          expect(o.to).toBeLessThanOrEqual(wall.length - keep + 1e-9);
          expect(o.width).toBeGreaterThanOrEqual((kind === "door" ? R.door_min_width : R.window_min_width) - 1e-9);
          const k = all.findIndex(x => x.id === o.id), prev = all[k - 1], next = all[k + 1];
          if (prev) expect(o.from - prev.to).toBeGreaterThanOrEqual(keep - 1e-9);
          if (next) expect(next.from - o.to).toBeGreaterThanOrEqual(keep - 1e-9);
        }
      }
    }
  });
  test("a given width is placed whole or refused; the refusal names the wall and the wall it needs", () => {
    const shape = roomShape(box()), west = shape.walls[3]!;
    expect(placeOpening(shape, west, "door", 2)).toEqual({ offset: 2, width: 2 });
    const no = placeOpening(shape, west, "door", 6);
    expect("problem" in no && no.problem).toBe("No room for another door on the west wall: it needs 6.60 m of free wall (6.00 m for the door and 0.30 m each side), and its longest free stretch is 6.00 m. Move or remove an opening, choose another wall, or give an offset and width.");
  });
  test("a door placed never swings across another door's leaf, on its own wall or the next: every wall of a box, the demo's outline and a hexagon of no template", () => {
    const crossing = (room: RoomPart) => { const doors = roomShape(room).openings.filter(o => o.kind === "door"), out: string[] = [];
      for (let i = 0; i < doors.length; i++) for (let j = i + 1; j < doors.length; j++)
        if (doorSwings(doors[i]!).some(p => doorSwings(doors[j]!).some(q => swingsCross(p, q)))) out.push(doors[i]!.id + "/" + doors[j]!.id);
      return out; };
    // a hexagon with walls at 45°, a 1.9 m double door (two leaves, by double_door) on its first wall
    const hexagon: RoomPart = { kind: "room", width: 9, depth: 7, height: 3, outline: [[0, 0], [6, 0], [9, 3], [9, 7], [3, 7], [0, 4]],
      parts: { "wall-0": { kind: "wall", parts: { "door-1": door(2, 1.9) } }, "wall-1": { kind: "wall" }, "wall-2": { kind: "wall" }, "wall-3": { kind: "wall" }, "wall-4": { kind: "wall" }, "wall-5": { kind: "wall" } } };
    // each leaf sweeps as far as it is wide: half the doorway for a double door, the whole of it for a single one
    const reach = (o: ReturnType<typeof roomShape>["openings"][number]) => doorSwings(o).map(p => Math.max(...p.map(q => Math.hypot(q[0] - p[0]![0], q[1] - p[0]![1]))));
    expect(roomShape(hexagon).openings[0]!.leaves).toBe(2);
    for (const r of reach(roomShape(hexagon).openings[0]!)) expect(r).toBeCloseTo(0.95, 9);
    expect(reach(roomShape(box()).openings.find(o => o.kind === "door")!)).toEqual([expect.closeTo(1.2, 9)]);
    for (const start of [box(), outlined(), hexagon]) {
      let r = start, placed = 0;
      // round the room, wall by wall, until no wall takes another door
      for (let k = 0, refused = 0; refused < roomShape(r).walls.length && k < 60; k++) {
        const wall = roomShape(r).walls[k % roomShape(r).walls.length]!, got = resizeRoom(r, { openings: { ["new-" + k]: { kind: "door", wall: wall.id } } });
        if ("problem" in got) { expect(got.problem).toStartWith("No room for another door on "); refused++; continue; }
        r = got.room; placed++; refused = 0;
        expect(crossing(r)).toEqual([]);
      }
      expect(placed).toBeGreaterThan(3);
    }
  });
  test("the empty room's west wall: the third door moved clear of the south door's swing; a wall whose only place is in a swing is refused by the door's name", () => {
    let r = box();
    for (let k = 2; k <= 4; k++) r = ok(resizeRoom(r, { openings: { ["door-" + k]: { kind: "door", wall: "wall-3" } } })).room;
    const west = roomShape(r).openings.filter(o => o.wall.id === "wall-3").sort((a, b) => a.from - b.from), south = roomShape(r).openings.find(o => o.id === "door-1")!;
    expect(west.map(o => o.width)).toEqual([1.2, 1.2, 1.2]);
    // without the swing it went 0.60 m from the south-west corner (DESIGN-LOOK-2 S-a); now its leaf clears door-1's
    expect(6 - west.at(-1)!.to).toBeGreaterThan(0.6);
    expect(doorSwings(west.at(-1)!).some(p => doorSwings(south).some(q => swingsCross(p, q)))).toBe(false);
    // a door 0.4 m from the south-west corner sweeps the corner: the west wall's last stretch (4.5 to 5.7 m) is all in its swing
    const tight = box(); tight.parts["wall-0"]!.parts!["door-1"] = door(0.4, 1.2); tight.parts["wall-3"]!.parts = { "door-2": door(0.3, 3.9) };
    expect(resizeRoom(tight, { openings: { "door-3": { kind: "door", wall: "wall-3" } } })).toEqual({ problem: "No room for another door on the west wall: wherever it has 1.40 m of free wall (0.80 m for the door and 0.30 m each side), its leaf would hit Door 1's when both are open. Move or remove an opening, choose another wall, or give an offset and width." });
    // with the south door further east, the narrowest door fits where a new room's width would not
    const narrow = box(); narrow.parts["wall-3"]!.parts = { "door-2": door(0.3, 3.9) };
    const placed = roomShape(ok(resizeRoom(narrow, { openings: { "door-3": { kind: "door", wall: "wall-3" } } })).room).openings.find(o => o.id === "door-3")!;
    expect(placed.width).toBe(R.door_min_width);
    // a window is not a door: it goes in the middle as before
    expect(placeOpening(roomShape(tight), roomShape(tight).walls[3]!, "window")).toEqual({ offset: 4.5, width: 1.2 });
  });
  test("a field that has no rule refuses null by name; height and sill do not", () => {
    expect(nullWithoutRule({ openings: { "door-2": { width: null } } })).toBe("door-2: width takes a number in metres; only height and sill take null (the rule's value).");
    expect(nullWithoutRule({ openings: { "window-1": { height: null, sill: null }, "door-1": null } })).toBeNull();
  });
});

describe("opening names: numbers close up (second design look L3)", () => {
  test("a door or window with a generated id is named by its place among its kind, counted in the ids' order", () => {
    const room = box();
    room.parts["wall-0"]!.parts = { "door-7": door(1, 1), "door-2": door(4, 1), "door-5": door(6, 0.9, { label: "Fire exit" }) };
    room.parts["wall-1"]!.parts = { "window-4": window_(1, 1), "vent": window_(3, 1) };
    const names = Object.fromEntries(roomShape(room).openings.map(o => [o.id, openingLabel(o)]));
    // door-2 and door-7 are the first and second door; a label is kept and not counted; an id of its own is its name
    expect(names).toEqual({ "door-2": "Door 1", "door-7": "Door 2", "door-5": "Fire exit", "window-1": "Window 1", "window-4": "Window 2", "vent": "vent" });
  });
});
