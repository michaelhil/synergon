import type { OperatorOptions,OperatorPatch } from "./room-person.ts";
// The scene is Z-up. x grows east, y north, and positive yaw turns east towards north.
// Placement uses the release's declared floor anchor. Joint settings use metres/radians.
import type { ProjectTransfer } from "./project.ts";
import type { PersonState } from "./person-state.ts";
import type { JointValue, JointType } from "./pose.ts";
import type { SceneContent, SurfaceInfo } from "./room-content.ts";
import type { ChairAround } from "../viewer/src/person/chair-binding.ts";
import type { ChairSeat, StandReport, StationReport } from "./person-report.ts";
import type { Manifest } from "./manifest.ts";
import type { KNode } from "./kinematics.ts";
import type { Pin, Release } from "./components/src/release.ts";
import { compose } from "./components/src/place.ts";

export const ROOM_SCHEMA = "synergon-room/2" as const;

/** An opening in a wall. Without `wall`: the door on the south wall and the window on the north wall, the offset measured
 *  east from the west corner. With `wall` (a wall number of the outline, see shared/room-shape.ts): on that wall, the
 *  offset measured along it from its first point. */
export interface RoomOpening { offset: number; width: number; wall?: number;
  /** The opening's id in the scene of parts (TEMPORARY, the bridge, until the room panel reads the room's shape, piece G):
   *  what room.set names it by. */
  id?: string }
export interface RoomDimensions {
  /** the room's box in metres: an outline spans it exactly */
  width: number; depth: number; height: number;
  door: RoomOpening;
  /** null: a room without a window */
  window: RoomOpening | null;
  /** The room's outline when it is not the rectangle: its corners [x, y] counter-clockwise (shared/room-shape.ts). */
  outline?: [number, number][];
}
export interface RoomInstance {
  id: string;
  label: string;
  release: string;
  x: number; y: number; yaw: number;
  pose: Record<string, JointValue>;
}
/** Where a standing person aims: a member of a placed asset (a screen's centre for an S_ screen) or another person (its eyes). */
export type RoomTarget = { instance: string; member: string } | { person: string };
export type StandHand = { mode: "rest" } | { mode: "point"; target: RoomTarget };
export interface StandAims { look?: RoomTarget; left_hand?: StandHand; right_hand?: StandHand }
/** A standing person's targets resolved to room points (what the solver needs). */
export interface StandPoints { look?: RoomPoint; left?: RoomPoint; right?: RoomPoint }
/** A person standing on the room floor at x, y (east, north metres) facing heading (degrees, the yaw sense: 0 east, 90 north).
 *  release: the installed station release whose person package draws and measures this person (a dependency like an
 *  instance's release). */
export interface StandSpot { x: number; y: number; heading: number; release: string; aims?: StandAims }
/** A hand of a person seated in a plain chair: on its armrest pad, in the lap, resting palm down on a member of a placed
 *  asset (a desk's keyboard or worktop), or pointing at or touching one. Without an aim it rests on the desk the chair stands
 *  at when that is within reach, else on its armrest. */
export type SitHand = { mode: "armrest" } | { mode: "lap" } | { mode: "rest" | "point" | "touch"; target: RoomRef };
export interface SitAims { look?: RoomTarget; left_hand?: SitHand; right_hand?: SitHand }
/** A person seated in a plain chair (a seat that carries no person packages; state.posture "seated"). release: the installed
 *  release whose person package draws and measures this person, as a standing person's. Its aims name members of other
 *  placed assets (and, for the gaze, people); the chair binding gets them resolved to points (shared/room-sit.ts). */
export interface SitSpot { release: string; aims?: SitAims }
/** One person of a scene: seated at a station (seat: its instance id; state.aims are that station's member ids), seated in
 *  a plain chair (seat: the chair's instance id, and sit), or standing (stand; state.posture "standing"). Exactly one of
 *  seat and stand; sit exactly when the seat is a chair. */
export interface RoomPerson { id: string; label: string; seat?: string; sit?: SitSpot; stand?: StandSpot; state: PersonState }
export const STANDING = "standing";
/** The posture of a person seated in a plain chair. */
export const SEATED = "seated";
/** The viewer's selection of a standing person (as an instance id in its selection callbacks): this prefix and the id. */
export const PERSON_SELECTION = "@person/";
export const PERSON_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** The person seated at a station, if any. */
export const seatedAt = (scene: Pick<RoomScene, "people">, instance: string) => scene.people.find(p => p.seat === instance);
/** The exact releases a scene depends on: its instances', and those whose person packages draw its standing people and its
 *  people on chairs. */
export function sceneReleases(scene: Pick<RoomScene, "instances" | "people">): string[] {
  return [...new Set([...scene.instances.map(i => i.release), ...(scene.people ?? []).flatMap(p => p.stand ? [p.stand.release] : p.sit ? [p.sit.release] : [])])];
}
export interface RoomScene {
  schema: typeof ROOM_SCHEMA;
  id: string;
  name: string;
  version: number;
  room: RoomDimensions;
  instances: RoomInstance[];
  /** The people in the scene, seated at stations or standing on the floor (at most ROOM_PEOPLE_MAX). */
  people: RoomPerson[];
  /** The scene's artificial lighting; absent means DEFAULT_LIGHTING. Changed with lighting.set (people, agents, simulations). */
  lighting?: RoomLighting;
  /** What the scene's flat screens show (pages and app views); absent means nothing. Kept, undone, transferred and
   *  compared like `lighting`; a malformed block leaves the scene openable and only makes its screens wait. */
  content?: SceneContent;
  /** Information layers (cabling first): data drawn only while a viewer shows that layer. Each layer's block is read
   *  leniently (a malformed block is kept and only that layer waits); see shared/room-cabling.ts. */
  layers?: Record<string, unknown>;
}
/** Artificial lighting of a scene, shown when a viewer switches the lighting view on (daylight dimmed). Visual, not lux. */
export interface RoomLighting {
  /** A grid of ceiling lights: countX across the room (east), countY along it (north), at height metres above the floor
   *  (null: just under the ceiling). spread 0 is a narrow downlight, 1 a wide diffuse light. */
  ceiling: { on: boolean; countX: number; countY: number; height: number | null; intensity: number; spread: number; cct: number; colour: string | null };
  /** Lit screens of the assets also light their surroundings. intensity also sets how bright the screens glow. */
  screens: { on: boolean; intensity: number };
  /** The assets' own lamps (a desk's downlights and light strip). colour replaces the lamps' colour when set. */
  lamps: { on: boolean; intensity: number; colour: string | null };
  /** Per placed asset: its lamps' on, intensity and colour, overriding `lamps`. */
  instances?: Record<string, { on?: boolean; intensity?: number; colour?: string | null }>;
}
export const DEFAULT_LIGHTING: RoomLighting = {
  ceiling: { on: true, countX: 3, countY: 2, height: null, intensity: 1, spread: 0.6, cct: 4000, colour: null },
  screens: { on: true, intensity: 1 },
  lamps: { on: true, intensity: 1, colour: null },
};
export const LIGHTING_LIMITS = { count: [1, 8], intensity: [0, 3], spread: [0, 1], cct: [2200, 8000], height: 1.5 } as const;
/** The scene's lighting with every field present. */
export function effectiveLighting(scene: Pick<RoomScene, "lighting">): RoomLighting {
  const l = scene.lighting;
  return { ceiling: { ...DEFAULT_LIGHTING.ceiling, ...l?.ceiling }, screens: { ...DEFAULT_LIGHTING.screens, ...l?.screens },
    lamps: { ...DEFAULT_LIGHTING.lamps, ...l?.lamps }, ...(l?.instances ? { instances: l.instances } : {}) };
}
export const ROOM_PEOPLE_MAX = 8;
export interface RoomRef { instance: string; member: string }
export type RoomPoint = [number, number, number];
export interface RoomMember { id: string; label: string; controls?: string[]; kind?: "datum" | "part" | "joint" }
export interface RoomJoint {
  id: string; label?: string; type: JointType; lower: number; upper: number;
  neutral: JointValue; locked?: boolean; assumed?: boolean;
  /** Moved by the operator while working (a joystick, a pedal: the manifest kind "control"), not set up before use. */
  control?: boolean;
  /** Signed unit axis in the joint mount frame. Ball joints use three angles. */
  axis?: number[] | null;
}
/** A connection point of a release (a D_ datum with a port, shared/manifest.ts ManifestPort); its position is the datum's. */
export interface RoomPort { id: string; label: string; class: string; dir: "in" | "out" | "both"; wiring: "cord" | "fixed" | "both";
  count: number; load?: number; rating?: number }
/** The kinds a release is placed as: its first role (assets/<asset>/component.toml). */
export const KINDS = ["station", "display", "desk", "equipment", "furniture"] as const;
/** Whether a release states a role: how general code finds what it needs, never by an asset's name. */
export const hasRole = (release: Pick<RoomRelease, "roles">, role: string) => !!release.roles?.includes(role);
/** What Synergon reads of an asset beside its roles: its component.toml's [carried.synergon] table. display-centre: the
 *  member a reading of its display is bound to (shared/assessment.ts); located-by: the parameter records that locate an end
 *  of a sight line, "eye" for the seated eye and a screen's id for that screen (server/assess.ts). */
export interface RoomCarried { "display-centre"?: string; "located-by"?: Record<string, readonly string[]> }
export interface RoomRelease {
  /** kind: the release's first role. variant: "wall" or "freestanding", from the roles wall-mounted and freestanding. roles:
   *  all its asset's roles, in order; carried: what Synergon reads of its asset beside them. */
  id: string; label: string; kind: typeof KINDS[number]; roles?: readonly string[]; carried?: RoomCarried;
  asset: string; version: string; digest: string; modelUrl: string; manifestUrl: string;
  anchor: RoomPoint; variant?: string; frame?: string;
  members: RoomMember[]; joints: RoomJoint[];
  /** seat: a person can be seated here: a station (the role station; its own binding, the rig binding) or a plain seat (the
   *  role seat; the chair binding), when its build has what that binding reads. people: the release is a station and carries
   *  the person packages. A seat without people takes the chair binding, and its person names a release with
   *  people (SitSpot.release). */
  footprint: { min: [number, number]; max: [number, number] }; seat?: boolean; people?: boolean;
  /** Where the person packages of a release that has them are served (operator-m/operator-m.avatar.json under it): the digest
   *  of those files, so that a station built again does not make every browser fetch the people again. */
  peopleUrl?: string;
  /** An earlier build, for the stored scenes or saved assessments that still need it and only for them (server/housekeeping.ts):
   *  it cannot be placed. Normally no build is. */
  retained?: boolean;
  /** Its ports (connection points), when it has any. */
  ports?: RoomPort[];
  /** The information layer it belongs to (equipment of the cabling layer): viewers show it only while that layer is on. */
  layer?: string;
  /** Its height above the floor anchor, metres (the top of its bounds). */
  height?: number;
  /** Its S_ screens: id, label and the sheet's width × height in metres (design mode lists them). */
  screens?: { id: string; label: string; size: [number, number] }[];
  /** The digests of the releases whose build this is (RoomEditions.digests), as the catalogue serves it: a viewer finds a
   *  scene's lock entry's build by them (shared/scene-view.ts catalogBuilds). */
  releases?: string[];
}
/** The edition of an exact release pin: "desk@1" of "desk@1#<digest>" ("" when the text is no pin). */
export const editionOf = (pin: string) => pin.slice(0, Math.max(0, pin.lastIndexOf("#")));
/** The current build of a pin's edition: the one this release ships, undefined when it ships none (any more). An edition that
 *  only a project's package brought along has no current build but each its own: two of them are never taken for each other. */
export function currentBuild(catalog: Pick<RoomCatalog, "releases" | "shipped">, pin: string): RoomRelease | undefined {
  const edition = editionOf(pin);
  if (!edition) return undefined;
  const same = catalog.releases.filter(r => !r.retained && editionOf(r.id) === edition);
  return same.find(r => !catalog.shipped || catalog.shipped.has(r.id)) ?? same.find(r => r.id === pin);
}
/** The releases of an installation's editions (server/room-releases.ts): each build of an edition frozen with its digest and
 *  a lock; the build's own pin is its second key (`build`). A stored scene names the releases it stands on by their pins
 *  ({id, digest}), beside its record (server/project-store.ts). */
export interface RoomEditions {
  /** A pin verified: its release, or what is wrong with it. */
  open(pin: Pin): { release: Release } | { problem: string };
  /** The release a build pin stands for (its second key). */
  of(build: string): Release | undefined;
  /** The release of an edition this installation ships, or of the edition that names it as an earlier name (was). */
  current(edition: string): Release | undefined;
  /** The digests of the releases whose build a build pin is, sorted: what a scene's lock entry may name for that build. */
  digests(build: string): string[];
}
/** The releases of an installation that has none: a catalogue made for a test or a package. */
export const NO_EDITIONS: RoomEditions = {
  open: pin => ({ problem: pin.id + " " + pin.digest.slice(0, 12) + " is not a release of this installation" }),
  of: () => undefined, current: () => undefined, digests: () => [],
};
/** The builds an installation keeps on its disk beside the ones it ships. */
export interface RoomArchive {
  /** The archive's folder. */
  folder: string;
  /** Every build on the disk that this release does not ship. */
  old(): string[];
  /** Deletes a build from the disk, the catalogue and the served files. */
  discard(digest: string): void;
  /** The release store as housekeeping reads it: for every release record that can be read, its digest and the digest of
   *  its build; and how many records could not be read (none is deleted while any is: DESIGN-v6 section 7). */
  releases(): { named: Map<string, string>; skipped: number };
}
export interface RoomCatalog {
  archive?: RoomArchive;
  /** The releases of its editions (NO_EDITIONS in a catalogue made for a test or a package). */
  editions: RoomEditions;
  /** The pins this release ships (absent: every release that is not retained). */
  shipped?: ReadonlySet<string>;
  transfer?: ProjectTransfer;
  releases: RoomRelease[];
  /** Positions in the posed asset frame measured from its declared floor anchor. */
  point(instance: RoomInstance, member: string): RoomPoint;
  jointAxesInRoom?(instance: RoomInstance, joints: RoomJoint[]): Record<string,RoomPoint>;
  /** The person packages of a release that has them (a station's): `instance` needs only its release. */
  configureOperator?(instance:Pick<RoomInstance,"release">, prior:PersonState, patch:OperatorPatch):PersonState;
  operatorOptions?(instance:Pick<RoomInstance,"release">, state:PersonState):OperatorOptions;
  defaultPerson?(instance: Pick<RoomInstance,"release">): PersonState;
  /** The seated person's eyes' midpoint in the posed asset frame (from its floor anchor). */
  eye?(instance: RoomInstance, state: PersonState): RoomPoint;
  /** The eyes' midpoint of a person seated in a plain chair, in the posed asset frame of the chair (from its floor anchor).
   *  release: the release whose person packages measure the person; around: the scene around the chair, resolved
   *  (shared/room-sit.ts sitAround). */
  chairEye?(chair: RoomInstance, release: string, state: PersonState, around: ChairAround): RoomPoint;
  /** The numbers of person.report (shared/person-report.ts) for a person seated at a station, in a task chair or standing. */
  stationReport?(instance: RoomInstance, state: PersonState): StationReport;
  chairSeat?(chair: RoomInstance, release: string, state: PersonState, around: ChairAround): ChairSeat;
  standReport?(spot: StandSpot, state: PersonState, targets: StandPoints): StandReport;
  /** A release's description file and node tree, and its floor anchor (shared/room-sit.ts reads posed frames from them). */
  asset?(instance: Pick<RoomInstance, "release">): { manifest: Manifest; nodes: KNode[]; anchor: RoomPoint; roles?: readonly string[] } | undefined;
  /** A standing person's eyes' midpoint in the room, its look and pointing targets given as room points. */
  standEye?(spot: StandSpot, state: PersonState, targets: StandPoints): RoomPoint;
  /** The release's S_ screens with their posed size, flatness and facing (live screen content). */
  surfaces?(instance: RoomInstance): SurfaceInfo[];
  /** A member's posed frame axes (its x, y and z) as unit vectors in the room frame. A screen's sheet lies in its y–z
   *  plane and faces −x. */
  axes?(instance: RoomInstance, member: string): [RoomPoint, RoomPoint, RoomPoint];
  /** A survey measure of a person's body from its package's shape model (for example eyeheightsitting, millimetres). */
  bodyMeasure?(instance: Pick<RoomInstance,"release">, state: PersonState, measure: string): number | undefined;
  /** A parameter record of the release's description file: its class, unit and stated range (null: none stated). */
  parameter?(instance: Pick<RoomInstance,"release">, key: string): { class: string; unit: string; range: number | null } | undefined;
}

/** A vector of a placed asset's frame in the room: the package's placement arithmetic (compose), turned by yaw. A zero comes
 *  back as +0 where the rotation alone would give -0. */
export function roomVector(yaw:number, local:RoomPoint): RoomPoint {
  return compose({ pos: [0, 0, 0], turn: yaw }, { pos: local }).pos as RoomPoint;
}
/** A point of a placed asset's frame in the room: the package's compose, bit for bit the formula before step 5. */
export function roomPoint(instance: Pick<RoomInstance, "x" | "y" | "yaw">, local: RoomPoint): RoomPoint {
  return compose({ pos: [instance.x, instance.y, 0], turn: instance.yaw }, { pos: local }).pos as RoomPoint;
}
