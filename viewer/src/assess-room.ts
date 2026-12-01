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
import { dot, left, sub, type V3 } from "../../shared/assess/measures.ts";
import { ASSESS } from "../../shared/assess/params.ts";
import type { CheckReply, CheckValue, Finding } from "../../shared/assess/reply.ts";
import { DEG, drawable, eyePoints, limitMargin, planeAxes, sayEnd, sayEye, sayValue, toRoom, zoneEdges, type EyePoint, type Names } from "./assess-geometry.ts";
import type { FrameView } from "./room-orbit-renderer.ts";

const along = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const size = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const n = size(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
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
export function arc3(f: Finding, index: number): Arc3 | null {
  const v = f.values[index]!;
  if (f.unit !== "deg") return null;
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
/** A finding's limit in the reply's own form, each end written as the zone's lines are labelled: "−40° to 0°",
 *  "−35° to +35°", "at most 30°", "at least 500 mm"; a ratio with its length ("at least 816 mm (0.5 ×)"). For a
 *  distance "at least" and "at most" go by which end's arc is drawn. */
export function sayLimit(f: Pick<Finding, "figure" | "measure" | "unit" | "limit" | "preferred">): string {
  const b = f.limit, end = (x: number) => sayEnd(f.measure, x);
  if (f.unit === "deg") return b.min !== undefined && b.max !== undefined ? end(b.min) + " to " + end(b.max) : b.min !== undefined ? "at least " + end(b.min) : "at most " + end(b.max ?? 0);
  const arcs = zoneEdges(f).flatMap(e => e.band === "limit" && e.shape === "arc" ? [e] : []);
  return arcs.length === 2 ? arcs[0]!.says + " to " + arcs[1]!.says : arcs[0] ? (arcs[0].end === "min" ? "at least " : "at most ") + arcs[0].says : "";
}
/** The picked eye's value with the limit beside it: "+3.5° · limit −40° to 0°", "849 mm · limit at least 500 mm". */
export function sayMeasured(f: Finding, index: number): string {
  const v = f.values[index]!;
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
/** A light surface of a drawing, as triangles over `positions` (x, y, z per point): the limit's own surface (a cone,
 *  the horizontal plane, a sphere), or for a wedge the zone itself, cut level at the picked eye's height. */
export interface RoomSurface { positions: number[]; index: number[] }
export interface RoomLabel {
  text: string; role: "limit" | "preferred" | "value" | "note";
  /** the point it belongs to, and a point it is pushed away from on the screen (the geometry it describes) */
  at: V3; away: V3;
}
export interface RoomEye extends EyePoint { picked: boolean; says: string }
export interface RoomShapes {
  zone: Zone3;
  lines: RoomLine[]; surfaces: RoomSurface[]; labels: RoomLabel[];
  eyes: RoomEye[];
  /** the point the value was measured to, where the crosshair goes */
  target: V3;
  /** everything drawn lies in this box */
  box: [V3, V3];
  /** how a camera frames it: along the horizontal direction from the target toward the picked eye; a vertical angle
   *  from the side, a distance's shell from behind the seat, an angle in plan from above; the points that should not
   *  be covered, and the objects that hold the drawing (the seat's station and the target's) */
  frame: FrameView;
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
function fan(points: V3[]): RoomSurface {
  const index: number[] = [];
  for (let k = 1; k + 1 < points.length; k++) index.push(0, k, k + 1);
  return { positions: points.flat(), index };
}

/** The drawing of one finding in the room, for the picked eye. */
export function roomShapes(f: Finding, index: number, names: Names): RoomShapes {
  const pv = f.values[index]!, zone = zone3(f, pv), edges = zoneEdges(f);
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
        surfaces.push(fan([A, ...rim]));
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
    surfaces.push(fan([A1, ...rim]));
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
        surfaces.push({ positions, index: indexOf });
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
  const frame: FrameView = { along: toSeat, from: zone.shape === "shell" ? "behind" : zone.shape === "cones" ? "side" : "above",
    see: [...eyes.map(e => e.room), pv.to, ...labels.map(l => l.at)], own: [f.key.subject.eye, f.key.subject.target.split("/")[0]!], standing: ASSESS.view.standing_half_width };
  return { zone, lines, surfaces, labels, eyes, target: pv.to, box, frame };
}

// ---------------------------------------------------------------------------------------------- nothing selected
export interface SummaryEye {
  seat: string; eye: CheckValue["eye"]; posture: CheckValue["posture"]; room: V3;
  /** the worst word this eye has in any finding of its seat: outside (by more than the model range), too close to
   *  call (within the model range of a limit), or neither (null) */
  word: "outside" | "too close to call" | null;
  /** the finding this eye opens, and its index among that finding's values: the first (the reply lists the worst
   *  first) in which this eye has that word; with neither, the seat's first */
  finding: number; index: number;
  says: string;
}
const WORST = ["outside", "too close to call"] as const;
/** The checked eyes of every seat, for the room with no finding selected: in drawing order, the worst last (on top
 *  where marks lie on each other). */
export function summaryEyes(reply: Pick<CheckReply, "findings" | "seats" | "handles">): SummaryEye[] {
  const out: SummaryEye[] = [];
  for (const seat of reply.seats) for (const eye of seat.eyes) {
    const own = reply.findings.map((f, finding) => ({ finding, index: f.values.findIndex(v => v.eye === eye.eye && v.posture === eye.posture), f })).filter(x => x.f.key.subject.eye === seat.seat && x.index >= 0);
    if (!own.length) continue;
    const having = (w: CheckValue["word"]) => own.filter(x => x.f.values[x.index]!.word === w);
    const word = WORST.find(w => having(w).length) ?? null, chosen = word ? having(word)[0]! : own[0]!;
    out.push({ seat: seat.seat, eye: eye.eye, posture: eye.posture, room: eye.at, word, finding: chosen.finding, index: chosen.index,
      says: sayEye(eye, reply) + " · " + (word ? word + " in " + having(word).length + " of " + own.length + " checks" : "no check outside or too close to call") });
  }
  const rank = (e: SummaryEye) => e.word === null ? 0 : e.word === "outside" ? 2 : 1;
  return out.sort((a, b) => rank(a) - rank(b));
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
  /** the same in the plan, as elements: `at` gives the pixel of a room point (east, north), `size` the plan's width
   *  and height in pixels */
  plan(at: (x: number, y: number) => [number, number], size: [number, number]): SVGElement | null;
  /** a mark of the room was chosen: that finding and that eye */
  pick(finding: number, eye: number): void;
  /** Escape on a mark of the room: the finding's card closes */
  close(): void;
}
/** The one line that says what the marks in the room are. Fixed words and the scene version. */
export const stamp = (reply: Pick<CheckReply, "sceneVersion">) => "Viewing check, model only · draft checks · scene version " + reply.sceneVersion;
