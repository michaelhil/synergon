// The rules of a scene's tree that need no library: checked on every write and on import, and a stored file that fails them
// opens read-only with the reason (DESIGN-v6 section 1). A malformed file is reported, never thrown on. What needs the
// installed releases (the lock's releases, the frames and ports they offer, poses, seats) the server checks against them.
import { ends } from "./components/src/place.ts";
import { CABLING_LIMITS, CABLING_PATTERNS } from "./room-cabling.ts";
import { outlineProblem } from "./room-shape.ts";
import { FLOOR, PART_ID, PART_ID_MAX, plain, reserved, ROOM, sceneTree, wallId, type SceneDoc } from "./scene.ts";
import { ROOM_PEOPLE_MAX as PEOPLE_MAX } from "./room.ts";

const finite = (...xs: unknown[]) => xs.every(x => typeof x === "number" && Number.isFinite(x));
const text = (x: unknown) => typeof x === "string";
const vec3 = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length === 3 && finite(...x);
const DIGEST = /^[0-9a-f]{64}$/;
const ASSET = ["is", "label", "at", "pose", "parts"], PERSON = ["kind", "label", "state", "drawn_by", "aims", "at"];
const KEYS: Record<string, string[]> = {
  workstation: ["kind", "label", "at", "parts"],
  room: ["kind", "label", "width", "depth", "height", "outline", "raised_floor", "wall_thickness", "parts"],
  wall: ["kind", "thickness", "parts"], door: ["kind", "label", "at", "width", "height", "sill"], window: ["kind", "label", "at", "width", "height", "sill"],
  tray: ["kind", "way", "label", "points", "section", "carries"], person: PERSON,
};
const WHERE: Record<string, string[]> = { "": ["asset", "workstation", "tray", "person", "room"], workstation: ["asset"], asset: ["person"], room: ["wall"], wall: ["door", "window"] };
// people's aims (REVIEW-D m2: read on every write and on import, never thrown on): a standing person's or one's in a chair
// (`aims`), and a person's at a station (its state's, member ids of the station)
const TARGET = (t: unknown) => plain(t) && (Object.keys(t).length === 2 && text(t.instance) && text(t.member) || Object.keys(t).length === 1 && text(t.person));
const HAND = (h: unknown) => plain(h) && (h.mode === "armrest" || h.mode === "lap" ? h.target === undefined : h.mode === "rest" ? h.target === undefined || TARGET(h.target) : (h.mode === "point" || h.mode === "touch") && TARGET(h.target));
const OWN_LIMB = (l: unknown, rest: string, to: string[]) => plain(l) && (l.mode === rest ? l.target === undefined : to.includes(l.mode) && text(l.target));
function aimsProblem(aims: unknown, state: boolean): string | undefined {
  if (!plain(aims)) return "a table";
  for (const [k, v] of Object.entries(aims)) {
    const ok = state ? k === "look" ? text(v) : k === "left_hand" || k === "right_hand" ? OWN_LIMB(v, "rest", ["point", "touch"]) : k === "left_foot" || k === "right_foot" ? OWN_LIMB(v, "floor", ["on"]) : false
      : k === "look" ? TARGET(v) : k === "left_hand" || k === "right_hand" ? HAND(v) : false;
    if (!ok) return "malformed at " + k;
  }
  return undefined;
}
const JOINT = (v: unknown) => Array.isArray(v) ? v.length === 3 && v.every(x => finite(x)) : finite(v);

/** Why a scene's tree breaks the form's rules: every problem, in walk order (empty: none). */
export function formProblems(scene: SceneDoc): string[] {
  const out: string[] = [], t = sceneTree(scene), folded = new Map<string, string>(), uses = new Set<string>();
  for (const f of t.findings) out.push(f.text);
  const kinds = new Map<string, string>();
  let seen = 0, rooms = 0;
  for (const [id, x] of t.parts) {
    const p = x.part as Record<string, any>, kind = x.is !== undefined ? "asset" : x.kind ?? "", parent = x.parent === undefined ? "" : kinds.get(x.parent) ?? "?";
    kinds.set(id, kind);
    const say = (s: string) => out.push(id + ": " + s);
    if (!PART_ID.test(id)) say("an id is a letter, then letters, digits, hyphens or underscores, at most " + PART_ID_MAX + " in all");
    const fold = id.toLowerCase();
    if (folded.has(fold) && folded.get(fold) !== id) say("the same id as " + folded.get(fold) + " but for case");
    folded.set(fold, id);
    if (reserved(id) && !(kind === "room" && parent === "") && !(kind === "wall" && parent === "room")) say("room and wall-<n> are the room's own ids");
    if (!(WHERE[parent] ?? []).includes(kind)) { say("a " + (kind || "part without is or kind") + " cannot be " + (parent ? "in a " + parent : "at the root")); continue; }
    const keys = kind === "asset" ? ASSET : KEYS[kind] ?? [];
    for (const k of Object.keys(p)) if (!keys.includes(k)) say("unknown field " + k);
    if (kind === "asset") {
      uses.add(p.is);
      if (!text(p.label)) say("label is a text");
      if (!plain(p.at) || p.at.frame !== FLOOR || !vec3(p.at.pos)) say("an asset is placed by its floor datum: at = { pos: [x, y, 0], turn, frame: \"" + FLOOR + "\" }");
      else if (p.at.pos[2] !== 0) say("an asset stands on the floor: at.pos's z is 0");
      if (!plain(p.pose) || !Object.values(p.pose).every(JOINT)) say("pose holds a number, or three, per joint");
      if (Object.keys(p.parts ?? {}).length > 1) say("one person per seat");
    } else if (kind === "person") {
      seen++;
      if (!text(p.label)) say("label is a text");
      if (!plain(p.state) || !plain(p.state.body) || !text(p.state.posture)) say("state is a person's state, with a body and a posture");
      if (p.drawn_by !== undefined) { if (!text(p.drawn_by)) say("drawn_by is a release id"); else uses.add(p.drawn_by); }
      const aims = p.aims === undefined ? undefined : aimsProblem(p.aims, false), own = !plain(p.state) || p.state.aims === undefined ? undefined : aimsProblem(p.state.aims, true);
      if (aims) say("aims is " + (aims === "a table" ? aims : "a table of look and hands, " + aims));
      if (own) say("state.aims is " + (own === "a table" ? own : "a table of member ids, " + own));
      if (parent === "" && (!plain(p.at) || !vec3(p.at.pos) || p.drawn_by === undefined)) say("a standing person has a place (at) and drawn_by");
      if (parent !== "" && p.at !== undefined) say("a seated person has no place of its own; it sits in its seat");
      if (plain(p.at) && p.at.frame !== undefined) say("a person states no frame");
    } else if (kind === "workstation") {
      if (!text(p.label)) say("label is a text");
      if (!plain(p.at) || !vec3(p.at.pos) || p.at.frame !== undefined) say("a workstation has a place (at) and no frame");
      if (!plain(p.parts) || !Object.keys(p.parts).length) say("a workstation holds at least one asset");
    } else if (kind === "room") {
      rooms++;
      if (id !== ROOM) say("the room's id is " + ROOM);
      if (!finite(p.width, p.depth, p.height) || !(p.width > 0 && p.depth > 0 && p.height > 0)) say("width, depth and height are metres above 0");
      if (p.wall_thickness !== undefined && !(finite(p.wall_thickness) && p.wall_thickness > 0)) say("wall_thickness is metres above 0");
      if (p.raised_floor !== undefined && !(plain(p.raised_floor) && finite(p.raised_floor.void) && p.raised_floor.void >= 0 && Object.keys(p.raised_floor).length === 1)) say("raised_floor is { void: <metres> }");
      // the outline's form first (an empty list, a text, a point that is no pair: one message each), then one wall per edge
      const bad = p.outline === undefined ? null : outlineProblem(p.outline, p.width, p.depth);
      if (bad) say(bad);
      const n = p.outline === undefined ? 4 : Array.isArray(p.outline) ? p.outline.length : 0, walls = Object.keys(plain(p.parts) ? p.parts : {});
      if (!bad && (walls.length !== n || walls.some((w, k) => w !== wallId(k)))) say("the room has one wall per edge, wall-0 to wall-" + (n - 1) + ", in order");
      if (p.at !== undefined) say("the room is not placed: it is the frame everything else is in");
    } else if (kind === "wall") {
      if (p.thickness !== undefined && !(finite(p.thickness) && p.thickness > 0)) say("thickness is metres above 0");
    } else if (kind === "door" || kind === "window") {
      if (!plain(p.at) || !vec3(p.at.pos) || p.at.pos[1] !== 0 || p.at.pos[2] !== 0 || Object.keys(p.at).length !== 1) say("an opening's place is at = { pos: [offset along the wall, 0, 0] }");
      if (!(finite(p.width) && p.width > 0)) say("width is metres above 0");
      for (const k of ["height", "sill"]) if (p[k] !== undefined && !(finite(p[k]) && p[k] >= 0)) say(k + " is metres, 0 or more");
      if (kind === "door" && p.sill !== undefined) say("a door has no sill");
    } else if (kind === "tray") {
      if (!text(p.way) || !CABLING_PATTERNS.kind.test(p.way)) say("way is the kind of cable way, a lower-case word (tray, trunking, duct, …)");
      const pts = p.points;
      if (!Array.isArray(pts) || pts.length < 2 || pts.length > CABLING_LIMITS.points || !pts.every((q: unknown) => Array.isArray(q) && q.length === 3 && finite(...q))) say("points are 2 to " + CABLING_LIMITS.points + " room points [x, y, z]");
      if (!Array.isArray(p.section) || p.section.length !== 2 || !finite(...p.section) || !(p.section[0] > 0 && p.section[1] > 0)) say("section is [width, height] in metres");
      if (!Array.isArray(p.carries) || !p.carries.length || p.carries.length > CABLING_LIMITS.carries || !p.carries.every((c: unknown) => text(c) && CABLING_PATTERNS.system.test(c as string))) say("carries lists the systems it carries");
      if (p.label !== undefined && !text(p.label)) say("label is a text");
    }
  }
  if (rooms !== 1) out.push("a scene has exactly one room");
  if (seen > PEOPLE_MAX) out.push("more than " + PEOPLE_MAX + " people");
  const locked = new Set<string>(), lock: unknown = scene.lock;
  if (!Array.isArray(lock)) out.push("lock is a list of { id, digest }");
  for (const pin of Array.isArray(lock) ? lock : []) {
    if (!plain(pin) || !text(pin.id) || !text(pin.digest) || !DIGEST.test(pin.digest) || Object.keys(pin).length !== 2) { out.push("lock: each entry is { id, digest } with a release digest"); continue; }
    if (locked.has(pin.id)) out.push("lock: " + pin.id + " is locked twice");
    locked.add(pin.id);
    if (!uses.has(pin.id)) out.push("lock: " + pin.id + " is used by no part");
  }
  for (const u of uses) if (!locked.has(u)) out.push(u + " is used, and the lock has no entry for it");
  // each connection's ends: { part, port } of an asset (the ports against the releases, later). A cable whose part was
  // removed waits, as aims and shows do (DESIGN-v6 section 7): the cabling layer reports it, the form does not refuse it.
  for (const f of ends(t, scene.connections)) if (f.code !== "no-part") out.push(f.text);
  const connections: unknown = scene.connections ?? {};
  for (const [w, c] of Object.entries(plain(connections) ? connections : {}) as [string, any][]) {
    if (!CABLING_PATTERNS.link.test(w)) out.push("connections." + w + ": a connection's id is W and 3 to 5 digits");
    if (!plain(c) || !text(c.carrier) || (c.via !== undefined && !(Array.isArray(c.via) && c.via.every(v => text(v) && kinds.get(v) === "tray")))) out.push("connections." + w + ": carrier names a cable type, and via the trays it runs in");
  }
  return out;
}
