// This chunk is requested only for an occupied station in 3D. The solver receives host-local frames and targets.
import type { WebGLRenderer } from "three";
import { Avatar, warmLoaders } from "./person/avatar.ts";
import { rigBinding, rigViewFromNodes } from "./person/rig-binding.ts";
import { chairBinding, type ChairAround } from "./person/chair-binding.ts";
import { section } from "./person/params.ts";
import type { RoomInstance, RoomPerson, RoomPoint, RoomRelease, StandPoints } from "../../shared/room.ts";
import { Stander, roomToPackage, packageToRoom } from "./person/standing.ts";
import { CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, type Object3D, type Scene } from "three";
import type { PlacedAsset } from "./room-assets-renderer.ts";
import { personPackageUrl, TRANSCODER } from "./room-person-prefetch.ts";

/** Garments in the room in the lighter recipe (materials.ts cloth): several people under the room's many lights; the sheen
 *  also drew streaks on the trousers under the ceiling lights (REVIEW-P2/P3). `?person_cloth=full` on a local installation
 *  draws the full recipe (measurements). */
const CLOTH_LITE = !(["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) && new URLSearchParams(location.search).get("person_cloth") === "full");
const timing = section("runtime"), CONTACT = section("standing").contact, LOOK = section("look");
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

export class RoomAvatar {
  private avatar?: Avatar;
  private url = "";
  private appearance = "";
  private retired = false;
  constructor(private renderer: WebGLRenderer) {}

  /** The package and the body, wardrobe and tone of a person (loaded once per package; the rest only when changed). */
  private async dress(release: RoomRelease, person: RoomPerson, current: () => boolean): Promise<Avatar | null> {
    const state = person.state, url = personPackageUrl(release, person);
    if (url !== this.url || !this.avatar) {
      const next = new Avatar(this.renderer, TRANSCODER);
      next.clothLite = CLOTH_LITE;
      try { await next.loadPackage(url); }
      catch (err) { if (next.root) next.dispose(); throw err; }
      if (this.retired || !current()) { next.dispose(); return null; }
      this.avatar?.dispose(); this.avatar=next; this.url=url; this.appearance=""; this.stander=undefined;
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
    }
    return current() ? av : null;
  }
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
    av.binding = null; av.state("operator").on = false;
    if (av.mode === "clip") await av.setClip(null);
    if (!current()) return;
    av.state("eyes").time = timing.eye_still_time; av.state("eyes").seed = timing.eye_seed;
    const local = (p?: RoomPoint) => p ? roomToPackage(p, st) : null;
    const r = this.solver(av).solve({ look: local(points.look), point: { l: local(points.left), r: local(points.right) } });
    av.setPose(r.dofs); av.gaze = r.gaze;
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
    if (!av) return;
    const state = person.state;
    av.gaze = null; delete av.holder.userData.roomPerson; if (this.blob) this.blob.visible = false;
    const op = av.state("operator");
    av.state("eyes").time=timing.eye_still_time;
    av.state("eyes").seed=timing.eye_seed;
    if (state.posture !== "operating") {
      const packet=av.manifest.packet?.poses?.[state.posture];
      av.binding=null; op.on=false;
      if (packet?.clip) await av.setClip(packet.clip,packet.time??0);
      else av.setPose(packet?.dofs??state.posture);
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
    this.bindPose(av,station,instance,person);
    const e=av.anchor("eye_midpoint");
    this.eyes=e ? [e.x,-e.z,e.y] as RoomPoint : null;
  }
  /** A person seated in a plain chair (person.sit): the chair binding (person/chair-binding.ts, the same the server
   *  measures) with the scene around the chair resolved by the room view (shared/room-sit.ts). `release`: the release whose
   *  person package draws the person. */
  async sit(chair: PlacedAsset, instance: RoomInstance, person: RoomPerson, release: RoomRelease, around: ChairAround, current: () => boolean) {
    const av = await this.dress(release, person, current);
    if (!av) return;
    av.gaze = null; delete av.holder.userData.roomPerson; if (this.blob) this.blob.visible = false;
    const op = av.state("operator");
    av.state("eyes").time = timing.eye_still_time; av.state("eyes").seed = timing.eye_seed;
    if (av.mode === "clip") await av.setClip(null);
    if (!current()) return;
    op.time = timing.still_time; op.on = true;
    if (av.holder.parent !== chair.modelFrame) chair.modelFrame.add(av.holder);
    av.holder.visible = true;
    this.bindChair(av, chair, instance, around);
    const e = av.anchor("eye_midpoint");
    this.eyes = e ? [e.x, -e.z, e.y] as RoomPoint : null;
  }
  /** The same while a joint of the chair is being dragged (its swivel, height or recline). */
  previewSit(chair: PlacedAsset, instance: RoomInstance, around: ChairAround) {
    const av = this.avatar;
    if (av?.binding && av.holder.parent === chair.modelFrame) this.bindChair(av, chair, instance, around);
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
  previewPose(station:PlacedAsset,instance:RoomInstance,person:RoomPerson) {
    const av=this.avatar;
    if (av?.binding && av.holder.parent===station.modelFrame && person.state.posture==="operating")
      this.bindPose(av,station,instance,person);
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
  /** Checks and measurements (local installations only): the drawn skin's points in three's world frame, the lowest sole
   *  point above the package's floor (metres), and the eyes as drawn. */
  probe() {
    const av=this.avatar; if (!av) return null;
    const meshes=av.meshes.filter(m=>m.visible);
    return { skin: meshes.map(m=>av.skinnedPositions(m)), names: meshes.map(m=>m.name), sole: av.soleLow(), eyes: av.anchor("eye_midpoint")?.toArray() ?? null, report: this.report };
  }
  show(visible:boolean) { if(this.avatar)this.avatar.holder.visible=visible; }
  /** Whether every texture is whole (a package in two parts is drawn first from its smaller levels: asset contract 14.6). */
  get complete() { return !!this.avatar?.complete; }
  /** The whole textures in place of the first parts; resolves when they are drawn from (at once for a whole package). */
  completeTextures() { return this.avatar ? this.avatar.completeTextures() : Promise.resolve(); }
  /** The figure's root in the scene (null before it has loaded). */
  object() { return this.avatar?.holder ?? null; }
  /** The person's shadow-map and sink-pass shaders, built in the background for `scene`'s lights (RoomOrbit.prepare). */
  prewarm(scene: Scene): Promise<unknown> { return this.avatar?.prewarm(scene) ?? Promise.resolve(); }
  hide() { if (this.avatar) this.avatar.holder.visible=false; }
  dispose() { this.retired=true; this.avatar?.dispose(); this.avatar=undefined; }
}
