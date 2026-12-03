// What a shadow map is drawn into. three.js makes it itself at a light's first shadow pass: a depth map, which the shaders
// sample, and beside it a colour picture of four bytes a texel, which the depth pass writes and nothing ever reads. For the room's
// two maps of 2,048 x 2,048 that picture was 16 MB each on the graphics chip (2026-12-03, the WebGL ledger of a phone-sized
// WebKit: "two 2,048² RGBA textures whose owners are unknown"). A render target cannot be without a colour picture, but three
// keeps the target a light already has: so a casting light is given one made here, the depth map exactly as three makes it and
// the colour picture one byte a texel. The depth map, and so every pixel drawn, is the same.
//
// When: at the moment three would make its own (`leanShadows`, before a drawing that renders shadow maps), not earlier. A map
// made earlier and not yet drawn into has nothing on the chip, and three then binds a colour texture to the shadow sampler: in
// Chrome every draw that samples it fails, and a scene that opens in daylight (the ceiling's map is drawn only when its lights
// are on) was drawn empty. Made later, a map nobody draws (the ceiling's in daylight, the light table's spare lamps) costs nothing,
// as before.
import * as THREE from "three";
import { HOLD } from "./hold.ts";

/** A shadow map's target as WebGLShadowMap makes it for a directional or spot light and the PCF filter (the room's:
 *  room-orbit-renderer.ts), but for the colour picture. `name` as three names the depth map after its light. */
export function shadowTarget(width: number, height: number, name = ""): THREE.WebGLRenderTarget {
  const map = new THREE.WebGLRenderTarget(width, height, HOLD.has("shadows") ? {} : { format: THREE.RedFormat, type: THREE.UnsignedByteType });
  const depth = map.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
  depth.name = name + ".shadowMap"; depth.format = THREE.DepthFormat;
  depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = THREE.LinearFilter; depth.magFilter = THREE.LinearFilter;
  return map;
}
type Casting = THREE.DirectionalLight | THREE.SpotLight;
/** The light's shadow map made now, at the size the light has, in place of the one three would make in this drawing. */
export function leanShadow(light: Casting) {
  const s = light.shadow;
  s.map?.dispose();
  s.map = shadowTarget(s.mapSize.x, s.mapSize.y, light.name);
}
/** Before a drawing (a scene's `onBeforeRender`, which three calls before its shadow pass): every light whose shadow map three
 *  would make in this drawing gets the lean one instead. three makes one for a light it draws (visible, in the camera's layers)
 *  that casts a shadow and has none, when the renderer's shadow maps and the light's own are to be drawn now (WebGLShadowMap). */
export function leanShadows(renderer: Pick<THREE.WebGLRenderer, "shadowMap">, scene: THREE.Object3D, camera: THREE.Camera) {
  const sm = renderer.shadowMap;
  if (!sm.enabled || (!sm.autoUpdate && !sm.needsUpdate) || sm.type !== THREE.PCFShadowMap) return;
  scene.traverseVisible(o => {
    const l = o as Casting, kind = o as { isDirectionalLight?: boolean; isSpotLight?: boolean };
    if (!(kind.isDirectionalLight || kind.isSpotLight) || !l.castShadow || l.shadow.map || !o.layers.test(camera.layers)) return;
    if (l.shadow.autoUpdate || l.shadow.needsUpdate) leanShadow(l);
  });
}
