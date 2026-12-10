// The scene form (synergon-scene/1): its rules that need no library, and its view.
import { describe, expect, test } from "bun:test";
import { formProblems } from "./scene-rules.ts";
import { catalogBuilds, view } from "./scene-view.ts";
import { SCENE_FORMAT, type SceneDoc } from "./scene.ts";
import type { PersonState } from "./person-state.ts";

const state = (posture = "operating"): PersonState => ({ style: "dressed", sex: "male", tone: "light", glasses: false, headset: false, preset: null, body: {}, posture });
const digest = (c: string) => c.repeat(64);
/** A small scene: a box room with a door, a station with its operator, a workstation (desk and chair with a person), a
 *  standing person and a tray, cabled. */
function scene(): SceneDoc {
  return {
    format: SCENE_FORMAT, id: "s", name: "S", version: 0,
    lock: [{ id: "desk@1", digest: digest("a") }, { id: "chair@1", digest: digest("b") }, { id: "rig@1", digest: digest("c") }],
    parts: {
      room: { kind: "room", width: 8, depth: 6, height: 2.8, parts: {
        "wall-0": { kind: "wall", parts: { "door-1": { kind: "door", at: { pos: [1, 0, 0] }, width: 1.2 } } },
        "wall-1": { kind: "wall" }, "wall-2": { kind: "wall", parts: { "window-1": { kind: "window", at: { pos: [3, 0, 0] }, width: 2 } } }, "wall-3": { kind: "wall" } } },
      "station-a": { is: "rig@1", label: "Station A", at: { pos: [2, 3, 0], turn: 90, frame: "D_floor" }, pose: {}, parts: { "operator-a": { kind: "person", label: "Operator A", state: state() } } },
      "workstation-a": { kind: "workstation", label: "Workstation A", at: { pos: [5, 2, 0], turn: 30 }, parts: {
        "desk-a": { is: "desk@1", label: "Desk A", at: { pos: [0, 0, 0], frame: "D_floor" }, pose: {} },
        "chair-a": { is: "chair@1", label: "Chair A", at: { pos: [-0.5, 0, 0], frame: "D_floor" }, pose: { J_seat_height: 0.48 }, parts: {
          "operator-d": { kind: "person", label: "Operator D", drawn_by: "rig@1", state: state("seated") } } } } },
      "standing-1": { kind: "person", label: "Standing 1", drawn_by: "rig@1", at: { pos: [4, 4, 0], turn: 370 }, state: state("standing"), aims: { look: { instance: "desk-a", member: "S_screen" } } },
      T1: { kind: "tray", way: "tray", label: "Data tray", points: [[0.5, 0.5, -0.15], [7.5, 0.5, -0.15]], section: [0.2, 0.054], carries: ["data"] },
    },
    connections: { W001: { a: { part: "desk-a", port: "D_port_data#1" }, b: { part: "station-a", port: "D_port_data" }, carrier: "data-cord", via: ["T1"] } },
  };
}

describe("the scene form", () => {
  test("a well-formed scene has no problem", () => expect(formProblems(scene())).toEqual([]));
  test("each rule, one problem each", () => {
    const cases: [string, (s: SceneDoc) => void, RegExp][] = [
      ["an id with a leading digit", s => { s.parts["1desk"] = s.parts["station-a"]!; delete s.parts["station-a"]; }, /^1desk: an id is a letter/],
      ["ids equal but for case", s => { (s.parts["workstation-a"] as any).parts["Desk-A"] = { is: "desk@1", label: "x", at: { pos: [1, 0, 0], frame: "D_floor" }, pose: {} }; }, /Desk-A: the same id as desk-a but for case/],
      ["a reserved id outside the room", s => { s.parts["wall-9"] = { kind: "tray", way: "tray", points: [[0, 0, 0], [1, 0, 0]], section: [0.1, 0.1], carries: ["data"] }; }, /wall-9: room and wall-<n> are the room's own ids/],
      ["a workstation in a workstation", s => { (s.parts["workstation-a"] as any).parts.inner = { kind: "workstation", label: "x", at: { pos: [0, 0, 0] }, parts: {} }; }, /inner: a workstation cannot be in a workstation/],
      ["two people in one seat", s => { (s.parts["station-a"] as any).parts.extra = { kind: "person", label: "x", state: state() }; }, /station-a: one person per seat/],
      ["a wall missing", s => { delete (s.parts.room as any).parts["wall-3"]; }, /room: the room has one wall per edge/],
      ["an asset placed by another frame", s => { (s.parts["station-a"] as any).at.frame = "D_top"; }, /an asset is placed by its floor datum/],
      ["an unlocked use", s => { s.lock = s.lock.filter(p => p.id !== "chair@1"); }, /chair@1 is used, and the lock has no entry for it/],
      ["an unused lock entry", s => { s.lock.push({ id: "rack@1", digest: digest("d") }); }, /lock: rack@1 is used by no part/],
      ["a standing person without drawn_by", s => { delete (s.parts["standing-1"] as any).drawn_by; }, /standing-1: a standing person has a place \(at\) and drawn_by/],
      ["an empty workstation", s => { (s.parts["workstation-a"] as any).parts = {}; }, /workstation-a: a workstation holds at least one asset/],
      ["a connection via a part that is no tray", s => { s.connections!.W001!.via = ["desk-a"]; }, /connections.W001: carrier names a cable type, and via the trays/],
    ];
    for (const [what, change, want] of cases) {
      const s = scene(); change(s);
      const found = formProblems(s);
      if (!found.some(p => want.test(p))) throw new Error(what + ": " + JSON.stringify(found));
    }
  });
});

describe("a malformed file is reported, never thrown on", () => {
  const cases: [string, (s: any) => void, RegExp][] = [
    ["an asset with at but no pos", s => { s.parts["station-a"].at = { frame: "D_floor" }; }, /station-a: an asset is placed by its floor datum/],
    ["a workstation with at null", s => { s.parts["workstation-a"].at = null; }, /workstation-a: a workstation has a place/],
    ["an opening whose pos is a number", s => { s.parts.room.parts["wall-0"].parts["door-1"].at = { pos: 5 }; }, /door-1: an opening's place is at = /],
    ["a lock that is no list", s => { s.lock = { id: "desk@1" }; }, /^lock is a list of/],
    ["a null lock entry", s => { s.lock.push(null); }, /^lock: each entry is \{ id, digest \}/],
    ["a connection to a tray", s => { s.connections.W001.b = { part: "T1", port: "D_port_data" }; }, /connections\.W001: b: "T1" is an untyped part/],
    ["an outline of numbers", s => { s.parts.room.outline = [1, 2, 3, 4]; }, /room: Each outline point is \[x, y\] in metres/],
    ["an outline that is a text", s => { s.parts.room.outline = "abcd"; }, /room: The outline needs 3 to 32 points/],
    ["an outline with a null point", s => { s.parts.room.outline = [[0, 0], null, [8, 6], [0, 6]]; }, /room: Each outline point is \[x, y\] in metres/],
    ["a tray without its way", s => { delete s.parts.T1.way; }, /T1: way is the kind of cable way/],
    ["an empty outline", s => { s.parts.room.outline = []; }, /room: The outline needs 3 to 32 points/],
  ];
  for (const [what, change, want] of cases) test(what, () => {
    const s = scene(); change(s);
    let found: string[] = [];
    expect(() => { found = formProblems(s); }).not.toThrow();
    if (!found.some(p => want.test(p))) throw new Error(what + ": " + JSON.stringify(found));
    expect(() => view(s, () => undefined)).not.toThrow();
  });
});

test("a cable whose part was removed waits: the form keeps it, as aims and shows (DESIGN-v6 section 7)", () => {
  const s = scene(); delete s.parts["station-a"];
  s.connections!.W001!.b.part = "station-a";
  expect(formProblems(s)).toEqual([]);
  expect(view(s, () => undefined).connections.W001!.b.part).toBe("station-a");
});

describe("the view", () => {
  const builds = (p: { id: string; digest: string }) => p.id + "#" + p.digest.replace(/./g, "0");
  test("assets in walk order, in room coordinates by their floor datum, on the builds of their lock entries", () => {
    const v = view(scene(), builds);
    expect(v.assets.map(a => [a.id, a.parent ?? "", a.release.split("#")[0]])).toEqual([["station-a", "", "rig@1"], ["desk-a", "workstation-a", "desk@1"], ["chair-a", "workstation-a", "chair@1"]]);
    const chair = v.byId.get("chair-a")!, c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    expect([chair.x, chair.y, chair.yaw]).toEqual([5 + (c * -0.5 - s * 0), 2 + (s * -0.5 + c * 0), 30]);
    expect(chair.path).toEqual(["workstation-a", "chair-a"]);
  });
  test("people: the seated in their seats' tree order, then the standing; a chair's person names its drawing release", () => {
    const v = view(scene(), builds);
    expect(v.people.map(p => p.id)).toEqual(["operator-a", "operator-d", "standing-1"]);
    expect(v.people[0]).toMatchObject({ seat: "station-a" });
    expect(v.people[0]!.sit).toBeUndefined();
    expect(v.people[1]).toMatchObject({ seat: "chair-a", sit: { release: "rig@1#" + "0".repeat(64) } });
    expect(v.people[2]!.stand).toMatchObject({ x: 4, y: 4, heading: 370, release: "rig@1#" + "0".repeat(64) });
  });
  test("a viewer finds a lock entry's build by the catalogue's release digests, of the entry's own edition, else its edition's current build", () => {
    const b = (id: string, releases?: string[], retained?: boolean) => ({ id, releases, ...(retained && { retained }) }) as never;
    const builds = catalogBuilds([b("desk@1#" + digest("1"), [digest("a")], true), b("desk@1#" + digest("2"), [digest("e")]),
      b("chair@1#" + digest("3"), [digest("b")]), b("lamp@1#" + digest("4"), [digest("c")], true)]);
    expect(builds({ id: "desk@1", digest: digest("a") })).toBe("desk@1#" + digest("1"));
    // an entry no build lists: its edition's current build (the server's lockBuild), never a build of another edition
    expect(builds({ id: "chair@1", digest: digest("a") })).toBe("chair@1#" + digest("3"));
    expect(builds({ id: "desk@1", digest: digest("b") })).toBe("desk@1#" + digest("2"));
    // an edition with no current build here, or none at all: nothing
    expect(builds({ id: "lamp@1", digest: digest("d") })).toBeUndefined();
    expect(builds({ id: "shelf@1", digest: digest("a") })).toBeUndefined();
  });
  test("an entry this installation cannot resolve leaves the release id, which no build has", () => {
    expect(view(scene(), () => undefined).assets[0]!.release).toBe("rig@1");
  });
});
