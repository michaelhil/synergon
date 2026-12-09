// Chair binding: a person seated in a plain chair (any asset with the role seat that is not a station, assets/library.toml),
// beside the rig binding (rig-binding.ts) and with the
// same result, so that the person module, the contact layer and the server's solve take it unchanged: `place`, `targets` to
// merge over defaultTargets(op), `contactPlanes` and a report. A chair has a cushion, a backrest, two armrest pads and the
// floor; it has no grips, pods, pedals or screens of its own.
//
// What it reads of the chair: the posed frames of D_seat_ref, D_seat_front, D_backrest_ref, D_armrest_L / _R and D_floor;
// the cushion's centre-line top as the chair's build measured it on its own mesh (D_seat_ref `surface`); the records
// seat.eye_cushion_compression, seat.width, seat.thickness, seat.edge_radius, back.lumbar_depth and armrest.pad.
//
// What it is told about the rest of the scene (`around`, resolved by its callers: shared/room-sit.ts for the server's room
// model and the viewer's room view), all in the chair's own MODEL frame as the chair is posed: the desk the chair stands at
// (its user-side edge, its keyboard, its screens), a gaze target, a target per hand, and the boxes of the parts around it.
// It never learns of another asset's ids or parameters.
//
// Frames: as rig-binding.ts. The chair's model frame: metres, Z up, X the way the sitter faces at swivel 0, Y to the
// sitter's left. place = { origin, yawDeg }: origin on the floor (the model z of D_floor) below the seat reference; yaw: the
// seat's swivel. Recline goes into targets.recline and the contact normals.
//
// Seat rule: the rig binding's ("seated dimensions first"): the hip sits so that, with the trunk at the backrest's neutral
// lean, the eye is the person's survey sitting eye height less the cushion's compression above the unloaded cushion top
// under the hip, and the back lies on the backrest's general line (the lumbar curve stands forward of it into the small of
// the back) with the solver's allowances.
//
// Limbs: the feet always flat on the floor ahead of the knees; each hand resting on its armrest pad, in the lap, or on a
// point of the scene (a desk's keyboard or worktop), or pointing at or touching one (operator.ts aim modes). A hand with no
// aim of its own rests on the desk the chair stands at when that is within reach, else on its armrest.
//
// Numbers: the chair's sizes from its parameter records and points; the body's allowances from runtime-person.toml
// [operator.targets]; the seat rule's devices from runtime-rig.toml [rig_binding.seat]; this file's own from
// runtime-rig.toml [chair_binding].
import rawRig from "../../../assets/manikin/params/runtime-rig.toml";
import { stripRuntime } from "../../../shared/runtime-params.ts";
import { section } from "./params.ts";
import { defaultTargets, sit, type Targets, type Controls, type V3, type PanSolid, type Obstacle, type Operator, type AimResult } from "./operator.ts";
import { modelToPkg, dirModelToPkg, pkgToModel, type RigFrame, type Place, type SeatContact, type BindingPerson } from "./rig-binding.ts";
import type { RigView, RigBinding } from "./types.ts";
import { deriveBodyFit, weightsOf, hasModel, type Capsule } from "./body-fit.ts";

function guard(node: any, path: string): any {
  if (!node || typeof node !== "object" || Array.isArray(node)) return node;
  return new Proxy(node, { get(t, k) { if (typeof k !== "string") return Reflect.get(t, k); if (!(k in t)) throw new Error(`runtime-rig.toml has no record '${path}.${k}'`); return guard(t[k], `${path}.${k}`); } });
}
const RT = stripRuntime(rawRig), CB = guard(RT.chair_binding, "chair_binding"), RB = guard(RT.rig_binding, "rig_binding");
const SEAT = RB.seat, ARMREST = RB.armrest, FIND = RB.findings;
const TG = section("operator").targets, ARM = section("operator").arm;

// ---- what the callers hand over ------------------------------------------------------------------------------------------
type N3 = number[];
/** A frame of the scene in the chair's model frame: an origin and unit axes. */
export type AroundFrame = { origin: N3; x: N3; y: N3; z?: N3 };
/** A hand of a person on a chair: on its armrest pad, in the lap, resting on a point (palm down), or pointing at / touching one. */
export type ChairHandAim = { mode: "armrest" } | { mode: "lap" } | { mode: "rest" | "point" | "touch"; id: string; point?: N3; inward?: N3 };
/** The desk a chair stands at: `edge` on the worktop at the middle of its user-side edge (x away from the user, y to the
 *  user's left); `keyboard` on top of the middle of its key field, if it has one; its screens' centres. */
export interface ChairDesk { id: string; edge: AroundFrame; keyboard?: AroundFrame & { id: string }; screens: { id: string; point: N3 }[] }
export interface ChairAround {
  desk?: ChairDesk;
  look?: { id: string; point?: N3 };
  hands?: { l?: ChairHandAim; r?: ChairHandAim };
  /** the parts around the chair as boxes (a desk's parts): what a pointing arm keeps out of and what the legs are measured against */
  obstacles?: { id: string; center: N3; axes: N3[]; half: N3 }[];
}
export type ChairReport = {
  person: { survey_eye_m: number | null; cushion_compression_m: number; hip_above_cushion_m: number; rule: string; fit: boolean; fit_source: string; back_behind_hip_m: number };
  seat: Record<string, unknown>;
  feet: Record<string, unknown>;
  hands: Record<string, unknown>;
  gaze: Record<string, unknown>;
  clearance: Record<string, unknown>;
  eye: Record<string, unknown>;
  contact: Record<string, unknown>;
  notes: string[];
};
/** What chairBinding returns: the rig binding's shape with the chair's own report; `script` is always "sit". */
export interface ChairBinding extends RigBinding {
  place: Place; targets: Partial<Targets>; contactPlanes: SeatContact[];
  stickLean: { l: [number, number]; r: [number, number] };
  script: "sit";
  report: ChairReport;
}
/** The points this binding reads of a chair, and the record of the cushion's compression it reads. */
export const CHAIR_POINTS = ["D_floor", "D_seat_ref", "D_seat_front", "D_backrest_ref", "D_armrest_L", "D_armrest_R"];
export const CHAIR_RECORD = "seat.eye_cushion_compression";
/** What this binding needs of a description file and does not find there: its points, its compression record and the
 *  cushion surface measured on D_seat_ref. Whether a thing is a seat is said by its roles (shared/room.ts SEAT); a release
 *  that says so and misses one of these cannot be sat in (an earlier build made before the chair had them). */
export function chairMissing(manifest: { datums: { id: string; surface?: number[][] }[]; parameters: Record<string, unknown> }): string[] {
  return [...CHAIR_POINTS.filter((id) => !manifest.datums.some((d) => d.id === id)), ...(manifest.parameters[CHAIR_RECORD] ? [] : [CHAIR_RECORD]),
    ...(manifest.datums.find((d) => d.id === "D_seat_ref")?.surface?.length ? [] : ["D_seat_ref surface"])];
}

// ---- small maths -----------------------------------------------------------------------------------------------------------
const add = (a: N3, b: N3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: N3, b: N3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: N3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s], dot = (a: N3, b: N3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: N3, b: N3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: N3) => Math.hypot(a[0], a[1], a[2]), norm = (a: N3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a: N3, b: N3): V3 => mul(add(a, b), 0.5), lerp = (a: N3, b: N3, t: number): V3 => add(a, mul(sub(b, a), t));
const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const qrot = (q: number[], v: N3): V3 => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
const mm = (m: number) => Math.round(m * 10000) / 10, r4 = (v: N3) => v.map((x) => Math.round(x * 1e4) / 1e4);

/** The cushion's centre-line top from the chair's measured surface ([along, height, …] in the D_seat_ref frame), rear to
 *  front, with a sewn seam (one sample dipping below the line between its neighbours) lifted onto that line. */
export function cushionLine(surface: number[][]): number[][] {
  const pts = surface.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1], b = pts[i + 1], on = a[1] + (b[1] - a[1]) * (pts[i][0] - a[0]) / (b[0] - a[0] || 1);
    if (on - pts[i][1] > CB.cushion.seam_dip) pts[i] = [pts[i][0], on];
  }
  return pts;
}

// ---- the binding -----------------------------------------------------------------------------------------------------------
export function chairBinding(person: BindingPerson, chair: RigView, around: ChairAround = {}): ChairBinding {
  const op = person.op, m = chair.manifest, notes: string[] = [];
  // the body's capsules, as the rig binding finds them: a baked person's fit, else derived from the shape weights
  const weights = person.weights ?? (person.manifest && person.controls ? weightsOf(person.manifest, person.controls) : null), sex = person.manifest?.shape?.sex;
  const derived = weights && sex && hasModel(sex) ? deriveBodyFit(sex, weights, (n) => op.r0(n)) : null;
  const baked = op.fit && (op.fit as any).source !== "derived" ? op.fit : null;
  const fitCaps: Capsule[] = (baked?.capsules as Capsule[] | undefined) ?? derived?.capsules ?? [], fitSource = baked ? "baked" : derived ? "derived" : "none";
  const P = (k: string): number => { const r = m.parameters[k]; if (!r || typeof r.value !== "number") throw new Error(`chair binding: the chair has no number ${k}`); return r.value; };
  const A = (k: string): any[] => { const r = m.parameters[k]; if (!r || !Array.isArray(r.value)) throw new Error(`chair binding: the chair has no list ${k}`); return r.value as any[]; };
  const F = (id: string): RigFrame => { const f = chair.frame(id); if (!f) throw new Error(`chair binding: the chair has no point ${id} (rebuild the chair: bun run build --asset ${m.asset})`); return f; };
  const datum = (id: string) => { const d = m.datums.find((x) => x.id === id); if (!d) throw new Error(`chair binding: the description file has no ${id}`); return d; };

  // ---- placement: the package frame on the floor below the seat reference, turned with the seat --------------------------------
  const sref = F("D_seat_ref"), floor = chair.point("D_floor")?.[2] ?? 0;
  const place: Place = { origin: [sref.origin[0], sref.origin[1], floor], yawDeg: Math.atan2(sref.x[1], sref.x[0]) / RAD };
  const pk = (p: N3) => modelToPkg(place, p), pkd = (v: N3) => norm(dirModelToPkg(place, v)), md = (p: N3) => pkgToModel(place, p);

  // ---- the cushion's centre-line top, as built, posed with the seat, in the package frame ---------------------------------------
  const surface = datum("D_seat_ref").surface;
  if (!surface?.length) throw new Error(`chair binding: the description file has no cushion surface on D_seat_ref (rebuild the chair: bun run build --asset ${m.asset})`);
  const line = cushionLine(surface), profile = line.map(([t, h]) => pk(add(add(sref.origin, mul(sref.x, t)), mul(sref.z, h))));   // [x, y, z], rear to front
  const hAt0 = (() => { for (let i = 1; i < line.length; i++) if (line[i][0] >= 0) { const a = line[i - 1], b = line[i]; return a[1] + (b[1] - a[1]) * (0 - a[0]) / (b[0] - a[0] || 1); } return line[line.length - 1][1]; })();
  let crestI = 0; for (let i = 0; i < line.length; i++) if (line[i][1] >= hAt0 - CB.cushion.crest_drop) crestI = i;
  const topRun = profile.slice(0, crestI + 1), crest = profile[crestI], front = pk(F("D_seat_front").origin);
  const topAt = (z: number): number => {
    if (z <= topRun[0][2]) return topRun[0][1];
    for (let i = 1; i < topRun.length; i++) if (z <= topRun[i][2]) { const a = topRun[i - 1], b = topRun[i], u = (z - a[2]) / (b[2] - a[2] || 1); return a[1] + (b[1] - a[1]) * u; }
    return topRun[topRun.length - 1][1];
  };
  const lineAt = (z: number): number => {                              // the whole line, the falling front included
    if (z <= profile[0][2]) return profile[0][1];
    for (let i = 1; i < profile.length; i++) if (z <= profile[i][2]) { const a = profile[i - 1], b = profile[i], u = (z - a[2]) / (b[2] - a[2] || 1); return a[1] + (b[1] - a[1]) * u; }
    return profile[profile.length - 1][1];
  };

  // ---- backrest: its general line (the reference point lies on the lumbar curve, which stands forward of it) ---------------------
  const bk = F("D_backrest_ref"), nb = pkd(bk.x), ub = pkd(bk.z), B = pk(sub(bk.origin, mul(bk.x, P("back.lumbar_depth"))));
  const recline = Math.atan2(-ub[2], ub[1]) / RAD;
  const bn = datum("D_backrest_ref"), sn = datum("D_seat_ref"), reclineRef = Math.atan2(-dot(bn.z_axis, sn.x_axis), dot(bn.z_axis, sn.z_axis)) / RAD;

  // ---- armrests: the palm near the pad's front end, the elbow pole over the pad behind it (as on the rig) ------------------------
  const [padLen, padWid, padThick] = A("armrest.pad") as number[], eo = TG.elbow_pole_offset as number[];
  const armrest = {} as { l: V3; r: V3 }, armElbow = {} as { l: V3; r: V3 }, padTop: Record<string, { o: V3; x: V3; y: V3; z: V3 }> = {};
  for (const [s, S, sg] of [["l", "L", 1], ["r", "R", -1]] as const) {
    const a = F(`D_armrest_${S}`), o = pk(a.origin), ax = pkd(a.x), az = pkd(a.z);
    // a chair's pad is shorter than a forearm: the elbow over the pad's rear, the forearm along it, the palm where that puts it
    const fore = op.len0(`lowerarm_${s}`, `hand_${s}`) + len(op.hands[s].palm), above = op.fit?.arm?.fore?.[0] ?? derived?.arm?.fore?.[0] ?? ARMREST.elbow_above_pad_default;
    const palm = add(o, mul(ax, -padLen / 2 + CB.armrest.elbow_from_rear + fore));
    armrest[s] = palm;
    armElbow[s] = add(add(sub(palm, mul(ax, fore)), mul(az, above)), [sg * eo[0], eo[1], eo[2]]);
    padTop[s] = { o, x: ax, y: pkd(a.y), z: az };
  }

  // ---- the hip: survey-true height above the cushion, back on the backrest (rig-binding.ts, the same rule) -----------------------
  const base = defaultTargets(op), savedIdle = op.idle;
  const T: Targets = { ...base, noSticks: true, restTop: {}, elbow: { l: armElbow.l, r: armElbow.r }, armrest: { l: armrest.l, r: armrest.r }, recline };
  const still: Controls = { ...sit(), headOverride: [0, 0] }, seated: Controls = sit();
  const solveWith = (t: Targets, c: Controls) => { op.targets = t; op.idle = null; op.resetRun(); op.solve(c, 0); };
  const at = (n: string): V3 => op.P[op.j(n)];
  const eyeOf = (): V3 => op.ix["eye_l"] !== undefined ? mid(at("eye_l"), at("eye_r")) : add(at("head"), section("operator").head.eye_fallback_offset as number[]);
  const hipOf = (): V3 => mid(at("thigh_l"), at("thigh_r"));
  solveWith({ ...T, seat: [0, 1, 0], recline: reclineRef }, still);
  const eyeAboveHipRef = eyeOf()[1] - hipOf()[1];
  const survey = Number.isFinite(person.measures?.eyeheightsitting) ? person.measures.eyeheightsitting / 1000 : null, comp = P(CHAIR_RECORD);
  const st = baked?.seat;
  let hipAbove: number, rule: string;
  if (survey !== null) { hipAbove = survey - comp - eyeAboveHipRef; rule = "survey: seated eye = survey sitting eye height less the cushion's compression, at the backrest's neutral lean"; }
  else if (st?.hip_above_pan_m !== undefined) { hipAbove = st.hip_above_pan_m; rule = "lab fit: hip_above_pan_m of the baked person (no survey measure given)"; notes.push("no survey eye height: the seat height is the lab fit's, not survey-true"); }
  else { hipAbove = base.hipAbovePan; rule = "stand-in: the solver's default hip height (no survey measure, no fit)"; notes.push("no survey eye height and no fit: the seat height is a stand-in"); }
  let backDerived: number | null = null;
  if (!st && derived) { const hc = hipOf(), rr = reclineRef * RAD, nr: V3 = [0, Math.sin(rr), Math.cos(rr)]; let w = -Infinity;
    for (const c of derived.capsules) if (/^spine_0[345]$/.test(c.joint)) { const j = op.j(c.joint); for (const [e, r] of [[c.a, c.ra], [c.b, c.rb]] as [V3, number][]) w = Math.max(w, -dot(sub(add(op.P[j], qrot(op.D[j], e)), hc), nr) + r); }
    if (Number.isFinite(w)) backDerived = w - SEAT.back_capsule_to_skin; }
  const dBack = st ? Math.max(st.back_behind_hip_m + TG.back_clear, st.pelvis_behind_hip_m - TG.pelvis_press) : backDerived !== null ? backDerived + TG.back_clear : TG.back_behind_hip;
  let hz = B[2] + dBack / (nb[2] || 1), hy = topAt(hz) + hipAbove;
  for (let k = 0; k < SEAT.placement_iterations; k++) { hy = topAt(hz) + hipAbove; hz = B[2] + (dBack - (hy - B[1]) * nb[1] + B[0] * nb[0]) / (nb[2] || 1); }
  hy = topAt(hz) + hipAbove;
  const seat: V3 = [0, hy, hz];
  if (!Number.isFinite(hy) || !Number.isFinite(hz)) throw new Error("chair binding: the seat placement did not converge");

  // ---- contact: the cushion as one slab (exact under the hip and at the crest), its real line beside it, and the backrest plane ---
  const under: V3 = [0, topAt(hz), hz], tl = norm([0, crest[1] - under[1], crest[2] - under[2]]), n: V3 = [0, tl[2], -tl[1]];
  const slabTop = under[1] + (front[2] - under[2]) * (tl[1] / (tl[2] || 1));
  let above = 0, below = 0;
  for (const p of topRun) if (p[2] >= under[2] && p[2] <= crest[2]) { const d = under[1] + (p[2] - under[2]) * (tl[1] / (tl[2] || 1)) - p[1]; above = Math.max(above, d); below = Math.min(below, d); }
  const R = P("seat.edge_radius");
  const pan: PanSolid = { top: slabTop, front: front[2], rear: B[2] - SEAT.pan_rear_under_back, halfWidth: P("seat.width") / 2, thickness: P("seat.thickness"), edge: R,
    kneeRestY: (op.r0("calf_l")[1] + op.r0("calf_r")[1]) / 2, hipRestY: (op.r0("thigh_l")[1] + op.r0("thigh_r")[1]) / 2, hipRestX: (Math.abs(op.r0("thigh_l")[0]) + Math.abs(op.r0("thigh_r")[0])) / 2 };
  const sink = st?.compress_m !== undefined && st?.hip_above_pan_m !== undefined ? st.compress_m + (st.hip_above_pan_m - hipAbove) : comp;
  const contactPlanes: SeatContact[] = [
    { name: "seat", point: [under[0], under[1], under[2]], normal: n, compress_m: Math.max(0, sink), pan, profile: profile.map((p) => [p[2], p[1]]) },
    { name: "backrest", point: sub(seat, mul(nb, dot(sub(seat, B), nb))), normal: nb, compress_m: TG.back_press },
  ];

  // ---- feet: flat on the floor, the shank a little forward of vertical ------------------------------------------------------------
  T.seat = seat; T.hipAbovePan = hipAbove;
  const named: NonNullable<Targets["aims"]> = {}, footRep: Record<string, unknown> = {};
  for (const [s, side, sg] of [["l", "left", 1], ["r", "right", -1]] as const) {
    const hipX = op.r0(`thigh_${s}`)[0], Lt = op.len0(`thigh_${s}`, `calf_${s}`), Lc = op.len0(`calf_${s}`, `foot_${s}`), ankleH = op.r0(`foot_${s}`)[1];
    const phi = CB.feet.shank_forward * RAD, footX = hipX + sg * CB.feet.out, kneeY = ankleH + Lc * Math.cos(phi), dy = kneeY - hy, dx = (footX - hipX) * 0.5;
    const run = Math.sqrt(Math.max(Lt * Lt - dy * dy - dx * dx, 0)), ankleZ = hz + run + Lc * Math.sin(phi), ballOff = sub(op.r0(`ball_${s}`), op.r0(`foot_${s}`));
    named[`${s}Foot`] = { mode: "floor", id: "D_floor", point: [footX + ballOff[0], 0, ankleZ + ballOff[2]] };
    T.feet = { ...T.feet, [s]: [footX, 0, ankleZ] };
    footRep[side] = { ankle_ahead_of_hip_m: r4([ankleZ - hz])[0], knee_above_hip_mm: mm(dy) };
  }

  // ---- hands and gaze ------------------------------------------------------------------------------------------------------------
  // a first pose with the hands on the armrests gives the shoulders, the thighs and the eye the other rests are placed from
  named.lHand = { mode: "rest", id: "D_armrest_L", point: armrest.l }; named.rHand = { mode: "rest", id: "D_armrest_R", point: armrest.r };
  T.aims = named;
  solveWith(T, still);
  const eye0 = eyeOf(), shoulder = { l: [...at("upperarm_l")] as V3, r: [...at("upperarm_r")] as V3 };
  const armLen = (s: "l" | "r") => op.len0(`upperarm_${s}`, `lowerarm_${s}`) + op.len0(`lowerarm_${s}`, `hand_${s}`) + len(op.hands[s].palm);
  const pole = (s: "l" | "r"): V3 => { const e = CB.desk.elbow_pole as number[]; return add(shoulder[s], [(s === "l" ? 1 : -1) * e[0], e[1], e[2]]); };
  const desk = around.desk, up: V3 = [0, 0, 1];
  /** where a hand rests on the desk the chair stands at: at the keyboard, else on the worktop in front of the person */
  const deskRest = (s: "l" | "r"): { id: string; point: V3; top: number } | null => {
    if (!desk) return null;
    const sg = s === "l" ? 1 : -1, D = CB.desk;
    if (desk.keyboard) { const k = desk.keyboard; return { id: `${desk.id}/${k.id}`, point: pk(add(add(add(k.origin, mul(k.x, -D.keyboard_palm_back)), mul(k.y, sg * D.keyboard_hands_apart / 2)), mul(up, D.keyboard_palm_above))), top: pk(k.origin)[1] }; }
    const e = desk.edge, along = dot(sub(place.origin, e.origin), e.y), apart = Math.abs(shoulder.l[0] - shoulder.r[0]) * D.worktop_hands_share;
    return { id: `${desk.id}/D_desk_front_edge`, point: pk(add(add(add(e.origin, mul(e.y, along + sg * apart / 2)), mul(e.x, D.worktop_palm_ahead)), mul(up, D.worktop_palm_above))), top: pk(e.origin)[1] };
  };
  const reaches = (s: "l" | "r", p: V3) => p[2] > shoulder[s][2] && len(sub(p, shoulder[s])) <= armLen(s) * CB.desk.reach_share;
  const lapRest = (s: "l" | "r"): V3 => {
    const h = at(`thigh_${s}`), k = at(`calf_${s}`), u = CB.lap.along, tc = fitCaps.filter((c) => c.joint === `thigh_${s}`);
    const r = tc.length ? tc[0].ra + (tc[tc.length - 1].rb - tc[0].ra) * u : CB.lap.above_thigh_default, c = lerp(h, k, u);
    return [c[0] - (s === "l" ? 1 : -1) * CB.lap.inward, c[1] + r + CB.lap.clear, c[2]];
  };
  const handRep: Record<string, unknown> = {}, choice: Record<string, ChairHandAim | { mode: "auto" }> = { l: around.hands?.l ?? { mode: "auto" }, r: around.hands?.r ?? { mode: "auto" } };
  const place1 = (s: "l" | "r", want: ChairHandAim | { mode: "auto" }) => {
    const S = s.toUpperCase(), key = `${s}Hand` as "lHand" | "rHand", side = s === "l" ? "left" : "right";
    const onArmrest = () => { delete T.restTop![s]; T.armrest[s] = armrest[s]; T.elbow[s] = armElbow[s]; named[key] = { mode: "rest", id: `D_armrest_${S}`, point: armrest[s] }; };
    const onPoint = (id: string, p: V3, top?: number) => { if (top === undefined) delete T.restTop![s]; else T.restTop![s] = top; T.armrest[s] = p; T.elbow[s] = pole(s); named[key] = { mode: "rest", id, point: p }; };
    if (want.mode === "armrest") return onArmrest();
    if (want.mode === "lap") return onPoint("lap", lapRest(s));
    if (want.mode === "auto") { const d = deskRest(s); if (d && reaches(s, d.point)) return onPoint(d.id, d.point, d.top); if (d) notes.push(`the ${side} hand does not reach ${d.id} from this chair (${mm(len(sub(d.point, shoulder[s])))} mm from the shoulder, arm ${mm(armLen(s))} mm): it rests on the armrest`); return onArmrest(); }
    if (!want.point) { notes.push(`the ${side} hand's target ${want.id} is not in the scene: it rests as it would without one`); return place1(s, { mode: "auto" }); }
    const p = pk(want.point);
    if (want.mode === "rest") { if (reaches(s, p)) return onPoint(want.id, p); notes.push(`the ${side} hand does not reach ${want.id} to rest on it: it rests as it would without a target`); return place1(s, { mode: "auto" }); }
    T.armrest[s] = armrest[s]; T.elbow[s] = armElbow[s];
    named[key] = { mode: want.mode, id: want.id, point: p, ...(want.inward ? { inward: pkd(want.inward) } : {}) };
  };
  place1("l", choice.l); place1("r", choice.r);
  // gaze: a named target; else the screen of the desk nearest to straight ahead; else level, straight ahead
  let gazeWhat = "straight ahead";
  if (around.look?.point) { named.look = { id: around.look.id, point: pk(around.look.point) }; gazeWhat = around.look.id; }
  else {
    if (around.look) notes.push(`the gaze target ${around.look.id} is not in the scene: the person looks as it would without one`);
    const ahead = (desk?.screens ?? []).map((sc) => ({ sc, p: pk(sc.point) })).filter((x) => x.p[2] > eye0[2])
      .map((x) => ({ ...x, off: Math.acos(clamp(norm(sub(x.p, eye0))[2], -1, 1)) })).sort((a, b) => a.off - b.off)[0];
    if (ahead) { named.look = { id: `${desk!.id}/${ahead.sc.id}`, point: ahead.p }; gazeWhat = named.look.id; }
  }
  T.screen = { ...T.screen, centre: [0, eye0[1] - CB.gaze.below_eye, eye0[2] + CB.gaze.ahead] };
  // what a pointing or touching arm keeps out of: the chair's own parts as posed, and the parts around it
  const boxOf = (o: { id: string; center: N3; axes: N3[]; half: N3 }): Obstacle => ({ id: o.id, center: pk(o.center), axes: [pkd(o.axes[0]), pkd(o.axes[1]), pkd(o.axes[2])], half: [o.half[0], o.half[1], o.half[2]] });
  const aroundBoxes = (around.obstacles ?? []).map(boxOf);
  const ownBoxes = m.components.flatMap((c): Obstacle[] => {
    if (!c.bbox || !c.triangles) return [];
    const rest = chair.neutralFrame(c.id), now = chair.frame(c.id); if (!rest || !now) return [];
    const centre = mid(c.bbox.min, c.bbox.max), d = sub(centre, rest.origin), carried = add(now.origin, add(add(mul(now.x, dot(d, rest.x)), mul(now.y, dot(d, rest.y))), mul(now.z, dot(d, rest.z))));
    // a part's box is aligned with the model axes at neutral: its axes turn with the part
    const ax = (v: N3): V3 => add(add(mul(now.x, dot(v, rest.x)), mul(now.y, dot(v, rest.y))), mul(now.z, dot(v, rest.z)));
    return [{ id: c.id, center: pk(carried), axes: [pkd(ax([1, 0, 0])), pkd(ax([0, 1, 0])), pkd(ax([0, 0, 1]))], half: mul(sub(c.bbox.max, c.bbox.min), 0.5) }];
  });
  // an armrest's own box spans its bracket under the seat, its post and its pad: for the body, the pad alone, as the box it is
  const padBoxes: Obstacle[] = (["l", "r"] as const).map((s) => { const t = padTop[s]; return { id: `C_armrest_${s.toUpperCase()}`, center: sub(t.o, mul(t.z, padThick / 2)), axes: [t.x, t.y, t.z], half: [padLen / 2, padWid / 2, padThick / 2] }; });
  const solid = [...ownBoxes.filter((b) => !/^C_armrest_/.test(b.id)), ...padBoxes];
  const reaching = () => [named.lHand, named.rHand].some((h) => h?.mode === "point" || h?.mode === "touch");
  if (reaching()) named.obstacles = [...solid, ...aroundBoxes];
  T.aims = named;
  solveWith(T, seated);
  // a hand that finds no clear pose toward its target rests instead (the solver would leave it on a grip a chair does not have)
  for (const [s, side] of [["l", "left"], ["r", "right"]] as const) {
    const h = named[`${s}Hand`]; if (h?.mode !== "point" && h?.mode !== "touch") continue;
    const status = (op.aimReport() as Record<string, AimResult>)[`${side}_hand`]?.status;
    if (status !== "blocked" && status !== "behind") continue;
    notes.push(`the ${side} hand finds no clear pose toward ${h.id} (${status === "behind" ? "it is behind the person" : "the way is blocked or out of reach"}): it rests instead`);
    place1(s, { mode: "auto" });
  }
  if (!reaching()) delete named.obstacles;
  solveWith(T, seated);
  // a forearm that reaches over the desk's edge to a hand resting on the desk lies on the worktop, not through it: the elbow
  // is swung outward and up about the shoulder-wrist line, by the least angle that lifts the forearm's underside clear
  const overDesk: Record<string, unknown> = {};
  if (desk) {
    const eo = pk(desk.edge.origin), ex = pkd(desk.edge.x), top = eo[1], [a0, a1, da] = CB.desk.elbow_swing as number[];
    const rF = (op.fit?.arm?.fore ?? derived?.arm?.fore ?? CB.desk.forearm_radius_default) as number[];
    let moved = false;
    for (const [s, side, sg] of [["l", "left", 1], ["r", "right", -1]] as const) {
      const h = named[`${s}Hand`];
      if (h?.mode !== "rest" || !h.point || dot(sub(h.point, eo), ex) <= 0 || h.point[1] < top) continue;       // on the desk, not under it (a hand in the lap)
      const S = at(`upperarm_${s}`), W = at(`hand_${s}`), l1 = op.len0(`upperarm_${s}`, `lowerarm_${s}`), l2 = op.len0(`lowerarm_${s}`, `hand_${s}`);
      const d = len(sub(W, S)), nn = norm(sub(W, S)), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d || 1), hgt = Math.sqrt(Math.max(l1 * l1 - x * x, 0)), C = add(S, mul(nn, x));
      const down = norm(sub([0, -1, 0], mul(nn, -nn[1]))); let out = cross(nn, down); if (out[0] * sg < 0) out = mul(out, -1);
      const lowest = (E: V3) => { let worst = Infinity; for (let i = 0; i <= FIND.clearance_samples; i++) { const u = i / FIND.clearance_samples, p = lerp(E, W, u), r = rF[0] + (rF[1] - rF[0]) * u; if (dot(sub(p, eo), ex) >= -r) worst = Math.min(worst, p[1] - r - top); } return worst; };
      let best: { E: V3; clear: number; deg: number } | null = null;
      for (let a = a0; a <= a1 + 1e-9; a += da) {
        const E = add(C, add(mul(down, hgt * Math.cos(a * RAD)), mul(out, hgt * Math.sin(a * RAD)))), clear = lowest(E);
        if (!best || clear > best.clear) best = { E, clear, deg: a };
        if (clear >= CB.desk.forearm_clear) { best = { E, clear, deg: a }; break; }
      }
      if (!best) continue;
      T.elbow[s] = best.E; moved = true;
      overDesk[side] = { elbow_swing_deg: best.deg, forearm_underside_above_worktop_mm: Number.isFinite(best.clear) ? mm(best.clear) : null };
      if (best.clear < CB.desk.forearm_clear) notes.push(`the ${side} forearm cannot be laid clear of ${desk.id}'s worktop from this seat height (${mm(-best.clear)} mm into it at the most the elbow is raised): raise the seat or lower the desk`);
    }
    if (moved) solveWith(T, seated);
  }

  // ---- the report ------------------------------------------------------------------------------------------------------------------
  const eye = eyeOf(), hip = hipOf(), eyeM = md(eye);
  const thighCaps = fitCaps.filter((k) => k.joint === "thigh_l"), rKnee = thighCaps.length ? thighCaps[thighCaps.length - 1].rb : TG.knee_radius_default;
  const crease = Math.min(at("calf_l")[2], at("calf_r")[2]) - rKnee;
  const intoThigh = (s: string, z0: number, z1: number) => {
    const h = at(`thigh_${s}`), k = at(`calf_${s}`), tc = fitCaps.filter((c) => c.joint === `thigh_${s}`);
    let worst = -Infinity;
    for (let i = 0; i <= FIND.clearance_samples; i++) {
      const z = z0 + (z1 - z0) * i / FIND.clearance_samples, u = clamp((z - h[2]) / ((k[2] - h[2]) || 1), 0, 1);
      const r = tc.length ? tc[0].ra + (tc[tc.length - 1].rb - tc[0].ra) * u : rKnee;
      worst = Math.max(worst, lineAt(z) - (h[1] + (k[1] - h[1]) * u - r));
    }
    return worst;
  };
  const hipZ = hip[2], frontEnd = Math.min(crease, front[2]);
  const sinkUnderHip = Math.max(intoThigh("l", hipZ, hipZ), intoThigh("r", hipZ, hipZ));
  const frontIntoThigh = frontEnd > crest[2] ? Math.max(intoThigh("l", crest[2], frontEnd), intoThigh("r", crest[2], frontEnd)) : frontEnd > hipZ ? Math.max(intoThigh("l", hipZ, frontEnd), intoThigh("r", hipZ, frontEnd)) : null;
  const popliteal = Number.isFinite(person.measures?.poplitealheight) ? person.measures.poplitealheight / 1000 : null;
  const bkLen = Number.isFinite(person.measures?.buttockkneelength) ? person.measures.buttockkneelength / 1000 : null;
  const creaseSurvey = bkLen === null ? null : B[2] + bkLen * FIND.buttock_popliteal_share;
  const legShort = { left: mm(op.report.legReach.l), right: mm(op.report.legReach.r) };
  if (legShort.left > 1 || legShort.right > 1) notes.push(`the feet do not reach the floor from this seat height (short by ${legShort.left} / ${legShort.right} mm, left / right): lower the seat`);
  const seatRep = {
    depth_m: r4([front[2] - B[2]])[0], front_edge_z_m: r4([front[2]])[0], knee_crease_z_m: r4([crease])[0], crease_minus_front_mm: mm(crease - front[2]),
    verdict: crease - front[2] >= TG.seat_short_of_crease ? "front edge short of the knee crease by the lab's margin or more" : crease - front[2] >= 0 ? "front edge short of the knee crease, by less than the lab's margin" : "seat front edge reaches beyond the knee crease with the back on the backrest (seat too deep for this person)",
    survey: { buttock_knee_m: bkLen, crease_estimate_minus_front_edge_mm: creaseSurvey === null ? null : mm(creaseSurvey - front[2]), popliteal_m: popliteal, cushion_top_above_floor_m: r4([under[1]])[0] },
    cushion_above_thigh_underside_mm: { under_hip: mm(sinkUnderHip), toward_front: frontIntoThigh === null ? null : mm(frontIntoThigh) },
    hip_model_m: r4(md(hip)), recline_deg: Math.round(recline * 10) / 10, recline_reference_deg: Math.round(reclineRef * 10) / 10,
  };
  // the body's capsules against the parts around the chair (a desk's worktop over the thighs, its frame beside the shins) and
  // against the chair's own armrests (the forearm over a pad, the thigh beside a post)
  const posed = (list: Capsule[]) => list.map((c) => { const j = op.j(c.joint); return { joint: c.joint, a: add(op.P[j], qrot(op.D[j], c.a)), b: add(op.P[j], qrot(op.D[j], c.b)), ra: c.ra, rb: c.rb }; });
  const legCaps = posed([...fitCaps.filter((c) => /^(thigh_[lr]|pelvis|spine_01)$/.test(c.joint)), ...(derived?.extra ?? []).filter((c) => /^calf_[lr]$/.test(c.joint))]);
  const foreCaps = posed((derived?.extra ?? []).filter((c) => /^lowerarm_[lr]$/.test(c.joint)));
  const clearTo = (boxes: Obstacle[], list: ReturnType<typeof posed>) => {
    let worst = Infinity, who = "", what = "";
    for (const b of boxes) for (const c of list) for (let i = 0; i <= FIND.clearance_samples; i++) {
      const u = i / FIND.clearance_samples, p = sub(add(c.a, mul(sub(c.b, c.a), u)), b.center), r = c.ra + (c.rb - c.ra) * u;
      const q = [0, 1, 2].map((k) => Math.max(Math.abs(dot(p, b.axes[k])) - b.half[k], 0)), d = Math.hypot(q[0], q[1], q[2]) - r;
      if (d < worst) { worst = d; who = c.joint; what = b.id; }
    }
    return Number.isFinite(worst) ? { clearance_mm: mm(worst), body_part: who, part: what } : null;
  };
  const clearance: Record<string, unknown> = {
    legs_to_parts_around: aroundBoxes.length && legCaps.length ? clearTo(aroundBoxes, legCaps) : null,
    forearms_to_parts_around: aroundBoxes.length && foreCaps.length ? clearTo(aroundBoxes, foreCaps) : null,
    thighs_to_armrest_pads: legCaps.length ? clearTo(padBoxes, legCaps) : null,
    method: "body capsules against the bounding boxes of the parts (an upper bound of any overlap); positive = a gap, negative = an overlap. A hand resting on a part and a forearm lying on an armrest pad are contacts, not clashes",
    capsules: fitSource === "baked" ? "the baked person's fit (thighs, lower trunk), derived shins and forearms" : fitSource === "derived" ? "derived from the body's shape weights (body-fit.ts)" : "none",
  };
  if (!legCaps.length) { clearance.evaluated = false; notes.push("no capsules for this body: clearances are not evaluated"); }
  else { const pads = clearance.thighs_to_armrest_pads as { clearance_mm: number } | null; if (pads && pads.clearance_mm < 0) notes.push(`the thighs are wider than the space between the armrest pads: they press ${-pads.clearance_mm} mm into a pad (the chair's armrests are fixed in width)`); }
  for (const [s, side] of [["l", "left"], ["r", "right"]] as const) {
    const h = named[`${s}Hand`]!, el = at(`lowerarm_${s}`), pt = padTop[s], rel = sub(el, pt.o), over = Math.abs(dot(rel, pt.x)) <= padLen / 2 && Math.abs(dot(rel, pt.y)) <= padWid / 2;
    handRep[side] = { mode: h.mode, on: h.id, shoulder_to_target_m: h.point ? r4([len(sub(h.point, shoulder[s]))])[0] : null, arm_length_m: r4([armLen(s)])[0],
      out_of_reach_mm: h.mode === "rest" ? mm(op.report.reach[s]) : null, hand_error_mm: h.mode === "rest" ? mm(op.report.handErr[s]) : null,
      elbow_above_armrest_pad_mm: mm(dot(rel, pt.z)), elbow_over_pad: over };
  }
  const report: ChairReport = {
    person: { survey_eye_m: survey, cushion_compression_m: comp, hip_above_cushion_m: r4([hipAbove])[0], rule, fit: fitSource !== "none", fit_source: fitSource, back_behind_hip_m: r4([dBack - TG.back_clear])[0] },
    seat: seatRep, feet: { ...footRep, leg_short_of_floor_mm: legShort, foot_error_mm: { left: mm(op.report.footErr.l), right: mm(op.report.footErr.r) } },
    hands: { ...handRep, over_desk: overDesk }, gaze: { at: gazeWhat }, clearance,
    eye: { eye_model_m: r4(eyeM), eye_above_floor_m: r4([eye[1]])[0], eye_above_cushion_m: r4([eye[1] - topAt(hip[2])])[0], survey_less_compression_m: survey === null ? null : r4([survey - comp])[0] },
    contact: { slab_above_drawn_top_mm: mm(above), slab_below_drawn_top_mm: mm(-below), desk: desk?.id ?? null },
    notes,
  };
  const targets: Partial<Targets> = { ...T, seat, recline, hipAbovePan: hipAbove, mountClash: { l: 0, r: 0 }, seatFront: front[2], seatFit: { crease_z: crease, full_front: front[2], rule: "the chair's own cushion: its front edge is fixed by the chair (D_seat_front); the crease is the seated knee joint less the thigh's radius there" } };
  op.idle = savedIdle; op.resetRun(); op.targets = { ...base, ...targets } as Targets; op.contactPlanes = contactPlanes as any;
  return { place, targets, contactPlanes, stickLean: { l: [0, 0], r: [0, 0] }, script: "sit", report };
}
