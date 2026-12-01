// A person seated in a plain chair, seen from the scene: which desk the chair stands at, and the scene around the chair
// resolved to what the chair binding takes (viewer/src/person/chair-binding.ts ChairAround): points and boxes in the chair's
// own model frame, as the chair is posed. One implementation for the server's room model (server/room-model.ts, through the
// catalogue's `asset`) and for the viewer's room view (viewer/src/room-view.ts, through its loaded models), so that the page
// draws the person the server measures.
//
// A chair stands at a desk when the desk's user-side edge lies ahead of the chair's seat within the distances and the
// angle of runtime-rig.toml [chair_binding.desk]. A desk is an asset with the points D_desk_front_edge and D_desk_surface.
import rawRig from "../assets/manikin/params/runtime-rig.toml";
import { stripRuntime } from "./runtime-params.ts";
import type { ChairAround, ChairDesk, ChairHandAim, AroundFrame } from "../viewer/src/person/chair-binding.ts";
import type { Manifest } from "./manifest.ts";
import { worldFrames, type KNode } from "./kinematics.ts";
import { composeTrs, invertTrs, type Trs } from "./pose.ts";
import { quatRotate, type Vec3 } from "./math.ts";
import { roomPoint, roomVector, type RoomInstance, type RoomPerson, type RoomPoint, type RoomRef, type RoomScene, type RoomTarget } from "./room.ts";

const DESK = (stripRuntime(rawRig).chair_binding as { desk: { edge_ahead: [number, number]; edge_aside: number; facing: number } }).desk;
export const DESK_POINTS = ["D_desk_front_edge", "D_desk_surface"];

/** What the resolver needs of a placed asset: its description file, node tree and floor anchor. */
export interface SitSource {
  asset(instance: RoomInstance): { manifest: Manifest; nodes: KNode[]; anchor: RoomPoint } | undefined;
  /** another person's eyes in the room (a gaze target), when they are known */
  eyes?(person: string): RoomPoint | undefined;
}
const sub = (a: number[], b: number[]): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0], Z: Vec3 = [0, 0, 1];

/** A placed asset's posed frames, and how its model frame lies in another instance's model frame. */
function placed(src: SitSource, instance: RoomInstance) {
  const a = src.asset(instance);
  if (!a) return undefined;
  const frames = worldFrames(a.nodes, instance.pose), rest = worldFrames(a.nodes, {});
  /** a point of this asset's model frame in the room */
  const toRoom = (p: number[]): RoomPoint => roomPoint(instance, sub(p, a.anchor));
  /** a room point in this asset's model frame */
  const fromRoom = (p: number[]): Vec3 => { const l = roomVector(-instance.yaw, [p[0] - instance.x, p[1] - instance.y, p[2]]); return [l[0] + a.anchor[0], l[1] + a.anchor[1], l[2] + a.anchor[2]]; };
  const dirToRoom = (v: number[]): Vec3 => roomVector(instance.yaw, [v[0], v[1], v[2]]), dirFromRoom = (v: number[]): Vec3 => roomVector(-instance.yaw, [v[0], v[1], v[2]]);
  return { ...a, frames, rest, toRoom, fromRoom, dirToRoom, dirFromRoom };
}
type Placed = NonNullable<ReturnType<typeof placed>>;
/** A member's posed frame of one asset as a frame in another asset's model frame. */
function frameIn(of: Placed, into: Placed, member: string): (AroundFrame & { z: number[] }) | undefined {
  const f = of.frames[member];
  if (!f) return undefined;
  const axis = (v: Vec3) => into.dirFromRoom(of.dirToRoom(quatRotate(f.q, v)));
  return { origin: into.fromRoom(of.toRoom(f.t)), x: axis(X), y: axis(Y), z: axis(Z) };
}
const isDesk = (m: Manifest) => DESK_POINTS.every(id => m.datums.some(d => d.id === id));

/** The desk a chair stands at, if any: the nearest whose user-side edge is ahead of the seat ([chair_binding.desk]). */
export function deskOf(scene: Pick<RoomScene, "instances">, src: SitSource, chair: RoomInstance): RoomInstance | undefined {
  const c = placed(src, chair), seat = c?.frames.D_seat_ref;
  if (!c || !seat) return undefined;
  const forward = quatRotate(seat.q, X);
  let best: { desk: RoomInstance; ahead: number } | undefined;
  for (const i of scene.instances) {
    if (i.id === chair.id) continue;
    const d = placed(src, i);
    if (!d || !isDesk(d.manifest)) continue;
    const edge = frameIn(d, c, "D_desk_front_edge");
    if (!edge) continue;
    const rel = sub(edge.origin, seat.t), ahead = rel[0] * edge.x[0] + rel[1] * edge.x[1], aside = Math.abs(rel[0] * edge.y[0] + rel[1] * edge.y[1]);
    const facing = Math.acos(Math.max(-1, Math.min(1, (forward[0] * edge.x[0] + forward[1] * edge.x[1]) / (Math.hypot(forward[0], forward[1]) * Math.hypot(edge.x[0], edge.x[1]) || 1)))) * 180 / Math.PI;
    if (ahead < DESK.edge_ahead[0] || ahead > DESK.edge_ahead[1] || aside > DESK.edge_aside || facing > DESK.facing) continue;
    if (!best || ahead < best.ahead) best = { desk: i, ahead };
  }
  return best?.desk;
}

/** A target's point in the chair's model frame: a member's posed frame origin, the middle of a component's box, and for a
 *  screen the direction into it. undefined: the scene has no such instance or member (the aim waits). */
function memberPoint(scene: Pick<RoomScene, "instances">, src: SitSource, chair: Placed, t: RoomRef, onTop = false): { point: number[]; inward?: number[] } | undefined {
  const i = scene.instances.find(x => x.id === t.instance), a = i && placed(src, i), f = a?.frames[t.member];
  if (!a || !f) return undefined;
  const part = t.member.startsWith("C_") ? a.manifest.components.find(c => c.id === t.member) : undefined, rest = a.rest[t.member];
  let at: number[] = f.t;
  if (part?.bbox && rest) {
    // a part: the middle of its box, carried with the part; to rest a palm on it (`onTop`), the middle of the box's top
    const { min, max } = part.bbox, carry = composeTrs(f, invertTrs(rest)), carried = (p: Vec3) => { const r = quatRotate(carry.q, p); return [r[0] + carry.t[0], r[1] + carry.t[1], r[2] + carry.t[2]]; };
    at = carried(min.map((v, k) => (v + max[k]) / 2) as Vec3);
    if (onTop) at = [at[0], at[1], Math.max(...[min[0], max[0]].flatMap(x => [min[1], max[1]].flatMap(y => [min[2], max[2]].map(z => carried([x, y, z])[2]))))];
  }
  return { point: chair.fromRoom(a.toRoom(at)), ...(t.member.startsWith("S_") ? { inward: chair.dirFromRoom(a.dirToRoom(quatRotate(f.q, X))) } : {}) };
}

/** The scene around a person's chair, resolved for the chair binding. `person.sit.aims` may name things the scene no
 *  longer has: they come through without a point, and the binding lets the limb rest (and says so). */
export function sitAround(scene: Pick<RoomScene, "instances">, src: SitSource, chair: RoomInstance, aims: NonNullable<RoomPerson["sit"]>["aims"] = {}): ChairAround {
  const c = placed(src, chair), out: ChairAround = {};
  if (!c) return out;
  const deskInstance = deskOf(scene, src, chair), d = deskInstance && placed(src, deskInstance);
  if (deskInstance && d) {
    const edge = frameIn(d, c, "D_desk_front_edge")!, keyboard = frameIn(d, c, "D_keyboard");
    const desk: ChairDesk = { id: deskInstance.id, edge, ...(keyboard ? { keyboard: { id: "D_keyboard", ...keyboard } } : {}),
      screens: d.manifest.surfaces.flatMap(s => { const f = d.frames[s.id]; return f ? [{ id: s.id, point: c.fromRoom(d.toRoom(f.t)) }] : []; }) };
    out.desk = desk;
    // the desk's parts as boxes, each carried by its own node
    out.obstacles = d.manifest.components.flatMap(part => {
      const now = d.frames[part.id], rest = d.rest[part.id];
      if (!part.bbox || !part.triangles || !now || !rest) return [];
      const carry = composeTrs(now, invertTrs(rest)), centre = part.bbox.min.map((v, k) => (v + part.bbox!.max[k]) / 2) as Vec3, r = quatRotate(carry.q, centre);
      const axis = (v: Vec3) => c.dirFromRoom(d.dirToRoom(quatRotate(carry.q, v)));
      return [{ id: deskInstance.id + "/" + part.id, center: c.fromRoom(d.toRoom([r[0] + carry.t[0], r[1] + carry.t[1], r[2] + carry.t[2]])), axes: [axis(X), axis(Y), axis(Z)],
        half: part.bbox.max.map((v, k) => (v - part.bbox!.min[k]) / 2) }];
    });
  }
  const look: RoomTarget | undefined = aims.look;
  if (look) {
    if ("person" in look) { const e = src.eyes?.(look.person); out.look = { id: "@person/" + look.person, ...(e ? { point: c.fromRoom(e) } : {}) }; }
    else { const p = memberPoint(scene, src, c, look); out.look = { id: look.instance + "/" + look.member, ...(p ? { point: p.point } : {}) }; }
  }
  const hand = (h: NonNullable<typeof aims.left_hand> | undefined): ChairHandAim | undefined => {
    if (!h) return undefined;
    if (h.mode === "armrest" || h.mode === "lap") return { mode: h.mode };
    const p = memberPoint(scene, src, c, h.target, h.mode === "rest");
    return { mode: h.mode, id: h.target.instance + "/" + h.target.member, ...(p ?? {}) };
  };
  const l = hand(aims.left_hand), r = hand(aims.right_hand);
  if (l || r) out.hands = { ...(l ? { l } : {}), ...(r ? { r } : {}) };
  return out;
}

/** The eyes of a person on a chair from the chair's frame (ChairBinding place, model frame from the anchor) into the room. */
export const chairPointInRoom = (chair: RoomInstance, fromAnchor: RoomPoint): RoomPoint => roomPoint(chair, fromAnchor);
