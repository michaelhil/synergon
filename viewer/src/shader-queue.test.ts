// What the queue takes for one program (shader-queue.ts kind), and the first look's text (first-look.ts).
import { test, expect } from "bun:test";
import * as THREE from "three";
import { kind, type Pass } from "./shader-queue.ts";
import { FIRST_FRAGMENT, stands } from "./first-look.ts";

const box = () => new THREE.BoxGeometry(), pass = (material: THREE.Material, g: THREE.BufferGeometry = box(), o: Partial<Pass> = {}): Pass => ({ object: new THREE.Mesh(g, material), material, ...o });

test("the same kind: what differs in colour, textures' contents or place only", () => {
  const a = new THREE.MeshStandardMaterial({ color: 0xff0000, map: new THREE.Texture() }), b = a.clone(); b.color.set(0x00ff00); b.map = new THREE.Texture(); b.roughness = .2; b.emissive.set(0x111111);
  expect(kind(pass(b))).toBe(kind(pass(a)));
});

test("another kind: each thing three makes another program from", () => {
  const plain = () => new THREE.MeshPhysicalMaterial(), base = kind(pass(plain())), other = (f: (m: any) => void) => { const m = plain(); f(m); return kind(pass(m)); };
  for (const [what, f] of Object.entries<(m: any) => void>({ map: m => { m.map = new THREE.Texture(); }, "its second set of coordinates": m => { m.map = new THREE.Texture(); m.map.channel = 1; }, side: m => { m.side = THREE.DoubleSide; }, "clear coat": m => { m.clearcoat = 1; }, sheen: m => { m.sheen = 1; },
    "alpha test": m => { m.alphaTest = .5; }, glass: m => { m.transparent = true; }, "vertex colours": m => { m.vertexColors = true; }, recipe: m => { m.customProgramCacheKey = () => "skin"; }, flat: m => { m.flatShading = true; } })) expect([what, other(f)]).not.toEqual([what, base]);
  const g = box(); g.morphAttributes.position = [g.attributes.position!.clone() as THREE.BufferAttribute]; expect(kind(pass(plain(), g))).not.toBe(base);
  const tangents = box(); tangents.setAttribute("tangent", new THREE.BufferAttribute(new Float32Array(96), 4)); expect(kind(pass(plain(), tangents))).not.toBe(base);
  expect(kind(pass(plain(), box(), { shadow: true }))).not.toBe(base);
  const text = (f: string) => kind(pass(new THREE.ShaderMaterial({ fragmentShader: f }))); expect(text("void main() {}")).not.toBe(text("void main() { gl_FragColor = vec4( 1.0 ); }"));
});

test("the first look: nine numbers each for the studio's light, and the room's own light loops", () => {
  expect(FIRST_FRAGMENT.match(/float\[ 9 \]\( (-?[\d.]+, ){8}-?[\d.]+ \)/g)?.length).toBe(2);
  expect(FIRST_FRAGMENT).toContain("#include <lights_fragment_begin>"); expect(FIRST_FRAGMENT).not.toMatch(/undefined|NaN/);
  expect([new THREE.MeshStandardMaterial(), new THREE.MeshBasicMaterial(), new THREE.LineBasicMaterial(), new THREE.ShaderMaterial()].map(stands)).toEqual([true, true, true, false]);
});
