// Design mode: which design decisions of a scene are taken. Every object of the scene (each placed asset, and the room) has
// properties in groups (Position, Size, Settings, Screens, Resolution; the room's shape, walls and openings), derived the same
// way for every asset from the scene and the release records, never from a list of assets. Each property is unconfirmed,
// confirmed or delegated (to an owner, with a note).
//
// Stored (scene.layers.design, read leniently): { "<object id>": { "<group>/<property>": DesignState } }, the object id an
// instance id or "room". Only confirmed and delegated properties are stored. A confirmation keeps the value the property had
// when it was confirmed: when the value is different now (the desk was moved, the wall changed), the property counts as
// unconfirmed again and says what it was. Values are formatted here, once, with fixed decimals, so that the rounding is
// the tolerance and the server and the viewer agree.
import { editionOf, type RoomJoint, type RoomRelease, type RoomScene } from "./room.ts";
import { openingSpan, roomOutline, roomWalls } from "./room-shape.ts";
import type { JointValue } from "./pose.ts";
import { DESIGN, ROOM_OBJECT } from "./room-design-names.ts";
export { DESIGN, ROOM_OBJECT } from "./room-design-names.ts";

export type DesignState =
  | { s: "confirmed"; value: string; at: string }
  | { s: "delegated"; owner: string; note?: string; at: string };
export type DesignBlock = Record<string, Record<string, DesignState>>;
export interface DesignProperty { id: string; label: string; value: string }
export interface DesignGroup { id: string; label: string; properties: DesignProperty[] }
export interface DesignObject { id: string; label: string; kind: string; groups: DesignGroup[] }
/** The state of one property now: a confirmation whose value is different now is "open", with `was`. */
export type PropertyState = { s: "open"; was?: string } | DesignState;
/** How an object looks in design mode: every property confirmed, some, none; delegated with none or some confirmed. */
export type DesignLook = "confirmed" | "partly" | "open" | "delegated" | "delegated-partly";
export const DESIGN_LOOKS: readonly DesignLook[] = ["confirmed", "partly", "open", "delegated", "delegated-partly"];
export const DESIGN_LIMITS = { owner: 80, note: 600 } as const;

const m = (v: number) => v.toFixed(2) + " m";
const deg = (rad: number) => Math.round(rad * 180 / Math.PI) + "°";
const turn = (d: number) => Math.round(((d % 360) + 360) % 360) + "°";
const xy = ([x, y]: [number, number]) => "(" + x.toFixed(2) + ", " + y.toFixed(2) + ") m";

function jointValue(joint: RoomJoint, value: JointValue): string {
  if (Array.isArray(value)) return value.map(deg).join(", ");
  return joint.type === "prismatic" ? m(value) : deg(value);
}

/** Every object of the scene with its property groups and their current values. */
export function designObjects(scene: Pick<RoomScene, "room" | "instances" | "layers">, releases: readonly RoomRelease[]): DesignObject[] {
  const byId = new Map(releases.map(r => [r.id, r]));
  const objects: DesignObject[] = [];
  for (const i of scene.instances) {
    const r = byId.get(i.release);
    if (!r) continue;
    const groups: DesignGroup[] = [
      { id: "position", label: "Position", properties: [
        { id: "east", label: "East", value: m(i.x) }, { id: "north", label: "North", value: m(i.y) }, { id: "heading", label: "Turned", value: turn(i.yaw) }] },
      { id: "size", label: "Size", properties: [
        { id: "width", label: "Width", value: m(r.footprint.max[1] - r.footprint.min[1]) },
        { id: "depth", label: "Depth", value: m(r.footprint.max[0] - r.footprint.min[0]) },
        ...(r.height !== undefined ? [{ id: "height", label: "Height", value: m(r.height) }] : [])] },
      { id: "model", label: "Model", properties: [{ id: "build", label: "Build", value: r.label + " (" + (editionOf(r.id) || r.asset + "@" + r.version) + ")" }] },
    ];
    const joints = r.joints.filter(j => !j.locked);
    if (joints.length) groups.push({ id: "settings", label: "Settings", properties: joints.map(j => ({ id: j.id, label: j.label ?? j.id, value: jointValue(j, i.pose[j.id] ?? j.neutral) })) });
    const screens = r.screens ?? [];
    if (screens.length) {
      groups.push({ id: "screens", label: screens.length > 1 ? "Screen sizes" : "Screen size", properties: screens.map(s => ({ id: s.id, label: s.label, value: s.size[0].toFixed(2) + " × " + s.size[1].toFixed(2) + " m" })) });
      groups.push({ id: "resolution", label: "Resolution", properties: screens.map(s => ({ id: s.id, label: s.label, value: "not stated" })) });
    }
    objects.push({ id: i.id, label: i.label, kind: r.kind, groups });
  }
  const room = scene.room, outline = roomOutline(room), walls = roomWalls(room);
  const groups: DesignGroup[] = [
    { id: "shape", label: "Shape", properties: [
      { id: "corners", label: "Corners", value: String(outline.length) },
      { id: "box", label: "Width × depth", value: room.width.toFixed(2) + " × " + room.depth.toFixed(2) + " m" },
      { id: "height", label: "Ceiling height", value: m(room.height) }] },
    ...walls.map(w => ({ id: "wall-" + w.index, label: w.name[0]!.toUpperCase() + w.name.slice(1) + " wall", properties: [
      { id: "ends", label: "From, to", value: xy(w.a) + " to " + xy(w.b) }, { id: "length", label: "Length", value: m(w.length) }] })),
  ];
  for (const key of ["door", "window"] as const) {
    const span = openingSpan(room, key);
    if (!span) continue;
    groups.push({ id: key, label: key === "door" ? "Door" : "Window", properties: [
      { id: "wall", label: "In wall", value: span.wall.name + " wall" },
      { id: "along", label: "Along the wall", value: span.from.toFixed(2) + " to " + span.to.toFixed(2) + " m" },
      { id: "width", label: "Width", value: m(span.to - span.from) }] });
  }
  const cabling = scene.layers?.cabling, floor = plain(cabling) && plain(cabling.floor) ? cabling.floor.void : undefined;
  if (typeof floor === "number" && Number.isFinite(floor)) groups.push({ id: "raised-floor", label: "Raised floor", properties: [{ id: "void", label: "Void depth", value: m(floor) }] });
  objects.push({ id: ROOM_OBJECT, label: "Room", kind: "room", groups });
  return objects;
}

const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
function validState(x: unknown): x is DesignState {
  if (!plain(x) || typeof x.at !== "string") return false;
  if (x.s === "confirmed") return typeof x.value === "string";
  return x.s === "delegated" && typeof x.owner === "string" && (x.note === undefined || typeof x.note === "string");
}
/** Lenient: the stored states, with anything malformed left out (a damaged block never stops a scene). */
export function designOf(scene: Pick<RoomScene, "layers">): DesignBlock {
  const block = scene.layers?.[DESIGN], out: DesignBlock = {};
  if (!plain(block)) return out;
  for (const [object, props] of Object.entries(block)) {
    if (!plain(props)) continue;
    const kept = Object.fromEntries(Object.entries(props).filter(([, s]) => validState(s))) as Record<string, DesignState>;
    if (Object.keys(kept).length) out[object] = kept;
  }
  return out;
}

/** A property's key within its object. */
export const propertyKey = (group: string, property: string) => group + "/" + property;
export function propertyState(stored: Record<string, DesignState> | undefined, group: string, p: DesignProperty): PropertyState {
  const s = stored?.[propertyKey(group, p.id)];
  if (!s) return { s: "open" };
  if (s.s === "confirmed" && s.value !== p.value) return { s: "open", was: s.value };
  return s;
}
/** Counts of an object's (or a group's) properties by state. */
export function designCounts(stored: Record<string, DesignState> | undefined, groups: readonly DesignGroup[]) {
  let total = 0, confirmed = 0, delegated = 0, changed = 0;
  for (const g of groups) for (const p of g.properties) {
    const s = propertyState(stored, g.id, p);
    total++;
    if (s.s === "confirmed") confirmed++;
    else if (s.s === "delegated") delegated++;
    else if (s.was !== undefined) changed++;
  }
  return { total, confirmed, delegated, changed };
}
export function designLook(c: { total: number; confirmed: number; delegated: number }): DesignLook {
  if (c.confirmed === c.total) return "confirmed";
  if (c.delegated) return c.confirmed ? "delegated-partly" : "delegated";
  return c.confirmed ? "partly" : "open";
}
