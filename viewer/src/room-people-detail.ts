// The people's textures on need (2026-12-02). A package's textures come in two parts (asset contract 14.6): everybody is drawn
// from the first parts (half the width and height), and the whole ones take their place when a person is drawn large enough for
// the difference to show. The demo's whole-room view is at about 140 px a metre and never needs them: 317 MB of textures on the
// graphics chip there until now.
//
//   500 px/m   device pixels a metre covers, at the sharp pixel ratio. Below it half-size and whole textures draw the same
//              picture (the look review, 2026-12-02: at 499 at most 0.003 % of the pixels differ by more than 8 of 255 levels)
//   660 px/m   a person placed into a view closer than this is shown with its whole textures only (a link to a close-up)
//   idle       after the first full picture the whole textures' files are fetched into the browser's cache, so that going closer
//              finds them there; not on a touch screen, a slow line or when the browser asks to save data (home-prefetch.ts)
//
// A package's people share their textures (person/family.ts), so one large person makes all of its package whole, and they stay so.
import { Frustum, Matrix4, OrthographicCamera, PerspectiveCamera } from "three";
import { fetchAhead, mayPrefetch, type Line } from "./home-prefetch.ts";
import { section } from "./person/params.ts";
import type { RoomAvatar } from "./room-person-renderer.ts";
import type { RoomOrbit } from "./room-orbit-renderer.ts";
import type { Shown } from "./room-people-motion.ts";

const RT = section("runtime"), [NEED, HOLD] = RT.room_whole_px as [number, number];

export class PeopleDetail {
  /** Packages whose whole textures are on their way (or could not be had: asked again a little later, not at every drawing). */
  private readonly asked = new WeakSet<object>();
  private waiting = 0;
  private readonly fetched = new Set<string>();
  private ahead: ReturnType<typeof fetchAhead> | undefined;
  private idle = false;
  /** `people`: who is drawn now; `exchanged`: whole textures took their place, draw again. */
  constructor(private orbit: RoomOrbit, private people: () => Shown[], private exchanged: () => void) {}

  /** Everybody drawn large has its whole textures. */
  get full() { return !this.waiting; }
  /** Device pixels a metre of this person covers at its nearest, in a still view (not the lower ratio of a moving one); 0 out of it. */
  scale(avatar: RoomAvatar): number {
    const camera = this.orbit.currentCamera(), px = this.orbit.size()[1] * Math.min(devicePixelRatio, 2);
    if (camera instanceof OrthographicCamera && px * camera.zoom / (camera.top - camera.bottom) <= NEED) return px * camera.zoom / (camera.top - camera.bottom);
    const box = avatar.box(); if (!box) return 0;
    camera.updateMatrixWorld();
    if (!new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(box)) return 0;
    if (camera instanceof OrthographicCamera) return px * camera.zoom / (camera.top - camera.bottom);
    const c = camera as PerspectiveCamera;
    return px * c.zoom / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(box.distanceToPoint(c.position), RT.room_pad[1]));
  }
  /** Before every drawing: who is drawn larger than the half-size textures allow gets the whole ones. */
  look() {
    for (const { avatar } of this.people()) {
      const family = avatar.family();
      if (family && !family.complete && !this.asked.has(family) && avatar.object()?.visible && this.scale(avatar) > NEED) void this.complete(avatar);
    }
  }
  /** A person is about to be shown: settles once it may be (with whole textures where the view is close; not for ever on a bad line). */
  async ready(avatar: RoomAvatar) {
    if (avatar.complete || this.scale(avatar) <= HOLD) return;
    await Promise.race([this.complete(avatar), new Promise(done => setTimeout(done, RT.room_whole_wait * 1000))]);
  }
  private async complete(avatar: RoomAvatar) {
    const family = avatar.family(); if (!family) return;
    if (this.asked.has(family)) return avatar.completeTextures().catch(() => {});
    this.asked.add(family); this.waiting++;
    let again = 0;
    try { await avatar.completeTextures(); }
    catch (e) { console.warn("People keep their first textures:", e); again = 10_000; }      // still drawn, a little softer
    finally { this.waiting--; setTimeout(() => this.asked.delete(family), again); this.exchanged(); }
  }
  /** Everybody is drawn: fetch what would make them whole, a few files at a time, at low priority. */
  fetchAhead() {
    const line = (navigator as { connection?: Line }).connection, media = (q: string) => matchMedia(q).matches;
    if (!mayPrefetch(line, media("(pointer: coarse)"), media("(prefers-reduced-data: reduce)"))) return;
    if (this.idle) return; this.idle = true;
    const begin = () => {
      this.idle = false;
      const list = [...new Set(this.people().flatMap(p => p.avatar.family()?.topFiles() ?? []))].filter(u => !this.fetched.has(u));
      for (const u of list) this.fetched.add(u);
      if (!list.length) return;
      this.ahead = fetchAhead(list, () => 2, () => true, async url => { const r = await fetch(url, { priority: "low" } as RequestInit); if (!r.ok) throw new Error(url); return (await r.arrayBuffer()).byteLength; });
      this.ahead.more();
    };
    if ("requestIdleCallback" in window) requestIdleCallback(begin, { timeout: 3000 }); else setTimeout(begin, 300);
  }
  dispose() { this.ahead?.stop(); }
}
