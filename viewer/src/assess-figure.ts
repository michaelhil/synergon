// The figure of one finding of the viewing check (assessment.check): a pure drawing of `finding.figure` and
// `finding.values`, in the plane the reply names, set out like a sheet of an engineering drawing.
//
//   main view     to scale: the zone drawn from the target (limit solid, preferred band dashed and hatched), the target
//                 with a crosshair and a simple profile of the screen, the centre line, every checked eye as a mark, the
//                 measured sight line of the picked eye with its dimension, the distance to the nearest limit
//   detail A      the checked eyes enlarged, each with its item number
//   list of eyes  one row per item: mark, eye, posture, sitting eye height, value, word, distance to the nearest limit
//   title block   the check, its source and state, the pair, the scene version and the fingerprint
//
// figureMarks() returns marks as data (tag, attributes, text): no markup is made from strings. renderMarks() builds
// the SVG with createElementNS and puts every text in with textContent. Names written by people (labels) reach the
// drawing only as such text. Every colour, weight and dash is a class whose rule reads the --as-* tokens of room.css.
import type { MeasureKind, P2 } from "../../shared/assess/measures.ts";
import { ASSESS } from "../../shared/assess/params.ts";
import type { CheckReply, CheckValue, Finding } from "../../shared/assess/reply.ts";

export interface Mark { tag: string; attrs: Record<string, string>; text?: string; kids: Mark[] }
type Kid = Mark | Mark[] | null | false | undefined;
type Pt = [number, number];
interface Field { x: number; y: number; w: number; h: number }
/** A view: a field of the sheet, and where a point of the figure's plane (u, v in metres from the apex) lands in it. */
interface View extends Field { name: "main" | "detail"; s: number; o: Pt; ux: Pt; vx: Pt; clip: string }

const DEG = Math.PI / 180, MINUS = "\u2212";
/** The sheet: its width, the height of the two views, and of the strip under each with its name and scale bar. */
const W = 560, VIEWS = 286, CAPTION = 22;
const R = ASSESS.rounding, digits = (step: number) => Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
const n2 = (x: number) => String(Math.round(x * 100) / 100 + 0);
const el = (tag: string, attrs: Record<string, string | number | undefined> = {}, ...kids: Kid[]): Mark =>
  ({ tag, attrs: Object.fromEntries(Object.entries(attrs).filter(e => e[1] !== undefined).map(([k, v]) => [k, typeof v === "number" ? n2(v) : v as string])), kids: kids.flat().filter((k): k is Mark => !!k) });
const text = (p: Pt, s: string, cls: string, anchor: "start" | "middle" | "end" = "start"): Mark =>
  ({ ...el("text", { x: p[0], y: p[1], class: cls, "text-anchor": anchor === "start" ? undefined : anchor }), text: s });
const line = (a: Pt, b: Pt, cls: string) => el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: cls });
const add = (a: Pt, b: Pt, k = 1): Pt => [a[0] + b[0] * k, a[1] + b[1] * k];
const span = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a: Pt, b: Pt): Pt => { const d = span(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const normal = (d: Pt): Pt => [-d[1], d[0]];
const within = (f: Field, p: Pt, inset = 0) => p[0] >= f.x + inset && p[0] <= f.x + f.w - inset && p[1] >= f.y + inset && p[1] <= f.y + f.h - inset;
/** The width a label takes, near enough to keep labels off each other and inside their cells. */
const wide = (s: string, size = 10) => s.length * size * 0.54;
/** Headings are capitals, spaced out: wider for their size. */
const wideCaps = (s: string, size = 8.6) => s.length * size * 0.76;
const cut = (s: string, width: number, size = 10) => { const n = Math.max(4, Math.floor(width / (size * 0.54))); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };

// ---- labels are kept off each other: the room a text takes, and whether two meet
interface Box { x0: number; y0: number; x1: number; y1: number }
const boxAt = (p: Pt, label: string, size = 10): Box => ({ x0: p[0] - wide(label, size) / 2 - 3, x1: p[0] + wide(label, size) / 2 + 3, y0: p[1] - size * 0.75, y1: p[1] + size * 0.75 });
const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const boxOfField = (f: Field, grow = 0): Box => ({ x0: f.x - grow, y0: f.y - grow, x1: f.x + f.w + grow, y1: f.y + f.h + grow });
/** The room taken by the texts among some marks (their anchor read from the mark). */
function textBoxes(marks: Mark[]): Box[] {
  const out: Box[] = [];
  const walk = (m: Mark) => {
    if (m.tag === "text" && m.text) {
      const x = Number(m.attrs.x), y = Number(m.attrs.y) - 3.6, w = wide(m.text, 10.5), anchor = m.attrs["text-anchor"];
      out.push(boxAt([anchor === "end" ? x - w / 2 : anchor === "middle" ? x : x + w / 2, y], m.text, 10.5));
    }
    m.kids.forEach(walk);
  };
  marks.forEach(walk);
  return out;
}

// ---- numbers as the reply's text writes them (a true minus sign in the drawing)
const SIGNED: MeasureKind[] = ["elevation", "plan-angle"];
const typeset = (s: string) => s.replace(/-/g, MINUS);
const millimetres = (metres: number) => Math.round(metres * 1000 / R.length) * R.length + " mm";
/** A measured value: +3.5°, 868 mm, 1.76 ×. */
export function sayValue(f: Pick<Finding, "unit" | "measure">, value: number): string {
  if (f.unit === "deg") return typeset((SIGNED.includes(f.measure) && value > 0 ? "+" : "") + value.toFixed(digits(R.angle))) + "°";
  return f.unit === "m" ? millimetres(value) : value.toFixed(digits(R.ratio)) + " ×";
}
export const sayEye = (v: Pick<CheckValue, "eye" | "posture">) => v.posture === "as placed" ? v.eye : v.eye + " " + v.posture;
/** The eye a finding is shown for when none is picked: the one nearest to, or furthest beyond, a limit. */
export function worstEye(f: Finding): number {
  let best = 0;
  f.values.forEach((v, n) => { if ((v.marginMm ?? Infinity) < (f.values[best]!.marginMm ?? Infinity)) best = n; });
  return best;
}
/** The end of a band a drawn direction stands for, in the check's own terms. */
function rayValue(kind: MeasureKind, deg: number): string {
  const x = kind === "elevation" ? 0 - deg : kind === "normal-angle" ? Math.abs(deg) : deg;
  return typeset((SIGNED.includes(kind) && x > 0 ? "+" : "") + String(Number(x.toFixed(digits(R.angle))) + 0)) + "°";
}
const drawable = (kind: MeasureKind, deg: number) => Math.abs(deg) < 180 && !(kind === "elevation" && Math.abs(deg) >= 90);

// ---- views
const at = (V: View, [u, v]: P2): Pt => [V.o[0] + V.s * (u * V.ux[0] + v * V.vx[0]), V.o[1] + V.s * (u * V.ux[1] + v * V.vx[1])];
const heading = (V: View, deg: number): Pt => [Math.cos(deg * DEG) * V.ux[0] + Math.sin(deg * DEG) * V.vx[0], Math.cos(deg * DEG) * V.ux[1] + Math.sin(deg * DEG) * V.vx[1]];
/** Side view: the target on the right, the eyes on its left, up is up. Plan: the target at the top, the eyes below it,
 *  seen from above (not mirrored: v is 90° counter-clockwise from u). */
const axesOf = (plane: "side" | "plan"): { ux: Pt; vx: Pt } => plane === "side" ? { ux: [-1, 0], vx: [0, -1] } : { ux: [0, 1], vx: [1, 0] };
function fit(name: View["name"], field: Field, plane: "side" | "plan", points: P2[], pad: { l: number; r: number; t: number; b: number }, clip: string, most = Infinity, around = 0): View {
  const { ux, vx } = axesOf(plane), q = points.map(([u, v]): Pt => [u * ux[0] + v * vx[0], u * ux[1] + v * vx[1]]);
  const x0 = Math.min(...q.map(p => p[0])) - around, x1 = Math.max(...q.map(p => p[0])) + around, y0 = Math.min(...q.map(p => p[1])) - around, y1 = Math.max(...q.map(p => p[1])) + around;
  const w = field.w - pad.l - pad.r, h = field.h - pad.t - pad.b, s = Math.min(w / Math.max(x1 - x0, 1e-6), h / Math.max(y1 - y0, 1e-6), most);
  return { ...field, name, s, ux, vx, clip, o: [field.x + pad.l + w / 2 - s * (x0 + x1) / 2, field.y + pad.t + h / 2 - s * (y0 + y1) / 2] };
}
/** The part of a ray from `a` along `d` that lies inside a field: its two ends, or null. */
function inside(f: Field, a: Pt, d: Pt, inset = 0): [Pt, Pt] | null {
  let t0 = 0, t1 = Infinity;
  for (const [p, dp, lo, hi] of [[a[0], d[0], f.x + inset, f.x + f.w - inset], [a[1], d[1], f.y + inset, f.y + f.h - inset]] as const) {
    if (Math.abs(dp) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    const ta = (lo - p) / dp, tb = (hi - p) / dp;
    t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
  }
  return t1 > t0 && Number.isFinite(t1) ? [add(a, d, t0), add(a, d, t1)] : null;
}

// ---- small drawing parts
const arrow = (tip: Pt, d: Pt, cls = "as-arrow") => {
  const back = add(tip, d, -6.5), n = normal(d);
  return el("polygon", { class: cls, points: [tip, add(back, n, 1.9), add(back, n, -1.9)].map(p => n2(p[0]) + "," + n2(p[1])).join(" ") });
};
/** A dimension between two points: the line, its arrowheads (outside the points when they are close) and its text. */
function dimension(a: Pt, b: Pt, label: string, o: { offset?: Pt; side?: Pt; plain?: boolean; keep?: Field; at?: number } = {}): Mark[] {
  const out: Mark[] = [], shift = o.offset ?? [0, 0], p = add(a, shift), q = add(b, shift), d = unit(p, q), length = span(p, q);
  if (o.offset) for (const [from, to] of [[a, p], [b, q]] as const) { const e = unit(from, to); out.push(line(add(from, e, 3), add(to, e, 3), "as-extension")); }
  const side = o.side ?? normal(d), mid = add(p, d, length * (o.at ?? 0.5)), room = wide(label, 10.5) + 16;
  if (length >= 22) {
    if (!o.plain) out.push(line(p, q, "as-dim-line"));
    out.push(arrow(p, [-d[0], -d[1]]), arrow(q, d));
  } else {
    out.push(line(add(p, d, -13), add(q, d, 13), "as-dim-line"), arrow(p, d), arrow(q, [-d[0], -d[1]]));
  }
  // the text: beside the middle of the line where it fits, past its end otherwise
  const along = Math.abs(d[0]) > Math.abs(d[1]);
  const place = length >= room || !along ? add(mid, side, along ? 7 : wide(label, 10.5) / 2 + 7) : add(q, d, 9 + room / 2);
  const half = wide(label, 10.5) / 2 + 3, k = o.keep;
  if (k) place[0] = Math.max(k.x + half, Math.min(k.x + k.w - half, place[0])), place[1] = Math.max(k.y + 9, Math.min(k.y + k.h - 9, place[1]));
  out.push(text([place[0], place[1] + 3.6], label, "as-dim-text", "middle"));
  return out;
}
/** An angle at `c` from the direction d0 to the direction d1, drawn at radius r. */
function angle(c: Pt, d0: Pt, d1: Pt, r: number, label: string): Mark[] {
  const a0 = Math.atan2(d0[1], d0[0]), a1 = Math.atan2(d1[1], d1[0]);
  let turn = a1 - a0; while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
  const sign = turn >= 0 ? 1 : -1, p0 = add(c, d0, r), p1 = add(c, d1, r), length = Math.abs(turn) * r, out: Mark[] = [];
  const tangent = (d: Pt): Pt => [-d[1] * sign, d[0] * sign];
  // which side of the reference line the measured line is not on (for a zero angle: the side 90° clockwise on the sheet)
  const away: Pt = [d0[1] * sign, -d0[0] * sign];
  if (length >= 22) {
    out.push(el("path", { class: "as-dim-line", d: `M${n2(p0[0])} ${n2(p0[1])}A${n2(r)} ${n2(r)} 0 0 ${sign > 0 ? 1 : 0} ${n2(p1[0])} ${n2(p1[1])}` }));
    const chord = (from: Pt, to: Pt) => unit(from, to);
    // an arrowhead lies along the chord of its own length of arc, so that it sits on the arc
    const step = 6.5 / r, inner = (a: number): Pt => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
    out.push(arrow(p0, chord(inner(a0 + sign * step), p0)), arrow(p1, chord(inner(a1 - sign * step), p1)));
    const mid = a0 + turn / 2, at: Pt = [c[0] + (r + 15) * Math.cos(mid), c[1] + (r + 15) * Math.sin(mid)];
    out.push(text([at[0], at[1] + 3.6], label, "as-dim-text", "middle"));
  } else {
    if (length > 0.05) out.push(el("path", { class: "as-dim-line", d: `M${n2(p0[0])} ${n2(p0[1])}A${n2(r)} ${n2(r)} 0 0 ${sign > 0 ? 1 : 0} ${n2(p1[0])} ${n2(p1[1])}` }));
    const t0 = tangent(d0), t1 = tangent(d1);
    out.push(line(add(p0, t0, -13), p0, "as-dim-line"), arrow(p0, t0), line(p1, add(p1, t1, 13), "as-dim-line"), arrow(p1, [-t1[0], -t1[1]]));
    const at = add(p0, away, 21);
    out.push(text([at[0], at[1] + 3.6], label, "as-dim-text", "middle"));
  }
  return out;
}
/** An eye's mark. Its word: a small ink disc (inside), a ring (too close to call), a larger disc in the alert hue with
 *  a ring about it (outside). Its posture: bare (upright), a thin diamond about it (relaxed), a thin square about it (as
 *  placed). Eyes at one point of a plan lie on each other and still read: one disc, the frames of each. */
function eyeMark(p: Pt, v: Pick<CheckValue, "word" | "posture" | "eye">, n: number, size: number, key = false): Mark {
  const word = v.word === "outside" ? "outside" : v.word === "too close to call" ? "close" : "inside";
  const r = size * (word === "outside" ? 1.3 : word === "close" ? 1.25 : 1), outer = word === "outside" ? r + size * 0.9 : r;
  const ring = word === "outside" && el("circle", { class: "as-eye-ring", r: outer });
  const d = outer + size * 1.25, h = outer + size * 0.62;
  const posture = v.posture === "relaxed" ? el("path", { class: "as-eye-posture", d: `M0 ${n2(-d)}L${n2(d)} 0L0 ${n2(d)}L${n2(-d)} 0Z` })
    : v.posture === "as placed" ? el("rect", { class: "as-eye-posture", x: -h, y: -h, width: 2 * h, height: 2 * h }) : null;
  const shape = el("circle", { class: "as-eye-shape", r }), place = `translate(${n2(p[0])} ${n2(p[1])})`;
  if (n < 0) return el("g", { class: "as-key-eye as-eye-" + word, transform: place }, posture, ring, shape);
  return el("g", { class: (key ? "as-key-eye" : "as-eye") + " as-eye-" + word, "data-eye": String(n), "data-word": v.word, "data-posture": v.posture, transform: place },
    !key && { tag: "title", attrs: {}, kids: [], text: sayEye(v) + ": " + v.word }, posture, ring, shape);
}
/** Under a view: its name, what it is a view of, and its scale bar. */
function caption(V: View, name: string, note: string): Mark[] {
  const length = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].reduce((best, m) => m * V.s <= 64 ? m : best, 0.01);
  const y = V.y + V.h + CAPTION / 2, words = length >= 1 ? length + " m" : Math.round(length * 1000) + " mm";
  const b: Pt = [V.x + V.w - 12 - wide(words, 9.6) - 6, y], a: Pt = [b[0] - length * V.s, y];
  return [line([V.x, V.y + V.h], [V.x + V.w, V.y + V.h], "as-rule"),
    text([V.x + 12, y + 3.2], name.toUpperCase(), "as-head"), text([V.x + 12 + wideCaps(name) + 7, y + 3.4], note, "as-note"),
    line(a, b, "as-scale"), line(add(a, [0, -3.5]), add(a, [0, 3.5]), "as-scale"), line(add(b, [0, -3.5]), add(b, [0, 3.5]), "as-scale"),
    text([V.x + V.w - 12, y + 3.4], words, "as-note", "end")];
}

// ---- the zone, drawn from the target
function zoneMarks(V: View, f: Finding): Mark[] {
  const zone = f.figure.zone, far = (V.w + V.h) * 2, out: Mark[] = [];
  const field = `M${n2(V.x)} ${n2(V.y)}h${n2(V.w)}v${n2(V.h)}h${n2(-V.w)}Z`;
  const circle = (r: number) => `M${n2(V.o[0] - r)} ${n2(V.o[1])}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`;
  const area = (band: [number, number | null]): string => {
    if (zone.shape === "ring") return (band[1] === null ? field : circle(band[1] * V.s)) + (band[0] > 0 ? circle(band[0] * V.s) : "");
    const [from, to] = band as [number, number], steps = Math.max(1, Math.ceil((to - from) / 5)), points: Pt[] = to - from >= 360 ? [] : [V.o];
    for (let n = 0; n <= steps; n++) points.push(add(V.o, heading(V, from + (to - from) * n / steps), far));
    return "M" + points.map(p => n2(p[0]) + " " + n2(p[1])).join("L") + "Z";
  };
  out.push(el("path", { class: "as-zone", d: area(zone.limit), "fill-rule": "evenodd" }));
  if (zone.preferred) {
    // a light hatch over the preferred band: 45° lines across the field, cut to the band
    const id = V.clip + "-preferred", lines: string[] = [];
    for (let k = -V.h; k < V.w; k += 7) lines.push(`M${n2(V.x + k)} ${n2(V.y + V.h)}l${n2(V.h)} ${n2(-V.h)}`);
    out.push(el("clipPath", { id }, el("path", { d: area(zone.preferred), "clip-rule": "evenodd" })),
      el("g", { "clip-path": `url(#${id})` }, el("path", { class: "as-hatch", d: lines.join("") })));
  }
  // the centre line: the horizontal through the target (side view), or the axis the zone is laid about (plan)
  const axis = inside(V, add(V.o, V.ux, -far), V.ux);
  if (axis) out.push(line(axis[0], axis[1], "as-centre"));
  for (const band of ["preferred", "limit"] as const) {
    const ends = zone[band]; if (!ends) continue;
    const cls = band === "limit" ? "as-limit" : "as-preferred";
    if (zone.shape === "ring") { for (const r of ends) if (r !== null && r > 0) out.push(el("circle", { class: cls, cx: V.o[0], cy: V.o[1], r: r * V.s })); continue; }
    for (const deg of new Set(ends as [number, number])) if (drawable(f.measure, deg)) out.push(line(V.o, add(V.o, heading(V, deg), far), cls));
  }
  return out;
}
/** The ends of the bands written at the lines that stand for them: at the far end of a ray in the main view, at the end
 *  nearer the target in the detail; a radius beside its arc. A label gives way to what is already written (`taken`):
 *  it slides along its line to the first free place. */
function zoneLabels(V: View, f: Finding, towards: number, taken: Box[]): Mark[] {
  const zone = f.figure.zone, out: Mark[] = [];
  const put = (places: Pt[], label: string, cls: string) => {
    const p = places.find(q => !taken.some(b => meet(b, boxAt(q, label)))) ?? places[0];
    if (!p) return;
    taken.push(boxAt(p, label)); out.push(text([p[0], p[1] + 3.6], label, cls, "middle"));
  };
  for (const band of ["limit", "preferred"] as const) {
    const ends = zone[band]; if (!ends) continue;
    const cls = band === "limit" ? "as-ray-text" : "as-ray-text as-ray-text-preferred";
    if (zone.shape === "ring") {
      for (const r of ends) {
        if (r === null || r <= 0) continue;
        const label = millimetres(r) + (f.unit === "ratio" ? " (" + String(Number((f[band]?.min ?? f[band]?.max ?? 0).toFixed(digits(R.ratio)))) + " ×)" : "");
        put([38, -38, 60, -60, 82, -82, 20, -20].map(turn => add(V.o, heading(V, towards + turn), r * V.s)).filter(p => within(V, p, 34)), label, cls);
      }
      continue;
    }
    for (const deg of new Set(ends as [number, number])) {
      if (!drawable(f.measure, deg)) continue;
      const d = heading(V, deg), seen = inside(V, V.o, d, 5); if (!seen) continue;
      const length = span(seen[0], seen[1]); if (length < 30) continue;
      // preferred ends sit a little nearer the target than limit ends, so that neighbouring rays' labels do not meet
      const first = band === "limit" ? 15 : 15 + Math.min(34, length * 0.2), places: Pt[] = [];
      for (let inset = first; inset < length - 24; inset += 22) places.push(V.name === "main" ? add(seen[1], d, -inset) : add(seen[0], d, Math.min(inset + 6, length / 2)));
      put(places, rayValue(f.measure, deg), cls);
    }
  }
  return out;
}

/** The target: a crosshair at the point the value was measured to, and the screen's profile where the reply gives it. */
function targetMarks(V: View, f: Finding): Mark[] {
  const out: Mark[] = [], size = f.target.sizeMm, o = V.o, across = V.vx;
  if (size && f.measure !== "distance-ratio") {
    if (f.figure.plane === "plan") {
      const half = size[0] / 2000 * V.s, edges = f.values[0]?.also?.edgesDeg, eye = f.values[0]?.inPlane;
      // a curved screen, seen from above: through its centre and its two side edges, which the reply gives as angles
      // from the first eye; a flat one: a straight line across the reference
      const bow = !f.target.flat && edges && eye && Math.abs(Math.tan(edges[1] * DEG)) > 1e-6 ? Math.max(0, eye[0] - (size[0] / 2000) / Math.abs(Math.tan(edges[1] * DEG))) * V.s : 0;
      const a = add(add(o, across, -half), V.ux, bow), b = add(add(o, across, half), V.ux, bow);
      if (bow > 0.5) { const r = (half * half + bow * bow) / (2 * bow); out.push(el("path", { class: "as-profile", d: `M${n2(a[0])} ${n2(a[1])}A${n2(r)} ${n2(r)} 0 0 1 ${n2(b[0])} ${n2(b[1])}` })); }
      else out.push(line(a, b, "as-profile"));
    } else {
      // seen from the side: the height of the screen, drawn upright (the reply does not give its tilt)
      const half = size[1] / 2000 * V.s;
      out.push(line(add(o, across, -half), add(o, across, half), "as-profile"));
    }
  }
  out.push(el("circle", { class: "as-target", cx: o[0], cy: o[1], r: 4.5 }), line(add(o, [-9, 0]), add(o, [9, 0]), "as-target"), line(add(o, [0, -9]), add(o, [0, 9]), "as-target"));
  return out;
}

/** Where the nearest limit lies from an eye along the direction its distance to the limit is counted in: sideways or
 *  up and down for an angle (at the eye's own distance from the target), along the sight line for a distance. */
function nearestLimit(f: Finding, v: CheckValue): P2 | null {
  if (v.marginMm === null) return null;
  const [u, w] = v.inPlane, zone = f.figure.zone, found: P2[] = [];
  if (zone.shape === "wedge") { for (const deg of zone.limit) if (drawable(f.measure, deg) && Math.abs(deg) < 90 && u > 0) found.push([u, u * Math.tan(deg * DEG)]); }
  else { const r = Math.hypot(u, w); for (const end of zone.limit) if (end !== null && end > 0 && r > 0) found.push([u * end / r, w * end / r]); }
  const best = found.sort((a, b) => Math.hypot(a[0] - u, a[1] - w) - Math.hypot(b[0] - u, b[1] - w))[0];
  // drawn only where the drawing's own distance agrees with the reply's
  return best && Math.abs(Math.hypot(best[0] - u, best[1] - w) * 1000 - Math.abs(v.marginMm)) <= 2 + Math.abs(v.marginMm) * 0.01 ? best : null;
}

const POSTURES = ["upright", "relaxed", "as placed"] as const;
const VIEW_WORDS = { side: ["Side view", "through the eye and the target"], plan: ["Plan", "seen from above"] } as const;
const REFERENCE_WORDS: Record<MeasureKind, string> = {
  "elevation": "horizontal at the eye", "plan-angle": "forward axis through the eye", "normal-angle": "the display's normal", "distance": "", "distance-ratio": "",
};
let sheets = 0;

/** The sheet for one finding. `picked`: the index in `finding.values` of the eye whose sight line is drawn (the worst
 *  eye when left out). */
export function figureMarks(reply: Pick<CheckReply, "checks" | "labels" | "seats" | "sceneVersion" | "fingerprint">, f: Finding, picked = worstEye(f)): Mark {
  const id = "as-sheet-" + (++sheets), plane = f.figure.plane, check = reply.checks[f.key.check];
  const eye = f.values[picked] ?? f.values[0]!, eyes = f.values.map(v => v.inPlane);
  const reach = Math.max(...eyes.map(p => Math.hypot(p[0], p[1])), 0.05), towards = Math.atan2(eye.inPlane[1], eye.inPlane[0]) / DEG;
  const zone = f.figure.zone;

  // ---- the main view: the target, the eyes and as much of the zone as lies about them
  const of: P2[] = [[0, 0], ...eyes];
  if (zone.shape === "wedge") for (const band of [zone.limit, zone.preferred]) for (const deg of band ?? []) if (drawable(f.measure, deg)) of.push([reach * 1.08 * Math.cos(deg * DEG), reach * 1.08 * Math.sin(deg * DEG)]);
  if (zone.shape === "ring") for (const r of zone.limit) if (r !== null && r > 0) for (const turn of [-50, 0, 50]) of.push([r * Math.cos((towards + turn) * DEG), r * Math.sin((towards + turn) * DEG)]);
  const size = f.target.sizeMm;
  if (size && f.measure !== "distance-ratio") { const half = (plane === "plan" ? size[0] : size[1]) / 2000; of.push([0, half], [0, -half]); }
  const mainField: Field = { x: 0, y: 0, w: 344, h: VIEWS }, detailField: Field = { x: 344, y: 0, w: W - 344, h: VIEWS };
  const main = fit("main", mainField, plane, of, plane === "side" ? { l: 40, r: 36, t: 22, b: 30 } : { l: 34, r: 34, t: 38, b: 24 }, id + "-main");
  // ---- detail A: the eyes alone, enlarged
  const detail = fit("detail", detailField, plane, eyes, { l: 12, r: 12, t: 12, b: 12 }, id + "-detail", 1400, 0.055);
  if (detail.s < main.s * 1.25) detail.s = main.s * 1.25, detail.o = add([detailField.x + detailField.w / 2, detailField.y + detailField.h / 2], at({ ...detail, o: [0, 0] }, [eyes.reduce((s, p) => s + p[0], 0) / eyes.length, eyes.reduce((s, p) => s + p[1], 0) / eyes.length]), -1);

  const limitAt = nearestLimit(f, eye), marginText = eye.marginMm === null ? "" : Math.abs(eye.marginMm) + " mm";
  const marginIn = (V: View) => !!limitAt && within(V, at(V, eye.inPlane), 10) && within(V, at(V, limitAt), 10);
  const fromEye = f.reference.from === "eye" && f.reference.direction !== null, isAngle = f.unit === "deg";

  /** What both views draw of the picked eye: its reference line, its sight line, its dimensions. */
  const sight = (V: View): Mark[] => {
    const e = at(V, eye.inPlane), o = V.o, out: Mark[] = [], toTarget = unit(e, o), length = span(e, o);
    const forward: Pt = [-V.ux[0], -V.ux[1]], r = Math.max(46, Math.min(150, length * 0.5));
    if (isAngle && fromEye) out.push(line(e, add(e, forward, V.name === "main" ? Math.min(length * 1.02, r + 46) : far(V)), "as-centre"));
    out.push(line(e, o, "as-sight"));
    if (V.name === "main") {
      if (isAngle) out.push(...(fromEye ? angle(e, forward, toTarget, r, sayValue(f, eye.value)) : angle(o, V.ux, [-toTarget[0], -toTarget[1]], r, sayValue(f, eye.value))));
      else {
        // written over the part of the sight line between the eye and the limit, clear of the arc
        const cross = limitAt ? span(e, at(V, limitAt)) / length : 1;
        out.push(...dimension(e, o, sayValue(f, eye.value) + (eye.also?.distanceMm !== undefined ? " · " + eye.also.distanceMm + " mm" : ""), { plain: true, side: [0, -1], at: cross > 0.3 && cross < 1 ? cross / 2 : 0.5, keep: V }));
      }
    }
    // the distance to the nearest limit, where this view can show both of its ends
    if (limitAt && marginText && (V.name === "detail" ? marginIn(V) : !marginIn(detail) && span(e, at(V, limitAt)) >= 12)) {
      const b = at(V, limitAt);
      if (isAngle) out.push(...dimension(e, b, marginText, V.name === "detail" ? { offset: [forward[0] * 38, forward[1] * 38], side: forward, keep: V } : { side: forward, keep: V }));
      else out.push(...dimension(e, b, marginText, { offset: [0, 15], side: [0, 1], keep: V }));
    }
    return out;
  };
  const far = (V: View) => (V.w + V.h) * 2;
  const clipped = (V: View, ...kids: Kid[]) => el("g", { "clip-path": `url(#${V.clip})` }, ...kids);
  const frame = (V: View) => el("clipPath", { id: V.clip }, el("rect", { x: V.x, y: V.y, width: V.w, height: V.h }));
  const viewData = (V: View) => ({ "data-view": V.name, "data-origin": n2(V.o[0]) + " " + n2(V.o[1]), "data-scale": String(V.s), "data-u": V.ux.join(" "), "data-v": V.vx.join(" ") });

  // ---- the main view
  const window: Field = (() => { const a = at(main, [(detail.x - detail.o[0]) / detail.s * detail.ux[0] + (detail.y - detail.o[1]) / detail.s * detail.ux[1], (detail.x - detail.o[0]) / detail.s * detail.vx[0] + (detail.y - detail.o[1]) / detail.s * detail.vx[1]]);
    return { x: a[0], y: a[1], w: detail.w * main.s / detail.s, h: detail.h * main.s / detail.s }; })();
  const [viewName, viewNote] = VIEW_WORDS[plane];
  const targetLabel: Mark[] = (() => {
    const words = [check?.targetPoint ?? "", size ? typeset(size[0] + " × " + size[1] + " mm") : ""].filter(Boolean);
    if (plane === "plan") { const y = Math.max(main.y + 12, main.o[1] - 9 - 12 * (words.length - 1)); return words.map((w, n) => text([main.o[0], y + 12 * n], cut(w, main.w - 20), "as-note", "middle")); }
    // under the target where no line of the zone runs through the words; in a corner of the view otherwise
    const half = size && f.measure !== "distance-ratio" ? size[1] / 2000 * main.s : 9, right = main.x + main.w - 8;
    const lines = (y: number, lead: string) => words.map((w, n) => text([right, y + 12 * n], cut(n ? w : lead + w, 230), "as-note", "end"));
    const crossed = (marks: Mark[]) => textBoxes(marks).some(b => {
      if (zone.shape === "wedge") return zone.limit.concat(zone.preferred ?? []).some(deg => { const d = heading(main, deg), cutAt = inside({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }, main.o, d); return drawable(f.measure, deg) && !!cutAt; });
      const dx = Math.max(b.x0 - main.o[0], 0, main.o[0] - b.x1), dy = Math.max(b.y0 - main.o[1], 0, main.o[1] - b.y1), near = Math.hypot(dx, dy);
      const reach = Math.hypot(Math.max(Math.abs(b.x0 - main.o[0]), Math.abs(b.x1 - main.o[0])), Math.max(Math.abs(b.y0 - main.o[1]), Math.abs(b.y1 - main.o[1])));
      return zone.limit.some(r => r !== null && r > 0 && near <= r * main.s && r * main.s <= reach);
    });
    const low = main.y + main.h - 8 - 12 * (words.length - 1);
    const choices = [lines(Math.min(low, main.o[1] + half + 15), ""), lines(low, "target: "), lines(main.y + 14, "target: ")];
    return choices.find(c => !crossed(c)) ?? choices[0]!;
  })();
  const referenceWords = REFERENCE_WORDS[f.measure];
  const referenceLabel: Mark[] = (() => {
    if (!referenceWords) return [];
    if (fromEye) return [];
    const seen = inside(main, main.o, main.ux, 6);
    // beside the far end of the axis, on the side the picked eye is not on
    const left = main.vx[0] * eye.inPlane[1] > 0;
    return seen ? [text(plane === "plan" ? [seen[1][0] + (left ? -6 : 6), seen[1][1] - 4] : [seen[1][0] + 4, seen[1][1] - 6], referenceWords, "as-note", plane === "plan" && left ? "end" : "start")] : [];
  })();
  const letter = text(window.y + window.h + 14 < main.y + main.h ? [window.x + 1, window.y + window.h + 11] : [window.x + 1, window.y - 4], "A", "as-letter");
  const mainSight = sight(main);
  const mainView = el("g", { class: "as-view as-main", ...viewData(main) },
    frame(main),
    clipped(main, zoneMarks(main, f), targetMarks(main, f),
      el("rect", { class: "as-window", x: window.x, y: window.y, width: window.w, height: window.h }),
      mainSight, f.values.map((v, n) => eyeMark(at(main, v.inPlane), v, n, 2.5)),
      zoneLabels(main, f, towards, [...textBoxes([...mainSight, ...targetLabel, ...referenceLabel, letter]), boxOfField(window, 3)]), targetLabel, referenceLabel, letter),
    caption(main, viewName, viewNote));

  // ---- detail A: the eyes with their item numbers
  const pages = f.values.map(v => at(detail, v.inPlane)), e = pages[picked] ?? pages[0]!;
  const xs = pages.map(p => p[0]), ys = pages.map(p => p[1]), column = Math.max(...ys) - Math.min(...ys) >= Math.max(...xs) - Math.min(...xs);
  const toApex = unit(e, detail.o);
  // the numbers stand in a column (or a row) on the side away from the target, in the order of the eyes beside them
  const low = column ? detail.y + 14 : detail.x + 14, high = column ? detail.y + detail.h - 14 : detail.x + detail.w - 14, pitch = 17;
  const order = f.values.map((_, n) => n).sort((a, b) => (column ? ys[a]! - ys[b]! : xs[a]! - xs[b]!) || a - b);
  const places: number[] = [];
  order.forEach((n, k) => { const want = column ? ys[n]! : xs[n]!; places[k] = k ? Math.max(want, places[k - 1]! + pitch) : want; });
  const mean = (list: number[]) => list.reduce((s, x) => s + x, 0) / list.length;
  let slide = mean(order.map(n => column ? ys[n]! : xs[n]!)) - mean(places);
  slide = Math.max(low - places[0]!, Math.min(high - places.at(-1)!, slide));
  const sideways = column ? (toApex[0] > 0.05 ? -1 : toApex[0] < -0.05 ? 1 : -1) : (toApex[1] > 0.05 ? -1 : 1);
  const rail = column ? (sideways < 0 ? detail.x + 17 : detail.x + detail.w - 17) : (sideways < 0 ? detail.y + 17 : detail.y + detail.h - 17);
  const balloons: Mark[] = [], leaders: Mark[] = [];
  order.forEach((n, k) => {
    const c: Pt = column ? [rail, places[k]! + slide] : [places[k]! + slide, rail], p = pages[n]!, d = unit(c, p);
    if (span(c, p) > 15) leaders.push(line(add(c, d, 7.5), add(p, d, -6.5), "as-leader"));
    balloons.push(el("g", { class: "as-balloon" + (n === picked ? " as-picked" : ""), "data-eye": String(n), transform: `translate(${n2(c[0])} ${n2(c[1])})` },
      el("circle", { r: 7 }), text([0, 3.3], String(n + 1), "as-balloon-text", "middle")));
  });
  // an upright eye and its relaxed eye are one eye lowered: joined by a thin line
  const drops = f.values.flatMap((v, n) => { const m = f.values.findIndex(w => w.eye === v.eye && w.posture === "relaxed"); return v.posture === "upright" && m >= 0 ? [line(pages[n]!, pages[m]!, "as-drop")] : []; });
  const times = detail.s / main.s;
  const detailSight = sight(detail), busy = [...textBoxes(detailSight), ...pages.map(p => boxOfField({ x: p[0], y: p[1], w: 0, h: 0 }, 11)), ...balloons.map(b => { const [bx, by] = b.attrs.transform!.slice(10, -1).split(" ").map(Number); return boxOfField({ x: bx!, y: by!, w: 0, h: 0 }, 9); })];
  const detailView = el("g", { class: "as-view as-detail", ...viewData(detail) },
    frame(detail),
    clipped(detail, zoneMarks(detail, f), detailSight, drops, leaders, f.values.map((v, n) => eyeMark(pages[n]!, v, n, 3.3)), balloons, zoneLabels(detail, f, towards, busy)),
    caption(detail, "Detail A", (times >= 10 ? Math.round(times) : Number(times.toFixed(1))) + " ×"));

  // ---- the key to the lines and marks
  const keyY = VIEWS + CAPTION + 15, key: Mark[] = [];
  let x = 12;
  const sample = (cls: string, words: string) => { key.push(line([x, keyY], [x + 26, keyY], cls), text([x + 32, keyY + 3.4], words, "as-note")); x += 32 + wide(words, 9.6) + 16; };
  sample("as-limit", "limit");
  if (zone.preferred) { key.push(el("path", { class: "as-hatch", d: [0, 7, 14].map(k => `M${n2(x + k + 1)} ${keyY + 5}l10 -10`).join("") })); sample("as-preferred", "preferred"); }
  sample("as-centre", plane === "side" ? "horizontal" : "reference axis");
  for (const word of ["inside", "too close to call", "outside"] as const) {
    const lead = word === "outside" ? 9 : 6;
    key.push(eyeMark([x + lead, keyY], { word, posture: "upright", eye: "women-p5" }, -1, 3.3), text([x + lead * 2 + 5, keyY + 3.4], word, "as-note"));
    x += lead * 2 + 5 + wide(word, 9.6) + 16;
  }

  // ---- the list of eyes
  const heights = reply.seats.find(s => s.seat === f.key.subject.eye)?.eyes ?? [];
  const top = VIEWS + CAPTION + 30, rowH = 16, cols = { mark: 15, no: 36, eye: 54, posture: 178, height: 322, value: 380, word: 396, margin: W - 12 };
  const table: Mark[] = [line([0, top], [W, top], "as-rule"),
    text([cols.no, top + 12], "NO.", "as-cell-head", "middle"), text([cols.eye, top + 12], "EYE", "as-cell-head"), text([cols.posture, top + 12], "POSTURE", "as-cell-head"),
    text([cols.height, top + 12], "SITTING EYE HEIGHT", "as-cell-head", "end"), text([cols.value, top + 12], "VALUE", "as-cell-head", "end"),
    text([cols.word, top + 12], "IN THE MODEL", "as-cell-head"), text([cols.margin, top + 12], "TO LIMIT", "as-cell-head", "end")];
  f.values.forEach((v, n) => {
    const y = top + 17 + rowH * n + 11, own = heights.find(h => h.eye === v.eye && h.posture === v.posture)?.sittingEyeHeightMm;
    table.push(el("g", { class: "as-row" + (n === picked ? " as-picked" : ""), "data-eye": String(n), role: "button", tabindex: "0", "aria-pressed": String(n === picked), "aria-label": `Item ${n + 1}: ${sayEye(v)}, ${sayValue(f, v.value)}, ${v.word}` },
      el("rect", { class: "as-row-hit", x: 1, y: y - 11.5, width: W - 2, height: rowH }),
      eyeMark([cols.mark, y - 3.5], v, n, 3.3, true),
      el("circle", { class: "as-row-no", cx: cols.no, cy: y - 3.5, r: 6.5 }), text([cols.no, y - 0.3], String(n + 1), "as-balloon-text", "middle"),
      text([cols.eye, y], cut(v.eye, cols.posture - cols.eye - 6), "as-cell"), text([cols.posture, y], v.posture, "as-cell"),
      text([cols.height, y], own === null || own === undefined ? "" : own + " mm", "as-cell as-num", "end"),
      text([cols.value, y], sayValue(f, v.value), "as-cell as-num", "end"), text([cols.word, y], v.word, "as-cell" + (v.word === "outside" ? " as-cell-outside" : "")),
      text([cols.margin, y], v.marginMm === null ? "" : typeset(String(v.marginMm)) + " mm", "as-cell as-num", "end")));
  });
  const noteY = top + 17 + rowH * f.values.length + 13;
  table.push(text([cols.eye, noteY], cut("To limit: " + (check?.flipAlong ?? "along the measure's own direction") + "; minus: beyond it.", W - cols.eye - 10, 9.6), "as-note"));

  // ---- the title block
  const blockY = noteY + 10, cellH = 29, block: Mark[] = [line([0, blockY], [W, blockY], "as-border")];
  const cell = (x0: number, row: number, w: number, head: string, value: string, cls = "as-cell") => {
    const y = blockY + cellH * row;
    if (x0 > 0) block.push(line([x0, y], [x0, y + cellH], "as-rule"));
    if (row > 0 && x0 === 0) block.push(line([0, y], [W, y], "as-rule"));
    block.push(text([x0 + 8, y + 10.5], head.toUpperCase(), "as-cell-head"), text([x0 + 8, y + 23], cut(value, w - 14), cls));
  };
  const named = (ref: string) => { const [instance, member] = ref.split("/"); return (reply.labels[instance!] ?? instance!) + (member ? " · " + member : ""); };
  const modelEyes = [...new Set(f.values.filter(v => v.posture !== "as placed").map(v => v.eye))], placed = [...new Set(f.values.filter(v => v.posture === "as placed").map(v => v.eye))];
  const who = [modelEyes.length ? modelEyes.join(", ") + " (" + POSTURES.filter(p => f.values.some(v => v.posture === p && p !== "as placed")).join(", ") + ")" : "", placed.join(", ")].filter(Boolean).join("; ");
  cell(0, 0, 330, "Viewing check (model only)", check?.title ?? f.key.check, "as-cell as-strong");
  cell(330, 0, W - 330, "Seat and target", named(f.key.subject.eye) + " → " + named(f.key.subject.target));
  cell(0, 1, 144, "Check", f.key.check); cell(144, 1, 286, "Source", check ? check.edition + ", " + check.clause + ", “" + check.strength + "”" : "");
  cell(430, 1, W - 430, "Version · fingerprint", reply.sceneVersion + " · " + reply.fingerprint.slice(0, 12));
  cell(0, 2, 226, "State", "draft check, not accepted by a person", "as-cell as-strong"); cell(226, 2, W - 226, "Eyes and postures", who);
  const H = blockY + cellH * 3;

  return el("svg", { class: "as-figure", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "data-plane": plane, "data-picked": String(picked),
      "aria-label": "Figure: " + (plane === "side" ? "side view" : "plan") + " of the zone drawn from the target, with " + f.values.length + " checked eyes" },
    el("rect", { class: "as-paper", x: 0, y: 0, width: W, height: H }),
    mainView, detailView,
    line([main.x + main.w, 0], [main.x + main.w, VIEWS + CAPTION], "as-rule"), line([0, VIEWS + CAPTION], [W, VIEWS + CAPTION], "as-rule"),
    key, table, block,
    el("rect", { class: "as-border", x: 0.5, y: 0.5, width: W - 1, height: H - 1 }));
}

/** The marks as SVG elements: createElementNS for every element, textContent for every text. */
export function renderMarks(mark: Mark, doc: Pick<Document, "createElementNS"> = document): SVGElement {
  const node = doc.createElementNS("http://www.w3.org/2000/svg", mark.tag) as SVGElement;
  for (const [name, value] of Object.entries(mark.attrs)) node.setAttribute(name, value);
  if (mark.text !== undefined) node.textContent = mark.text;
  for (const kid of mark.kids) node.append(renderMarks(kid, doc));
  return node;
}

/** A word as a small mark for a list, drawn as the figure draws it: outside, too close to call, or neither. */
export function wordMark(word: string): Mark {
  return el("svg", { class: "as-word-mark", viewBox: "-9 -9 18 18", width: 18, height: 18, "aria-hidden": "true" },
    eyeMark([0, 0], { word: word === "outside" ? "outside" : word === "too close to call" ? "too close to call" : "inside", posture: "upright", eye: "women-p5" }, -1, 3.6));
}
