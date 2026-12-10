// TEMPORARY (step 5, pieces D to E): the scene of parts (synergon-scene/1) and the flat scene readers took before step 5
// (RoomScene), each from the other. Left: `roomSceneOf` and `sceneDocOf` for the synergon-project/1 packages only (the
// templates build the tree since E3, the wire carries the tree since E4a, the cabling's edits write it since E4b). At E6 the
// package path keeps its two conversions under its own name and this file goes; K deletes them with /2. PROGRESS.md.
import type { Pin } from "../shared/components/src/release.ts";
import { CABLING, type CablingLayer } from "../shared/room-cabling.ts";
import { DESIGN } from "../shared/room-design-names.ts";
import { clean, openingSpan, roomShape } from "../shared/room-shape.ts";
import { ROOM_SCHEMA, type RoomDimensions, type RoomEditions, type RoomPerson, type RoomScene } from "../shared/room.ts";
import { FLOOR, lockOrder, ROOM, SCENE_FORMAT, wallId, type AssetPart, type OpeningPart, type PersonPart, type RoomPart, type SceneDoc, type ScenePart, type TrayPart, type WallPart } from "../shared/scene.ts";
import { roomWalls } from "../shared/room-shape.ts";
import { view, type Builds } from "../shared/scene-view.ts";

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
  const layers: Record<string, unknown> = {}, layer = flatCabling(doc);
  if (layer) layers[CABLING] = layer;
  if (doc.design) layers[DESIGN] = doc.design;
  if (Object.keys(layers).length) scene.layers = layers;
  return scene;
}

/** The flat scene's cabling block of a scene of parts' trays, connections and raised floor; null when it has none. */
function flatCabling(doc: SceneDoc): CablingLayer | null {
  const r = doc.parts[ROOM] as RoomPart, trays = Object.entries(doc.parts).filter((e): e is [string, TrayPart] => (e[1] as TrayPart).kind === "tray"), links = Object.entries(doc.connections ?? {});
  if (!r.raised_floor && !trays.length && !links.length) return null;
  const layer: CablingLayer = {};
  if (r.raised_floor) layer.floor = { void: r.raised_floor.void };
  layer.paths = Object.fromEntries(trays.map(([id, { way, label, points, section, carries }]) => [id, { kind: way, ...(label !== undefined && { label }), points: points.map(p => [...p] as [number, number, number]), section: [...section], carries: [...carries] }]));
  layer.links = Object.fromEntries(links.map(([id, c]) => [id, { from: { instance: c.a.part, port: c.a.port }, to: { instance: c.b.part, port: c.b.port }, cable: c.carrier, ...(c.via && { via: [...c.via] }) }]));
  return layer;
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
    lock: lockOrder([...lock.values()]), parts };
  const links = Object.entries(cabling?.links ?? {});
  if (links.length) doc.connections = Object.fromEntries(links.map(([id, l]) => [id, { a: { part: l.from.instance, port: l.from.port }, b: { part: l.to.instance, port: l.to.port }, carrier: l.cable, ...(l.via && { via: [...l.via] }) }]));
  if (scene.lighting) doc.lighting = structuredClone(scene.lighting);
  if (scene.content) doc.content = structuredClone(scene.content);
  const design = scene.layers?.[DESIGN];
  if (design && typeof design === "object" && !Array.isArray(design)) doc.design = structuredClone(design) as Record<string, unknown>;
  return doc;
}
