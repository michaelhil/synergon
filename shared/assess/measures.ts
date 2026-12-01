// The measures of the viewing check: pure geometry, no scene, no library, no numbers of its own.
//
// Every measure places the eye in a plane seen from the target (the apex) and reads its value from that position:
//
//   elevation       side view   the vertical angle from the eye's horizontal to the target point, up positive (a target
//                               below the eye is negative)
//   plan-angle      plan        the angle, seen from above, from a forward axis through the eye to the target point,
//                               counter-clockwise (to the left) positive
//   normal-angle    plan        the angle, seen from above, between a display's normal at its centre and the line to
//                               the eye, unsigned
//   distance        side view   the straight distance from the eye to the target point, metres
//   distance-ratio  side view   the straight distance from the eye to the nearest point of a flat display's active
//                               area, as a multiple of the display's larger dimension
//
// measure() gives the eye's plane position `at` = [u, v] from the apex (u along `reference`; v up in a side view, 90°
// counter-clockwise from the reference seen from above in a plan) and the value read from it by valueAt(). wordOf()
// compares that value with the bands, both ends inclusive, unrounded. zone() turns the same bands into the shape drawn
// from the apex, and inZone() tests a plane position against that shape with its own arithmetic: a test holds the two
// equal, so a picture drawn from zone() and `at` cannot disagree with the word. flip() is the distance the eye (or,
// the other way, the target) must move along the measure's own direction for the word to change.
export type V3 = [number, number, number];
export type P2 = [number, number];
export const MEASURES = ["elevation", "plan-angle", "normal-angle", "distance", "distance-ratio"] as const;
export type MeasureKind = typeof MEASURES[number];
/** Inclusive ends, in the measure's unit; an absent end is open. */
export interface Band { min?: number; max?: number }
export interface Limits { limit: Band; preferred?: Band }
export type Word = "preferred" | "inside" | "outside";

/** What a measure reads of the target, in the room frame (metres, z up). `point` is the target point (a screen's S_ frame
 *  origin). A screen's sheet: `normal` out of the glass toward the viewer, `across` along its width, `up` along its
 *  height (unit vectors), `size` width × height, `bow` how far the side edges of a curved screen come toward the viewer. */
export interface Target { point: V3; normal?: V3; across?: V3; up?: V3; size?: P2; bow?: number; flat?: boolean }
/** One eye and one target; `axis` is the forward axis the plan-angle is measured from (unit, room frame). */
export interface Subject { eye: V3; target: Target; axis?: V3 }

export interface MeasureInfo {
  unit: "deg" | "m" | "ratio"; plane: "side" | "plan"; shape: "wedge" | "ring";
  /** the direction a flip distance is measured along, as a fixed phrase */
  flip: string;
}
export const MEASURE_INFO: Record<MeasureKind, MeasureInfo> = {
  "elevation": { unit: "deg", plane: "side", shape: "wedge", flip: "the eye moved up or down, or the target the other way" },
  "plan-angle": { unit: "deg", plane: "plan", shape: "wedge", flip: "the eye or the target moved sideways, across the forward axis" },
  "normal-angle": { unit: "deg", plane: "plan", shape: "wedge", flip: "the seat moved sideways, parallel to the display" },
  "distance": { unit: "m", plane: "side", shape: "ring", flip: "the eye or the target moved along the sight line" },
  "distance-ratio": { unit: "m", plane: "side", shape: "ring", flip: "the eye or the display moved along the sight line" },
};
export interface Measured {
  kind: MeasureKind; value: number;
  /** the point the zone is drawn from, and the room direction of the plane's u axis (unit, horizontal) */
  apex: V3; reference: V3;
  /** the eye in the plane, metres from the apex */
  at: P2;
  /** metres per unit of value for a ring (1 for a distance, the display's larger dimension for a ratio); 1 otherwise */
  scale: number;
  /** the two points the value was measured between: the eye and the point on the target */
  witness: [V3, V3];
}

const DEG = 180 / Math.PI;
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plan = (a: V3): V3 | null => { const n = Math.hypot(a[0], a[1]); return n > 1e-9 ? [a[0] / n, a[1] / n, 0] : null; };
/** 90° counter-clockwise, seen from above */
export const left = (a: V3): V3 => [-a[1], a[0], 0];
const finite = (...v: number[]) => v.every(Number.isFinite);

/** The value at a plane position: the one place a measure's number is made. */
export function valueAt(kind: MeasureKind, [u, v]: P2, scale = 1): number {
  switch (kind) {
    case "elevation": return Math.atan2(-v, u) * DEG;
    case "plan-angle": return Math.atan2(v, u) * DEG;
    case "normal-angle": return Math.abs(Math.atan2(v, u)) * DEG;
    case "distance": return Math.hypot(u, v);
    case "distance-ratio": return Math.hypot(u, v) / scale;
  }
}

/** One eye against one target. A string says why this measure cannot be taken of this pair. */
export function measure(kind: MeasureKind, s: Subject): Measured | string {
  const { eye, target } = s, t = target.point;
  if (!finite(...eye, ...t)) return "a position is not a number";
  const done = (apex: V3, reference: V3, at: P2, scale = 1): Measured | string => {
    const value = valueAt(kind, at, scale);
    return Number.isFinite(value) ? { kind, value, apex, reference, at, scale, witness: [eye, apex] } : "the eye is at the target point";
  };
  const side = (apex: V3, fallback?: V3) => {
    const d = sub(eye, apex), ref = plan(d) ?? (fallback && plan(fallback)) ?? [1, 0, 0] as V3;
    return [ref, [Math.hypot(d[0], d[1]), d[2]] as P2] as const;
  };
  const inPlan = (apex: V3, ref: V3): P2 => { const d = sub(eye, apex); return [dot(d, ref), dot(d, left(ref))]; };
  switch (kind) {
    case "elevation": case "distance": {
      if (Math.hypot(...sub(eye, t)) < 1e-9) return "the eye is at the target point";
      const [ref, at] = side(t, target.normal);
      return done(t, ref, at);
    }
    case "plan-angle": {
      const axis = s.axis && plan(s.axis);
      if (!axis) return "no forward axis";
      const ref: V3 = [-axis[0], -axis[1], 0], at = inPlan(t, ref);
      return Math.hypot(...at) < 1e-9 ? "the eye is above or below the target point" : done(t, ref, at);
    }
    case "normal-angle": {
      const ref = target.normal && plan(target.normal);
      if (!ref) return "the display has no horizontal facing";
      const at = inPlan(t, ref);
      return Math.hypot(...at) < 1e-9 ? "the eye is above or below the display centre" : done(t, ref, at);
    }
    case "distance-ratio": {
      const { across, up, size, normal } = target;
      if (!across || !up || !size || !normal || target.flat === false) return "the display is not a flat sheet with a known size";
      const larger = Math.max(size[0], size[1]);
      if (!(larger > 0)) return "the display has no size";
      const d = sub(eye, t), clamp = (x: number, half: number) => Math.max(-half, Math.min(half, x));
      const a = clamp(dot(d, across), size[0] / 2), b = clamp(dot(d, up), size[1] / 2);
      const near: V3 = [t[0] + a * across[0] + b * up[0], t[1] + a * across[1] + b * up[1], t[2] + a * across[2] + b * up[2]];
      if (Math.hypot(...sub(eye, near)) < 1e-9) return "the eye is on the display";
      const [ref, at] = side(near, normal);
      return done(near, ref, at, larger);
    }
  }
}

/** preferred, inside or outside: both ends of a band inclusive, the value as it is (never rounded first). */
export function wordOf(value: number, { limit, preferred }: Limits): Word {
  const within = (b: Band) => value >= (b.min ?? -Infinity) && value <= (b.max ?? Infinity);
  return !within(limit) ? "outside" : preferred && within(preferred) ? "preferred" : "inside";
}

/** The shape drawn from the apex for a band: a wedge between two directions (degrees from the reference toward +v), or a
 *  ring between two radii (metres; null: no outer end). */
export type Zone =
  | { shape: "wedge"; unit: "deg"; limit: [number, number]; preferred?: [number, number] }
  | { shape: "ring"; unit: "m"; limit: [number, number | null]; preferred?: [number, number | null] };
/** How a wedge gives an end its band leaves open: straight up or down for a vertical angle, straight behind for an
 *  angle in plan (degrees). A drawing leaves such an end out (viewer/src/assess-geometry.ts drawable). */
export const OPEN_END = { elevation: 90, plan: 180 } as const;
export function zone(kind: MeasureKind, limits: Limits, scale = 1): Zone {
  const up = OPEN_END.elevation, round = OPEN_END.plan;
  const wedge = (b: Band): [number, number] =>
    kind === "elevation" ? [0 - (b.max ?? up), 0 - (b.min ?? -up)] : kind === "plan-angle" ? [b.min ?? -round, b.max ?? round] : [0 - (b.max ?? round), b.max ?? round];
  const ring = (b: Band): [number, number | null] => [(b.min ?? 0) * scale, b.max === undefined ? null : b.max * scale];
  if (MEASURE_INFO[kind].shape === "wedge")
    return { shape: "wedge", unit: "deg", limit: wedge(limits.limit), ...(limits.preferred ? { preferred: wedge(limits.preferred) } : {}) };
  return { shape: "ring", unit: "m", limit: ring(limits.limit), ...(limits.preferred ? { preferred: ring(limits.preferred) } : {}) };
}
/** Is a plane position inside a drawn band? The picture's own test (direction from the apex, or distance from it). */
export function inZone(z: Zone, band: "limit" | "preferred", [u, v]: P2): boolean {
  const b = z[band];
  if (!b) return false;
  const [from, to] = b, x = z.shape === "wedge" ? Math.atan2(v, u) * DEG : Math.hypot(u, v);
  return x >= from && (to === null || x <= to);
}

export interface Flip {
  /** metres the eye must move along the measure's direction for the word to change; null: no such move changes it */
  flip: number | null;
  /** the word on the other side */
  to: Word | null;
  /** metres to the nearest end of the limit band along the same direction: positive inside the limits, negative outside */
  margin: number | null;
}
/** How far the word is from changing, from the plane position the value was read at. */
export function flip(kind: MeasureKind, limits: Limits, at: P2, scale = 1): Flip {
  const [u, v] = at, value = valueAt(kind, at, scale), word = wordOf(value, limits);
  // one coordinate c (metres) carries the move; where(b) is the c at which the value is b
  const tan = (b: number) => Math.abs(b) < 90 ? Math.tan(b / DEG) : null;
  let c: number, where: (b: number) => number | null;
  if (kind === "elevation") { c = v; where = b => { const t = tan(b); return t === null ? null : -u * t; }; }
  else if (kind === "plan-angle") { c = v; where = b => { const t = tan(b); return t === null || u <= 0 ? null : u * t; }; }
  else if (kind === "normal-angle") { c = Math.abs(v); where = b => { const t = tan(b); return t === null || u <= 0 || b < 0 ? null : u * t; }; }
  else { c = Math.hypot(u, v); where = b => b * scale; }
  const ends = (band: Band | undefined): [number, boolean][] => !band ? [] :
    ([[band.min, false], [band.max, true]] as [number | undefined, boolean][]).filter((e): e is [number, boolean] => e[0] !== undefined && (e[1] || kind !== "normal-angle"));
  let best: { d: number; b: number; upper: boolean } | null = null, margin: number | null = null;
  for (const [band, isLimit] of [[limits.limit, true], [limits.preferred, false]] as const) for (const [b, upper] of ends(band)) {
    const cb = where(b);
    if (cb === null || !Number.isFinite(cb)) continue;
    const d = Math.abs(c - cb);
    if (!best || d < best.d) best = { d, b, upper };
    if (isLimit && (margin === null || d < Math.abs(margin))) margin = word === "outside" ? -d : d;
  }
  if (!best) return { flip: null, to: null, margin };
  // the word just across the nearest end: past it from where the value is; from exactly on it, out of its band
  const past = value < best.b ? 1 : value > best.b ? -1 : best.upper ? 1 : -1;
  const across = wordOf(best.b + past * 1e-9 * Math.max(1, Math.abs(best.b)), limits);
  return { flip: best.d, to: across === word ? null : across, margin };
}

/** The angles, seen from above, from the forward axis to the two side edges of a screen (its width ends at the height
 *  of its centre, a curved screen's edges brought forward by its bow): information beside a plan-angle. */
export function edgeAngles(s: Subject): [number, number] | null {
  const { point, across, normal, size, bow = 0 } = s.target, axis = s.axis && plan(s.axis);
  if (!axis || !across || !normal || !size) return null;
  const ref: V3 = [-axis[0], -axis[1], 0];
  const angles = [-1, 1].map(side => {
    const e: V3 = [0, 1, 2].map(k => point[k]! + side * size[0] / 2 * across[k]! + bow * normal[k]!) as V3, d = sub(s.eye, e);
    return Math.atan2(dot(d, left(ref)), dot(d, ref)) * DEG;
  }).sort((a, b) => a - b);
  return finite(...angles) ? [angles[0]!, angles[1]!] : null;
}
