// Design mode: the design decisions of a scene and how far they are taken. Every placed asset and the room has a few
// decisions, derived the same way for every asset from the scene and the release records, never from a list of assets:
//
// - a placed asset: its Model; its Placement (the gaps to the two nearest walls of different direction, and its turn); and one
//   decision for each section of its adjustments that is set up before use (the words' sections: "Monitor", "Desk"; controls
//   moved while working, such as joysticks and pedals, and locked joints are none);
// - the room: its Floor, Ceiling height, Door, Window and Raised floor.
//
// Each decision is unchecked, confirmed (green), deficient (red: something is wrong with it), not applicable (grey: needs no
// decision, and counts as settled like a confirmation) or assigned (waiting on an owner, with a due date; the owner may still
// be to name). A decision keeps its note and whom it was assigned to through every state, so that clicking through the states
// never loses them; and each state keeps the one it replaced (`prev`, one level), so that a note or an owner written over is
// not lost either. A decision reopened is stored as "open" for what it keeps.
//
// Stored (the scene's design block, read leniently): { "<object id>": { "<decision id>": DesignState } }, the object id an instance
// id or "room". Unchecked decisions are not stored. A confirmation and a deficiency keep the value the decision had when
// they were given (and its basis, when that is more than the value shown): when it is different now (the desk was moved, the
// wall changed), the decision counts as unchecked again and says what it was. Values are formatted here, once, with fixed
// decimals, so that the rounding is the tolerance and the server and the viewer agree.
import { editionOf, roomPoint, type RoomInstance, type RoomJoint, type RoomRelease } from "./room.ts";
import type { RoomPart } from "./scene.ts";
import { clean, roomOutline, type OpeningSpan, type RoomWall, type ShapeOpening, type XY } from "./room-shape.ts";
import type { JointValue } from "./pose.ts";
import { adjWords } from "./words.ts";
import { DESIGN, ROOM_OBJECT } from "./room-design-names.ts";
export { DESIGN, ROOM_OBJECT } from "./room-design-names.ts";

/** What a decision was before its last state (one level, without its own `prev`). */
export interface DesignPrev { s: "open" | "confirmed" | "deficient" | "na" | "delegated"; value?: string; note?: string; owner?: string; due?: string; by?: string; at: string }
/** What a decision keeps through every state: its note, and whom it is assigned to and by when (shown while it is assigned). */
export interface DesignKept { note?: string; owner?: string; due?: string; by?: string; at: string; prev?: DesignPrev }
export type DesignState =
  | { s: "confirmed"; value: string; basis?: string } & DesignKept
  | { s: "deficient"; value: string; basis?: string } & DesignKept
  | ({ s: "na" } & DesignKept)
  /** Assigned: waiting on its owner (none yet: still to name). */
  | ({ s: "delegated" } & DesignKept)
  /** Reopened: unchecked, kept for what it keeps. */
  | ({ s: "open" } & DesignKept);
/** The states a decision's status is clicked through, in order (Shift-click: back to "open"). */
export const DESIGN_CYCLE = ["open", "confirmed", "deficient", "na", "delegated"] as const;
export type DesignMark = typeof DESIGN_CYCLE[number];
export type DesignBlock = Record<string, Record<string, DesignState>>;
/** A gap from a corner of an object's footprint to a wall, square to the wall (metres; plan coordinates). */
export interface WallGap { wall: string; metres: number; from: XY; to: XY }
export interface Decision {
  id: string; label: string; value: string;
  /** What a confirmation is compared with, when it is more than the value shown (the floor's corners). */
  basis?: string;
  /** Placement: the gaps its value gives, drawn as dimensions in the plan. */
  gaps?: WallGap[];
}
export interface DesignObject { id: string; label: string; kind: string; decisions: Decision[] }
/** The state of one decision now: a confirmation or deficiency whose value is different now is "open", with `was` (and
 *  `had`, which of the two it was, and what else it had: its note, owner, who and when). */
export type DecisionState = { s: "open"; was?: string; had?: "confirmed" | "deficient"; note?: string; owner?: string; due?: string; by?: string; at?: string; prev?: DesignPrev }
  | Exclude<DesignState, { s: "open" }>;
/** Overdue: assigned, and its due day is before `today` (YYYY-MM-DD). */
export const overdue = (s: DecisionState, today: string) => s.s === "delegated" && !!s.due && s.due < today;
/** Settled: confirmed, or not applicable (it needs no decision). */
export const settled = (s: DecisionState) => s.s === "confirmed" || s.s === "na";
/** An object's status, the most pressing of its decisions': something deficient; something changed since it was confirmed;
 *  something assigned (waiting on an owner); something unchecked; everything settled. */
export type DesignStatus = "deficient" | "changed" | "waiting" | "open" | "done";
export const DESIGN_STATUSES: readonly DesignStatus[] = ["deficient", "changed", "waiting", "open", "done"];
export const DESIGN_LIMITS = { owner: 80, note: 600, by: 80 } as const;

const m = (v: number) => v.toFixed(2) + " m";
const deg = (rad: number) => Math.round(rad * 180 / Math.PI) + "°";
const turn = (d: number) => Math.round(((d % 360) + 360) % 360) + "°";
const signed = (text: string) => /^-?0(\.0+)?(°| m)$/.test(text) ? text.replace("-", "") : text.startsWith("-") ? "−" + text.slice(1) : "+" + text;

// an adjustment is a setting from its joint's zero, so it is signed ("height +0.04 m", "tilt −7°"): never read as a size
function jointValue(joint: RoomJoint, value: JointValue): string {
  // a three-angle mount: each angle by its word ("lean 15°")
  if (Array.isArray(value)) return adjWords(joint).map(w => w.label.toLowerCase() + " " + signed(deg(value[w.comp ?? 0] ?? 0))).join(" · ");
  return signed(joint.type === "prismatic" ? m(value) : deg(value));
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other";

/** The gaps from an object's footprint to the walls: for each wall, the corner nearest to it whose foot falls on the wall
 *  (or just past its end: an object against a wall has corners in line with the wall across); the nearest of all, and the
 *  nearest of the walls across that one (more than 60° to it). */
export function wallGaps(corners: readonly XY[], walls: readonly RoomWall[]): WallGap[] {
  const gaps: (WallGap & { along: XY })[] = [], past = 0.25;
  for (const w of walls) {
    let best: (WallGap & { along: XY }) | undefined;
    for (const c of corners) {
      const dx = c[0] - w.a[0], dy = c[1] - w.a[1], t = dx * w.along[0] + dy * w.along[1], d = dx * w.inward[0] + dy * w.inward[1];
      if (t < -past || t > w.length + past || d < -0.5) continue;
      const foot = Math.min(Math.max(t, 0), w.length);
      if (!best || d < best.metres) best = { wall: w.name, metres: Math.max(0, d), from: [c[0], c[1]], to: [w.a[0] + foot * w.along[0], w.a[1] + foot * w.along[1]], along: w.along };
    }
    if (best) gaps.push(best);
  }
  gaps.sort((a, b) => a.metres - b.metres);
  const first = gaps[0];
  if (!first) return [];
  const second = gaps.find(g => Math.abs(g.along[0] * first.along[0] + g.along[1] * first.along[1]) < 0.5);
  return (second ? [first, second] : [first]).map(({ along: _, ...g }) => g);
}

function placement(i: RoomInstance, r: RoomRelease, walls: readonly RoomWall[]): Decision {
  const { min, max } = r.footprint;
  const corners = ([[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]] as XY[]).map(([x, y]) => { const p = roomPoint(i, [x, y, 0]); return [p[0], p[1]] as XY; });
  const gaps = wallGaps(corners, walls);
  const value = [...gaps.map(g => g.metres < 0.005 ? "against the " + g.wall + " wall" : m(g.metres) + " to the " + g.wall + " wall"), "turned " + turn(i.yaw)].join(" · ");
  // the gaps alone say nothing about a slide along a wall with no second wall in sight: the place itself is the basis then
  return { id: "placement", label: "Placement", value, gaps, ...(gaps.length < 2 ? { basis: value + " @ " + i.x.toFixed(2) + ", " + i.y.toFixed(2) } : {}) };
}

/** A door's or a window's decision on the room, one per opening by its id. Its value says where it is in words; its basis
 *  is its two ends in the room to the centimetre, so a confirmed opening counts as changed only when it moved or changed
 *  width, never because its offset was measured again after a resize. Its place is told from the wall's left end seen
 *  from inside the room, as the room panel shows it: the walls run counter-clockwise, so that is the wall's length less
 *  the opening's far end (the stored offset runs from the wall's first corner, its right end seen from inside). */
export function openingDecision(o: ShapeOpening): Decision {
  const end = (p: XY) => p[0].toFixed(2) + ", " + p[1].toFixed(2);
  return { id: o.id, label: o.label ?? o.id, value: m(o.width) + " wide, wall " + o.wall.index + ", " + m(Math.max(0, clean(o.wall.length - o.to))) + " from its left end (seen from inside)", basis: end(o.a) + " – " + end(o.b) };
}

/** What design mode reads of a scene: the room, its walls and openings, and the placed assets (a scene's view). */
export interface DesignScene {
  room: Pick<RoomPart, "width" | "depth" | "height" | "outline" | "raised_floor">;
  walls: readonly RoomWall[]; openings: readonly (OpeningSpan & { kind: "door" | "window" })[]; assets: readonly RoomInstance[];
}
/** Every object of the scene (each placed asset whose build is known, and the room) with its decisions. */
export function designObjects(scene: DesignScene, releases: readonly RoomRelease[]): DesignObject[] {
  const byId = new Map(releases.map(r => [r.id, r]));
  const room = scene.room, walls = scene.walls, objects: DesignObject[] = [];
  for (const i of scene.assets) {
    const r = byId.get(i.release);
    if (!r) continue;
    const decisions: Decision[] = [
      // the model by its name; which build of it is what a confirmation compares
      { id: "model", label: "Model", value: r.label, basis: editionOf(r.id) || r.asset + "@" + r.version },
      placement(i, r, walls),
    ];
    // the adjustments set up before use, one decision for each section of them ("Monitor: height" is in "Monitor")
    const sections = new Map<string, string[]>();
    for (const j of r.joints) {
      if (j.locked || j.control) continue;
      const label = j.label ?? j.id, cut = label.indexOf(": ");
      let section = cut < 0 ? label : label.slice(0, cut), part = cut < 0 ? "" : label.slice(cut + 2);
      // a joint the words have no section for ("Other: mount height") is a section of its own
      if (section === "Other" && part) { section = part[0]!.toUpperCase() + part.slice(1); part = ""; }
      const value = jointValue(j, i.pose[j.id] ?? j.neutral);
      sections.set(section, [...sections.get(section) ?? [], part ? part + " " + value : value]);
    }
    for (const [section, values] of sections) decisions.push({ id: "set-" + slug(section), label: section, value: values.join(" · ") });
    objects.push({ id: i.id, label: i.label, kind: r.kind, decisions });
  }
  const outline = roomOutline(room);
  const decisions: Decision[] = [
    { id: "floor", label: "Floor", value: room.width.toFixed(2) + " × " + room.depth.toFixed(2) + " m" + (room.outline ? ", " + outline.length + " corners" : ""),
      ...(room.outline ? { basis: outline.map(([x, y]) => x.toFixed(2) + " " + y.toFixed(2)).join(", ") } : {}) },
    { id: "ceiling", label: "Ceiling height", value: m(room.height) },
  ];
  for (const key of ["door", "window"] as const) {
    // the room's first door and first window (several of each with piece F)
    const span = scene.openings.find(o => o.kind === key);
    if (span) decisions.push({ id: key, label: key === "door" ? "Door" : "Window", value: m(span.to - span.from) + " wide, " + span.wall.name + " wall, " + m(span.from) + " from its corner" });
  }
  const floor = room.raised_floor?.void;
  if (typeof floor === "number" && Number.isFinite(floor)) decisions.push({ id: "raised-floor", label: "Raised floor", value: m(floor) + " void" });
  objects.push({ id: ROOM_OBJECT, label: "Room", kind: "room", decisions });
  return objects;
}

const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const optional = (x: Record<string, unknown>, ...keys: string[]) => keys.every(k => x[k] === undefined || typeof x[k] === "string");
const STATES = ["open", "confirmed", "deficient", "na", "delegated"];
const validPrev = (x: unknown): x is DesignPrev => plain(x) && STATES.includes(x.s as string) && typeof x.at === "string" && optional(x, "value", "note", "owner", "due", "by");
/** A stored state as it is kept: anything malformed is none, and a malformed `prev` is left out of it. */
function validState(x: unknown): DesignState | undefined {
  if (!plain(x) || typeof x.at !== "string" || !STATES.includes(x.s as string) || !optional(x, "by", "note", "owner", "due")) return undefined;
  if ((x.s === "confirmed" || x.s === "deficient") && (typeof x.value !== "string" || !optional(x, "basis"))) return undefined;
  const { prev, ...own } = x;
  return (validPrev(prev) ? { ...own, prev } : own) as unknown as DesignState;
}
/** What a state keeps of the one it replaces. */
export function prevOf(s: DesignState): DesignPrev {
  const { prev: _, basis: __, ...rest } = s as DesignState & { basis?: string };
  return rest as DesignPrev;
}
/** Lenient: the stored states, with anything malformed left out (a damaged block never stops a scene). */
export function designOf(block: unknown): DesignBlock {
  const out: DesignBlock = {};
  if (!plain(block)) return out;
  for (const [object, props] of Object.entries(block)) {
    if (!plain(props)) continue;
    const kept: Record<string, DesignState> = {};
    for (const [k, s] of Object.entries(props)) { const v = validState(s); if (v) kept[k] = v; }
    if (Object.keys(kept).length) out[object] = kept;
  }
  return out;
}

/** A decision's state now. */
export function decisionState(stored: Record<string, DesignState> | undefined, d: Decision): DecisionState {
  const s = stored?.[d.id];
  if (!s) return { s: "open" };
  if ((s.s === "confirmed" || s.s === "deficient") && (s.basis ?? s.value) !== (d.basis ?? d.value)) {
    const { s: had, value: was, basis: _, ...rest } = s as typeof s & { basis?: string };
    return { s: "open", was, had, ...rest };
  }
  return s;
}
/** What a confirmation or a deficiency keeps of a decision. */
export const keptOf = (d: Decision) => ({ value: d.value, ...(d.basis !== undefined ? { basis: d.basis } : {}) });
export interface DesignCounts { total: number; settled: number; deficient: number; changed: number; open: number; waiting: number }
/** Counts of an object's decisions by state (`open`: unchecked and not changed). */
export function designCounts(stored: Record<string, DesignState> | undefined, decisions: readonly Decision[]): DesignCounts {
  const c = { total: 0, settled: 0, deficient: 0, changed: 0, open: 0, waiting: 0 };
  for (const d of decisions) {
    const s = decisionState(stored, d);
    c.total++;
    if (settled(s)) c.settled++;
    else if (s.s === "deficient") c.deficient++;
    else if (s.s === "delegated") c.waiting++;
    else if (s.was !== undefined) c.changed++;
    else c.open++;
  }
  return c;
}
export function designStatus(c: DesignCounts): DesignStatus {
  return c.deficient ? "deficient" : c.changed ? "changed" : c.waiting ? "waiting" : c.open ? "open" : "done";
}
/** How an object is shaded in the views (null: its own colours, everything settled): something deficient (red); something
 *  changed since it was confirmed (orange); something assigned with nothing settled (amber) or with some settled (amber with
 *  white stripes); nothing settled yet (white); some settled (white with grey stripes). */
export type DesignLook = "deficient" | "changed" | "open" | "partly" | "waiting" | "waiting-partly";
export const DESIGN_LOOKS: readonly DesignLook[] = ["deficient", "changed", "open", "partly", "waiting", "waiting-partly"];
export function designLook(c: DesignCounts): DesignLook | null {
  const status = designStatus(c);
  if (status === "done") return null;
  if (status === "open") return c.settled ? "partly" : "open";
  if (status === "waiting") return c.settled ? "waiting-partly" : "waiting";
  return status;
}
/** A due date as the server takes it: YYYY-MM-DD, a real day. */
export const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z")) && new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s;
