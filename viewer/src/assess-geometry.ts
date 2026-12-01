// The shapes of a viewing-check finding as numbers, with no drawing in them: from `finding.figure` and
// `finding.values` to the zone's edges, the eyes, the sight line, where its dimension goes and how far the nearest limit
// is. Everything is given in the figure's plane (u, v in metres from the apex, the target point) and, where it has a
// place there, in the room (metres, z up). The 2D figure (assess-figure.ts) lays these out on its sheet; a drawing in
// the room can use the same numbers. Also the numbers as text, written as the reply's own text writes them.
//
//   plane     side view: u is horizontal, from the target toward the eye; v is up
//             plan:      u is `figure.reference`; v is 90° counter-clockwise from it, seen from above
//   angles    degrees from +u toward +v, as in `figure.zone`
//
// Pure: no DOM, no three.js, no state.
import type { MeasureKind, P2, V3 } from "../../shared/assess/measures.ts";
import { ASSESS } from "../../shared/assess/params.ts";
import type { CheckReply, CheckValue, Figure, Finding } from "../../shared/assess/reply.ts";

export const DEG = Math.PI / 180;
const R = ASSESS.rounding, digits = (step: number) => Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));

// ---------------------------------------------------------------------------------------------- numbers as text
/** A true minus sign for a drawing. */
export const typeset = (s: string) => s.replace(/-/g, "−");
const SIGNED: MeasureKind[] = ["elevation", "plan-angle"];
export const millimetres = (metres: number) => Math.round(metres * 1000 / R.length) * R.length + " mm";
/** A measured value: +3.5°, 868 mm, 1.76 ×. */
export function sayValue(f: Pick<Finding, "unit" | "measure">, value: number): string {
  if (f.unit === "deg") return typeset((SIGNED.includes(f.measure) && value > 0 ? "+" : "") + value.toFixed(digits(R.angle))) + "°";
  return f.unit === "m" ? millimetres(value) : value.toFixed(digits(R.ratio)) + " ×";
}
/** The reply's own names for what its sentences speak of. */
export type Names = Pick<CheckReply, "handles">;
/** An eye's name as the reply's text has it: "women-p5", and for the person seated in the scene the server's handle
 *  ("placed person 2"), never the id in `placed:<person id>`. */
export function eyeName(eye: CheckValue["eye"], names?: Names): string {
  if (!eye.startsWith("placed:")) return eye;
  const id = eye.slice("placed:".length);
  return Object.entries(names?.handles ?? {}).find(([handle, of]) => of === id && handle.startsWith("placed person "))?.[0] ?? "placed person";
}
/** An eye as the reply's text names it: "women-p5 relaxed", "placed person 2". */
export const sayEye = (v: Pick<CheckValue, "eye" | "posture">, names?: Names) => v.posture === "as placed" ? eyeName(v.eye, names) : v.eye + " " + v.posture;
/** The eye a finding is shown for when none is picked: the one nearest to, or furthest beyond, a limit. */
export function worstEye(f: Finding): number {
  let best = 0;
  f.values.forEach((v, n) => { if ((v.marginMm ?? Infinity) < (f.values[best]!.marginMm ?? Infinity)) best = n; });
  return best;
}

// ---------------------------------------------------------------------------------------------- the plane and the room
/** A direction in the plane, as a unit vector. */
export const direction = (deg: number): P2 => [Math.cos(deg * DEG), Math.sin(deg * DEG)];
/** The room directions of the plane's two axes (unit vectors). A side view is the vertical plane through an eye and its
 *  target point, so each eye has its own by a fraction of a degree: name the eye (`of`) to get that one; without it,
 *  the figure's (the first eye's). A plan's axes are the same for every eye. */
export function planeAxes(figure: Pick<Figure, "plane" | "reference">, of?: Pick<CheckValue, "at" | "to">): { u: V3; v: V3 } {
  let u = figure.reference;
  if (figure.plane === "side" && of) { const dx = of.at[0] - of.to[0], dy = of.at[1] - of.to[1], d = Math.hypot(dx, dy); if (d > 1e-9) u = [dx / d, dy / d, 0]; }
  return { u, v: figure.plane === "side" ? [0, 0, 1] : [-u[1], u[0], 0] };
}
/** A point of the plane in the room. Without an eye: from the apex, along the figure's axes (the zone's edges). With an
 *  eye (`of`): from that eye's own target point, along that eye's axes (a distance to a display is measured to each
 *  eye's own nearest point). A plan has no height: its points come out at the height of the point they are taken from.
 *  An eye itself is `value.at`: use that, it is the witness. */
export function toRoom(figure: Pick<Figure, "plane" | "reference" | "apex">, [pu, pv]: P2, of?: Pick<CheckValue, "at" | "to">): V3 {
  const { u, v } = planeAxes(figure, of), origin = of?.to ?? figure.apex;
  return [origin[0] + pu * u[0] + pv * v[0], origin[1] + pu * u[1] + pv * v[1], origin[2] + pu * u[2] + pv * v[2]];
}

// ---------------------------------------------------------------------------------------------- the zone's edges
/** Whether an end of a wedge is a line to draw: an open end of a band is not (the zone gives it as ±180°, or ±90° for
 *  a vertical angle). */
export const drawable = (kind: MeasureKind, deg: number) => Math.abs(deg) < 180 && !(kind === "elevation" && Math.abs(deg) >= 90);
/** What a drawn direction stands for in the check's own terms: the end of the band, as text. */
export function edgeValue(kind: MeasureKind, deg: number): string {
  const x = kind === "elevation" ? 0 - deg : kind === "normal-angle" ? Math.abs(deg) : deg;
  return typeset((SIGNED.includes(kind) && x > 0 ? "+" : "") + String(Number(x.toFixed(digits(R.angle))) + 0)) + "°";
}
export type ZoneEdge =
  /** a ray from the apex: its angle, its unit direction in the plane, and the band's end it stands for ("−40°") */
  | { band: "limit" | "preferred"; shape: "ray"; deg: number; direction: P2; says: string }
  /** an arc about the apex: its radius in metres, and the band's end it stands for ("500 mm", "816 mm (0.5 ×)") */
  | { band: "limit" | "preferred"; shape: "arc"; radius: number; says: string };
/** The lines that bound the zone, drawn from the target: the limit's and, where the check has one, the preferred band's. */
export function zoneEdges(f: Pick<Finding, "figure" | "measure" | "unit" | "limit" | "preferred">): ZoneEdge[] {
  const zone = f.figure.zone, out: ZoneEdge[] = [];
  for (const band of ["limit", "preferred"] as const) {
    const ends = zone[band];
    if (!ends) continue;
    if (zone.shape === "ring") {
      for (const radius of ends) if (radius !== null && radius > 0)
        out.push({ band, shape: "arc", radius, says: millimetres(radius) + (f.unit === "ratio" ? " (" + String(Number((f[band]?.min ?? f[band]?.max ?? 0).toFixed(digits(R.ratio)))) + " ×)" : "") });
    } else for (const deg of new Set(ends as [number, number])) if (drawable(f.measure, deg))
      out.push({ band, shape: "ray", deg, direction: direction(deg), says: edgeValue(f.measure, deg) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- the eyes and the sight line
export interface EyePoint {
  /** the index in `finding.values` */
  index: number; eye: CheckValue["eye"]; posture: CheckValue["posture"];
  /** the word shown (with "too close to call"), and the word of the plain comparison */
  word: CheckValue["word"]; nominal: CheckValue["nominal"];
  /** in the plane, metres from the eye's own target point; in the room; and that target point in the room */
  plane: P2; room: V3; to: V3;
}
export const eyePoints = (f: Pick<Finding, "values">): EyePoint[] =>
  f.values.map((v, index) => ({ index, eye: v.eye, posture: v.posture, word: v.word, nominal: v.nominal, plane: v.inPlane, room: v.at, to: v.to }));

export interface SightLine {
  index: number;
  /** from the eye to the target point: in the plane (the target point is the origin) and in the room */
  plane: [P2, P2]; room: [V3, V3];
  /** the measured value as text ("+3.5°"), and with the eye before it ("women-p5 relaxed · +3.5°") */
  says: string; label: string;
}
/** The measured line of one eye (the worst eye when none is named). */
export function sightLine(f: Finding, index = worstEye(f), names?: Names): SightLine | null {
  const v = f.values[index];
  if (!v) return null;
  const says = sayValue(f, v.value);
  return { index, plane: [v.inPlane, [0, 0]], room: [v.at, v.to], says, label: sayEye(v, names) + " · " + says };
}

export type DimensionAnchor =
  /** an angle: at the eye or at the target, from the reference direction to the measured line (unit vectors in the
   *  plane). At the eye the reference is the horizontal toward the target, or the forward axis; at the target it is
   *  the display's normal. */
  | { kind: "angle"; at: "eye" | "target"; centre: P2; from: P2; to: P2; says: string }
  /** a length: along the sight line, from the eye to the target point */
  | { kind: "length"; from: P2; to: P2; says: string };
/** Where the dimension of an eye's value belongs, in the plane. */
export function dimensionAnchor(f: Finding, index = worstEye(f)): DimensionAnchor | null {
  const v = f.values[index];
  if (!v) return null;
  const [pu, pv] = v.inPlane, r = Math.hypot(pu, pv) || 1, says = sayValue(f, v.value) + (v.also?.distanceMm !== undefined ? " · " + v.also.distanceMm + " mm" : "");
  if (f.unit !== "deg") return { kind: "length", from: v.inPlane, to: [0, 0], says };
  return f.reference.from === "eye" && f.reference.direction !== null
    ? { kind: "angle", at: "eye", centre: v.inPlane, from: [-1, 0], to: [-pu / r, -pv / r], says }
    : { kind: "angle", at: "target", centre: [0, 0], from: [1, 0], to: [pu / r, pv / r], says };
}

export interface LimitMargin {
  /** from the eye to the nearest point of a limit, along the direction the reply counts the distance in */
  from: P2; to: P2;
  /** the reply's distance: positive inside the limits, negative beyond them; and its size as text ("54 mm") */
  mm: number; says: string;
}
/** How far an eye is from the nearest limit, as a line in the plane: sideways or up and down for an angle (at the eye's
 *  own distance from the target), along the sight line for a distance. Null where the reply gives no distance, or where
 *  the plane's own distance does not agree with the reply's (then nothing should be drawn). */
export function limitMargin(f: Finding, index = worstEye(f)): LimitMargin | null {
  const v = f.values[index];
  if (!v || v.marginMm === null) return null;
  const [u, w] = v.inPlane, zone = f.figure.zone, found: P2[] = [];
  if (zone.shape === "wedge") { for (const deg of zone.limit) if (drawable(f.measure, deg) && Math.abs(deg) < 90 && u > 0) found.push([u, u * Math.tan(deg * DEG)]); }
  else { const r = Math.hypot(u, w); for (const end of zone.limit) if (end !== null && end > 0 && r > 0) found.push([u * end / r, w * end / r]); }
  const best = found.sort((a, b) => Math.hypot(a[0] - u, a[1] - w) - Math.hypot(b[0] - u, b[1] - w))[0];
  if (!best || Math.abs(Math.hypot(best[0] - u, best[1] - w) * 1000 - Math.abs(v.marginMm)) > 2 + Math.abs(v.marginMm) * 0.01) return null;
  return { from: v.inPlane, to: best, mm: v.marginMm, says: Math.abs(v.marginMm) + " mm" };
}
