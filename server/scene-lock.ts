// A scene's lock against this installation's releases: what each locked release offers the scene's tree (its frames and
// ports, from the release's frozen sections, so a scene on a retained build is checked against that build), and the build
// each lock entry stands for.
import { offer, type Offer, type Pin, type Release } from "../shared/components/src/index.ts";
import type { RoomEditions } from "../shared/room.ts";
import type { SceneDoc } from "../shared/scene.ts";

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
/** The build a lock entry stands for on this installation. */
export const lockBuild = (editions: RoomEditions) => (pin: Pin): string | undefined => {
  const r = editions.open(pin);
  return "release" in r ? r.release.build : undefined;
};
