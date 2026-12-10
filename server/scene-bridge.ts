// TEMPORARY (step 5, pieces D to E): the scene of parts (synergon-scene/1) and the flat scene readers took before step 5
// (RoomScene), each from the other. Only while the readers move onto the view: `roomSceneOf` gives a reader not yet moved
// what it read before, from the view alone; `sceneDocOf` turns a furnished scene the templates still build flat into the
// form. Neither is ever stored or sent; both go when the last reader and template have moved (piece E). PROGRESS.md.
import type { Pin } from "../shared/components/src/release.ts";
import { CABLING, type CablingLayer } from "../shared/room-cabling.ts";
import { DESIGN } from "../shared/room-design-names.ts";
import { clean, openingSpan, roomShape } from "../shared/room-shape.ts";
import { ROOM_SCHEMA, type RoomDimensions, type RoomEditions, type RoomPerson, type RoomScene } from "../shared/room.ts";
import { FLOOR, isAsset, ROOM, SCENE_FORMAT, wallId, type AssetPart, type OpeningPart, type PersonPart, type RoomPart, type SceneDoc, type ScenePart, type TrayPart, type WallPart } from "../shared/scene.ts";
import { roomWalls } from "../shared/room-shape.ts";
import { view, type Builds } from "../shared/scene-view.ts";
import { insertAt, removePart, spotOf, tableOf } from "./scene-edit.ts";

/** The flat scene of a scene of parts, as readers took it before step 5: assets and people from the view, the room's box
 *  and outline, its first door and window, the cabling layer from the trays, the raised floor and the connections. */
export function roomSceneOf(doc: SceneDoc, builds: Builds): RoomScene {
  const v = view(doc, builds), r = v.room, shape = roomShape(r);
  const first = (kind: "door" | "window") => { const o = shape.openings.find(x => x.kind === kind); return o ? { wall: o.wall.index, offset: o.from, width: o.width, id: o.id } : null; };
  const door = first("door");
  if (!door) throw new Error("The scene's room has no door: a room has at least one.");
  const room: RoomDimensions = { width: r.width, depth: r.depth, height: r.height, ...(r.outline && { outline: r.outline.map(([x, y]) => [x, y] as [number, number]) }), door, window: first("window") };
  const scene: RoomScene = { schema: ROOM_SCHEMA, id: doc.id, name: doc.name, version: doc.version, room,
    instances: v.assets.map(({ parent: _p, path: _q, ...i }) => i), people: v.people };
  if (doc.lighting) scene.lighting = doc.lighting;
  if (doc.content) scene.content = doc.content;
  const trays = Object.entries(v.trays), links = Object.entries(doc.connections ?? {});
  const layers: Record<string, unknown> = {};
  if (r.raised_floor || trays.length || links.length) {
    const layer: CablingLayer = {};
    if (r.raised_floor) layer.floor = { void: r.raised_floor.void };
    layer.paths = Object.fromEntries(trays.map(([id, { way, label, points, section, carries }]) => [id, { kind: way, ...(label !== undefined && { label }), points, section, carries }]));
    layer.links = Object.fromEntries(links.map(([id, c]) => [id, { from: { instance: c.a.part, port: c.a.port }, to: { instance: c.b.part, port: c.b.port }, cable: c.carrier, ...(c.via && { via: c.via }) }]));
    layers[CABLING] = layer;
  }
  if (doc.design) layers[DESIGN] = doc.design;
  if (Object.keys(layers).length) scene.layers = layers;
  return scene;
}

/** The scene of parts of a flat scene (a template's): its assets at the root, each seated person in its seat, standing
 *  people and trays at the root, its door and window on their walls, measured from each wall's first corner, and the lock
 *  of every release it uses, opened by build. Refuses a build with no release. */
export function sceneDocOf(scene: RoomScene, editions: RoomEditions): SceneDoc {
  const lock = new Map<string, Pin>();
  const locked = (build: string) => {
    const r = editions.of(build);
    if (!r) throw new Error("The build " + build + " has no release: a scene of parts cannot lock it.");
    lock.set(r.id, { id: r.id, digest: r.digest });
    return r.id;
  };
  const room = scene.room, walls = roomWalls(room), wallParts: Record<string, WallPart> = {};
  for (const w of walls) wallParts[wallId(w.index)] = { kind: "wall" };
  for (const kind of ["door", "window"] as const) {
    const span = openingSpan(room, kind);
    if (!span) continue;
    const opening: OpeningPart = { kind, at: { pos: [clean(span.from), 0, 0] }, width: clean(span.to - span.from) };
    (wallParts[wallId(span.wall.index)]!.parts ??= {})[kind + "-1"] = opening;
  }
  const roomPart: RoomPart = { kind: "room", width: room.width, depth: room.depth, height: room.height,
    ...(room.outline && { outline: room.outline.map(([x, y]) => [x, y] as [number, number]) }), parts: wallParts };
  const cabling = scene.layers?.[CABLING] as CablingLayer | undefined;
  if (cabling?.floor) roomPart.raised_floor = { void: cabling.floor.void };
  const parts: Record<string, ScenePart> = { [ROOM]: roomPart }, taken = new Set<string>([ROOM]);
  // one id space for the whole tree: a flat scene whose room, assets, people and trays share an id cannot convert
  const claim = (id: string) => { if (taken.has(id)) throw new Error("Two parts of the scene are called " + id + ": a scene of parts needs one id each."); taken.add(id); return id; };
  for (const i of scene.instances) parts[claim(i.id)] = { is: locked(i.release), label: i.label, at: { pos: [i.x, i.y, 0], turn: i.yaw, frame: FLOOR }, pose: { ...i.pose } } satisfies AssetPart;
  for (const p of scene.people) {
    const person: PersonPart = { kind: "person", label: p.label, state: structuredClone(p.state) };
    if (p.seat !== undefined) {
      if (p.sit) { person.drawn_by = locked(p.sit.release); if (p.sit.aims) person.aims = structuredClone(p.sit.aims); }
      const seat = parts[p.seat] as AssetPart;
      (seat.parts ??= {})[claim(p.id)] = person;
    } else if (p.stand) {
      person.drawn_by = locked(p.stand.release);
      person.at = { pos: [p.stand.x, p.stand.y, 0], turn: p.stand.heading };
      if (p.stand.aims) person.aims = structuredClone(p.stand.aims);
      parts[claim(p.id)] = person;
    }
  }
  for (const [id, t] of Object.entries(cabling?.paths ?? {}))
    parts[claim(id)] = { kind: "tray", way: t.kind, ...(t.label !== undefined && { label: t.label }), points: t.points.map(p => [...p] as [number, number, number]), section: [...t.section], carries: [...t.carries] } satisfies TrayPart;
  const doc: SceneDoc = { format: SCENE_FORMAT, id: scene.id, name: scene.name, version: scene.version,
    lock: [...lock.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0), parts };
  const links = Object.entries(cabling?.links ?? {});
  if (links.length) doc.connections = Object.fromEntries(links.map(([id, l]) => [id, { a: { part: l.from.instance, port: l.from.port }, b: { part: l.to.instance, port: l.to.port }, carrier: l.cable, ...(l.via && { via: [...l.via] }) }]));
  if (scene.lighting) doc.lighting = structuredClone(scene.lighting);
  if (scene.content) doc.content = structuredClone(scene.content);
  const design = scene.layers?.[DESIGN];
  if (design && typeof design === "object" && !Array.isArray(design)) doc.design = structuredClone(design) as Record<string, unknown>;
  return doc;
}

// ---- TEMPORARY write-backs (pieces D to E): what a command or the follow still works out on the flat scene, written into
// the tree without touching its structure. They go with the bridge.

/** The release a build stands for here, as the pin a new use of it locks. Throws for a build with no release. */
function pinOfBuild(editions: RoomEditions, build: string): Pin {
  const r = editions.of(build);
  if (!r) throw new Error("The build " + build + " has no release: a scene of parts cannot lock it.");
  return { id: r.id, digest: r.digest };
}
/** A person as the flat scene holds it, put into the tree: in its seat, or standing at the root (`at`, its heading the
 *  turn). It keeps its place when it stays where it was (in the same seat, or standing); a person that stands up goes to
 *  the end of the root, one that sits down into its seat. Returns the pin of the build that draws it, for the lock. */
export function putPerson(doc: SceneDoc, p: RoomPerson, editions: RoomEditions): Pin | undefined {
  const part: PersonPart = { kind: "person", label: p.label, state: structuredClone(p.state) };
  let pin: Pin | undefined;
  const spot = p.sit ?? p.stand;
  if (spot) { pin = pinOfBuild(editions, spot.release); part.drawn_by = pin.id; }
  if (p.stand) part.at = { pos: [p.stand.x, p.stand.y, 0], turn: p.stand.heading };
  if (spot?.aims) part.aims = structuredClone(spot.aims);
  const was = spotOf(doc, p.id), parent = p.seat;
  if (was && was.parent === parent) was.holder[p.id] = part;
  else {
    if (was) removePart(doc, p.id);
    const holder = tableOf(doc, parent);
    if (!holder) throw new Error(p.id + " sits at " + parent + ", which is not in the scene.");
    insertAt(holder, p.id, part, parent === undefined ? Object.keys(holder).length : 0);
  }
  return pin;
}
/** A cabling block as the flat scene holds it, written into the tree: its paths as tray parts at the root (a tray kept in
 *  its place, a new one at the end), its cables as connections, its floor as the room's raised floor. */
export function writeCabling(doc: SceneDoc, block: CablingLayer | null) {
  const r = doc.parts[ROOM] as RoomPart;
  if (block?.floor) r.raised_floor = { void: block.floor.void }; else delete r.raised_floor;
  const paths = block?.paths ?? {};
  for (const [id, p] of Object.entries(doc.parts)) if ((p as TrayPart).kind === "tray" && !Object.hasOwn(paths, id)) delete doc.parts[id];
  for (const [id, t] of Object.entries(paths)) {
    const was = doc.parts[id];
    if (was && (was as TrayPart).kind !== "tray") throw new Error(id + " is the id of another part of the scene: a tray needs its own.");
    doc.parts[id] = { kind: "tray", way: t.kind, ...(t.label !== undefined && { label: t.label }), points: t.points.map(q => [...q] as [number, number, number]), section: [...t.section], carries: [...t.carries] } satisfies TrayPart;
  }
  const links = Object.entries(block?.links ?? {});
  if (links.length) doc.connections = Object.fromEntries(links.map(([id, l]) => [id, { a: { part: l.from.instance, port: l.from.port }, b: { part: l.to.instance, port: l.to.port }, carrier: l.cable, ...(l.via && { via: [...l.via] }) }]));
  else delete doc.connections;
}
/** A scene of parts after the follow (server/room-builds.ts, which still works on the flat scene until D2): each asset's
 *  pose and release, each person's state, aims and release, the content's screens and the connections' ports as the
 *  followed flat scene has them, and the lock on the releases they stand on now (an entry kept when its build stayed).
 *  The tree's structure and places are kept. */
export function followedDoc(doc: SceneDoc, flat: RoomScene, editions: RoomEditions): SceneDoc {
  const d = structuredClone(doc), held = new Map(d.lock.map(p => [p.id, p])), lock = new Map<string, Pin>();
  const use = (build: string) => {
    const kept = [...held.values()].find(p => { const r = editions.open(p); return "release" in r && r.release.build === build; });
    const pin = kept ?? pinOfBuild(editions, build), other = lock.get(pin.id);
    if (other && other.digest !== pin.digest) throw new Error(pin.id + " would stand on two releases at once.");
    lock.set(pin.id, pin);
    return pin.id;
  };
  for (const i of flat.instances) {
    const s = spotOf(d, i.id);
    if (!s || !isAsset(s.part)) throw new Error("The followed scene has an asset " + i.id + " the tree has not.");
    s.part.is = use(i.release); s.part.pose = structuredClone(i.pose);
  }
  for (const p of flat.people) {
    const s = spotOf(d, p.id);
    if (!s || (s.part as PersonPart).kind !== "person") throw new Error("The followed scene has a person " + p.id + " the tree has not.");
    const q = s.part as PersonPart, spot = p.sit ?? p.stand;
    q.state = structuredClone(p.state);
    if (spot) q.drawn_by = use(spot.release);
    if (spot?.aims) q.aims = structuredClone(spot.aims); else delete q.aims;
  }
  if (flat.content) d.content = structuredClone(flat.content); else delete d.content;
  const links = (flat.layers?.[CABLING] as CablingLayer | undefined)?.links ?? {};
  for (const [w, c] of Object.entries(d.connections ?? {})) { const l = links[w]; if (l) { c.a.port = l.from.port; c.b.port = l.to.port; } }
  d.lock = [...lock.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return d;
}
