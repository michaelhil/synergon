// For tests only: a stored scene file's record written or read by hand, as a test of the store needs it. TEMPORARY with
// the flat scene in memory (step 5, pieces D to E): the record a test edits is flat, the one stored is the scene of parts.
// The product never imports this file.
import type { RoomCatalog, RoomEditions, RoomScene } from "../shared/room.ts";
import { flatOf, parseRoom, recordOf, type RoomRecord } from "./room-model.ts";
import { followDoc } from "./room-builds.ts";
import { sceneDocOf } from "./scene-bridge.ts";

/** A record as a file holds it, with its whole history (storedRecord would bound it, as a write does). */
export const storedForm = (r: { scene: RoomScene; history: unknown[]; historyStart?: number }, editions: RoomEditions) =>
  ({ scene: sceneDocOf(r.scene, editions), ...(r.historyStart !== undefined && { historyStart: r.historyStart }), history: r.history });
/** A file's record as the store reads it. */
export const readStored = (raw: unknown, editions: RoomEditions): RoomRecord => parseRoom(JSON.stringify(raw), editions);
/** A record from a flat scene a test builds by hand (its scene of parts through the bridge), with the history it gives. */
export const recordFrom = (r: { scene: RoomScene; history?: unknown[]; historyStart?: number }, editions: RoomEditions): RoomRecord =>
  recordOf(sceneDocOf(r.scene, editions), (r.history ?? []) as RoomRecord["history"], editions, r.historyStart);
/** A flat scene a test builds by hand followed to the current releases (room-builds.ts followDoc): what the follow returns,
 *  and the scene as it is then, flat (the same object when it did not move). One helper for every test (REVIEW-D-COMPLETE m-5). */
export function followScene(scene: RoomScene, catalog: RoomCatalog) {
  const doc = recordFrom({ scene }, catalog.editions).doc, f = followDoc(doc, catalog);
  return { ...f, scene: f.doc === doc ? scene : flatOf(f.doc, catalog.editions) };
}
