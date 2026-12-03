// The hands of a rig's operator on the joysticks as built: the lever's own mesh, the packages the demo draws, and the solve the page
// draws and the server measures (shared/person-model.ts). The fingers lie on the handle, whoever sits there and however the stick
// leans; until 2026-12-03 they wrapped its largest radius and stood 5 to 9 mm beside it, and a small woman's went through it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readPackage, bodyOf, seat } from "../../../shared/person-model.ts";
import { nodesFromGlb, worldFrames } from "../../../shared/kinematics.ts";
import { quatRotate, type Quat, type Vec3 } from "../../../shared/math.ts";
import { dirModelToPkg, gripProfile, pkgToModel } from "./rig-binding.ts";

const root = new URL("../../../", import.meta.url).pathname, read = (p: string) => new Uint8Array(readFileSync(root + p)), json = (p: string) => JSON.parse(readFileSync(root + p, "utf8"));
const glb = read("assets/rig-b/build/rig-b.glb"), rig = { manifest: json("assets/rig-b/build/rig-b.manifest.json"), nodes: nodesFromGlb(glb) };
const pkgOf = (id: string) => readPackage(id, json(`assets/manikin/${id}/${id}.avatar.json`), read(`assets/manikin/${id}/${id}.glb`), json(`assets/manikin/${id}/poses.json`)), PKG = { m: pkgOf("operator-m"), f: pkgOf("operator-f") };
const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a: number[], k: number) => a.map((x) => x * k);
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: number[]) => Math.hypot(a[0], a[1], a[2]);

/** The lever's triangles (every primitive) at a pose, model frame. */
function lever(S: "L" | "R", pose: Record<string, number>): number[][][] {
  const dv = new DataView(glb.buffer, glb.byteOffset), jl = dv.getUint32(12, true), gl = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))), bin = glb.byteOffset + 20 + jl + 8;
  const acc = (i: number) => { const a = gl.accessors[i], o = bin + (gl.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0); return a.componentType === 5126 ? new Float32Array(glb.buffer, o, a.count * 3) : a.componentType === 5123 ? new Uint16Array(glb.buffer, o, a.count) : new Uint32Array(glb.buffer, o, a.count); };
  const f = worldFrames(rig.nodes, pose)[`C_joy_lever_${S}`], out: number[][][] = [];
  for (const pr of gl.meshes[gl.nodes.find((n: any) => n.name === `C_joy_lever_${S}`).mesh].primitives) { const P = acc(pr.attributes.POSITION), I = acc(pr.indices); for (let i = 0; i < I.length; i += 3) out.push([0, 1, 2].map((k) => add(quatRotate(f.q, [P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]]), f.t))); }
  return out;
}
/** Distance from a point to the nearest triangle (Ericson, Real-Time Collision Detection 5.1.5). */
function toMesh(p: number[], T: number[][][]): number {
  let best = Infinity;
  for (const [a, b, c] of T) {
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), bp = sub(p, b), cp = sub(p, c), d1 = dot(ab, ap), d2 = dot(ac, ap), d3 = dot(ab, bp), d4 = dot(ac, bp), d5 = dot(ab, cp), d6 = dot(ac, cp), vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    const q = d1 <= 0 && d2 <= 0 ? a : d3 >= 0 && d4 <= d3 ? b : vc <= 0 && d1 >= 0 && d3 <= 0 ? add(a, mul(ab, d1 / (d1 - d3))) : d6 >= 0 && d5 <= d6 ? c : vb <= 0 && d2 >= 0 && d6 <= 0 ? add(a, mul(ac, d2 / (d2 - d6)))
      : va <= 0 && d4 >= d3 && d5 >= d6 ? add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6))) : add(a, add(mul(ab, vb / (va + vb + vc)), mul(ac, vc / (va + vb + vc))));
    best = Math.min(best, len(sub(p, q)));
  }
  return best;
}
const A = 0.349;                                                                                           // the joysticks' limits, 20 degrees
const LEANS: [string, Record<string, number>][] = [["neutral", {}], ["forward", { J_joy_L_pitch: A, J_joy_R_pitch: A }], ["back", { J_joy_L_pitch: -A, J_joy_R_pitch: -A }], ["one side", { J_joy_L_roll: A, J_joy_R_roll: A }], ["the other", { J_joy_L_roll: -A, J_joy_R_roll: -A }]];
const bodies = ([["m", "Median man"], ["m", "Tall man (stature P95)"], ["f", "Median woman"], ["f", "Small woman (stature P5)"]] as const).map(([k, name]) => ({ name, pkg: PKG[k], body: bodyOf(PKG[k], PKG[k].manifest.shape.presets.find((p: any) => p.name === name).values) }));

describe("an operator's hands on the joysticks", () => {
  test("the description file's section is the lever's own shape: within 1 mm of its mesh in every direction", () => {
    for (const S of ["L", "R"] as const) {
      const { profile, section } = gripProfile(rig.manifest, S), f = worldFrames(rig.nodes, {})[`D_grip_axis_${S}`], T = lever(S, {}), bins = section![0].length; let worst = 0;
      expect([S, section!.length, bins]).toEqual([S, profile.length, rig.manifest.parameters["pods.grip_profile_bins"].value]);
      profile.forEach(([t], k) => { if (Math.abs(t) > 0.05) return; for (let i = 0; i < bins; i++) { const a = 2 * Math.PI * i / bins, r = section![k][i]; expect(r).toBeLessThanOrEqual(profile[k][1] + 1e-6); worst = Math.max(worst, toMesh(add(quatRotate(f.q as Quat, [r * Math.cos(a), r * Math.sin(a), t]), f.t), T)); } });
      expect([S, worst < 0.001]).toEqual([S, true]);
    }
  }, 60_000);
  test("the fingers lie on the handle, not beside it and not in it, for the small, the median and the tall, with the stick at every limit", () => {
    for (const [lean, pose] of LEANS) { const T = { l: lever("L", pose), r: lever("R", pose) };
      for (const { name, pkg, body } of bodies) { const { op, binding } = seat(pkg, body, rig, pose);
        for (const s of ["l", "r"] as const) { const short = op.report.reach[s] > 0.002, gaps: number[] = []; for (const fn of ["index", "middle", "ring"]) {
          const js = [1, 2, 3].map((k) => op.P[op.j(`${fn}_0${k}_${s}`)] as number[]), pts = [...js, add(js[2], quatRotate(op.D[op.j(`${fn}_03_${s}`)], op.hands[s].tipRest![fn]))];
          let gap = Infinity; for (let k = 0; k < 3; k++) for (const u of [0, 0.5, 1]) gap = Math.min(gap, toMesh(pkgToModel(binding.place, add(mul(pts[k], 1 - u), mul(pts[k + 1], u)) as Vec3), T[s]) - op.hands[s].segR![fn][k]);
          // an arm that is too short (the small woman, the stick leaned away): none of her fingers in the handle, and at least one at it
          gaps.push(gap); expect([name, lean, s, fn, gap > -0.0045 && (short || gap < 0.0025) ? "on the handle" : `${(gap * 1000).toFixed(1)} mm from it`]).toEqual([name, lean, s, fn, "on the handle"]);
        } expect([name, lean, s, Math.min(...gaps) < 0.005]).toEqual([name, lean, s, true]);
          // the little finger goes with the ring finger: folded double behind the neck it "fitted" too (its middle joint 70 to 90 degrees further)
          const { ring, pinky } = op.hands[s].power; expect([name, lean, s, pinky[1] - ring[1] < 40]).toEqual([name, lean, s, true]); } } }
  }, 60_000);
  test("a hand keeps its place on the handle however the stick leans, and an arm that is too short is still said to be", () => {
    const at = (who: number, pose: Record<string, number>) => { const { name, pkg, body } = bodies[who], s = seat(pkg, body, rig, pose); return { name, ...s }; };
    for (const who of [0, 1]) for (const [lean, pose] of LEANS) { const { op, binding } = at(who, pose);
      for (const [s, S] of [["l", "L"], ["r", "R"]] as const) {
        const f = worldFrames(rig.nodes, pose)[`D_grip_axis_${S}`], [x, y] = [[1, 0, 0], [0, 1, 0]].map((v) => dirModelToPkg(binding.place, quatRotate(f.q as Quat, v as Vec3))), k = quatRotate(op.D[op.j(`hand_${s}`)], op.hands[s].f), deg = Math.atan2(dot(k, y), dot(k, x)) * 180 / Math.PI;
        expect([lean, s, Math.abs(deg - (s === "l" ? -15 : 15)) < 2]).toEqual([lean, s, true]);              // it slipped round the handle by 7 degrees at a limit
        expect(op.report.handErr[s]).toBeLessThan(0.001);
      } }
    const small = at(3, LEANS[1][1]).op.report;
    for (const s of ["l", "r"] as const) { expect(small.reach[s]).toBeGreaterThan(0.028); expect(small.reach[s]).toBeLessThan(0.04); }
  }, 60_000);
});
