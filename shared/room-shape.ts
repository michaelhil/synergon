// The room in plan: its outline, its walls and the doors and windows in them. Room metres, x east, y north. A room
// without `outline` is the rectangle width × depth, its outline running counter-clockwise from the south-west corner. A
// room with `outline` has that polygon, counter-clockwise, inside the box 0…width × 0…depth and touching its four sides.
// Its walls are numbered from 0 in the outline's order (wall k runs from point k to point k + 1; ids wall-0 …), and each
// door or window is a part of its wall, its offset measured along it from the wall's first corner (roomShape).
import raw from "../assets/manikin/params/runtime-scene.toml";
import type { RoomDimensions } from "./room.ts";
import { stripRuntime } from "./runtime-params.ts";
import { PART_ID, reserved, wallId, type OpeningPart, type RoomPart, type WallPart } from "./scene.ts";

export type XY = [number, number];
type Room = Pick<RoomDimensions, "width" | "depth"> & Partial<Pick<RoomDimensions, "outline">>;
/** One wall: from a to b (counter-clockwise), its unit direction, and the unit normal pointing into the room. */
export interface RoomWall { index: number; a: XY; b: XY; length: number; along: XY; inward: XY; name: string }
/** An opening on its wall: from…to along the wall from its first point, and its two ends in the room. */
export interface OpeningSpan { wall: RoomWall; from: number; to: number; a: XY; b: XY }

/** The rules of every room's walls and openings where the scene sets nothing (runtime-scene.toml [room]). */
export interface RoomRules {
  wall_thickness: number; wall_thickness_share: number; window_sill_share: number; window_head_share: number;
  door_head_share: number; door_head_max: number; window_sash_share: number; double_door: number; fit_tolerance: number;
  outline_points: [number, number]; outline_side: number;
  /** A door or window placed without an offset: the least wall it keeps from a corner and from another opening, and the
   *  narrowest it is made when the free stretch is shorter than a new one (it is refused below). */
  opening_return: number; door_min_width: number; window_min_width: number;
  /** A door placed without an offset keeps clear of every other door's swing: the step by which it is moved from the middle
   *  of its stretch, and the straight pieces a leaf's swept quarter disc is taken as (doorSwings). */
  door_swing_step: number; door_swing_segments: number;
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
/** The stretches of a wall of this length between the cuts made in it, as from…to along it (stretches shorter than the
 *  tolerance are none). */
function runsBetween(cuts: readonly { from: number; to: number }[], length: number, tol: number): [number, number][] {
  const runs: [number, number][] = []; let at = 0;
  for (const c of [...cuts].sort((p, q) => p.from - q.from)) { if (c.from > at + tol) runs.push([at, c.from]); at = Math.max(at, c.to); }
  if (length > at + tol) runs.push([at, length]);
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
  /** Its place among the room's openings of its kind with a generated id (door-1, door-4 …) and no label, counted in the order of the ids'
   *  numbers from 1: what its name says, so that the numbers close up when one is removed. */
  number?: number;
}
export interface RoomShape { walls: ShapeWall[]; openings: ShapeOpening[]; /** The outline grown by each wall's thickness. */ outer: XY[] }

/** What an opening is called where people read it: its label, else, for a generated id ("door-7"), its kind and its number
 *  in the room (ShapeOpening.number: "Door 2"), else its id. */
export const openingLabel = (o: { id: string; kind: "door" | "window"; label?: string; number?: number }) =>
  o.label ?? (o.number !== undefined ? o.kind[0]!.toUpperCase() + o.kind.slice(1) + " " + o.number : o.id);
/** The number of a generated opening id ("door-7" → 7), else undefined. */
export const generatedNumber = (id: string, kind: string) => { const m = new RegExp("^" + kind + "-(\\d+)$").exec(id); return m ? Number(m[1]) : undefined; };
/** What a wall is called where people read it: the side of the room it closes ("south wall"), when no other wall of the
 *  room closes the same side; else its number counted from 1 ("wall 3"). The ids (wall-0 …) stay internal. */
export const wallWords = (wall: Pick<RoomWall, "index" | "name">, walls: readonly Pick<RoomWall, "name">[]) =>
  walls.filter(w => w.name === wall.name).length === 1 ? wall.name + " wall" : "wall " + (wall.index + 1);
/** The end of a wall a place along it is told from, where people read it: the end on the left seen from inside the room
 *  (the wall's second corner, b), named by the compass when the wall runs east, north, west or south ("east end"), else by
 *  the wall it meets there ("the west wall"). Worked out from the wall's direction, for any outline. */
export function wallEndWords(wall: Pick<RoomWall, "index" | "along">, walls: readonly Pick<RoomWall, "index" | "name">[]): string {
  const sector = ((Math.round(Math.atan2(wall.along[1], wall.along[0]) / (Math.PI / 4)) % 8) + 8) % 8;
  if (sector % 2 === 0) return COMPASS[sector] + " end";
  const next = walls[(walls.findIndex(w => w.index === wall.index) + 1) % walls.length]!;
  return "the " + wallWords(next, walls);
}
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
  for (const kind of ["door", "window"] as const) {
    const generated = openings.filter(o => o.kind === kind && o.label === undefined && generatedNumber(o.id, kind) !== undefined);
    generated.sort((p, q) => generatedNumber(p.id, kind)! - generatedNumber(q.id, kind)!).forEach((o, i) => { o.number = i + 1; });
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
  /** By id: null removes it; a new id with kind and wall adds it, at offset with width, or without an offset placed on its
   *  wall by the rule (placeOpening). */
  openings?: Record<string, { kind?: "door" | "window"; label?: string; wall?: string; offset?: number; width?: number; height?: number | null; sill?: number | null } | null>;
}
export type Resized = { room: RoomPart; dropped: string[] } | { problem: string };
/** What an opening's field takes, where null has no meaning: only height and sill have a rule to go back to. */
const NO_RULE: Record<string, string> = { kind: "door or window", label: "a name", wall: "a wall id (wall-0, wall-1, …)", offset: "a number in metres", width: "a number in metres" };
/** Why a room.set's openings give null to a field that has no rule (only height and sill take null), or null when none
 *  does: read before the argument schema, whose own message ("expected an object or null") would not say which field. */
export function nullWithoutRule(patch: unknown): string | null {
  const openings = (patch as { openings?: unknown } | null)?.openings;
  if (!openings || typeof openings !== "object") return null;
  for (const [id, o] of Object.entries(openings)) if (o && typeof o === "object")
    for (const [k, v] of Object.entries(o)) if (v === null && Object.hasOwn(NO_RULE, k)) return id + ": " + k + " takes " + NO_RULE[k] + "; only height and sill take null (the rule's value).";
  return null;
}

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
  const named = patch.openings ?? {}, places = placeOf(room), autos: string[] = [];
  for (const [id, change] of Object.entries(named)) {
    const had = places.get(id);
    if (change === null) { if (!had) return { problem: "The room has no opening " + id + "." }; places.delete(id); continue; }
    if (had) { if (change.kind !== undefined && change.kind !== had.part.kind) return { problem: id + " is a " + had.part.kind + ": an opening keeps its kind." }; continue; }
    // a new opening: its kind, its wall, its place and its width
    if (!PART_ID.test(id) || reserved(id)) return { problem: id + ": an opening's id is a letter, then letters, digits, hyphens or underscores (not room or wall-<n>)." };
    if ((change.kind !== "door" && change.kind !== "window") || change.wall === undefined || (change.offset !== undefined && change.width === undefined))
      return { problem: "A new opening " + id + " needs kind (door or window) and wall, and with an offset its width (without an offset it is placed on its wall)." };
    // without an offset: placed once every other opening is on its wall
    if (change.offset === undefined) { autos.push(id); continue; }
    places.set(id, { wall: change.wall, part: { kind: change.kind, ...(change.label !== undefined && { label: change.label }), at: { pos: [change.offset, 0, 0] }, width: change.width! } });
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
  const put = (id: string, from: string, o: OpeningPart, placed = false): string | undefined => {
    const change = named[id] ?? {}, to = change.wall ?? from, label = change.label, target = after.find(x => wallId(x.index) === to);
    if (!target) return id + ": the room has no wall " + to + " (its walls are wall-0 to " + wallId(after.length - 1) + ").";
    const width = change.width ?? o.width;
    let offset = change.offset ?? o.at.pos[0];
    if (change.offset === undefined && !placed && same && to === from) {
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
      if (k === "sill" && o.kind === "door") return id + ": a door has no sill.";
      if (!(Number.isFinite(v) && (k === "sill" ? v >= 0 : v > 0))) return id + ": its " + k + " is " + (k === "sill" ? "0 or more" : "above 0") + " (metres), or null for the rule.";
      moved[k] = v;
    }
    if (!(Number.isFinite(width) && width > 0) || !Number.isFinite(offset)) return id + ": its width is above 0 and its offset a number (metres).";
    (next.parts[to]!.parts ??= {})[id] = moved;
    return undefined;
  };
  for (const [id, { wall: from, part: o }] of places) { const why = put(id, from, o); if (why) return { problem: why }; }
  for (const id of autos) {
    const change = named[id]!, kind = change.kind as "door" | "window", target = after.find(x => wallId(x.index) === change.wall);
    if (!target) return { problem: id + ": the room has no wall " + change.wall + " (its walls are wall-0 to " + wallId(after.length - 1) + ")." };
    const spot = placeOpening(roomShape(next, rules), target, kind, change.width, rules);
    if ("problem" in spot) return spot;
    const why = put(id, change.wall!, { kind, ...(change.label !== undefined && { label: change.label }), at: { pos: [spot.offset, 0, 0] }, width: spot.width }, true);
    if (why) return { problem: why };
  }
  const problems = shapeProblems(next, roomShape(next, rules), rules);
  return problems.length ? { problem: problems.join("; ") + "." } : { room: next, dropped };
}

/** The floor a door's leaves sweep as they open into the room: one quarter disc per leaf, hinged at the opening's first end
 *  (and a double door's second leaf at its far end), from the leaf shut along the wall to the leaf open square to it, as
 *  the plan draws it. Each is a convex polygon (its hinge, then door_swing_segments straight pieces along its arc, inside
 *  the arc), in room metres. */
export function doorSwings(o: { a: XY; b: XY; width: number; leaves: 1 | 2; wall: Pick<RoomWall, "along" | "inward"> }, rules: RoomRules = ROOM_RULES): XY[][] {
  const { along, inward } = o.wall, r = o.leaves === 2 ? o.width / 2 : o.width, n = Math.max(2, Math.round(rules.door_swing_segments));
  const leaf = (c: XY, shut: XY): XY[] => [c, ...Array.from({ length: n + 1 }, (_, k) => {
    const t = (k / n) * Math.PI / 2, cs = Math.cos(t), sn = Math.sin(t);
    return [c[0] + r * (cs * shut[0] + sn * inward[0]), c[1] + r * (cs * shut[1] + sn * inward[1])] as XY;
  })];
  return o.leaves === 2 ? [leaf(o.a, along), leaf(o.b, [-along[0], -along[1]])] : [leaf(o.a, along)];
}
/** Do two convex polygons share more than their edges (overlap deeper than the fit tolerance on every axis)? */
export function swingsCross(p: readonly XY[], q: readonly XY[], rules: RoomRules = ROOM_RULES): boolean {
  for (const poly of [p, q]) for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, nx = a[1] - b[1], ny = b[0] - a[0], len = Math.hypot(nx, ny);
    if (!len) continue;
    const span = (s: readonly XY[]) => { const d = s.map(v => (v[0] * nx + v[1] * ny) / len); return [Math.min(...d), Math.max(...d)]; };
    const [p0, p1] = span(p), [q0, q1] = span(q);
    if (Math.min(p1, q1) - Math.max(p0, q0) <= rules.fit_tolerance) return false;
  }
  return true;
}
/** Where a new door or window goes on a wall when no offset is given (step 5 designer gate M6): in the middle of the
 *  longest stretch of wall that keeps opening_return of wall to each corner and to each other opening; as wide as `width`
 *  when given, else as a new room's (NEW_OPENING), narrowed to the stretch down to the kind's minimum width. A door also
 *  keeps clear of every other door's swing, on its own wall and the others (second design look S-a): its leaves and
 *  theirs never sweep the same floor. It is moved from the middle by door_swing_step, then made as narrow as the least
 *  door, then tried on the next longest stretch. Refused, with the wall's name and the wall it needs, when no stretch is
 *  long enough, or every place is in another door's swing: openings are never packed edge to edge into corners, squeezed
 *  below their minimum, nor swung into each other. The same rule for every wall of every room. */
const onWall = (name: string) => name.startsWith("wall ") ? name : "the " + name;
export function placeOpening(shape: Pick<RoomShape, "openings" | "walls">, wall: Pick<RoomWall, "index" | "length" | "name" | "a" | "along" | "inward">, kind: "door" | "window", width?: number, rules: RoomRules = ROOM_RULES): { offset: number; width: number } | { problem: string } {
  const keep = rules.opening_return, least = width ?? (kind === "door" ? rules.door_min_width : rules.window_min_width), tol = rules.fit_tolerance;
  const usable = shapeRuns(shape, wall, rules).map(([a, b]) => [a + keep, b - keep] as [number, number]).filter(([a, b]) => b > a);
  // the longest stretch first; of two as long, the first along the wall
  const ordered = usable.map((r, k) => ({ r, k, n: r[1] - r[0] })).sort((p, q) => Math.abs(p.n - q.n) > tol ? q.n - p.n : p.k - q.k).map(x => x.r);
  const m = (n: number) => n.toFixed(2) + " m", needs = m(least + 2 * keep) + " of free wall (" + m(least) + " for the " + kind + " and " + m(keep) + " each side)";
  const tail = ". Move or remove an opening, choose another wall, or give an offset and width.";
  if (!ordered.length || ordered[0]![1] - ordered[0]![0] < least - tol) {
    const longest = Math.max(0, ...shapeRuns(shape, wall, rules).map(([a, b]) => b - a));
    return { problem: "No room for another " + kind + " on " + onWall(wallWords(wall, shape.walls)) + ": it needs " + needs + ", and its longest free stretch is " + m(longest) + tail };
  }
  // the other doors' swings, and the doors that stood in the way of a place
  const doors = kind === "door" ? shape.openings.filter(o => o.kind === "door").map(o => ({ o, swings: doorSwings(o, rules) })) : [], hit = new Set<string>();
  const clear = (from: number, w: number) => {
    if (!doors.length) return true;
    const at = (t: number): XY => [wall.a[0] + wall.along[0] * t, wall.a[1] + wall.along[1] * t];
    const mine = doorSwings({ a: at(from), b: at(from + w), width: w, leaves: w >= rules.double_door ? 2 : 1, wall }, rules);
    const blocking = doors.filter(d => d.swings.some(p => mine.some(q => swingsCross(p, q, rules))));
    for (const d of blocking) hit.add(openingLabel(d.o));
    return !blocking.length;
  };
  const step = rules.door_swing_step;
  for (const [a, b] of ordered) {
    const room = b - a;
    if (room < least - tol) continue;
    const first = clean(width ?? Math.min(NEW_OPENING[kind], room));
    for (const w of width === undefined && kind === "door" && least < first ? [first, clean(least)] : [first]) {
      // from the middle of the stretch outward, a step at a time, and its two ends
      const mid = a + (room - w) / 2, span = Math.max(0, (room - w) / 2);
      const tries = [mid];
      if (doors.length) { for (let d = step; d < span; d += step) tries.push(mid - d, mid + d); if (span > 0) tries.push(a, b - w); }
      for (const at of tries) if (clear(at, w)) return { offset: clean(at), width: w };
    }
  }
  const names = [...hit];
  return { problem: "No room for another door on " + onWall(wallWords(wall, shape.walls)) + ": wherever it has " + needs + ", its leaf would hit " +
    names.map(n => n + "'s").join(" or ") + " when both are open" + tail };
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
