// Where a placed asset may stand: a footprint wholly outside the room is refused (an asset went to x = 400 m without a
// word, agents review M-11), and an asset added without a position goes to a free place instead of the corner (0, 0).
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom, roomOutline, type XY } from "../shared/room-shape.ts";
import type { RoomCatalog, AssetPlace, RoomRelease } from "../shared/room.ts";
import type { RoomPart } from "../shared/scene.ts";
import type { SceneView } from "../shared/scene-view.ts";

const plan = (p: { x: number; y: number; yaw: number }, release: RoomRelease): XY[] => footprint(p as AssetPlace, release).vertices;
const edges = (p: XY[]) => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const);
const cross = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Is a point in a convex outline (either turning sense)? */
const within = (p: XY, shape: XY[]) => { const s = edges(shape).map(([a, b]) => cross(a, b, p)); return s.every(v => v >= 0) || s.every(v => v <= 0); };

/** True when no part of the footprint is in the room (one that only touches or straddles a wall is not outside). */
export function outsideRoom(room: Pick<RoomPart, "width" | "depth" | "outline">, placed: { x: number; y: number; yaw: number }, release: RoomRelease): boolean {
  const shape = plan(placed, release), outline = roomOutline(room);
  if (shape.some(([x, y]) => insideRoom(room, x, y)) || outline.some(p => within(p, shape))) return false;
  return !edges(shape).some(([a, b]) => edges(outline).some(([c, d]) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0));
}

/** Do two convex outlines come closer than `gap` metres? (separating axes; corners count a little wider than they are) */
function near(a: XY[], b: XY[], gap: number): boolean {
  for (const shape of [a, b]) for (const [p, q] of edges(shape)) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-9) continue;
    const n: XY = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], along = (s: XY[]) => s.map(v => v[0] * n[0] + v[1] * n[1]);
    const u = along(a), v = along(b);
    if (Math.max(...u) + gap <= Math.min(...v) + 1e-9 || Math.max(...v) + gap <= Math.min(...u) + 1e-9) return false;
  }
  return true;
}

/** Clear of the next asset, metres; the depth kept free before each door; the half side of a standing person's square. */
const GAP = 0.15, DOOR = 0.9, PERSON = 0.3;
/** A free place for a new asset: the one nearest the room's middle where its footprint is inside the room, GAP clear of
 *  every other, off the standing people and not before any door. A given x, y or yaw is kept. An asset that hangs on a
 *  wall goes to a wall without an opening there, its back to it. Null: the room has no such place. */
export function freePlace(scene: Pick<SceneView, "room" | "walls" | "openings" | "assets" | "people">, catalog: RoomCatalog, release: RoomRelease, given: { x?: number; y?: number; yaw?: number }): { x: number; y: number; yaw: number } | null {
  const { room } = scene, taken: XY[][] = scene.assets.flatMap(i => { const r = catalog.releases.find(x => x.id === i.release); return r ? [plan(i, r)] : []; });
  for (const p of scene.people) if (p.stand) { const { x, y } = p.stand; taken.push([[x - PERSON, y - PERSON], [x + PERSON, y - PERSON], [x + PERSON, y + PERSON], [x - PERSON, y + PERSON]]); }
  // each door's approach: the doorway and the floor DOOR metres in front of it
  const approaches = scene.openings.filter(o => o.kind === "door").map(door => {
    const inward = ([x, y]: XY): XY => [x + door.wall.inward[0] * DOOR, y + door.wall.inward[1] * DOOR];
    return [door.a, door.b, inward(door.b), inward(door.a)] as XY[];
  });
  const fits = (p: { x: number; y: number; yaw: number }) => {
    const shape = plan(p, release);
    if (!shape.every(([x, y]) => insideRoom(room, x, y, 1e-6)) || approaches.some(approach => near(shape, approach, 0))) return false;
    // a room that turns inwards: a wall may cut a footprint whose corners are all inside
    if (edges(shape).some(([a, b]) => edges(roomOutline(room)).some(([c, d]) => cross(a, b, c) * cross(a, b, d) < -1e-9 && cross(c, d, a) * cross(c, d, b) < -1e-9))) return false;
    return taken.every(t => !near(shape, t, GAP));
  };
  const round = (n: number) => Math.round(n * 100) / 100;
  if (release.variant === "wall" && given.x === undefined && given.y === undefined) {
    const { min, max } = release.footprint, half = (max[1] - min[1]) / 2, middle = (max[1] + min[1]) / 2;
    for (const w of [...scene.walls].sort((a, b) => b.length - a.length)) {
      const yaw = round(Math.atan2(-w.inward[1], -w.inward[0]) * 180 / Math.PI);       // its back (+x) to the wall
      if (given.yaw !== undefined && Math.abs(((given.yaw - yaw) % 360 + 540) % 360 - 180) > 1) continue;
      for (let k = 0; k * 0.1 <= w.length / 2 - half; k++) for (const s of k ? [k * 0.1, -k * 0.1] : [0]) {
        const at = w.length / 2 + s;
        if (scene.openings.some(o => o.wall.index === w.index && o.from < at + half && o.to > at - half)) continue;
        // a millimetre off the wall, so that rounding never puts the back through it
        const c = Math.cos(yaw * Math.PI / 180), t = Math.sin(yaw * Math.PI / 180), off = max[0] + 0.001;
        const x = w.a[0] + w.along[0] * at + w.inward[0] * off + t * middle, y = w.a[1] + w.along[1] * at + w.inward[1] * off - c * middle;
        const p = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, yaw: given.yaw ?? yaw };
        if (fits(p)) return p;
      }
    }
    return null;
  }
  // a grid of at most about 60 × 60 places, the nearest to the middle of the room first
  const yaw = given.yaw ?? 0, step = Math.max(0.1, room.width / 60, room.depth / 60), shape = plan({ x: 0, y: 0, yaw }, release);
  const [cx, cy] = [0, 1].map(k => (Math.min(...shape.map(p => p[k]!)) + Math.max(...shape.map(p => p[k]!))) / 2) as XY;   // the footprint's middle from its floor anchor
  const line = (fixed: number | undefined, size: number, offset: number) => fixed !== undefined ? [fixed] :
    Array.from({ length: Math.floor(size / step) + 1 }, (_, i) => round(size / 2 - offset + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * step));
  const places = line(given.x, room.width, cx).flatMap(x => line(given.y, room.depth, cy).map(y => ({ x, y, yaw, d: Math.hypot(x + cx - room.width / 2, y + cy - room.depth / 2) })));
  places.sort((a, b) => a.d - b.d);
  const found = places.find(fits);
  return found ? { x: found.x, y: found.y, yaw } : null;
}
