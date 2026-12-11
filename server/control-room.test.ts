// The demo (newRoom "demo"): a control room laid out by the supervisor's clock in a room whose outline is not a
// rectangle; and room.set for outlines, on the real library.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, storedRecord, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";
import { packageScene } from "./project-package.ts";
import { createViewingCheck } from "./assess.ts";
import { freePlace } from "./room-place.ts";
import { bindScene } from "../shared/assessment.ts";
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom, roomWalls } from "../shared/room-shape.ts";
import type { RoomCatalog, AssetPlace } from "../shared/room.ts";
import { deskOf, sitAround } from "../shared/room-sit.ts";
import { doorOf, windowOf } from "../shared/scene-view.ts";
import type { AssetPart, WorkstationPart } from "../shared/scene.ts";

// a build folder inside a folder of the test's own: the library keeps earlier editions in library-archive/ beside the build folder,
// which was the Mac's temp folder itself here, shared by every checkout (56 editions, 845 MB on 2026-12-02; T-01)
const dir = mkdtempSync(join(tmpdir(), "control-room-"));
let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const view = (record: RoomRecord) => viewOf(record, catalog);
const demo = () => newRoom("00000000-0000-4000-8000-0000000000d1", "Control room", catalog, "demo");
function run(record: RoomRecord, id: string, args: object = {}) {
  const r = roomCommand(record, catalog, { id, args });
  return { record: r.record, result: r.result as any };
}
const refused = (record: RoomRecord, id: string, args: object) => { try { roomCommand(record, catalog, { id, args }); } catch (e) { if (e instanceof RoomError) return e.code + ": " + e.message; throw e; } return "accepted"; };
const release = (i: AssetPlace) => catalog.releases.find(r => r.id === i.release)!;
const corners = (i: AssetPlace) => footprint(i, release(i)).vertices;
const centre = (i: AssetPlace) => { const v = corners(i); return [v.reduce((s, p) => s + p[0], 0) / 4, v.reduce((s, p) => s + p[1], 0) / 4] as [number, number]; };
/** the hour of the clock a point stands at, seen from the supervisor desk facing north (12 o'clock) */
const hour = (from: [number, number], to: [number, number]) => ((Math.atan2(to[0] - from[0], to[1] - from[1]) * 6 / Math.PI) + 12) % 12;

describe("the demo: a control room", () => {
  test("eight walls, a double door in the middle of the rear wall, no window; it stores, parses and transfers", () => {
    const record = demo(), v = view(record), room = v.room;
    expect([room.width, room.depth, room.height]).toEqual([13.2, 12.2, 4]);
    expect(room.outline).toHaveLength(8);
    expect(roomWalls(room).map(w => w.name)).toEqual(["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]);
    const door = doorOf(v)!;
    expect(door.wall.name).toBe("south");
    expect((door.a[0] + door.b[0]) / 2).toBeCloseTo(room.width / 2, 9);
    expect(door.b[0] - door.a[0]).toBeCloseTo(2.4, 9);
    expect(windowOf(v)).toBeUndefined();
    expect(view(parseRoom(storedRecord(demo()).text, catalog.editions)).room).toEqual(room);
    // a project carries its scenes of parts as they are stored (project-package.ts packageScene reads them)
    const carried = packageScene(JSON.parse(JSON.stringify(record.doc)));
    expect(carried.parts.room).toEqual(record.doc.parts.room);
    expect(viewOf({ doc: carried }, catalog).room).toEqual(room);
    expect(carried).toEqual(record.doc);
  });
  test("everything stands where the owner's clock puts it", () => {
    const v = view(demo()), at = (id: string) => v.byId.get(id)!;
    expect(v.assets.filter(i => !release(i).layer).map(i => i.id)).toEqual(
      ["station-a", "station-b", "display-a", "wall-display", "desk-a", "chair-a", "desk-b", "chair-b", "supervisor-desk", "chair-s"]);
    // each desk and its chair are one workstation, the desk at its origin (DESIGN-v6 section 1)
    const { doc } = demo(), ws = (id: string) => doc.parts[id] as WorkstationPart;
    expect(Object.keys(doc.parts).filter(k => k.startsWith("workstation-"))).toEqual(["workstation-a", "workstation-b", "workstation-s"]);
    expect([["workstation-a", "desk-a", "chair-a"], ["workstation-b", "desk-b", "chair-b"], ["workstation-s", "supervisor-desk", "chair-s"]].map(([w, d, c]) =>
      [Object.keys(ws(w!).parts), (ws(w!).parts[d!] as AssetPart).at.pos, ws(w!).at.pos[0] === at(d!).x && ws(w!).at.turn === at(d!).yaw])).toEqual([
      [["desk-a", "chair-a"], [0, 0, 0], true], [["desk-b", "chair-b"], [0, 0, 0], true], [["supervisor-desk", "chair-s"], [0, 0, 0], true]]);
    expect(release(at("wall-display")).asset).toBe("video-wall");
    expect(release(at("supervisor-desk")).kind).toBe("desk");
    expect(release(at("chair-a")).kind).toBe("furniture");
    const supervisor = centre(at("supervisor-desk"));
    expect(supervisor[0]).toBeCloseTo(v.room.width / 2, 1);
    expect(hour(supervisor, centre(at("wall-display")))).toBeCloseTo(0, 1);
    expect(hour(supervisor, centre(at("desk-a")))).toBeCloseTo(10, 1);
    expect(hour(supervisor, centre(at("desk-b")))).toBeCloseTo(2, 1);
    const a = centre(at("station-a")), b = centre(at("station-b"));
    expect(hour(supervisor, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])).toBeCloseTo(4, 1);
    for (const rig of ["station-a", "station-b"]) expect(at(rig).yaw).toBe(90);            // facing forward
    const door = doorOf(v)!;
    expect(hour(supervisor, [(door.a[0] + door.b[0]) / 2, 0])).toBeCloseTo(6, 1);
    // the wall display's back is on the head wall, and it is the widest thing in the room
    const wall = corners(at("wall-display"));
    expect(Math.max(...wall.map(p => p[1]))).toBeCloseTo(v.room.depth, 3);
    expect(Math.max(...wall.map(p => p[0])) - Math.min(...wall.map(p => p[0]))).toBeGreaterThan(7.2);
  });
  test("every asset stands inside the walls, and no two pieces of furniture share floor", () => {
    const v = view(demo()), furniture = v.assets.filter(i => !release(i).layer);
    for (const i of v.assets) for (const [x, y] of corners(i)) expect([i.id, insideRoom(v.room, x, y, 0.005)]).toEqual([i.id, true]);
    // separating axes of two rotated rectangles
    const apart = (p: [number, number][], q: [number, number][]) => [p, q].some(poly => poly.some((v, k) => {
      const w = poly[(k + 1) % 4]!, n = [w[1] - v[1], v[0] - w[0]], on = (s: [number, number][]) => s.map(c => c[0] * n[0]! + c[1] * n[1]!);
      return Math.max(...on(p)) <= Math.min(...on(q)) + 1e-9 || Math.max(...on(q)) <= Math.min(...on(p)) + 1e-9;
    }));
    // a task chair with its person seated at work stands at its desk, its base under the worktop: those three pairs share
    // floor on purpose, and each chair stands at that desk by the rule the seated person's hands go by (shared/room-sit.ts)
    const at: Record<string, string> = { "chair-a": "desk-a", "chair-b": "desk-b", "chair-s": "supervisor-desk" };
    for (const [k, i] of furniture.entries()) for (const j of furniture.slice(k + 1)) expect([i.id, j.id, apart(corners(i), corners(j))]).toEqual([i.id, j.id, at[j.id] !== i.id && at[i.id] !== j.id]);
    for (const [chair, desk] of Object.entries(at)) expect([chair, deskOf(v.assets, { asset: i => catalog.asset!(i) }, v.byId.get(chair)!)?.id]).toEqual([chair, desk]);
  });
  test("seven people: two seated in the rigs, the supervisor and an operator at each operator desk seated in task chairs, two standing at the wall display", () => {
    const v = view(demo());
    expect(v.people.map(p => [p.id, p.seat ?? "standing", p.state.posture])).toEqual([["operator-a", "station-a", "operating"], ["operator-b", "station-b", "operating"],
      // the seated in the tree's order of their seats (step 5), then the standing
      ["operator-d", "chair-a", "seated"], ["operator-c", "chair-b", "seated"], ["supervisor", "chair-s", "seated"], ["standing-1", "standing", "standing"], ["standing-2", "standing", "standing"]]);
    for (const p of v.people) if (p.stand) expect([p.id, insideRoom(v.room, p.stand.x, p.stand.y)]).toEqual([p.id, true]);
    // a person on a chair is drawn and measured from a station's person packages; the chair's release carries none
    const station = v.byId.get("station-a")!.release;
    for (const p of v.people) if (p.sit) expect([p.id, p.sit.release, release(v.byId.get(p.seat!)!).people]).toEqual([p.id, station, undefined]);
    expect(v.people.find(p => p.id === "supervisor")!.sit!.aims).toEqual({ look: { part: "wall-display", member: "S_screen" } });
    expect(v.people.find(p => p.id === "operator-d")!.sit!.aims).toEqual({ look: { part: "desk-a", member: "S_big_screen_R" }, left_hand: { mode: "lap" } });
    expect(v.people.find(p => p.id === "operator-c")!.sit!.aims).toBeUndefined();
    // the supervisor desk is at a seated height; each chair is set for its person
    const pose = (id: string, joint: string) => v.byId.get(id)!.pose[joint] as number;
    expect(pose("supervisor-desk", "J_desk_height")).toBeLessThan(0.1);
    expect([pose("chair-s", "J_seat_height"), pose("chair-a", "J_seat_height"), pose("chair-b", "J_seat_height")]).toEqual([0.5, 0.48, 0.43]);
    // every person can be measured against the wall display
    for (const p of v.people) expect(run(demo(), "person.measure", { person: p.id, to: { part: "wall-display", member: "S_screen" } }).result.metres).toBeGreaterThan(3);
    expect(run(demo(), "person.measure", { person: "supervisor", to: { part: "wall-display", member: "S_screen" } }).result.metres).toBeCloseTo(7.6, 1);
  });
  test("the three people on chairs sit as the chair binding reports: hands at the keyboard, forearms on the worktop, feet on the floor, nothing to say", () => {
    const v = view(demo()), src = { asset: (i: AssetPlace) => catalog.asset!(i) };
    for (const [id, desk, eyeUp] of [["supervisor", "supervisor-desk", 1.33], ["operator-c", "desk-b", 1.17], ["operator-d", "desk-a", 1.27]] as const) {
      const p = v.people.find(q => q.id === id)!, chair = v.byId.get(p.seat!)!;
      const around = sitAround(v.assets, src, chair, p.sit!.aims), r = catalog.chairSeat!(chair, p.sit!.release, p.state, around).report as any;
      expect([id, r.notes]).toEqual([id, []]);
      expect([id, r.contact.desk, r.hands.left.on, r.hands.right.on]).toEqual([id, desk, id === "operator-d" ? "lap" : desk + "/D_keyboard", desk + "/D_keyboard"]);
      for (const side of ["left", "right"]) {
        expect([id, side, r.hands[side].out_of_reach_mm]).toEqual([id, side, 0]);
        if (r.hands[side].on === "lap") { expect(r.hands.over_desk[side]).toBeUndefined(); expect(r.hands[side].hand_error_mm).toBeLessThan(40); }
        else { expect(r.hands[side].hand_error_mm).toBeLessThan(1); expect(r.hands.over_desk[side].forearm_underside_above_worktop_mm).toBeGreaterThanOrEqual(8); }     // [chair_binding.desk] forearm_clear
        expect(r.feet.leg_short_of_floor_mm[side]).toBe(0);
        expect(r.feet.foot_error_mm[side]).toBeLessThan(1);
      }
      // survey-true: the eye is the survey sitting eye height less the cushion's compression above the cushion
      // (a head nodding toward a screen below the eyes lowers them by up to 25 mm; the supervisor looks level)
      expect(Math.abs(r.eye.eye_above_cushion_m - r.eye.survey_less_compression_m)).toBeLessThan(id === "supervisor" ? 0.005 : 0.03);
      expect(r.eye.eye_above_floor_m).toBeCloseTo(eyeUp, 1);
      expect(r.seat.crease_minus_front_mm).toBeGreaterThan(0);                                             // the cushion's front edge short of the knee crease
      expect(r.gaze.at).toBe(id === "supervisor" ? "wall-display/S_screen" : id === "operator-d" ? "desk-a/S_big_screen_R" : desk + "/S_small_screen_2");
    }
  });
  test("cabled: a spine and two branches of trays, every device fed, every installed cable told its trays", () => {
    const list = run(demo(), "layer.list").result;
    expect(list.trays.map((p: any) => [p.id, p.label])).toEqual([["T1", "Data tray"], ["T2", "Power tray"], ["T3", "Data tray, north branch"], ["T4", "Power tray, north branch"],
      ["T5", "Data tray, south branch"], ["T6", "Power tray, south branch"]]);
    for (const p of list.trays) expect(p.fill).toBeLessThan(p.limit);
    for (const device of ["station-a", "station-b", "desk-a", "desk-b", "supervisor-desk", "display-a", "wall-display"])
      expect([device, list.connections.some((c: any) => c.b.part === device && c.system === "power")]).toEqual([device, true]);
    for (const c of list.connections) if (c.install === "fixed") expect([c.id, ["T1", "T2"].includes(c.via[0])]).toEqual([c.id, true]);
    const video = list.connections.find((c: any) => c.b.part === "wall-display" && c.system === "video");
    expect([video.carrier, video.via]).toEqual(["video-hdbaset", ["T1", "T3"]]);
  });
  test("the viewing check answers for five seats: the rigs' own monitors, the desks' screens for the chairs standing at them, and the two placed displays", () => {
    const reply = createViewingCheck()(view(demo()), catalog, { id: "assessment.check", args: {} }) as any;
    expect(new Set(reply.findings.map((f: any) => f.key.subject.eye))).toEqual(new Set(["station-a", "station-b", "chair-a", "chair-b", "chair-s"]));
    expect(reply.counts).toMatchObject({ seats: 5, findings: 32 });
    const targets = new Set(reply.findings.map((f: any) => f.key.subject.target));
    for (const t of ["station-a/S_mon_screen", "station-b/S_mon_screen", "wall-display/S_screen", "display-a/S_screen", "desk-a/S_big_screen_L", "desk-b/S_big_screen_L"]) expect([t, targets.has(t)]).toEqual([t, true]);
    // a chair's own display is the main screen of the desk it stands at; the supervisor desk's display faces up and is a panel
    const own = (eye: string) => [...new Set(reply.findings.filter((f: any) => f.key.subject.eye === eye && !/^(wall-display|display-a)\//.test(f.key.subject.target)).map((f: any) => f.key.subject.target))];
    expect([own("chair-a"), own("chair-b"), own("chair-s")]).toEqual([["desk-a/S_big_screen_L"], ["desk-b/S_big_screen_L"], []]);
    // the seated supervisor is a viewer of the wall display: 7.5 m from a display 7.2 m wide, on its centre line
    const wall = reply.findings.filter((f: any) => f.key.subject.eye === "chair-s" && f.key.subject.target === "wall-display/S_screen");
    expect(wall.length).toBeGreaterThanOrEqual(2);
    expect(wall.map((f: any) => f.word)).toEqual(wall.map(() => "no checked eye outside"));
    // the wall display is 7.2 m wide and every seat is at least 6.9 m from it: no nearer than half its larger dimension
    const ratio = reply.findings.filter((f: any) => f.key.check === "nureg0700r4.12.1.1.3.1-2" && f.key.subject.target === "wall-display/S_screen");
    expect(ratio.map((f: any) => f.word)).toEqual(Array(5).fill("no checked eye outside"));
    // the desks no chair stands at are still listed as not assessed; these three have viewers
    expect(reply.notAssessed.some((n: any) => /^Desks without a seat/.test(n.what))).toBe(false);
  });
  test("a person is seated in a task chair by command, aims at the scene from it, stands up and sits down again; a chair is not a station", () => {
    let record = demo();
    const call = (id: string, args: object) => { const r = run(record, id, args); record = r.record; return r.result; };
    // the chairs are seats without person packages; a new person takes its packages from a station of the scene
    expect(refused(record, "person.add", { seat: "chair-a" })).toMatch(/occupied: Operator D already sits/);
    call("person.remove", { person: "operator-d" });
    const added = call("person.add", { seat: "chair-a" }).person;
    expect([added.seat, added.state.posture, added.label, added.sit.release, added.state.glasses, added.state.headset]).toEqual(["chair-a", "seated", "Seated person", view(record).byId.get("station-a")!.release, false, false]);
    expect(call("person.options", { person: added.id }).postures).toEqual(["seated"]);
    expect(call("person.options", { seat: "chair-s" }).postures).toEqual(["seated"]);
    expect(refused(record, "person.options", { seat: "desk-a" })).toMatch(/has no seat for a person/);
    // aims: the gaze at a member of another part or at a person; a hand on the armrest, in the lap, on or toward a member
    const aimed = call("person.set", { person: added.id, aims: { look: { person: "supervisor" }, left_hand: { mode: "lap" }, right_hand: { mode: "point", target: { part: "desk-a", member: "S_small_screen_2" } } } }).person;
    expect(aimed.sit.aims).toEqual({ look: { person: "supervisor" }, left_hand: { mode: "lap" }, right_hand: { mode: "point", target: { part: "desk-a", member: "S_small_screen_2" } } });
    expect(aimed.state.aims).toBeUndefined();
    expect(call("person.set", { person: added.id, aims: { left_hand: { mode: "armrest" }, right_hand: null, look: { part: "wall-display", member: "S_screen" } } }).person.sit.aims)
      .toEqual({ look: { part: "wall-display", member: "S_screen" }, left_hand: { mode: "armrest" } });
    expect(refused(record, "person.set", { person: added.id, aims: { left_foot: { mode: "floor" } } })).toMatch(/feet on the floor/);
    expect(refused(record, "person.set", { person: added.id, aims: { left_hand: { mode: "touch", target: "S_mon_screen" } } })).toMatch(/\{"part", "member"\}/);
    expect(refused(record, "person.set", { person: added.id, aims: { look: { person: added.id } } })).toMatch(/itself/);
    expect(refused(record, "person.set", { person: added.id, posture: "operating" })).toMatch(/posture seated/);
    expect(refused(record, "person.set", { person: "operator-a", posture: "seated" })).toMatch(/chair's/);
    // the eye follows the chair's own adjustments
    const eye = () => run(record, "person.measure", { person: added.id, to: { part: "wall-display", member: "S_screen" } }).result.from.point as number[];
    const before = eye();
    call("pose.set", { part: "chair-a", member: "J_seat_height", value: 0.52, allowAssumed: true });
    expect(eye()[2] - before[2]).toBeCloseTo(0.04, 3);
    // standing up beside the chair, and sitting down in another: the aims start afresh, the packages' release stays
    const up = call("person.set", { person: added.id, stand: {} }).person;
    expect([up.seat, up.sit, up.state.posture, typeof up.stand.x]).toEqual([undefined, undefined, "standing", "number"]);
    call("person.remove", { person: "operator-c" });
    const down = call("person.set", { person: added.id, seat: "chair-b" }).person;
    expect([down.seat, down.sit, down.stand, down.state.posture]).toEqual(["chair-b", { release: added.sit.release }, undefined, "seated"]);
    // from a chair into a rig: the operating posture, no chair aims; and undo brings the chair back
    call("person.remove", { person: "operator-b" });
    const rig = call("person.set", { person: added.id, seat: "station-b" }).person;
    expect([rig.seat, rig.sit, rig.state.posture]).toEqual(["station-b", undefined, "operating"]);
    expect(call("undo", {}).scene?.people ?? view(record).people).toBeDefined();
    expect(view(record).people.find(p => p.id === added.id)).toMatchObject({ seat: "chair-b", sit: { release: added.sit.release } });
    // a chair goes with the person on it, named in the reply, and one undo brings both back (step 5); a chair moved away from
    // its desk leaves the hands on the armrests
    const occupant = view(record).people.find(q => q.seat === "chair-b")!;
    expect(run(record, "parts.remove", { part: "chair-b" }).result.people).toEqual([{ id: occupant.id, label: occupant.label }]);
    call("parts.move", { part: "chair-b", x: 9.0, y: 4.2 });
    const moved = view(record), p = moved.people.find(q => q.id === added.id)!, chair = moved.byId.get("chair-b")!;
    const r = catalog.chairSeat!(chair, p.sit!.release, p.state, sitAround(moved.assets, { asset: i => catalog.asset!(i) }, chair, p.sit!.aims)).report as any;
    expect([r.contact.desk, r.hands.left.on, r.hands.right.on, r.gaze.at]).toEqual([null, "D_armrest_L", "D_armrest_R", "straight ahead"]);
    // the scene stores, parses and transfers with its people on chairs
    // (in the room's order: seats in the tree's order, then the standing; step 5's declared difference)
    const byId = (people: typeof moved.people) => [...people].sort((x, y) => x.id < y.id ? -1 : 1);
    expect(byId(view(parseRoom(storedRecord(record).text, catalog.editions)).people)).toEqual(byId(view(record).people));
    const carried = packageScene(structuredClone(record.doc));
    expect(viewOf({ doc: carried }, catalog).people).toEqual(view(record).people);
    expect(carried).toEqual(record.doc);
  });
  test("the small room is still there as a template of its own", () => {
    const v = view(newRoom("00000000-0000-4000-8000-0000000000d2", "Small", catalog, "small")), w = windowOf(v)!;
    // the window: its id, its wall (2, the north wall), its offset along that wall from the wall's first corner, its width
    expect([v.room.width, v.room.depth, v.room.outline, [w.id, w.wall.index, w.from, w.width]]).toEqual([8, 6, undefined, ["window-1", 2, 5.35, 2]]);
    expect(v.people).toHaveLength(4);
  });
});

describe("room.set with an outline", () => {
  test("a wider box scales the outline; the door keeps its place, its centre on the wall's new line", () => {
    const wider = view(run(demo(), "room.set", { width: 26.4 }).record), d = doorOf(wider)!;
    expect(wider.room.outline![1]).toEqual([23.4, 0]);
    // the rear wall's first corner moved from x 1.5 to 3: the door's centre (x 6.6) stays, its offset is measured again
    expect([d.id, d.wall.index, d.from, d.width]).toEqual(["door-1", 0, 2.4, 2.4]);
    expect(refused(demo(), "room.set", { width: 6 })).toMatch(/invalid_args.*(does not fit wall-0|outside the room)/);
  });
  test("an outline alone brings its own box; null returns to the rectangle; a window can be given and removed", () => {
    const empty = newRoom("00000000-0000-4000-8000-0000000000d3", "Empty", catalog);
    // another number of walls names every opening's wall in the same change
    expect(refused(empty, "room.set", { outline: [[0, 0], [9, 0], [9, 4], [5, 4], [5, 7], [0, 7]], openings: { "window-1": null } })).toMatch(/door-1/);
    const l = run(empty, "room.set", { outline: [[0, 0], [9, 0], [9, 4], [5, 4], [5, 7], [0, 7]], openings: { "door-1": { wall: "wall-0" }, "window-1": null } }).record;
    const vl = view(l);
    expect([vl.room.width, vl.room.depth, windowOf(vl)]).toEqual([9, 7, undefined]);
    const back = view(run(l, "room.set", { outline: null, openings: { "door-1": { wall: "wall-0" }, "window-1": { kind: "window", wall: "wall-2", offset: 6, width: 2 } } }).record), w = windowOf(back)!;
    expect([back.room.outline, back.room.width, back.room.depth, [w.id, w.wall.index, w.from, w.width]]).toEqual([undefined, 9, 7, ["window-1", 2, 6, 2]]);
    // the L's walls in its order: south, east, north (the east part), east again (the step), north, west
    const onWall = view(run(l, "room.set", { openings: { "door-1": { wall: "wall-4", offset: 1, width: 1.2 }, "window-1": { kind: "window", wall: "wall-1", offset: 1, width: 1.5 } } }).record);
    expect([doorOf(onWall)!.wall.name, doorOf(onWall)!.a]).toEqual(["north", [4, 7]]);
    expect(windowOf(onWall)!.wall.name).toBe("east");
    expect(view(run(l, "undo").record).room).toEqual(view(empty).room);
  });
  test("what cannot be a room is refused with the reason", () => {
    const empty = newRoom("00000000-0000-4000-8000-0000000000d4", "Empty", catalog);
    expect(refused(empty, "room.set", { outline: [[0, 0], [0, 7], [9, 7], [9, 0]] })).toMatch(/counter-clockwise/);
    expect(refused(empty, "room.set", { outline: [[1, 0], [9, 0], [9, 7], [1, 7]] })).toMatch(/span the room's box/);
    expect(refused(empty, "room.set", { outline: [[0, 0], [9, 0], [9, 7], [0, 7]], openings: { "door-1": { wall: "wall-7", offset: 0, width: 1 } } })).toMatch(/wall-7/);
    expect(refused(empty, "room.set", { openings: { "door-1": { offset: 1, width: 1.2 }, "window-1": { wall: "wall-0", offset: 1.5, width: 2 } } })).toMatch(/overlap/);
    // a person left outside a new outline
    expect(refused(demo(), "room.set", { outline: [[0, 0], [13.2, 0], [13.2, 12.2], [6, 12.2], [6, 6], [0, 6]], openings: { "door-1": { wall: "wall-0" } } })).toMatch(/outside the room/);
  });
});

describe("several doors and windows (piece F)", () => {
  // the empty room (8 × 6 m): door-1 on the south wall from 1 to 2.2 m, window-1 on the north wall; a second door on the
  // east wall (wall-1, y 4 to 5) and a second window on the west wall (wall-3)
  const twoDoors = () => run(newRoom("00000000-0000-4000-8000-0000000000f1", "Two doors", catalog), "room.set", { openings: {
    "door-2": { kind: "door", wall: "wall-1", offset: 4, width: 1 }, "window-2": { kind: "window", wall: "wall-3", offset: 2, width: 1.5 } } }).record;
  test("a room holds any number of doors and windows; each is read in walk order, and the last door still refuses to go", () => {
    const r = twoDoors(), v = view(r);
    expect(v.openings.map(o => [o.id, o.kind, o.wall.id])).toEqual([["door-1", "door", "wall-0"], ["door-2", "door", "wall-1"], ["window-1", "window", "wall-2"], ["window-2", "window", "wall-3"]]);
    const one = run(r, "room.set", { openings: { "door-1": null } }).record;
    expect(refused(one, "room.set", { openings: { "door-2": null } })).toMatch(/at least one door/);
    expect(view(run(r, "undo").record).openings.map(o => o.id)).toEqual(["door-1", "window-1"]);
  });
  test("measure.clearance: to a named door, or to every door with the nearest door's answer, door naming it and doors listing each", () => {
    let r = twoDoors();
    const desk = catalog.releases.find(x => x.asset === "operator-desk" && !x.retained)!;
    r = run(r, "parts.add", { part: "desk", release: desk.id, x: 6.5, y: 4.5, yaw: 0 }).record;
    const all = run(r, "measure.clearance", { part: "desk" }).result;
    expect(all.door).toBe("door-2");
    expect(all.doors.map((d: any) => d.door)).toEqual(["door-1", "door-2"]);
    expect(all.metres).toBe(Math.min(...all.doors.map((d: any) => d.metres)));
    expect(all.opening.edges.every((e: string) => /^(door-2\/|desk\/)/.test(e))).toBe(true);
    const first = run(r, "measure.clearance", { part: "desk", door: "door-1" }).result;
    expect([first.door, first.doors, first.metres]).toEqual(["door-1", undefined, all.doors[0].metres]);
    expect(first.edges[0]).toBe("door-1/threshold");
    expect(refused(r, "measure.clearance", { part: "desk", door: "window-1" })).toMatch(/unknown_door: The room has no door window-1; its doors are door-1, door-2/);
  });
  test("auto-placement keeps clear of every door's approach; a wall display avoids every opening", () => {
    const r = twoDoors(), v = view(r), desk = catalog.releases.find(x => x.asset === "operator-desk" && !x.retained)!;
    // a desk asked for at the second door's height on the east wall goes elsewhere along that line
    const spot = freePlace(v, catalog, desk, { y: 4.5 })!, shape = footprint({ id: "d", label: "", release: desk.id, ...spot, pose: {} }, desk).vertices;
    expect(shape.some(([x, y]) => x > 8 - 0.9 && y > 4 && y < 5)).toBe(false);
    const wall = catalog.releases.find(x => x.asset === "wall-display" && !x.retained)!, hung = freePlace(v, catalog, wall, {})!;
    const placed = footprint({ id: "w", label: "", release: wall.id, ...hung, pose: {} }, wall).vertices;
    for (const o of v.openings) {
      const along = placed.map(([x, y]) => (x - o.wall.a[0]) * o.wall.along[0] + (y - o.wall.a[1]) * o.wall.along[1]);
      const off = placed.map(([x, y]) => (x - o.wall.a[0]) * o.wall.inward[0] + (y - o.wall.a[1]) * o.wall.inward[1]);
      if (Math.min(...off) < 0.05) expect(Math.min(...along) >= o.to || Math.max(...along) <= o.from).toBe(true);
    }
  });
  test("the assessment binds each door's threshold; design has one decision per opening, by its id", () => {
    const r = twoDoors(), v = view(r);
    const doors = bindScene(v, catalog).filter(b => b.measure === "door-opening");
    expect(doors).toEqual([{ id: "door/door-1", measure: "door-opening", roles: { threshold: { part: "door-1", member: "threshold" } } },
      { id: "door/door-2", measure: "door-opening", roles: { threshold: { part: "door-2", member: "threshold" } } }]);
    const room = run(r, "design.list", { part: "room" }).result.objects.at(-1);
    expect(room.decisions.map((d: any) => [d.id, d.label])).toEqual([["floor", "Floor"], ["ceiling", "Ceiling height"], ["door-1", "Door 1"], ["door-2", "Door 2"], ["window-1", "Window 1"], ["window-2", "Window 2"]]);
    expect(room.decisions.find((d: any) => d.id === "door-2").value).toBe("1.00 m wide, east wall, 1.00 m from its left end (seen from inside)");
  });
});
