// The light table (light-table.ts): what three would have worked out for the same lights, in the buffer's order; and no program of the
// room that follows from how many lights a scene has.
import { test, expect } from "bun:test";
import * as THREE from "three";
import { writeTable } from "./light-table.ts";
import { patchLightChunks } from "./light-chunks.ts";
import { LIGHTING } from "./room-lighting-params.ts";

const T = LIGHTING.table, RECTS = 4 + 16 * T.spots, near = (a: ArrayLike<number>, b: number[]) => { expect(a.length).toBe(b.length); b.forEach((x, i) => expect(a[i]!).toBeCloseTo(x, 5)); };
function scene() {
  const s = new THREE.Scene(), holder = new THREE.Group(); holder.position.set(2, 0, -3); holder.rotation.y = .7; s.add(holder);
  const spot = new THREE.SpotLight(0xffffff, 5, 6, .4, .5, 2); spot.position.set(.2, 2, .1); spot.target.position.set(.4, 0, .3); holder.add(spot, spot.target);
  const rect = new THREE.RectAreaLight(0xff8000, 3, .6, .4); rect.position.set(0, 1, 0); rect.rotation.set(.2, 1.1, 0); holder.add(rect);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(1, 2, 5); camera.lookAt(0, 1, 0); camera.updateMatrixWorld(); s.updateMatrixWorld(true);
  return { s, holder, spot, rect, view: camera.matrixWorldInverse };
}

test("a light in the table has the numbers three gives its own", () => {
  const { spot, rect, view } = scene(), out = new Float32Array(RECTS + 16 * T.rects);
  expect(writeTable(out, [spot], [rect], view, true, 2)).toEqual([20, 16]);
  near(out.subarray(0, 4), [1, 1, 1, 2]);
  const at = new THREE.Vector3().setFromMatrixPosition(spot.matrixWorld), dir = at.clone().sub(new THREE.Vector3().setFromMatrixPosition(spot.target.matrixWorld)).transformDirection(view); at.applyMatrix4(view);
  near(out.subarray(4, 17), [at.x, at.y, at.z, 6, dir.x, dir.y, dir.z, 2, 5, 5, 5, Math.cos(.4), Math.cos(.2)]);
  const q = new THREE.Matrix4().extractRotation(rect.matrixWorld.clone().premultiply(view)), p = new THREE.Vector3().setFromMatrixPosition(rect.matrixWorld).applyMatrix4(view);
  near(out.subarray(RECTS, RECTS + 3), p.toArray()); near(out.subarray(RECTS + 4, RECTS + 7), [rect.color.r * 3, rect.color.g * 3, 0]);
  near(out.subarray(RECTS + 8, RECTS + 11), new THREE.Vector3(.3, 0, 0).applyMatrix4(q).toArray()); near(out.subarray(RECTS + 12, RECTS + 15), new THREE.Vector3(0, .2, 0).applyMatrix4(q).toArray());
});

test("only what is lit is in use, a hidden object's light is not, and what does not fit is left out", () => {
  const { holder, spot, rect, view } = scene(), out = new Float32Array(RECTS + 16 * T.rects), used = () => { writeTable(out, Array(T.spots + 5).fill(spot), Array(T.rects + 5).fill(rect), view, false, 0); return [...out.subarray(0, 4)]; };
  expect(used()).toEqual([T.spots, T.rects, 0, 0]);
  rect.visible = false; expect(used()).toEqual([T.spots, 0, 0, 0]);
  holder.visible = false; expect(used()).toEqual([0, 0, 0, 0]);
  expect(4 * out.length).toBeLessThanOrEqual(16384);      // what every WebGL 2 browser gives a uniform buffer
});

test("the shaders' loops over the table have a constant bound and leave at the number in use", () => {
  patchLightChunks();
  const C = THREE.ShaderChunk as Record<string, string>, b = C.lights_fragment_begin!;
  expect(b).toContain(`for ( int i = 0; i < ${T.spots}; i ++ ) {\n\t\tif ( i >= synN ) break;`); expect(b).toContain(`for ( int i = 0; i < ${T.rects}; i ++ ) { if ( i >= int( synUsed.y ) ) break;`);
  expect(C.lights_pars_begin).toContain(`vec4 synSpots[ ${4 * T.spots} ]; vec4 synRects[ ${4 * T.rects} ];`);
  // the lamps' and the ceiling's places in their shadow maps: worked out in the fragment for the room, varyings for the asset renderer
  expect(b).toContain("synCoord( spotLightMatrix[ i ], spotLightShadow.shadowNormalBias )"); expect(b).toContain("synCoord( directionalShadowMatrix[ 1 ], synS.shadowNormalBias )");
  for (const k of ["shadowmap_pars_vertex", "shadowmap_vertex", "shadowmap_pars_fragment"]) expect(C[k]).toContain("#if NUM_SPOT_LIGHT_COORDS > 0 && ! ( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 )");
});
