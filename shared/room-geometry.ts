import { roomPoint, type AssetPlace, type RoomRelease } from "./room.ts";
import { clean, type RoomWall, type XY } from "./room-shape.ts";
/** A doorway: its id, its wall, and from…to along the wall from its first corner (a ShapeOpening is one). */
type Doorway = { id: string; wall: RoomWall; from: number; to: number };

export interface DoorGap { metres: number; edges: [string, string]; points: [XY, XY] }
export interface DoorClearance extends DoorGap { opening: DoorGap & { blockers: string[] } }
type Footprint = { id: string; vertices: XY[] };
// Traversing the release-local box counter-clockwise. Names stay with the object as it turns.
const SIDES = ["min-y", "max-x", "max-y", "min-x"];
const side = (p: Footprint, i: number) => p.id + "/footprint." + SIDES[i];
const EPS = 1e-10;

export function footprint(asset: AssetPlace, release: RoomRelease): Footprint {
  const { min, max } = release.footprint;
  const local: XY[] = [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]];
  return { id: asset.id, vertices: local.map(([x, y]) => {
    const world = roomPoint(asset, [x, y, 0]);
    return [world[0], world[1]];
  }) };
}

type Intersection = { start: number; end: number; left: string; right: string; id: string };
/** Clip a convex footprint against y = 0, then against the finite doorway segment. */
function across(p: Footprint, lo: number, hi: number): Intersection | null {
  const hits: { x: number; edge: string }[] = [];
  p.vertices.forEach(([x, y], i) => {
    const [u, v] = p.vertices[(i + 1) % 4], edge = side(p, i);
    if (Math.abs(y) < EPS) hits.push({ x, edge });
    if ((y < -EPS && v > EPS) || (y > EPS && v < -EPS)) hits.push({ x: x + (u - x) * y / (y - v), edge });
    if (Math.abs(v) < EPS) hits.push({ x: u, edge });
  });
  if (!hits.length) return null;
  hits.sort((a, b) => a.x - b.x);
  const first = hits[0], last = hits[hits.length - 1];
  if (first.x > hi + EPS || last.x < lo - EPS) return null;
  return { start: Math.min(hi, Math.max(lo, first.x)), end: Math.max(lo, Math.min(hi, last.x)),
    left: first.x < lo - EPS ? p.id + "/footprint.interior" : first.edge,
    right: last.x > hi + EPS ? p.id + "/footprint.interior" : last.edge, id: p.id };
}

function closest(point: XY, a: XY, b: XY): XY {
  const dx = b[0] - a[0], dy = b[1] - a[1], denom = dx * dx + dy * dy;
  const t = denom === 0 ? 0 : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / denom));
  return [a[0] + t * dx, a[1] + t * dy];
}

function gap(p: Footprint, lo: number, hi: number, threshold: string, hit?: Intersection): DoorGap {
  const a: XY = [lo, 0], b: XY = [hi, 0];
  if (hit) return { metres: 0, edges: [threshold, hit.left], points: [[hit.start, 0], [hit.start, 0]] };
  let best: DoorGap = { metres: Infinity, edges: [threshold, ""], points: [a, a] };
  function candidate(door: XY, object: XY, edge: string) {
    const d = Math.hypot(door[0] - object[0], door[1] - object[1]);
    if (d < best.metres) best = { metres: d, edges: [threshold, edge], points: [door, object] };
  }
  p.vertices.forEach((c, i) => {
    const d = p.vertices[(i + 1) % 4], edge = side(p, i);
    candidate(a, closest(a, c, d), edge);
    candidate(b, closest(b, c, d), edge);
    candidate(closest(c, a, b), c, edge);
    candidate(closest(d, a, b), d, edge);
  });
  return best;
}

/** Shortest plan distance to the selected footprint; longest continuous clear width at the doorway.
 * The first point of the approach is always on the threshold. Equal-width openings use the one nearer the wall's start
 * (the western one on a rectangle's south wall). Worked in the doorway's own frame (x along its wall from the wall's
 * first point, y into the room), so the door may be on any wall of the room's outline; points come back in room metres.
 * The door's edges are named by its id: <door>/threshold, and its jambs <door>/west-jamb and <door>/east-jamb on a wall
 * that runs east, <door>/first-jamb and <door>/second-jamb on any other. */
export function doorClearance(door: Doorway, assets: readonly AssetPlace[], asset: AssetPlace, releases: RoomRelease[]): DoorClearance {
  const { wall } = door, lo = door.from, hi = door.to;
  // a wall running east from the room's origin (a rectangle's south wall) is already the doorway's frame
  const plain = wall.along[0] > 1 - 1e-12 && !wall.a[0] && !wall.a[1];
  const jambs = doorJambs(door);
  const toDoor = ([x, y]: XY): XY => [(x - wall.a[0]) * wall.along[0] + (y - wall.a[1]) * wall.along[1], (x - wall.a[0]) * wall.inward[0] + (y - wall.a[1]) * wall.inward[1]];
  const toRoom = ([u, v]: XY): XY => [clean(wall.a[0] + wall.along[0] * u + wall.inward[0] * v), clean(wall.a[1] + wall.along[1] * u + wall.inward[1] * v)];
  const back = <T extends DoorGap>(g: T): T => plain ? g : { ...g, points: [toRoom(g.points[0]), toRoom(g.points[1])] };
  const footprints = assets.map(item => {
    const release = releases.find(r => r.id === item.release);
    if (!release) throw new Error("Missing pinned release " + item.release);
    const f = footprint(item, release);
    return plain ? f : { id: f.id, vertices: f.vertices.map(toDoor) };
  });
  const selected = footprints.find(p => p.id === asset.id);
  if (!selected) throw new Error("Missing part " + asset.id);
  const blocks = footprints.map(p => across(p, lo, hi)).filter((b): b is Intersection => b !== null)
    .sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));
  let start = lo, left = jambs[0];
  let opening: DoorGap = { metres: 0, points: [[lo, 0], [lo, 0]], edges: [left, blocks[0]?.left ?? left] };
  function consider(end: number, right: string) {
    if (end - start > opening.metres + EPS) opening = { metres: end - start, points: [[start, 0], [end, 0]], edges: [left, right] };
  }
  for (const block of blocks) {
    consider(block.start, block.left);
    if (block.end > start) { start = block.end; left = block.right; }
  }
  consider(hi, jambs[1]);
  return { ...back(gap(selected, lo, hi, door.id + "/threshold", blocks.find(b => b.id === selected.id))), opening: back({ ...opening, blockers: blocks.map(b => b.id) }) };
}
/** A door's two jambs by name, as from…to along its wall: west and east on a wall that runs east, first and second on any other. */
export const doorJambs = (door: Pick<Doorway, "id" | "wall">): [string, string] =>
  door.wall.along[0] > 1 - 1e-9 ? [door.id + "/west-jamb", door.id + "/east-jamb"] : [door.id + "/first-jamb", door.id + "/second-jamb"];
