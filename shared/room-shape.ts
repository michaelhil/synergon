// The room in plan: its outline, its walls and where the door and the window sit on them. Room metres, x east, y north.
// A room without `outline` is the rectangle width × depth; its door is on the south wall and its window on the north
// wall, both measured east from the west corner (as rooms have always been stored). A room with `outline` has that
// polygon, counter-clockwise, inside the box 0…width × 0…depth and touching its four sides; its walls are numbered from
// 0 in the outline's order (wall k runs from point k to point k + 1), and an opening names its wall and measures its
// offset along it from the wall's first point.
import raw from "../assets/manikin/params/runtime-scene.toml";
import type { RoomDimensions, RoomOpening } from "./room.ts";
import { stripRuntime } from "./runtime-params.ts";
import { PART_ID, reserved, wallId, type OpeningPart, type RoomPart, type WallPart } from "./scene.ts";

export type XY = [number, number];
type Room = Pick<RoomDimensions, "width" | "depth"> & Partial<Pick<RoomDimensions, "outline" | "door" | "window">>;
/** One wall: from a to b (counter-clockwise), its unit direction, and the unit normal pointing into the room. */
export interface RoomWall { index: number; a: XY; b: XY; length: number; along: XY; inward: XY; name: string }
/** An opening on its wall: from…to along the wall from its first point, and its two ends in the room. */
export interface OpeningSpan { wall: RoomWall; from: number; to: number; a: XY; b: XY }

/** The rules of every room's walls and openings where the scene sets nothing (runtime-scene.toml [room]). */
export interface RoomRules {
  wall_thickness: number; wall_thickness_share: number; window_sill_share: number; window_head_share: number;
  door_head_share: number; door_head_max: number; window_sash_share: number; double_door: number; fit_tolerance: number;
  outline_points: [number, number]; outline_side: number;
}
export const ROOM_RULES = (stripRuntime(raw) as { room: RoomRules }).room;
/** The width of a door or window added on a wall without one given: as a new empty scene's ([empty_room] door, window). */
export const NEW_OPENING = (({ door, window }) => ({ door: door[1], window: window[1] }))((stripRuntime(raw) as { empty_room: { door: [number, number]; window: [number, number] } }).empty_room);
export const OUTLINE_LIMITS = { points: ROOM_RULES.outline_points, side: ROOM_RULES.outline_side, snap: 1e-6 } as const;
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
/** The stretches of a wall of this length between the cuts made in it, as from…to along it (stretches shorter than the
 *  tolerance are none). */
function runsBetween(cuts: readonly { from: number; to: number }[], length: number, tol: number): [number, number][] {
  const runs: [number, number][] = []; let at = 0;
  for (const c of [...cuts].sort((p, q) => p.from - q.from)) { if (c.from > at + tol) runs.push([at, c.from]); at = Math.max(at, c.to); }
  if (length > at + tol) runs.push([at, length]);
  return runs;
}
/** A wall's stretches between its openings, as from…to along it. */
export function wallRuns(room: Room, wall: RoomWall): [number, number][] {
  const cuts = (["door", "window"] as const).map(k => openingSpan(room, k)).filter((s): s is OpeningSpan => !!s && s.wall.index === wall.index);
  return runsBetween(cuts, wall.length, ROOM_RULES.fit_tolerance);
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
/** The outline moved outward by `t`, or by each wall's own thickness (`t[k]` for wall k): each wall's outer face, the
 *  corners mitred (where two walls' outer lines meet). One thickness for all is the arithmetic of one per wall, all equal. */
export function outlineOutside(room: Room, t: number | readonly number[]): XY[] {
  const walls = roomWalls(room), n = walls.length, at = (k: number) => typeof t === "number" ? t : t[k]!;
  return walls.map((w, i) => {
    const p = walls[(i + n - 1) % n], tp = at((i + n - 1) % n), tw = at(i);
    // the corner where the previous wall's and this wall's outer lines meet
    const a: XY = [p.a[0] - p.inward[0] * tp, p.a[1] - p.inward[1] * tp], b: XY = [w.a[0] - w.inward[0] * tw, w.a[1] - w.inward[1] * tw];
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
  if (span.from < -ROOM_RULES.fit_tolerance || span.to > span.wall.length + ROOM_RULES.fit_tolerance) return "The " + key + " must fit within the wall width.";
  return null;
}
/** An outline scaled to a new box (when a room's width or depth changes), on the nanometre grid (clean). A corner on the
 *  box's far side goes exactly to the new size and one at 0 stays 0, so the outline always spans its box and those corners
 *  come back exactly after any walk of resizes; a corner inside the box comes back to within about 1e-7 m, as each scale
 *  builds on the last. */
export function scaleOutline(outline: XY[], from: [number, number], to: [number, number]): XY[] {
  const s = (v: number, k: 0 | 1) => v === from[k] ? to[k] : clean(v * to[k] / from[k]);
  return outline.map(([x, y]) => [s(x, 0), s(y, 1)]);
}

// ---- the room of a scene of parts (synergon-scene/1, step 5) ------------------------------------------------------------
// The room part holds its walls (wall-<k>, one per edge of its outline, counter-clockwise) and each wall its doors and
// windows. A wall's thickness, an opening's height and sill are stored only when a command names them; absent, the rule
// (ROOM_RULES) applies to the room as it is. roomShape gives every wall and opening its numbers, for every reader;
// resizeRoom gives the room after a change of size, outline, thickness or opening, or the reason it cannot be.

/** A wall with its id and thickness, and where the thickness comes from: its own, the room's, or the rule. */
export interface ShapeWall extends RoomWall { id: string; thickness: number; by: "wall" | "room" | "rule" }
/** An opening on its wall: from…to along it from the wall's first corner, its room ends, sill and head above the floor,
 *  its leaves (a door as wide as double_door has two), and which of its height and sill are set rather than the rule's. */
export interface ShapeOpening extends OpeningSpan {
  id: string; kind: "door" | "window"; label?: string; wall: ShapeWall; width: number;
  sill: number; head: number; leaves: 1 | 2; set: { height: boolean; sill: boolean };
}
export interface RoomShape { walls: ShapeWall[]; openings: ShapeOpening[]; /** The outline grown by each wall's thickness. */ outer: XY[] }

/** What an opening is called where people read it: its label, else its id, with a generated id ("door-2") read as words
 *  ("Door 2"). */
export const openingLabel = (o: { id: string; label?: string }) => o.label ?? o.id.replace(/^(door|window)-(\d+)$/, (_, k: string, n: string) => k[0]!.toUpperCase() + k.slice(1) + " " + n);
/** Rounded to the nanometre (as shared/room-geometry.ts rounds): what a measured offset is stored as. */
export const clean = (n: number) => Math.round(n * 1e9) / 1e9;
/** The rule's thickness of a room's walls. */
export const ruleThickness = (room: Pick<RoomPart, "width" | "depth">, rules: RoomRules = ROOM_RULES) =>
  Math.min(rules.wall_thickness, Math.min(room.width, room.depth) * rules.wall_thickness_share);

export function roomShape(room: RoomPart, rules: RoomRules = ROOM_RULES): RoomShape {
  const rule = ruleThickness(room, rules), parts = room.parts ?? {};
  const walls: ShapeWall[] = roomWalls(room).map(w => {
    const id = wallId(w.index), own = parts[id]?.thickness;
    return { ...w, id, thickness: own ?? room.wall_thickness ?? rule, by: own !== undefined ? "wall" : room.wall_thickness !== undefined ? "room" : "rule" };
  });
  const h = room.height, doorHead = Math.min(h * rules.door_head_share, rules.door_head_max);
  const openings: ShapeOpening[] = [];
  for (const wall of walls) for (const [id, o] of Object.entries(parts[wall.id]?.parts ?? {})) {
    const from = o.at.pos[0], to = from + o.width, at = (s: number): XY => [wall.a[0] + wall.along[0] * s, wall.a[1] + wall.along[1] * s];
    const sill = o.kind === "door" ? 0 : o.sill ?? h * rules.window_sill_share;
    const head = o.height !== undefined ? sill + o.height : o.kind === "door" ? doorHead : h * rules.window_head_share;
    openings.push({ id, kind: o.kind, ...(o.label !== undefined && { label: o.label }), wall, width: o.width, from, to, a: at(from), b: at(to), sill, head,
      leaves: o.kind === "door" && o.width >= rules.double_door ? 2 : 1, set: { height: o.height !== undefined, sill: o.sill !== undefined } });
  }
  return { walls, openings, outer: outlineOutside(room, walls.map(w => w.thickness)) };
}
/** How far a wall runs on past its first and its second corner so that its outer face meets each neighbour's (the mitred
 *  corner of RoomShape.outer): with the turn θ at the corner and the thicknesses t (this wall) and u (the neighbour),
 *  t·tan(θ/2) + (u − t)/sin θ along the wall; none at a corner that turns inward. Neighbours of equal thickness give
 *  t·tan(θ/2) exactly, the arithmetic one thickness for every wall has always been drawn with. */
export function wallRunOn(walls: readonly ShapeWall[], index: number): [number, number] {
  const n = walls.length, w = walls[index]!, prev = walls[(index + n - 1) % n]!, next = walls[(index + 1) % n]!, t = w.thickness;
  const turn = (a: RoomWall, b: RoomWall) => Math.atan2(a.along[0] * b.along[1] - a.along[1] * b.along[0], a.along[0] * b.along[0] + a.along[1] * b.along[1]);
  const runOn = (theta: number, u: number) => Math.max(0, t * Math.tan(theta / 2) + (u === t ? 0 : (u - t) / Math.sin(theta)));
  return [runOn(turn(prev, w), prev.thickness), runOn(turn(w, next), next.thickness)];
}
/** The stretches of a wall between its openings, as from…to along it. */
export function shapeRuns(shape: Pick<RoomShape, "openings">, wall: Pick<RoomWall, "index" | "length">, rules: RoomRules = ROOM_RULES): [number, number][] {
  return runsBetween(shape.openings.filter(o => o.wall.index === wall.index), wall.length, rules.fit_tolerance);
}

/** Why a room's walls and openings are not as they must be: its outline (when it has one) a room's, each opening on its
 *  wall within the tolerance, under the ceiling, a window's head above its sill, no two overlapping on one wall, and at
 *  least one door. */
export function shapeProblems(room: RoomPart, given?: RoomShape, rules: RoomRules = ROOM_RULES): string[] {
  // the outline first: a malformed one is reported, and the walls are not built from it
  if (room.outline !== undefined) { const why = outlineProblem(room.outline, room.width, room.depth); if (why) return [why]; }
  const out: string[] = [], tol = rules.fit_tolerance, shape = given ?? roomShape(room, rules);
  for (const w of shape.walls) if (!(w.thickness > 0)) out.push(w.id + ": a wall's thickness is above 0");
  for (const o of shape.openings) {
    if (!(o.width > 0) || !(o.from >= -tol) || !(o.to <= o.wall.length + tol)) out.push(o.id + " does not fit " + o.wall.id + " (" + clean(o.wall.length) + " m long)");
    if (!(o.head > o.sill)) out.push(o.id + ": its head is not above its sill");
    if (o.head > room.height + tol) out.push(o.id + ": its head is above the ceiling (" + room.height + " m)");
  }
  for (const w of shape.walls) {
    const on = shape.openings.filter(o => o.wall.index === w.index).sort((p, q) => p.from - q.from);
    for (let k = 1; k < on.length; k++) if (on[k]!.from < on[k - 1]!.to - tol) out.push(on[k - 1]!.id + " and " + on[k]!.id + " overlap on " + w.id);
  }
  if (!shape.openings.some(o => o.kind === "door")) out.push("a room has at least one door");
  return out;
}

/** A change of a room: its box, its outline (null: back to the box), its walls' thickness (by wall id, or "*" for the
 *  room's one value; null: back to the rule) and its openings (a new wall and offset, width, height and sill; null:
 *  back to the rule). */
export interface RoomPatch {
  width?: number; depth?: number; height?: number; outline?: [number, number][] | null;
  walls?: Record<string, { thickness: number | null }>;
  /** By id: null removes it; a new id with kind, wall, offset and width adds it. */
  openings?: Record<string, { kind?: "door" | "window"; label?: string; wall?: string; offset?: number; width?: number; height?: number | null; sill?: number | null } | null>;
}
export type Resized = { room: RoomPart; dropped: string[] } | { problem: string };

const placeOf = (room: RoomPart) => {
  const out = new Map<string, { wall: string; part: OpeningPart }>();
  for (const [w, wall] of Object.entries(room.parts ?? {})) for (const [id, part] of Object.entries(wall.parts ?? {})) out.set(id, { wall: w, part });
  return out;
};
/** The room after a change, with its openings moved with their walls, or why the change cannot be made.
 *  - An opening whose wall's first corner did not move keeps its stored offset. One whose corner moved has its centre
 *    projected onto the wall's new line and its offset measured again from that corner, rounded to the nanometre.
 *  - An opening that starts within the tolerance of 0, or ends within it of its wall's length, is stored flush.
 *  - A new outline with another number of walls drops each wall's own thickness (named in `dropped`; the room's own value
 *    stays) and must name every opening's new wall in the same change.
 *  - What does not fit, overlaps, rises above the ceiling or leaves the room without a door refuses, with the reason. */
export function resizeRoom(room: RoomPart, patch: RoomPatch, rules: RoomRules = ROOM_RULES): Resized {
  const width = patch.width ?? room.width, depth = patch.depth ?? room.depth, height = patch.height ?? room.height;
  if (![width, depth, height].every(n => Number.isFinite(n) && n > 0)) return { problem: "A room's width, depth and height are above 0." };
  // a new outline brings its own box unless the same change states one; a box change scales the outline with it
  let outline = patch.outline === null ? undefined : patch.outline ?? room.outline;
  // sizes on the nanometre grid, as offsets are, before the outline is scaled: with every input on it, a measured offset
  // is exact, so nothing drifts
  let w = clean(width), d = clean(depth);
  if (patch.outline !== undefined && patch.outline !== null) {
    const corners: unknown[] = Array.isArray(patch.outline) ? patch.outline : [], far = (k: 0 | 1) => Math.max(...corners.map(p => Array.isArray(p) ? p[k] : NaN));
    const why = outlineProblem(patch.outline, patch.width ?? far(0), patch.depth ?? far(1));
    if (why) return { problem: why };
    if (patch.width === undefined) w = clean(Math.max(...patch.outline.map(p => p[0]))); if (patch.depth === undefined) d = clean(Math.max(...patch.outline.map(p => p[1])));
  }
  else if (outline && (w !== room.width || d !== room.depth)) outline = scaleOutline(outline, [room.width, room.depth], [w, d]);
  if (outline) { const why = outlineProblem(outline, w, d); if (why) return { problem: why }; }
  const { parts: _, outline: _o, ...own } = room;
  const next: RoomPart = { ...own, width: w, depth: d, height, ...(outline && { outline: outline.map(([x, y]) => [x, y] as [number, number]) }), parts: {} };
  const before = roomWalls(room), after = roomWalls(next), same = before.length === after.length, dropped: string[] = [];
  const named = patch.openings ?? {}, places = placeOf(room);
  for (const [id, change] of Object.entries(named)) {
    const had = places.get(id);
    if (change === null) { if (!had) return { problem: "The room has no opening " + id + "." }; places.delete(id); continue; }
    if (had) { if (change.kind !== undefined && change.kind !== had.part.kind) return { problem: id + " is a " + had.part.kind + ": an opening keeps its kind." }; continue; }
    // a new opening: its kind, its wall, its place and its width
    if (!PART_ID.test(id) || reserved(id)) return { problem: id + ": an opening's id is a letter, then letters, digits, hyphens or underscores (not room or wall-<n>)." };
    if ((change.kind !== "door" && change.kind !== "window") || change.wall === undefined || change.offset === undefined || change.width === undefined)
      return { problem: "A new opening " + id + " needs kind (door or window), wall, offset and width." };
    places.set(id, { wall: change.wall, part: { kind: change.kind, ...(change.label !== undefined && { label: change.label }), at: { pos: [change.offset, 0, 0] }, width: change.width } });
  }
  if (!same) {
    const unnamed = [...places.keys()].filter(id => named[id]?.wall === undefined);
    if (unnamed.length) return { problem: "The new outline has " + after.length + " walls, not " + before.length + ": name the new wall of every opening (" + unnamed.join(", ") + ") in the same change." };
  }
  for (const wall of after) {
    const id = wallId(wall.index), was = same ? room.parts?.[id] : undefined, part: WallPart = { kind: "wall" };
    if (was?.thickness !== undefined) part.thickness = was.thickness;
    next.parts[id] = part;
  }
  if (!same) for (const [id, wall] of Object.entries(room.parts ?? {})) if (wall.thickness !== undefined) dropped.push(id + " thickness " + wall.thickness);
  // thickness: by wall, or the room's one value
  for (const [id, v] of Object.entries(patch.walls ?? {})) {
    if (!v || typeof v !== "object" || v.thickness === undefined) return { problem: "A wall's change is { thickness: <metres above 0> or null for the rule }." };
    if (v.thickness !== null && !(Number.isFinite(v.thickness) && v.thickness > 0)) return { problem: "A wall's thickness is above 0 (metres), or null for the rule." };
    if (id === "*") { if (v.thickness === null) delete next.wall_thickness; else next.wall_thickness = v.thickness; continue; }
    const part = next.parts[id];
    if (!part) return { problem: "The room has no wall " + id + " (its walls are wall-0 to " + wallId(after.length - 1) + ")." };
    if (v.thickness === null) delete part.thickness; else part.thickness = v.thickness;
  }
  // openings: each to its wall, moved with it, then the change named for it
  const tol = rules.fit_tolerance;
  for (const [id, { wall: from, part: o }] of places) {
    const change = named[id] ?? {}, to = change.wall ?? from, label = change.label, target = after.find(x => wallId(x.index) === to);
    if (!target) return { problem: id + ": the room has no wall " + to + " (its walls are wall-0 to " + wallId(after.length - 1) + ")." };
    const width = change.width ?? o.width;
    let offset = change.offset ?? o.at.pos[0];
    if (change.offset === undefined && same && to === from) {
      const old = before[target.index]!;
      if (old.a[0] !== target.a[0] || old.a[1] !== target.a[1]) {
        const c = o.at.pos[0] + o.width / 2, cx = old.a[0] + old.along[0] * c, cy = old.a[1] + old.along[1] * c;
        offset = clean((cx - target.a[0]) * target.along[0] + (cy - target.a[1]) * target.along[1] - width / 2);
      }
    }
    if (Math.abs(offset) <= tol) offset = 0;
    else if (Math.abs(offset + width - target.length) <= tol) offset = clean(target.length - width);
    const moved: OpeningPart = { ...o, ...(label !== undefined && { label }), at: { pos: [offset, 0, 0] }, width };
    for (const k of ["height", "sill"] as const) {
      const v = change[k];
      if (v === undefined) continue;
      if (v === null) { delete moved[k]; continue; }
      if (k === "sill" && o.kind === "door") return { problem: id + ": a door has no sill." };
      if (!(Number.isFinite(v) && (k === "sill" ? v >= 0 : v > 0))) return { problem: id + ": its " + k + " is " + (k === "sill" ? "0 or more" : "above 0") + " (metres), or null for the rule." };
      moved[k] = v;
    }
    if (!(Number.isFinite(width) && width > 0) || !Number.isFinite(offset)) return { problem: id + ": its width is above 0 and its offset a number (metres)." };
    (next.parts[to]!.parts ??= {})[id] = moved;
  }
  const problems = shapeProblems(next, roomShape(next, rules), rules);
  return problems.length ? { problem: problems.join("; ") + "." } : { room: next, dropped };
}

/** The smallest width (axis 0) or depth (axis 1) a room can take with every opening still on its wall: for a box, the
 *  largest end of an opening along the side that moves; for an outline, found by bisection with resizeRoom. 0 when
 *  nothing limits it. */
export function roomMinimum(room: RoomPart, axis: 0 | 1, rules: RoomRules = ROOM_RULES): number {
  const size = axis === 0 ? room.width : room.depth;
  if (!room.outline) {
    // the walls the moving side runs along: the south and north walls for the width, the east and west for the depth
    const along = roomShape(room, rules).openings.filter(o => Math.abs(o.wall.along[axis]) > 0.5);
    return Math.max(0, ...along.map(o => Math.max(o.a[axis], o.b[axis])));
  }
  const fits = (s: number) => "room" in resizeRoom(room, axis === 0 ? { width: s } : { depth: s }, rules);
  if (!fits(size)) return size;
  let lo = 0, hi = size;
  while (hi - lo > 1e-6) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  return hi;
}
