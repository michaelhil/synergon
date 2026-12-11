// The server fixes of step 5's polish round (work/component-library/step5/gate/rehearsal/REHEARSAL.md F1, F3, F5, F6, F8;
// designer/DESIGN-LOOK.md M6 and S6): each refusal says what is wrong and how far a value can go, a workstation can be
// discovered, a desk moved away from its seat says so, a plan that connects nothing says why, an undo after a restore says
// why there is nothing to undo, and a door or window placed by the server keeps its wall to the corners and the others.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, restoredRecord, RoomError, roomCommand, storedRecord, type RoomRecord } from "./room-model.ts";
import { ROOM_RULES } from "../shared/room-shape.ts";
import type { OpeningPart, RoomPart } from "../shared/scene.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "step5-polish-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const demo = () => newRoom("00000000-0000-4000-8000-0000000000d1", "D", library.catalog, "demo");
const empty = () => newRoom("00000000-0000-4000-8000-0000000000e1", "E", library.catalog, "empty");
const run = (r: RoomRecord, id: string, args: object = {}) => { const out = roomCommand(r, library.catalog, { id, args }); return { record: out.record, result: out.result as any }; };
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };
const openingsOn = (r: RoomRecord, wall: string) => Object.entries(((r.doc.parts.room as RoomPart).parts?.[wall]?.parts ?? {}) as Record<string, OpeningPart>)
  .map(([id, o]) => ({ id, from: o.at.pos[0], to: o.at.pos[0] + o.width, width: o.width })).sort((a, b) => a.from - b.from);

describe("F3: an opening's null where it has no rule", () => {
  test("width: null is refused with the field and the fields that take null, before the schema's words", () => {
    const e = refusal(() => run(demo(), "room.set", { openings: { "door-1": { width: null } } }));
    expect(e.message).toBe("door-1: width takes a number in metres; only height and sill take null (the rule's value).");
    expect(refusal(() => run(demo(), "room.set", { openings: { "door-1": { offset: null } } })).message).toStartWith("door-1: offset takes a number in metres;");
    // height and sill take null as before
    const set = run(demo(), "room.set", { openings: { "door-1": { height: 2.2 } } }).record;
    expect(run(set, "room.set", { openings: { "door-1": { height: null } } }).result.room).toBeDefined();
  });
});

describe("F5: a workstation named where a part is", () => {
  test("discover on a workstation lists its desk, seat and seated person, and its assets as parts", () => {
    const r = demo(), out = run(r, "discover", { part: "workstation-b" }).result;
    expect(out.workstation).toMatchObject({ id: "workstation-b", desk: "desk-b", seat: "chair-b" });
    expect(out.workstation.person?.id).toBeString();
    expect(out.workstation.placement).toMatchObject({ x: expect.any(Number), y: expect.any(Number), yaw: expect.any(Number) });
    expect(out.parts.map((p: { id: string }) => p.id).sort()).toEqual(["chair-b", "desk-b"]);
    // by its label too
    expect(run(r, "discover", { part: "Workstation A" }).result.workstation.id).toBe("workstation-a");
  });
  test("a command that needs an asset names the workstation's assets instead of 'no part matches'", () => {
    const e = refusal(() => run(demo(), "measure.distance", { from: { part: "workstation-a", member: "floor" }, to: { part: "desk-b", member: "floor" } }));
    expect([e.code, e.message]).toEqual(["workstation", "workstation-a is a workstation: name its desk-a or chair-a."]);
  });
  test("moving a desk alone away from its seat warns; moving the workstation, or a small turn, does not", () => {
    const r = demo(), desk = run(r, "discover", { part: "desk-b" }).result.parts[0].placement;
    const away = run(r, "parts.move", { part: "desk-b", x: desk.x + 1 }).result;
    expect(away.warnings).toHaveLength(1);
    expect(away.warnings[0]).toMatch(/^chair-b no longer stands at desk-b: .+ no longer sits at the desk\. Move workstation-b to move the desk and its seat together\.$/);
    expect(run(r, "parts.move", { part: "desk-b", yaw: desk.yaw + 2 }).result.warnings).toBeUndefined();
    const ws = run(r, "discover", { part: "workstation-b" }).result.workstation.placement;
    expect(run(r, "parts.move", { part: "workstation-b", x: ws.x + 1 }).result.warnings).toBeUndefined();
  });
});

describe("F6: layer.connect never connects nothing without a reason", () => {
  test("a device as to is refused with what the source lacks for it", () => {
    const e = refusal(() => run(demo(), "layer.connect", { from: "supervisor-desk", to: "wall-display" }));
    expect(e.code).toBe("incompatible");
    expect(e.message).toContain("supervisor-desk has no ");
    expect(e.message).toContain("video output");
  });
  test("every port left unconnected is listed with its reason", () => {
    const out = run(demo(), "layer.connect", { from: "supervisor-desk" }).result;
    expect(out.connected).toEqual([]);
    expect(out.skipped.length).toBeGreaterThan(0);
    for (const s of out.skipped) expect(s.why).toMatch(/^in use by W\d{3}/);
    expect(out.skipped.map((s: { port: string }) => s.port)).toContain("D_port_video");
  });
  test("an asset with no ports is refused", () => {
    const r = run(empty(), "workstation.add", { x: 4, y: 3 }), seat = r.result.parts[1].id;
    const e = refusal(() => run(r.record, "layer.connect", { from: seat }));
    expect([e.code, e.message]).toEqual(["no_ports", seat + " has no ports to connect."]);
  });
});

describe("F1: an adjustment beyond its travel says how far it can go", () => {
  test("lower and upper ends of a prismatic joint, from the current setting", () => {
    const r = demo(), j = run(r, "discover", { part: "station-a", query: "J_mon_height" }).result.parts[0].joints.find((x: { id: string }) => x.id === "J_mon_height");
    const below = refusal(() => run(r, "pose.set", { part: "station-a", member: "J_mon_height", value: j.lower - 0.01 }));
    const cm = ((j.value - j.lower) * 100).toFixed(1), m = (n: number) => String(n).replace(/^-/, "−");
    expect(below.message).toBe("J_mon_height: " + (j.lower - 0.01) + " is beyond its travel. The lowest setting is " + m(j.lower) + " m, " + cm + " cm below the current one.");
    expect(below.hint).toContain("ask before using the end of travel");
    const above = refusal(() => run(r, "pose.set", { part: "station-a", member: "J_mon_height", value: j.upper + 0.5 }));
    expect(above.message).toEndWith("The highest setting is " + m(j.upper) + " m, " + ((j.upper - j.value) * 100).toFixed(1) + " cm above the current one.");
  });
  test("a revolute joint in degrees, the same rule", () => {
    const r = demo(), joints = run(r, "discover", { part: "station-a", query: "J_" }).result.parts[0].joints as { id: string; type: string; locked?: boolean; lower: number; upper: number; value: number }[];
    const j = joints.find(x => x.type === "revolute" && !x.locked && typeof x.value === "number")!;
    const e = refusal(() => run(r, "pose.set", { part: "station-a", member: j.id, value: j.upper + 0.2 }));
    expect(e.message).toContain("The highest setting is " + (j.upper * 180 / Math.PI).toFixed(1).replace(/^-/, "−") + "° (");
    expect(e.message).toEndWith(((j.upper - j.value) * 180 / Math.PI).toFixed(1) + "° above the current one.");
  });
});

describe("F8: undo after a restore, an undo of an undo, and nothing left", () => {
  test("a restored record's undo says since which restore; the entry survives storing and is never offered", () => {
    const base = demo(), doc = { ...base.doc, version: 7 };
    const r = restoredRecord(doc, { id: "v-1", name: "Option B", at: "2026-12-11T09:30:12.000Z" });
    const e = refusal(() => run(r, "undo"));
    expect([e.code, e.message]).toEqual(["undo_unavailable", "Nothing to undo since the restore of version Option B at 2026-12-11 09:30 UTC."]);
    expect(run(r, "history.list").result.restored).toMatchObject({ version: 7, name: "Option B" });
    const again = parseRoom(storedRecord(r).text, library.catalog.editions);
    expect(refusal(() => run(again, "undo")).message).toStartWith("Nothing to undo since the restore of version Option B");
    // an edit after the restore is undone as usual, then the restore is the limit again
    const moved = run(again, "lighting.set", { ceiling: { on: false } }).record, undone = run(moved, "undo").record;
    expect(refusal(() => run(undone, "undo")).message).toStartWith("Nothing to undo since the restore");
  });
  test("undoing an undo says there is no redo; nothing left says so", () => {
    const r = run(empty(), "lighting.set", { ceiling: { on: false } }).record, u = run(r, "undo").record;
    const e = refusal(() => run(u, "undo", { version: u.doc.version }));
    expect(e.message).toBe("Version " + u.doc.version + " is an undo (of version " + r.doc.version + "): an undo cannot be undone.");
    expect(e.hint).toContain("There is no redo");
    expect(refusal(() => run(u, "undo")).message).toBe("Nothing to undo: no edit in the kept history is left to undo.");
  });
});

describe("M6: a door or window the server places keeps its wall", () => {
  test("Add door on the west wall: centred in the longest stretch, the return kept to corners and doors, then refused by name", () => {
    let r = empty();
    const keep = ROOM_RULES.opening_return, made: string[] = [];
    for (let k = 2; k < 12; k++) {
      let out;
      try { out = run(r, "room.set", { openings: { ["door-" + k]: { kind: "door", wall: "wall-3" } } }); } catch (e) {
        if (!(e instanceof RoomError)) throw e;
        expect(e.message).toStartWith("No room for another door on the west wall: it needs " + (ROOM_RULES.door_min_width + 2 * keep).toFixed(2) + " m of free wall");
        break;
      }
      r = out.record; made.push("door-" + k);
    }
    expect(made.length).toBeGreaterThan(1);
    const on = openingsOn(r, "wall-3"), length = 6;
    expect(on[0]!.from).toBeGreaterThanOrEqual(keep - 1e-9);
    expect(on.at(-1)!.to).toBeLessThanOrEqual(length - keep + 1e-9);
    for (let k = 1; k < on.length; k++) expect(on[k]!.from - on[k - 1]!.to).toBeGreaterThanOrEqual(keep - 1e-9);
    for (const o of on) expect(o.width).toBeGreaterThanOrEqual(ROOM_RULES.door_min_width - 1e-9);
  });
  test("a narrower stretch narrows the door down to its least width; a given offset is kept as given", () => {
    const r = run(empty(), "room.set", { openings: { "door-1": { offset: 1.6, width: 5.1 } } }).record;   // 1.6 to 6.7 on the 8 m wall: 1.0 m of usable wall west of it, 0.7 m east
    const placed = run(r, "room.set", { openings: { "door-2": { kind: "door", wall: "wall-0" } } }).record;
    const d2 = openingsOn(placed, "wall-0").find(o => o.id === "door-2")!;
    expect(d2.width).toBeCloseTo(1.6 - 2 * ROOM_RULES.opening_return, 9);
    expect(d2.from).toBeCloseTo(ROOM_RULES.opening_return, 9);
    const given = run(empty(), "room.set", { openings: { "door-2": { kind: "door", wall: "wall-3", offset: 0, width: 0.6 } } }).record;
    expect(openingsOn(given, "wall-3")).toEqual([{ id: "door-2", from: 0, to: 0.6, width: 0.6 }]);
  });
});

describe("S6: doorway clearance names the door", () => {
  test("with two doors, the answer and each entry give the door's id, name and wall", () => {
    const r = run(demo(), "room.set", { openings: { "door-2": { kind: "door", wall: "wall-2" } } }).record;
    const out = run(r, "measure.clearance", { part: "station-b" }).result;
    const named = (out.doors as { door: string; name: string; wall: string }[]).map(d => [d.door, d.name, d.wall]);
    expect(named).toEqual([["door-1", "Door 1", "south wall"], ["door-2", "Door 2", "east wall"]]);
    expect([out.door, out.name, out.wall]).toEqual(named.find(([id]) => id === out.door)!);
  });
});
