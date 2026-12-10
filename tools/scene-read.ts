// A check's read of a scene, as the page reads it (viewer/src/room-app.ts): the scene of parts from `…/state` and its view
// (shared/scene-view.ts), each lock entry standing for the build the served catalogue (`/api/catalog`) lists its release under.
import type { RoomRelease } from "../shared/room.ts";
import type { SceneDoc } from "../shared/scene.ts";
import { catalogBuilds, view, type SceneView } from "../shared/scene-view.ts";

/** The catalogue beside a scene's state address: `…/api/scenes/<id>/state` → `…/api/catalog`. */
export const catalogUrl = (stateUrl: string) => stateUrl.replace(/scenes\/[^/]+\/state(\?.*)?$/, "catalog");
export async function releasesAt(url: string): Promise<RoomRelease[]> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return ((await r.json()) as { releases: RoomRelease[] }).releases;
}
/** The view of a scene of parts, its builds those of `releases`. */
export const viewOf = (doc: SceneDoc, releases: readonly RoomRelease[]): SceneView => view(doc, catalogBuilds(releases));
/** The scene at `stateUrl` (`…/api/scenes/<id>/state`) and its view; `releases` when already fetched (else the catalogue beside it). */
export async function readScene(stateUrl: string, releases?: readonly RoomRelease[]): Promise<{ doc: SceneDoc; view: SceneView }> {
  const r = await fetch(stateUrl); if (!r.ok) throw new Error(`${stateUrl}: ${r.status}`);
  const doc = (await r.json()) as SceneDoc;
  return { doc, view: viewOf(doc, releases ?? await releasesAt(catalogUrl(stateUrl))) };
}
