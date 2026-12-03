// This chunk is requested only for an occupied station in 3D. The solver receives host-local frames and targets.
import type { WebGLRenderer } from "three";
import type { Pass } from "./shader-queue.ts";
import { Avatar } from "./person/avatar.ts";
import { Family, warmLoaders } from "./person/family.ts";
import { rigBinding, rigViewFromNodes } from "./person/rig-binding.ts";
import { chairBinding, type ChairAround } from "./person/chair-binding.ts";
import { section } from "./person/params.ts";
import type { RoomInstance, RoomPerson, RoomPoint, RoomRelease, StandPoints } from "../../shared/room.ts";
import { Stander, roomToPackage, packageToRoom } from "./person/standing.ts";
import { Box3, CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D, Vector3 } from "three";
import type { PlacedAsset } from "./room-assets-renderer.ts";
import { personPackageUrl, TRANSCODER } from "./room-person-prefetch.ts";

/** Garments in the room in the lighter recipe (materials.ts cloth): several people under the room's many lights; the sheen
 *  also drew streaks on the trousers under the ceiling lights (REVIEW-P2/P3). `?person_cloth=full` on a local installation
 *  draws the full recipe (measurements). */
const CLOTH_LITE = !(["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) && new URLSearchParams(location.search).get("person_cloth") === "full");
const timing = section("runtime"), CONTACT = section("standing").contact, LOOK = section("look");
const LIFE = section("operator"), RAD = Math.PI / 180;
/** A person not placed this long after its turn began is reported (room-view.ts syncPerson). */
export const PLACE_WATCHDOG_S: number = timing.place_watchdog;
/** The soft contact shadow under a standing person: a radial fade, made once per renderer (shared by every person). */
let blobTexture: CanvasTexture | null = null;
function contactShadow(): Mesh {
  if (!blobTexture) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(0,0,0,1)"); r.addColorStop(.45, "rgba(0,0,0,.6)"); r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    blobTexture = new CanvasTexture(c);
  }
  const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: blobTexture, transparent: true, opacity: CONTACT.shadow_opacity, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.y = .002; m.scale.set(CONTACT.shadow_size[0], CONTACT.shadow_size[1], 1);
  m.renderOrder = -1; m.name = "contact-shadow"; m.userData.notInIds = true; m.castShadow = false; m.receiveShadow = false;
  return m;
}
/** The person's decoders made and their workers started ahead of the first person (room-person-prefetch.ts). */
export function warmPersonLoaders(renderer: WebGLRenderer) { warmLoaders(renderer, TRANSCODER); }
/** The packages the people are drawn from, each held once (checks), and what nobody is drawn from given back at once (the view closes). */
export const peopleFamilies = (renderer: WebGLRenderer) => Family.list(renderer);
export const closeFamilies = (renderer: WebGLRenderer) => Family.close(renderer);

export class RoomAvatar {
  private avatar?: Avatar;
  private url = "";
  private appearance = "";
  /** The person was posed once since its figure was made (settle). */
  private settled = false;
  private retired = false;
  /** `build`: the room's queue (shader-queue.ts): settles when these can be drawn without a wait. */
  constructor(private renderer: WebGLRenderer, private build: (list: Pass[]) => Promise<void>) {}
  /** The sink pass's programs: a seated person is posed once they are there (drawn while they are missing, they hold the page). */
  private sink: Promise<void> = Promise.resolve();
  /** Everything this person is drawn with, its shadow and the one on the floor. */
  passes(): Pass[] { return [...this.avatar?.passes().drawn ?? [], ...(this.blob ? [{ object: this.blob, material: this.blob.material as MeshBasicMaterial }] : [])]; }

  /** The package and the body, wardrobe and tone of a person (loaded once per package; the rest only when changed). */
  private async dress(release: RoomRelease, person: RoomPerson, current: () => boolean): Promise<Avatar | null> {
    const state = person.state, url = personPackageUrl(release, person);
    if (url !== this.url || !this.avatar) {
      const next = new Avatar(this.renderer, TRANSCODER);
      next.clothLite = CLOTH_LITE;
      try { await next.loadPackage(url); }
      catch (err) { next.dispose(); throw err; }
      if (this.retired || !current()) { next.dispose(); return null; }
      this.avatar?.dispose(); this.avatar=next; this.url=url; this.appearance=""; this.stander=undefined; this.settled=false;
    }
    if (!current()) return null;
    const av = this.avatar;
    const appearance = JSON.stringify([state.body,state.glasses,state.headset,state.tone]);
    if (appearance !== this.appearance) {
      const controls = av.manifest.shape.controls as {id:string; default?:number}[];
      av.setShape(Object.fromEntries(controls.map(c => [c.id,state.body[c.id] ?? c.default ?? 0])));
      if (state.style === "dressed") {
        if (av.tone !== state.tone) await av.setTone(state.tone);
        const wear = Object.fromEntries(["glasses","headset"].flatMap(key => {
          const slot = av.slots.find(s=>s.id===key);
          return slot ? [[key,state[key as "glasses"|"headset"] ? slot.default : null]] : [];
        }));
        await av.wear(wear);
      }
      this.appearance=appearance; this.stander=undefined;
      // asked for now, while the person is posed
      const list = av.passes(); this.sink = this.build(person.stand ? [] : list.sink); void this.build(list.drawn);
    }
    return current() ? av : null;
  }
  /** A dressed person's first seated pose is solved twice. The solver's finger clamp (operator.ts clampFingers) goes on from where the last
   *  solve left it, so every further solve opens a resting hand's little finger a little more. Until 2026-12-02 the exchange of the
   *  textures posed everybody a second time, and that is the hand the designer passed and the reference pictures show (the supervisor's:
   *  7 degrees at the last two joints). Not for the clay figure, whose package has no whole textures to wait for. */
  private settle(av: Avatar) { if (!this.settled && av.family.tops.size) av.update(0); this.settled = true; }
  private stander?: { key: string; solver: Stander };
  private solver(av: Avatar) {
    const key = av.restKey();
    if (this.stander?.key !== key) this.stander = { key, solver: new Stander(av.restSkeleton(), av.manifest, av.measures) };
    return this.stander.solver;
  }
  /** A person standing on the room floor (person.stand), its look and pointing targets given as room points: the standing
   *  solver's dof pose (standing.ts, the same the server measures), the eyes on the look target. `parent` is the room's
   *  people group (three's frame: x east, y up, z south). */
  async stand(parent: Object3D, release: RoomRelease, person: RoomPerson, points: StandPoints, current: () => boolean) {
    const st = person.stand!, av = await this.dress(release, person, current);
    if (!av) return;
    this.hold();
    av.binding = null; av.state("operator").on = false;
    if (av.mode === "clip") await av.setClip(null);
    if (!current()) return;
    av.state("eyes").time = timing.eye_still_time; av.state("eyes").seed = timing.eye_seed;
    const local = (p?: RoomPoint) => p ? roomToPackage(p, st) : null;
    const r = this.solver(av).solve({ look: local(points.look), point: { l: local(points.left), r: local(points.right) } });
    av.setPose(r.dofs); this.base = { ...av.dofValues }; av.gaze = r.gaze;
    av.holder.position.set(st.x, 0, -st.y);
    av.holder.rotation.set(0, Math.PI / 2 + st.heading * Math.PI / 180, 0);
    av.holder.userData.roomPerson = person.id; delete av.holder.userData.roomOperator;
    if (!this.blob) { this.blob = contactShadow(); }
    if (this.blob.parent !== av.holder) av.holder.add(this.blob);
    this.blob.visible = true;
    if (av.holder.parent !== parent) parent.add(av.holder);
    av.holder.visible = true;
    av.holder.updateWorldMatrix(true, true);
    av.update(0);
    this.eyes = packageToRoom(this.solver(av).solve({}).eyes.mid, st);
    this.report = r.report;
  }
  private blob?: Mesh;
  /** The person's own soft key (REVIEW-11 [look]): a share of the room's key light, seen by the person's materials only. In
   *  the room's lighting view, [standing.contact] dim_key of its daylight strength. */
  /** `shadow`: the room key's shadow frustum (half its width and its depth, metres), which the person's soft-shadow filter
   *  works in (shaders.ts labShadowDir; before 2026-11-29 the room left them at 1 m: a 4 cm bias, discs ten times too wide). */
  setKey(colour: Color, intensity: number, dimmed: boolean, shadow?: { half: number; range: number }) {
    const av = this.avatar; if (!av) return;
    av.U.personKey.value.copy(colour).multiplyScalar(intensity * LOOK.key_share * (dimmed ? CONTACT.dim_key : 1)); av.U.personLook.value = 1;
    av.U.personWarm.value = dimmed ? CONTACT.lamps_desaturate : 0;      // the skin under the warm lamps of the lighting view
    av.U.personScatter.value = dimmed ? CONTACT.lamps_scatter : 1;
    if (shadow) { av.U.personShadowHalf.value = shadow.half; av.U.personShadowRange.value = shadow.range; }
  }
  /** The key's frustum the person's soft-shadow filter works in (checks). */
  shadowUniforms() { const U = this.avatar?.U; return U ? { half: U.personShadowHalf.value, range: U.personShadowRange.value } : null; }
  /** In the room's lighting view the garments' fold detail is flattened to [standing.contact] lamps_folds (under the overhead
   *  spot lights at a grazing angle the folds read as stripes across the trousers: REVIEW-P4); called before every render,
   *  so a material rebuilt since (whole textures, a tone) gets it too. */
  lampLook(dimmed: boolean) {
    const av = this.avatar; if (!av) return;
    const k = dimmed ? CONTACT.lamps_folds : 1;
    for (const me of av.meshes) {
      if (me.userData.cls !== "cloth") continue;
      const m = me.material as any; if (!m?.normalScale) continue;
      const base = m.userData.baseNormalScale ??= m.normalScale.clone();
      if (m.normalScale.x !== base.x * k) m.normalScale.copy(base).multiplyScalar(k);
    }
  }
  /** The person's eyes in the room in its pose without aims (a target for another person's look), once posed. */
  eyes: RoomPoint | null = null;
  report: unknown = null;

  async seat(station: PlacedAsset, instance: RoomInstance, person: RoomPerson, current: () => boolean) {
    const av = await this.dress(station.release, person, current);
    await this.sink;
    if (!av || !current()) return;
    this.hold(); this.base = null;
    const state = person.state;
    av.gaze = null; delete av.holder.userData.roomPerson; if (this.blob) this.blob.visible = false;
    const op = av.state("operator");
    av.state("eyes").time=timing.eye_still_time;
    av.state("eyes").seed=timing.eye_seed;
    if (state.posture !== "operating") {
      const packet=av.manifest.packet?.poses?.[state.posture];
      av.binding=null; op.on=false;
      if (packet?.clip) await av.setClip(packet.clip,packet.time??0);
      else { av.setPose(packet?.dofs??state.posture); this.base = { ...av.dofValues }; }
      if (!current()) return;
      // A library posture is a floor-level preview beside its host. Only the operating solver binds to the seat.
      const a=station.release.anchor;
      av.holder.position.set(a[0],a[2],-(a[1]+station.release.footprint.min[1]-.45));
      av.holder.rotation.set(0,Math.PI/2,0);
      av.holder.userData.roomOperator=instance.id;
      station.modelFrame.add(av.holder); av.holder.visible=true;av.update(0);
      station.holder.updateWorldMatrix(true,true);
      this.eyes=null;
      return;
    }
    if (av.mode==="clip") await av.setClip(null);
    op.time=timing.still_time; op.on=true;
    if (av.holder.parent!==station.modelFrame) station.modelFrame.add(av.holder);
    av.holder.visible=true;
    this.bindPose(av,station,instance,person); this.settle(av);
    const e=av.anchor("eye_midpoint");
    this.eyes=e ? [e.x,-e.z,e.y] as RoomPoint : null;
  }
  /** A person seated in a plain chair (person.sit): the chair binding (person/chair-binding.ts, the same the server
   *  measures) with the scene around the chair resolved by the room view (shared/room-sit.ts). `release`: the release whose
   *  person package draws the person. */
  async sit(chair: PlacedAsset, instance: RoomInstance, person: RoomPerson, release: RoomRelease, around: ChairAround, current: () => boolean) {
    const av = await this.dress(release, person, current);
    await this.sink;
    if (!av || !current()) return;
    this.hold(); this.base = null;
    av.gaze = null; delete av.holder.userData.roomPerson; if (this.blob) this.blob.visible = false;
    const op = av.state("operator");
    av.state("eyes").time = timing.eye_still_time; av.state("eyes").seed = timing.eye_seed;
    if (av.mode === "clip") await av.setClip(null);
    if (!current()) return;
    op.time = timing.still_time; op.on = true;
    if (av.holder.parent !== chair.modelFrame) chair.modelFrame.add(av.holder);
    av.holder.visible = true;
    this.bindChair(av, chair, instance, around); this.settle(av);
    const e = av.anchor("eye_midpoint");
    this.eyes = e ? [e.x, -e.z, e.y] as RoomPoint : null;
  }
  /** The same while a joint of the chair is being dragged (its swivel, height or recline); `dragged`: a step of the drag
   *  (false: the drag rests, or is over and the joint is back as saved). */
  previewSit(chair: PlacedAsset, instance: RoomInstance, around: ChairAround, dragged = false) {
    const av = this.avatar;
    if (av?.binding && av.holder.parent === chair.modelFrame) { this.hold(); this.keepingSink(av, dragged, () => this.bindChair(av, chair, instance, around)); }
  }
  /** A step of a drag keeps the map of how deep the body sinks into the seat (contact.ts): drawing it again makes the page wait
   *  for the graphics chip (78 to 114 ms a step, measured 2026-12-02). Every other pose draws it again, also the one a drag gets
   *  when it rests (room-view.ts poseAtRest). */
  private keepingSink(av: Avatar, keep: boolean, pose: () => void) {
    av.contact.keepSink = keep;
    try { pose(); } finally { av.contact.keepSink = false; }
  }
  private bindChair(av: Avatar, chair: PlacedAsset, instance: RoomInstance, around: ChairAround) {
    const op = av.state("operator");
    if (!op._op || op._key !== av.restKey()) av.update(0);
    const binding = chairBinding({ op: op._op, manifest: av.manifest, measures: av.measures, controls: av.shape, weights: av.weights }, rigViewFromNodes(chair.asset.manifest, chair.asset.nodes, instance.pose), around);
    av.binding = binding; this.report = binding.report;
    const [x, y, z] = binding.place.origin;
    av.holder.position.set(x, z, -y);
    av.holder.rotation.set(0, Math.PI / 2 + binding.place.yawDeg * Math.PI / 180, 0);
    av.holder.userData.roomOperator = instance.id;
    chair.holder.updateWorldMatrix(true, true);
    av.update(0);
    if (av.state("operator")._bound !== av.binding) av.update(0);
  }
  previewPose(station:PlacedAsset,instance:RoomInstance,person:RoomPerson,dragged=false) {
    const av=this.avatar;
    if (av?.binding && av.holder.parent===station.modelFrame && person.state.posture==="operating") {
      this.hold(); this.keepingSink(av,dragged,()=>this.bindPose(av,station,instance,person));
    }
  }
  private bindPose(av:Avatar,station:PlacedAsset,instance:RoomInstance,person:RoomPerson) {
    const op=av.state("operator");
    if (!op._op || op._key !== av.restKey()) av.update(0);
    const rig = rigViewFromNodes(station.asset.manifest,station.asset.nodes,instance.pose);
    const binding = rigBinding({ op:op._op, manifest:av.manifest, measures:av.measures, controls:av.shape, weights:av.weights },rig,person.state.aims);
    av.binding=binding;
    const [x,y,z] = binding.place.origin;
    av.holder.position.set(x,z,-y);
    av.holder.rotation.set(0,Math.PI/2+binding.place.yawDeg*Math.PI/180,0);
    av.holder.userData.roomOperator=instance.id;
    station.holder.updateWorldMatrix(true,true);
    av.update(0);
    if (av.state("operator")._bound !== av.binding) av.update(0);
  }
  // ---- live motion (room-people-motion.ts): breathing, weight shifts, blinks and eye movement about the pose above. The
  // body and the eyes run on clocks of their own: a chest moves slowly, a blink lasts a third of a second.
  /** Moving now; false: the pose as the scene has it (what stills, checks and the server's measures show). */
  moving = false;
  /** The dof values of a person posed without the seated solver (standing, a library posture); null: solver or clip. */
  private base: Record<string, number> | null = null;
  private clock = 0;
  /** The eyes as last drawn: yaw, pitch and lid per eye (degrees). */
  private drawn: number[] = [];
  /** Back to the still pose's times and seed (before every pose, so a pose is always the same one). */
  private hold() {
    const av = this.avatar; if (!av || !this.moving) return;
    const op = av.state("operator"), eyes = av.state("eyes");
    this.moving = av.contact.keepSink = false;
    op.time = timing.still_time; eyes.time = timing.eye_still_time; eyes.seed = timing.eye_seed;
    eyes.restart = (eyes.restart ?? 0) + 1; eyes.mode = undefined; eyes.fixational = false;
    if (this.base && av.mode === "pose") Object.assign(av.dofValues, this.base);
  }
  /** Stand or sit still again, as posed. */
  rest() { if (this.moving && this.avatar) { this.hold(); this.avatar.update(0); } }
  /** Start moving from the pose: each person at its own point of the breath and with its own eyes (`id` decides both). */
  private start(id: string) {
    const av = this.avatar!, op = av.state("operator"), eyes = av.state("eyes");
    let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    this.moving = av.contact.keepSink = true; this.clock = h % 60000 / 1000; this.drawn = [];
    op.time = undefined; if (op.on && op._op) op._op.time = this.clock;
    eyes.time = undefined; eyes.seed = 2 + h % 100000;
    // eyes on a named target stay on it, with the small movements of looking at something; the others look about their screen
    eyes.fixational = !!eyes.aim; eyes.mode = eyes.aim ? "portrait" : undefined;
  }
  /** Advance the body by `dt` seconds: the seated solver's own breathing and weight shifts; the same breath on the chest of a
   *  person posed without it, the head kept level. A library posture from a clip stays as it is. */
  moveBody(id: string, dt: number) {
    const av = this.avatar; if (!av) return;
    if (!this.moving) this.start(id);
    if (av.mode === "clip") return;
    if (this.base && !av.state("operator").on) {
      const T = LIFE.trunk, v = av.dofValues, b = this.base, breath = Math.sin((this.clock += dt) * 2 * Math.PI * LIFE.idle.breath_hz);
      const add = (dof: string, deg: number) => { if (dof in b) v[dof] = b[dof]! + deg; };
      let chest = 0;
      (T.spine_breath_share as number[]).forEach((share, k) => { const deg = T.breath_deg * breath * share; chest += deg; add(`spine_0${k + 1}.flex`, -deg); });
      (LIFE.head.neck_share as number[]).forEach((share, k) => add(["neck_01", "neck_02", "head"][k] + ".flex", chest * share));
      for (const s of ["l", "r"]) add(`clavicle_${s}.elev`, T.clavicle_breath_deg * breath);
    }
    av.update(dt, 0);
  }
  /** Advance the eyes and lids alone by `dt` seconds. */
  moveEyes(id: string, dt: number) {
    const av = this.avatar; if (!av) return;
    if (!this.moving) this.start(id);
    av.late(dt);
  }
  /** In the middle of a blink. */
  get blinking() { return (this.avatar?.state("eyes").report?.blink ?? 0) > 0; }
  private eyesNow(): number[] { return Object.values((this.avatar?.state("eyes").report?.eyes ?? {}) as Record<string, { yaw: number; pitch: number; lidUpper: number }>).flatMap(e => [e.yaw, e.pitch, e.lidUpper]); }
  /** How far the eyes or lids have turned since they were last drawn, as metres on the eye's surface. */
  eyesMoved(): number { const now = this.eyesNow(); return Math.max(0, ...now.map((x, i) => Math.abs(x - (this.drawn[i] ?? Infinity)))) * RAD * timing.room_eye_radius; }
  /** The eyes as they are now will be drawn. */
  eyesDrawn() { this.drawn = this.eyesNow(); }
  /** The person's box in three's world frame with room for the skin, hair and cap about its joints. */
  box(): Box3 | null { return this.avatar?.bones.size ? this.avatar.bounds().expandByScalar(timing.room_pad[1]) : null; }
  /** Spheres about the joints that live motion moves (all but the legs), three's world frame: what is drawn again for it. */
  movingParts(): { at: Vector3; radius: number }[] {
    const out: { at: Vector3; radius: number }[] = [];
    for (const [name, b] of this.avatar?.bones ?? []) if (!/^(root|thigh|calf|foot|ball)/.test(name))
      out.push({ at: new Vector3().setFromMatrixPosition(b.matrixWorld), radius: timing.room_pad[/^(neck|head)/.test(name) ? 1 : 0] });
    return out;
  }
  /** The point between the eyes. */
  eyePoint(): Vector3 | null { return this.avatar?.anchor("eye_midpoint") ?? null; }
  /** Checks and measurements (local installations only): the drawn skin's points in three's world frame, the lowest sole
   *  point above the package's floor (metres), and the eyes as drawn. */
  probe() {
    const av=this.avatar; if (!av) return null;
    const meshes=av.meshes.filter(m=>m.visible);
    return { skin: meshes.map(m=>av.skinnedPositions(m)), names: meshes.map(m=>m.name), sole: av.soleLow(), eyes: av.anchor("eye_midpoint")?.toArray() ?? null, report: this.report };
  }
  /** The drawn skin in a few numbers, per mesh: how many points, their sum and a check sum of every coordinate (to 0.01 mm), in the
   *  package's frame. Two people drawn alike have the same ones (checks). */
  skin(): Record<string, [number, number]> {
    const av = this.avatar, out: Record<string, [number, number]> = {}; if (!av) return out;
    const inv = av.root.matrixWorld.clone().invert(), v = new Vector3();
    for (const m of av.meshes) if (m.visible) {
      const P = av.skinnedPositions(m); let h = 2166136261;
      for (let i = 0; i < P.length; i += 3) { v.set(P[i]!, P[i + 1]!, P[i + 2]!).applyMatrix4(inv); for (const c of [v.x, v.y, v.z]) h = Math.imul(h ^ Math.round(c * 1e5), 16777619) >>> 0; }
      out[m.name] = [P.length / 3, h];
    }
    return out;
  }
  /** The eyes and lids now and as last drawn (degrees), and the chest, head and left hand joints in three's world frame, as posed now (checks). */
  pose() {
    const av=this.avatar, at=(n:string)=>{ const b=av?.bones.get(n); return b ? [12,13,14].map(i=>b.matrixWorld.elements[i]!) : null; };
    return { moving: this.moving, eyes: this.eyesNow(), drawn: this.drawn, blink: av?.state("eyes").report?.blink ?? null, chest: at("spine_05"), head: at("head"), hand: at("hand_l"), foot: at("foot_l") };
  }
  show(visible:boolean) { if(this.avatar)this.avatar.holder.visible=visible; }
  /** Whether every texture is whole (a package in two parts is drawn first from its smaller levels: asset contract 14.6). */
  get complete() { return !this.avatar || this.avatar.complete; }
  /** The whole textures in place of the first parts, for everybody of the package; resolves when they are drawn from. */
  completeTextures() { return this.avatar ? this.avatar.completeTextures() : Promise.resolve(); }
  /** The package the person is drawn from, shared with others (person/family.ts). */
  family() { return this.avatar?.family ?? null; }
  /** The figure's root in the scene (null before it has loaded). */
  object() { return this.avatar?.holder ?? null; }
  hide() { if (this.avatar) this.avatar.holder.visible=false; }
  dispose() { this.retired=true; this.avatar?.dispose(); this.avatar=undefined; }
}
