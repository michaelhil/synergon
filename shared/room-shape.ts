// The room in plan: its outline, its walls and where the door and the window sit on them. Room metres, x east, y north.
// A room without `outline` is the rectangle width × depth; its door is on the south wall and its window on the north
// wall, both measured east from the west corner (as rooms have always been stored). A room with `outline` has that
// polygon, counter-clockwise, inside the box 0…width × 0…depth and touching its four sides; its walls are numbered from
// 0 in the outline's order (wall k runs from point k to point k + 1), and an opening names its wall and measures its
// offset along it from the wall's first point.
import type { RoomDimensions, RoomOpening } from "./room.ts";

export type XY = [number, number];
type Room = Pick<RoomDimensions, "width" | "depth"> & Partial<Pick<RoomDimensions, "outline" | "door" | "window">>;
/** One wall: from a to b (counter-clockwise), its unit direction, and the unit normal pointing into the room. */
export interface RoomWall { index: number; a: XY; b: XY; length: number; along: XY; inward: XY; name: string }
/** An opening on its wall: from…to along the wall from its first point, and its two ends in the room. */
export interface OpeningSpan { wall: RoomWall; from: number; to: number; a: XY; b: XY }

export const OUTLINE_LIMITS = { points: [3, 32], side: 0.2, snap: 1e-6 } as const;
const COMPASS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** The outline, counter-clockwise from the first point (the rectangle starts at the south-west corner). */
export function roomOutline(room: Room): XY[] {
  return room.outline?.length ? room.outline.map(([x, y]) => [x, y] as XY) : [[0, 0], [room.width, 0], [room.width, room.depth], [0, room.depth]];
}
export function roomWalls(room: Room): RoomWall[] {
  const o = roomOutline(room);
  return o.map((a, index) => {
    const b = o[(index + 1) % o.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const along: XY = [(b[0] - a[0]) / length, (b[1] - a[1]) / length], inward: XY = [-along[1], along[0]];
    // named by the side of the room it closes: the compass direction of its outward normal
    const name = COMPASS[((Math.round(Math.atan2(-inward[1], -inward[0]) / (Math.PI / 4)) % 8) + 8) % 8];
    return { index, a, b, length: Math.hypot(b[0] - a[0], b[1] - a[1]), along, inward, name };
  });
}
/** The wall an opening is on: its own `wall`, else the south wall for the door and the north wall for the window. */
export function openingWall(room: Room, key: "door" | "window", opening?: RoomOpening | null): number {
  const o = opening === undefined ? room[key] : opening;
  if (o && Number.isInteger(o.wall)) return o.wall!;
  if (!room.outline?.length) return key === "door" ? 0 : 2;
  // an outline's opening without a wall: the wall that closes the south (door) or the north (window) the most
  const walls = roomWalls(room), want = key === "door" ? -1 : 1;
  return walls.reduce((best, w) => (-w.inward[1] * want * w.length > -walls[best].inward[1] * want * walls[best].length ? w.index : best), 0);
}
/** Where an opening is: null for a room without that opening. */
export function openingSpan(room: Room, key: "door" | "window", opening?: RoomOpening | null): OpeningSpan | null {
  const o = opening === undefined ? room[key] : opening;
  if (!o) return null;
  const wall = roomWalls(room)[openingWall(room, key, o)];
  if (!wall) return null;
  // a rectangle's window is stored from the west corner, and its north wall runs from the east
  const legacyNorth = key === "window" && !Number.isInteger(o.wall) && !room.outline?.length;
  const from = legacyNorth ? wall.length - o.offset - o.width : o.offset, to = from + o.width;
  const at = (s: number): XY => [wall.a[0] + wall.along[0] * s, wall.a[1] + wall.along[1] * s];
  return { wall, from, to, a: at(from), b: at(to) };
}
/** A wall's stretches between its openings, as from…to along it. */
export function wallRuns(room: Room, wall: RoomWall): [number, number][] {
  const cuts = (["door", "window"] as const).map(k => openingSpan(room, k)).filter((s): s is OpeningSpan => !!s && s.wall.index === wall.index)
    .sort((p, q) => p.from - q.from);
  const runs: [number, number][] = []; let at = 0;
  for (const c of cuts) { if (c.from > at + 1e-9) runs.push([at, c.from]); at = Math.max(at, c.to); }
  if (wall.length > at + 1e-9) runs.push([at, wall.length]);
  return runs;
}
export function roomArea(room: Room): number {
  const o = roomOutline(room);
  return Math.abs(o.reduce((sum, p, i) => sum + p[0] * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * p[1], 0)) / 2;
}
/** Is a floor point in the room (its walls included, within `slack` metres)? */
export function insideRoom(room: Room, x: number, y: number, slack = 1e-6): boolean {
  const o = roomOutline(room);
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[i], [bx, by] = o[j];
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= slack) return true;
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}
/** The outline moved outward by `t` (each wall's outer face; corners mitred). */
export function outlineOutside(room: Room, t: number): XY[] {
  const walls = roomWalls(room), n = walls.length;
  return walls.map((w, i) => {
    const p = walls[(i + n - 1) % n];
    // the corner where the previous wall's and this wall's outer lines meet
    const a: XY = [p.a[0] - p.inward[0] * t, p.a[1] - p.inward[1] * t], b: XY = [w.a[0] - w.inward[0] * t, w.a[1] - w.inward[1] * t];
    const cross = p.along[0] * w.along[1] - p.along[1] * w.along[0];
    if (Math.abs(cross) < 1e-9) return b;
    const s = ((b[0] - a[0]) * w.along[1] - (b[1] - a[1]) * w.along[0]) / cross;
    return [a[0] + p.along[0] * s, a[1] + p.along[1] * s] as XY;
  });
}
/** The stretches of the line x = at (or y = at, with `horizontal`) that lie in the room, as [from, to] along the line. */
export function roomChords(room: Room, at: number, horizontal = false): [number, number][] {
  const o = roomOutline(room), k = horizontal ? 1 : 0, hits: number[] = [];
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length];
    if ((a[k] > at) !== (b[k] > at)) hits.push(a[1 - k] + (b[1 - k] - a[1 - k]) * (at - a[k]) / (b[k] - a[k]));
  }
  hits.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-9) out.push([hits[i], hits[i + 1]]);
  return out;
}

const crosses = (p: XY, q: XY, a: XY, b: XY) => {
  const side = (u: XY, v: XY, w: XY) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
};
/** Why an outline cannot be a room's, or null. Checked against the room's width and depth (its box). */
export function outlineProblem(outline: unknown, width: number, depth: number): string | null {
  const [least, most] = OUTLINE_LIMITS.points;
  if (!Array.isArray(outline) || outline.length < least || outline.length > most) return "The outline needs " + least + " to " + most + " points.";
  if (!outline.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return "Each outline point is [x, y] in metres.";
  const o = outline as XY[], n = o.length, near = (a: number, b: number) => Math.abs(a - b) <= OUTLINE_LIMITS.snap;
  const xs = o.map(p => p[0]), ys = o.map(p => p[1]);
  if (!near(Math.min(...xs), 0) || !near(Math.min(...ys), 0) || !near(Math.max(...xs), width) || !near(Math.max(...ys), depth))
    return "The outline must span the room's box: x from 0 to width, y from 0 to depth.";
  let twice = 0;
  for (let i = 0; i < n; i++) {
    const a = o[i], b = o[(i + 1) % n];
    twice += a[0] * b[1] - b[0] * a[1];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < OUTLINE_LIMITS.side) return "Each wall of the outline must be at least " + OUTLINE_LIMITS.side + " m long.";
    for (let j = i + 2; j < n; j++) if ((j + 1) % n !== i && crosses(a, b, o[j], o[(j + 1) % n])) return "The outline crosses itself.";
  }
  if (!(twice > 0)) return "List the outline's points counter-clockwise (seen from above, north up).";
  return null;
}
/** Why an opening does not fit its wall, or null. */
export function openingProblem(room: Room, key: "door" | "window", opening: RoomOpening): string | null {
  if (![opening.width, opening.offset].every(Number.isFinite) || !(opening.width > 0) || opening.offset < 0) return "The " + key + " needs a width above 0 and an offset of 0 or more.";
  const walls = roomWalls(room);
  if (opening.wall !== undefined && (!Number.isInteger(opening.wall) || opening.wall < 0 || opening.wall >= walls.length)) return "The " + key + "'s wall must be a wall number from 0 to " + (walls.length - 1) + ".";
  const span = openingSpan(room, key, opening)!;
  if (span.from < -1e-9 || span.to > span.wall.length + 1e-9) return "The " + key + " must fit within the wall width.";
  return null;
}
/** An outline scaled to a new box (when a room's width or depth changes). */
export function scaleOutline(outline: XY[], from: [number, number], to: [number, number]): XY[] {
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  return outline.map(([x, y]) => [r(x * to[0] / from[0]), r(y * to[1] / from[1])]);
}
