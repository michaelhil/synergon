import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PERSON_SELECTION, effectiveLighting } from "../../shared/room.ts";
import { cctColour } from "../../shared/light-colour.ts";
import { LIGHTING } from "./room-lighting-params.ts";
import { LightTable } from "./light-table.ts";
import { ShaderQueue, Turn, type Pass } from "./shader-queue.ts";
import { leanShadows } from "./shadow-target.ts";
import { pictureCounts, refillPictures, whenPicturesBack } from "./lean-pictures.ts";
import { aloneVerdict, cover, EVERYWHERE, extentOf, hazardOf, projectPoints, rowsOf, type Extent, type Other, type Rect, type Seen } from "./picture-render.ts";
/** Brightness of one ceiling light (visual; scaled so that the room reads alike for any grid and spread). */
const CEILING_CANDELA = LIGHTING.ceiling.candela;
/** The room's own light in daylight and in the lighting view (where it is dimmed so that the scene's lights show). */
const DAY = LIGHTING.daylight, LIT = LIGHTING.lighting_view;
/** The most real light sources a ceiling grid uses; a denser grid is approximated (see buildCeiling). */
const MAX_CEILING_LIGHTS = 12;
import { insideRoom, openingSpan, outlineOutside, roomChords, roomWalls, wallRuns, type RoomWall } from "../../shared/room-shape.ts";
import { DOUBLE_DOOR } from "./room-plan-renderer.ts";
import { roomPoint, type RoomDimensions, type RoomPoint, type RoomRelease } from "../../shared/room.ts";
import type { CameraPreset, OrbitCamera, RoomViewLink } from "./room-camera-state.ts";
import type { Drawing, RoomViewCallbacks } from "./room-plan-renderer.ts";
import { roomDirectGrab } from "./room-direct-grab.ts";
import { CablingMeshes } from "./room-cabling-3d.ts";
import { CABLING, shownRelease } from "./room-cabling.ts";
import type { PadInput } from "./gamepad.ts";

const world = ([x,y,z]: RoomPoint) => new THREE.Vector3(x,z,-y);
const IDENTITY = new THREE.Matrix4();

/** One material per line colour, kept as long as the page: a line used to bring a material of its own, and with it a shader
 *  that was built, waited for and dropped again on every drawing while something was selected (about 17 ms each, 2026-12-02). */
const LINES = new Map<number, THREE.LineBasicMaterial>();
function line(points: THREE.Vector3[], color: number) {
  let material = LINES.get(color);
  if (!material) { LINES.set(color, material = new THREE.LineBasicMaterial({ color })); material.userData.kept = true; }
  const g = new THREE.BufferGeometry().setFromPoints(points);
  // the first look draws everything with one program, and a line without normals would be another (first-look.ts)
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(3 * points.length), 3));
  return new THREE.Line(g, material);
}
function clearObjects(parent: THREE.Group) {
  parent.traverse(o => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.userData.kept) m.dispose();
    }
  });
  parent.clear();
}
/** What a drawing of the view follows from (room-view.ts paint). `scene`: anything; the shadow maps are redrawn. `look`: only
 *  how things are shown (selection, measurement, the viewing check, colours, cables): nothing that casts a shadow moved, so the
 *  maps stay, which is two thirds of a whole drawing's draw calls. `drag`: a step of something being dragged. */
export type Change = "scene" | "look" | "drag";
/** How the camera frames a drawing in the room (frameBox). */
export interface FrameView {
  /** a horizontal room direction the drawing runs along (from a target toward a seat), and from where it is looked at */
  along: RoomPoint; from: "side" | "behind" | "above";
  /** the points that should not be covered by another object; the objects that hold the drawing and do not count */
  see: RoomPoint[]; own: string[];
  /** half the width a standing person is taken to have, as a column about the middle of its box (metres) */
  standing: number;
}
/** A drawing of its own in the room, made by a module that is loaded only when it is wanted (the viewing check's
 *  geometry, room-assess-3d.ts). Its materials are unlit and fixed, so its shaders are built once, in the background. */
export interface OrbitLayer {
  /** in the room's scene while the layer is attached */
  readonly group: THREE.Object3D;
  /** the drawing changed (also: the lighting view was switched, so the style tokens may have): `whole` is false while
   *  one asset is shown alone */
  update(whole: boolean): void;
  /** before every render: what follows the camera (dashes in pixels) */
  beforeRender(camera: THREE.Camera, width: number, height: number): void;
  /** after every full render: what is drawn as elements over the picture (marks, labels) */
  afterRender(camera: THREE.Camera, width: number, height: number): void;
}

/** Every mesh and line of an object, as the view draws it. */
export const passes = (root: THREE.Object3D): Pass[] => { const out: Pass[] = []; root.traverse(o => { const m = o as THREE.Mesh; if ((m.isMesh || (o as THREE.Line).isLine) && m.material && !Array.isArray(m.material)) out.push({ object: m, material: m.material }); }); return out; };

export class RoomOrbit {
  readonly renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true });
  private readonly scene = new THREE.Scene();
  private readonly room = new THREE.Group();
  /** One group per wall of the room's outline, cut away while the camera is on its outer side. */
  private readonly wallGroups: { wall: RoomWall; group: THREE.Group }[] = [];
  private readonly furniture = new THREE.Group();
  /** The standing people (room-person-renderer.ts stand); seated people ride in their station's model frame. */
  readonly people = new THREE.Group();
  private readonly overlay = new THREE.Group();
  private readonly camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,2000);
  private readonly eyeCamera = new THREE.PerspectiveCamera(62,1,.015,2000);
  private eyeActive = false;
  private eyeDirection=new THREE.Vector3(0,0,-1);
  private eyeLook={yaw:0,pitch:0,fov:62};
  private eyeDrag?:{id:number;x:number;y:number;yaw:number;pitch:number};
  private gridVisible = true;
  private readonly controls: OrbitControls;
  /** The room's key light in daylight (it is dimmed in the lighting view). */
  private static readonly keyDay = DAY.key;
  private readonly shadow = new THREE.DirectionalLight(0xffffff, RoomOrbit.keyDay);
  private readonly sky = new THREE.HemisphereLight(0xebf1f3,0x9da697,DAY.sky);
  private lighting = "day";
  private environment: THREE.WebGLRenderTarget | undefined;
  /** Builds the programs, and says what is drawn with what until they are there (shader-queue.ts). */
  private readonly looks: ShaderQueue;
  /** Whether everything is drawn with its own look may be another now. */
  onLook?: () => void;
  /** Objects or people of the scene are still to come. */
  loading?: () => boolean;
  private readonly tags = document.createElement("div");
  private readonly pointer = new THREE.Vector2();
  private readonly ray = new THREE.Raycaster();
  private drawing?: Drawing;
  private lastRoom = "";
  private awaitingFocusedModel = false;
  private pendingOperatorFit?:{id:string;camera:string;preset:CameraPreset};
  private width = 1;
  private height = 1;
  private halfWidth = 4;
  private halfHeight = 4;
  private frame = 0;
  private visible = true;
  private down?: [number,number];
  private grab?: {pointer:number;x:number;y:number;moved:boolean;plan:NonNullable<ReturnType<typeof roomDirectGrab>>};
  /** Live screen content: called at the end of every render with the camera and the renderer's own integer size. */
  afterRender?: (camera: THREE.Camera, width: number, height: number) => void;
  /** Live screen content: sees every canvas pointer, wheel and click event first (capture phase, registered before
   *  any other listener); returns true to swallow it. */
  pointerGuard?: (e: Event) => boolean;
  /** The camera started moving (true) or has been still for a moment again (false). */
  onMotion?: (moving: boolean) => void;
  /** Called after the graphics context came back and the scene was rebuilt. */
  onContextRestored?: () => void;
  private using = false;
  private clearColour = 0xeeeee8;
  private lost = false;
  /** How often the graphics context was lost; who waits for it to be drawn again (loseContext). */
  private losses = 0;
  private afterRestore: (() => void)[] = [];
  private picturesBack = () => {};
  private glide = 0;
  /** where a running glide ends (animate); undefined when the camera stands */
  private glideGoal: { position: THREE.Vector3; target: THREE.Vector3; zoom: number } | undefined;
  /** A glide in progress is given up: the camera stays where something else now puts it (a fit, a restored view). */
  private stopGlide() { cancelAnimationFrame(this.glide); this.glide = 0; this.glideGoal = undefined; }
  /** A full render is due (anything but live pictures changed); otherwise a pending render is content-only. */
  private fullPending = false;
  private renders = 0;
  private contentRenders = 0;
  private partRenders = 0;
  private renderMs = 0;
  /** Renders that redrew the shadow maps. */
  private shadowRenders = 0;

  constructor(private host: HTMLElement, private callbacks: RoomViewCallbacks) {
    this.renderer.setPixelRatio(this.sharpRatio);
    this.watchRatio();
    this.renderer.setClearColor(this.clearColour);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = LIGHTING.daylight.exposure;
    this.renderer.domElement.setAttribute("aria-label","Orbiting 3D room layout");
    // focus returns here after a live screen was used (room-frames.ts)
    this.renderer.domElement.tabIndex = -1;
    for (const type of ["pointerdown","pointermove","pointerup","click","dblclick","wheel","contextmenu"]) {
      this.renderer.domElement.addEventListener(type, e => {
        if (this.pointerGuard?.(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, { capture: true, passive: false });
    }
    this.tags.className = "rv-orbit-tags";
    host.append(this.renderer.domElement,this.tags);
    this.scene.add(this.room,this.furniture,this.people,this.overlay,this.sky,this.shadow,this.shadow.target);
    // the cabling layer's colours are the plan's (room-view.css --rv-cable-*)
    const colour = (name: string) => getComputedStyle(host).getPropertyValue(name).trim();
    this.cabling = new CablingMeshes(system => colour("--rv-cable-" + system), () => colour("--rv-path-3d"));
    this.cabling.group.visible = false;
    this.scene.add(this.cabling.group);
    // after the objects' casting lamps in three's lists (light-table.ts)
    this.scene.add(this.ceilingShadow, this.ceilingShadow.target, this.ceiling, this.table.spare);
    // (and the shadow maps three would make in this drawing are made without their unread colour picture: shadow-target.ts)
    this.scene.onBeforeRender = (_r, _s, camera) => { leanShadows(this.renderer, this.scene, camera); this.table.write(camera); };
    this.looks = new ShaderQueue(this.renderer, this.scene, [this.room, this.furniture, this.people, this.overlay], cast => { if (cast) this.shadowsDirty = true; this.fullPending = true; this.schedule(); },
      () => this.moving || !!this.grab, () => this.buildingCabling || !!this.loading?.(), () => this.onLook?.());
    this.scene.environmentIntensity = DAY.environment;
    // A lost graphics context (a GPU reset, or pages with maps running their own WebGL) comes back with the
    // environment, shadows and textures rebuilt instead of a blank view.
    this.renderer.domElement.addEventListener("webglcontextlost", e => {
      e.preventDefault(); this.lost = true; this.losses++; cancelAnimationFrame(this.frame); this.frame = 0; this.aloneScan = null; this.onLook?.();
    });
    const restored = () => {
      this.lost = false; this.bufferValid = false; this.table.lost();
      // the renderer's own state starts again: an opaque background, then the environment
      this.renderer.setClearColor(this.clearColour, 1);
      this.looks.lost(); void this.start();
      this.renderer.shadowMap.needsUpdate = true;
      this.scene.traverse(o => {
        const materials = o instanceof THREE.Mesh || o instanceof THREE.Line ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of materials) {
          for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.needsUpdate = true;
          m.needsUpdate = true;
        }
      });
      this.onContextRestored?.();
      this.invalidate();
      for (const tell of this.afterRestore.splice(0)) tell();
    };
    this.renderer.domElement.addEventListener("webglcontextrestored", () => {
      // The pictures the page let go of once the chip had them (lean-pictures.ts) come back first, so that the first drawing
      // gives the chip everything again; the view counts as lost until then. A line too slow for that: the view comes back
      // without them after [context] pictures_wait, and they are drawn as they arrive.
      if (!pictureCounts().gone) { restored(); return; }
      const loss = this.losses, back = () => { if (loss === this.losses && this.lost && !this.ended) restored(); };
      void Promise.race([refillPictures(), new Promise(r => setTimeout(r, 1000 * LIGHTING.context.pictures_wait))]).then(back, back);
    });
    this.picturesBack = whenPicturesBack(() => this.invalidate());
    this.shadow.castShadow = true;
    this.shadow.shadow.mapSize.set(2048,2048);
    // bias set with the frustum (buildRoom); offset and filter radius: runtime-lighting.toml [key]
    this.shadow.shadow.normalBias = LIGHTING.key.normal_bias;
    this.shadow.shadow.radius = LIGHTING.key.radius;
    this.controls = new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.minZoom = .1; this.controls.maxZoom = 30;
    this.controls.maxPolarAngle = Math.PI*.48;
    this.controls.minPolarAngle = .015;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", this.invalidateView);
    this.camera.position.set(-5,6,7);
    this.controls.update();
    this.renderer.domElement.addEventListener("pointerdown", e => { if (e.isPrimary && e.button === 0) this.down = [e.clientX,e.clientY]; });
    const canvas=this.renderer.domElement;
    canvas.addEventListener("pointerdown",e=>{
      if (!this.callbacks.onAdjust || !this.drawing?.member || this.eyeActive || this.using || this.grab || e.button!==0 ||
          !e.isPrimary || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      const hit=this.hit(e);
      const plan=hit && roomDirectGrab(this.drawing,hit,this.camera,this.width,this.height);
      if (!plan) return;
      this.grab={pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false,plan};
      this.controls.enabled=false;canvas.style.cursor="grabbing";canvas.setPointerCapture(e.pointerId);
    },true);
    canvas.addEventListener("pointermove",e=>{
      const grab=this.grab;
      if (!grab || e.pointerId!==grab.pointer) return;
      const dx=e.clientX-grab.x,dy=e.clientY-grab.y;
      if (!grab.moved && Math.hypot(dx,dy)<4) return;
      grab.moved=true;
      const r=canvas.getBoundingClientRect();
      grab.plan.move(dx,dy,e.clientX-r.left,e.clientY-r.top);
      this.invalidateDrag();
    });
    canvas.addEventListener("pointerdown",e=>{
      if(!this.eyeActive || this.using || e.button!==0)return;
      this.eyeDrag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:this.eyeLook.yaw,pitch:this.eyeLook.pitch};canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      const drag=this.eyeDrag;if(!drag || e.pointerId!==drag.id || !this.eyeActive)return;
      const yaw=drag.yaw-(e.clientX-drag.x)*.004;
      this.eyeLook.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
      this.eyeLook.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,drag.pitch+(e.clientY-drag.y)*.004));
      this.applyEyeLook();
    });
    canvas.addEventListener("wheel",e=>{
      if(!this.eyeActive)return;e.preventDefault();this.eyeLook.fov=Math.max(22,Math.min(95,this.eyeLook.fov+e.deltaY*.035));this.applyEyeLook();
    },{passive:false});
    canvas.addEventListener("pointerup",()=>{this.eyeDrag=undefined;});
    canvas.addEventListener("pointercancel", () => { this.down = undefined; this.eyeDrag=undefined;this.finishGrab(false); });
    canvas.addEventListener("lostpointercapture",e=>{
      if (this.grab?.pointer===e.pointerId) {this.down=undefined;this.finishGrab(false);}
    });
    this.renderer.domElement.addEventListener("pointerup", e => {
      if (!e.isPrimary) return;
      if (this.grab?.pointer===e.pointerId && this.finishGrab(true)) {this.down=undefined;return;}
      if (!this.down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX-this.down[0],e.clientY-this.down[1]); this.down = undefined;
      if (moved > 4 || !this.drawing) return;
      const hit=this.hit(e)?.object;
      for(let node:THREE.Object3D|null|undefined=hit;node;node=node.parent) {
        if(node.userData.roomOperator) { callbacks.onSelect(node.userData.roomOperator,"@operator",e.shiftKey);return; }
        if(node.userData.roomPerson) { callbacks.onSelect(PERSON_SELECTION+node.userData.roomPerson,undefined,e.shiftKey);return; }
      }
      callbacks.onSelect(hit?.userData.roomInstance ?? this.drawing?.focused ?? null, hit?.userData.roomMember, e.shiftKey);
    });
    void this.start();      // the lights are as they stay
  }

  /** The first look's program first, then the studio environment, which every lit program reads: at once where the first came from a
   *  cache; on a first visit (its six programs hold the graphics process for half a second) once the room is drawn. */
  private async start() {
    const turn = ++this.starts, cached = await this.looks.begin(); this.told(!cached);
    if (!cached) await this.looks.drawn();
    // (the graphics context was lost meanwhile: its return starts again)
    if (turn !== this.starts || this.lost || this.ended) return;
    this.environment?.dispose(); this.environment = this.buildEnvironment(); this.looks.go(); this.invalidate();
  }
  private starts = 0;
  private ended = false;
  /** `fresh`: whether this machine has yet to build the view's programs (a first visit). */
  private told: (fresh: boolean) => void = () => {};
  readonly fresh = new Promise<boolean>(done => { this.told = done; });
  private buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer), studio = new RoomEnvironment();
    const target = pmrem.fromScene(studio,.04);
    this.scene.environment = target.texture;
    studio.dispose(); pmrem.dispose();
    return target;
  }
  /** The canvas the view draws into. */
  get canvas() { return this.renderer.domElement; }
  /** The element the canvas and what is laid over it stand in. */
  get overlayHost() { return this.host; }
  private readonly layers: OrbitLayer[] = [];
  /** Attach a layer: its group joins the scene, and the shaders of what is in it now are built by the
   *  queue (shader-queue.ts). Settles when they are ready. */
  addLayer(layer: OrbitLayer): Promise<void> {
    this.layers.push(layer); this.scene.add(layer.group);
    return this.looks.want(passes(layer.group), Turn.Room).then(() => { layer.update(!this.drawing?.focused); this.invalidate(); });
  }
  /** Glide the room camera, within `ms`, to look at a box of the room (room metres), the box filling the part of the
   *  view that `cover` (pixels at the left and right edge) leaves free. `along` is a horizontal room direction the
   *  drawing runs along (from a target toward a seat): `side` looks across it from a little behind and above, so that
   *  what lies in the vertical plane along it reads; `behind` from further behind the seat, so that a surface facing
   *  the seat shows its face; `above` looks down along it from behind the seat. Among a few such
   *  places the camera takes the one from which the fewest of the points `see` are covered by another object of the
   *  room (the objects `own` hold the drawing and do not count), and of equals the one nearest to where it is now.
   *  Returns the camera the glide ends at; null while the view is an operator's eye (nothing is framed then). */
  frameBox(min: RoomPoint, max: RoomPoint, view: FrameView, cover: { left: number; right: number }, ms: number): OrbitCamera | null {
    if (this.eyeActive || !this.drawing) return null;
    this.finishGrab(false);
    const F = RoomOrbit.FRAME, rad = THREE.MathUtils.degToRad, up = new THREE.Vector3(0, 1, 0);
    const box = new THREE.Box3().setFromPoints([world(min), world(max)]).expandByScalar(F.about);
    const u = world(view.along).setY(0), now = this.camera.position.clone().sub(this.controls.target).normalize();
    if (u.lengthSq() < 1e-9) u.set(0, 0, 1);
    u.normalize();
    const across = new THREE.Vector3().crossVectors(up, u).normalize();
    if (across.dot(now) < 0) across.negate();
    // what may stand between the camera and the drawing: the other objects (their meshes, looked at only where a line
    // of sight passes their box) and the standing people (each as a column: a posed body costs too much to test)
    this.furniture.updateMatrixWorld(true); this.people.updateMatrixWorld(true);
    const others: { box: THREE.Box3; meshes: THREE.Mesh[] | null }[] = [], part = new THREE.Box3();
    const solid = (object: THREE.Object3D) => {
      const box = new THREE.Box3(), meshes: THREE.Mesh[] = [];
      object.traverseVisible(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
        if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(mesh);
      });
      return { box, meshes };
    };
    for (const model of this.drawing.models.values()) if (!view.own.includes(model.id)) { const other = solid(model.holder); if (!other.box.isEmpty()) others.push(other); }
    for (const person of this.people.children) {
      const { box } = solid(person), middle = box.getCenter(new THREE.Vector3());
      if (box.isEmpty()) continue;
      box.min.x = Math.max(box.min.x, middle.x - view.standing); box.max.x = Math.min(box.max.x, middle.x + view.standing);
      box.min.z = Math.max(box.min.z, middle.z - view.standing); box.max.z = Math.min(box.max.z, middle.z + view.standing);
      others.push({ box, meshes: null });
    }
    const see = view.see.map(world), probe = new THREE.Raycaster();
    let z = new THREE.Vector3(), least = Infinity;
    places: for (const [rank, [turn, rise]] of F[view.from].entries()) for (const side of [1, -1]) {
      // side, behind: `turn` degrees from straight across toward behind the seat; above: `turn` degrees aside of straight behind it
      const flat = view.from !== "above" ? across.clone().multiplyScalar(side * Math.cos(rad(turn))).addScaledVector(u, Math.sin(rad(turn)))
        : u.clone().multiplyScalar(Math.cos(rad(turn))).addScaledVector(across, side * Math.sin(rad(turn)));
      const direction = flat.normalize().multiplyScalar(Math.cos(rad(rise))).addScaledVector(up, Math.sin(rad(rise))).normalize();
      let covered = 0;
      for (const p of see) {
        probe.set(p, direction);
        if (others.some(o => probe.ray.intersectsBox(o.box) && (!o.meshes || probe.intersectObjects(o.meshes, false).length > 0))) covered++;
      }
      const score = covered * 100 + rank * 2 + (side < 0 ? 1 : 0);
      if (score < least) { least = score; z = direction; }
      // (the first place with a clear view is the best of those still to come)
      if (!covered) break places;
    }
    const x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    const centre = box.getCenter(new THREE.Vector3()), d = new THREE.Vector3();
    let ex = 1e-3, ey = 1e-3;
    for (const px of [box.min.x, box.max.x]) for (const py of [box.min.y, box.max.y]) for (const pz of [box.min.z, box.max.z]) {
      d.set(px, py, pz).sub(centre); ex = Math.max(ex, Math.abs(d.dot(x))); ey = Math.max(ey, Math.abs(d.dot(y)));
    }
    // metres per pixel at zoom 1; a margin for the labels about the geometry
    const perPixel = (this.camera.right - this.camera.left) / this.width;
    const freeW = Math.max(160, this.width - cover.left - cover.right - 2 * F.margin), freeH = Math.max(160, this.height - 2 * F.margin);
    const zoom = Math.max(this.controls.minZoom, Math.min(this.controls.maxZoom, freeW * perPixel / (2 * ex), freeH * perPixel / (2 * ey)));
    // the middle of the free part, off the middle of the view
    const target = centre.clone().addScaledVector(x, -(cover.left - cover.right) / 2 * perPixel / zoom);
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.animate(target.clone().addScaledVector(z, distance), target, zoom, ms, () => {});
    return this.cameraGoal();
  }
  /** Glide the room camera, within `ms`, to a camera it had (also while an operator's eye is the view: the room camera
   *  is then not on screen and is set at once by `ms` 0). */
  glideTo(state: OrbitCamera, ms: number) {
    this.animate(new THREE.Vector3().fromArray(state.position), new THREE.Vector3().fromArray(state.target), state.zoom, ms, () => {});
  }
  /** The room camera as it stands, or while it glides the camera the glide ends at. */
  cameraGoal(): OrbitCamera {
    const now = this.cameraState(), goal = this.glideGoal;
    return goal ? { ...now, position: goal.position.toArray(), target: goal.target.toArray(), zoom: goal.zoom } : now;
  }
  /** Where the camera may stand to frame a drawing, best first, each as [turn, rise] in degrees (see frameBox); how far
   *  about the drawing the frame reaches (metres) and the margin kept inside the view (pixels). Viewing choices. */
  private static readonly FRAME = { side: [[24, 16], [24, 28], [42, 22], [8, 20], [30, 40]], behind: [[50, 24], [38, 34], [62, 30], [50, 44]], above: [[26, 52], [12, 62], [40, 60], [0, 78]],
    about: .07, margin: 62 } as const;
  /** The camera of the current view (the room's orbit camera, or the operator's eye). */
  currentCamera(): THREE.Camera { return this.eyeActive ? this.eyeCamera : this.camera; }
  inEye() { return this.eyeActive; }
  /** Whether a room point lies in the view now. */
  sees(p: RoomPoint) { const v = world(p).project(this.currentCamera()); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= -1 && v.z <= 1; }
  /** The renderer's own size in CSS px (frames are placed in this space, never from getBoundingClientRect). */
  size(): [number, number] { return [this.width, this.height]; }
  /** The first of `objects` under a viewport point (client px), or null. */
  pick(x: number, y: number, objects: THREE.Object3D[]) {
    // only what is drawn: an asset hidden with its layer (cabling equipment) is not picked
    objects = objects.filter(o => { for (let n: THREE.Object3D | null = o; n; n = n.parent) if (!n.visible) return false; return true; });
    if (!objects.length) return null;
    const bounds=this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((x-bounds.left)/bounds.width*2-1,1-(y-bounds.top)/bounds.height*2);
    this.ray.setFromCamera(this.pointer,this.currentCamera());
    return this.ray.intersectObjects(objects,false)[0] ?? null;
  }
  /** The nearest visible mesh of the room or its objects under a viewport point. */
  pickAny(x: number, y: number) {
    return this.hit({clientX:x,clientY:y} as PointerEvent) ?? null;
  }
  /** Draw now (a picture is taken from the canvas in the same task). A picture is always taken sharp; `asMoving` draws as a
   *  moving camera does (checks: with `?movingRatio` at the still ratio the two pictures must be the same). */
  renderNow(asMoving = false) {
    if (this.lost || !this.drawing) return;
    cancelAnimationFrame(this.frame); this.frame = 0;
    this.fullPending = false;
    const moving = this.moving; this.moving = asMoving;
    this.draw(false);
    this.moving = moving;
  }
  /** Renders so far: all, and those only for live pictures (test hook and measurements). */
  counts() { return { renders: this.renders, walks: this.walks, content: this.contentRenders, part: this.partRenders, screens: this.screenRenders, shadows: this.shadowRenders, asked: { ...this.asked }, fallbacks: { ...this.fallbacks }, fellBackFor: this.fellBackFor, scans: this.scans, scanMs: +this.scanMs.toFixed(1), queries: this.queries, waits: this.waits, first: this.looks.drawings, programs: this.renderer.info.programs?.length ?? 0, renderMs: this.renderMs }; }
  /** Measurement hook (local installations): `n` renders, each waited for on the GPU (a one-pixel read), with the
   *  given pixel ratio and shadow-map updates on or off; ms per render and the last render's counts. */
  bench(n: number, o: { pixelRatio?: number; shadows?: boolean; hide?: string[]; antialias?: boolean; clip?: [number, number, number, number] } = {}) {
    if (!this.drawing) return null;
    const hidden: THREE.Object3D[] = [];
    if (o.hide) this.scene.traverseVisible(l => { if ((l as THREE.Light).isLight && o.hide!.includes(l.type)) hidden.push(l); });
    for (const l of hidden) l.visible = false;
    const gl = this.renderer.getContext(), px = new Uint8Array(4), ratio = this.renderer.getPixelRatio();
    if (o.pixelRatio) this.renderer.setPixelRatio(o.pixelRatio), this.renderer.setSize(this.width, this.height, true);
    const camera = this.currentCamera(), undo = this.looks.swap();
    this.renderer.info.autoReset = false;
    if (o.clip) { this.renderer.setScissor(...o.clip); this.renderer.setScissorTest(true); }
    const one = () => {
      this.renderer.info.reset();
      this.renderer.shadowMap.autoUpdate = o.shadows ?? true;
      this.renderer.render(this.scene, camera);
      this.renderer.shadowMap.autoUpdate = true;
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    one();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) one();
    const ms = (performance.now() - t0) / n, { calls, triangles } = this.renderer.info.render;
    // GPU time alone, where the browser offers timer queries (read back once available: `gpu` resolves later)
    let gpu: Promise<number | null> = Promise.resolve(null);
    const timer = (gl as WebGL2RenderingContext).getExtension?.("EXT_disjoint_timer_query_webgl2");
    if (timer) {
      const g = gl as WebGL2RenderingContext, q = g.createQuery()!;
      g.beginQuery(timer.TIME_ELAPSED_EXT, q); this.renderer.shadowMap.autoUpdate = o.shadows ?? true; this.renderer.render(this.scene, camera); this.renderer.shadowMap.autoUpdate = true; g.endQuery(timer.TIME_ELAPSED_EXT);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
      gpu = new Promise(resolve => {
        let tries = 0;
        const poll = () => {
          if (g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE)) { const ok = !g.getParameter(timer.GPU_DISJOINT_EXT); resolve(ok ? +(g.getQueryParameter(q, g.QUERY_RESULT) / 1e6).toFixed(2) : null); g.deleteQuery(q); }
          else if (++tries > 60) { resolve(null); g.deleteQuery(q); } else requestAnimationFrame(poll);
        };
        poll();
      });
    }
    let cpuMs = performance.now();
    this.renderer.shadowMap.autoUpdate = o.shadows ?? true; this.renderer.render(this.scene, camera); this.renderer.shadowMap.autoUpdate = true;
    cpuMs = +(performance.now() - cpuMs).toFixed(2);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (o.clip) this.renderer.setScissorTest(false);
    undo(); this.renderer.info.autoReset = true; this.bufferValid = false;
    for (const l of hidden) l.visible = true;
    if (o.pixelRatio) this.renderer.setPixelRatio(ratio), this.renderer.setSize(this.width, this.height, true), this.bufferValid = false;
    this.invalidate();
    const lights: Record<string, number> = {};
    this.scene.traverseVisible(l => { if ((l as THREE.Light).isLight) { const k = l.type + ((l as THREE.Light).castShadow ? "+shadow" : ""); lights[k] = (lights[k] ?? 0) + 1; } });
    const result = { ms: +ms.toFixed(2), cpuMs, timer: !!timer, calls, triangles, programs: this.renderer.info.programs?.length ?? 0, lights,
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
    return gpu.then(gpuMs => ({ ...result, gpuMs }));
  }
  /** While a live screen is used: no orbit, no direct grab, no eye drag. */
  setUse(on: boolean) {
    if (on) this.finishGrab(false);
    this.using = on; this.eyeDrag = undefined;
    this.controls.enabled = !on && !this.eyeActive;
  }
  /** How fast a game controller moves the view at full deflection (per second; gamepad.ts reads the controller). Turning
   *  and tilting in radians; moving the view centre over the floor and raising it in view heights (of what the view
   *  shows); zooming as the power of e; the operator's eye's look in radians at its starting field of view (narrower
   *  turns slower). The view centre stays within the room and `PAD.margin` metres about it. */
  static PAD = { turn: 1.7, tilt: 1.1, move: .75, rise: .45, zoom: 1.1, look: 1.5, lookTilt: 1, fov: 1, boost: 2.5, margin: 1.5 };
  /** One frame of a game controller (gamepad.ts): in the room or an asset shown alone, the left stick moves the view
   *  centre over the floor, the right stick turns and tilts the view as a drag does, the triggers zoom and the D-pad
   *  raises or lowers the view centre; in an operator's eye either stick looks about and the triggers narrow or widen the
   *  view. Nothing while a live screen is used or a part is dragged. Returns whether the view moved. */
  steer(s: PadInput, dt: number): boolean {
    if (this.using || this.grab || this.lost || !this.visible || !this.drawing) return false;
    const P = RoomOrbit.PAD;
    if (this.eyeActive) {
      const x = s.turn[0] || s.move[0], y = s.turn[1] || s.move[1], k = this.eyeLook.fov / 62, l = this.eyeLook;
      const before = [l.yaw, l.pitch, l.fov].join();
      const yaw = l.yaw + x * P.look * k * dt;
      l.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      l.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, l.pitch - y * P.lookTilt * k * dt));
      l.fov = Math.max(22, Math.min(95, l.fov * Math.exp(-s.zoom * P.fov * dt)));
      if ([l.yaw, l.pitch, l.fov].join() === before) return false;
      this.applyEyeLook();
      return true;
    }
    if (!this.controls.enabled) return false;
    this.stopGlide();
    const c = this.controls, cam = this.camera, fast = s.boost ? P.boost : 1;
    // as a drag right or down would: the view turns right, or looks down from higher up
    if (s.turn[0]) c.rotateLeft(s.turn[0] * P.turn * dt);
    if (s.turn[1]) c.rotateUp(s.turn[1] * P.tilt * dt);
    if (s.zoom) c.dollyIn(Math.exp(-s.zoom * P.zoom * fast * dt));
    if (s.move[0] || s.move[1] || s.rise) {
      // over the floor: forward is where the view looks (from straight above: the top of the view), right is its right
      cam.updateMatrixWorld();
      const e = cam.matrixWorld.elements, flat = (v: THREE.Vector3) => v.setY(0);
      const right = flat(new THREE.Vector3(e[0], e[1], e[2])).normalize();
      const ahead = flat(new THREE.Vector3(e[4], e[5], e[6])).sub(flat(new THREE.Vector3(e[8], e[9], e[10]))).normalize();
      const metres = (cam.top - cam.bottom) / cam.zoom * dt * fast;
      const step = right.multiplyScalar(s.move[0] * P.move * metres).addScaledVector(ahead, -s.move[1] * P.move * metres);
      step.y = s.rise * P.rise * metres;
      const { width: w, depth: d, height: h } = this.drawing.scene.room, m = P.margin, t = c.target;
      const goal = t.clone().add(step);
      goal.set(THREE.MathUtils.clamp(goal.x, -m, w + m), THREE.MathUtils.clamp(goal.y, 0, h), THREE.MathUtils.clamp(goal.z, -d - m, m));
      const moved = goal.sub(t);
      cam.position.add(moved); t.add(moved);
    }
    return c.update() || !!(s.turn[0] || s.turn[1] || s.zoom);
  }
  /** Turn the room camera, within `ms`, to look square at a screen: from `normal` onto `centre`, the sheet
   *  (`size`, metres) filling `fraction` of the stage. Things more than `clear` metres in front of the sheet are not
   *  drawn meanwhile, so nothing stands between the eye and the screen. Returns how to go back. */
  faceSheet(centre: THREE.Vector3, normal: THREE.Vector3, size: [number, number], fraction: number, ms: number, clear: number) {
    const before = { ...this.cameraState(), near: this.camera.near, far: this.camera.far };
    const distance = Math.max(4, clear * 2), to = centre.clone().addScaledVector(normal.clone().normalize(), distance);
    const width = this.camera.right - this.camera.left, height = this.camera.top - this.camera.bottom;
    const zoom = Math.max(this.controls.minZoom, Math.min(fraction * width / size[0], fraction * height / size[1]));
    this.animate(to, centre, zoom, ms, () => { this.camera.near = distance - clear; this.camera.far = distance + 200; });
    return (glideMs = ms) => {
      this.animate(new THREE.Vector3().fromArray(before.position), new THREE.Vector3().fromArray(before.target), before.zoom, glideMs, () => {
        this.camera.near = before.near; this.camera.far = before.far;
      }, () => this.restoreCamera(before));
    };
  }
  private animate(position: THREE.Vector3, target: THREE.Vector3, zoom: number, ms: number, atEnd: () => void, finish?: () => void) {
    cancelAnimationFrame(this.glide);
    this.glideGoal = { position: position.clone(), target: target.clone(), zoom };
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone(), z0 = this.camera.zoom, start = performance.now();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = () => {
      const k = reduce || ms <= 0 ? 1 : Math.min(1, (performance.now() - start) / ms), e = k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(p0, position, e); this.controls.target.lerpVectors(t0, target, e);
      this.camera.zoom = z0 + (zoom - z0) * e;
      this.camera.up.set(0, 1, 0); this.camera.lookAt(this.controls.target);
      if (k >= 1) { this.glideGoal = undefined; atEnd(); finish?.(); }
      this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
      this.invalidateView();
      if (k < 1) this.glide = requestAnimationFrame(step); else this.glide = 0;
    };
    step();
  }
  /** Test hook (local installations): lose the graphics context and get it back. */
  loseContext(): Promise<void> {
    const ext = this.renderer.getContext().getExtension("WEBGL_lose_context");
    if (!ext) return Promise.reject(new Error("WEBGL_lose_context is not available"));
    return new Promise(resolve => {
      this.afterRestore.push(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ext.loseContext(); setTimeout(() => ext.restoreContext(), 120);
    });
  }

  private hit(e:PointerEvent) {
    this.furniture.updateWorldMatrix(true,true);
    const bounds=this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((e.clientX-bounds.left)/bounds.width*2-1,1-(e.clientY-bounds.top)/bounds.height*2);
    this.ray.setFromCamera(this.pointer,this.eyeActive?this.eyeCamera:this.camera);
    const meshes:THREE.Mesh[]=[];
    const collect=(obj:THREE.Object3D)=>{if(obj instanceof THREE.Mesh)meshes.push(obj);};
    this.furniture.traverseVisible(collect);this.people.traverseVisible(collect);this.room.traverseVisible(collect);
    return this.ray.intersectObjects<THREE.Mesh>(meshes,false)[0];
  }
  private finishGrab(commit:boolean,scene=this.drawing?.scene) {
    const grab=this.grab;
    if (!grab) return false;
    this.grab=undefined;
    if (!commit) this.down=undefined;
    const {plan}=grab,values=commit && grab.moved ? plan.changes() : {};
    plan.restore(scene);
    this.controls.enabled=!this.eyeActive && !this.using;
    this.renderer.domElement.style.cursor="";
    if (this.renderer.domElement.hasPointerCapture(grab.pointer)) this.renderer.domElement.releasePointerCapture(grab.pointer);
    this.invalidate();
    if (Object.keys(values).length) this.callbacks.onAdjust?.(plan.instance,values,plan.version);
    return grab.moved;
  }
  show(on: boolean) { if(!on)this.finishGrab(false); this.visible = on; this.host.hidden = !on; if (on) this.invalidate(); }
  /** Draw this from now on. A change of `look` is taken as one of the scene when it shows or hides an object after all. */
  update(d: Drawing, change: Change = "scene") {
    let cast = change !== "look";
    if (this.grab && (d.scene.version!==this.grab.plan.version || d.selected!==this.grab.plan.instance || d.member!==this.grab.plan.member)) {
      this.down=undefined;this.finishGrab(false,d.scene);
    }
    const previous=this.drawing;
    const scopeChanged=(previous?.focused??null)!==(d.focused??null);
    const instance=d.scene.instances.find(i=>i.id===d.focused);
    const priorInstance=previous?.scene.instances.find(i=>i.id===d.focused);
    const releaseChanged=!!priorInstance && priorInstance.release!==instance?.release;
    this.drawing = d;
    if (scopeChanged) cast = true;
    this.room.visible = !d.focused;
    const light = d.lighting ?? "day";
    this.litShown = light === "lamps";
    if (light !== this.lighting) {
      // Lamps: the room's own light is dimmed and the background darkened, so the assets' lamps show where light falls. No program
      // is built for it: their number of lights is fixed (light-table.ts).
      this.lighting = light; cast = true; this.looks.unveil();
      const dim = this.litShown;
      this.sky.intensity = dim ? LIT.sky : DAY.sky; this.shadow.intensity = dim ? LIT.key : DAY.key; this.scene.environmentIntensity = dim ? LIT.environment : DAY.environment;
      this.clearColour = dim ? 0x262b28 : 0xeeeee8; this.renderer.setClearColor(this.clearColour);
      this.host.closest(".rv-stage")?.classList.toggle("rv-dim", dim);
      this.host.closest(".rm-drawing")?.classList.toggle("rm-drawing-dim", dim);
    }
    if(scopeChanged)this.finishGrab(false);
    const key = JSON.stringify(d.scene.room), first = !this.lastRoom;
    if (this.lastRoom !== key) { this.lastRoom = key; this.buildRoom(d.scene.room); cast = true; }
    this.buildCeiling(d);
    // the cabling layer: its equipment and drawing are shown once their shaders are built (prepareCabling)
    const wantCabling = !!d.layers?.has(CABLING);
    if (wantCabling !== this.cablingShown && !this.preparingCabling) this.prepareCabling(wantCabling);
    this.cabling.build(this.cablingShown || this.preparingCabling ? d.cabling ?? null : null);
    this.cabling.group.visible = this.cablingShown && !d.focused;
    // With the cabling on, the floor is a translucent copy of itself: what lies under it (cables, trays, the floor boxes'
    // bodies) shows dimmed through it, and the assets and people still cover what is behind them, as in the room.
    if (this.floorSlab && this.glassFloor) { const see = this.cabling.group.visible; this.floorSlab.visible = !see; this.glassFloor.visible = see; }
    for (const model of d.models.values()) {
      if (model.holder.parent !== this.furniture) this.furniture.add(model.holder);
      const visible=(!d.focused || model.id===d.focused) && this.layerShown(model.release);
      if (model.holder.visible!==visible) { model.holder.visible=visible; cast=true; }
      model.select(model.id === d.selected ? d.member : null);
      model.applyLighting(effectiveLighting(d.scene), this.litShown);
    }
    this.lampShadows(d);
    this.setTable(d);
    this.looks.dirty = true;
    const row = d.scene.instances.find(i => i.id === d.selected), rel = d.releases.find(r => r.id === row?.release);
    clearObjects(this.overlay);
    if (!d.focused && row && rel) {
      const {min,max} = rel.footprint;
      const footprint = [[min[0],min[1]],[max[0],min[1]],[max[0],max[1]],[min[0],max[1]],[min[0],min[1]]];
      this.overlay.add(line(footprint.map(([x,y]) => world(roomPoint(row,[x,y,.016]))),0x13705f));
    }
    // only a measurement asked for draws a line; selecting an object draws none (its doorway clearance is in the panel)
    if (d.measurement && !d.measurement.planOnly) this.overlay.add(line(d.measurement.points.map(world),0x13705f));
    const modelReady=!!(d.focused && d.models.has(d.focused));
    if (first || scopeChanged || releaseChanged || (this.awaitingFocusedModel && modelReady)) this.fit();
    else if(instance && priorInstance && (instance.x!==priorInstance.x || instance.y!==priorInstance.y)) {
      const delta=world([instance.x-priorInstance.x,instance.y-priorInstance.y,0]);
      this.camera.position.add(delta);this.controls.target.add(delta);this.controls.update();
    }
    this.awaitingFocusedModel=!!d.focused && !modelReady && (scopeChanged || releaseChanged || this.awaitingFocusedModel);
    for (const layer of this.layers) layer.update(!d.focused);
    if (change === "drag") this.invalidateDrag(); else if (cast) this.invalidate(); else this.invalidateLook();
  }
  resize(w: number,h: number) {
    if (w!==this.width || h!==this.height) this.finishGrab(false);
    this.width=w; this.height=h; this.bufferValid = false; this.looks.unveil();
    // the canvas's CSS size is the renderer's own integer size, so live frames placed in it register with the picture
    this.renderer.setSize(w,h,true);
    this.eyeCamera.aspect=w/h; this.eyeCamera.updateProjectionMatrix();
    this.frustum(); this.invalidate();
  }
  private frustum() {
    const ratio = Math.max(.1,this.width/this.height);
    const extent = Math.max(this.halfHeight,this.halfWidth/ratio)*1.12;
    this.camera.top = extent; this.camera.bottom = -extent;
    this.camera.left = -ratio*extent; this.camera.right = ratio*extent;
    this.camera.updateProjectionMatrix();
  }
  cameraState():OrbitCamera {
    return {position:this.camera.position.toArray(),target:this.controls.target.toArray(),zoom:this.camera.zoom,halfWidth:this.halfWidth,halfHeight:this.halfHeight};
  }
  restoreCamera(state:OrbitCamera) {
    this.stopGlide();
    this.awaitingFocusedModel=false;this.pendingOperatorFit=undefined;
    this.leaveEye(); this.halfWidth=state.halfWidth;this.halfHeight=state.halfHeight;
    this.camera.position.fromArray(state.position);this.controls.target.fromArray(state.target);this.camera.zoom=state.zoom;
    this.controls.update();this.frustum();this.invalidate();
  }
  showGrid(visible:boolean) {
    this.gridVisible=visible;
    this.room.traverse(o=>{if(o.name==="room-grid")o.visible=visible;});
    this.invalidateLook();
  }
  /** The objects' name tags over the picture: placed and written at every whole drawing while they are shown, else not at all. */
  showLabels(visible:boolean) {
    if (this.labels===visible) return;
    this.labels=visible; if (visible) this.invalidateLook(); else this.tags.replaceChildren();
  }
  private labels=false;
  private shown="";
  /** The people's own soft key (room-person-renderer.ts setKey): the room key's colour and daylight strength, and whether the
   *  lighting view dims the room. */
  /** Called before every render (the people's lighting-view look and key; the same whether the view moves or not). */
  onDraw?: () => void;
  /** Checks and measurements on a local installation only (room-view.ts __synergonView): the three.js scene. */
  sceneForChecks() { return this.scene; }
  /** Checks on a local installation: the room's walls as built, how many are drawn now (the others are cut away toward the
   *  camera), and how many lamps cast a shadow of their own. */
  roomState() {
    const lamps = [...(this.drawing?.models.values() ?? [])].flatMap(m => m.lamps).filter(l => l instanceof THREE.SpotLight);
    return { walls: this.wallGroups.length, shown: this.wallGroups.filter(w => w.group.visible).length, lampSpots: lamps.length, lampShadows: lamps.filter(l => l.castShadow).length };
  }
  personKey() {
    const c = this.shadow.shadow.camera;
    return { colour: this.shadow.color, intensity: RoomOrbit.keyDay, dimmed: this.drawing?.lighting === "lamps", shadow: { half: (c.right - c.left) / 2, range: c.far - c.near } };
  }
  operatorReady(id:string) {
    const pending=this.pendingOperatorFit;
    if (!pending || pending.id!==id || this.drawing?.focused!==id)return;
    this.pendingOperatorFit=undefined;
    if(!this.grab && !this.eyeActive && pending.camera===JSON.stringify(this.cameraState()))this.fit(pending.preset);
  }
  lookState(){return {...this.eyeLook};}
  restoreLook(state:NonNullable<RoomViewLink["look"]>) { this.eyeLook={...state};this.applyEyeLook(); }
  private applyEyeLook() {
    const direction=this.eyeDirection, yaw=Math.atan2(direction.x,-direction.z)+this.eyeLook.yaw;
    const pitch=Math.max(-Math.PI/2+.001,Math.min(Math.PI/2-.001,Math.asin(THREE.MathUtils.clamp(direction.y,-1,1))+this.eyeLook.pitch));
    const delta=new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
    this.eyeCamera.up.set(0,1,0);this.eyeCamera.lookAt(this.eyeCamera.position.clone().add(delta));
    this.eyeCamera.fov=this.eyeLook.fov;this.eyeCamera.updateProjectionMatrix();this.eyeCamera.updateMatrixWorld();this.invalidateView();
  }
  eye(from:RoomPoint,to:RoomPoint) {
    this.finishGrab(false);
    const p=world(from),target=world(to);
    if (p.distanceToSquared(target)<1e-12)throw new Error("The operator’s eye and look target coincide.");
    if(!this.eyeActive)this.eyeLook={yaw:0,pitch:0,fov:62};
    this.eyeActive=true;this.controls.enabled=false;
    this.eyeCamera.position.copy(p);this.eyeDirection.copy(target).sub(p).normalize();this.applyEyeLook();
    this.host.dataset.camera="operator";this.invalidate();
  }
  leaveEye() { this.eyeActive=false;this.eyeDrag=undefined;this.controls.enabled=!this.using;delete this.host.dataset.camera;this.invalidate(); }
  fit(preset:CameraPreset="overview") {
    this.finishGrab(false);
    if (!this.drawing) return;
    this.stopGlide();
    this.leaveEye();
    this.furniture.updateMatrixWorld(true);
    const { width:w, depth:d, height:h } = this.drawing.scene.room;
    const focus=this.drawing.scene.instances.find(i=>i.id===this.drawing!.focused);
    let bounds:THREE.Box3,waitForOperator=false;
    if (focus) {
      const model=this.drawing.models.get(focus.id);
      bounds=new THREE.Box3();
      if (model) {
        bounds.expandByObject(model.model);
        const operator=model.modelFrame.children.find(o=>o.visible && o.userData.roomOperator===focus.id);
        if(operator) bounds.expandByObject(operator);
        else waitForOperator=this.drawing.scene.people.some(p=>p.seat===focus.id);
      }
      // Provide a usable starting frame while this release streams in. Its exact mesh supplies the final fit.
      if(bounds.isEmpty()) {
        const rel=this.drawing.releases.find(r=>r.id===focus.release);
        const radius=rel?Math.max(.15,...rel.footprint.min.map(Math.abs),...rel.footprint.max.map(Math.abs)):1;
        bounds.set(world([focus.x-radius,focus.y+radius,0]),world([focus.x+radius,focus.y-radius,radius*2]));
      }
    } else {
      bounds=new THREE.Box3(new THREE.Vector3(0,0,-d),new THREE.Vector3(w,h,0));
      for (const model of this.drawing.models.values()) bounds.expandByObject(model.model);
    }
    const center = bounds.getCenter(new THREE.Vector3()), longest = bounds.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(center);
    const dirs:Record<CameraPreset,RoomPoint>={overview:[.76,.92,1.12],front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,.000001]};
    this.controls.minPolarAngle=.000001;this.controls.maxPolarAngle=Math.PI*.5;
    const assetDirs:Record<CameraPreset,RoomPoint>={overview:[-.74,.55,.6],front:[1,0,0],back:[-1,0,0],left:[0,0,-1],right:[0,0,1],top:[.000001,1,0]};
    const direction=focus?new THREE.Vector3(...assetDirs[preset]).applyAxisAngle(new THREE.Vector3(0,1,0),THREE.MathUtils.degToRad(focus.yaw)):new THREE.Vector3(...dirs[preset]);
    this.camera.position.copy(center).addScaledVector(direction.normalize(),longest*1.7);
    this.camera.near = Math.max(.001,longest*.001); this.camera.far = Math.max(100,longest*6);
    this.camera.zoom=1;
    this.controls.update(); this.camera.updateMatrixWorld(true);
    let ex=0,ey=0;
    for (const x of [bounds.min.x,bounds.max.x]) for (const y of [bounds.min.y,bounds.max.y]) for (const z of [bounds.min.z,bounds.max.z]) {
      const v = new THREE.Vector3(x,y,z).applyMatrix4(this.camera.matrixWorldInverse);
      ex=Math.max(ex,Math.abs(v.x)); ey=Math.max(ey,Math.abs(v.y));
    }
    this.halfWidth = ex; this.halfHeight = ey;
    this.pendingOperatorFit=focus && waitForOperator ? {id:focus.id,camera:JSON.stringify(this.cameraState()),preset} : undefined;
    this.frustum(); this.invalidate();
  }

  /** The scene's grid of ceiling lights, lit in the lighting view only. Set again when its settings or the room change. Their
   *  number, brightness, colour, spread and places are plain values: no shader follows from them (light-table.ts). */
  private readonly ceiling = new THREE.Group();
  /** The ceiling lights' shared shadow (light-chunks.ts CEILING_SHADOW): a shadow-casting directional light of no light of its own,
   *  straight down over the room. Always there, so that no program follows from it (light-table.ts). */
  private readonly ceilingShadow = (() => {
    const l = new THREE.DirectionalLight(0x000000, 1), S = LIGHTING.ceiling_shadow;
    l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = S.normal_bias; l.shadow.radius = S.radius;
    l.shadow.camera.up.set(0, 0, -1);      // straight down: the map's x is east, its y north
    return l;
  })();
  private ceilingKey = "";
  private ceilingSpots: THREE.SpotLight[] = [];
  private readonly table = new LightTable(this.renderer);
  /** The scene's lights into the light table; the ceiling's shadow map is drawn only while the ceiling lights are on. */
  private setTable(d: Drawing) {
    // (the ceiling first: what finds no place any more is the last desk's lamps)
    this.table.set([...this.ceilingSpots, ...d.scene.instances.flatMap(i => { const m = d.models.get(i.id); return m ? [...m.lamps, ...m.screenLights] : []; })]);
    const on = this.table.ceiling = this.ceiling.visible && this.ceilingSpots.length > 0, shadow = this.ceilingShadow.shadow;
    if (shadow.autoUpdate !== on) { shadow.autoUpdate = on; if (on) this.shadowsDirty = true; }
  }
  private buildCeiling(d: Drawing) {
    const c = effectiveLighting(d.scene).ceiling, r = d.scene.room;
    this.ceiling.visible = this.litShown && c.on && c.intensity > 0 && !d.focused;
    const key = JSON.stringify([c, r.width, r.depth, r.height, r.outline ?? null]);
    if (key === this.ceilingKey) return;
    this.ceilingKey = key;
    // the shared shadow over the room, from above the ceiling to the floor
    {
      const sh = this.ceilingShadow, m = LIGHTING.key.fit_margin, cam = sh.shadow.camera;
      sh.position.set(r.width / 2, r.height + 1, -r.depth / 2); sh.target.position.set(r.width / 2, 0, -r.depth / 2);
      Object.assign(cam, { left: -r.width / 2 - m, right: r.width / 2 + m, top: r.depth / 2 + m, bottom: -r.depth / 2 - m, near: .5, far: r.height + 1.1 });
      cam.updateProjectionMatrix();
      sh.shadow.bias = -LIGHTING.ceiling_shadow.bias / (cam.far - cam.near);
    }
    // Spread: 0 a narrow downlight (15° half angle, a sharp edge), 1 a wide diffuse light (80°, a soft edge).
    const angle = THREE.MathUtils.degToRad(15 + 65 * c.spread), penumbra = .25 + .75 * c.spread;
    const colour = c.colour ? new THREE.Color(c.colour) : new THREE.Color().setRGB(...cctColour(c.cct), THREE.SRGBColorSpace).lerp(new THREE.Color(0xffffff), 2 / 3);
    const height = c.height ?? r.height - .02, per = CEILING_CANDELA * c.intensity * (1 + 2 * c.spread) / Math.sqrt(c.countX * c.countY / 6);
    // The fixtures themselves are not drawn (the owner's choice, 2026-11-30: the discs drew over the room in the orbit view);
    // their light is. At most MAX_CEILING_LIGHTS real light sources: a denser grid is lit by a coarser one of the same total
    // brightness with wider beams (each light source costs every pixel of every frame).
    let lx = c.countX, ly = c.countY;
    while (lx * ly > MAX_CEILING_LIGHTS) { if (lx >= ly) lx--; else ly--; }
    const share = (c.countX * c.countY) / (lx * ly), wide = Math.min(THREE.MathUtils.degToRad(80), angle * Math.sqrt(share));
    const places: [number, number][] = [];
    for (let i = 0; i < lx; i++) for (let j = 0; j < ly; j++) {
      const x = (i + .5) * r.width / lx, y = (j + .5) * r.depth / ly;
      if (insideRoom(r, x, y)) places.push([x, y]);   // not over a cut-off corner of the room's box
    }
    while (this.ceilingSpots.length > places.length) { const old = this.ceilingSpots.pop()!; old.target.removeFromParent(); old.removeFromParent(); old.dispose(); }
    places.forEach(([x, y], k) => {
      let light = this.ceilingSpots[k];
      if (!light) { light = this.ceilingSpots[k] = new THREE.SpotLight(); this.ceiling.add(light, light.target); }
      light.color.copy(colour); light.intensity = per * share; light.distance = height * 3; light.angle = wide; light.penumbra = share > 1 ? Math.max(penumbra, .6) : penumbra; light.decay = 2;
      light.position.set(x, height, -y);
      light.target.position.set(x, 0, -y);
    });
  }
  private litShown = false;
  private activeCamera() { return this.eyeActive ? this.eyeCamera : this.camera; }
  /** Only the first lamps of the scene, in its order, cast a shadow of their own (runtime-lighting.toml [lamp_shadow] count):
   *  each shadow map takes one of the texture units a material may use, and a second desk's lamps went past them. */
  private lampShadows(d: Drawing) {
    let left = LIGHTING.lamp_shadow.count;
    for (const i of d.scene.instances) for (const l of d.models.get(i.id)?.lamps ?? []) if (l instanceof THREE.SpotLight) {
      const cast = left > 0;
      if (cast) left--;
      if (l.castShadow !== cast) { l.castShadow = cast; this.shadowsDirty = true; }
    }
  }
  // ---- the cabling layer (room-cabling-3d.ts): its equipment is hidden while the layer is off ------------------------------
  private readonly cabling: CablingMeshes;
  private cablingShown = false;
  /** The room's floor slab, and its translucent copy shown instead while the cabling layer is on. */
  private floorSlab: THREE.Mesh | undefined;
  private glassFloor: THREE.Mesh | undefined;
  private preparingCabling = false;
  /** The cabling layer's programs are being built: the full look waits for them, so that the layer comes with it. */
  private buildingCabling = false;
  private cablingWarmed = false;
  private layerShown(release: RoomRelease) { return shownRelease(release, this.cablingShown ? new Set([CABLING]) : undefined); }
  /** Checks on a local installation: what the cabling layer draws now. */
  cablingState() { return { shown: this.cablingShown && this.cabling.group.visible, ...this.cabling.counts() }; }
  /** The cabling's shaders, built once everything else is, so that the first switch does not wait. */
  private warmCabling() {
    if (this.cablingWarmed || this.cablingShown || this.preparingCabling) return;
    this.cablingWarmed = true;
    void this.looks.want(passes(this.cabling.warm), Turn.Later);
  }
  /** Switch the cabling layer: on, its equipment and drawing get their shaders in the background first, and show when they are ready;
   *  while the room stands in the first look (through whose floor the cables did not read) with the full one, in the same fade; off, they
   *  hide at once. */
  private prepareCabling(want: boolean) {
    const d = this.drawing;
    if (!d) return;
    if (!want) { this.cablingShown = false; return; }
    this.preparingCabling = this.buildingCabling = true;
    const busy = setTimeout(() => this.callbacks.onBusy?.("cabling", "Preparing the cabling."), 300);
    this.cabling.build(d.cabling ?? null);
    const all = () => [...[...this.drawing!.models.values()].filter(m => m.release.layer === CABLING && (!d.focused || m.id === d.focused)).map(m => m.holder), ...(this.glassFloor ? [this.glassFloor] : []), this.cabling.group].flatMap(passes);
    void (async () => {
      // a link that opens with the layer: its equipment is still on its way (5 s at most: one may have failed)
      for (const t = performance.now(); performance.now() - t < 5000 && this.drawing!.scene.instances.some(i => !this.drawing!.models.has(i.id) && this.drawing!.releases.some(r => r.id === i.release));) await new Promise(done => setTimeout(done, 50));
      await this.looks.want(all(), Turn.Room);
      this.buildingCabling = false;
      this.looks.withFull(() => {
        clearTimeout(busy); this.callbacks.onBusy?.("cabling", null);
        this.looks.show(all());
        this.preparingCabling = false; this.cablingShown = !!this.drawing?.layers?.has(CABLING);
        if (this.drawing) this.update(this.drawing);
      });
    })();
  }
  /** Build the programs of these (a person), before they are first drawn. */
  async build(list: Pass[]) { await this.looks.want(list, Turn.Person); this.looks.show(list); }
  /** Everything in the view is drawn with its own look; `missing`: something is not (the two differ for a frame after a change). */
  get look() { return { full: this.looks.full && !this.preparingCabling && !this.fullPending, missing: this.lost || this.looks.missing || this.preparingCabling, first: this.looks.early }; }
  /** The full look is there: what may be needed next is built. */
  settled() { this.warmCabling(); }
  private buildRoom(r: RoomDimensions) {
    clearObjects(this.room); this.wallGroups.length = 0;
    const {width:w, depth:d, height:h} = r;
    const longest = Math.max(w,d,h);
    // Openings have plan dimensions only. Heights below are cutaway drawing conventions.
    const t = Math.min(.10,Math.min(w,d)*.018), sill=h*.34, head=h*.77, doorHead=Math.min(h*.82, 2.4);
    const base = 0xd5d6ce, plaster=0xb8c1bd, trim=0x899b96;
    // the floor slab under the room and its walls: the outline grown by the wall thickness
    const shape = new THREE.Shape(outlineOutside(r, t).map(([x,y]) => new THREE.Vector2(x,y)));
    const slab = this.floorSlab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .075, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: base, roughness: .91 }));
    slab.rotation.x = -Math.PI / 2; slab.position.y = -.075; slab.receiveShadow = true; this.room.add(slab);
    {
      const glass = this.glassFloor = slab.clone();
      glass.material = new THREE.MeshStandardMaterial({ color: base, roughness: .91, transparent: true, opacity: LIGHTING.cabling.floor_opacity });
      glass.visible = false; this.room.add(glass);
    }
    // Each wall is built in its own frame: x along the wall from its first corner, y up, z outward through its thickness.
    const walls = roomWalls(r), n = walls.length, win = openingSpan(r, "window"), door = openingSpan(r, "door")!;
    const part = (g: THREE.Group, x0: number, x1: number, y0: number, y1: number, color: number, z0 = 0, z1 = t) => {
      if (x1 - x0 <= 0 || y1 - y0 <= 0 || z1 - z0 <= 0) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshStandardMaterial({ color, roughness: .91 }));
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); mesh.receiveShadow = true; g.add(mesh);
    };
    for (const wall of walls) {
      const g = new THREE.Group();
      g.position.copy(world([wall.a[0], wall.a[1], 0])); g.rotation.y = Math.atan2(wall.along[1], wall.along[0]);
      this.wallGroups.push({ wall, group: g }); this.room.add(g);
      // the outer corners are closed by running each wall on to where its outer face meets its neighbour's
      const turn = (a: RoomWall, b: RoomWall) => Math.atan2(a.along[0] * b.along[1] - a.along[1] * b.along[0], a.along[0] * b.along[0] + a.along[1] * b.along[1]);
      const before = Math.max(0, t * Math.tan(turn(walls[(wall.index + n - 1) % n], wall) / 2)), after = Math.max(0, t * Math.tan(turn(wall, walls[(wall.index + 1) % n]) / 2));
      for (const [from, to] of wallRuns(r, wall)) part(g, from < 1e-9 ? -before : from, to > wall.length - 1e-9 ? wall.length + after : to, 0, h, plaster);
      if (win?.wall.index === wall.index) {
        const a = win.from, b = win.to, sash = t * .34;
        part(g, a, b, 0, sill, plaster); part(g, a, b, head, h, plaster);
        for (const y of [sill, head - sash]) part(g, a, b, y, y + sash, trim);
        for (const x of [a, (a + b) / 2 - sash / 2, b - sash]) part(g, x, x + sash, sill, head, trim);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(b - a, head - sill), new THREE.MeshStandardMaterial({color:0x99bcb4,transparent:true,opacity:.27,roughness:.3,side:THREE.DoubleSide,depthWrite:false}));
        glass.position.set((a + b) / 2, (sill + head) / 2, t / 2); g.add(glass);
      }
      if (door.wall.index === wall.index) part(g, door.from, door.to, doorHead, h, plaster);
    }
    // the floor's edge, open at the doorway, and the door's swing
    const edge = (wall: RoomWall, s: number, z: number, inwardBy = 0) => world([wall.a[0] + wall.along[0] * s + wall.inward[0] * inwardBy, wall.a[1] + wall.along[1] * s + wall.inward[1] * inwardBy, z]);
    for (const wall of walls) for (const [from, to] of wallRuns({ ...r, window: null }, wall)) this.room.add(line([edge(wall, from, .006), edge(wall, to, .006)], 0x728176));
    const swing = (hinge: number, radius: number, sense: 1 | -1) => {
      const arc: THREE.Vector3[] = [];
      for (let i=0;i<=32;i++) { const angle=i*Math.PI/64; arc.push(edge(door.wall, hinge + sense * radius * Math.cos(angle), .007, radius * Math.sin(angle))); }
      this.room.add(line(arc,0x9aaa99),line([edge(door.wall, hinge, .008),arc[arc.length-1]],0x627965));
    };
    const clear = door.to - door.from;
    if (clear >= DOUBLE_DOOR) { swing(door.from, clear / 2, 1); swing(door.to, clear / 2, -1); } else swing(door.from, clear, 1);
    const step = Math.max(1,Math.ceil(longest/30));
    const grid=new THREE.Group();grid.name="room-grid";grid.visible=this.gridVisible;this.room.add(grid);
    for (let x=step;x<w;x+=step) for (const [a,b] of roomChords(r, x)) grid.add(line([world([x,a,.002]),world([x,b,.002])],0xbec7bc));
    for (let y=step;y<d;y+=step) for (const [a,b] of roomChords(r, y, true)) grid.add(line([world([a,y,.002]),world([b,y,.002])],0xbec7bc));
    this.shadow.target.position.set(w/2,0,-d/2);
    this.shadow.position.copy(this.shadow.target.position).add(new THREE.Vector3(-longest,longest*1.8,longest*.6));
    this.fitKeyShadow(w,d,h);
  }
  /** The room key's shadow frustum fitted to the room's box as the light sees it (square, so the person's filter, which works in
   *  metres per texel, holds along both axes), grown by [key] fit_margin; its depth bias given in metres. */
  private fitKeyShadow(w: number, d: number, h: number) {
    const m = LIGHTING.key.fit_margin, view = new THREE.OrthographicCamera();
    view.position.copy(this.shadow.position); view.lookAt(this.shadow.target.position); view.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const x of [-m, w + m]) for (const y of [-m, h + m]) for (const z of [m, -d - m]) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(view.matrixWorldInverse));
    const cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2, half = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2;
    // the frustum is centred on the light's axis: shift the light and its target sideways onto the box's centre
    const shift = new THREE.Vector3(cx, cy, 0).transformDirection(view.matrixWorld).multiplyScalar(Math.hypot(cx, cy));
    this.shadow.position.add(shift); this.shadow.target.position.add(shift);
    const near = Math.max(.01, -box.max.z), far = -box.min.z, cam = this.shadow.shadow.camera;
    Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near, far });
    cam.updateProjectionMatrix();
    this.shadow.shadow.bias = -LIGHTING.key.bias / (far - near);
  }
  /** Something in the scene changed: the next render also redraws the shadow maps. */
  invalidate = () => { this.asked.scene++; this.fullPending = true; this.shadowsDirty = true; this.looks.dirty = true; this.schedule(); };
  /** Only the look of things changed (Change `look`): the next render is a whole one and keeps the shadow maps. */
  invalidateLook = () => { this.asked.look++; this.fullPending = true; this.looks.dirty = true; this.schedule(); };
  /** A step of something being dragged: drawn as a moving camera is (invalidateView: the lower pixel ratio from the second step,
   *  sharp again `settleMs` after the last), with the shadow maps redrawn, as what is dragged casts a shadow. */
  invalidateDrag = () => { this.shadowsDirty = true; this.invalidateView(); };
  /** Only the camera moved (orbit, zoom, the eye's look, a glide): the next render keeps the shadow maps (no light and
   *  no shadow caster moved, and the shadow cameras do not follow the view). A camera that keeps moving (a second
   *  move within `settleMs`) is drawn at a lower pixel ratio, and sharp again once it has been still for `settleMs`;
   *  one step (a preset, a fit) stays sharp. Live pages are paused once the movement has lasted `pauseMs`. */
  invalidateView = () => {
    this.asked.view++; this.fullPending = true; this.looks.unveil();
    const now = performance.now();
    if (now - this.lastView < RoomOrbit.settleMs) {
      if (!this.moving) { this.moving = true; this.movingSince = now; }
      if (!this.paused && now - this.movingSince >= RoomOrbit.pauseMs) { this.paused = true; this.onMotion?.(true); }
    }
    this.lastView = now;
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.moving = false; this.fullPending = true; this.schedule();
      if (this.paused) { this.paused = false; this.onMotion?.(false); }
    }, RoomOrbit.settleMs);
    this.schedule();
  };
  /** Only live pictures changed: one render at the next frame, without the shadow update and the label rebuild
   *  (merged into a full render if one is due). `screens`: nothing but the pictures of these sheets changed (the same
   *  materials, new pixels in their textures); such a render may draw these sheets alone (drawScreens). */
  invalidateContent = (rect?: [number, number, number, number], screens?: readonly THREE.Mesh[]) => {
    this.asked.content++;
    if (screens) for (const m of screens) this.contentScreens.add(m);
    else { this.contentOther = true; if (!this.timing) this.looks.dirty = true; }      // a screen's material may be another; people who move keep theirs
    if (!rect) this.contentWhole = true;
    else { const r = this.contentRect; this.contentRect = r ? [Math.min(r[0], rect[0]), Math.min(r[1], rect[1]), Math.max(r[2], rect[2]), Math.max(r[3], rect[3])] : rect; }
    this.schedule();
  };
  /** A picture-only render redraws only this part of the view (CSS px, x0 y0 x1 y1 from the top left), the rest of the
   *  kept drawing buffer (preserveDrawingBuffer) stands: the same camera draws the same pixels there. */
  private contentRect: [number, number, number, number] | null = null;
  private contentWhole = false;
  /** The sheets whose pictures changed since the last render, and whether anything else asked for a picture-only render. */
  private readonly contentScreens = new Set<THREE.Mesh>();
  private contentOther = false;
  /** The drawing buffer holds the last full render at the current size (false after a resize or a lost context). */
  private bufferValid = false;
  /** People moved (room-people-motion.ts): the next render redraws this part of the view as for live pictures, and is timed
   *  until the GPU has finished it (`peopleCost`). `shadows`: the shadow maps too. */
  invalidatePeople(rect: [number, number, number, number], shadows: boolean) {
    this.timing = "asked"; this.peopleShadows ||= shadows;
    this.invalidateContent(rect);
  }
  private peopleShadows = false;
  private timing: "asked" | "running" | null = null;
  private cost = 0;
  /** Milliseconds from the last render of moving people to its end on the GPU; null while it is asked for or running. */
  get peopleCost(): number | null { return this.timing ? null : this.cost; }
  /** The objects that draw nothing inside a part of the view (people out of it), hidden while only that part is redrawn. */
  outside?: (rect: [number, number, number, number]) => THREE.Object3D[];
  private timeRender() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now();
    this.timing = sync ? "running" : null; if (!sync) return;
    gl.flush();
    const poll = () => {
      const done = this.lost || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED, ms = performance.now() - t0;
      if (!done && ms < 5000) { setTimeout(poll, 4); return; }
      gl.deleteSync(sync); this.cost = ms; this.timing = null;
    };
    setTimeout(poll, 4);
  }
  /** The view is shown, can draw, and no part of it is being dragged. */
  get calm() { return this.visible && !this.lost && !!this.drawing && !this.grab && !this.looks.missing; }
  /** The camera is moving (every frame is drawn anyway). */
  get cameraMoving() { return this.moving; }
  /** The pixel ratio of a still view: the screen's, read again when the window moves to another screen or the page is zoomed
   *  (until 2026-12-02 read once: the 3D picture stayed blurred, or too large, until a reload). */
  private get sharpRatio() { return Math.min(devicePixelRatio, 2); }
  /** Draw again when the screen's pixel ratio is another. Chrome and Firefox report it as a change of the canvas's size in the
   *  screen's pixels, every browser as a change of the `resolution` it was at. */
  private watchRatio() {
    let at = devicePixelRatio, query: MediaQueryList | undefined;
    const look = () => { if (devicePixelRatio === at) return; at = devicePixelRatio; watch(); this.invalidateLook(); };
    const watch = () => { query?.removeEventListener("change", look); query = matchMedia(`(resolution: ${at}dppx)`); query.addEventListener("change", look); };
    watch();
    const sizes = new ResizeObserver(look);
    try { sizes.observe(this.renderer.domElement, { box: "device-pixel-content-box" }); } catch { /* Safari: the query alone */ }
    this.unwatchRatio = () => { query?.removeEventListener("change", look); sizes.disconnect(); };
  }
  private unwatchRatio = () => {};
  /** The one while the camera moves (at most 1: a quarter of the pixels at DPR 2). `?movingRatio=<0.5–2>` on a local
   *  installation only (measurements). */
  private readonly askedRatio = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? Number(new URLSearchParams(location.search).get("movingRatio")) : NaN;
  private get movingRatio() { return Math.min(this.sharpRatio, this.askedRatio >= .5 && this.askedRatio <= 2 ? this.askedRatio : 1); }
  static settleMs = 160;
  static pauseMs = 250;
  private moving = false;
  private paused = false;
  private lastView = -Infinity;
  private movingSince = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private shadowsDirty = true;
  private schedule() {
    if (this.frame || !this.visible || this.lost) return;
    this.frame = requestAnimationFrame(() => {
      this.frame=0;
      if (!this.visible || !this.drawing) return;
      const contentOnly = !this.fullPending, rect = contentOnly && !this.contentWhole ? this.contentRect : null;
      const screens = contentOnly && !this.contentOther && this.contentScreens.size ? [...this.contentScreens] : null;
      this.fullPending = false; this.contentRect = null; this.contentWhole = false; this.contentScreens.clear(); this.contentOther = false;
      this.draw(contentOnly, rect, screens);
    });
  }
  /** The drawing buffer at the pixel ratio for now (moving or still); the CSS size, and so frame placement, is unchanged. */
  private applyRatio(moving: boolean) {
    const ratio = moving ? this.movingRatio : this.sharpRatio;
    if (this.renderer.getPixelRatio() !== ratio) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(this.width, this.height, true); this.bufferValid = false; }
  }
  private draw(contentOnly = false, rect: [number, number, number, number] | null = null, screens: THREE.Mesh[] | null = null) {
    {
      if (!this.drawing) return;
      const camera=this.eyeActive?this.eyeCamera:this.camera;
      const cam=camera.position;
      for (const { wall, group: g } of this.wallGroups) {
        // a wall shows while the camera is on its inner side
        const visible = (cam.x - wall.a[0]) * wall.inward[0] + (-cam.z - wall.a[1]) * wall.inward[1] > 0;
        // walls cast no shadow: cutting one away leaves the shadow maps as they are
        if (g.visible !== visible) g.visible = visible;
      }
      this.applyRatio(this.moving);
      this.onDraw?.();
      for (const layer of this.layers) layer.beforeRender(camera, this.width, this.height);
      this.renders++;
      const t0 = performance.now();
      // the shadow maps are redrawn only when the scene changed (invalidate), never for a camera move or a picture
      this.renderer.shadowMap.autoUpdate = false;
      const shadows = this.renderer.shadowMap.needsUpdate = this.peopleShadows || (this.shadowsDirty && !contentOnly);
      this.peopleShadows = false; if (!contentOnly) this.shadowsDirty = false;
      if (shadows) this.shadowRenders++;
      if (contentOnly && screens) {
        const why = this.aloneWhy(screens, camera, shadows);
        if (why === RoomOrbit.WAIT) {
          // the graphics chip has not answered yet whether something blended shows over the sheets: the pictures wait a frame
          this.renders--; this.waits++;
          for (const m of screens) this.contentScreens.add(m);
          if (rect) { const r = this.contentRect; this.contentRect = r ? [Math.min(r[0], rect[0]), Math.min(r[1], rect[1]), Math.max(r[2], rect[2]), Math.max(r[3], rect[3])] : rect; }
          else this.contentWhole = true;
          this.schedule();
          return;
        }
        if (!why) {
          this.contentRenders++; this.screenRenders++;
          const before = this.proving > 0 ? this.readBack() : null;
          this.drawScreens(screens, camera);
          this.afterRender?.(camera,this.width,this.height);
          this.renderMs += performance.now() - t0;
          if (before) this.prove(before, screens.length, "alone");
          return;
        }
        this.fallbacks[why] = (this.fallbacks[why] ?? 0) + 1;
      }
      if (contentOnly) {
        this.contentRenders++;
        const m = 2, x0 = Math.max(0, Math.floor(rect?.[0] ?? 0) - m), y0 = Math.max(0, Math.floor(rect?.[1] ?? 0) - m);
        const x1 = Math.min(this.width, Math.ceil(rect?.[2] ?? 0) + m), y1 = Math.min(this.height, Math.ceil(rect?.[3] ?? 0) + m);
        const part = !!rect && this.bufferValid && x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) < this.width * this.height * .6;
        if (part) { this.renderer.setScissor(x0, this.height - y1, x1 - x0, y1 - y0); this.renderer.setScissorTest(true); this.partRenders++; }
        // people out of the part take no vertex work (about 1 ms of the GPU each), unless the shadow maps need them
        const hidden = part && !shadows && this.outside ? this.outside([x0, y0, x1, y1]).filter(o => o.visible) : [];
        for (const o of hidden) o.visible = false;
        const undo = this.looks.swap(), before = this.proving > 0 && part ? this.readBack() : null;
        try { this.renderer.render(this.scene,camera); } finally { undo(); for (const o of hidden) o.visible = true; if (part) this.renderer.setScissorTest(false); }
        this.walked(camera);
        if (this.timing === "asked") this.timeRender();
        this.afterRender?.(camera,this.width,this.height);
        this.renderMs += performance.now() - t0;
        if (before) this.prove(before, 0, "part");
        return;
      }
      const undo = this.looks.swap();
      try { this.renderer.render(this.scene,camera); } finally { undo(); }
      this.walked(camera);
      if (this.timing === "asked") this.timeRender();
      this.bufferValid = true;
      this.afterRender?.(camera,this.width,this.height);
      this.renderMs += performance.now() - t0;
      // the objects drawn, by id, for scripts and checks (their models arrive one by one; `data-people` names the people)
      const shown = this.drawing.scene.instances.filter(i => this.drawing!.models.get(i.id)?.holder.visible && !this.looks.absent.has(i.id)).map(i => i.id).join(" ");
      if (shown !== this.shown) this.host.dataset.objects = this.shown = shown;
      if (this.labels) {
        const labels = document.createDocumentFragment();
        for (const i of this.drawing.scene.instances) {
          const model = this.drawing.models.get(i.id);
          if (!model || !model.holder.visible) continue;
          const h = model.asset.manifest.totals.bbox.max[2]-model.release.anchor[2];
          const v = world([i.x,i.y,h+.09]).project(camera);
          if (v.z < -1 || v.z > 1) continue;
          const tag=document.createElement("span"); tag.className="rv-orbit-tag"; tag.textContent=i.label;
          tag.dataset.instance=i.id;
          if (this.drawing.selected === i.id) tag.setAttribute("data-active","");
          tag.style.left=((v.x+1)*this.width/2)+"px"; tag.style.top=((1-v.y)*this.height/2)+"px"; labels.append(tag);
        }
        this.tags.replaceChildren(labels);
      }
      for (const layer of this.layers) layer.afterRender(camera, this.width, this.height);
      this.onLook?.();
    }
  }
  // ---- the picture-only render (picture-render.ts)
  /** `?pictureRender=part` on a local installation: every picture-only render is a part render of the whole scene, as until
   *  2026-12-03 (measurements compare the two); `unguarded`: sheets are drawn alone even where something blended or unordered
   *  overlaps them (the pixel proof's control: it must find the difference). */
  private readonly pictureMode = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? new URLSearchParams(location.search).get("pictureRender") : null;
  /** Renders that walked the whole scene (full and part renders), and the camera of the last one as it was then. */
  private walks = 0;
  private readonly walkedView = { camera: null as THREE.Camera | null, world: new THREE.Matrix4(), projection: new THREE.Matrix4() };
  private walked(camera: THREE.Camera) {
    this.walks++;
    this.walkedView.camera = camera; this.walkedView.world.copy(camera.matrixWorld); this.walkedView.projection.copy(camera.projectionMatrix);
  }
  /** What the scene holds besides the sheets, as found once after each walk (nothing else is drawn until the next one): the lights
   *  three lists for the camera, and the verdict for the sheets of that time. */
  private aloneScan: { walk: number; key: string; why: string | null; lights: THREE.Light[]; query: WebGLQuery[] | null; shows: boolean | null; frames: number } | null = null;
  /** aloneWhy: ask again at the next frame. */
  private static readonly WAIT = "wait";
  /** Why these sheets may not be drawn alone over the kept picture now, null if they may, or WAIT (picture-render.ts). */
  private aloneWhy(screens: readonly THREE.Mesh[], camera: THREE.Camera, shadows: boolean): string | null {
    if (this.pictureMode === "part") return "part renders asked for";
    if (this.lost || !this.bufferValid) return "no whole picture kept";       // after a resize, a new pixel ratio, a lost context
    if (shadows || this.shadowsDirty) return "shadow maps due";
    if (!this.looks.full) return "not everything in its own look";
    // the camera as at the last walk (its depth buffer is the one kept)
    if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    const v = this.walkedView;
    if (v.camera !== camera || !v.world.equals(camera.matrixWorld) || !v.projection.equals(camera.projectionMatrix)) return "camera moved";
    const key = screens.map(m => m.id + ":" + (m.material as THREE.Material).id).join(",");
    if (this.aloneScan?.walk !== this.walks || this.aloneScan.key !== key) {
      const t = performance.now();
      this.dropQuery();
      this.aloneScan = { walk: this.walks, key, ...this.scanAlone(screens, camera), shows: null, frames: 0 };
      this.scanMs += performance.now() - t; this.scans++;
    }
    const scan = this.aloneScan;
    if (scan.why || !scan.query) return scan.why;
    if (scan.shows === null) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (scan.query.every(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))) scan.shows = scan.query.some(q => !!gl.getQueryParameter(q, gl.QUERY_RESULT));
      else return ++scan.frames > RoomOrbit.queryFrames ? "no answer from the graphics chip in time" : RoomOrbit.WAIT;
    }
    if (scan.shows) this.fellBackFor = this.askedAbout;
    return scan.shows ? "a blended object shows over a picture screen" : null;
  }
  /** Frames a picture waits for the occlusion query before it is drawn by a part render. */
  private static readonly queryFrames = 4;
  private dropQuery() { const gl = this.renderer.getContext() as WebGL2RenderingContext; if (!this.lost) for (const q of this.aloneScan?.query ?? []) gl.deleteQuery(q); }
  private scanAlone(screens: readonly THREE.Mesh[], camera: THREE.Camera): { why: string | null; lights: THREE.Light[]; query: WebGLQuery[] | null } {
    const lights: THREE.Light[] = [], sheets: Seen[] = [], others: Other[] = [], objects: THREE.Object3D[] = [], own = new Set<THREE.Object3D>(screens), pictures = new Set<THREE.Texture>();
    const w = this.width, h = this.height, no = (why: string) => ({ why, lights, query: null });
    for (const mesh of screens) {
      const m = mesh.material;
      if (Array.isArray(m) || hazardOf(m) || m.side !== THREE.FrontSide && m.side !== THREE.DoubleSide) return no("a picture screen is not drawn as an opaque surface");
      if (!mesh.layers.test(camera.layers)) return no("a picture screen is not drawn");
      for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (!n.visible) return no("a picture screen is not drawn");
      for (const t of [(m as THREE.MeshStandardMaterial).emissiveMap, (m as THREE.MeshStandardMaterial).map]) if (t) pictures.add(t);
      mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
      const points = projectPoints(mesh.geometry.attributes.position!, mesh.matrixWorld, camera, w, h);
      sheets.push({ extent: extentOf(mesh.geometry.boundingBox!, mesh.matrixWorld, camera, w, h, 2),
        rows: points ? rowsOf(points, mesh.geometry.index?.array ?? null, RoomOrbit.sheetBands, 2) : [[-Infinity, -Infinity, Infinity, Infinity]] });
    }
    const view: Extent = { x0: 0, y0: 0, x1: w, y1: h, near: -Infinity, far: Infinity }, p = new THREE.Vector3(), box = new THREE.Box3();
    this.scene.traverseVisible(o => {
      if (!o.layers.test(camera.layers)) return;
      if ((o as THREE.Light).isLight) { lights.push(o as THREE.Light); return; }
      if (own.has(o)) return;
      const drawn = o as THREE.Mesh;
      if (!drawn.material || !(drawn.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite)) return;
      for (const m of Array.isArray(drawn.material) ? drawn.material : [drawn.material]) {
        const shares = [(m as THREE.MeshStandardMaterial).emissiveMap, (m as THREE.MeshStandardMaterial).map].some(t => !!t && pictures.has(t));
        const hazard = shares ? "shares" : hazardOf(m);
        if (!hazard) continue;
        let extent: Extent;
        if ((o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite) extent = EVERYWHERE;
        else if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
          // posed, a body reaches past its bind-pose box: its bones as posed and what can hang about them (a person's lashes, the
          // eyes' wet line and glasses are blended); coarse, as what is blended is asked about anyway
          const bones = (o as THREE.SkinnedMesh).skeleton?.bones ?? [];
          box.makeEmpty(); for (const b of bones) box.expandByPoint(p.setFromMatrixPosition(b.matrixWorld));
          extent = bones.length ? extentOf(box.expandByScalar(.35), IDENTITY, camera, w, h, 8) : EVERYWHERE;
        } else {
          const g = drawn.geometry as THREE.BufferGeometry, instanced = drawn as THREE.InstancedMesh;
          if (instanced.isInstancedMesh) { instanced.boundingBox ?? instanced.computeBoundingBox(); box.copy(instanced.boundingBox!); }
          else { g.boundingBox ?? g.computeBoundingBox(); box.copy(g.boundingBox!); }
          extent = extentOf(box, o.matrixWorld, camera, w, h, 2 + ((m as { linewidth?: number }).linewidth ?? 0));
        }
        others.push({ extent, hazard }); objects.push(o);
      }
    });
    if (this.pictureMode === "unguarded") return { why: null, lights, query: null };
    const verdict = aloneVerdict(sheets, others, view), name = (o: THREE.Object3D) => (o.name || o.parent?.name || o.type);
    if (verdict.why) { this.fellBackFor = name(objects[verdict.at]!); return no(verdict.why); }
    // a person's blended parts (lashes, the eyes' wet line, glasses) were judged by the box of their bones: now by their vertices as
    // posed (blend shapes and bones), without touching the mesh's own box
    const posed = new Map<THREE.Object3D, Extent>();
    const asks = verdict.ask.flatMap(a => {
      const o = objects[a.at]!;
      if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return [a];
      let e = posed.get(o);
      if (!e) {
        const skinned = o as THREE.SkinnedMesh, n = skinned.geometry.attributes.position?.count ?? 0;
        box.makeEmpty(); for (let i = 0; i < n; i++) box.expandByPoint(skinned.getVertexPosition(i, p));
        posed.set(o, e = extentOf(box, o.matrixWorld, camera, w, h, 1));
      }
      const sheet = sheets[a.sheet]!, rect = e.near < sheet.extent.far ? cover(e, sheet.rows) : null;
      return rect && rect[2] > Math.max(0, rect[0]) && rect[3] > Math.max(0, rect[1]) && rect[0] < w && rect[1] < h ? [{ ...a, rect }] : [];
    });
    if (!asks.length) return { why: null, lights, query: null };
    this.askedAbout = [...new Set(asks.map(a => name(objects[a.at]!)))].slice(0, 3).join(", ");
    const queries: WebGLQuery[] = [];
    for (const i of new Set(asks.map(a => a.sheet))) {
      const mine = asks.filter(a => a.sheet === i), rect: Rect = [Infinity, Infinity, -Infinity, -Infinity];
      for (const a of mine) { rect[0] = Math.min(rect[0], a.rect[0]); rect[1] = Math.min(rect[1], a.rect[1]); rect[2] = Math.max(rect[2], a.rect[2]); rect[3] = Math.max(rect[3], a.rect[3]); }
      const q = this.askShows([...new Set(mine.map(a => objects[a.at]!))], rect, camera, lights);
      if (q) queries.push(q);
    }
    return { why: null, lights, query: queries };
  }
  /** Rows a picture sheet's outline is held in (picture-render.ts rowsOf). */
  private static readonly sheetBands = 24;
  /** Asks the graphics chip whether any of these objects shows anywhere in `rect` (CSS px from the top left) of the kept picture:
   *  each drawn with its own program (so at the depth a whole render gives it), without colour and without writing depth, tested
   *  "less or equal" against the kept depth, under an occlusion query. None shows: where the sheets are drawn again, a whole render
   *  would draw nothing of them over the sheets either (their depth there is the opaque depth, and none passes it). The answer
   *  comes a frame or more later. */
  private askShows(objects: readonly THREE.Object3D[], rect: [number, number, number, number], camera: THREE.Camera, lights: readonly THREE.Light[]): WebGLQuery | null {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, r = this.renderer, L = RoomOrbit.screenLayer;
    const x0 = Math.max(0, Math.floor(rect[0])), y0 = Math.max(0, Math.floor(rect[1])), x1 = Math.min(this.width, Math.ceil(rect[2])), y1 = Math.min(this.height, Math.ceil(rect[3]));
    const query = gl.createQuery();
    if (!query) return null;
    if (x1 <= x0 || y1 <= y0) { gl.deleteQuery(query); return null; }
    const kept: [THREE.Material, boolean, boolean, THREE.DepthModes][] = [], mask = camera.layers.mask, clear = r.autoClear;
    for (const o of objects) {
      for (const m of Array.isArray((o as THREE.Mesh).material) ? (o as THREE.Mesh).material as THREE.Material[] : [(o as THREE.Mesh).material as THREE.Material])
        if (!kept.some(k => k[0] === m)) { kept.push([m, m.colorWrite, m.depthWrite, m.depthFunc]); m.colorWrite = false; m.depthWrite = false; m.depthFunc = THREE.LessEqualDepth; }
      o.layers.enable(L);
    }
    for (const l of lights) l.layers.enable(L);
    camera.layers.set(L); r.autoClear = false;
    r.setScissor(x0, this.height - y1, x1 - x0, y1 - y0); r.setScissorTest(true);
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query);
    try { r.render(this.scene, camera); }
    finally {
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      r.setScissorTest(false); camera.layers.mask = mask; r.autoClear = clear;
      for (const [m, colour, depth, func] of kept) { m.colorWrite = colour; m.depthWrite = depth; m.depthFunc = func; }
      for (const o of objects) o.layers.disable(L);
      for (const l of lights) l.layers.disable(L);
    }
    this.queries++;
    return query;
  }
  private queries = 0;
  private waits = 0;
  private askedAbout = "";
  /** Why picture-only renders drew the whole scene (part renders) instead of the sheets alone, by reason, and the object that
   *  last ruled the sheets out (checks, measurements). */
  private readonly fallbacks: Record<string, number> = {};
  private fellBackFor = "";
  /** Scans of the scene for the picture-only render, and their time (ms). */
  private scans = 0;
  private scanMs = 0;
  /** Draws these sheets alone into the kept drawing buffer: nothing is cleared, the camera and everything else stand as at the
   *  last walk, so each sheet passes the depth test exactly where it was seen then and what stands in front of it stays. three
   *  draws what is on the camera's layers: for this render the sheets, and the lights it lists for the camera in a whole render,
   *  in the same order, so every program and uniform is the one of a whole render (light-table.ts). */
  private drawScreens(screens: readonly THREE.Mesh[], camera: THREE.Camera) {
    const L = RoomOrbit.screenLayer, r = this.renderer, mask = camera.layers.mask, clear = r.autoClear, lights = this.aloneScan!.lights;
    for (const l of lights) l.layers.enable(L);
    for (const m of screens) m.layers.enable(L);
    camera.layers.set(L); r.autoClear = false;
    try { r.render(this.scene, camera); }
    finally { camera.layers.mask = mask; r.autoClear = clear; for (const m of screens) m.layers.disable(L); for (const l of lights) l.layers.disable(L); }
  }
  /** The layer of a picture-only render (shader-queue.ts has 30). */
  private static readonly screenLayer = 29;
  private screenRenders = 0;
  /** What asked for a render, by kind (checks and measurements). */
  private readonly asked = { scene: 0, look: 0, view: 0, content: 0 };
  /** Test hook (local installations): each of the next `n` renders that draw sheets alone (or, where they may not, part renders
   *  for pictures) is followed, in the same task, by a whole render, and the two pictures are compared pixel by pixel (proofs). */
  proveAlone(n: number) { this.proving = n; this.proofs.length = 0; }
  private proving = 0;
  readonly proofs: { kind: "alone" | "part"; w: number; h: number; ratio: number; sheets: number; moving: boolean; drawn: number; differ: number; elsewhere: number; most: number; box: number[] | null }[] = [];
  private readBack() { const gl = this.renderer.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; }
  /** `drawn`: pixels the render changed; `differ`: pixels where it and the whole render differ, `elsewhere` of them where the render
   *  changed nothing (something else is not as a whole render draws it now, such as eyes that moved less than a step). */
  private prove(before: Uint8Array, sheets: number, kind: "alone" | "part") {
    this.proving--;
    const gl = this.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, alone = this.readBack();
    this.draw(false);
    const whole = this.readBack(), box = [Infinity, Infinity, -Infinity, -Infinity];
    let drawn = 0, differ = 0, elsewhere = 0, most = 0;
    for (let i = 0; i < whole.length; i += 4) {
      let d = 0, c = 0;
      for (let k = 0; k < 4; k++) { d = Math.max(d, Math.abs(alone[i + k]! - whole[i + k]!)); c = Math.max(c, Math.abs(alone[i + k]! - before[i + k]!)); }
      if (c) drawn++;
      if (!d) continue;
      differ++; most = Math.max(most, d); if (!c) elsewhere++;
      const x = (i / 4) % w, y = Math.floor(i / 4 / w);
      box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x); box[3] = Math.max(box[3]!, y);
    }
    this.proofs.push({ kind, w, h, ratio: this.renderer.getPixelRatio(), sheets, moving: this.moving, drawn, differ, elsewhere, most, box: differ ? box : null });
  }
  dispose() {
    this.finishGrab(false);
    this.visible=false; this.unwatchRatio();
    cancelAnimationFrame(this.frame); cancelAnimationFrame(this.glide); clearTimeout(this.settle); this.ended = true; this.looks.dispose(); this.picturesBack();
    this.controls.dispose(); clearObjects(this.room); clearObjects(this.overlay); this.cabling.dispose();
    this.shadow.shadow.dispose(); this.ceilingShadow.shadow.dispose(); this.environment?.dispose(); this.table.dispose(); this.renderer.dispose();
    this.renderer.domElement.remove(); this.tags.remove();
  }
}
