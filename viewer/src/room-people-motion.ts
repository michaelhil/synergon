// The people of a scene move as people at rest do: they breathe, shift their weight a little, blink and look about. Until
// 2026-12-02 only the single station's viewer (person/index.ts) did this; the room posed each person once and drew it still.
//
// The room is far heavier to draw than one station, so nothing here redraws the whole view:
//   who      people drawn larger than room_metre_px; the others hold the still pose (its movement would be under a pixel)
//   body     as often as keeps a step under room_step_px (3 to 12 times a second), only the part of the view these people cover
//   eyes     room_eyes_hz times a second between two body steps, only the eyes' part, only once they moved visibly
//   cost     one render at a time; a slow graphics chip makes the body's steps rarer, a hopeless one (software) holds people still
// No frames are asked for while nobody is near enough, in the plan, in a hidden page, or while a part is dragged (a dragged
// joint re-poses its person). People who asked their system for less motion get still people; `?person_idle=0` as well.
// Numbers: runtime-person.toml [runtime] room_*.
import { Vector3, type Box3, type Object3D } from "three";
import { section } from "./person/params.ts";
import type { RoomAvatar } from "./room-person-renderer.ts";
import type { RoomOrbit } from "./room-orbit-renderer.ts";

const RT = section("runtime");
type Rect = [number, number, number, number];
/** A person now drawn in the room. */
export interface Shown { id: string; avatar: RoomAvatar }
interface Near extends Shown { scale: number; rect: Rect }

const union = (a: Rect | null, b: Rect): Rect => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b;
const drawn = (o: Object3D | null) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return !!o; };

export class PeopleMotion {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastEyes = 0; private lastBody = 0; private lastShadows = 0; private slow = 0; private stillUntil = 0;
  private asked = false; private share = 0;
  private readonly less = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly off = new URLSearchParams(location.search).get("person_idle") === "0";
  /** Renders asked for, by kind (checks and measurements). */
  readonly counts = { body: 0, eyes: 0, shadows: 0, paused: 0 };
  /** `people`: who is drawn now; `held`: the poses are being changed by hand (a joint dragged or a slider held). */
  constructor(private orbit: RoomOrbit, private people: () => Shown[], private held: () => boolean) {
    orbit.outside = rect => this.outside(rect);
    if (!this.off) this.again(0);
  }
  dispose() { clearTimeout(this.timer); this.orbit.outside = undefined; }
  /** How people are moved now (checks). */
  state() { return { off: this.off || this.less.matches, moving: this.people().filter(p => p.avatar.moving).map(p => p.id), cost: this.orbit.peopleCost, share: this.share, ...this.counts }; }

  private again(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(this.tick, ms); }
  /** A world point in CSS px from the top left of the view; null behind the camera. */
  private place(v: Vector3): [number, number] | null {
    const [w, h] = this.orbit.size(), p = v.clone().project(this.orbit.currentCamera());
    return p.z > -1 && p.z < 1 ? [(p.x + 1) * w / 2, (1 - p.y) * h / 2] : null;
  }
  /** CSS pixels a metre at a point, across the view. */
  private scale(v: Vector3) {
    const right = new Vector3().setFromMatrixColumn(this.orbit.currentCamera().matrixWorld, 0).normalize(), a = this.place(v), b = this.place(v.clone().add(right.multiplyScalar(.1)));
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) * 10 : 0;
  }
  /** The part of the view a box covers; the whole view when it reaches behind the camera; null when it is out of sight. */
  private cover(b: Box3): Rect | null {
    const [w, h] = this.orbit.size(); let r: Rect | null = null, behind = 0;
    for (let i = 0; i < 8; i++) {
      const p = this.place(new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
      if (p) r = union(r, [p[0], p[1], p[0], p[1]]); else behind++;
    }
    if (!r) return null;
    if (behind) return [0, 0, w, h];
    return r[2] <= 0 || r[3] <= 0 || r[0] >= w || r[1] >= h ? null : [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(w, r[2]), Math.min(h, r[3])];
  }
  private outside([x0, y0, x1, y1]: Rect): Object3D[] {
    const out: Object3D[] = [];
    for (const { avatar } of this.people()) {
      const o = avatar.object(), b = avatar.box(); if (!o || !b) continue;
      const r = this.cover(b);
      if (!r || r[2] < x0 || r[3] < y0 || r[0] > x1 || r[1] > y1) out.push(o);
    }
    return out;
  }
  private near(p: Shown): Near | null {
    if (!drawn(p.avatar.object())) return null;
    const b = p.avatar.box(); if (!b || !this.cover(b)) return null;
    const scale = this.scale(b.getCenter(new Vector3())); if (scale < RT.room_metre_px) return null;
    const [w, h] = this.orbit.size(); let rect: Rect | null = null;
    for (const { at, radius } of p.avatar.movingParts()) { const c = this.place(at), r = radius * this.scale(at); if (!c) return { ...p, scale, rect: [0, 0, w, h] }; rect = union(rect, [c[0] - r, c[1] - r, c[0] + r, c[1] + r]); }
    return rect && rect[2] > 0 && rect[3] > 0 && rect[0] < w && rect[1] < h ? { ...p, scale, rect } : null;
  }
  /** These people back in the still pose, and that drawn. */
  private rest(list: Shown[]) {
    let any = false;
    for (const p of list) if (p.avatar.moving) { p.avatar.rest(); any = true; }
    if (any) this.orbit.invalidate();
  }

  private tick = () => {
    const now = performance.now(), wait = RT.room_wait_ms;
    if (document.hidden || !this.orbit.calm || this.held()) { this.lastEyes = this.lastBody = 0; return this.again(wait); }
    const all = this.people();
    if (this.less.matches || now < this.stillUntil) { this.rest(all); return this.again(wait); }
    const step = (last: number, most: number) => last ? Math.min((now - last) / 1000, most) : 0;
    const eyes = step(this.lastEyes, RT.max_dt) || 1e-3; this.lastEyes = now;
    // a moving camera draws every frame by itself and needs the graphics chip: the bodies wait, only a blink is finished
    if (this.orbit.cameraMoving) {
      for (const p of all) if (p.avatar.moving && p.avatar.blinking) p.avatar.moveEyes(p.id, eyes);
      this.lastBody = now; return this.again(1000 / RT.room_eyes_hz);
    }
    const near: Near[] = [], far: Shown[] = [];
    for (const p of all) { const n = this.near(p); if (n) near.push(n); else far.push(p); }
    this.rest(far);
    if (!near.length) { this.lastEyes = this.lastBody = 0; return this.again(wait); }

    // the render asked for last: how long it took, and whether this machine can do this at all
    const cost = this.orbit.peopleCost;
    if (this.asked && cost !== null) {
      this.asked = false; this.slow = cost > RT.room_slow_ms ? this.slow + 1 : 0;
      if (this.slow >= 3) { this.slow = 0; this.counts.paused++; this.stillUntil = now + RT.room_slow_s * 1000; return this.again(0); }
    }
    const free = cost !== null, [least, most] = RT.room_body_hz as [number, number];
    const wanted = Math.min(most, Math.max(...near.map(p => p.scale)) * RT.room_speed / RT.room_step_px);
    const between = Math.max(1000 / wanted, Math.min(1000 / least, (cost ?? 0) / RT.room_gpu_share));
    const body = free && now - this.lastBody >= between - 4;
    const dt = step(this.lastBody, RT.room_max_step);
    let rect: Rect | null = null;
    for (const p of near) {
      if (body) { p.avatar.moveBody(p.id, dt); rect = union(rect, p.rect); }
      p.avatar.moveEyes(p.id, eyes);
    }
    if (body) this.lastBody = now;
    const redraw = body ? near : free ? near.filter(p => p.avatar.eyesMoved() * p.scale > RT.room_step_px) : [];
    if (!body) for (const p of redraw) {
      const e = p.avatar.eyePoint(), c = e && this.place(e), r = RT.room_eye_box * p.scale;
      const [w, h] = this.orbit.size();
      if (c && c[0] > -r && c[1] > -r && c[0] < w + r && c[1] < h + r) rect = union(rect, [c[0] - r, c[1] - r, c[0] + r, c[1] + r]);
      else p.avatar.eyesDrawn();      // eyes out of the view
    }
    if (rect) {
      const shadows = body && now - this.lastShadows >= 1000 / RT.room_shadow_hz;
      if (shadows) { this.lastShadows = now; this.counts.shadows++; }
      for (const p of redraw) p.avatar.eyesDrawn();
      this.counts[body ? "body" : "eyes"]++;
      this.asked = true;
      if (body) { const [w, h] = this.orbit.size(); this.share = (Math.min(w, rect[2]) - Math.max(0, rect[0])) * (Math.min(h, rect[3]) - Math.max(0, rect[1])) / (w * h); }
      this.orbit.invalidatePeople(rect, shadows);
    }
    this.again(Math.max(4, 1000 / RT.room_eyes_hz - (performance.now() - now)));
  };
}
