// Design mode in the room view (loaded when the Design switch is first pressed): what the views show of each object's design
// decisions (shared/room-design.ts). Each object is shaded by its look (shared designLook: its own colours when everything is
// settled; red, orange, amber, amber with white stripes, white, white with grey stripes) with thin dark lines along its edges, so
// that a white object reads against the light room (as in the accepted draft), and has a small status badge over it
// with the number of decisions unchecked (room-orbit-renderer.ts, room-plan-renderer.ts); the plan draws the picked object's
// placement gaps as dimensions. The room is never a floor of colour: only something deficient, changed or assigned colours its
// walls (its badge says the rest), so that the objects in it stay visible.
//
// The six looks are one program: a MeshStandardMaterial whose base colour is mixed with a stripe colour by world position,
// with a fixed program key; a solid look has a stripe colour equal to its base. Each coloured look also gives off a share of its
// own colour, so that the lighting view's dim room does not turn the statuses into browns; the white ones give off none, so that
// their shading shows the shapes. The edge lines: one LineBasicMaterial (the look's userData.edges; wear() in
// room-assets-renderer.ts adds them to the meshes, one geometry of lines a model's geometry). Colours: the --dm-* custom
// properties (room-view.css); the stripes' period, the share and the edges' angle and opacity: runtime-lighting.toml [design].
//
// Outlines (Silhouettes): the objects of a to-do group whose Show is pressed get a line round their silhouette, as in the
// accepted draft. Two passes while any object is outlined: the outlined meshes into a mask (copies sharing their geometry, no
// depth: the whole silhouette, also where something stands in front), then one pass over the view that colours the pixels
// outside a silhouette and within the line's width of it. The room has a channel of the mask to itself (green; the objects
// red), so that the objects in it keep their own lines when it is outlined too. Two programs, built through the shader queue
// (RoomOrbit.warmDesign).
import * as THREE from "three";
import { decisionState, designCounts, designLook, designObjects, designOf, designStatus, overdue, type DesignLook, type DesignScene, type DesignStatus, type WallGap } from "../../shared/room-design.ts";
import { DESIGN, ROOM_OBJECT } from "../../shared/room-design-names.ts";
import type { RoomRelease, RoomScene } from "../../shared/room.ts";
import { CABLING, type CablingLayer } from "../../shared/room-cabling.ts";
import { openingSpan, roomWalls } from "../../shared/room-shape.ts";
import type { DesignShown } from "./room-plan-renderer.ts";
import { LIGHTING } from "./room-lighting-params.ts";

/** The material of each look (an object with no look is drawn with its own), and of the edge lines on them. */
export type DesignMaterials = Record<DesignLook, THREE.Material> & { edges: THREE.LineBasicMaterial };
const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

let made: DesignMaterials | undefined;
/** The six materials and the edge lines' (made once a page; kept: the room's rebuilds and a placement's end never dispose them). */
export function designMaterials(): DesignMaterials {
  if (made) return made;
  const period = { value: LIGHTING.design.stripe_period };
  // the lines' parameters as the cabling's (toneMapped and fog off), so that they share its program when it is built
  const edges = new THREE.LineBasicMaterial({ color: new THREE.Color().setStyle(css("--dm-edge", "#4b4f56")), transparent: true, opacity: LIGHTING.design.edge_opacity, toneMapped: false, fog: false });
  edges.name = "design-edges"; edges.userData.kept = true;
  const lines = { material: edges, angle: LIGHTING.design.edge_angle };
  const one = (look: DesignLook, base: string, stripe: string, glow = true) => {
    const own = { value: glow ? LIGHTING.design.self_light : 0 };
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(base), roughness: .9, metalness: 0 });
    const colour = { value: new THREE.Color().setStyle(stripe) };
    m.name = "design-" + look; m.userData.kept = true; m.userData.edges = lines;
    m.onBeforeCompile = shader => {
      shader.uniforms.dmStripe = colour; shader.uniforms.dmPeriod = period; shader.uniforms.dmOwn = own;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvDmWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;\nuniform vec3 dmStripe;\nuniform float dmPeriod;\nuniform float dmOwn;")
        // stripes along the room's diagonal, their edges smoothed over a pixel: far away (a wall seen across the room) they blend
        // into an even tone instead of shimmering
        .replace("#include <color_fragment>", "#include <color_fragment>\nfloat dmS = (vDmWorld.x + vDmWorld.y + vDmWorld.z) / dmPeriod, dmW = min(fwidth(dmS), 0.5);\ndiffuseColor.rgb = mix(diffuseColor.rgb, dmStripe, smoothstep(0.5 - dmW, 0.5 + dmW, abs(fract(dmS) - 0.5) * 2.0));")
        // a share of its own colour given off: the status reads in a dim room too
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * dmOwn;");
    };
    m.customProgramCacheKey = () => "design-look";
    return m;
  };
  const open = css("--dm-open", "#f7f7f4"), grey = css("--dm-stripe", "#bfc5cc"), amber = css("--dm-delegated", "#f3bd4f"), red = css("--dm-deficient", "#d9473d"), orange = css("--dm-changed-fill", "#f2945a");
  return made = { deficient: one("deficient", red, red), changed: one("changed", orange, orange), open: one("open", open, open, false), partly: one("partly", open, grey, false),
    waiting: one("waiting", amber, amber), "waiting-partly": one("waiting-partly", amber, open), edges };
}


let outline: number | undefined;
/** The outline colour, as written in the page's CSS (sRGB). */
const outlineColour = () => outline ??= new THREE.Color().setStyle(css("--dm-outline", "#2563eb"), THREE.SRGBColorSpace).getHex(THREE.SRGBColorSpace);

/** Lines round the silhouettes of some meshes (see the top of this file). Made once a page, kept. */
export class Silhouettes {
  /** The mask: what the outlined meshes cover, at the drawing buffer's size. */
  readonly mask = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  /** The objects' and the room's material in the mask (one program; added, so that the two channels add up). */
  readonly maskMaterial = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
  readonly roomMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
  /** Raw: its program does not depend on the lights or the target it is drawn with (it is built with the room's, drawn without). */
  readonly line: THREE.RawShaderMaterial;
  /** A triangle over the whole view, drawn with `line`. */
  readonly quad: THREE.Mesh;
  private readonly maskScene = new THREE.Scene();
  private readonly lineScene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Each outlined mesh and its copy in the mask. */
  private copies = new Map<THREE.Mesh, THREE.Mesh>();
  private last = "";
  private moved = true;
  private readonly clear = new THREE.Color();
  constructor() {
    this.maskScene.matrixWorldAutoUpdate = false;
    this.line = new THREE.RawShaderMaterial({
      name: "design-outline", transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { mask: { value: this.mask.texture }, texel: { value: new THREE.Vector2(1, 1) }, width: { value: 1 }, colour: { value: new THREE.Color() } },
      vertexShader: "precision highp float; attribute vec3 position; varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      // sixteen samples round the pixel at the line's width and at half of it: the nearest covered one makes the line, the mask's
      // own soft edge (linear filtering) smooths it; inside the mask nothing
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D mask; uniform vec2 texel; uniform float width; uniform vec3 colour;
        void main() {
          vec2 inside = texture2D(mask, vUv).rg, near = vec2(0.0);
          for (int k = 0; k < 8; k++) {
            float a = float(k) * 0.7853982; vec2 d = vec2(cos(a), sin(a)) * texel * width;
            near = max(near, max(texture2D(mask, vUv + d).rg, texture2D(mask, vUv + d * 0.5).rg));
          }
          vec2 line = near * (1.0 - inside);
          float alpha = max(line.r, line.g);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(colour, alpha);
        }`,
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.line); this.quad.frustumCulled = false; this.lineScene.add(this.quad);
  }
  /** Outline these meshes from now on, the objects' and the room's (none: draw nothing). */
  set(objects: THREE.Mesh[], room: THREE.Mesh[] = []) {
    const wanted = new Map<THREE.Mesh, THREE.Material>([...room.map(m => [m, this.roomMaterial] as const), ...objects.map(m => [m, this.maskMaterial] as const)]);
    for (const [m, c] of this.copies) if (wanted.get(m) !== c.material) { this.maskScene.remove(c); this.copies.delete(m); }
    for (const [m, material] of wanted) if (!this.copies.has(m)) {
      const c = new THREE.Mesh(m.geometry, material); c.matrixAutoUpdate = false; c.frustumCulled = false;
      this.copies.set(m, c); this.maskScene.add(c);
    }
    this.moved = true;
  }
  get any() { return this.copies.size > 0; }
  /** Draw the lines into what the renderer draws to now (its scissor kept), after the view was drawn with `camera`. */
  draw(r: THREE.WebGLRenderer, camera: THREE.Camera) {
    if (!this.copies.size) return;
    const size = r.getDrawingBufferSize(new THREE.Vector2()), ratio = r.getPixelRatio();
    // the mask is drawn again only when the camera, the size or an outlined object's place (or whether it shows) is another
    const key = size.x + "," + size.y + "|" + camera.matrixWorld.elements.join() + (camera as THREE.OrthographicCamera).projectionMatrix.elements.join();
    let moved = this.moved || key !== this.last;
    for (const [m, c] of this.copies) {
      let shown = true; for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) { shown = false; break; }
      if (c.visible !== shown) { c.visible = shown; moved = true; }
      if (shown && !c.matrixWorld.equals(m.matrixWorld)) { c.matrixWorld.copy(m.matrixWorld); moved = true; }
    }
    const target = r.getRenderTarget(), alpha = r.getClearAlpha(), auto = r.autoClear;
    if (moved) {
      this.last = key; this.moved = false;
      if (this.mask.width !== size.x || this.mask.height !== size.y) this.mask.setSize(size.x, size.y);
      r.getClearColor(this.clear); r.setRenderTarget(this.mask); r.setClearColor(0x000000, 0); r.clear(true, false, false);
      r.autoClear = false;
      try { r.render(this.maskScene, camera); } finally { r.setClearColor(this.clear, alpha); r.setRenderTarget(target); }
    }
    const u = this.line.uniforms;
    u.texel!.value.set(1 / size.x, 1 / size.y); u.width!.value = LIGHTING.design.outline_width * ratio;
    (u.colour!.value as THREE.Color).setHex(outlineColour(), THREE.SRGBColorSpace).convertLinearToSRGB();
    r.autoClear = false;
    try { r.render(this.lineScene, this.flat); } finally { r.autoClear = auto; }
  }
  dispose() { this.mask.dispose(); this.maskMaterial.dispose(); this.roomMaterial.dispose(); this.line.dispose(); this.quad.geometry.dispose(); this.copies.clear(); }
}

type Shown = Map<string, { status: DesignStatus; left: number; look: DesignLook | null; late: boolean }>;
/** A placement gap as the plan draws it: with what it was when the placement was confirmed, if that was another. */
export type ShownGap = WallGap & { was?: number };
let last: { from: unknown[]; statuses: Shown; gaps: Map<string, readonly ShownGap[]> } | undefined;
/** The room's look on its walls: only what needs attention (deficient, changed, assigned); never on the floor. */
const wallLook = (look: DesignLook | null): DesignLook | null => look === "deficient" || look === "changed" ? look : look === "waiting" || look === "waiting-partly" ? "waiting" : null;
/** Each object's status (instances by id, and the room) and the placements' gaps, worked out again only when what they depend
 *  on is another (a simulation's lighting, a selection or a measurement keep them; a drag's step makes them anew, which is a
 *  few dozen numbers formatted). */
/** TEMPORARY (until piece E4 gives the viewer the scene's view): what design mode reads of a scene, from the flat scene. */
export function designSceneOf(scene: RoomScene): DesignScene {
  const floor = (scene.layers?.[CABLING] as CablingLayer | undefined)?.floor;
  const openings = (['door', 'window'] as const).flatMap(kind => { const s = openingSpan(scene.room, kind); return s ? [{ ...s, kind }] : []; });
  return { room: { ...scene.room, ...(floor && { raised_floor: { void: floor.void } }) }, walls: roomWalls(scene.room), openings, assets: scene.instances };
}
function designNow(scene: RoomScene, releases: readonly RoomRelease[]) {
  const from = [scene.instances, scene.room, scene.layers, releases];
  if (last && from.every((x, i) => x === last!.from[i])) return last;
  const stored = designOf(scene.layers?.[DESIGN]), statuses: Shown = new Map(), gaps = new Map<string, readonly ShownGap[]>(), today = new Date().toISOString().slice(0, 10);
  for (const o of designObjects(designSceneOf(scene), releases)) {
    const c = designCounts(stored[o.id], o.decisions), look = designLook(c);
    const late = o.decisions.some(d => overdue(decisionState(stored[o.id], d), today));
    statuses.set(o.id, { status: designStatus(c), left: c.total - c.settled, look: o.id === ROOM_OBJECT ? wallLook(look) : look, late });
    const placement = o.decisions.find(d => d.id === "placement");
    if (!placement?.gaps) continue;
    // changed since confirmed: each gap with what it was ("1.38 m to the north wall" in the value it was confirmed for)
    const s = decisionState(stored[o.id], placement), was = s.s === "open" ? s.was : undefined;
    gaps.set(o.id, placement.gaps.map(g => {
      if (!was) return g;
      const hit = new RegExp("(?:(\\d+\\.\\d\\d) m to|against) the " + g.wall + " wall").exec(was), then = hit ? (hit[1] ? +hit[1] : 0) : undefined;
      return then !== undefined && then.toFixed(2) !== g.metres.toFixed(2) ? { ...g, was: then } : g;
    }));
  }
  return last = { from, statuses, gaps };
}

/** What the views draw: each object's status (and its look, unless shading is off: the badges alone), the objects outlined,
 *  and the placement gaps of the object picked. */
export function designShown(scene: RoomScene, releases: readonly RoomRelease[], outlined: ReadonlySet<string>, selected: string | null, shaded = true): DesignShown {
  const now = designNow(scene, releases);
  return { statuses: shaded ? now.statuses : unshaded(now.statuses), outlined, gaps: selected ? now.gaps.get(selected) ?? [] : [] };
}
let plain: { of: Shown; to: Shown } | undefined;
const unshaded = (of: Shown) => plain?.of === of ? plain.to : (plain = { of, to: new Map([...of].map(([id, s]) => [id, { ...s, look: null }])) }).to;

let silhouettes: Silhouettes | undefined;
/** The page's one Silhouettes. */
export const designSilhouettes = () => silhouettes ??= new Silhouettes();
