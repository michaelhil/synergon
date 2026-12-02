// bun test shared — the posed frames of an asset (shared/kinematics.ts worldFrames), which every distance, reach and sight line is
// measured from, against an independent computation: 4x4 matrices from the GLB's own node data (shared/math.ts matrices, not the
// quaternion composition of shared/pose.ts and shared/kinematics.ts), the joint motion applied as the description file's
// conventions say: stored transform · motion(value − neutral).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nodesFromGlb, worldFrames } from "./kinematics.ts";
import { matFromQuat, matMul, rotationAxis, translation, type Mat4, type Quat, type Vec3 } from "./math.ts";

const glb = new Uint8Array(readFileSync(join(import.meta.dir, "..", "assets", "rig-b", "build", "rig-b.glb")));
function worldOrigins(values: Record<string, number>): Record<string, Vec3> {
  const len = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true), gl = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len)));
  const out: Record<string, Vec3> = {};
  const walk = (i: number, parent: Mat4, root: boolean) => {
    const n = gl.nodes[i], t = (root ? [0, 0, 0] : n.translation ?? [0, 0, 0]) as Vec3, q = (root ? [0, 0, 0, 1] : n.rotation ?? [0, 0, 0, 1]) as Quat;
    let local = matMul(translation(t), matFromQuat(q));
    const j = n.extras?.joint, v = values[n.name];
    if (j && v !== undefined) local = matMul(local, j.type === "prismatic" ? translation(j.axis.map((a: number) => a * (v - j.neutral)) as Vec3) : rotationAxis(j.axis, v - j.neutral));
    const world = matMul(parent, local);
    out[n.name] = [world[3], world[7], world[11]];
    for (const c of n.children ?? []) walk(c, world, false);
  };
  walk(gl.scenes[0].nodes[0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], true);
  return out;
}

test("agrees with an independent computation at a moved pose, for every node", () => {
  const pose = { J_mon_height: -0.03, J_mon_tilt: -0.14, J_mon_pan: 0.21, J_seat_height: 0.03, J_seat_recline: 0.436, J_seat_swivel: 0.17 };
  const want = worldOrigins(pose), got = worldFrames(nodesFromGlb(glb), pose), neutral = worldFrames(nodesFromGlb(glb), {});
  let compared = 0;
  for (const [id, p] of Object.entries(want)) { const f = got[id]; if (!f) continue; compared++; for (const k of [0, 1, 2]) expect([id, Math.abs(f.t[k] - p[k]) < 1e-5]).toEqual([id, true]); }
  expect(compared).toBeGreaterThan(60);
  const apart = (f: typeof got, a: string, b: string) => Math.hypot(...[0, 1, 2].map((k) => f[a].t[k] - f[b].t[k]));
  for (const id of ["S_mon_screen", "D_eye_median"]) expect(Math.abs(apart(neutral, "D_floor", id) - apart(got, "D_floor", id))).toBeGreaterThan(0.005);          // and the pose matters
});
