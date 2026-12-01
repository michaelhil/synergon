// Helpers shared by the supervisor desk's group files: solids given by a side profile, smooth curves, rounded corners, and
// the worktop's arc outline. Every number comes from params/*.toml.
import type { Ctx } from "../../../../generator/assemble.ts";
import type { Mesh } from "../../../../generator/kit.ts";

export type P2 = [number, number];
export type V3 = [number, number, number];

/** A solid given by its side profile [x, z] (any winding), `width` wide across Y and centred on y = yc. */
export function profileY(c: Ctx, profile: P2[], width: number, yc = 0, bevel = 0): Mesh {
  const k = c.kit, m = k.rotate(k.extrude(profile, width, { bevel }), [1, 0, 0], Math.PI / 2);   // extrusion axis: local z -> -y
  return k.translate(m, [0, yc + width / 2, 0]);
}

/** A plate given by its face outline [y, z] (any winding), `thickness` thick along X, its user-side face on x = x0. */
export function profileX(c: Ctx, outline: P2[], thickness: number, x0 = 0, bevel = 0): Mesh {
  const k = c.kit, m = k.rotate(k.rotate(k.extrude(outline, thickness, { bevel }), [1, 0, 0], Math.PI / 2), [0, 0, 1], Math.PI / 2);   // (p, q, h) -> (h, p, q)
  return k.translate(m, [x0, 0, 0]);
}

/** A smooth curve through the points (centripetal Catmull-Rom), `steps` straight pieces per interval. */
export function smooth(pts: P2[], steps: number): P2[] {
  const n = pts.length, P: P2[] = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]]];
  const gap = (a: P2, b: P2) => Math.max(Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])), Number.EPSILON), out: P2[] = [];
  for (let i = 1; i < n; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2], t1 = gap(p0, p1), t2 = t1 + gap(p1, p2), t3 = t2 + gap(p2, p3);
    for (let s = 0; s < steps; s++) {
      const t = t1 + ((t2 - t1) * s) / steps, mix = (a: P2, b: P2, ta: number, tb: number): P2 => [(a[0] * (tb - t) + b[0] * (t - ta)) / (tb - ta), (a[1] * (tb - t) + b[1] * (t - ta)) / (tb - ta)];
      const a1 = mix(p0, p1, 0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
      out.push(s === 0 ? p1 : mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2));
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/** A polygon with the corners for which `radius(i)` is positive rounded to that radius, `segments` pieces per corner; the
 *  other points stay. The order of the points is kept. */
export function roundCorners(pts: P2[], radius: (i: number) => number, segments: number): P2[] {
  const out: P2[] = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], want = radius(i);
    if (!(want > 0)) { out.push(p); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], ua: P2 = [a[0] - p[0], a[1] - p[1]], ub: P2 = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...ua), lb = Math.hypot(...ub);
    const half = Math.acos((ua[0] * ub[0] + ua[1] * ub[1]) / (la * lb)) / 2, cut = Math.min(want / Math.tan(half), la / 2, lb / 2), r = cut * Math.tan(half);
    const p1: P2 = [p[0] + (ua[0] / la) * cut, p[1] + (ua[1] / la) * cut], p2: P2 = [p[0] + (ub[0] / lb) * cut, p[1] + (ub[1] / lb) * cut];
    const bis: P2 = [ua[0] / la + ub[0] / lb, ua[1] / la + ub[1] / lb], lbis = Math.hypot(...bis), centre: P2 = [p[0] + (bis[0] / lbis) * (r / Math.sin(half)), p[1] + (bis[1] / lbis) * (r / Math.sin(half))];
    const a1 = Math.atan2(p1[1] - centre[1], p1[0] - centre[0]); let sweep = Math.atan2(p2[1] - centre[1], p2[0] - centre[0]) - a1;
    while (sweep > Math.PI) sweep -= 2 * Math.PI; while (sweep < -Math.PI) sweep += 2 * Math.PI;
    for (let s = 0; s <= segments; s++) out.push([centre[0] + r * Math.cos(a1 + (sweep * s) / segments), centre[1] + r * Math.sin(a1 + (sweep * s) / segments)]);
  }
  return out;
}

export const steps = (c: Ctx) => Math.round(c.p("detail.curve_steps"));

/** The worktop's user-side edge and far edge at y, in the top's frame (origin: centre of the user-side edge; +x away from the
 *  user). Two arcs about one centre on the user's side, so the ends of the top come toward the user. */
export function topEdges(c: Ctx) {
  const rn = c.p("top.near_radius"), rf = rn + c.p("top.depth");
  return { near: (y: number) => Math.sqrt(rn * rn - y * y) - rn, far: (y: number) => Math.sqrt(rf * rf - y * y) - rn };
}

/** The worktop's outline in its own frame, counter-clockwise seen from above, corners rounded. */
export function topOutline(c: Ctx): P2[] {
  const e = topEdges(c), hw = c.p("top.half_width"), n = Math.round(c.p("top.arc_segments")), pts: P2[] = [];
  for (let i = 0; i <= n; i++) { const y = hw - (2 * hw * i) / n; pts.push([e.near(y), y]); }
  for (let i = 0; i <= n; i++) { const y = -hw + (2 * hw * i) / n; pts.push([e.far(y), y]); }
  const corners = new Set([0, n, n + 1, 2 * n + 1]), r = c.p("top.corner_radius");
  return roundCorners(pts, (i) => (corners.has(i) ? r : 0), 2 * steps(c));
}
