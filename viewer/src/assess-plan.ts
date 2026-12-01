// The viewing check in the plan: for a finding whose angle is measured in plan (off a display's centre line, or from a
// seat's forward axis) the zone's wedge from the target, its limit and preferred edges, the reference axis, the arc and
// the checked eyes; for any other finding the checked eyes and the target; with no finding selected the checked eyes of
// every seat. The numbers are assess-room.ts's (the same as the 3D view's and the 2D figure's), seen from above. The
// picked eye's sight line is the plan's own measured line, with the value as its label.
// Elements are made with createElementNS and textContent; they take no pointer, so the furniture stays draggable.
import type { V3 } from "../../shared/assess/measures.ts";
import { eyeMark, renderMarks } from "./assess-figure.ts";
import { stamp, summaryEyes, type AssessShown, type LineStyle } from "./assess-room.ts";

const NS = "http://www.w3.org/2000/svg";
type Point = [number, number];
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, text?: string) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}
const n1 = (x: number) => Math.round(x * 10) / 10;
/** The classes of the 2D figure's own lines (room.css). A zone seen from above shows its lines in plan only for a wedge. */
const CLASS: Partial<Record<LineStyle, string>> = { limit: "as-limit", preferred: "as-preferred", centre: "as-centre", edge: "as-plan-edge", thin: "as-plan-thin" };

export function planAssessment(shown: Pick<AssessShown, "reply" | "selection" | "shapes">, at: (x: number, y: number) => Point, _scale: number, size: Point): SVGElement {
  const g = el("g", { class: "as-plan", "pointer-events": "none" }), s = shown.shapes;
  const P = (p: V3): Point => at(p[0], p[1]), path = (points: V3[], close = false) => "M" + points.map(p => P(p).map(n1).join(" ")).join("L") + (close ? "Z" : "");
  if (s) {
    if (s.zone.shape === "wedge") {
      for (const surface of s.surfaces) {
        const points: V3[] = [];
        for (let k = 0; k < surface.positions.length; k += 3) points.push([surface.positions[k]!, surface.positions[k + 1]!, 0]);
        g.append(el("path", { class: "as-zone", d: path(points, true) }));
      }
      // a line that stands upright in the room is a point in the plan: left out
      for (const style of ["centre", "edge", "thin", "preferred", "limit"] as const) for (const line of s.lines.filter(l => l.style === style)) {
        const flat = line.points.filter((p, k) => k === 0 || Math.hypot(p[0] - line.points[k - 1]![0], p[1] - line.points[k - 1]![1]) > 1e-6);
        if (flat.length > 1) g.append(el("path", { class: CLASS[style]!, d: path(flat) }));
      }
      for (const label of s.labels.filter(l => l.role !== "value")) {
        // beyond the end of its line, away from the apex; a note stands clear under its own short line
        const p = P(label.at), q = P(label.away), n = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, reach = 13 + label.text.length * 2.2, drop = label.role === "note" ? 21 : 13;
        g.append(el("text", { class: "as-plan-label" + (label.role === "preferred" ? " as-plan-label-preferred" : ""), "text-anchor": "middle",
          x: n1(p[0] + (p[0] - q[0]) / n * reach), y: n1(p[1] + (p[1] - q[1]) / n * drop + 3.8) }, label.text));
      }
    }
    const target = P(s.target), cross = el("g", { class: "as-plan-target", transform: `translate(${n1(target[0])} ${n1(target[1])})` });
    cross.append(el("circle", { class: "as-target", r: 4.5 }), el("line", { class: "as-target", x1: -9, x2: 9 }), el("line", { class: "as-target", y1: -9, y2: 9 }));
    g.append(cross);
    // the picked eye and the eyes outside last: on top where marks lie on each other (an upright and a relaxed eye do)
    const order = (e: typeof s.eyes[number]) => (e.picked ? 2 : 0) + (e.word === "outside" ? 1 : 0);
    for (const eye of [...s.eyes].sort((a, b) => order(a) - order(b))) {
      const p = P(eye.room), mark = renderMarks(eyeMark([n1(p[0]), n1(p[1])], eye, eye.index, 3));
      mark.querySelector("title")!.textContent = eye.says;
      g.append(mark);
    }
  } else for (const eye of [...summaryEyes(shown.reply)].sort((a, b) => Number(a.outside) - Number(b.outside))) {
    const p = P(eye.room), mark = el("g", { class: "as-eye as-room-quiet" + (eye.outside ? " as-eye-outside" : ""), "data-seat": eye.seat, transform: `translate(${n1(p[0])} ${n1(p[1])})` });
    mark.append(el("title", {}, eye.says), el("circle", { class: "as-eye-shape", r: eye.outside ? 3.6 : 2.5 }));
    g.append(mark);
  }
  g.append(el("text", { class: "as-room-stamp", x: 140, y: size[1] - 15 }, stamp(shown.reply)));
  return g;
}
