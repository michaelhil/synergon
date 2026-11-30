// The lighting review (2026-11-29): three's light chunks as every material of the page has them (light-chunks.ts), and the
// person's shader patch, which used to change the people's look while the camera moved and filtered every shadow, the lamps'
// too, as if it were the key light's.
import { test, expect } from "bun:test";
import * as THREE from "three";
import { patchLightChunks } from "./light-chunks.ts";
import { patchPersonFragment } from "./person/shaders.ts";
import { LIGHTING } from "./room-lighting-params.ts";

const C = THREE.ShaderChunk as Record<string, string>;

test("the light chunks are patched once, in every place", () => {
  patchLightChunks();
  const pars = C.lights_physical_pars_fragment!, begin = C.lights_fragment_begin!;
  patchLightChunks();
  expect(C.lights_physical_pars_fragment).toBe(pars);
  expect(C.lights_fragment_begin).toBe(begin);
  for (const mark of ["synergon: behind the light", "synergon: its own housing", "synergon: far field", "synergon: the far field fades in", "void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight );"])
    expect(pars).toContain(mark);
  expect(begin.match(/synergon: lit only/g)?.length).toBe(2);           // spot and point lights
  expect(begin).toContain("synergon: the ceiling's shadow");
  expect(begin).toContain("directLight.color *= synCeiling;");
  // the area lights stay a loop (Direct3D compiled 13 inlined copies for seconds); the shadowed loops stay unrolled
  const area = begin.slice(begin.indexOf("NUM_RECT_AREA_LIGHTS > 0"));
  expect(area.slice(0, area.indexOf("#endif"))).not.toContain("unroll_loop");
  expect(begin).toContain("synergon: area lights not unrolled");
  expect(begin.match(/#pragma unroll_loop_start/g)?.length).toBeGreaterThanOrEqual(3);
});

test("the person filters only the directional key's shadow, and draws one look whether the view moves or not", () => {
  const sh = { fragmentShader: "void main() {\n#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>\n}" };
  patchPersonFragment(sh);
  const f = sh.fragmentShader;
  expect(f).not.toContain("personQuick");
  expect(f).toContain("labShadowDir( directionalShadowMap[ i ]");
  expect(f).toContain("getShadow( spotShadowMap[ i ]");                 // a lamp's shadow: three's filter, as on the rig
  expect(f).not.toContain("getShadow( directionalShadowMap[ i ]");
  expect(f).toMatch(/float getShadow\( sampler2DShadow/);                // three's own filter is still there
});

test("the far field meets the exact integral of a rectangle at its threshold", () => {
  // the irradiance of a rectangle a x b seen square-on from distance d (the form factor, numerically) against the far field's
  // softened point source A / (pi (d^2 + diag^2 / 6)) at far_field diagonals
  const exact = (a: number, b: number, d: number, n = 160) => {
    let s = 0; const da = a / n, db = b / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = -a / 2 + (i + .5) * da, y = -b / 2 + (j + .5) * db, r2 = x * x + y * y + d * d; s += d * d / (r2 * r2); }
    return s * da * db / Math.PI;
  };
  for (const [a, b] of [[1, 1], [0.608, 1.086], [0.045, 1.04], [0.337, 0.599]] as const) {
    const diag = Math.hypot(a, b), d = LIGHTING.area.far_field * diag, far = a * b / (Math.PI * (d * d + diag * diag / 6));
    expect(Math.abs(far / exact(a, b, d) - 1)).toBeLessThan(0.01);
  }
});
