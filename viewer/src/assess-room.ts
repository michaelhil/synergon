// A viewing-check finding as geometry in the room (metres, z up), with no drawing in it: the zone as a 3D shape drawn
// from the target (the set of eye positions that meet the check), its lines and its one light surface, the checked eyes,
// the picked eye's sight line, the angle as an arc with its reference line, and where the labels belong. The 3D view
// (room-assess-3d.ts) and the plan (assess-plan.ts) draw these numbers; they come from the same `figure.zone` and
// `values` as the 2D figure and the words.
//
//   zone3()    the zone as a shape in the room: between two cones about the vertical through the target (a vertical
//              angle), a vertical-sided wedge about a horizontal reference (a plan angle), or a shell about a point
//              (a distance). inZone3() places a room point in it with its own arithmetic; a test holds that place and
//              the word equal for every checked eye, and every drawn limit line on the shape's boundary.
//   arc3()     the measured angle as two room directions about a centre; the angle between them is the value.
//
// Pure: no DOM, no three.js, no state.
import type { V3 } from "../../shared/assess/measures.ts";
import type { CheckReply, CheckValue, Finding } from "../../shared/assess/reply.ts";
import { DEG, drawable, eyePoints, limitMargin, planeAxes, sayEye, sayValue, toRoom, typeset, worstEye, zoneEdges, type EyePoint, type Names } from "./assess-geometry.ts";

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const n = size(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
/** 90° counter-clockwise, seen from above. */
const left = (a: V3): V3 => [-a[1], a[0], 0];
const UP: V3 = [0, 0, 1];
/** The horizontal unit direction at `deg` counter-clockwise (seen from above) from a horizontal reference. */
const turned = (ref: V3, deg: number): V3 => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG), l = left(ref); return [ref[0] * c + l[0] * s, ref[1] * c + l[1] * s, 0]; };

// ---------------------------------------------------------------------------------------------- the zone in the room
type Ends = [number, number];
export type Zone3 =
  /** between two cones about the vertical through the apex: degrees above the apex's horizontal plane */
  | { shape: "cones"; apex: V3; limit: Ends; preferred?: Ends }
  /** a vertical-sided wedge about the apex: degrees counter-clockwise (seen from above) from the horizontal reference */
  | { shape: "wedge"; apex: V3; reference: V3; limit: Ends; preferred?: Ends }
  /** a shell about a point: metres from it (null: no outer end) */
  | { shape: "shell"; centre: V3; limit: [number, number | null]; preferred?: [number, number | null] };
/** The zone of a finding as a shape in the room. A distance to a display is measured to each eye's own nearest point of
 *  it: name the eye (`of`) for that eye's shell; without it, the figure's (the first eye's). */
export function zone3(f: Pick<Finding, "figure" | "measure">, of?: Pick<CheckValue, "to">): Zone3 {
  const { zone, apex, reference } = f.figure, preferred = zone.preferred ? { preferred: zone.preferred } : {};
  if (zone.shape === "ring") return { shape: "shell", centre: of?.to ?? apex, limit: zone.limit, ...(zone.preferred ? { preferred: zone.preferred } : {}) };
  return f.measure === "elevation" ? { shape: "cones", apex, limit: zone.limit, ...preferred } as Zone3
    : { shape: "wedge", apex, reference: unit([reference[0], reference[1], 0]), limit: zone.limit, ...preferred } as Zone3;
}
/** Where a room point stands in the shape's own measure: degrees above the apex's horizontal, degrees round from the
 *  reference, or metres from the centre. */
export function placeIn(z: Zone3, p: V3): number {
  if (z.shape === "shell") return size(sub(p, z.centre));
  const d = sub(p, z.apex);
  return z.shape === "cones" ? Math.atan2(d[2], Math.hypot(d[0], d[1])) / DEG : Math.atan2(dot(d, left(z.reference)), dot(d, z.reference)) / DEG;
}
/** Is a room point inside a band of the zone? Both ends inclusive, as the words are. */
export function inZone3(z: Zone3, band: "limit" | "preferred", p: V3): boolean {
  const ends = z[band];
  if (!ends) return false;
  const x = placeIn(z, p);
  return x >= ends[0] && (ends[1] === null || x <= ends[1]);
}

// ---------------------------------------------------------------------------------------------- the measured angle
export interface Arc3 {
  /** where the angle is taken (the eye, or the target point brought to the eye's height for an angle at a display),
   *  and the two unit directions it lies between: the reference and the measured line */
  centre: V3; from: V3; to: V3;
  /** the angle from `from` to `to` in degrees: up positive for a vertical angle, counter-clockwise seen from above for
   *  an angle from a forward axis, without a sign for an angle off a display's normal */
  deg: number;
  at: "eye" | "target";
}
/** The measured angle of one eye as geometry in the room (null for a distance). The angle is computed here from the two
 *  witness points, not copied from the value: a test holds the two equal. */
export function arc3(f: Finding, index = worstEye(f)): Arc3 | null {
  const v = f.values[index];
  if (!v || f.unit !== "deg") return null;
  const sight = sub(v.to, v.at), flat: V3 = [sight[0], sight[1], 0];
  if (f.measure === "elevation") {
    const from = size(flat) > 1e-9 ? unit(flat) : unit([-f.figure.reference[0], -f.figure.reference[1], 0]), to = unit(sight);
    return { centre: v.at, from, to, deg: Math.atan2(sight[2], size(flat)) / DEG, at: "eye" };
  }
  const round = (a: V3, b: V3) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / DEG;
  if (f.measure === "plan-angle") {
    // at the eye, from the station's forward axis to the line to the target, seen from above
    const axis = unit(f.reference.direction ?? [-f.figure.reference[0], -f.figure.reference[1], 0]), to = unit(flat);
    return { centre: v.at, from: axis, to, deg: round(axis, to), at: "eye" };
  }
  // at the display, from its normal to the line to the eye, seen from above; drawn at the eye's height
  const normal = unit([f.figure.reference[0], f.figure.reference[1], 0]), to = unit([-flat[0], -flat[1], 0]);
  return { centre: [v.to[0], v.to[1], v.at[2]], from: normal, to, deg: Math.abs(round(normal, to)), at: "target" };
}

// ---------------------------------------------------------------------------------------------- numbers as text
/** A finding's limit as the reply's text writes it: "−40° to 0°", "at least 500 mm", "at most 30°"; a ratio with its
 *  length ("at least 816 mm (0.5 ×)"). */
export function sayLimit(f: Pick<Finding, "figure" | "measure" | "unit" | "limit" | "preferred">): string {
  const b = f.limit, end = (x: number) => typeset(String(Number(x.toFixed(3)) + 0)) + "°";
  if (f.unit === "deg") return b.min !== undefined && b.max !== undefined ? end(b.min) + " to " + end(b.max) : b.min !== undefined ? "at least " + end(b.min) : "at most " + end(b.max ?? 0);
  const radii = zoneEdges(f).filter(e => e.band === "limit").map(e => e.says);
  if (b.min !== undefined && b.max !== undefined && radii.length === 2) return radii[0] + " to " + radii[1];
  return (b.min !== undefined ? "at least " : "at most ") + (radii[0] ?? "");
}
/** The picked eye's value with the limit beside it: "+3.5° · limit −40° to 0°", "849 mm · limit at least 500 mm". */
export function sayMeasured(f: Finding, index = worstEye(f)): string {
  const v = f.values[index];
  if (!v) return "";
  const own = f.unit === "ratio" && v.also?.distanceMm !== undefined ? v.also.distanceMm + " mm (" + sayValue(f, v.value) + ")" : sayValue(f, v.value);
  return own + " · limit " + sayLimit(f);
}

// ---------------------------------------------------------------------------------------------- the drawing as numbers
/** How a line is drawn (the --as-* tokens give colour, weight and dash): `limit` the limit in the plane of the check,
 *  `edge` where a surface is cut off (a soft line), `preferred` the preferred band (dashed), `centre` a reference axis
 *  (long dash, dot), `sight` the measured line, `thin` dimension, leader and extension lines, `floor` the zone's
 *  footprint. */
export type LineStyle = "limit" | "edge" | "preferred" | "centre" | "sight" | "thin" | "floor";
export interface RoomLine { style: LineStyle; points: V3[]; band?: "limit" | "preferred" }
/** The one light surface of a drawing, as triangles over `positions` (x, y, z per point). `limit`: the limit's own
 *  surface (a cone, the horizontal plane, a sphere); `zone`: the zone itself, cut level at the picked eye's height. */
export interface RoomSurface { of: "limit" | "zone"; positions: number[]; index: number[] }
export interface RoomLabel {
  text: string; role: "limit" | "preferred" | "value" | "note";
  /** the point it belongs to, and a point it is pushed away from on the screen (the geometry it describes) */
  at: V3; away: V3;
}
export interface RoomEye extends EyePoint { picked: boolean; says: string }
export interface RoomShapes {
  measure: Finding["measure"]; plane: "side" | "plan";
  zone: Zone3;
  lines: RoomLine[]; surfaces: RoomSurface[]; labels: RoomLabel[];
  eyes: RoomEye[]; picked: number;
  /** the point the value was measured to, where the crosshair goes */
  target: V3;
  arc: Arc3 | null;
  /** everything drawn lies in this box; `toSeat` is the horizontal unit direction from the target toward the picked eye */
  box: [V3, V3]; toSeat: V3;
}

/** How far a zone is drawn beyond the farthest checked eye, how wide a cone or a shell is shown about the direction to
 *  the seat (degrees to each side), and how finely curves are cut. Drawing choices only: no limit and no value. */
const DRAW = { beyond: 1.16, least: 0.45, spread: 34, shellSpread: 36, shellRise: 26, step: 3, floor: 0.012, narrow: 14,
  /** an arc's arrowheads: shortest and longest (metres), their length as a share of the arc's radius, their half width as a share of their length */
  arrow: [0.014, 0.085, 0.055, 0.27] };

function arcPoints(centre: V3, from: V3, to: V3, radius: number): V3[] {
  // from one unit direction to another, the short way, in their own plane
  const cos = Math.max(-1, Math.min(1, dot(from, to))), angle = Math.acos(cos), n = Math.max(2, Math.ceil(angle / DEG / DRAW.step) + 1);
  if (angle < 1e-6) return [along(centre, from, radius), along(centre, to, radius)];
  const out: V3[] = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1), a = Math.sin((1 - t) * angle) / Math.sin(angle), b = Math.sin(t * angle) / Math.sin(angle);
    out.push(along(centre, [from[0] * a + to[0] * b, from[1] * a + to[1] * b, from[2] * a + to[2] * b], radius));
  }
  return out;
}
/** The arrowheads of an angle's arc, as open heads of two strokes each: at its two ends, pointing outward along it; for
 *  a narrow angle outside it, pointing in, each on a short tail (as a narrow dimension is drawn). None for no angle. */
function arrowheads(centre: V3, from: V3, to: V3, radius: number): V3[][] {
  const cos = Math.max(-1, Math.min(1, dot(from, to))), angle = Math.acos(cos), across = sub(to, along([0, 0, 0], from, cos));
  if (angle < 1e-4 || size(across) < 1e-9) return [];
  const e1 = from, e2 = unit(across), length = Math.max(DRAW.arrow[0], Math.min(DRAW.arrow[1], radius * DRAW.arrow[2])), outside = angle * radius < 4 * length;
  const at = (t: number): V3 => along(along(centre, e1, radius * Math.cos(t)), e2, radius * Math.sin(t));
  const out: V3[][] = [];
  for (const [t, forward] of [[0, -1], [angle, 1]] as const) {
    // the head's point is on the end of the arc; `way` is the direction it points in, along the arc
    const tip = at(t), way = forward * (outside ? -1 : 1);
    const tangent: V3 = [(-e1[0] * Math.sin(t) + e2[0] * Math.cos(t)) * way, (-e1[1] * Math.sin(t) + e2[1] * Math.cos(t)) * way, (-e1[2] * Math.sin(t) + e2[2] * Math.cos(t)) * way];
    const radial = unit(sub(tip, centre)), back = along(tip, tangent, -length);
    out.push([along(back, radial, length * DRAW.arrow[3]), tip, along(back, radial, -length * DRAW.arrow[3])]);
    if (outside) out.push([tip, at(t + forward * 2.2 * length / radius)]);
  }
  return out;
}
const sweep = (from: number, to: number): number[] => { const n = Math.max(1, Math.ceil(Math.abs(to - from) / DRAW.step)); return Array.from({ length: n + 1 }, (_, k) => from + (to - from) * k / n); };
/** A fan of triangles from the first point over the others. */
function fan(of: RoomSurface["of"], points: V3[]): RoomSurface {
  const index: number[] = [];
  for (let k = 1; k + 1 < points.length; k++) index.push(0, k, k + 1);
  return { of, positions: points.flat(), index };
}

/** The drawing of one finding in the room, for the picked eye (the worst when none is named). */
export function roomShapes(f: Finding, picked = worstEye(f), names?: Names): RoomShapes {
  const index = f.values[picked] ? picked : worstEye(f), pv = f.values[index]!, zone = zone3(f, pv), edges = zoneEdges(f);
  const lines: RoomLine[] = [], surfaces: RoomSurface[] = [], labels: RoomLabel[] = [];
  const toSeat = planeAxes({ plane: "side", reference: f.figure.reference }, pv).u, arc = arc3(f, index);
  const eyes: RoomEye[] = eyePoints(f).map(e => ({ ...e, picked: e.index === index, says: sayEye(e, names) + " · " + sayValue(f, f.values[e.index]!.value) + " · " + e.word }));

  if (zone.shape === "cones") {
    // ---- a vertical angle: the horizontal plane through the target and the cone at the limit angle above it, as
    //      sectors about the direction to the seat; the limit's lines in the vertical plane through the picked eye
    const A = zone.apex, R = Math.max(DRAW.least, DRAW.beyond * Math.max(...f.values.map(v => size(sub(v.at, A)))));
    const point = (elevation: number, round: number, r = R): V3 => { const h = turned(toSeat, round), c = Math.cos(elevation * DEG); return [A[0] + r * c * h[0], A[1] + r * c * h[1], A[2] + r * Math.sin(elevation * DEG)]; };
    const rounds = sweep(-DRAW.spread, DRAW.spread);
    for (const edge of edges) {
      if (edge.shape !== "ray") continue;
      const rim = rounds.map(a => point(edge.deg, a));
      if (edge.band === "limit") {
        surfaces.push(fan("limit", [A, ...rim]));
        lines.push({ style: "edge", band: "limit", points: [point(edge.deg, -DRAW.spread), A, point(edge.deg, DRAW.spread)] }, { style: "edge", band: "limit", points: rim });
      }
      lines.push({ style: edge.band, band: edge.band, points: [A, point(edge.deg, 0)] });
      labels.push({ text: edge.says, role: edge.band, at: point(edge.deg, 0), away: A });
    }
    // the zone's section in the picked eye's plane, closed at its far end
    const [lo, hi] = zone.limit;
    if (drawable(f.measure, lo) && drawable(f.measure, hi)) lines.push({ style: "thin", points: sweep(lo, hi).map(e => point(e, 0)) });
  } else if (zone.shape === "wedge") {
    // ---- an angle in plan: a vertical-sided wedge about the reference, as a flat sector at the picked eye's height,
    //      with its footprint on the floor
    const A = zone.apex, h = pv.at[2], A1: V3 = [A[0], A[1], h], A0: V3 = [A[0], A[1], DRAW.floor];
    const R = Math.max(DRAW.least, DRAW.beyond * Math.max(...f.values.map(v => Math.hypot(v.at[0] - A[0], v.at[1] - A[1]))));
    const [lo, hi] = [Math.max(-180, zone.limit[0]), Math.min(180, zone.limit[1])], whole = hi - lo >= 360;
    const point = (deg: number, base = A1, r = R): V3 => along(base, turned(zone.reference, deg), r);
    const rim = sweep(lo, hi).map(d => point(d)), floor = sweep(lo, hi).map(d => point(d, A0));
    surfaces.push(fan("zone", [A1, ...rim]));
    lines.push({ style: "edge", points: rim }, { style: "floor", points: whole ? floor : [A0, ...floor, A0] });
    for (const edge of edges) {
      if (edge.shape !== "ray") continue;
      lines.push({ style: edge.band, band: edge.band, points: [A1, point(edge.deg)] });
      labels.push({ text: edge.says, role: edge.band, at: point(edge.deg), away: A1 });
      if (edge.band === "limit") lines.push({ style: "floor", points: [point(edge.deg, A0), point(edge.deg)] });
    }
    // the reference: the display's normal, or the axis the zone is laid about, through the apex
    lines.push({ style: "centre", points: [point(0, A1, -0.12 * R), point(0, A1, R * 1.07)] });
    // the apex stands under (or over) the target point: a thin line joins them, down to the floor
    lines.push({ style: "thin", points: [[A[0], A[1], Math.max(A[2], h)], A0] });
  } else {
    // ---- a distance: the near (and far) limit as a patch of a sphere about the target point, toward the seat
    const C = zone.centre, d = sub(pv.at, C), rise = Math.atan2(d[2], Math.hypot(d[0], d[1])) / DEG;
    const point = (r: number, elevation: number, round: number): V3 => { const hd = turned(toSeat, round), c = Math.cos(elevation * DEG); return [C[0] + r * c * hd[0], C[1] + r * c * hd[1], C[2] + r * Math.sin(elevation * DEG)]; };
    const e0 = Math.max(-80, rise - DRAW.shellRise), e1 = Math.min(80, rise + DRAW.shellRise), rounds = sweep(-DRAW.shellSpread, DRAW.shellSpread), rises = sweep(e0, e1);
    for (const edge of edges) {
      if (edge.shape !== "arc") continue;
      const r = edge.radius;
      if (edge.band === "limit") {
        const positions: number[] = [], indexOf: number[] = [];
        for (const e of rises) for (const a of rounds) positions.push(...point(r, e, a));
        const w = rounds.length;
        for (let i = 0; i + 1 < rises.length; i++) for (let j = 0; j + 1 < w; j++) { const k = i * w + j; indexOf.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
        surfaces.push({ of: "limit", positions, index: indexOf });
        lines.push({ style: "edge", band: "limit", points: [...rounds.map(a => point(r, e0, a)), ...rises.map(e => point(r, e, DRAW.shellSpread)), ...[...rounds].reverse().map(a => point(r, e1, a)), ...[...rises].reverse().map(e => point(r, e, -DRAW.shellSpread))] });
        lines.push({ style: "edge", band: "limit", points: rounds.map(a => point(r, rise, a)) });
      }
      // the limit in the vertical plane through the picked eye: the arc the 2D figure draws
      lines.push({ style: edge.band, band: edge.band, points: rises.map(e => point(r, e, 0)) });
      labels.push({ text: edge.says, role: edge.band, at: point(r, e1, 0), away: C });
    }
  }

  // ---- the measured line, and the angle with its reference line (an angle at a display is taken in plan: there the
  //      measured line is the level one from under the target to the eye, and the line of sight itself is a thin one)
  lines.push({ style: arc?.at === "target" ? "thin" : "sight", points: [pv.at, pv.to] });
  if (arc) {
    const reach = arc.at === "eye" ? size(sub(pv.to, pv.at)) : Math.hypot(pv.at[0] - arc.centre[0], pv.at[1] - arc.centre[1]);
    const radius = Math.max(0.12, reach * (arc.at === "eye" ? 0.62 : 0.4)), curve = arcPoints(arc.centre, arc.from, arc.to, radius);
    lines.push({ style: "thin", points: curve }, ...arrowheads(arc.centre, arc.from, arc.to, radius).map(points => ({ style: "thin" as const, points })));
    if (arc.at === "eye") lines.push({ style: "centre", points: [along(arc.centre, arc.from, -0.1), along(arc.centre, arc.from, reach * 1.1)] });
    // the measured line in the plane of the angle, where the sight line itself is not in it
    else lines.push({ style: "sight", points: [arc.centre, pv.at] });
    // the value: beyond the arc for an open angle; for a narrow one beside it, on the reference's side, clear of both lines
    const mid = curve[Math.floor(curve.length / 2)]!, across = sub(arc.to, along(arc.from, arc.from, dot(arc.from, arc.to) - 1));
    const aside = size(across) > 1e-6 ? unit(across) : f.measure === "elevation" ? UP : left(arc.from);
    labels.push({ text: sayMeasured(f, index), role: "value", at: mid, away: Math.abs(arc.deg) < DRAW.narrow ? along(mid, aside, 1) : arc.centre });
  } else {
    const mid = along(pv.at, sub(pv.to, pv.at), 0.3);
    labels.push({ text: sayMeasured(f, index), role: "value", at: mid, away: along(mid, UP, -1) });
  }

  // ---- how far the picked eye is from the nearest limit of an angle: the reply's distance, as a line to that limit
  const margin = f.unit === "deg" ? limitMargin(f, index) : null;
  if (margin && Math.abs(margin.mm) >= 1) {
    // (a plan has no height: there the line is level, at the eye's own)
    const end = toRoom(f.figure, margin.to, pv), from = pv.at, to: V3 = f.figure.plane === "plan" ? [end[0], end[1], from[2]] : end;
    lines.push({ style: "thin", points: [from, to] });
    labels.push({ text: margin.says + (margin.mm < 0 ? " beyond the limit" : " to the limit"), role: "note", at: along(from, sub(to, from), 0.5), away: pv.to });
  }

  const all = [...lines.flatMap(l => l.points), ...eyes.map(e => e.room), pv.to];
  const box: [V3, V3] = [[0, 1, 2].map(k => Math.min(...all.map(p => p[k]!))) as V3, [0, 1, 2].map(k => Math.max(...all.map(p => p[k]!))) as V3];
  return { measure: f.measure, plane: f.figure.plane, zone, lines, surfaces, labels, eyes, picked: index, target: pv.to, arc, box, toSeat };
}

// ---------------------------------------------------------------------------------------------- nothing selected
export interface SummaryEye {
  seat: string; eye: CheckValue["eye"]; posture: CheckValue["posture"]; room: V3;
  /** outside in any finding of this seat (by more than the model range) */
  outside: boolean;
  /** the finding this eye opens, and its index among that finding's values: the first (the reply lists the worst
   *  first) in which this eye is outside, else too close to call, else the seat's first */
  finding: number; index: number;
  says: string;
}
/** The checked eyes of every seat, for the room with no finding selected. */
export function summaryEyes(reply: Pick<CheckReply, "findings" | "seats" | "handles">): SummaryEye[] {
  const out: SummaryEye[] = [];
  for (const seat of reply.seats) for (const eye of seat.eyes) {
    const own = reply.findings.map((f, finding) => ({ f, finding, index: f.values.findIndex(v => v.eye === eye.eye && v.posture === eye.posture) })).filter(x => x.f.key.subject.eye === seat.seat && x.index >= 0);
    if (!own.length) continue;
    const word = (w: CheckValue["word"]) => own.find(x => x.f.values[x.index]!.word === w);
    const outside = word("outside"), chosen = outside ?? word("too close to call") ?? own[0]!;
    out.push({ seat: seat.seat, eye: eye.eye, posture: eye.posture, room: eye.at, outside: !!outside, finding: chosen.finding, index: chosen.index,
      says: sayEye(eye, reply) + (outside ? " · outside in " + own.filter(x => x.f.values[x.index]!.word === "outside").length + " of " + own.length + " checks" : " · no check outside") });
  }
  return out;
}

/** What the room shows of the viewing check: the reply, and the selected finding with its picked eye (null: the quiet
 *  summary of the checked eyes). Made by the panel (assess-view.ts), drawn by the room (room-view.ts). */
export interface AssessShown {
  reply: CheckReply;
  selection: { index: number; eye: number } | null;
  /** the selected finding's drawing in the room */
  shapes: RoomShapes | null;
  /** pixels of the drawing covered by the finding's card at its left and right edge: the view frames the finding in
   *  the part left free */
  cover: { left: number; right: number };
  /** the same in the plan, as elements: `at` gives the pixel of a room point (east, north), `scale` pixels per metre,
   *  `size` the plan's width and height in pixels */
  plan(at: (x: number, y: number) => [number, number], scale: number, size: [number, number]): SVGElement | null;
  /** a mark of the room was chosen: that finding and that eye */
  pick(finding: number, eye: number): void;
}
/** The one line that says what the marks in the room are. Fixed words and the scene version. */
export const stamp = (reply: Pick<CheckReply, "sceneVersion">) => "Viewing check, model only · draft checks · scene version " + reply.sceneVersion;
