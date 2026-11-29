// The standing person (2026-11-29): the package's relaxed stand with the head (and, for a target far to the side, the chest)
// turned toward a look target and an arm pointing at a target. Plain arrays in, dof values out, so the browser draws the
// result as a dof pose (Avatar.setPose: the package's own joints and drivers, then its soles on the floor) and the server
// measures the same pose (shared/person-model.ts stand). Every number is a record of runtime-person.toml [standing].
//
// Frame: the package frame, metres (+X the figure's left, +Y up, +Z forward), the origin on the floor under the figure.
// The solve works on the package's dofs (manifest `dofs`: joint, local axis, limits); each step is solved against the
// joints it moves (forward kinematics, no sign assumed), so it holds for every body and both packages.
//
//   const st = new Stander(rest, manifest);          // rest = { names, parent, pos, rot } (parents first), as for Operator
//   const r = st.solve({ look, point: { r } });      // r.dofs (degrees), r.eyes (grounded), r.lift, r.report
import { section } from "./params.ts";
import type { Rest, V3, Q } from "./operator.ts";

const S = section("standing"), HD = S.head, TR = S.trunk, PT = S.point, AR = S.arms, PTT = S.point_turn, HAND = section("operator").hand;

export interface StandTargets { look?: V3 | null; point?: { l?: V3 | null; r?: V3 | null } }
export interface StandResult {
  /** every dof of the package, degrees */
  dofs: Record<string, number>;
  /** the eyes after the soles are put on the floor (the joint rule: the lower ankle at its rest height), package frame */
  eyes: { l: V3; r: V3; mid: V3 };
  /** how far the pose was lowered to stand on the floor, metres */
  lift: number;
  /** the point the eyes fixate (the look target), or null */
  gaze: V3 | null;
  report: { head_yaw_deg: number; head_pitch_deg: number; chest_yaw_deg: number; eye_in_head_deg?: number; point: Partial<Record<"l" | "r", { tip_error_mm: number; direction_error_deg: number; reach_share: number }>> };
}
interface Dof { id: string; joint: string; axis: number[]; min: number; max: number }

const RAD = Math.PI / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const qmul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q: Q, v: V3): V3 => { const u: V3 = [q[0], q[1], q[2]], c = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = mul(c(u, v), 2); return add(add(v, mul(t, q[3])), c(u, t)); };
const qaxis = (axis: number[], deg: number): Q => { const a = norm([axis[0], axis[1], axis[2]]), s = Math.sin(deg * RAD / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(deg * RAD / 2)]; };
const qnorm = (q: Q): Q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
/** yaw (to the figure's left, degrees) and pitch (down, degrees) of a direction in a frame whose forward is +Z */
const angles = (d: V3): [number, number] => [Math.atan2(d[0], d[2]) / RAD, -Math.atan2(d[1], Math.hypot(d[0], d[2])) / RAD];

/** The pointing hand's finger dofs: the package's HAND_POINT pose (right hand), mirrored by name for the left. */
function pointHand(manifest: any, side: "l" | "r"): Record<string, number> {
  const p = (manifest.poses ?? []).find((x: any) => x.name === "HAND_POINT" || x.id === "HAND_POINT")?.dofs ?? {}, out: Record<string, number> = {};
  for (const [k, v] of Object.entries<number>(p)) if (/^(index|middle|ring|pinky|thumb)_/.test(k)) out[side === "r" ? k : k.replace("_r.", "_l.")] = v;
  return out;
}

export class Stander {
  readonly names: string[]; readonly parent: number[]; readonly P0: V3[]; readonly R0: Q[]; private readonly L0: Q[];
  private readonly ix: Record<string, number> = {};
  private readonly byJoint: Dof[][];
  readonly dofs: Dof[];
  readonly base: Record<string, number>;
  /** world rotation and position of every joint after fk */
  W: Q[]; P: V3[];
  /** measures: the body's survey measures (shape measures, mm), for the hanging hands' distance from the thighs */
  constructor(rest: Rest, private manifest: any, private measures: Record<string, number> = {}) {
    this.names = rest.names; this.parent = rest.parent;
    this.P0 = rest.pos.map((p) => [p[0], p[1], p[2]] as V3); this.R0 = rest.rot.map((q) => qnorm([q[0], q[1], q[2], q[3]]));
    this.names.forEach((n, i) => (this.ix[n] = i));
    this.L0 = this.R0.map((q, j) => (this.parent[j] < 0 ? q : qnorm(qmul(qinv(this.R0[this.parent[j]]), q))));
    this.dofs = (manifest.dofs ?? []) as Dof[];
    this.byJoint = this.names.map((n) => this.dofs.filter((d) => d.joint === n));
    const stand = manifest.packet?.poses?.RELAXED_STAND?.dofs ?? {};
    this.base = Object.fromEntries(this.dofs.map((d) => [d.id, stand[d.id] ?? 0]));
    this.W = this.R0.map((q) => [...q] as Q); this.P = this.P0.map((p) => [...p] as V3);
  }
  j(n: string) { const i = this.ix[n]; if (i === undefined) throw new Error("standing: the skeleton has no joint named " + n); return i; }
  has(n: string) { return this.ix[n] !== undefined; }
  /** Forward kinematics of a dof set, as Avatar.applyPose: each joint's rest rotation, then its dofs about their local axes. */
  fk(v: Record<string, number>) {
    for (let j = 0; j < this.names.length; j++) {
      let L = this.L0[j];
      for (const d of this.byJoint[j]) { const x = v[d.id] ?? 0; if (x) L = qmul(L, qaxis(d.axis, x)); }
      const p = this.parent[j];
      this.W[j] = p < 0 ? L : qmul(this.W[p], L);
      this.P[j] = p < 0 ? [...this.P0[j]] as V3 : add(this.P[p], qrot(qmul(this.W[p], qinv(this.R0[p])), sub(this.P0[j], this.P0[p])));
    }
  }
  /** the world turn of a joint away from its rest (the solver's delta), applied to a rest direction */
  private dir(n: string, d: V3): V3 { const j = this.j(n); return qrot(qmul(this.W[j], qinv(this.R0[j])), d); }
  private eyeMid(): V3 {
    if (this.has("eye_l") && this.has("eye_r")) return mul(add(this.P[this.j("eye_l")], this.P[this.j("eye_r")]), 0.5);
    return add(this.P[this.j("head")], [0, S.eye_fallback_up, 0]);
  }
  private limit(id: string, x: number) { const d = this.dofs.find((k) => k.id === id); return d ? clamp(x, d.min, d.max) : x; }
  /** Solve one scalar (added to a group of dofs by their shares) so that measure() reaches want; the slope is measured. */
  private solve1(v: Record<string, number>, ids: string[], shares: number[], want: number, measure: () => number, rounds: number) {
    const start = ids.map((id) => v[id] ?? 0), set = (s: number) => ids.forEach((id, k) => (v[id] = this.limit(id, start[k] + shares[k] * s)));
    let s = 0, h = 1;
    set(h); this.fk(v); const a1 = measure(); set(0); this.fk(v); const a0 = measure();
    const slope = (a1 - a0) / h || -1;
    let got = a0;
    for (let i = 0; i < rounds && Math.abs(want - got) > 0.05; i++) { s += (want - got) / slope; set(s); this.fk(v); got = measure(); }
    return got;
  }

  solve(t: StandTargets): StandResult {
    const v: Record<string, number> = { ...this.base }, report: StandResult["report"] = { head_yaw_deg: 0, head_pitch_deg: 0, chest_yaw_deg: 0, point: {} };
    this.fk(v);
    const look = t.look ?? null;
    // the pointing hands take the package's pointing hand
    for (const s of ["l", "r"] as const) if (t.point?.[s]) Object.assign(v, pointHand(this.manifest, s));
    // 1. the body turns toward a pointing target to the side (pelvis over the standing feet, then the chest), so the arm goes
    //    forward from the shoulder instead of across the chest; else the chest toward a look target far to the side
    const spine = [1, 2, 3, 4, 5].map((k) => `spine_0${k}.rot`).filter((id) => id in v);
    const pointAt = t.point?.r ?? t.point?.l ?? null;
    if (pointAt && spine.length) {
      this.fk(v);
      const [yaw] = angles(sub(pointAt, this.eyeMid()));
      const turn = Math.sign(yaw) * Math.max(0, Math.abs(yaw) - PTT.from_deg) * PTT.share;
      if (turn) {
        const pelvis = clamp(turn * PTT.pelvis_share, -PTT.pelvis_max, PTT.pelvis_max), chest = clamp(turn - pelvis, -TR.yaw_max, TR.yaw_max);
        if ("pelvis.rot" in v) this.solve1(v, ["pelvis.rot"], [1], pelvis, () => angles(this.dir("pelvis", [0, 0, 1]))[0], HD.iterations);
        this.fk(v); const p0 = angles(this.dir("pelvis", [0, 0, 1]))[0];
        report.chest_yaw_deg = this.solve1(v, spine, TR.spine_shares, p0 + chest, () => angles(this.dir("spine_05", [0, 0, 1]))[0], HD.iterations);
      }
    } else if (look && spine.length) {
      this.fk(v);
      const [yaw] = angles(sub(look, this.eyeMid()));
      const over = Math.max(0, Math.abs(yaw) - TR.yaw_from) * TR.yaw_share, want = Math.sign(yaw) * Math.min(TR.yaw_max, over);
      if (want) report.chest_yaw_deg = this.solve1(v, spine, TR.spine_shares, want, () => angles(this.dir("spine_05", [0, 0, 1]))[0], HD.iterations);
    }
    // 2. the head: turn and nod relative to the chest, the eyes take the rest (and the whole angle inside the comfort zone)
    if (look) {
      this.fk(v);
      const chest = () => { const j = this.j("spine_05"); return qmul(this.W[j], qinv(this.R0[j])); };
      const rel = (d: V3) => angles(qrot(qinv(chest()), d));
      const [yaw, pitch] = rel(sub(look, this.eyeMid()));
      const want = (a: number) => Math.sign(a) * Math.max(0, Math.abs(a) - HD.comfort_deg) + HD.inside_share * clamp(a, -HD.comfort_deg, HD.comfort_deg);
      const wy = clamp(want(yaw), -HD.yaw_max, HD.yaw_max), wp = clamp(want(pitch) * HD.pitch_gain, -HD.pitch_max, HD.pitch_max);
      const neck = ["neck_01", "neck_02", "head"];
      const head = () => rel(this.dir("head", [0, 0, 1]));
      const yawIds = neck.map((n) => n + ".rot"), pitchIds = neck.map((n) => n + ".flex");
      for (let i = 0; i < 2; i++) {          // the turn and the nod interact a little: twice each
        report.head_yaw_deg = this.solve1(v, yawIds, HD.yaw_shares, wy, () => head()[0], HD.iterations);
        report.head_pitch_deg = this.solve1(v, pitchIds, HD.pitch_shares, wp, () => head()[1], HD.iterations);
      }
    }
    // what is left to the eyes: the angle between where the head faces and the look target
    if (look) { this.fk(v); const f = this.dir("head", [0, 0, 1]), g = norm(sub(look, this.eyeMid())); report.eye_in_head_deg = Math.round(Math.acos(clamp(dot(norm(f), g), -1, 1)) / RAD * 10) / 10; }
    // 3. a pointing arm: the index fingertip toward the target at reach_share of the arm's length, the finger along the line;
    //    a hanging arm: the palm toward the thigh, a hand's gap from it, the fingers relaxed
    for (const s of ["l", "r"] as const) {
      const target = t.point?.[s];
      if (target) report.point[s] = this.point(v, s, target); else this.hang(v, s);
    }
    this.fk(v);
    // on the floor: the lower ankle at its rest height (Avatar.ground's joint rule; the drawn soles then come down to the floor)
    const feet = ["foot_l", "foot_r"].filter((n) => this.has(n));
    const lift = feet.length ? Math.min(...feet.map((n) => this.P[this.j(n)][1] - this.P0[this.j(n)][1])) : 0;
    const down = (p: V3): V3 => [p[0], p[1] - lift, p[2]];
    const l = this.has("eye_l") ? down(this.P[this.j("eye_l")]) : down(this.eyeMid()), r = this.has("eye_r") ? down(this.P[this.j("eye_r")]) : l;
    return { dofs: v, eyes: { l, r, mid: mul(add(l, r), 0.5) }, lift, gaze: look, report };
  }

  /** A hanging arm: forearm turned so the palm faces the thigh, the shoulder's swing so the palm is thigh_gap from the side of
   *  the thigh, the fingers curled a little more than the relaxed stand's. */
  private hang(v: Record<string, number>, s: "l" | "r") {
    const need = [`hand_${s}`, `index_01_${s}`, `pinky_01_${s}`, `thumb_03_${s}`, `index_metacarpal_${s}`, `thigh_${s}`];
    if (!need.every((n) => this.has(n))) return;
    const medial = s === "l" ? -1 : 1;                                   // +X is the figure's left: the left hand's inside is -X
    for (const f of ["index", "middle", "ring", "pinky"]) {
      for (let k = 1; k <= 3; k++) { const id = `${f}_0${k}_${s}.flex`; if (id in v) v[id] = this.limit(id, v[id] + AR.finger_curl[k - 1]); }
      const sp = `${f}_01_${s}.spread`; if (sp in v) v[sp] = v[sp] * AR.spread_share;
    }
    const P = (n: string) => this.P[this.j(n)];
    const palm = (): V3 => {                                             // the palm's normal, toward the palm side
      const h = P(`hand_${s}`), c = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      let n = norm(c(sub(P(`index_01_${s}`), h), sub(P(`pinky_01_${s}`), h)));
      if (dot(n, sub(P(`thumb_03_${s}`), P(`index_metacarpal_${s}`))) < 0) n = mul(n, -1);
      return n;
    };
    const pron = `forearm_${s}.pron`, abd = `shoulder_${s}.abd`;
    // the palm toward the thigh: the normal's forward component to nothing (it then points in or out; the solve starts in)
    if (pron in v) this.solve1(v, [pron], [1], 0, () => { const n = palm(); return Math.atan2(n[2], n[0] * medial) / RAD; }, AR.iterations);
    // the hand's gap from the thigh: the palm side of the hand (the hand joint less half the palm) at the thigh's side plus the gap
    if (abd in v) {
      const r = ((this.measures.thighcircumference ?? 0) / 1000 / (2 * Math.PI)) * AR.thigh_radius_share;
      if (r > 0) {
        const want = Math.abs(P(`thigh_${s}`)[0]) + r + AR.thigh_gap + AR.palm_half;
        this.solve1(v, [abd], [1], want, () => Math.abs(P(`hand_${s}`)[0]), AR.iterations);
      }
    }
  }
  private tip(s: "l" | "r"): { tip: V3; knuckle: V3 } {
    const a = this.P[this.j(`index_02_${s}`)], b = this.P[this.j(`index_03_${s}`)];
    return { tip: add(b, mul(sub(b, a), HAND.tip_extension)), knuckle: this.P[this.j(`index_01_${s}`)] };
  }
  private point(v: Record<string, number>, s: "l" | "r", target: V3) {
    this.fk(v);
    const sh = this.P[this.j(`upperarm_${s}`)];
    const seg = (a: string, b: string) => len(sub(this.P0[this.j(b)], this.P0[this.j(a)]));
    const i2 = seg(`index_02_${s}`, `index_03_${s}`);
    const arm = seg(`upperarm_${s}`, `lowerarm_${s}`) + seg(`lowerarm_${s}`, `hand_${s}`) + seg(`hand_${s}`, `index_01_${s}`) + seg(`index_01_${s}`, `index_02_${s}`) + i2 * (1 + HAND.tip_extension);
    // people point along a line from between the shoulder and the eyes to the target (the fingertip near the line of sight):
    // the fingertip goes where that line is reach_share of the arm from the shoulder, the finger along the line
    const from = add(sh, mul(sub(this.eyeMid(), sh), PT.eye_line_share));
    let u = norm(sub(target, from));
    if (PT.lift_deg) { const h = Math.hypot(u[0], u[2]) || 1e-9, el = Math.atan2(u[1], h) + PT.lift_deg * RAD; u = [u[0] / h * Math.cos(el), Math.sin(el), u[2] / h * Math.cos(el)]; }
    const L = arm * PT.reach_share, o = sub(from, sh), b = dot(u, o), t = -b + Math.sqrt(Math.max(0, b * b - dot(o, o) + L * L));
    const goal = add(from, mul(u, t));
    // the clavicle rises with the arm raised above the horizontal
    const cl = `clavicle_${s}.elev`; if (cl in v) v[cl] = this.limit(cl, this.base[cl] + PT.clavicle_elev * Math.max(0, norm(sub(goal, sh))[1]));
    const ids = ["shoulder_%.flex", "shoulder_%.abd", "shoulder_%.rot", "elbow_%.flex", "forearm_%.pron", "wrist_%.flex", "wrist_%.dev"].map((x) => x.replace("%", s)).filter((id) => this.dofs.some((d) => d.id === id));
    const rest = ids.map((id) => this.base[id] ?? 0);
    const residual = (): number[] => {
      this.fk(v); const { tip, knuckle } = this.tip(s), d = norm(sub(tip, knuckle)), e = sub(tip, goal), w = PT.direction_weight, rw = PT.rest_weight;
      return [e[0], e[1], e[2], w * (d[0] - u[0]), w * (d[1] - u[1]), w * (d[2] - u[2]), ...ids.map((id, k) => rw * ((v[id] - rest[k]) * RAD))];
    };
    const n = ids.length, h = PT.step_deg;
    for (let it = 0; it < PT.iterations; it++) {
      const r0 = residual(), J: number[][] = r0.map(() => new Array(n).fill(0));
      for (let k = 0; k < n; k++) { const x = v[ids[k]]; v[ids[k]] = x + h; const r1 = residual(); v[ids[k]] = x; for (let i = 0; i < r0.length; i++) J[i][k] = (r1[i] - r0[i]) / h; }
      // (JᵀJ + λI) Δ = -Jᵀ r
      const A = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s2, row) => s2 + row[a] * row[b], 0)));
      const top = Math.max(...A.map((row, a) => row[a])); A.forEach((row, a) => (row[a] += PT.damping * top));      // Levenberg-Marquardt, relative
      const g = Array.from({ length: n }, (_, a) => -J.reduce((s2, row, i) => s2 + row[a] * r0[i], 0));
      const step = solveLinear(A, g); if (!step) break;
      let moved = 0;
      ids.forEach((id, k) => { const before = v[id]; v[id] = this.limit(id, v[id] + step[k]); moved = Math.max(moved, Math.abs(v[id] - before)); });
      if (moved < 1e-3) break;
    }
    this.fk(v);
    const { tip, knuckle } = this.tip(s), d = norm(sub(tip, knuckle));
    return { tip_error_mm: Math.round(len(sub(tip, goal)) * 10000) / 10, direction_error_deg: Math.round(Math.acos(clamp(dot(d, u), -1, 1)) / RAD * 10) / 10, reach_share: Math.round(len(sub(tip, sh)) / arm * 1000) / 1000 };
  }
}

/** Gaussian elimination with partial pivoting; null for a singular system. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

/** A room point (east, north, up metres) in the package frame of a person standing at (x, y) facing heading degrees. */
export function roomToPackage(p: number[], spot: { x: number; y: number; heading: number }): V3 {
  const h = spot.heading * RAD, dx = p[0] - spot.x, dy = p[1] - spot.y;
  return [-Math.sin(h) * dx + Math.cos(h) * dy, p[2], Math.cos(h) * dx + Math.sin(h) * dy];
}
/** A package-frame point of a person standing at (x, y) facing heading degrees, in the room (east, north, up metres). */
export function packageToRoom(p: number[], spot: { x: number; y: number; heading: number }): [number, number, number] {
  const h = spot.heading * RAD, left = p[0], up = p[1], fwd = p[2];
  return [spot.x + Math.cos(h) * fwd - Math.sin(h) * left, spot.y + Math.sin(h) * fwd + Math.cos(h) * left, up];
}
