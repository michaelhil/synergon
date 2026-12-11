// For tests only: a stored scene file's record read by hand, and a record's view as a test reads it. The product never
// imports this file. Tests build their scenes of parts directly (newRoom, commands, or the tree by hand).
import type { RoomCatalog, RoomEditions } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { parseRoom, sceneView, type RoomRecord } from "./room-model.ts";

/** A file's record as the store reads it. */
export const readStored = (raw: unknown, editions: RoomEditions): RoomRecord => parseRoom(JSON.stringify(raw), editions);
/** A record's view on a catalogue's editions, as every reader takes it (cached by the doc: a test that changes what it
 *  holds takes a copy first, structuredClone). */
export const viewOf = (record: Pick<RoomRecord, "doc">, catalog: Pick<RoomCatalog, "editions">): SceneView => sceneView(record.doc, catalog.editions);
