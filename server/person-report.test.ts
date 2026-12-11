// person.report of a scene (shared/person-report.ts): what people see, reach and have room for at a station, in a task chair and
// standing. The station's figures are the ones the single-station product gave for the same person at the same adjustments.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RoomCatalog } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";

let dir = "", catalog: RoomCatalog;
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), "person-report-")); catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const ID = "00000000-0000-4000-8000-0000000000e1";
function scene(template: "demo" | "empty" = "empty") {
  let record: RoomRecord = newRoom(ID, "Report", catalog, template);
  return { call(id: string, args: object = {}) { const r = roomCommand(record, catalog, { id, args }); record = r.record; return r.result as any; }, get record() { return record; } };
}
/** One station with a person in it, at the given joint values (metres, radians). */
function station(preset: string, joints: Record<string, number> = {}) {
  const s = scene();
  s.call("parts.add", { release: catalog.releases.find(r => r.asset === "rig-b")!.id, part: "rig", label: "Rig" });
  if (Object.keys(joints).length) s.call("pose.apply", { part: "rig", values: joints, allowAssumed: true });
  s.call("person.add", { person: "op", label: "Operator", seat: "rig", preset });
  return s;
}
/** The figures a person reads first, as short as they can be compared. */
const figures = (n: any) => { const c = n.clearance; return { eye: n.eye.midpoint_m, monitor: n.sight.main_monitor.distance_m, reach: [n.reach.left_grip.share_of_arm, n.reach.right_grip.share_of_arm],
  thighs: [c.thigh_to_grip_mounts_mm.left.joystick_base.clearance_mm, c.thigh_to_grip_mounts_mm.right.joystick_lever.clearance_mm], knee: [c.knee_crease_to_seat_front_mm.solved_body, c.knee_crease_to_seat_front_mm.survey_estimate],
  hips: [c.hips_to_armrest_pods_mm.left.clearance_mm, c.hips_to_armrest_pods_mm.right.clearance_mm], head: [c.head_to_frame_mm.nearest.part, c.head_to_frame_mm.nearest.clearance_mm], feet: Object.values(c.feet_to_pedals.legs_short_of_pedals_mm) }; };

describe("at a station", () => {
  // Written down from the old command person.report (shared/person.ts) on 2026-12-02, before it was deleted. A change of
  // the rig's or the body's numbers on purpose changes these too: then, and only then, write them again.
  const OLD: [string, Record<string, number>, any][] = [
    ["P5 woman", {}, {"eye": [-0.5408, 0.0003, 1.0797], "monitor": 0.8837, "reach": [0.847, 0.847], "thighs": [108.6, 165.9], "knee": [-102.4, -24.3], "hips": [26.3, 27.7], "head": ["C_seat_headrest", 22.4], "feet": [115.5, 115.3]}],
    ["P50 man", {}, {"eye": [-0.5189, 0.0002, 1.1724], "monitor": 0.8598, "reach": [0.769, 0.77], "thighs": [40.5, 87.1], "knee": [-8, 32.2], "hips": [1.8, 3.1], "head": ["C_seat_headrest", 35.4], "feet": [0, 0]}],
    ["P95 man", {}, {"eye": [-0.5151, 0.0002, 1.2145], "monitor": 0.8584, "reach": [0.736, 0.736], "thighs": [-2.9, 24], "knee": [28.2, 66.4], "hips": [-17, -15.6], "head": ["C_seat_headrest", 36.6], "feet": [0, 0]}],
    ["P50 man", {"J_mon_height": -0.03, "J_seat_height": 0.03}, {"eye": [-0.5184, 0.0002, 1.202], "monitor": 0.858, "reach": [0.769, 0.77], "thighs": [53.3, 104], "knee": [-10.1, 32.2], "hips": [3.5, 4.8], "head": ["C_seat_headrest", 35.8], "feet": [0, 0]}],
  ];
  for (const [preset, joints, old] of OLD) test(preset + " " + JSON.stringify(joints) + ": the figures the station's own report gave", () => {
    const { people: [p] } = station(preset, joints).call("person.report", { person: "op", numbers: true });
    expect(figures(p.numbers)).toEqual(old);
  });
  test("the eye is the survey-true seat, every group has its source, and a body that no preset has gets clearances from its own shape", () => {
    for (const [preset, baked] of [["P5 woman", "F05"], ["P50 man", "M50"], ["P95 man", null]] as const) {
      const { people: [p] } = station(preset).call("person.report", { numbers: true }), n = p.numbers, c = n.clearance;
      expect([preset, p.body.baked_person, c.evaluated]).toEqual([preset, baked, true]);
      expect(c.body_capsules).toContain(baked ? "baked" : "derived");
      expect(n.eye.above_cushion_m).toBeCloseTo(n.eye.survey_sitting_eye_height_m - n.eye.cushion_compression_m, 2);
      for (const k of ["main_monitor", "touchscreen"]) { expect(n.sight[k].source).toContain("runtime-queries.toml"); expect(n.sight[k].gaze_cone).toMatchObject({ from_down_deg: 0, to_down_deg: 30, side_half_deg: 15 }); }
      for (const g of [n.reach.left_grip, n.reach.right_grip]) expect(g.source).toContain("acromionradialelength");
      for (const k of ["thigh_to_grip_mounts_mm", "knee_crease_to_seat_front_mm", "hips_to_armrest_pods_mm", "head_to_frame_mm", "feet_to_pedals"]) expect(c[k].source.length).toBeGreaterThan(40);
    }
    const s = station("P50 man"); s.call("person.set", { person: "op", body: { stature: 1700, mass: 110, r_hipbreadthsitting: 1.5 } });
    const [p] = s.call("person.report", { what: "clearance", numbers: true }).people;
    expect([p.body.baked_person, p.numbers.clearance.evaluated]).toEqual([null, true]); expect(p.text).not.toContain("not evaluated");
  });
  test("the findings of three people in the rig: her seat too deep and her feet short, his hips against the pods; the touchscreen moved", () => {
    const at = (preset: string, joints = {}) => station(preset, joints).call("person.report", { numbers: true }).people[0].numbers, f = at("F05"), m = at("M50"), h = at("M95H");
    expect(f.clearance.knee_crease_to_seat_front_mm.solved_body).toBeLessThan(-50);
    expect(f.clearance.feet_to_pedals.legs_short_of_pedals_mm.left).toBeGreaterThan(50);
    expect(h.clearance.hips_to_armrest_pods_mm.left.clearance_mm).toBeLessThan(0);
    expect(m.clearance.feet_to_pedals.legs_short_of_pedals_mm.left).toBe(0);
    expect(f.sight.main_monitor.top_edge_above_eye_mm).toBeGreaterThan(h.sight.main_monitor.top_edge_above_eye_mm);
    expect(f.reach.left_grip.share_of_arm).toBeGreaterThan(h.reach.left_grip.share_of_arm);
    // the screen 50 mm lower; the eye moves a little with the head, which follows the gaze to the screen
    const low = at("M50", { J_mon_height: -0.05 }); expect(Math.abs(low.sight.main_monitor.top_edge_above_eye_mm - (m.sight.main_monitor.top_edge_above_eye_mm - 50))).toBeLessThan(3);
  });
  test("aims: contact for all three presets, a distant point, a touch that falls short, a target behind the seat, feet on the floor", () => {
    for (const preset of ["P5 woman", "P50 man", "P95 man"]) {
      const s = station(preset); s.call("person.set", { person: "op", aims: { look: "S_ts_screen", right_hand: { mode: "touch", target: "S_ts_screen" } } });
      const [p] = s.call("person.report", { what: "aims", numbers: true }).people, a = p.numbers.aims;
      expect([a.look.on_target, a.right_hand.status, a.look.angle_deg < 1, a.right_hand.distance_mm < 4]).toEqual([true, "contact", true, true]);
      expect(p.text).toContain("the line of sight passes through");
    }
    const s = station("P50 man"), aims = (a: object) => { s.call("person.set", { person: "op", aims: a }); return s.call("person.report", { what: "aims", numbers: true }).people[0].numbers.aims; };
    const point = aims({ right_hand: { mode: "point", target: "C_stand_soundbar" } }).right_hand;
    expect([point.status, point.angle_deg < 2, point.distance_mm > 200, point.reach_share > 1]).toEqual(["aimed", true, true, true]);
    const touch = aims({ right_hand: { mode: "touch", target: "C_stand_soundbar" } }).right_hand;
    expect([touch.status, touch.distance_mm > 200]).toEqual(["short", true]);
    const behind = aims({ look: "C_seat_headrest", right_hand: { mode: "point", target: "C_seat_headrest" }, left_foot: { mode: "on", target: "C_seat_headrest" } });
    expect([behind.look.status, behind.look.on_target, behind.right_hand.status, behind.left_foot.status]).toEqual(["behind", false, "behind", "behind"]);
    const feet = aims({ left_hand: { mode: "rest" }, right_foot: { mode: "floor" }, left_foot: { mode: "on", target: "D_pedal_face_2" } });
    expect([feet.left_hand.status, feet.right_foot.target, feet.right_foot.status, feet.left_foot.status]).toEqual(["contact", "D_origin", "contact", "contact"]);
  });
});

describe("in a chair, standing, and who is named", () => {
  test("a person in a task chair at a desk: the chair binding's figures; the head and the screens are said to be not applicable", () => {
    const s = scene("demo"), { people: [p], measured_from } = s.call("person.report", { person: "operator-c", numbers: true });
    expect(p.where).toEqual({ seated: "chair-b", as: "task chair" });
    expect(Object.keys(measured_from)).toEqual(["task chair"]);
    expect(p.numbers.reach.left_hand).toMatchObject({ on: "desk-b/D_keyboard", out_of_reach_mm: 0 });
    expect(p.numbers.reach.left_hand.share_of_arm).toBeCloseTo(p.numbers.reach.left_hand.shoulder_to_target_m / p.numbers.reach.left_hand.arm_length_m, 3);
    expect(p.numbers.clearance.knee_crease_to_seat_front_mm.solved_body).toBeGreaterThan(0);
    expect(p.numbers.clearance.legs_and_hips_to_desk_mm.part).toStartWith("desk-b/");
    expect(p.numbers.clearance.feet_to_floor.legs_short_of_floor_mm).toEqual({ left: 0, right: 0 });
    expect(Object.keys(p.not_applicable)).toEqual(["sight", "clearance.head"]);
    // the eye is the one person.measure measures from, and the height above the floor is that point's
    const from = s.call("person.measure", { person: "operator-c", to: { part: "wall-display", member: "S_screen" } }).from.point;
    for (const k of [0, 1, 2]) expect(p.eye_in_room_m[k]).toBeCloseTo(from[k], 3);
    expect(p.numbers.eye.eye_above_floor_m).toBeCloseTo(from[2], 3);
    for (const [group, v] of Object.entries<any>(p.numbers)) if (group !== "aims") expect([group, typeof v.source]).toEqual([group, "string"]);
    expect(p.text).toContain("Knee crease"); expect(p.text).toMatch(/left hand rests on .*: Keyboard at \d+ % of the arm's length/);
  });
  test("a chair away from every desk says so; a hand aimed at a target has the aim's reach, not a resting hand's", () => {
    const s = scene("demo");
    s.call("parts.move", { part: "chair-b", x: 9.0, y: 4.2 });
    s.call("person.set", { person: "operator-c", aims: { right_hand: { mode: "point", target: { part: "wall-display", member: "S_screen" } } } });
    const { people: [p] } = s.call("person.report", { person: "operator-c", numbers: true });
    expect(p.numbers.clearance.legs_and_hips_to_desk_mm).toBeNull();
    expect(p.not_applicable["clearance.desk"]).toContain("no desk");
    expect(p.numbers.reach.left_hand).toMatchObject({ on: "D_armrest_L" });
    if (p.numbers.aims.right_hand) { expect(p.numbers.reach.right_hand.share_of_arm).toBeNull(); expect(p.numbers.aims.right_hand.reach_share).toBeGreaterThan(1); }
    else expect(p.notes.join(" ")).toContain("right hand finds no clear pose");
  });
  test("a standing person: the eye above the floor and the pointing arm; knees, thighs, hips and head are not applicable", () => {
    const s = scene("demo"), { people } = s.call("person.report", { person: ["standing-1", "standing-2"], numbers: true });
    expect(people.map((p: any) => p.person)).toEqual(["standing-1", "standing-2"]);
    expect(people[0].numbers.eye.above_floor_m).toBeCloseTo(people[0].eye_in_room_m[2], 3);
    expect(people[0].numbers.reach.right_hand.reach_share).toBeGreaterThan(0.8);
    expect(Object.keys(people[0].not_applicable)).toEqual(["sight", "clearance"]);
    expect(Object.keys(people[1].not_applicable)).toEqual(["sight", "reach", "clearance"]);
    for (const p of people) expect(p.numbers.clearance).toBeUndefined();
  });
  test("a standing person's aims: the head's turn and the pointing arm, not only a heading (step 5 rehearsal F12)", () => {
    const s = scene("demo"), [p] = s.call("person.report", { person: "standing-1", what: "aims", numbers: true }).people;
    expect(p.text).toMatch(/head turned .*\n.*the right arm points/);
    expect(Object.keys(p.numbers.aims)).toEqual(["eye", "reach"]);
    expect(p.not_applicable).toEqual({});
  });
  test("everyone by default, in words only; one part on request; nobody and an unknown name are refused", () => {
    const s = scene("demo"), all = s.call("person.report");
    expect(all.people.map((p: any) => p.person)).toEqual(viewOf(s.record, catalog).people.map(p => p.id));
    expect(Object.keys(all.measured_from)).toEqual(["station", "task chair", "standing"]);
    expect(all.people.every((p: any) => p.numbers === undefined && p.text.length > 100)).toBe(true);
    expect(JSON.stringify(all).length).toBeLessThan(16_000);                                  // seven people; with the numbers it is about 35 KB
    const [a] = s.call("person.report", { person: "Operator A", what: "reach", numbers: true }).people;
    expect(Object.keys(a.numbers)).toEqual(["reach", "frame"]); expect(a.text).toContain("Reach: left grip"); expect(a.text).not.toContain("Knee crease");
    expect(s.call("person.report", { person: "operator-c", what: "sight" }).people[0].not_applicable).toHaveProperty("sight");
    const refused = (args: object, record = s.record) => { try { roomCommand(record, catalog, { id: "person.report", args }); } catch (e) { if (e instanceof RoomError) return e.code; throw e; } return "answered"; };
    expect(refused({ person: "nobody" })).toBe("unknown_person");
    expect(refused({ person: ["operator-a", "nobody"] })).toBe("unknown_person");
    expect(refused({ what: "everything" })).toBe("invalid_args");
    expect(refused({}, newRoom(ID, "Empty", catalog, "empty"))).toBe("no_person");
  });
  test("a library posture at a station: the figures are the operating posture's, and the text says so first", () => {
    const s = station("P50 man"), before = s.call("person.report", { person: "op", numbers: true }).people[0];
    s.call("person.set", { person: "op", posture: "E37" });
    const { people: [p] } = s.call("person.report", { person: "op", numbers: true });
    expect(p.text.split("\n")[1]).toBe("Note: " + p.notes[0]); expect(p.notes[0]).toContain("E37 seated_slump");
    expect(p.numbers.clearance).toEqual(before.numbers.clearance);
  });
  test("over HTTP and MCP: a read (no revision, no edit charged), the same answer by both", async () => {
    const data = join(dir, "api"), api = createRoomApi({ dataDir: data, catalog }), base = "http://localhost", send = (path: string, body: unknown) =>
      api.fetch(new Request(base + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Synergon": "1" }, body: JSON.stringify(body) })).then(r => r.json()) as Promise<any>;
    try {
      const { scene } = await send("/api/projects/command", { id: "demo.open", args: {} }), path = "/api/scenes/" + scene;
      const http = await send(path + "/command", { id: "person.report", args: { person: "operator-a", numbers: true } });
      expect([http.ok, http.recorded]).toEqual([true, null]);
      expect(http.result.people[0].numbers.reach.left_grip.share_of_arm).toBeGreaterThan(0.5);
      const mcp = await send(path + "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "person_report", arguments: { person: "operator-a", numbers: true } } });
      expect(mcp.result.isError).toBe(false); expect(mcp.result.structuredContent.result).toEqual(http.result);
      const tools = await send(path + "/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" });
      expect(tools.result.tools.find((t: any) => t.name === "person_report").inputSchema.properties.expectedVersion).toBeUndefined();
    } finally { api.close(); }
  });
  test("the public site has an allowance, counted in people; a local installation has none", async () => {
    const { LIMITS } = await import("./limits.ts"), was = LIMITS.reportedPeoplePerMinutePerVisitor;
    try {
      LIMITS.reportedPeoplePerMinutePerVisitor = 9;
      for (const publicMode of [true, false]) {
        const api = createRoomApi({ dataDir: join(dir, "allowance-" + publicMode), catalog, publicMode, visitorOf: r => r.headers.get("x-who") ?? undefined });
        const send = (path: string, body: unknown, who = "a") => api.fetch(new Request("http://localhost" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Synergon": "1", "x-who": who }, body: JSON.stringify(body) })).then(r => r.json()) as Promise<any>;
        const { scene } = await send("/api/projects/command", { id: "demo.open", args: {} }), ask = async (args: object, who?: string) => (await send("/api/scenes/" + scene + "/command", { id: "person.report", args }, who)).error?.code ?? "ok";
        expect(await ask({})).toBe("ok");                                                                                  // seven people
        expect([await ask({ person: ["operator-a", "operator-b"] }), await ask({ person: "operator-a" }), await ask({}, "b")]).toEqual(["ok", publicMode ? "rate_limited" : "ok", "ok"]);
        api.close();
      }
    } finally { LIMITS.reportedPeoplePerMinutePerVisitor = was; }
  });
  test("an installation without person packages: every part is not applicable, with the reason", () => {
    const s = scene("demo"), bare = { ...catalog, stationReport: undefined, chairSeat: undefined, standReport: undefined };
    const { people } = roomCommand(s.record, bare, { id: "person.report", args: {} }).result as any;
    for (const p of people) expect(Object.keys(p.not_applicable)).toEqual(["eye", "sight", "reach", "clearance", "aims"]);
  });
});
