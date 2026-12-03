// A shadow map without the colour picture nothing reads (shadow-target.ts): the depth map as three.js makes it.
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { leanShadow, leanShadows, shadowTarget } from "./shadow-target.ts";

test("the depth map is three's own for a directional or spot light and the PCF filter; the colour picture is one byte a texel", () => {
  const map = shadowTarget(2048, 2048, "key"), d = map.depthTexture!;
  expect([map.width, map.height, d.image.width, d.image.height]).toEqual([2048, 2048, 2048, 2048]);
  expect([d.format, d.type, d.compareFunction, d.minFilter, d.magFilter, d.name]).toEqual([THREE.DepthFormat, THREE.UnsignedIntType, THREE.LessEqualCompare, THREE.LinearFilter, THREE.LinearFilter, "key.shadowMap"]);
  expect([map.texture.format, map.texture.type]).toEqual([THREE.RedFormat, THREE.UnsignedByteType]);
  // everything else of the target as three's `new WebGLRenderTarget(width, height)`
  const own = new THREE.WebGLRenderTarget(2048, 2048);
  for (const k of ["depthBuffer", "stencilBuffer", "samples", "resolveDepthBuffer", "resolveStencilBuffer"] as const) expect(map[k]).toBe(own[k]);
  for (const k of ["minFilter", "magFilter", "generateMipmaps", "flipY", "colorSpace", "wrapS", "wrapT"] as const) expect(map.texture[k]).toBe(own.texture[k]);
});

test("three still makes its shadow maps that way, and keeps a map a light already has", () => {
  const text = readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/webgl/WebGLShadowMap.js"), "utf8").replace(/\s+/g, " ");
  expect(text).toContain("if ( shadow.map === null || typeChanged === true ) {");
  expect(text).toContain("shadow.map = new WebGLRenderTarget( _shadowMapSize.x, _shadowMapSize.y ); shadow.map.depthTexture = new DepthTexture( _shadowMapSize.x, _shadowMapSize.y, UnsignedIntType );");
  expect(text).toContain("shadow.map.depthTexture.name = light.name + '.shadowMap'; shadow.map.depthTexture.format = DepthFormat;");
  expect(text).toContain("shadow.map.depthTexture.compareFunction = reversedDepthBuffer ? GreaterEqualCompare : LessEqualCompare; shadow.map.depthTexture.minFilter = LinearFilter; shadow.map.depthTexture.magFilter = LinearFilter;");
  // the shaders sample the depth map, never the colour picture (WebGLLights)
  expect(readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/webgl/WebGLLights.js"), "utf8")).toContain("shadowMap = light.shadow.map.depthTexture || light.shadow.map.texture;");
});

test("a light gets its map at the size it has", () => {
  const l = new THREE.SpotLight(); l.name = "lamp"; l.shadow.mapSize.set(512, 512);
  leanShadow(l);
  expect([l.shadow.map!.width, l.shadow.map!.height, l.shadow.map!.depthTexture!.name]).toEqual([512, 512, "lamp.shadowMap"]);
});

test("a map is made only when three would make one in this drawing, never earlier", () => {
  // three makes a light's map in its shadow pass, after the scene's onBeforeRender, for the lights it draws that cast a shadow
  const r = readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/WebGLRenderer.js"), "utf8");
  expect(r.indexOf("scene.onBeforeRender( _this, scene, camera, _currentRenderTarget );")).toBeLessThan(r.indexOf("shadowMap.render( shadowsArray, scene, camera );"));
  const m = readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/webgl/WebGLShadowMap.js"), "utf8");
  expect(m).toContain("if ( scope.autoUpdate === false && scope.needsUpdate === false ) return;");
  expect(m).toContain("if ( shadow.autoUpdate === false && shadow.needsUpdate === false ) continue;");
  // a map three has not drawn into has nothing on the chip: three binds a colour texture to the shadow sampler then
  // (WebGLTextures setTexture2D: no __webglTexture; WebGLState.bindTexture: emptyTextures), where a missing map gets its empty depth texture
  expect(readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/webgl/WebGLUniforms.js"), "utf8")).toContain("textures.setTexture2D( v[ i ] || emptyTexture2D, units[ i ] );");
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const key = new THREE.DirectionalLight(), ceiling = new THREE.DirectionalLight(), lamp = new THREE.SpotLight(), table = new THREE.SpotLight(), hidden = new THREE.SpotLight(), plain = new THREE.SpotLight(), off = new THREE.Group();
  for (const l of [key, ceiling, lamp, table, hidden]) l.castShadow = true;
  ceiling.shadow.autoUpdate = false;            // the ceiling's map in daylight: never drawn
  table.layers.disableAll();                    // a light of the light table: not in three's lists
  off.visible = false; off.add(hidden);
  scene.add(key, ceiling, lamp, table, off, plain);
  const renderer = { shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false, type: THREE.PCFShadowMap } } as unknown as THREE.WebGLRenderer;
  leanShadows(renderer, scene, camera);
  expect([key, ceiling, lamp].map((l) => l.shadow.map)).toEqual([null, null, null]);      // no shadow pass in this drawing
  renderer.shadowMap.needsUpdate = true;
  leanShadows(renderer, scene, camera);
  expect([key, lamp].map((l) => l.shadow.map?.texture.format)).toEqual([THREE.RedFormat, THREE.RedFormat]);
  expect([ceiling, table, hidden, plain].map((l) => l.shadow.map)).toEqual([null, null, null, null]);
  const kept = key.shadow.map; ceiling.shadow.needsUpdate = true;      // the ceiling lights come on
  leanShadows(renderer, scene, camera);
  expect(ceiling.shadow.map?.texture.format).toBe(THREE.RedFormat); expect(key.shadow.map).toBe(kept);
});
