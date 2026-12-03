// The light table (2026-12-03). three builds every material's program for an exact number of lights: daylight, the lighting view and
// every desk more had programs of their own, built while the view waited (19 of them and a 3.0 s stall at the first switch of the
// light on a first visit). Now three sees the same few lights always: the sky, the key, the ceiling's shadow, the lamps that cast a
// shadow of their own (black ones in the places nobody uses) and one black area light, which brings the area lights' code and tables.
// Every other light of the scene is in one uniform buffer (light-chunks.ts SynLights), written here once a drawing, and the shaders'
// loops end at the number in use. It also takes the lights out of the uniforms three sets one by one for every program (37 lights
// for 25 programs in the demo) and out of the vectors a phone has few of. How many places: runtime-lighting.toml [table].
import * as THREE from "three";
import { LIGHTING } from "./room-lighting-params.ts";

const T = LIGHTING.table, CAST = LIGHTING.lamp_shadow.count, SPOTS = 4, RECTS = 4 + 16 * T.spots, SIZE = RECTS + 16 * T.rects;
const lit = (l: THREE.Light) => { for (let n: THREE.Object3D | null = l; n; n = n.parent) if (!n.visible) return false; return true; };

/** The table's numbers for these lights, seen by a camera (its world inverse): what the shader reads (light-chunks.ts). Lights beyond
 *  the places, or not lit, are left out. Returns how many numbers from the start, and from the area lights' start, are in use. */
export function writeTable(out: Float32Array, spots: readonly THREE.SpotLight[], rects: readonly THREE.RectAreaLight[], view: THREE.Matrix4, ceiling: boolean, casting: number): [number, number] {
  const p = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4(), turn = new THREE.Matrix4();
  let s = 0, r = 0;
  for (const l of spots) {
    if (s >= T.spots) break;
    if (!lit(l)) continue;
    const o = SPOTS + 16 * s++;
    p.setFromMatrixPosition(l.matrixWorld); d.copy(p).sub(new THREE.Vector3().setFromMatrixPosition(l.target.matrixWorld)).transformDirection(view); p.applyMatrix4(view);
    out.set([p.x, p.y, p.z, l.distance, d.x, d.y, d.z, l.decay, l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra))], o);
  }
  for (const l of rects) {
    if (r >= T.rects) break;
    if (!lit(l)) continue;
    const o = RECTS + 16 * r++;
    p.setFromMatrixPosition(l.matrixWorld).applyMatrix4(view); turn.extractRotation(m.copy(l.matrixWorld).premultiply(view));
    out.set([p.x, p.y, p.z, 0, l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity], o);
    d.set(l.width / 2, 0, 0).applyMatrix4(turn).toArray(out, o + 8); d.set(0, l.height / 2, 0).applyMatrix4(turn).toArray(out, o + 12);
  }
  out.set([s, r, ceiling ? 1 : 0, casting]);
  return [SPOTS + 16 * s, 16 * r];
}

export class LightTable {
  /** The lights three sees in place of those in the table and of the casting lamps nobody has: all black. */
  readonly spare = new THREE.Group();
  private readonly casts = Array.from({ length: CAST }, () => { const l = new THREE.SpotLight(0, 0, 1, .1); l.castShadow = true; l.shadow.autoUpdate = false; return l; });
  private readonly numbers = new Float32Array(SIZE);
  private buffer: WebGLBuffer | null = null;
  private spots: THREE.SpotLight[] = [];
  private rects: THREE.RectAreaLight[] = [];
  /** The ceiling lights are on: their shadow is looked up. */
  ceiling = false;
  constructor(private renderer: THREE.WebGLRenderer) { this.spare.name = "light-table"; this.spare.add(...this.casts, new THREE.RectAreaLight(0, 0, .1, .1)); }
  /** Every light of the scene, lit or not (their `visible` decides at each drawing). */
  set(lights: readonly THREE.Light[]) {
    const own = lights.filter(l => l instanceof THREE.SpotLight && l.castShadow);
    for (const l of lights) if (own.includes(l)) l.layers.enable(0); else l.layers.disableAll();      // in the table: not in three's list
    this.casts.forEach((l, i) => { l.visible = i >= own.filter(lit).length; });
    this.spots = lights.filter((l): l is THREE.SpotLight => l instanceof THREE.SpotLight && !l.castShadow);
    this.rects = lights.filter((l): l is THREE.RectAreaLight => l instanceof THREE.RectAreaLight);
  }
  /** The table as this camera sees it: the room's scene calls it in every render, its matrices up to date (onBeforeRender). */
  write(camera: THREE.Camera) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, [head, tail] = writeTable(this.numbers, this.spots, this.rects, camera.matrixWorldInverse, this.ceiling, CAST - this.casts.filter(l => l.visible).length);
    if (!this.buffer) { this.buffer = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, this.buffer); gl.bufferData(gl.UNIFORM_BUFFER, 4 * SIZE, gl.DYNAMIC_DRAW); }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.buffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.numbers, 0, head);
    if (tail) gl.bufferSubData(gl.UNIFORM_BUFFER, 4 * RECTS, this.numbers, RECTS, tail);
  }
  /** The graphics context came back: its buffers are gone. */
  lost() { this.buffer = null; }
  dispose() { if (this.buffer) (this.renderer.getContext() as WebGL2RenderingContext).deleteBuffer(this.buffer); this.buffer = null; }
}
