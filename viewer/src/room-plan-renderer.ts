// A dimensioned, north-up floor drawing in CSS pixels. Its geometry is in room metres.
import { openingLabel, roomArea, roomOutline, shapeRuns, wallRunOn, type OpeningSpan } from "../../shared/room-shape.ts";
import { PERSON_SELECTION, roomPoint, seatedAt, type AssetPlace, type RoomPerson, type RoomPoint, type RoomRelease } from "../../shared/room.ts";
import type { SceneView, ViewAsset } from "../../shared/scene-view.ts";
import type { PlanCamera } from "./room-camera-state.ts";
import type { PlacedAsset } from "./room-assets-renderer.ts";
import type { JointValue } from "../../shared/pose.ts";
import { CABLING, planCabling, shownRelease, type CablingList } from "./room-cabling.ts";
import type { PadInput } from "./gamepad.ts";
import { ROOM_OBJECT, roomMarkAt } from "../../shared/room-design-names.ts";
import { ALT_KEY, metresText } from "./room-controls.ts";
import type { DesignLook, DesignStatus, WallGap } from "../../shared/room-design.ts";

type Point = [number, number];
const NS = "http://www.w3.org/2000/svg";
type Attributes = Record<string, string | number>;
function element<K extends keyof SVGElementTagNameMap>(tag: K, a: Attributes = {}, label?: string) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  if (label !== undefined) e.textContent = label;
  return e;
}
const line = (a: Point, b: Point, cls: string) => element("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: cls });
const label = (p: Point, text: string, cls: string) => element("text", { x: p[0], y: p[1], class: cls, "text-anchor": "middle", "dominant-baseline": "central" }, text);
const format = metresText;
const path = (d: string, cls: string) => element("path", { d, class: cls });
const meter = (x: number) => Number(x.toFixed(3));

export interface RoomMeasurement {
  points: [RoomPoint, RoomPoint]; label: string; parts?:[string,string];
  /** drawn as a measurement in the plan only: the 3D view draws this line itself (a viewing-check finding's sight line) */
  planOnly?: boolean;
}
export type RoomPlacement = Pick<AssetPlace, "x" | "y" | "yaw">;
export interface RoomViewCallbacks {
  onFocusChange?(part:string|null, mode:"plan"|"3d", selected:string|null, member?:string):void;
  onSelect(partId: string | null, memberId?: string, additional?: boolean): void;
  /** An asset dragged to a new place or turned. Without it (a page for viewing only) a drag on an asset pans the plan.
   *  `alone`: a part of a workstation moved without the rest of its workstation (the selected part with the panel's switch
   *  on, else with Alt held; Alt reverses the switch for one drag). */
  onPlace?(partId: string, placement: RoomPlacement, alone?: boolean): void;
  /** A standing person dragged to a new spot on the floor (east, north metres). Without it a drag on a person pans the plan. */
  onPersonPlace?(personId: string, spot: { x: number; y: number }): void;
  onAdjust?(partId:string,values:Record<string,JointValue>,version:number):void;
  onError?(message: string): void;
  /** Work in progress for the central progress card (null when done). */
  onBusy?(key: string, message: string | null): void;
}
export type Lighting = "day" | "lamps";
/** Design mode (room-design-look.ts): each object's status, how many of its decisions are not settled and its look (part
 *  ids and ROOM_OBJECT), the objects outlined, and the placement gaps of the object picked. */
export interface DesignShown { statuses: ReadonlyMap<string, { status: DesignStatus; left: number; look: DesignLook | null; late: boolean }>; outlined: ReadonlySet<string>; gaps: readonly (WallGap & { was?: number })[] }
export interface Drawing {
  focused?:string|null;
  scene: SceneView; releases: RoomRelease[]; models: Map<string, PlacedAsset>;
  selected: string | null; member: string | null; measurement: RoomMeasurement | null; hiddenParts?: ReadonlySet<string>; colours?:"natural"|"parts"|"evidence";
  /** day: the room's daylight; lamps: the room dimmed and the assets' lamps lit, so their light shows. */
  lighting?: Lighting;
  /** The information layers this viewer shows ("cabling"): an asset of a layer (cabling equipment) is drawn only then. */
  layers?: ReadonlySet<string>;
  /** The cabling layer's layer.list reply while it is shown (null until it has been read). */
  cabling?: CablingList | null;
  /** A drawing laid over the plan by a module of its own (the viewing check, assess-plan.ts): given the pixel of a room
   *  point and the plan's size in pixels, it returns its elements, which take no pointer. */
  overlay?: ((at: (x: number, y: number) => Point, size: Point) => SVGElement | null) | null;
  /** Design mode, while it is on. */
  design?: DesignShown | null;
  /** The selected part of a workstation moves alone (the panel's switch "The chair alone"): a drag moves it alone, an
   *  Alt-drag its whole workstation; else the other way round. */
  placeAlone?: boolean;
}
type Gesture = { pointer: number; start: Point; local: Point; pan: Point; moved: boolean; rotate: boolean; object?: ViewAsset; member?: string; person?: RoomPerson; alone?: boolean };

/** A part of a workstation put in another place or turn, and the rest of its workstation with it: every other part by the
 *  same turn about the moved part and the same shift (the plan's drag, the panel's Placement). A part of no workstation
 *  moves alone. */
export function moveGroup(assets: readonly ViewAsset[], part: ViewAsset, next: AssetPlace): Map<string, AssetPlace> {
  const top = part.path.length > 1 ? part.path[0] : undefined, d = next.yaw - part.yaw, r = d * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return new Map(assets.filter(a => a.id === part.id || (top !== undefined && a.path[0] === top)).map(a => [a.id, a.id === part.id ? next :
    { ...a, x: next.x + c * (a.x - part.x) - s * (a.y - part.y), y: next.y + s * (a.x - part.x) + c * (a.y - part.y), yaw: a.yaw + d }]));
}

let diagramIndex = 0;
export class RoomPlan {
  readonly svg = element("svg", { class: "rv-plan", role: "group", "aria-label": "Dimensioned room plan, north up" });
  private readonly uid = "rv-" + ++diagramIndex;
  private drawing?: Drawing;
  private width = 1;
  private height = 1;
  private scale = 1;
  private origin: Point = [0, 0];
  private zoom = 1;
  private pan: Point = [0, 0];
  private gesture: Gesture | null = null;
  private preview: AssetPlace | null = null;
  /** The dragged asset's preview and, for a part of a workstation, the rest of the workstation moved with it. */
  private moving = new Map<string, AssetPlace>();
  private personPreview: { id: string; x: number; y: number } | null = null;

  constructor(host: HTMLElement, private callbacks: RoomViewCallbacks) {
    host.append(this.svg);
    this.svg.addEventListener("pointerdown", this.down);
    this.svg.addEventListener("pointermove", this.move);
    this.svg.addEventListener("pointerup", this.up);
    this.svg.addEventListener("pointercancel", this.cancel);
    this.svg.addEventListener("wheel", this.wheel, { passive: false });
    this.svg.addEventListener("dblclick", e => { if (!(e.target as Element).closest("[data-instance]")) this.fit(); });
  }

  update(drawing: Drawing) {
    const object = this.gesture?.object;
    if (object) {
      const fresh = drawing.scene.assets.find(i => i.id === object.id);
      if (!fresh || ["release", "x", "y", "yaw"].some(k => fresh[k as keyof AssetPlace] !== object[k as keyof AssetPlace])) this.cancel();
    }
    this.drawing = drawing;
    this.paint();
  }
  resize(width: number, height: number) { this.width = width; this.height = height; this.paint(); }
  fit() { this.zoom = 1; this.pan = [0, 0]; this.paint(); }
  cameraState(): PlanCamera { return { center:this.local([this.width/2,this.height/2]),zoom:this.zoom }; }
  restoreCamera(state:PlanCamera) {
    this.zoom=state.zoom;this.pan=[0,0];this.layout();
    const [x,y]=this.pixel(...state.center);
    this.pan=[this.width/2-x,this.height/2-y];this.paint();
  }
  /** The zoom a person or a frame may reach. */
  private static zoomWithin = (zoom: number) => Math.min(7, Math.max(.35, zoom));
  /** A game controller at full deflection: the plan moves by this share of the view's shorter side per second and zooms by
   *  the power of e per second. */
  static PAD = { move: .8, zoom: 1.1, boost: 2.5 };
  /** One frame of a game controller (gamepad.ts): either stick moves the view over the plan (up is north), the triggers
   *  zoom about the middle of the view. Nothing while an object is dragged. Returns whether the plan moved. */
  steer(s: PadInput, dt: number): boolean {
    if (this.gesture || !this.drawing) return false;
    const P = RoomPlan.PAD, fast = s.boost ? P.boost : 1;
    const x = Math.max(-1, Math.min(1, s.move[0] + s.turn[0])), y = Math.max(-1, Math.min(1, s.move[1] + s.turn[1]));
    const px = P.move * Math.min(this.width, this.height) * dt * fast;
    const zoom = RoomPlan.zoomWithin(this.zoom * Math.exp(s.zoom * P.zoom * dt * fast));
    if (!x && !y && zoom === this.zoom) return false;
    const middle: Point = [this.width / 2, this.height / 2], at = this.local(middle);
    this.zoom = zoom; this.layout();
    const after = this.pixel(...at);
    this.pan = [this.pan[0] + middle[0] - after[0] - x * px, this.pan[1] + middle[1] - after[1] - y * px];
    this.paint();
    return true;
  }
  /** Zoom and pan so that a box of the room (metres: east, north) fills the part of the view that `cover` (pixels at the
   *  left and right edge) leaves free. Returns the camera it ends at. */
  frame(min: Point, max: Point, cover: { left: number; right: number }): PlanCamera {
    const margin = 70;
    this.zoom = 1; this.pan = [0, 0]; this.layout();
    const freeW = Math.max(160, this.width - cover.left - cover.right - 2 * margin), freeH = Math.max(160, this.height - 2 * margin);
    const wanted = Math.min(freeW / Math.max(.05, max[0] - min[0]), freeH / Math.max(.05, max[1] - min[1]));
    this.zoom = RoomPlan.zoomWithin(wanted / this.scale); this.layout();
    const [x, y] = this.pixel((min[0] + max[0]) / 2, (min[1] + max[1]) / 2);
    this.pan = [cover.left + (this.width - cover.left - cover.right) / 2 - x, this.height / 2 - y];
    this.paint();
    return this.cameraState();
  }
  cancel = () => {
    if (this.gesture && this.svg.hasPointerCapture(this.gesture.pointer)) this.svg.releasePointerCapture(this.gesture.pointer);
    this.gesture = null; this.preview = null; this.moving.clear(); this.personPreview = null; this.svg.classList.remove("rv-dragging"); this.paint();
  };

  private local([x, y]: Point): Point { return [(x - this.origin[0]) / this.scale, (this.origin[1] - y) / this.scale]; }
  private pixel = (x: number, y: number): Point => [this.origin[0] + x * this.scale, this.origin[1] - y * this.scale];
  private pointer = (e: MouseEvent): Point => { const rect = this.svg.getBoundingClientRect(); return [e.clientX - rect.left, e.clientY - rect.top]; };
  private down = (e: PointerEvent) => {
    if ((e.button !== 0 && e.button !== 1) || this.gesture || !this.drawing) return;
    const target = e.target as Element, hit = e.button === 0 ? target.closest<SVGElement>("[data-instance]") : null;
    const standing = e.button === 0 ? target.closest<SVGElement>("[data-person]")?.dataset.person : undefined;
    const person = standing ? this.drawing.scene.people.find(q => q.id === standing && q.stand) : undefined;
    const object = person ? undefined : this.drawing.scene.assets.find(i => i.id === hit?.dataset.instance);
    const p = this.pointer(e), member = target.closest<SVGElement>("[data-member]")?.dataset.member;
    const rotate = !!target.closest("[data-rotate]");
    this.gesture = { pointer: e.pointerId, start: p, local: this.local(p), pan: [...this.pan], moved: false, rotate, object, member, person };
    this.svg.setPointerCapture(e.pointerId);
    if (object && rotate) this.callbacks.onSelect(object.id);
    e.preventDefault();
  };
  private move = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.pointer !== e.pointerId) return;
    const p = this.pointer(e), dx = p[0] - g.start[0], dy = p[1] - g.start[1];
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true; this.svg.classList.add("rv-dragging");
    if (g.person && this.callbacks.onPersonPlace) {
      const [px, py] = this.local(p), st = g.person.stand!;
      this.personPreview = { id: g.person.id, x: meter(st.x + px - g.local[0]), y: meter(st.y + py - g.local[1]) };
    } else if (g.person || !g.object || !this.callbacks.onPlace) this.pan = [g.pan[0] + dx, g.pan[1] + dy];
    else {
      const [px, py] = this.local(p), i = g.object;
      if (g.rotate) {
        const delta = Math.atan2(py - i.y, px - i.x) - Math.atan2(g.local[1] - i.y, g.local[0] - i.x);
        const step = e.shiftKey ? 15 : 1;
        const yaw = ((Math.round((i.yaw + delta * 180 / Math.PI) / step) * step) % 360 + 360) % 360;
        this.preview = { ...i, yaw };
      } else this.preview = { ...i, x: meter(i.x + px - g.local[0]), y: meter(i.y + py - g.local[1]) };
      // a part of a workstation moves the workstation (the app sends the workstation's place): the rest of it follows
      // by the same turn about the dragged part and the same shift; the selected part with the panel's switch on moves alone,
      // and Alt held reverses that for this drag
      g.alone = i.path.length > 1 && (i.id === this.drawing!.selected && !!this.drawing!.placeAlone) !== e.altKey;
      this.moving = g.alone ? new Map([[i.id, this.preview]]) : moveGroup(this.drawing!.scene.assets, i, this.preview);
    }
    this.paint();
  };
  private up = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.pointer !== e.pointerId) return;
    const preview = this.preview, moved = this.personPreview;
    this.cancel();
    if (g.person) {
      if (moved && g.moved) this.callbacks.onPersonPlace?.(g.person.id, { x: moved.x, y: moved.y });
      this.callbacks.onSelect(PERSON_SELECTION + g.person.id, undefined, e.shiftKey);
      return;
    }
    if (preview && g.moved) {
      this.callbacks.onSelect(preview.id);
      this.callbacks.onPlace?.(preview.id, { x: preview.x, y: preview.y, yaw: preview.yaw }, g.alone);
    }
    else if (g.object && !g.moved && !g.rotate) this.callbacks.onSelect(g.object.id, g.member, e.shiftKey);
    else if (!g.object && !g.moved && e.button === 0) this.callbacks.onSelect(null);
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.gesture || !this.drawing) return;
    // Shift: forward and back, up and down the plan (as in the 3D view); macOS turns a Shift-wheel sideways
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      this.pan = [this.pan[0], this.pan[1] - d * (e.deltaMode === 1 ? 16 : 1)]; this.paint(); return;
    }
    const p = this.pointer(e), local = this.local(p);
    this.zoom = RoomPlan.zoomWithin(this.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? .035 : .0015)));
    this.layout();
    const after = this.pixel(...local);
    this.pan = [this.pan[0] + p[0] - after[0], this.pan[1] + p[1] - after[1]];
    this.paint();
  };

  private layout() {
    if (!this.drawing) return;
    const { room, assets } = this.drawing.scene;
    let x0 = 0, y0 = 0, x1 = room.width, y1 = room.depth;
    for (const i of assets) {
      // every asset, shown or not, so that switching a layer does not move the drawing
      const box = this.drawing.releases.find(r => r.id === i.release)?.footprint;
      if (!box) continue;
      for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) {
        const [wx, wy] = roomPoint(i, [x, y, 0]);
        x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx); y1 = Math.max(y1, wy);
      }
    }
    const small = this.width < 550 || this.height < 350;
    const padX = small ? 38 : Math.min(93, this.width * .085);
    const padY = small ? 47 : Math.min(86, this.height * .12);
    this.scale = Math.max(1, Math.min((this.width - padX * 2) / (x1 - x0), (this.height - padY * 2) / (y1 - y0))) * this.zoom;
    this.origin = [this.width / 2 - (x0 + x1) * .5 * this.scale + this.pan[0], this.height / 2 + (y0 + y1) * .5 * this.scale + this.pan[1]];
  }

  private paint() {
    if (!this.drawing || this.width <= 1 || this.height <= 1) return;
    const { scene, releases, models, selected, member } = this.drawing;
    this.layout();
    const { room } = scene, { width: w, depth: d } = room, s = this.scale, P = this.pixel;
    const [left, bottom] = P(0, 0), [right, top] = P(w, d);
    const outline = roomOutline(room), walls = scene.walls;
    const content = document.createDocumentFragment();
    this.svg.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
    this.svg.setAttribute("data-scale", String(s));
    const defs = element("defs"), step = s >= 32 ? .5 : s >= 14 ? 1 : 5;
    const grid = element("pattern", { id: this.uid + "-grid", width: step * 2 * s, height: step * 2 * s, x: left, y: bottom, patternUnits: "userSpaceOnUse" });
    const minor = step * s, major = 2 * minor;
    grid.append(path(`M${minor} 0V${major}M0 ${minor}H${major}`, "rv-minor"), path(`M0 ${major}V0H${major}`, "rv-major"));
    defs.append(grid); content.append(defs);
    // design mode: a fill for each look (an object with none keeps its own colours), its base and its stripe coloured by
    // room-view.css (two of each: in pixels for the floor, in metres for the objects, which are drawn in their own metres);
    // status badges over the objects, the picked one's placement gaps, outlines
    const design = this.drawing.design, badges = element("g", { class: "rv-dm-badges" }), fill = (look: DesignLook, metres = false) => `url(#${this.uid}-dm${metres ? "m" : ""}-${look})`;
    if (design) for (const look of ["deficient", "changed", "open", "partly", "waiting", "waiting-partly"] as const) for (const [unit, size] of [["", 8], ["m", 8 / s]] as const) {
      const p = element("pattern", { id: `${this.uid}-dm${unit}-${look}`, width: size, height: size, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
      p.append(element("rect", { width: size, height: size, class: "rv-dm-base rv-dm-" + look }), element("rect", { width: size / 2, height: size, class: "rv-dm-stripe rv-dm-" + look }));
      defs.append(p);
    }
    const floor = "M" + outline.map(p => P(p[0], p[1]).join(" ")).join("L") + "Z";
    content.append(element("path", { d: floor, class: "rv-floor" }));
    content.append(element("path", { d: floor, fill: `url(#${this.uid}-grid)` }));
    // the room's look (only something deficient, changed or waiting) on its walls, never over the floor
    const room_ = design?.statuses.get(ROOM_OBJECT), wallClass = "rv-wall" + (room_?.look ? " rv-dm-wall-" + room_.look : "");
    // each wall at its own thickness, outward from its inner face (as in 3D): a stretch that reaches a corner runs on to
    // meet its neighbour's outer face (wallRunOn), a stretch beside an opening ends square; never thinner than 3 px
    const tol = 1e-6;
    for (const wall of walls) {
      const t = Math.max(wall.thickness, 3 / s), [on0, on1] = wallRunOn(walls, wall.index);
      const at = (d: number, out = 0) => P(wall.a[0] + wall.along[0] * d - wall.inward[0] * out, wall.a[1] + wall.along[1] * d - wall.inward[1] * out).join(" ");
      for (const [from, to] of shapeRuns(scene, wall)) {
        const f0 = from <= tol ? from - on0 * t / wall.thickness : from, t1 = to >= wall.length - tol ? to + on1 * t / wall.thickness : to;
        content.append(element("path", { d: `M${at(from)}L${at(to)}L${at(t1, t)}L${at(f0, t)}Z`, class: wallClass }));
      }
    }
    // the room's badge (a click on it picks nothing: the room), named
    if (room_) { const [rx, ry] = P(...roomMarkAt(room)); badges.append(this.badge([rx, ry], room_.status, room_.left, false, room_.late, "Room"), label([rx + 13, ry + 4], "Room", "rv-dm-room-label")); }
    // the room outlined: along its walls, over them
    if (design?.outlined.has(ROOM_OBJECT)) content.append(element("path", { d: floor, class: "rv-dm-outline" }));
    // An opening is drawn in its wall's own frame: x along the wall from the opening's first end, -y into the room.
    const onWall = (span: OpeningSpan) => {
      const [x, y] = P(span.a[0], span.a[1]);
      return element("g", { transform: `translate(${x},${y}) rotate(${-Math.atan2(span.wall.along[1], span.wall.along[0]) * 180 / Math.PI})` });
    };
    // where a feature's name goes: outside the wall, beside the middle of the opening
    const outside = (span: OpeningSpan, by: number): Point => {
      // (outward: beyond the wall's outer face)
      const [x, y] = P((span.a[0] + span.b[0]) / 2, (span.a[1] + span.b[1]) / 2), past = by > 0 ? by + ((span.wall as { thickness?: number }).thickness ?? 0) * s : by;
      return [x - span.wall.inward[0] * past, y + span.wall.inward[1] * past];
    };
    // each window, then each door; the name is "Window" and "Door" while the room has one of a kind, else the opening's own
    const single = (kind: string) => scene.openings.filter(o => o.kind === kind).length === 1;
    for (const win of scene.openings) {
      if (win.kind !== "window") continue;
      // across its wall's thickness (outward is +y here), the glass along the middle
      const ww = (win.to - win.from) * s, g = onWall(win), T = Math.max(win.wall.thickness * s, 3);
      g.append(element("rect", { x: 0, y: 0, width: ww, height: T, class: "rv-window" }),
        line([0,T/2], [ww,T/2], "rv-window-mid"), line([ww/2,0], [ww/2,T], "rv-window-mid"));
      content.append(g);
      if (ww > 60) content.append(label(outside(win, -15), single("window") ? "Window" : openingLabel(win), "rv-feature"));
    }
    for (const door of scene.openings) {
      if (door.kind !== "door") continue;
      const dw = (door.to - door.from) * s, g = onWall(door), double = door.leaves === 2, r = double ? dw / 2 : dw;
      // one leaf hinged at the first end; a wide doorway (double_door) has two leaves meeting in the middle
      g.append(path(`M ${r} 0 A ${r} ${r} 0 0 0 0 ${-r}`, "rv-swing"), line([0,0], [0,-r], "rv-leaf"), line([0,0], [dw,0], "rv-threshold"));
      if (double) g.append(path(`M ${r} 0 A ${r} ${r} 0 0 1 ${dw} ${-r}`, "rv-swing"), line([dw,0], [dw,-r], "rv-leaf"));
      content.append(g);
      if (dw > 22) {
        const entry = label(outside(door, 19), single("door") ? "Door" : openingLabel(door), "rv-feature");
        entry.append(element("title", {}, door.wall.name.replace(/^./, c => c.toUpperCase()) + " doorway · " + format(door.to - door.from))); content.append(entry);
      }
    }
    // the dimensions outside the walls, however thick they are
    const clear = -29 - Math.max(0, ...walls.map(x => x.thickness)) * s;
    content.append(this.dimension([left, top], [right, top], clear, format(w)),
      this.dimension([left, top], [left, bottom], clear, format(d), true));
    if (!scene.assets.length) {
      const mid = P(w/2, d/2);
      content.append(label([mid[0],mid[1]-9], "FLOOR AREA", "rv-area-title"),
        label([mid[0],mid[1]+12], Math.round(roomArea(room)*100)/100 + " m²", "rv-area"));
    }
    const labels = element("g"), handles = element("g");
    const assets = scene.assets.map(i => this.moving.get(i.id) ?? i);
    // what a drag moves, outlined: the workstation a dragged or picked part belongs to as a whole, or the part alone (the
    // panel's switch on for the picked part, or a drag that moves it alone)
    const dragged = this.gesture?.moved ? this.gesture.object : undefined, picked = scene.assets.find(i => i.id === selected);
    const groupOf = dragged ?? picked, groupTop = groupOf && groupOf.path.length > 1 ? groupOf.path[0] : undefined;
    const alone = dragged ? !!this.gesture?.alone : !!(groupTop !== undefined && this.drawing.placeAlone);
    const outlinedGroup = groupTop === undefined ? [] : alone ? (!dragged || dragged.id === selected ? [] : [this.moving.get(dragged.id) ?? dragged])
      : scene.assets.filter(a => a.path[0] === groupTop).map(a => this.moving.get(a.id) ?? a);
    for (const i of assets) {
      const rel = releases.find(r => r.id === i.release);
      if (!rel || !shownRelease(rel, this.drawing.layers)) continue;
      const { min, max } = rel.footprint, [cx,cy] = P(i.x,i.y);
      const sel = i.id === selected, group = element("g", { "data-instance": i.id, role: "button", "aria-label": i.label, class: "rv-object",
        transform: `translate(${cx},${cy}) scale(${s},${-s}) rotate(${i.yaw})` });
      group.append(element("title", {}, i.label + " · " + rel.label));
      group.append(element("rect", { x: min[0], y: min[1], width: max[0]-min[0], height: max[1]-min[1], class: "rv-footprint" }));
      const model = models.get(i.id), look = design?.statuses.get(i.id)?.look, dmFill = look ? fill(look, true) : undefined;
      // outlined: a wide line in the outline's colour along every part's edge, under the parts, so that half of it shows round
      // the object's shape (as in the 3D view)
      const outlined = design?.outlined.has(i.id);
      if (model && model.release.id === i.release) {
        if (outlined) group.append(element("path", { d: model.planParts.filter(p => p.path).map(p => p.path).join(" "), class: "rv-dm-outline" }));
        for (const p of model.planParts) {
          if (p.path && (!this.drawing.hiddenParts || model.partVisible(p.id,this.drawing.hiddenParts))) group.append(element("path", { d: p.path, fill: dmFill ?? model.displayColour(p.id,this.drawing.colours??"natural")??p.fill, class: sel && member === p.id ? "rv-part rv-chosen" : "rv-part", "data-member": p.id }));
        }
      } else group.append(...outlined ? [element("rect", { x:min[0], y:min[1], width:max[0]-min[0], height:max[1]-min[1], class: "rv-dm-outline" })] : [], element("rect", { x:min[0], y:min[1], width:max[0]-min[0], height:max[1]-min[1], class: "rv-loading-shape" }));
      const corners = [roomPoint(i, [min[0],min[1],0]), roomPoint(i, [min[0],max[1],0]), roomPoint(i, [max[0],min[1],0]), roomPoint(i, [max[0],max[1],0])];
      const labelX = (Math.min(...corners.map(p => p[0]))+Math.max(...corners.map(p => p[0])))/2;
      let labelY = P(labelX, Math.min(...corners.map(p => p[1])))[1] + 14;
      if (labelY > this.height-20) labelY = P(labelX, Math.max(...corners.map(p => p[1])))[1]-15;
      const name = label([P(labelX,0)[0],labelY], i.label, sel ? "rv-object-label rv-active-label" : "rv-object-label");
      name.setAttribute("data-instance", i.id);
      name.dataset.above = String(P(labelX,Math.max(...corners.map(p=>p[1])))[1]-14);
      if (seatedAt(scene, i.id)) {
        const marker=element("g",{"data-instance":i.id});
        const person=element("g",{"data-member":"@operator","aria-label":"Operator controls for "+i.label,
          role:"button",tabindex:0,class:"rv-operator-marker",transform:`translate(${P(labelX,0)[0]},${labelY-16})`});
        person.append(element("title",{},"Operator controls for "+i.label),
          element("circle",{r:8,fill:"var(--rv-floor)",stroke:"var(--rv-teal)"}),
          element("circle",{cx:0,cy:-2.8,r:2.1,fill:"var(--rv-teal)"}),
          element("path",{d:"M-4 4C-4 0 4 0 4 4",fill:"none",stroke:"var(--rv-teal)","stroke-width":1.3}));
        person.addEventListener("keydown",e=>{
          if (e.key==="Enter" || e.key===" ") {e.preventDefault();this.callbacks.onSelect(i.id,"@operator",e.shiftKey);}
        });
        marker.append(person);handles.append(marker);
      }
      labels.append(name);
      const status = design?.statuses.get(i.id);
      if (status) {
        // at the far corner of its footprint, clear of its name and of an operator's mark under it
        const [bx, by] = P(Math.max(...corners.map(p => p[0])), Math.max(...corners.map(p => p[1])));
        const badge = this.badge([bx - 4, by + 4], status.status, status.left, i.id === selected, status.late, i.label);
        badge.setAttribute("data-instance", i.id); badges.append(badge);
      }
      if (sel) {
        const gap = 4/s, handle = 21/s, mid = (min[0]+max[0])/2;
        // a part of a workstation: its workstation is outlined (below), the part itself only faintly
        group.append(element("rect", { x:min[0]-gap,y:min[1]-gap,width:max[0]-min[0]+2*gap,height:max[1]-min[1]+2*gap,class:groupTop !== undefined && !alone ? "rv-member-bounds" : "rv-selected-bounds" }),
          line([mid,max[1]+gap],[mid,max[1]+handle],"rv-stem"));
        // Keep a large transparent hit target on touch without covering a visible component.
        const grip = element("g", { "data-rotate": i.id, class: "rv-rotation", role: "button", "aria-label": "Rotate " + i.label });
        grip.append(element("circle", {cx:mid,cy:max[1]+handle,r:12/s,fill:"transparent"}), element("circle", {cx:mid,cy:max[1]+handle,r:4.2/s,class:"rv-handle"}),
          element("title", {}, "Drag to rotate. Hold Shift for 15° steps." + (groupTop !== undefined ? " Hold " + ALT_KEY + (this.drawing.placeAlone ? " to turn the whole workstation." : " to turn it alone.") : "")));
        const topHandle=element("g", { "data-instance":i.id, transform:group.getAttribute("transform")! });
        topHandle.append(grip);
        handles.append(topHandle);
      }
      content.append(group);
    }
    if (outlinedGroup.length) content.append(this.groupOutline(outlinedGroup, scene, releases));
    // the cabling layer over the furniture (it takes no pointer: the furniture under it stays draggable)
    if (this.drawing.layers?.has(CABLING) && this.drawing.cabling) content.append(planCabling(this.drawing.cabling, P, s));
    // the standing people: shoulders, head and a nose tick toward the heading, at their spot on the floor
    for (const q of scene.people) {
      if (!q.stand) continue;
      const at = this.personPreview?.id === q.id ? { ...q.stand, ...this.personPreview } : q.stand, [cx, cy] = P(at.x, at.y);
      const sel = selected === PERSON_SELECTION + q.id;
      const g = element("g", { "data-person": q.id, role: "button", tabindex: 0, "aria-label": q.label, class: sel ? "rv-person rv-person-active" : "rv-person",
        transform: `translate(${cx},${cy}) scale(${s},${-s}) rotate(${at.heading})` });
      g.append(element("title", {}, q.label + " · standing"),
        element("ellipse", { cx: 0, cy: 0, rx: .13, ry: .24, class: "rv-person-body" }),
        element("circle", { cx: .02, cy: 0, r: .095, class: "rv-person-head" }),
        element("path", { d: "M.1 -.03L.17 0L.1 .03", class: "rv-person-nose" }));
      g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.callbacks.onSelect(PERSON_SELECTION + q.id, undefined, e.shiftKey); } });
      handles.append(g);
      const name = label([cx, cy + .3 * s + 12], q.label, sel ? "rv-object-label rv-active-label" : "rv-object-label");
      name.dataset.above = String(cy - .3 * s - 6); labels.append(name);
    }
    // design mode: the picked object's gaps to the walls its placement gives
    if (design) for (const g of design.gaps) content.append(this.gap(P(g.from[0], g.from[1]), P(g.to[0], g.to[1]), format(g.metres) + (g.was !== undefined ? " (was " + format(g.was) + ")" : "")));
    // only a measurement asked for draws a line; selecting an object draws none (its doorway clearance is in the panel)
    const measurement = this.drawing.measurement;
    if (measurement && !this.preview) content.append(this.measured(measurement.points.map(p => P(p[0],p[1])) as [Point,Point], measurement.label));
    // a module's own drawing (the viewing check: zone, eyes), over the measured line and under the names
    const over = this.drawing.overlay?.(P, [this.width, this.height]);
    if (over) content.append(over);
    content.append(labels, badges, handles, this.legend());
    this.svg.replaceChildren(content);
    this.arrangeNames(labels);
  }

  private arrangeNames(labels: SVGGElement) {
    // Keep the actual font's extents, endpoint marks and measuring line legible at any fit or zoom.
    const origin=this.svg.getBoundingClientRect();
    const reserved = [...this.svg.querySelectorAll<SVGGraphicsElement>(".rv-measure-label,.rv-endpoint,.rv-feature,.rv-handle,.rv-path-label,.as-plan-label")].map(e=>{
      const b=e.getBoundingClientRect(); return new DOMRect(b.left-origin.left,b.top-origin.top,b.width,b.height);
    });
    const ruler = this.svg.querySelector<SVGLineElement>(".rv-measure-line");
    const crossesRuler = (r: DOMRect) => {
      if (!ruler) return false;
      const x1=ruler.x1.baseVal.value,y1=ruler.y1.baseVal.value,x2=ruler.x2.baseVal.value,y2=ruler.y2.baseVal.value;
      if (Math.max(x1,x2)<r.left || Math.min(x1,x2)>r.right || Math.max(y1,y2)<r.top || Math.min(y1,y2)>r.bottom) return false;
      const side=(x:number,y:number)=>(x2-x1)*(y-y1)-(y2-y1)*(x-x1);
      const corners=[side(r.left,r.top),side(r.left,r.bottom),side(r.right,r.top),side(r.right,r.bottom)];
      return Math.min(...corners)<=0 && Math.max(...corners)>=0;
    };
    for (const name of labels.querySelectorAll("text")) {
      const b=name.getBBox(),x=name.x.baseVal[0].value,y=name.y.baseVal[0].value;
      const above=Number(name.dataset.above)-y, side=Math.min(36,b.width*.35);
      const candidates:Point[]=[[0,0],[0,above],[side,0],[-side,0],[side,above],[-side,above]];
      let placed=false;
      for (const [dx,dy] of candidates) {
        const r=new DOMRect(b.x+dx-3,b.y+dy-3,b.width+6,b.height+6);
        if (r.left<1 || r.right>this.width-1 || r.top<1 || r.bottom>this.height-1 || crossesRuler(r)) continue;
        if (reserved.some(o=>r.left<o.right && r.right>o.left && r.top<o.bottom && r.bottom>o.top)) continue;
        name.setAttribute("x",String(x+dx)); name.setAttribute("y",String(y+dy));
        reserved.push(r); placed=true; break;
      }
      if (!placed) name.remove();
    }
  }

  /** A dashed outline round parts of one workstation (or one part): the box round their footprints in the workstation's own
   *  frame (a part's room turn less its turn in the workstation), so that it turns with the workstation. */
  private groupOutline(parts: AssetPlace[], scene: SceneView, releases: RoomRelease[]) {
    const first = parts[0]!, local = (scene.tree.parts.get(first.id)?.part as { at?: { turn?: number } } | undefined)?.at?.turn ?? 0;
    const turn = (parts.length > 1 ? first.yaw - local : first.yaw) * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of parts) {
      const box = releases.find(r => r.id === i.release)?.footprint;
      if (!box) continue;
      for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) {
        const [wx, wy] = roomPoint(i, [x, y, 0]), u = c * wx + s * wy, v = -s * wx + c * wy;
        x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v);
      }
    }
    if (!Number.isFinite(x0)) return element("g");
    const gap = 6 / this.scale; x0 -= gap; y0 -= gap; x1 += gap; y1 += gap;
    const corner = (u: number, v: number) => this.pixel(c * u - s * v, s * u + c * v).join(" ");
    return element("path", { d: `M${corner(x0, y0)}L${corner(x1, y0)}L${corner(x1, y1)}L${corner(x0, y1)}Z`, class: "rv-group-bounds" });
  }
  /** Design mode's status badge of an object (room-view.css .rv-dm-badge): a round mark, the number of decisions left in it
   *  while some are unchecked; a red ring when something of it is overdue. A click picks its object. */
  private badge(at: Point, status: DesignStatus, left: number, active: boolean, late: boolean, name: string) {
    const g = element("g", { class: "rv-dm-badge", "data-status": status, transform: `translate(${at[0]},${at[1]})`, ...(active ? { "data-active": "" } : {}), ...(late ? { "data-late": "" } : {}) });
    const words: Record<DesignStatus, string> = { deficient: "something deficient", changed: "changed since checked", open: left + " unchecked", waiting: "something assigned", done: "all settled" };
    g.append(element("title", {}, name + ": " + words[status] + (late ? ", overdue" : "") + (status !== "open" && status !== "done" ? ", " + left + " not settled" : "")));
    if (late) g.append(element("circle", { r: (status === "done" ? 6 : 9) + 3, class: "rv-dm-late" }));
    g.append(element("circle", { r: status === "done" ? 6 : 9 }));
    const mark = status === "done" ? "M-2.6 .2l1.8 1.8 3.4-3.8" : status === "deficient" ? "M-3 -3l6 6M3 -3l-6 6" : status === "changed" ? "M0 -4.2v4.6M0 3.4v.4" : status === "waiting" ? "M0 -4.4V0l2.8 1.9" : "";
    if (mark) g.append(element("path", { d: mark }));
    else g.append(label([0, .5], String(left), "rv-dm-count"));
    return g;
  }
  /** A gap from an object to a wall: a line with its two ends marked and its length beside its middle. */
  private gap(a: Point, b: Point, text: string) {
    const g = element("g", { class: "rv-dm-gap" }), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) return g;
    const n: Point = [-(b[1] - a[1]) / len * 4, (b[0] - a[0]) / len * 4];
    // a light casing under the line, so that it reads on any fill
    for (const cls of ["rv-dm-gap-casing", "rv-dm-gap-line"])
      g.append(line(a, b, cls), line([a[0] - n[0], a[1] - n[1]], [a[0] + n[0], a[1] + n[1]], cls), line([b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], cls));
    if (len > 24) g.append(label([(a[0] + b[0]) / 2 + n[0] * 2.6, (a[1] + b[1]) / 2 + n[1] * 2.6], text, "rv-dm-gap-label"));
    return g;
  }

  private dimension(a: Point, b: Point, offset: number, text: string, vertical = false) {
    const g = element("g", {class:"rv-dimension"});
    const move = (p: Point, delta: number): Point => vertical ? [p[0]+delta,p[1]] : [p[0],p[1]+delta];
    const start = move(a,offset), end = move(b,offset);
    const mid: Point = [(start[0]+end[0])/2,(start[1]+end[1])/2];
    g.append(line(start,end,"rv-dim-line"));
    for (const p of [a,b]) {
      const [x,y] = move(p,offset);
      g.append(line(move(p,-8),move(p,offset-5),"rv-extension"),line([x-3,y+4],[x+3,y-4],"rv-dim-line"));
    }
    const t = label(mid, text, "rv-dim-label");
    if (vertical) t.setAttribute("transform", `rotate(-90 ${mid[0]} ${mid[1]})`);
    g.append(t);
    return g;
  }

  private measured([a,b]: [Point,Point], text: string) {
    const g = element("g", { class: "rv-measure", "aria-label": text });
    g.append(element("title", {}, text), line(a,b,"rv-measure-line"));
    for (const p of [a,b]) g.append(element("circle", {cx:p[0],cy:p[1],r:3,class:"rv-endpoint"}));
    const mid: Point = [(a[0]+b[0])/2,(a[1]+b[1])/2-10];
    g.append(label(mid,text,"rv-measure-label"));
    return g;
  }

  private legend() {
    const g = element("g", {class:"rv-legend"});
    const m = [0.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100].reduce((best,n) => n*this.scale<93 ? n : best,.01);
    const length = m*this.scale, x = 20, y = this.height-19;
    g.append(path(`M${x},${y-4}v4h${length}v-4`, "rv-scale"), label([x+length/2,y-10],m+" m","rv-scale-label"));
    const nx = this.width-25, ny = this.height-27;
    g.append(path(`M${nx},${ny-2}l-3,9l3,-2l3,2z`, "rv-north"),label([nx,ny-10],"N","rv-scale-label"));
    return g;
  }
}
