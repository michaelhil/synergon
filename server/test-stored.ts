// For tests only: a stored scene file's record written or read by hand, and a record's view as a test reads it. The
// product never imports this file. The helpers that take a flat scene (recordFrom, storedForm of a flat scene,
// followScene) go through the bridge and are TEMPORARY until the tests build scenes of parts directly (piece E5).
import type { RoomCatalog, RoomEditions, RoomScene } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { flatOf, parseRoom, recordOf, sceneView, type RoomRecord } from "./room-model.ts";
import { followDoc } from "./room-builds.ts";
import { sceneDocOf } from "./scene-bridge.ts";

/** A record as a file holds it, with its whole history (storedRecord would bound it, as a write does): a record of a scene
 *  of parts as it is, or a flat scene a test builds by hand (through the bridge). */
export const storedForm = (r: RoomRecord | { scene: RoomScene; history: unknown[]; historyStart?: number }, editions: RoomEditions) =>
  ({ scene: "doc" in r ? r.doc : sceneDocOf(r.scene, editions), ...(r.historyStart !== undefined && { historyStart: r.historyStart }), history: r.history });
/** A file's record as the store reads it. */
export const readStored = (raw: unknown, editions: RoomEditions): RoomRecord => parseRoom(JSON.stringify(raw), editions);
/** A record from a flat scene a test builds by hand (its scene of parts through the bridge), with the history it gives. */
export const recordFrom = (r: { scene: RoomScene; history?: unknown[]; historyStart?: number }, editions: RoomEditions): RoomRecord =>
  recordOf(sceneDocOf(r.scene, editions), (r.history ?? []) as RoomRecord["history"], editions, r.historyStart);
/** A record's view on a catalogue's editions, as every reader takes it (cached by the doc: a test that changes what it
 *  holds takes a copy first, structuredClone). */
export const viewOf = (record: Pick<RoomRecord, "doc">, catalog: Pick<RoomCatalog, "editions">): SceneView => sceneView(record.doc, catalog.editions);
/** A flat scene a test builds by hand followed to the current releases (room-builds.ts followDoc): what the follow returns,
 *  and the scene as it is then, flat (the same object when it did not move). One helper for every test (REVIEW-D-COMPLETE m-5). */
export function followScene(scene: RoomScene, catalog: RoomCatalog) {
  const doc = recordFrom({ scene }, catalog.editions).doc, f = followDoc(doc, catalog);
  return { ...f, scene: f.doc === doc ? scene : flatOf(f.doc, catalog.editions) };
}
