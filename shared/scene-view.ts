// The view of a scene: its derived read model, never stored, written or sent as input. Every reader takes it; only writers,
// the drag, the nested object list and the panel walk the tree. Built on the package's tree() (each part's place in the
// room) and the room's shape (shared/room-shape.ts). It keeps the shapes readers had before step 5: an asset as a
// RoomInstance in room coordinates, with the build its lock entry resolves to; a person seated (seat), in a chair (sit) or
// standing (stand).
import type { Pin } from "./components/src/release.ts";
import type { Tree } from "./components/src/place.ts";
import { editionOf, type RoomInstance, type RoomPerson, type RoomLighting, type RoomRelease } from "./room.ts";
import type { SceneContent } from "./room-content.ts";
import { isAsset, isPerson, ROOM, sceneTree, type AssetPart, type PersonPart, type RoomPart, type SceneConnection, type SceneDoc, type TrayPart } from "./scene.ts";

/** A placed asset as readers take it: room x, y and the unwrapped yaw (degrees), the build pin (`release`) its lock entry
 *  resolves to, and where it sits in the tree. */
export interface ViewAsset extends RoomInstance { parent?: string; path: string[] }
export interface SceneView {
  id: string; name: string; version: number;
  room: RoomPart;
  assets: ViewAsset[];
  /** Seated people in their seats' tree order, then standing people in root order. */
  people: RoomPerson[];
  trays: Record<string, TrayPart>;
  connections: Record<string, SceneConnection>;
  lighting?: RoomLighting; content?: SceneContent; design?: Record<string, unknown>;
  byId: Map<string, ViewAsset>;
  tree: Tree;
}
/** The build pin ("desk@1#<build digest>") a lock entry stands for, or undefined when this installation cannot resolve it. */
export type Builds = (pin: Pin) => string | undefined;
/** A viewer's Builds: the catalogue's build of the lock entry's edition that lists the entry's digest. */
export const catalogBuilds = (releases: readonly RoomRelease[]): Builds => pin =>
  releases.find(r => editionOf(r.id) === pin.id && r.releases?.includes(pin.digest))?.id;

export function view(scene: SceneDoc, builds: Builds): SceneView {
  const t = sceneTree(scene), lock = new Map(scene.lock.map(p => [p.id, p]));
  const build = (edition: string) => { const p = lock.get(edition); return (p && builds(p)) ?? edition; };
  const assets: ViewAsset[] = [], seated: RoomPerson[] = [], standing: RoomPerson[] = [], trays: Record<string, TrayPart> = {};
  for (const [id, x] of t.parts) {
    const p = x.part as unknown as AssetPart | PersonPart | TrayPart;
    if (isAsset(p as never)) {
      const a = p as AssetPart, pose = x.pose ?? { pos: a.at.pos, turn: a.at.turn ?? 0 };
      assets.push({ id, label: a.label, release: build(a.is), x: pose.pos[0], y: pose.pos[1], yaw: pose.turn, pose: a.pose, path: x.path, ...(x.parent !== undefined && { parent: x.parent }) });
    } else if (isPerson(p as never)) {
      const q = p as PersonPart, drawn = q.drawn_by !== undefined ? build(q.drawn_by) : undefined;
      if (x.parent !== undefined) seated.push({ id, label: q.label, seat: x.parent, ...(drawn !== undefined && { sit: { release: drawn, ...(q.aims && { aims: q.aims }) } }), state: q.state } as RoomPerson);
      else {
        const pose = x.pose ?? { pos: q.at!.pos, turn: q.at!.turn ?? 0 };
        standing.push({ id, label: q.label, stand: { x: pose.pos[0], y: pose.pos[1], heading: pose.turn, release: drawn ?? "", ...(q.aims && { aims: q.aims }) }, state: q.state } as RoomPerson);
      }
    } else if ((p as TrayPart).kind === "tray") trays[id] = p as TrayPart;
  }
  return {
    id: scene.id, name: scene.name, version: scene.version, room: scene.parts[ROOM] as RoomPart,
    assets, people: [...seated, ...standing], trays, connections: scene.connections ?? {},
    ...(scene.lighting && { lighting: scene.lighting }), ...(scene.content && { content: scene.content }), ...(scene.design && { design: scene.design }),
    byId: new Map(assets.map(a => [a.id, a])), tree: t,
  };
}
