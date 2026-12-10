// The cabling layer: a scene's raised floor, trays (cable ways: tray, trunking, duct) and connections (cables) between
// the ports of placed assets, and everything derived from them (routes, lengths, fill, loads, problems). Pure: the server
// runs it for layer.list and the layer.* edits; viewers draw what layer.list returns.
//
// Cords run under a raised floor when the scene has one (down at each end, across in the void), else along the floor.
// Stored in the scene of parts (shared/scene.ts): the room's raised_floor {void}, tray parts {way, points, section,
// carries, label?} and the scene's connections {W001: {a: {part, port}, b: {part, port}, carrier, via?}}; resolveCabling
// reads them from the scene's view (CablingScene). A cable waits, always saying why, for an end the package's ends()
// finds fault with, or for a port its build has but cannot place in the room ("no place for the port", DESIGN-v6
// section 3). Derived, never stored: everything else. The edits (layer.set, layer.connect) and the templates' planner work
// on the same words (Cabling). CablingLayer below is the flat scene's block, TEMPORARY for the synergon-project/1
// packages only (server/project-package.ts, server/scene-bridge.ts; E6 moves it to the package path).
// Ports belong to the releases (RoomRelease.ports, D_ datums with a port table); a port with count n is addressed D_id#k.
// Numbers: assets/manikin/params/runtime-cabling.toml. The cable types' words (name, system, installed or cord) are below.
import raw from "../assets/manikin/params/runtime-cabling.toml";
import { stripRuntime } from "./runtime-params.ts";
import type { RoomInstance, RoomPoint, RoomPort, RoomRelease, RoomScene } from "./room.ts";
import { PART_ID, type RoomPart, type SceneConnection, type TrayPart } from "./scene.ts";
import { socket } from "./components/src/place.ts";

export const CABLING = "cabling";
type Num = { od: number; max: number };
const N = stripRuntime(raw) as { cables: Record<string, Num>; rules: {
  fill_limit: number; bends: number; slack_distributor: number; slack_outlet: number; slack_cord: number; stock: number[];
  voltage: number; continuous: number; merge: number } };
export const CABLING_RULES = N.rules;
/** A furnished scene's cabling numbers (server/room-model.ts newRoom): the trays' spine (data_tray, power_tray) and, in a
 *  larger room, branches of each. */
export interface DemoCabling { void: number; tray_level: number; tray_section: [number, number];
  data_tray: [number, number][]; power_tray: [number, number][];
  data_tray_north?: [number, number][]; power_tray_north?: [number, number][]; data_tray_south?: [number, number][]; power_tray_south?: [number, number][];
  rack: [number, number, number]; board: [number, number, number]; boxes: [number, number][] }
/** The demo's (a control room) and the small room's. */
export const CABLING_DEMOS = { demo: (stripRuntime(raw) as { demo: { cabling: DemoCabling } }).demo.cabling,
  small: (stripRuntime(raw) as { small_room: { cabling: DemoCabling } }).small_room.cabling };

/** The cable types: words here, numbers (outer diameter, longest length) in runtime-cabling.toml under the same id. An
 *  installed (fixed) cable runs along the scene's trays; a cord runs directly between its ends. */
export const CABLE_TYPES: Record<string, { label: string; system: string; install: "fixed" | "cord"; hint?: string }> = {
  "power-fixed": { label: "Installation cable 3 × 2.5 mm²", system: "power", install: "fixed" },
  "power-cord": { label: "Power cord 3G1.5", system: "power", install: "cord", hint: "Put a floor box or outlet closer to the device." },
  "data-fixed": { label: "Cat 6A installation cable", system: "data", install: "fixed" },
  "data-cord": { label: "Cat 6A patch cord", system: "data", install: "cord", hint: "Use an outlet closer to the device." },
  "video-hdmi": { label: "HDMI cord", system: "video", install: "cord", hint: "Use an extender: HDBaseT over Cat 6A (carrier video-hdbaset) or an optical cable." },
  "video-dp": { label: "DisplayPort cord", system: "video", install: "cord", hint: "Use an extender: HDBaseT over Cat 6A (carrier video-hdbaset) or an optical cable." },
  "video-hdbaset": { label: "HDBaseT over Cat 6A", system: "video", install: "fixed" },
};
export const cableNumbers = (id: string): Num | undefined => N.cables[id];
/** The default cable for a system, installed or as a cord (a video cord by the port's connector). */
export function defaultCable(system: string, install: "fixed" | "cord", connector = ""): string | undefined {
  if (system === "video") return install === "fixed" ? "video-hdbaset" : connector === "dp" ? "video-dp" : "video-hdmi";
  const id = system + "-" + install;
  return CABLE_TYPES[id] ? id : undefined;
}

/** A connection's end: a part and one of its ports (D_id, or D_id#n for one of several sockets). */
export type PortEnd = SceneConnection["a"];
/** The cabling as the edits (layer.set, layer.connect) and the templates' planner work on it, in the tree's words: the
 *  room's raised floor, the tray parts by id and the connections by id. */
export interface Cabling { raised_floor?: { void: number }; trays: Record<string, TrayPart>; connections: Record<string, SceneConnection> }

// TEMPORARY (until E6): the flat scene's cabling block, read and written only for synergon-project/1 packages
// (cablingOf in server/project-package.ts; roomSceneOf and sceneDocOf in server/scene-bridge.ts).
export interface CablingPath { kind: string; points: RoomPoint[]; section: [number, number]; carries: string[]; label?: string }
export interface CablingLink { from: { instance: string; port: string }; to: { instance: string; port: string }; cable: string; via?: string[] }
export interface CablingLayer { floor?: { void: number }; paths?: Record<string, CablingPath>; links?: Record<string, CablingLink> }

export const CABLING_LIMITS = { bytes: 128 * 1024, trays: 64, connections: 400, points: 64, carries: 8 } as const;
export const CABLING_PATTERNS = { tray: /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/, connection: /^W[0-9]{3,5}$/, way: /^[a-z][a-z0-9-]{0,31}$/, system: /^[a-z][a-z0-9]{0,15}$/,
  port: /^D_[A-Za-z0-9_]{1,78}(#[1-9][0-9]{0,2})?$/, part: PART_ID } as const;

const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const point = (x: unknown): x is RoomPoint => Array.isArray(x) && x.length === 3 && x.every(fin);

/** A label as one line: control characters, line breaks and invisible direction marks become spaces. A path's label with
 *  line breaks could forge whole lines of an agent's answer (data review S10, 2026-12-02). */
export const oneLine = (label: string) => label.replace(/[\p{Cc}\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/ {2,}/g, " ").trim();

/** Lenient: the stored cabling block of a scene, or {} when there is none. A malformed block is null (kept in the scene,
 *  shown as a problem, never edited until replaced). */
export function cablingOf(scene: Pick<RoomScene, "layers">): CablingLayer | null {
  const block = scene.layers?.[CABLING];
  if (block === undefined) return {};
  if (!plain(block) || (block.paths !== undefined && !plain(block.paths)) || (block.links !== undefined && !plain(block.links))) return null;
  try { if (new TextEncoder().encode(JSON.stringify(block)).length > CABLING_LIMITS.bytes) return null; } catch { return null; }
  return block as CablingLayer;
}

/** Strict: every problem with the cabling a command would leave (Cabling: the raised floor, the trays, the connections):
 *  shape, ids, numbers, sizes, cable types, via ids. */
export function cablingErrors(block: unknown): string[] {
  const errors: string[] = [], c = block as Record<string, unknown>;
  if (!plain(c)) return ["the cabling is an object {raised_floor?, trays?, connections?}"];
  for (const k of Object.keys(c)) if (!["raised_floor", "trays", "connections"].includes(k)) errors.push("unknown field " + k);
  if (c.raised_floor !== undefined && (!plain(c.raised_floor) || Object.keys(c.raised_floor).some(k => k !== "void") || !fin(c.raised_floor.void) || c.raised_floor.void <= 0 || c.raised_floor.void > 2))
    errors.push("raised_floor is {void}: the raised floor's void depth in metres, above 0 and at most 2");
  const trays = c.trays === undefined ? {} : c.trays, connections = c.connections === undefined ? {} : c.connections;
  if (!plain(trays)) errors.push("trays is an object of tray ids");
  else {
    if (Object.keys(trays).length > CABLING_LIMITS.trays) errors.push("at most " + CABLING_LIMITS.trays + " trays");
    for (const [id, p] of Object.entries(trays)) {
      const at = "tray " + id + ": ";
      if (!CABLING_PATTERNS.tray.test(id)) { errors.push(at + "ids are letters, digits, - and _ (at most 32)"); continue; }
      if (!plain(p)) { errors.push(at + "an object {way, points, section, carries, label?}"); continue; }
      for (const k of Object.keys(p)) if (!["kind", "way", "points", "section", "carries", "label"].includes(k)) errors.push(at + "unknown field " + k);
      if (p.kind !== undefined && p.kind !== "tray") errors.push(at + "a tray part's kind is tray");
      if (typeof p.way !== "string" || !CABLING_PATTERNS.way.test(p.way)) errors.push(at + "way is a lower-case word (tray, trunking, duct, …)");
      if (!Array.isArray(p.points) || p.points.length < 2 || p.points.length > CABLING_LIMITS.points || !p.points.every(point))
        errors.push(at + "points are 2 to " + CABLING_LIMITS.points + " room points [x, y, z] in metres (z below 0 lies in the raised floor)");
      if (!Array.isArray(p.section) || p.section.length !== 2 || !p.section.every(v => fin(v) && v > 0 && v <= 2)) errors.push(at + "section is [width, height] in metres, each above 0 and at most 2");
      if (!Array.isArray(p.carries) || !p.carries.length || p.carries.length > CABLING_LIMITS.carries || !p.carries.every(s => typeof s === "string" && CABLING_PATTERNS.system.test(s)))
        errors.push(at + "carries lists the systems it takes, e.g. [\"power\"] or [\"data\", \"video\"]");
      if (p.label !== undefined && (typeof p.label !== "string" || p.label.length > 80)) errors.push(at + "label is text of at most 80 characters");
    }
  }
  if (!plain(connections)) errors.push("connections is an object of connection ids");
  else {
    if (Object.keys(connections).length > CABLING_LIMITS.connections) errors.push("at most " + CABLING_LIMITS.connections + " connections");
    const end = (e: unknown) => plain(e) && Object.keys(e).length === 2 && typeof e.part === "string" && CABLING_PATTERNS.part.test(e.part) &&
      typeof e.port === "string" && CABLING_PATTERNS.port.test(e.port);
    for (const [id, l] of Object.entries(connections)) {
      const at = "connection " + id + ": ";
      if (!CABLING_PATTERNS.connection.test(id)) { errors.push(at + "ids are W and three to five digits (W001)"); continue; }
      if (!plain(l)) { errors.push(at + "an object {a, b, carrier, via?}"); continue; }
      for (const k of Object.keys(l)) if (!["a", "b", "carrier", "via"].includes(k)) errors.push(at + "unknown field " + k);
      if (!end(l.a) || !end(l.b)) errors.push(at + "a and b are {part, port} (port a D_ id, #n for one of several sockets)");
      if (typeof l.carrier !== "string" || !CABLE_TYPES[l.carrier]) errors.push(at + "carrier is one of " + Object.keys(CABLE_TYPES).join(", "));
      if (l.via !== undefined && (!Array.isArray(l.via) || l.via.length > 8 || !l.via.every(v => typeof v === "string" && plain(trays) && Object.hasOwn(trays, v))))
        errors.push(at + "via lists at most 8 ids of the scene's trays, in order");
    }
  }
  try { if (new TextEncoder().encode(JSON.stringify(block)).length > CABLING_LIMITS.bytes) errors.push("the cabling is at most " + CABLING_LIMITS.bytes / 1024 + " KB of JSON"); }
  catch { errors.push("the cabling is plain JSON"); }
  return errors;
}

// ---- what the derivation needs from the scene and the library ----------------------------------------------------
export interface CablingWorld {
  /** The release of a placed asset (undefined: the asset is not in the scene or its release is not installed). */
  release(instance: string): RoomRelease | undefined;
  /** A member of a placed asset in room coordinates (posed). */
  point(instance: string, member: string): RoomPoint;
}
export const systemOf = (cls: string) => cls.split(".")[0]!;
export const connectorOf = (cls: string) => cls.split(".").slice(1).join(".");
/** The port a "D_id" or "D_id#n" names on a release, with the socket number, or undefined. */
export function portOf(release: RoomRelease | undefined, name: string): { port: RoomPort; n: number } | undefined {
  const ports = release?.ports ?? [], s = socket(name, Object.fromEntries(ports.map(p => [p.id, { count: p.count }])));
  return "fault" in s ? undefined : { port: ports.find(p => p.id === s.port)!, n: s.k };
}
/** Every socket name of a port: D_id, or D_id#1 … D_id#n. */
export const socketsOf = (p: RoomPort) => p.count > 1 ? Array.from({ length: p.count }, (_, i) => p.id + "#" + (i + 1)) : [p.id];
/** Which installs a port takes, and how many links of each (an outlet or patch port: one cord and one fixed cable). */
export const accepts = (p: RoomPort, install: "fixed" | "cord") => p.wiring === "both" || p.wiring === install;

// ---- geometry ----------------------------------------------------------------------------------------------------
const sub = (a: RoomPoint, b: RoomPoint): RoomPoint => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: RoomPoint) => Math.hypot(a[0], a[1], a[2]);
const dist = (a: RoomPoint, b: RoomPoint) => len(sub(a, b));
const polyLength = (pts: RoomPoint[]) => pts.slice(1).reduce((s, p, i) => s + dist(pts[i]!, p), 0);
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const roundPoint = (p: RoomPoint): RoomPoint => [round(p[0]), round(p[1]), round(p[2])];
/** The point of a polyline nearest to q in plan (x, y), with its distance along the line. */
function nearestOn(line: RoomPoint[], q: RoomPoint): { at: RoomPoint; s: number; d: number } {
  let best = { at: line[0]!, s: 0, d: Infinity }, s0 = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, ab = sub(b, a), l2 = ab[0] ** 2 + ab[1] ** 2, l = dist(a, b);
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2)) : 0;
    const at: RoomPoint = [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]], d = Math.hypot(q[0] - at[0], q[1] - at[1]);
    if (d < best.d - 1e-9) best = { at, s: s0 + t * l, d };
    s0 += l;
  }
  return best;
}
/** The part of a polyline between two distances along it (either order), end points included. */
function between(line: RoomPoint[], s1: number, s2: number): RoomPoint[] {
  const forward = s1 <= s2, lo = Math.min(s1, s2), hi = Math.max(s1, s2), out: RoomPoint[] = [];
  const at = (s: number): RoomPoint => {
    let s0 = 0;
    for (let i = 1; i < line.length; i++) {
      const l = dist(line[i - 1]!, line[i]!);
      if (s <= s0 + l || i === line.length - 1) { const t = l > 0 ? Math.max(0, Math.min(1, (s - s0) / l)) : 0, a = line[i - 1]!, b = line[i]!; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]; }
      s0 += l;
    }
    return line[line.length - 1]!;
  };
  out.push(at(lo));
  let s0 = 0;
  for (let i = 1; i < line.length - 1; i++) { s0 += dist(line[i - 1]!, line[i]!); if (s0 > lo && s0 < hi) out.push(line[i]!); }
  out.push(at(hi));
  return forward ? out : out.reverse();
}
/** Joins points, dropping those within the merge distance of the one before. */
function joined(pts: RoomPoint[]): RoomPoint[] {
  const out: RoomPoint[] = [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1]!, p) > CABLING_RULES.merge / 10) out.push(p);
  return out;
}

// ---- the derivation --------------------------------------------------------------------------------------------------
export interface CablingProblem { code: string; subject: string; message: string; measured?: number; limit?: number; unit?: string; hint?: string }
/** A connection as layer.list gives it: a schedule row, a the source and b the consumer. */
export interface ConnectionRow {
  id: string; carrier: string; label: string; system: string; install: "fixed" | "cord";
  a: PortEnd & { label: string }; b: PortEnd & { label: string };
  via: string[]; route: RoomPoint[]; under: boolean;
  /** metres: run (along paths and spurs, with the bend allowance), drops (up and down), slack, total; a cord's order length */
  length: { run: number; drops: number; slack: number; total: number; order?: number };
  problems: string[];
}
/** Everything derived, in the tree's words: the raised floor, every port (its part, the connections on it), the trays with
 *  their fill and the connections on them, the connections as schedule rows, those that wait, the problems and the totals
 *  per carrier (cable type). */
export interface CablingView {
  raised_floor: { void: number } | null;
  ports: { part: string; label: string; port: string; name: string; class: string; dir: string; wiring: string; at: RoomPoint; connections: string[]; load?: number; rating?: number }[];
  trays: { id: string; way: string; label: string; carries: string[]; points: RoomPoint[]; section: [number, number]; length: number; fill: number; limit: number; connections: string[] }[];
  connections: ConnectionRow[];
  /** Connections that wait for an end (they come back with it). */
  waiting: string[];
  problems: CablingProblem[];
  totals: { carrier: string; label: string; count: number; metres: number }[];
}

/** What the cabling reads of a scene (its view): the placed assets, the room's raised floor, the trays and the connections. */
export interface CablingScene { assets: readonly RoomInstance[]; room: Pick<RoomPart, "raised_floor">; trays: Record<string, TrayPart>; connections: Record<string, SceneConnection> }
/** Why a connection waits, from the package's check of its ends against the parts' locked releases (ends()): the end that
 *  fails, the finding's code and its words. */
export type CablingWait = { side: "a" | "b"; code: string; text: string };
/** Everything about a scene's cabling: ports, trays with fill, connections with routes and lengths, problems, totals. A cable
 *  waits, always with the reason, when `waits` names it (an end the package's ends() finds fault with: a part not in the
 *  scene, a port or socket its build does not have), or when the port's room point cannot be computed (no place for the
 *  port: the build has the port but no frame that can be placed; DESIGN-v6 section 3). */
export function resolveCabling(scene: CablingScene, world: CablingWorld, waits: ReadonlyMap<string, CablingWait> = new Map()): CablingView {
  const problems: CablingProblem[] = [];
  const voidDepth = scene.room.raised_floor && fin(scene.room.raised_floor.void) ? scene.room.raised_floor.void : 0;
  const trayEntries = Object.entries(scene.trays).filter(([, p]) => Array.isArray(p.points) && p.points.length >= 2 && p.points.every(point));
  const byId = new Map(scene.assets.map(i => [i.id, i])), label = (id: string) => byId.get(id)?.label ?? id;
  const links = scene.connections;

  // ports and where they are
  const ports: CablingView["ports"] = [], byKey = new Map<string, CablingView["ports"][number]>(), unplaced = new Set<string>();
  for (const i of scene.assets) {
    const release = world.release(i.id);
    for (const p of release?.ports ?? []) {
      let at: RoomPoint;
      // a port the build has but cannot place in the room: its cables wait, and say why
      try { at = roundPoint(world.point(i.id, p.id)); } catch { unplaced.add(i.id + "/" + p.id); continue; }
      for (const name of socketsOf(p)) {
        const row = { part: i.id, label: i.label, port: p.id, name, class: p.class, dir: p.dir, wiring: p.wiring, at, connections: [] as string[],
          ...(p.load !== undefined ? { load: p.load } : {}), ...(p.rating !== undefined ? { rating: p.rating } : {}) };
        ports.push(row); byKey.set(i.id + "/" + name, row);
      }
    }
  }

  // cables: route, length, problems
  const cables: ConnectionRow[] = [], waiting: string[] = [], use = new Map<string, string[]>();
  for (const [id, l] of Object.entries(links).sort(([a], [b]) => a.localeCompare(b))) {
    const a = byKey.get(l.a.part + "/" + l.a.port), b = byKey.get(l.b.part + "/" + l.b.port), why = waits.get(id);
    const type = CABLE_TYPES[l.carrier], nums = N.cables[l.carrier];
    if (why || !a || !b) {
      waiting.push(id);
      const gone = why ? l[why.side] : !a ? l.a : l.b, here = byId.has(gone.part), port = gone.port.split("#")[0]!;
      const fix = "Connect it to an existing port, or remove it with layer.set connections.";
      problems.push(!here ? { code: "dangling", subject: id, message: id + " waits for " + gone.part + ", which is not in the scene.", hint: "Undo the removal, or remove the cable with layer.set connections." }
        : why ? { code: "dangling", subject: id, message: id + " waits: " + why.text + ".", hint: fix }
        : unplaced.has(gone.part + "/" + port) ? { code: "no_place", subject: id, message: id + " waits: no place for the port " + gone.port + " of " + label(gone.part) + " (its build has the port, but no frame of it can be placed in the room).", hint: "Swap " + label(gone.part) + " for a build that places the port, or connect the cable elsewhere." }
        : { code: "dangling", subject: id, message: id + " waits for the port " + gone.port + " of " + label(gone.part) + ".", hint: fix });
      continue;
    }
    a.connections.push(id); b.connections.push(id);
    const system = type?.system ?? systemOf(a.class), install = type?.install ?? "cord", rowProblems: string[] = [];
    const flag = (p: CablingProblem) => { problems.push(p); rowProblems.push(p.code); };
    let route: RoomPoint[], run = 0, drops = 0, via: string[] = [];
    if (install === "fixed") {
      const chosen = Array.isArray(l.via) && l.via.length ? l.via.map(v => trayEntries.find(([pid]) => pid === v)).filter(x => !!x) : undefined;
      const options = chosen ? [chosen] : trayEntries.filter(([, p]) => p.carries?.includes(system)).map(e => [e]);
      let best: ReturnType<typeof alongPaths> | undefined;
      for (const option of options) { const r = alongPaths(a.at, b.at, option.map(([pid, p]) => ({ id: pid, points: p.points }))); if (!best || r.length < best.length - 1e-9) best = r; }
      if (best) {
        route = best.points; via = best.via; run = best.run; drops = best.drops;
        for (const [pid, p] of chosen ?? []) if (!p.carries?.includes(system))
          flag({ code: "wrong_path", subject: id, message: id + " (" + system + ") runs in " + pid + ", which carries only " + (p.carries ?? []).join(", ") + ".", hint: "Choose a tray for " + system + " (layer.connect via), or change what the tray carries." });
        for (const pid of via) use.set(pid, [...use.get(pid) ?? [], id]);
      } else {
        const z = voidDepth ? -voidDepth / 2 : 0;
        route = joined([a.at, [a.at[0], a.at[1], z], [b.at[0], a.at[1], z], [b.at[0], b.at[1], z], b.at]);
        run = Math.abs(b.at[0] - a.at[0]) + Math.abs(b.at[1] - a.at[1]); drops = Math.abs(a.at[2] - z) + Math.abs(b.at[2] - z);
        flag({ code: "unrouted", subject: id, message: id + " has no tray that carries " + system + "; its length assumes a direct run" + (voidDepth ? " in the raised floor" : "") + ".", hint: "Add a tray with layer.set trays, or name one with via." });
      }
    } else {
      // a cord: under a raised floor it drops through the floor box or a grommet, runs in the void and comes up under the
      // device (so it never lies across the room or the furniture); without one it runs along the floor
      const z = voidDepth ? -voidDepth / 2 : Math.max(0, Math.min(a.at[2], b.at[2]));
      route = joined([a.at, [a.at[0], a.at[1], z], [b.at[0], a.at[1], z], [b.at[0], b.at[1], z], b.at]);
      run = Math.abs(b.at[0] - a.at[0]) + Math.abs(b.at[1] - a.at[1]); drops = Math.abs(a.at[2] - z) + Math.abs(b.at[2] - z);
    }
    const R = CABLING_RULES;
    const slack = install === "cord" ? R.slack_cord : system === "power" ? 2 * R.slack_outlet : R.slack_distributor + R.slack_outlet;
    const runWithBends = install === "fixed" ? run * (1 + R.bends) : run, total = runWithBends + drops + slack;
    const order = install === "cord" ? R.stock.find(s => s >= total - 1e-9) ?? Math.ceil(total) : undefined;
    if (nums && nums.max > 0 && total > nums.max + 1e-9)
      flag({ code: "too_long", subject: id, message: id + " (" + (type?.label ?? l.carrier) + ") is " + round(total, 1) + " m; it reaches at most " + nums.max + " m.", measured: round(total, 2), limit: nums.max, unit: "m", ...(type?.hint ? { hint: type.hint } : {}) });
    cables.push({ id, carrier: l.carrier, label: type?.label ?? l.carrier, system, install, a: { part: l.a.part, port: l.a.port, label: a.label }, b: { part: l.b.part, port: l.b.port, label: b.label },
      via, route: route.map(roundPoint), under: route.some(p => p[2] < -1e-6),
      length: { run: round(runWithBends, 2), drops: round(drops, 2), slack: round(slack, 2), total: round(total, 2), ...(order !== undefined ? { order } : {}) }, problems: rowProblems });
  }

  // trays: length and fill (installed cables only)
  const trays: CablingView["trays"] = trayEntries.map(([id, p]) => {
    const on = use.get(id) ?? [], area = fin(p.section?.[0]) && fin(p.section?.[1]) ? p.section[0] * p.section[1] * 1e6 : 0;
    const used = on.reduce((s, cid) => { const od = N.cables[links[cid]!.carrier]?.od ?? 0; return s + Math.PI * od * od / 4; }, 0);
    const fill = area > 0 ? used / area : 0;
    if (fill > R0.fill_limit + 1e-9) problems.push({ code: "over_fill", subject: id, message: id + " is " + Math.round(fill * 100) + " % full; the design limit is " + Math.round(R0.fill_limit * 100) + " %.",
      measured: round(fill, 3), limit: R0.fill_limit, unit: "ratio", hint: "Add a second tray, choose a larger section, or route some cables via another tray." });
    return { id, way: p.way, label: (typeof p.label === "string" && oneLine(p.label)) || id, carries: p.carries ?? [], points: p.points.map(roundPoint), section: p.section, length: round(polyLength(p.points), 2), fill: round(fill, 4), limit: R0.fill_limit, connections: on };
  });

  // overload: the load below each breaker way against its rating
  const loads = powerLoads(scene, world, cables, byKey);
  for (const row of ports) if (row.rating !== undefined && row.dir === "out" && systemOf(row.class) === "power") {
    const w = loads(row.part + "/" + row.name), limit = row.rating * R0.voltage * R0.continuous;
    if (w > limit + 1e-9) problems.push({ code: "overload", subject: row.part + "/" + row.name, message: row.label + " " + row.name + " carries " + Math.round(w) + " W; at " + row.rating + " A it should carry at most " + Math.round(limit) + " W.",
      measured: Math.round(w), limit: Math.round(limit), unit: "W", hint: "Move some devices to another circuit (layer.connect)." });
  }

  const totals = new Map<string, { carrier: string; label: string; count: number; metres: number }>();
  for (const c of cables) { const t = totals.get(c.carrier) ?? { carrier: c.carrier, label: c.label, count: 0, metres: 0 }; t.count++; t.metres = round(t.metres + (c.length.order ?? c.length.total), 1); totals.set(c.carrier, t); }
  return { raised_floor: voidDepth ? { void: voidDepth } : null, ports, trays, connections: cables, waiting, problems, totals: [...totals.values()].sort((a, b) => a.carrier.localeCompare(b.carrier)) };
}
const R0 = CABLING_RULES;

/** A route from a to b along paths in order: down to the first path's level, onto it, along it, across to the next, …, off
 *  the last and up to b. Lengths: run (horizontal and along the paths), drops (the vertical legs at the ends). */
function alongPaths(a: RoomPoint, b: RoomPoint, paths: { id: string; points: RoomPoint[] }[]) {
  const pts: RoomPoint[] = [a];
  let here: RoomPoint = a;
  for (let k = 0; k < paths.length; k++) {
    const line = paths[k]!.points, enter = nearestOn(line, here);
    const target = k + 1 < paths.length ? nearestPair(line, paths[k + 1]!.points) : nearestOn(line, b);
    if (k === 0) pts.push([a[0], a[1], enter.at[2]]);
    pts.push(enter.at, ...between(line, enter.s, target.s));
    here = pts[pts.length - 1]!;
  }
  pts.push([b[0], b[1], here[2]], b);
  const route = joined(pts), drops = Math.abs(a[2] - (route[1]?.[2] ?? a[2])) + Math.abs(b[2] - (route[route.length - 2]?.[2] ?? b[2]));
  const length = polyLength(route);
  return { points: route, via: paths.map(p => p.id), run: Math.max(0, length - drops), drops, length };
}
/** The point of line nearest to another line (checked at the other line's vertices). */
function nearestPair(line: RoomPoint[], other: RoomPoint[]) {
  let best = nearestOn(line, other[0]!);
  for (const q of other.slice(1)) { const c = nearestOn(line, q); if (c.d < best.d) best = c; }
  return best;
}

/** The power drawn below a port: through links from an out port to an in port, the far asset's own load and everything
 *  its own out ports feed (a floor box passes its feed to its sockets). */
function powerLoads(_scene: CablingScene, world: CablingWorld, cables: ConnectionRow[], byKey: Map<string, CablingView["ports"][number]>) {
  const power = cables.filter(c => c.system === "power");
  const downstream = (key: string) => power.flatMap(c => {
    const a = c.a.part + "/" + c.a.port, b = c.b.part + "/" + c.b.port;
    return a === key && byKey.get(a)?.dir === "out" ? [b] : b === key && byKey.get(b)?.dir === "out" ? [a] : [];
  });
  const instanceLoad = (instance: string, seen: Set<string>): number => {
    if (seen.has(instance)) return 0;
    seen.add(instance);
    const own = world.release(instance)?.ports?.filter(p => p.dir === "in" && systemOf(p.class) === "power").reduce((s, p) => s + (p.load ?? 0), 0) ?? 0;
    const fed = [...byKey.values()].filter(r => r.part === instance && r.dir === "out" && systemOf(r.class) === "power")
      .reduce((s, r) => s + downstream(r.part + "/" + r.name).reduce((t, k) => t + instanceLoad(k.split("/")[0]!, seen), 0), 0);
    return own + fed;
  };
  return (key: string) => downstream(key).reduce((s, k) => s + instanceLoad(k.split("/")[0]!, new Set([key.split("/")[0]!])), 0);
}

// ---- planning: which port a new cable goes to ---------------------------------------------------------------------------
/** How many connections of an install a socket still takes (an outlet or patch port: one cord and one fixed cable). */
export function freeFor(connections: Record<string, SceneConnection>, part: string, socket: string, port: RoomPort, install: "fixed" | "cord"): boolean {
  const on = Object.values(connections).filter(c => plain(c) && ((c.a?.part === part && c.a.port === socket) || (c.b?.part === part && c.b.port === socket)));
  if (port.wiring === "both") return accepts(port, install) && !on.some(c => (CABLE_TYPES[c.carrier]?.install ?? "cord") === install);
  return on.length === 0;
}
/** Whether a cable may join these two ports: one system, directions that meet (in to out, both to both). */
export function compatible(a: RoomPort, b: RoomPort): boolean {
  if (systemOf(a.class) !== systemOf(b.class)) return false;
  return (a.dir === "both" && b.dir === "both") || (a.dir === "in" && b.dir === "out") || (a.dir === "out" && b.dir === "in");
}
/** The next unused connection id (never below one already used). */
export function nextCableId(connections: Record<string, SceneConnection>, taken: string[] = []): string {
  const max = [...Object.keys(connections), ...taken].map(k => Number(/^W(\d+)$/.exec(k)?.[1] ?? 0)).reduce((a, b) => Math.max(a, b), 0);
  return "W" + String(max + 1).padStart(3, "0");
}

/** Every unconnected port of one placed asset, joined to the nearest compatible free port of the cabling equipment (another
 *  asset's), optionally only on `to`. A device's ports get cords; an equipment's feed and its outlets in use get installed
 *  cables to other equipment of another kind (a floor box to the board and the rack). Returns the new connections (ids made
 *  here; a the source, b the consumer) and what was skipped, with why. The connections given are not changed. */
export function planConnections(assets: readonly RoomInstance[], world: CablingWorld, connections: Record<string, SceneConnection>, from: string, to?: string) {
  const draft: Record<string, SceneConnection> = { ...connections };
  const made: Record<string, SceneConnection> = {}, skipped: { port: string; why: string }[] = [];
  const own = world.release(from), isEquipment = (id: string) => !!world.release(id)?.layer;
  const on = (part: string, socket: string) => Object.values(draft).filter(c => (c.a.part === part && c.a.port === socket) || (c.b.part === part && c.b.port === socket));
  for (const p of own?.ports ?? []) for (const socket of socketsOf(p)) {
    const used = on(from, socket);
    let install: "fixed" | "cord";
    if (!own?.layer || p.wiring === "cord") { if (used.length || (own?.layer && p.dir !== "in")) continue; install = "cord"; }
    else {
      // equipment: its feed (a fixed in port) and its outlets in use on the front get their installed cable
      const wantsFixed = accepts(p, "fixed") && !used.some(c => CABLE_TYPES[c.carrier]?.install === "fixed") && (p.dir === "in" || (p.wiring === "both" && used.length > 0));
      if (!wantsFixed) continue;
      install = "fixed";
    }
    const here = world.point(from, p.id);
    let best: { part: string; socket: string; port: RoomPort; d: number } | undefined;
    for (const i of assets) {
      if (i.id === from || (to && i.id !== to) || !isEquipment(i.id)) continue;
      const r = world.release(i.id)!;
      if (install === "fixed" && r.asset === own?.asset) continue;     // a floor box is fed from the board, not from another floor box
      for (const q of r.ports ?? []) {
        if (!compatible(p, q) || !accepts(q, install)) continue;
        let at: RoomPoint;
        try { at = world.point(i.id, q.id); } catch { continue; }
        const d = Math.hypot(at[0] - here[0], at[1] - here[1]) + Math.abs(at[2] - here[2]);
        for (const s of socketsOf(q)) if (freeFor(draft, i.id, s, q, install) && (!best || d < best.d - 1e-9)) { best = { part: i.id, socket: s, port: q, d }; break; }
      }
    }
    const carrier = defaultCable(systemOf(p.class), install, connectorOf(p.class));
    if (!best || !carrier) { skipped.push({ port: socket, why: !carrier ? "no cable type for " + p.class : "no free " + systemOf(p.class) + " port on " + (to ?? "the cabling equipment") + " takes it" }); continue; }
    // a is the source (an out port, or the equipment's side), b the consumer
    const src: PortEnd = { part: best.part, port: best.socket }, dst: PortEnd = { part: from, port: socket };
    const c: SceneConnection = p.dir === "out" ? { a: dst, b: src, carrier } : { a: src, b: dst, carrier };
    const id = nextCableId(draft);
    draft[id] = c; made[id] = c;
  }
  return { connections: made, skipped };
}
