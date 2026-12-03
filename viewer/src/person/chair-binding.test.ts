// The chair binding without a browser: the task chair built from its sources into a temporary folder, posed by
// shared/kinematics.ts; the three persons of rig-binding.fixture.json (rest skeletons, fits and survey measures of the
// dressed operator packages); the person's own solver (operator.ts). What the binding must hold: the rig binding's seat rule
// on a plain chair, feet on the floor, hands where they are told or where they sensibly rest, and honest notes.
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../../../generator/build.ts";
import { Operator, SCRIPTS, defaultTargets, sit, solveStill, type Controls, type Targets } from "./operator.ts";
import { nodesFromGlb, type KNode } from "../../../shared/kinematics.ts";
import { quatRotate } from "../../../shared/math.ts";
import type { Manifest } from "../../../shared/manifest.ts";
import { rigViewFromNodes, pkgToModel } from "./rig-binding.ts";
import { chairBinding, cushionLine, isChair, CHAIR_RECORD, type ChairAround, type ChairBinding } from "./chair-binding.ts";
import fx from "./rig-binding.fixture.json";

let manifest: Manifest, nodes: KNode[];
beforeAll(async () => {
  const out = mkdtempSync(join(tmpdir(), "synergon-chair-binding-")), built = await build({ asset: "task-chair", outDir: out, quiet: true });
  if (!built.ok) throw new Error(built.messages.join("\n"));
  manifest = JSON.parse(readFileSync(built.manifestPath, "utf8")); nodes = nodesFromGlb(new Uint8Array(readFileSync(built.glbPath)));
}, 60_000);
const PERSONS = (fx as any).persons as Record<string, { rest: any; fit: any; measures: Record<string, number> }>;
const param = (k: string) => manifest.parameters[k].value as number;
type Values = Record<string, number | number[]>;
function bind(person: string, values: Values = {}, around: ChairAround = {}) {
  const p = PERSONS[person], op = new Operator(p.rest); op.fit = p.fit;
  return { op, b: chairBinding({ op, measures: p.measures }, rigViewFromNodes(manifest, nodes, values), around) };
}
/** Solve as the person module does: defaultTargets under the binding's targets, the binding's script, head level. */
function posed(op: Operator, b: ChairBinding) {
  op.targets = { ...defaultTargets(op), ...b.targets } as Targets;
  const c: Controls = { ...sit(), headOverride: [0, 0] };
  op.resetRun(); op.solve(c, 0);
  const e = (n: string) => op.P[op.j(n)], mid = (a: number[], c2: number[]) => a.map((x, i) => (x + c2[i]) / 2);
  return { eye: mid(e("eye_l"), e("eye_r")), hip: mid(e("thigh_l"), e("thigh_r")), at: e };
}
const finite = (v: unknown, path = ""): string[] => {
  if (typeof v === "number") return Number.isFinite(v) ? [] : [path];
  if (Array.isArray(v)) return v.flatMap((x, i) => finite(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => finite(x, `${path}.${k}`));
  return [];
};
/** A desk in front of the chair, in the chair's model frame: its user-side edge `ahead` of the swivel axis at height `top`,
 *  and a keyboard `onto` the worktop from that edge. */
const desk = (ahead: number, top: number, onto: number | null): ChairAround["desk"] => ({ id: "desk-x", edge: { origin: [ahead, 0, top], x: [1, 0, 0], y: [0, 1, 0] },
  ...(onto === null ? {} : { keyboard: { id: "D_keyboard", origin: [ahead + onto, 0, top + 0.015], x: [1, 0, 0], y: [0, 1, 0] } }), screens: [{ id: "S_low", point: [ahead + 0.6, 0, top + 0.2] }, { id: "S_side", point: [ahead + 0.6, 0.9, top + 0.5] }] });

describe("the chair as a seat", () => {
  test("a description file is a chair a person can be seated in by its points, its compression record and its measured cushion", () => {
    expect(isChair(manifest)).toBe(true);
    expect(isChair({ ...manifest, parameters: Object.fromEntries(Object.entries(manifest.parameters).filter(([k]) => k !== CHAIR_RECORD)) })).toBe(false);
    expect(isChair({ ...manifest, datums: manifest.datums.filter((d) => d.id !== "D_backrest_ref") })).toBe(false);
    expect(isChair({ ...manifest, datums: manifest.datums.map((d) => d.id === "D_seat_ref" ? { ...d, surface: undefined } : d) })).toBe(false);
    const rig = JSON.parse(readFileSync(new URL("../../../assets/rig-b/build/rig-b.manifest.json", import.meta.url).pathname, "utf8"));
    expect(isChair(rig)).toBe(false);
  });
  test("the cushion line is the chair's own, measured on its mesh: flat under the sitter, raised at the rear, falling at the front, its seam lifted", () => {
    const ref = manifest.datums.find((d) => d.id === "D_seat_ref")!, raw = ref.surface!, line = cushionLine(raw);
    const at = (x: number) => line.reduce((best, p) => Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best);
    for (const x of [-0.05, 0, 0.05, 0.1]) expect(Math.abs(at(x)[1])).toBeLessThan(0.001);                    // the unloaded top is the seat frame's z = 0
    expect(line[1][1]).toBeGreaterThan(0.002);                                                                // the rear rise
    // the front end is the cushion's front edge, and the top has fallen by the waterfall's drop and the edge's rounding there
    const frontX = line[line.length - 1][0] + ref.origin[0];                                                 // sampled every seat.contact_step
    expect(frontX).toBeLessThanOrEqual(param("seat.front_x") + 1e-9); expect(frontX).toBeGreaterThan(param("seat.front_x") - param("seat.contact_step") - 1e-9);
    expect(line[line.length - 1][1]).toBeLessThan(-param("seat.waterfall_drop"));
    // a sewn seam (one sample dipping below the line between its neighbours) is lifted onto that line; the rest is kept
    const dip = (pts: number[][]) => Math.max(...pts.slice(1, -1).map((p, i) => (pts[i][1] + pts[i + 2][1]) / 2 - p[1]));
    expect(dip(line)).toBeLessThan(0.0016);
    const seamed = [[0, 0, -1, 1], [0.01, 0, -1, 1], [0.02, -0.004, -1, 1], [0.03, 0, -1, 1], [0.04, -0.001, -1, 1], [0.05, -0.002, -1, 1]];
    expect(cushionLine(seamed)).toEqual([[0, 0], [0.01, 0], [0.02, 0], [0.03, 0], [0.04, -0.001], [0.05, -0.002]]);
  });
});

describe("a person seated in the chair", () => {
  test("the rig binding's seat rule: the eye at the survey sitting eye height less the cushion's compression, on the floor's own frame", () => {
    for (const who of Object.keys(PERSONS)) {
      const { op, b } = bind(who), s = posed(op, b), r = b.report;
      expect(finite(b.targets).concat(finite(b.contactPlanes), finite(r))).toEqual([]);
      expect(b.place).toEqual({ origin: [manifest.datums.find((d) => d.id === "D_seat_ref")!.origin[0], 0, 0], yawDeg: 0 });
      expect(b.script).toBe("sit"); expect(b.stickLean).toEqual({ l: [0, 0], r: [0, 0] });
      const survey = PERSONS[who].measures.eyeheightsitting / 1000, comp = param(CHAIR_RECORD), top = param("seat.height");
      expect(s.eye[1] - top).toBeCloseTo(survey - comp, 2);                                                  // the package frame's y is height above the floor
      expect(r.person.rule).toMatch(/^survey/);
      expect(pkgToModel(b.place, s.eye)[2]).toBeCloseTo(top + survey - comp, 2);
      // back on the backrest's general line, behind the lumbar curve's apex; recline is the backrest's own rake at neutral
      expect(b.targets.recline).toBeCloseTo(9, 3);
      expect(b.contactPlanes.map((c) => c.name)).toEqual(["seat", "backrest"]);
      expect(b.contactPlanes[0].pan!.halfWidth).toBeCloseTo(param("seat.width") / 2, 6);
      expect(b.contactPlanes[0].profile!.length).toBeGreaterThan(20);
    }
  });
  test("feet flat on the floor ahead of the knees, hands on the armrest pads with the elbows over them, no grips or pedals in play", () => {
    for (const who of Object.keys(PERSONS)) {
      const { op, b } = bind(who), s = posed(op, b), aims = b.targets.aims!, r = b.report as any;
      for (const side of ["l", "r"] as const) {
        const foot = aims[`${side}Foot`]!, hand = aims[`${side}Hand`]!;
        expect([foot.mode, foot.id, foot.point![1]]).toEqual(["floor", "D_floor", 0]);
        expect(foot.point![2]).toBeGreaterThan(s.hip[2] + 0.3);
        expect([hand.mode, hand.id]).toEqual(["rest", `D_armrest_${side.toUpperCase()}`]);
        // the sole is on the floor: the ankle at its rest height
        expect(s.at(`foot_${side}`)[1]).toBeCloseTo(op.r0(`foot_${side}`)[1], 3);
      }
      for (const side of ["left", "right"]) {
        expect(r.feet.leg_short_of_floor_mm[side]).toBe(0);
        expect([r.hands[side].on, r.hands[side].elbow_over_pad, r.hands[side].out_of_reach_mm]).toEqual([`D_armrest_${side === "left" ? "L" : "R"}`, true, 0]);
        expect(r.hands[side].elbow_above_armrest_pad_mm).toBeGreaterThan(30);                                // the elbow joint above the pad by more than the forearm's radius: no skin in the pad
      }
      expect(r.gaze.at).toBe("straight ahead");
      // the small woman and the median man sit between the pads; the tall heavy man (115 kg) is wider than their fixed gap: said
      if (who === "M95H") { expect(r.clearance.thighs_to_armrest_pads.clearance_mm).toBeLessThan(0); expect(r.notes).toHaveLength(1); expect(r.notes[0]).toMatch(/thighs are wider than the space between the armrest pads/); }
      else { expect(r.clearance.thighs_to_armrest_pads.clearance_mm).toBeGreaterThan(0); expect(r.notes).toEqual([]); }
    }
  });
  test("the person follows the chair's adjustments: height, swivel and recline", () => {
    const base = bind("M50"), eye0 = pkgToModel(base.b.place, posed(base.op, base.b).eye);
    const up = bind("M50", { J_seat_height: param("seat.height") + 0.05 });
    expect(pkgToModel(up.b.place, posed(up.op, up.b).eye)[2] - eye0[2]).toBeCloseTo(0.05, 3);
    const turned = bind("M50", { J_seat_swivel: Math.PI / 6 }), eyeT = pkgToModel(turned.b.place, posed(turned.op, turned.b).eye);
    expect(turned.b.place.yawDeg).toBeCloseTo(30, 6);
    expect(Math.hypot(eyeT[0], eyeT[1])).toBeCloseTo(Math.hypot(eye0[0], eye0[1]), 3); expect(eyeT[2]).toBeCloseTo(eye0[2], 4);
    const turn = Math.atan2(eyeT[1], eyeT[0]) - Math.atan2(eye0[1], eye0[0]);
    expect(Math.atan2(Math.sin(turn), Math.cos(turn))).toBeCloseTo(Math.PI / 6, 2);
    const back = bind("M50", { J_back_recline: 10 * Math.PI / 180 });
    expect(back.b.targets.recline).toBeCloseTo(19, 2);
    expect(pkgToModel(back.b.place, posed(back.op, back.b).eye)[0]).toBeLessThan(eye0[0] - 0.05);              // the trunk leans back with the backrest
    // a seat too high for a small woman: said, not hidden (the cushion's front presses into her thighs)
    const high = bind("F05", { J_seat_height: 0.54 }).b.report as any, low = bind("F05", { J_seat_height: 0.42 }).b.report as any;
    expect(high.seat.cushion_above_thigh_underside_mm.toward_front).toBeGreaterThan(low.seat.cushion_above_thigh_underside_mm.toward_front + 30);
  });
});

describe("a person seated at a desk", () => {
  test("hands with no aim rest at the desk's keyboard when it is within reach, the forearms laid clear of the worktop; the gaze goes to the screen ahead", () => {
    for (const who of Object.keys(PERSONS)) {
      const { b } = bind(who, {}, { desk: desk(0.12, 0.74, 0.14) }), r = b.report as any, aims = b.targets.aims!;
      expect([aims.lHand!.id, aims.rHand!.id, aims.look?.id]).toEqual(["desk-x/D_keyboard", "desk-x/D_keyboard", "desk-x/S_low"]);
      for (const side of ["left", "right"]) {
        expect(r.hands[side].hand_error_mm).toBeLessThan(15);
        expect(r.hands.over_desk[side].forearm_underside_above_worktop_mm).toBeGreaterThanOrEqual(8);
      }
      expect([r.contact.desk, r.notes.filter((n: string) => !/armrest pads/.test(n))]).toEqual(["desk-x", []]);
    }
  });
  test("a keyboard out of reach leaves the hands on the armrests and says so; a worktop without a keyboard takes the palms in front of the person", () => {
    const far = bind("M50", {}, { desk: desk(0.5, 0.74, 0.3) }).b, r = far.report as any;
    expect([far.targets.aims!.lHand!.id, far.targets.aims!.rHand!.id]).toEqual(["D_armrest_L", "D_armrest_R"]);
    expect(r.notes).toHaveLength(2); expect(r.notes[0]).toMatch(/left hand does not reach desk-x\/D_keyboard/);
    const plain = bind("M50", {}, { desk: desk(0.12, 0.74, null) }).b;
    expect([plain.targets.aims!.lHand!.id, plain.targets.aims!.rHand!.id]).toEqual(["desk-x/D_desk_front_edge", "desk-x/D_desk_front_edge"]);
    expect(plain.targets.aims!.lHand!.point![0]).toBeGreaterThan(0.1); expect(plain.targets.aims!.rHand!.point![0]).toBeLessThan(-0.1);
  });
  test("a resting palm lies where it is told: in a chair there is no joystick to keep out of", () => {
    // the solver's stand-in joystick pushed palms aside: by 74 and 80 mm at a worktop without a keyboard (until 2026-12-03)
    for (const who of Object.keys(PERSONS)) for (const top of [0.66, 0.7, 0.74, 0.78]) for (const onto of [0.14, null]) {
      if (who === "M95H" && top === 0.66 && onto === null) continue;                                         // the 115 kg man's own body keeps his hands 18 mm further out over a worktop this low
      const { op, b } = bind(who, {}, { desk: desk(0.12, top, onto) }), r = b.report as any;
      for (const side of ["left", "right"]) expect([who, top, onto, side, r.hands[side].hand_error_mm]).toEqual([who, top, onto, side, 0]);
      // the same in the pose the page draws and the server measures
      op.targets = { ...defaultTargets(op), ...b.targets } as Targets; solveStill(op, SCRIPTS[b.script], 0);
      for (const s of ["l", "r"] as const) expect(op.report.handErr[s]).toBeLessThan(0.0005);
      // the thumb lies on the keys (the worktop), not in them: the resting pose let its capsule hang 17 to 34 mm below the key tops
      const aim = b.targets.aims!, surface = onto === null ? top : top + 0.015;
      for (const s of ["l", "r"] as const) if (/^desk-x/.test(aim[`${s}Hand`]!.id)) { const j = op.j(`thumb_03_${s}`), tip = op.P[j][1] + quatRotate(op.D[j], op.hands[s].tipRest!.thumb)[1]; expect([who, top, onto, s, tip - op.hands[s].segR!.thumb[2] > surface - 0.0125 ? "on it" : "in it"]).toEqual([who, top, onto, s, "on it"]); }
    }
  }, 60_000);
  test("posed again and again, every joint is where it was: the fingers of a resting hand give way to nothing", () => {
    // as the page does it: one solver per person, the chair bound anew at every change, then the still (one step of 1/30 s)
    const round = (q: number[]) => q.map((x) => Math.round(x * 1e6) / 1e6);
    for (const who of Object.keys(PERSONS)) for (const around of [{ desk: desk(0.12, 0.74, 0.14) }, { desk: desk(0.12, 0.74, null) }, { hands: { l: { mode: "lap" }, r: { mode: "armrest" } } }] as ChairAround[]) {
      const p = PERSONS[who], op = new Operator(p.rest); op.fit = p.fit;
      op.targets = defaultTargets(op); solveStill(op, SCRIPTS.hold, 0);                                      // a figure not bound yet: the solver's stand-in, both hands on its sticks
      const pose = (swivel: number) => {
        const b = chairBinding({ op, measures: p.measures }, rigViewFromNodes(manifest, nodes, { J_seat_swivel: swivel }), around);
        op.targets = { ...defaultTargets(op), ...b.targets } as Targets; solveStill(op, SCRIPTS[b.script], 0);
        return Object.fromEntries(op.locals().q.flatMap((q, j) => /^(thumb|index|middle|ring|pinky)_/.test(op.names[j]) ? [[op.names[j], round(q)]] : []));
      };
      const first = pose(0);
      for (let k = 0; k < 4; k++) { pose(0.1); expect([who, pose(0)]).toEqual([who, first]); }
      // no joystick in a chair: the fingers are as the hand's own pose has them (the clamp had opened them by up to 40 degrees)
      expect([...Object.values(op.fingerOpen.l), ...Object.values(op.fingerOpen.r)].filter((x) => x > 0)).toEqual([]);
    }
  }, 60_000);
  test("a hand does what it is told: armrest, lap, a rest on a point, a pointing finger; what cannot be done rests and is said", () => {
    const around: ChairAround = { desk: desk(0.12, 0.74, 0.14), hands: { l: { mode: "lap" }, r: { mode: "armrest" } }, look: { id: "wall/S_screen", point: [6, 1.5, 2.2] } };
    const { op, b } = bind("M50", {}, around), s = posed(op, b), r = b.report as any;
    expect([b.targets.aims!.lHand!.id, b.targets.aims!.rHand!.id, b.targets.aims!.look!.id, r.gaze.at]).toEqual(["lap", "D_armrest_R", "wall/S_screen", "wall/S_screen"]);
    // the lap hand lies on the thigh: above the hip-knee line, below the worktop, and it is not taken for a hand on the desk
    const palm = b.targets.aims!.lHand!.point!;
    expect(palm[1]).toBeGreaterThan(s.hip[1]); expect(palm[1]).toBeLessThan(0.74); expect(r.hands.over_desk.left).toBeUndefined();
    const pointing = bind("M50", {}, { hands: { r: { mode: "point", id: "desk-x/S_low", point: [0.75, -0.1, 1.0], inward: [1, 0, 0] } } }).b;
    expect([pointing.targets.aims!.rHand!.mode, pointing.targets.aims!.rHand!.id]).toEqual(["point", "desk-x/S_low"]);
    expect(pointing.targets.aims!.obstacles!.length).toBeGreaterThan(5);
    expect((pointing.report as any).notes).toEqual([]);
    const behind = bind("M50", {}, { hands: { r: { mode: "point", id: "desk-x/C_part", point: [-1.2, 0, 1.0] } } }).b;
    expect([behind.targets.aims!.rHand!.mode, behind.targets.aims!.rHand!.id]).toEqual(["rest", "D_armrest_R"]);
    expect((behind.report as any).notes.join(" ")).toMatch(/right hand finds no clear pose toward desk-x\/C_part \(it is behind the person\)/);
    const gone = bind("M50", {}, { hands: { l: { mode: "touch", id: "desk-y/S_gone" } }, look: { id: "desk-y/S_gone" } }).b;
    expect([gone.targets.aims!.lHand!.id, gone.targets.aims!.look]).toEqual(["D_armrest_L", undefined]);
    expect((gone.report as any).notes).toHaveLength(2);
  });
});
