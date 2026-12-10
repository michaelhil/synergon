// The scene form, synergon-scene/1 (component library step 5): a room made of parts. A scene is a tree of parts placed in
// one another (the package's placement, shared/components/src/place.ts) and joined by connections, with a lock that pins
// the release of every edition it uses. Every number in it is a stored fact; a number the scene leaves out is the rule's
// (shared/room-shape.ts). The derived read model of a scene is its view (shared/scene-view.ts); readers take the view,
// writers the tree.
import type { Pin } from "./components/src/release.ts";
import { tree, type OfferOf, type Tree } from "./components/src/place.ts";
import type { JointValue } from "./pose.ts";
import type { PersonState } from "./person-state.ts";
import type { RoomLighting, SitAims, StandAims } from "./room.ts";
import type { SceneContent } from "./room-content.ts";

export const SCENE_FORMAT = "synergon-scene/1" as const;
/** The one rule for a part's id: a letter, then letters, digits, hyphens and underscores, at most 80 in all. Unique in the
 *  scene, ignoring case. A leading letter keeps JSON's key order (an all-digit key would be put first). */
export const PART_ID_MAX = 80;
export const PART_ID = new RegExp("^[A-Za-z][A-Za-z0-9_-]{0," + (PART_ID_MAX - 1) + "}$");
/** The room's own id, and its walls' (wall-0 … wall-<n-1>, counter-clockwise from the first corner). Reserved elsewhere. */
export const ROOM = "room";
export const wallId = (n: number) => "wall-" + n;
export const reserved = (id: string) => id.toLowerCase() === ROOM || /^wall-[0-9]+$/i.test(id);
/** An asset is placed by its floor datum; no other frame. */
export const FLOOR = "D_floor";

export type Vec3 = [number, number, number];
export interface At { pos: Vec3; turn?: number; frame?: typeof FLOOR }
/** A placed asset: a release id (`is`, "desk@1"; the lock pins its release), its place by its floor datum, and its pose.
 *  It may hold a person, when it is a seat. */
export interface AssetPart { is: string; label: string; at: At & { frame: typeof FLOOR }; pose: Record<string, JointValue>; parts?: Record<string, PersonPart> }
/** A desk and its seat placed as one thing. */
export interface WorkstationPart { kind: "workstation"; label: string; at: At; parts: Record<string, AssetPart> }
/** A person: seated in the seat that holds it, or standing at the root (`at`, its turn the heading). `drawn_by`: the
 *  release id whose person packages draw and measure it, when it does not sit at a station (a station's own packages do).
 *  `aims`: a standing person's, or one's in a plain chair; a person at a station aims through its state, as today. */
export interface PersonPart { kind: "person"; label: string; state: PersonState; drawn_by?: string; aims?: StandAims | SitAims; at?: At }
/** A door or a window in a wall: its offset along the wall from the wall's first corner (`at.pos[0]`), its width, and its
 *  height and sill only when set by name (absent: the rule). */
export interface OpeningPart { kind: "door" | "window"; label?: string; at: { pos: Vec3 }; width: number; height?: number; sill?: number }
/** A wall of the room: its thickness only when set by name, and its openings. Its frame comes from the room's corners. */
export interface WallPart { kind: "wall"; thickness?: number; parts?: Record<string, OpeningPart> }
export interface RoomPart {
  kind: "room"; label?: string; width: number; depth: number; height: number;
  /** The corners [x, y], counter-clockwise, when the room is not its box. */
  outline?: [number, number][];
  raised_floor?: { void: number };
  /** One thickness for every wall without its own (absent: the rule). */
  wall_thickness?: number;
  parts: Record<string, WallPart>;
}
/** A cable way (a cabling path), in room metres. Written only by layer.set. `way` is its own kind, as given (tray,
 *  trunking, duct, …: a lower-case word); the part's kind is always "tray". */
export interface TrayPart { kind: "tray"; way: string; label?: string; points: Vec3[]; section: [number, number]; carries: string[] }
export type ScenePart = AssetPart | WorkstationPart | PersonPart | RoomPart | WallPart | OpeningPart | TrayPart;
export type PartKind = "asset" | Extract<ScenePart, { kind: string }>["kind"];
/** A connection: a cable from the socket a to the socket b, its cable type (`carrier`) and the trays it runs in (`via`). */
export interface SceneConnection { a: { part: string; port: string }; b: { part: string; port: string }; carrier: string; via?: string[] }
export interface SceneDoc {
  format: typeof SCENE_FORMAT;
  id: string; name: string; version: number;
  /** One pin per release id the scene uses, sorted by id. */
  lock: Pin[];
  parts: Record<string, ScenePart>;
  connections?: Record<string, SceneConnection>;
  lighting?: RoomLighting;
  content?: SceneContent;
  /** Design mode's decisions, by object (read leniently, shared/room-design.ts). */
  design?: Record<string, unknown>;
}

/** A table (an object that is no list): the one test of a stored table's shape. */
export const plain = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
/** What kind of part a part is: "asset" (it has `is`), else its `kind` ("" when it has neither). */
export const partKind = (p: unknown): string => plain(p) ? typeof p.is === "string" ? "asset" : typeof p.kind === "string" ? p.kind : "" : "";
/** A lock in its stored order: by release id (DESIGN-v6 section 1). */
export const lockOrder = <T extends { id: string }>(pins: T[]): T[] => pins.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const isAsset = (p: ScenePart | undefined): p is AssetPart => !!p && "is" in p && typeof p.is === "string";
export const isPerson = (p: ScenePart | undefined): p is PersonPart => !!p && (p as PersonPart).kind === "person";
export const room = (scene: Pick<SceneDoc, "parts">) => scene.parts[ROOM] as RoomPart;

/** The package's walk of a scene: every part with its path, parent and place in the room, depth-first in key order. */
export const sceneTree = (scene: Pick<SceneDoc, "parts">, offerOf?: OfferOf): Tree => tree(scene.parts, offerOf);
