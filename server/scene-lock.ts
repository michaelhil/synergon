// A scene's lock against this installation's releases: what each locked release offers the scene's tree (its frames and
// ports, from the release's frozen sections, so a scene on a retained build is checked against that build), and the build
// each lock entry stands for.
import { offer, type Offer, type Pin, type Release } from "../shared/components/src/index.ts";
import type { RoomEditions } from "../shared/room.ts";
import { shapeProblems } from "../shared/room-shape.ts";
import { room, sceneTree, type SceneDoc } from "../shared/scene.ts";
import { formProblems } from "../shared/scene-rules.ts";

const plain = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
/** What a release's own type offers: its frozen frames and ports (component library step 4's release record). */
export function releaseOffer(r: Release): Offer {
  const types = plain(r.component) && Array.isArray(r.component.types) ? r.component.types : [];
  const own = types.find((t: unknown) => plain(t) && t.id === r.type), more = plain(own) && plain(own.more) ? own.more : {};
  return offer({ frames: plain(more.frames) ? more.frames : {}, ports: plain(more.ports) ? more.ports : {} });
}
const offers = new WeakMap<Release, Offer>();
/** The answers for a scene's `is` names: each through its lock entry's release (undefined when it does not open). */
export function lockOffers(scene: Pick<SceneDoc, "lock">, editions: RoomEditions) {
  const lock = new Map(scene.lock.map(p => [p.id, p]));
  return (is: string): Offer | undefined => {
    const pin = lock.get(is), r = pin && editions.open(pin);
    if (!r || "problem" in r) return undefined;
    let o = offers.get(r.release);
    if (!o) offers.set(r.release, o = releaseOffer(r.release));
    return o;
  };
}
/** The build a lock entry stands for on this installation. An entry that does not open here (a release this installation
 *  does not have, or one that does not verify) stands for its edition's current build, so that the scene opens, and only
 *  read-only: the store says why (ProjectStore.notice, pinNotice over the lock), exactly as for a stored pin that does not
 *  verify. It never stands for the bare edition id, which would read as a scene on a missing edition (coordinator, D2). */
export const lockBuild = (editions: RoomEditions) => (pin: Pin): string | undefined => {
  const r = editions.open(pin);
  return "release" in r ? r.release.build : editions.current(pin.id)?.build;
};

/** What a scene of parts breaks on this installation, each finding once: the form's rules (formProblems, the one call of
 *  the package's ends(), without offers: REVIEW-BC-2 m-f), then the frames its locked releases offer (the tree with
 *  offers), then the room's shape. Read and every write check it (m-c: room.set too). A connection end the locked build
 *  does not offer is not a problem: that cable waits (the cabling's own reading, server/room-model.ts). */
export function sceneProblems(doc: SceneDoc, editions: RoomEditions): string[] {
  const form = formProblems(doc);
  if (form.length) return form;
  const offered = sceneTree(doc, lockOffers(doc, editions)).findings.map(f => f.text);
  return [...new Set([...offered, ...shapeProblems(room(doc))])];
}
