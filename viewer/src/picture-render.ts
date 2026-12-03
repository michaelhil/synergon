// The picture-only render (room-orbit-renderer.ts drawScreens). When nothing but the pictures of some screens changed (a camera
// page's next picture, uploaded into the same texture of the same material), those sheets alone are drawn again into the kept
// drawing buffer (preserveDrawingBuffer keeps its colour, depth and samples) instead of the whole scene: 2 draw calls instead of
// 458 (2026-12-03). With the camera, the lights and every other object as they were at the last render, a sheet drawn again with
// the same program writes the same depth, so it passes the depth test exactly where it was the nearest thing and nowhere else;
// what stands in front of it keeps its pixels. That holds only for things that are themselves opaque and depth-tested. This file
// decides, from bounding boxes, whether anything else could make the whole render's pixels differ; where it could, the view
// draws as before (a part render of the whole scene).
import * as THREE from "three";

/** How an object draws, as far as a sheet drawn again over it is concerned. */
export type Hazard =
  /** blended, or without writing depth: what it adds to a sheet's pixels where it lies nearer would be painted over */
  | "blended"
  /** drawn without the depth test, without colour, or with another depth comparison: the drawing order decides, so it
   *  counts wherever it overlaps */
  | "unordered";

/** Whether a material writes like an opaque surface: depth tested (less, or less or equal) and written, colour written, and
 *  not blended. `null` if so, otherwise the way it could make a sheet drawn alone differ. */
export function hazardOf(m: THREE.Material): Hazard | null {
  if (!m.depthTest || !m.colorWrite || (m.depthFunc !== THREE.LessEqualDepth && m.depthFunc !== THREE.LessDepth) || m.stencilWrite) return "unordered";
  // three blends an opaque material only when its blending is other than normal (WebGLRenderer setMaterial)
  if (m.transparent || !m.depthWrite || (m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending)) return "blended";
  return null;
}

/** What a camera sees of a box: its rectangle in CSS px of a `width` × `height` view (x from the left, y from the top), and its
 *  nearest and farthest distance along the view direction. */
export interface Extent { x0: number; y0: number; x1: number; y1: number; near: number; far: number }
/** Anywhere in the view, at any distance. */
export const EVERYWHERE: Extent = { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity, near: -Infinity, far: Infinity };

const corner = new THREE.Vector3(), clip = new THREE.Vector4();
/** The extent of a box (in the space `world` maps to the world) as `camera` sees it (its matrices up to date); everywhere when
 *  a corner lies on or behind the camera's plane. `margin`: CSS px added on every side. */
export function extentOf(box: THREE.Box3, world: THREE.Matrix4, camera: THREE.Camera, width: number, height: number, margin = 0): Extent {
  if (box.isEmpty()) return { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, near: Infinity, far: -Infinity };
  const e = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, near: Infinity, far: -Infinity };
  for (let k = 0; k < 8; k++) {
    corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(world).applyMatrix4(camera.matrixWorldInverse);
    const distance = -corner.z;
    clip.set(corner.x, corner.y, corner.z, 1).applyMatrix4(camera.projectionMatrix);
    if (clip.w <= 1e-6) return EVERYWHERE;
    const x = (clip.x / clip.w + 1) / 2 * width, y = (1 - clip.y / clip.w) / 2 * height;
    e.x0 = Math.min(e.x0, x); e.y0 = Math.min(e.y0, y); e.x1 = Math.max(e.x1, x); e.y1 = Math.max(e.y1, y);
    e.near = Math.min(e.near, distance); e.far = Math.max(e.far, distance);
  }
  e.x0 -= margin; e.y0 -= margin; e.x1 += margin; e.y1 += margin;
  return e;
}
/** Two rectangles share a point (edges included). */
export const overlap = (a: Extent, b: Extent) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** A rectangle in CSS px from the top left: x0, y0, x1, y1. */
export type Rect = [number, number, number, number];
/** A sheet as the camera sees it: its extent, and its outline as rows, each the rectangle the sheet's pixels in that band lie in
 *  (a curved sheet seen at an angle covers far less than its box's rectangle). */
export interface Seen { extent: Extent; rows: Rect[] }
/** The points (x, y in CSS px, one pair per vertex; null: one lies on or behind the camera's plane) of a geometry's vertices in a
 *  world matrix as `camera` sees them. */
export function projectPoints(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, world: THREE.Matrix4, camera: THREE.Camera, width: number, height: number): Float64Array | null {
  const out = new Float64Array(2 * position.count);
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i).applyMatrix4(world).applyMatrix4(camera.matrixWorldInverse);
    clip.set(corner.x, corner.y, corner.z, 1).applyMatrix4(camera.projectionMatrix);
    if (clip.w <= 1e-6) return null;
    out[2 * i] = (clip.x / clip.w + 1) / 2 * width; out[2 * i + 1] = (1 - clip.y / clip.w) / 2 * height;
  }
  return out;
}
/** A sheet's outline as `bands` rows between its lowest and highest point: per row, the rectangles of the triangles that reach into
 *  it, merged where they touch (so the two arms of a bent sheet stay apart and the rows hold the sheet whole), grown by `margin` px. */
export function rowsOf(points: ArrayLike<number>, index: ArrayLike<number> | null, bands: number, margin: number): Rect[] {
  let top = Infinity, bottom = -Infinity;
  for (let i = 1; i < points.length; i += 2) { top = Math.min(top, points[i]!); bottom = Math.max(bottom, points[i]!); }
  if (!(bottom >= top)) return [];
  const step = Math.max((bottom - top) / bands, 1e-6), spans: [number, number][][] = Array.from({ length: bands }, () => []);
  const n = index ? index.length : points.length / 2, at = (j: number) => index ? index[j]! : j;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = at(t), b = at(t + 1), c = at(t + 2);
    const x0 = Math.min(points[2 * a]!, points[2 * b]!, points[2 * c]!), x1 = Math.max(points[2 * a]!, points[2 * b]!, points[2 * c]!);
    const y0 = Math.min(points[2 * a + 1]!, points[2 * b + 1]!, points[2 * c + 1]!), y1 = Math.max(points[2 * a + 1]!, points[2 * b + 1]!, points[2 * c + 1]!);
    for (let k = Math.max(0, Math.floor((y0 - top) / step)); k <= Math.min(bands - 1, Math.floor((y1 - top) / step)); k++) spans[k]!.push([x0 - margin, x1 + margin]);
  }
  const rows: Rect[] = [];
  for (const [k, list] of spans.entries()) {
    list.sort((p, q) => p[0] - q[0]);
    let open: [number, number] | null = null;
    const close = () => { if (open) rows.push([open[0], top + k * step - margin, open[1], top + (k + 1) * step + margin]); };
    for (const sp of list) { if (open && sp[0] <= open[1]) open[1] = Math.max(open[1], sp[1]); else { close(); open = [sp[0], sp[1]]; } }
    close();
  }
  return rows;
}
/** The part of the sheet's rows an extent reaches into, as one rectangle (null: none). */
export function cover(e: Extent, rows: readonly Rect[]): Rect | null {
  const out: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rows) {
    if (e.x0 > r[2] || r[0] > e.x1 || e.y0 > r[3] || r[1] > e.y1) continue;
    out[0] = Math.min(out[0], Math.max(r[0], e.x0)); out[1] = Math.min(out[1], Math.max(r[1], e.y0));
    out[2] = Math.max(out[2], Math.min(r[2], e.x1)); out[3] = Math.max(out[3], Math.min(r[3], e.y1));
  }
  return out[2] >= out[0] ? out : null;
}

export interface Other { extent: Extent; hazard: Hazard | "shares" }
/** What the boxes say about drawing sheets alone over the kept buffer. `why`: they may not (an object drawn without depth order
 *  over a sheet, or another object that shows a sheet's picture), and `at` is that object. Otherwise `ask` lists the blended
 *  objects that reach into a sheet's outline and lie not surely behind it, with the part of the outline they reach into (within
 *  the view): the sheets may be drawn alone only if none of them shows anywhere there, which the view asks the graphics chip
 *  (an occlusion query against the kept depth; room-orbit-renderer.ts). Conservative by construction: boxes, not shapes. */
export interface Verdict { why: string | null; at: number; ask: { sheet: number; at: number; rect: Rect }[] }
export function aloneVerdict(sheets: readonly Seen[], others: readonly Other[], view: Extent): Verdict {
  const ask: Verdict["ask"] = [], clamp = (r: Rect): Rect | null => { const c: Rect = [Math.max(r[0], view.x0), Math.max(r[1], view.y0), Math.min(r[2], view.x1), Math.min(r[3], view.y1)]; return c[2] > c[0] && c[3] > c[1] ? c : null; };
  for (const [at, o] of others.entries()) {
    if (o.hazard === "shares") { if (overlap(o.extent, view)) return { why: "another object shows the picture", at, ask: [] }; continue; }
    for (const [i, s] of sheets.entries()) {
      const over = overlap(o.extent, s.extent) ? cover(o.extent, s.rows) : null;
      if (!over) continue;
      if (o.hazard === "unordered") return { why: "an object drawn without depth order overlaps a picture screen", at, ask: [] };
      // blended, in front of the sheet or not surely behind it: whether it shows there is asked (nothing to ask out of the view)
      const rect = o.extent.near < s.extent.far ? clamp(over) : null;
      if (rect) ask.push({ sheet: i, at, rect });
    }
  }
  return { why: null, at: -1, ask };
}
