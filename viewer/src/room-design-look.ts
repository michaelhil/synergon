// Design mode in the room view (loaded when the Design switch is first pressed): how each object looks by how many of its
// design decisions are taken (shared/room-design.ts), and the four materials it is drawn with.
//
// All confirmed (or not applicable): the object's own materials. Otherwise one of five materials shared by every mesh in the
// view: deficient (red), open (white), partly (white with grey stripes), delegated (amber) and delegated-partly (amber with white
// stripes). The five are one
// program: a MeshStandardMaterial whose base colour is mixed with a stripe colour by world position, with a fixed program key;
// a solid look has a stripe colour equal to its base. Colours: the --dm-* custom properties (room-view.css); the stripes'
// period: runtime-lighting.toml [design].
//
// Outlines (Silhouettes): the objects of a pressed legend row get a line round their silhouette, as in the accepted draft. Two
// passes while any object is outlined: the outlined meshes into a mask (copies sharing their geometry, no depth: the whole
// silhouette, also where something stands in front), then one pass over the view that colours the pixels outside a silhouette
// and within the line's width of it. The room has a channel of the mask to itself (green; the objects red), so that the objects
// in it keep their own lines when it is outlined too. Two programs, built through the shader queue with the looks'
// (RoomOrbit.warmDesign).
import * as THREE from "three";
import { designCounts, designLook, designObjects, designOf, type DesignLook } from "../../shared/room-design.ts";
import type { RoomRelease, RoomScene } from "../../shared/room.ts";
import type { DesignShown } from "./room-plan-renderer.ts";
import { LIGHTING } from "./room-lighting-params.ts";

/** The material of each look but confirmed (drawn with the object's own). */
export type DesignMaterials = Record<Exclude<DesignLook, "confirmed">, THREE.Material>;
const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

let made: DesignMaterials | undefined;
/** The four materials (made once a page; kept: the room's rebuilds and a placement's end never dispose them). */
export function designMaterials(): DesignMaterials {
  if (made) return made;
  const period = { value: LIGHTING.design.stripe_period };
  const one = (look: DesignLook, base: string, stripe: string) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(base), roughness: .9, metalness: 0 });
    const colour = { value: new THREE.Color().setStyle(stripe) };
    m.name = "design-" + look; m.userData.kept = true;
    m.onBeforeCompile = shader => {
      shader.uniforms.dmStripe = colour; shader.uniforms.dmPeriod = period;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvDmWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;\nuniform vec3 dmStripe;\nuniform float dmPeriod;")
        // stripes along the room's diagonal, their edges smoothed over a pixel: far away (a wall seen across the room) they blend
        // into an even tone instead of shimmering
        .replace("#include <color_fragment>", "#include <color_fragment>\nfloat dmS = (vDmWorld.x + vDmWorld.y + vDmWorld.z) / dmPeriod, dmW = min(fwidth(dmS), 0.5);\ndiffuseColor.rgb = mix(diffuseColor.rgb, dmStripe, smoothstep(0.5 - dmW, 0.5 + dmW, abs(fract(dmS) - 0.5) * 2.0));");
    };
    m.customProgramCacheKey = () => "design-look";
    return m;
  };
  const open = css("--dm-open", "#f7f7f4"), grey = css("--dm-stripe", "#bfc5cc"), amber = css("--dm-delegated", "#f3bd4f"), red = css("--dm-deficient", "#e8675f");
  return made = { deficient: one("deficient", red, red), open: one("open", open, open), partly: one("partly", open, grey), delegated: one("delegated", amber, amber), "delegated-partly": one("delegated-partly", amber, open) };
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

let last: { from: unknown[]; looks: Map<string, DesignLook> } | undefined;
/** Each object's look (instances by id, and the room), worked out again only when what it depends on is another (a simulation's
 *  lighting, a selection or a measurement keep it; a drag's step makes it anew, which is a few dozen numbers formatted). */
function designLooks(scene: RoomScene, releases: readonly RoomRelease[]) {
  const from = [scene.instances, scene.room, scene.layers, releases];
  if (last && from.every((x, i) => x === last!.from[i])) return last.looks;
  const stored = designOf(scene);
  last = { from, looks: new Map(designObjects(scene, releases).map(o => [o.id, designLook(designCounts(stored[o.id], o.groups))])) };
  return last.looks;
}

/** What the views draw: each object's look, and the objects outlined (those whose look is one of `rows`). */
export function designShown(scene: RoomScene, releases: readonly RoomRelease[], rows: ReadonlySet<DesignLook>): DesignShown {
  const looks = designLooks(scene, releases);
  return { looks, outlined: new Set([...looks].filter(([, look]) => rows.has(look)).map(([id]) => id)) };
}

let silhouettes: Silhouettes | undefined;
/** The page's one Silhouettes. */
export const designSilhouettes = () => silhouettes ??= new Silhouettes();
