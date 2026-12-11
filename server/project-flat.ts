// The synergon-project/1 package's flat scene (RoomScene), and nothing else: a package carries its scenes flat until piece
// K's synergon-project/2. This file is the only converter between the flat scene and the scene of parts
// (synergon-scene/1), imported only by the package path (server/project-store.ts, server/project-package.ts). K deletes
// it. Everything else reads the scene of parts and its view.
import type { Pin } from "../shared/components/src/release.ts";
import { CABLING, CABLING_LIMITS } from "../shared/room-cabling.ts";
import { DESIGN } from "../shared/room-design-names.ts";
import { clean, openingProblem, openingSpan, outlineProblem, roomShape, roomWalls } from "../shared/room-shape.ts";
import { PERSON_ID, ROOM_PEOPLE_MAX, ROOM_SCHEMA, type RoomDimensions, type RoomEditions, type RoomPoint, type RoomScene } from "../shared/room.ts";
import { FLOOR, lockOrder, ROOM, SCENE_FORMAT, wallId, type AssetPart, type OpeningPart, type PersonPart, type RoomPart, type SceneDoc, type ScenePart, type TrayPart, type WallPart } from "../shared/scene.ts";
import { view } from "../shared/scene-view.ts";
import { RoomError, validateLighting, validPose } from "./room-model.ts";
import { lockBuild } from "./scene-lock.ts";

/** The flat scene's cabling block: trays as `paths`, connections as `links`, the raised floor as `floor`. */
export interface CablingPath { kind: string; points: RoomPoint[]; section: [number, number]; carries: string[]; label?: string }
export interface CablingLink { from: { instance: string; port: string }; to: { instance: string; port: string }; cable: string; via?: string[] }
export interface CablingLayer { floor?: { void: number }; paths?: Record<string, CablingPath>; links?: Record<string, CablingLink> }

const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** Lenient: a flat scene's cabling block, or {} when there is none; null when it is malformed. */
export function cablingOf(scene: Pick<RoomScene, "layers">): CablingLayer | null {
  const block = scene.layers?.[CABLING];
  if (block === undefined) return {};
  if (!plain(block) || (block.paths !== undefined && !plain(block.paths)) || (block.links !== undefined && !plain(block.links))) return null;
  try { if (new TextEncoder().encode(JSON.stringify(block)).length > CABLING_LIMITS.bytes) return null; } catch { return null; }
  return block as CablingLayer;
}

/** A scene of parts as a package carries it, flat (a copy): assets and people from the view on this installation, the
 *  room's box and outline, its first door and window, the cabling block from the trays, the raised floor and the
 *  connections. */
export function packageSceneOf(doc: SceneDoc, editions: RoomEditions): RoomScene {
  const v = view(doc, lockBuild(editions)), r = v.room, shape = roomShape(r);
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
  return structuredClone(scene);
}

/** The flat cabling block of a scene of parts' trays, connections and raised floor; null when it has none. */
function flatCabling(doc: SceneDoc): CablingLayer | null {
  const r = doc.parts[ROOM] as RoomPart, trays = Object.entries(doc.parts).filter((e): e is [string, TrayPart] => (e[1] as TrayPart).kind === "tray"), links = Object.entries(doc.connections ?? {});
  if (!r.raised_floor && !trays.length && !links.length) return null;
  const layer: CablingLayer = {};
  if (r.raised_floor) layer.floor = { void: r.raised_floor.void };
  layer.paths = Object.fromEntries(trays.map(([id, { way, label, points, section, carries }]) => [id, { kind: way, ...(label !== undefined && { label }), points: points.map(p => [...p] as [number, number, number]), section: [...section], carries: [...carries] }]));
  layer.links = Object.fromEntries(links.map(([id, c]) => [id, { from: { instance: c.a.part, port: c.a.port }, to: { instance: c.b.part, port: c.b.port }, cable: c.carrier, ...(c.via && { via: [...c.via] }) }]));
  return layer;
}

/** The scene of parts of a package's flat scene: its assets at the root, each seated person in its seat, standing people
 *  and trays at the root, its door and window on their walls, measured from each wall's first corner, and the lock of every
 *  release it uses, opened by build. Refuses a build with no release, and two parts with one id. */
export function packageDocOf(scene: RoomScene, editions: RoomEditions): SceneDoc {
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

/** The checks of a package's flat scene: ids, the room, its placed assets and people, the lighting. A failing one is
 *  malformed. A malformed `content` block is kept as it is: the scene opens and its screens wait. */
export function checkFlatScene(d: RoomScene) {
  const malformed = () => new RoomError("invalid_scene", "The stored room or its history is incomplete.", "Recover a complete copy of this scene.");
  if (typeof d.id !== "string" || typeof d.name !== "string" || !d.room?.door || d.room.window === undefined || !Array.isArray(d.instances)) throw malformed();
  if (roomProblem(d.room)) throw malformed();
  if (!placedOk(d)) throw malformed();
  if (d.lighting !== undefined) try { validateLighting(d.lighting, d.room.height); } catch { throw malformed(); }
}

/** What is wrong with a flat scene's room (its box, outline, door and window), or undefined. */
function roomProblem(r: RoomDimensions): string | undefined {
  if ([r.width, r.depth, r.height].some(n => !(n > 0) || !Number.isFinite(n))) return "Room dimensions must be positive and finite.";
  if (r.outline !== undefined) { const why = outlineProblem(r.outline, r.width, r.depth); if (why) return why; }
  if (!r.door || typeof r.door !== "object") return "A room needs a door.";
  for (const key of ["door", "window"] as const) {
    const o = r[key];
    if (o === null && key === "window") continue;
    const why = o && typeof o === "object" ? openingProblem(r, key, o) : "The " + key + " needs an offset and a width.";
    if (why) return why;
  }
  const door = openingSpan(r, "door")!, win = openingSpan(r, "window");
  if (win && win.wall.index === door.wall.index && win.from < door.to - 1e-9 && door.from < win.to - 1e-9) return "The door and the window overlap on their wall.";
}

/** A flat scene's placed assets and people: each asset with an id of its own, a build, a label, a place and a valid pose;
 *  each person with an id of its own, a label, a body and a posture, either at a seat (a placed asset no one else sits at)
 *  or standing, on a build. */
function placedOk(d: unknown): d is Pick<RoomScene, "instances" | "people"> {
  const s = d as { instances?: unknown; people?: unknown } | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.instances) || !Array.isArray(s.people) || s.people.length > ROOM_PEOPLE_MAX) return false;
  const ids = new Set<string>();
  for (const i of s.instances) {
    if (!i || typeof i !== "object" || typeof i.id !== "string" || ids.has(i.id) || typeof i.release !== "string" || typeof i.label !== "string" ||
      ![i.x, i.y, i.yaw].every(Number.isFinite) || !validPose(i.pose))
      return false;
    ids.add(i.id);
  }
  const people = new Set<string>(), seats = new Set<string>();
  for (const p of s.people) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !PERSON_ID.test(p.id) || people.has(p.id) || typeof p.label !== "string" ||
      !p.state || typeof p.state !== "object" || !p.state.body || typeof p.state.posture !== "string") return false;
    people.add(p.id);
    if ((p.seat === undefined) === (p.stand === undefined)) return false;
    if (p.seat !== undefined && (!ids.has(p.seat) || seats.has(p.seat))) return false;
    if (p.seat !== undefined) seats.add(p.seat);
    if (p.stand !== undefined && (!p.stand || typeof p.stand !== "object" || ![p.stand.x, p.stand.y, p.stand.heading].every(Number.isFinite) || typeof p.stand.release !== "string")) return false;
    if (p.sit !== undefined && (p.seat === undefined || !p.sit || typeof p.sit !== "object" || typeof p.sit.release !== "string")) return false;
  }
  return true;
}
