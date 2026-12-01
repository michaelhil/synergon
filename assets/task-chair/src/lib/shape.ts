// Shape helpers of the task chair. No dimensions live here: every size comes in as an argument.
import type { Kit, Mesh } from "../../../../generator/kit.ts";

export type P2 = [number, number];
export type V3 = [number, number, number];

export const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Points of a circular arc from angle a0 to a1 (radians from the first axis toward the second), both ends included. */
export function arc(centre: P2, r: number, a0: number, a1: number, segments: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= segments; i++) { const a = a0 + ((a1 - a0) * i) / segments; out.push([centre[0] + r * Math.cos(a), centre[1] + r * Math.sin(a)]); }
  return out;
}

/** A smooth curve through the points (centripetal Catmull-Rom), `steps` straight pieces per interval. */
export function smooth(pts: P2[], steps: number): P2[] {
  const n = pts.length, P: P2[] = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]]];
  const gap = (a: P2, b: P2) => Math.max(Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])), 1e-6), out: P2[] = [];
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

/** The second coordinate of a line of points [u, v] (u rising) at u, straight between the points and held past the ends. */
export function valueAt(line: P2[], u: number): number {
  if (u <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (u <= line[i][0]) { const a = line[i - 1], b = line[i]; return b[0] === a[0] ? b[1] : lerp(a[1], b[1], (u - a[0]) / (b[0] - a[0])); }
  return line[line.length - 1][1];
}

/** A solid given by its side profile [x, z] (any winding), `width` wide across Y and centred on y = yc. */
export function profileY(k: Kit, profile: P2[], width: number, yc = 0, bevel = 0): Mesh {
  const m = k.rotate(k.extrude(profile, width, { bevel }), [1, 0, 0], Math.PI / 2);   // extrusion axis: local z -> -y
  return k.translate(m, [0, yc + width / 2, 0]);
}
/** A solid given by its front profile [y, z] (any winding), `depth` long along X and centred on x = xc. */
export function profileX(k: Kit, profile: P2[], depth: number, xc = 0, bevel = 0): Mesh {
  const m = k.rotate(k.extrude(profile, depth, { bevel }), [1, 1, 1], (2 * Math.PI) / 3);   // x -> y, y -> z, extrusion axis z -> x
  return k.translate(m, [xc - depth / 2, 0, 0]);
}

/** Closed outline of a band along an open line of points, `thickness` wide (one value, or one per point), centred on the line. */
export function bandOutline(line: P2[], thickness: number | number[]): P2[] {
  const left: P2[] = [], right: P2[] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(i - 1, 0)], b = line[Math.min(i + 1, line.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = (typeof thickness === "number" ? thickness : thickness[i]) / 2;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    left.push([p[0] + nx * h, p[1] + ny * h]); right.push([p[0] - nx * h, p[1] - ny * h]);
  });
  return [...left, ...right.reverse()];
}

/** A flat bar along a line of points in the x-z plane, built from rounded-rectangle sections so that its width (across Y) and
 *  its thickness (in the plane) may change along it. `tip` rounds an end in plan: [radius at the start, radius at the end]. */
export function ribbon(k: Kit, line: P2[], thickness: (u: number) => number, width: (u: number) => number, o: { round: number; segments: number; tip: [number, number]; tipSteps: number; crease: number }): Mesh {
  const len = [0];
  for (let i = 1; i < line.length; i++) len.push(len[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = len[len.length - 1], [r0, r1] = o.tip, n = o.tipSteps, first = Math.PI / (6 * n);
  // stations: the line's own points, and at a rounded end a quarter circle's worth in place of the points within its radius
  const quarter = (r: number) => Array.from({ length: n + 1 }, (_, j) => r * (1 - Math.cos(j === 0 ? first : (j / n) * (Math.PI / 2))));
  const at = [...(r0 > 0 ? quarter(r0) : [0]), ...len.filter((d) => d > r0 * (1 + 1 / n) && d < L - r1 * (1 + 1 / n)), ...(r1 > 0 ? quarter(r1).map((e) => L - e).reverse() : [L])];
  const point = (d: number): P2 => { let i = 1; while (i < len.length - 1 && len[i] < d) i++; const f = clamp01((d - len[i - 1]) / (len[i] - len[i - 1])); return [lerp(line[i - 1][0], line[i][0], f), lerp(line[i - 1][1], line[i][1], f)]; };
  const pts = at.map(point), round = (r: number, e: number) => (r > 0 && e < r ? Math.sqrt(Math.max(1 - (1 - e / r) * (1 - e / r), 0)) : 1);
  const rings = pts.map((p, i): V3[] => {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    const u = at[i] / L, t = thickness(u), w = width(u) * round(r0, at[i]) * round(r1, L - at[i]), r = Math.min(o.round, t / 2, w / 2) * (1 - 1 / 64);
    return k.roundedRectOutline(t, w, r, o.segments).map(([d, y]): V3 => [p[0] + nx * d, y, p[1] + nz * d]);
  });
  return k.loft(rings, { crease: o.crease });
}

/** An upholstered pad (or a moulded shell): a slab with a plan outline, rounded plan corners and rounded edges, built as
 *  cross-sections along its length so that it can be bent and contoured freely.
 *  Own coordinates: s along the length (0 .. length), y across (the pad is symmetric), n through the thickness: n = 0 is the
 *  face, n = -thickness the far side. `warp` places a point (s, y, n) in the component's frame. */
export interface PadSpec {
  length: number;
  /** full width at s, before the plan corners are cut */
  width: (s: number) => number;
  /** plan corner radius at s = 0 and at s = length */
  corner: [number, number];
  thickness: number;
  /** edge radius round the face (n = 0) and round the far side */
  edge: [number, number];
  /** [steps over an edge radius, steps over a plan corner, stations between the ends, pieces per section corner, pieces across] */
  detail: number[];
  warp: (s: number, y: number, n: number) => V3;
  /** crease angle of the shading, degrees */
  crease: number;
  /** sewn seams across the pad: a shallow groove in the face at each s, `half` wide to either side, `depth` deep, fading out half-way down the sides */
  seam?: { at: number[]; half: number; depth: number };
}
export function pad(k: Kit, spec: PadSpec): Mesh {
  const { length: L, thickness: t, warp } = spec, [c0, c1] = spec.corner, [rt, rb] = spec.edge, [ne, nc, nm, m, wd] = spec.detail.map(Math.round);
  if (!(L > 0 && t > rt + rb && Math.min(c0, c1) >= Math.max(rt, rb))) throw new Error(`pad: needs length > 0, thickness > the two edge radii, plan corners >= edge radii (length ${L}, thickness ${t}, edges ${rt}, ${rb}, corners ${c0}, ${c1})`);
  // stations: dense over the edge radii and the plan corners at both ends, even between
  const quarter = (r: number, n: number) => Array.from({ length: n + 1 }, (_, i) => r * (1 - Math.cos((i / n) * (Math.PI / 2))));
  const near = (c: number) => [...quarter(rt, ne), ...quarter(rb, ne), ...quarter(c, nc)];
  const a = Math.max(c0, rt, rb), b = L - Math.max(c1, rt, rb);
  const seam = spec.seam, seams = seam ? seam.at.flatMap((s) => [s - seam.half, s, s + seam.half]) : [];
  const all = [...near(c0), ...near(c1).map((e) => L - e), ...Array.from({ length: nm }, (_, i) => a + ((b - a) * (i + 1)) / (nm + 1)).filter((s) => !seam || seam.at.every((q) => Math.abs(s - q) > 2 * seam.half)), ...seams].sort((p, q) => p - q);
  const groove = (s: number) => (seam ? seam.depth * Math.max(0, ...seam.at.map((q) => 1 - Math.abs(s - q) / seam.half)) : 0);
  const tol = L / 2000, stations: number[] = [];
  for (const s of all) if (!stations.length || s - stations[stations.length - 1] > tol) stations.push(s);
  stations[0] = 0; stations[stations.length - 1] = L;
  // how far a quarter circle of radius r has come in at the distance e from its start
  const cut = (r: number, e: number) => (e >= r ? 0 : r - Math.sqrt(Math.max(r * r - (r - e) * (r - e), 0)));
  const rings: V3[][] = stations.map((s) => {
    const hw = spec.width(s) / 2 - cut(c0, s) - cut(c1, L - s), dt = Math.max(cut(rt, s), cut(rt, L - s)), db = Math.max(cut(rb, s), cut(rb, L - s)), rtt = rt - dt, rbb = rb - db;
    if (!(hw > Math.max(rtt, rbb))) throw new Error(`pad: half width ${hw} at s = ${s} is smaller than an edge radius`);
    const pts: P2[] = [], q = Math.PI / 2;
    for (let i = 0; i <= wd; i++) pts.push([(hw - rtt) * (1 - (2 * i) / wd), -dt]);                                           // face, +y to -y
    for (let i = 1; i <= m; i++) { const g = q + (i / m) * q; pts.push([-(hw - rtt) + rtt * Math.cos(g), -dt - rtt + rtt * Math.sin(g)]); }
    for (let i = 0; i < m; i++) { const g = 2 * q + (i / m) * q; pts.push([-(hw - rbb) + rbb * Math.cos(g), -t + db + rbb + rbb * Math.sin(g)]); }
    for (let i = 0; i <= wd; i++) pts.push([-(hw - rbb) * (1 - (2 * i) / wd), -t + db]);                                      // far side, -y to +y
    for (let i = 1; i <= m; i++) { const g = 3 * q + (i / m) * q; pts.push([hw - rbb + rbb * Math.cos(g), -t + db + rbb + rbb * Math.sin(g)]); }
    for (let i = 0; i < m; i++) { const g = (i / m) * q; pts.push([hw - rtt + rtt * Math.cos(g), -dt - rtt + rtt * Math.sin(g)]); }
    const g = groove(s);
    return pts.map(([y, n]) => warp(s, y, n - g * clamp01(1 + (2 * n) / t)));
  });
  const N = rings[0].length, tris: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < N; i++) {
    const p = r * N + i, q2 = r * N + ((i + 1) % N), u = (r + 1) * N + ((i + 1) % N), v = (r + 1) * N + i;
    tris.push(p, q2, u, p, u, v);
  }
  // end faces: at both ends the section corners have shrunk to points, so a strip between the face row and the far row closes them
  const far = wd + 1 + 2 * m, last = (rings.length - 1) * N;
  for (let i = 0; i < wd; i++) {
    const f0 = i, f1 = i + 1, g1 = far + wd - i - 1, g0 = far + wd - i;
    tris.push(f0, g1, f1, f0, g0, g1);                               // start: against the ring's sense
    tris.push(last + f0, last + f1, last + g1, last + f0, last + g1, last + g0);
  }
  return k.shade(rings.flat(), tris, { crease: spec.crease, orient: true });
}
