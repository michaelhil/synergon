// The crease weights (cavityOf) are the same as the first implementation's, which welded vertices through a map of string
// keys and took 50 ms on the operator at every load: same groups, same numbering, the same arithmetic in the same order.
import { expect, test } from "bun:test";
import * as THREE from "three";
import { cavityOf } from "./avatar.ts";
import { section } from "./params.ts";
const LOOK = section("look");
function cavityOfReference(g: THREE.BufferGeometry): Float32Array {
  const P = g.attributes.position, n = P.count, I = g.index, out = new Float32Array(n);
  const keys = new Map<string, number>(), wid = new Int32Array(n), pos: number[] = [];
  for (let v = 0; v < n; v++) { const k = `${Math.round(P.getX(v) * 1e5)},${Math.round(P.getY(v) * 1e5)},${Math.round(P.getZ(v) * 1e5)}`; let id = keys.get(k); if (id === undefined) { id = keys.size; keys.set(k, id); pos.push(P.getX(v), P.getY(v), P.getZ(v)); } wid[v] = id; }
  const W = keys.size, nrm = new Float64Array(W * 3), sum = new Float64Array(W * 3), cnt = new Float64Array(W), el = new Float64Array(W), edges: number[] = [];
  const nt = I ? I.count : n;
  for (let t = 0; t < nt; t += 3) {
    const a = wid[I ? I.getX(t) : t], b = wid[I ? I.getX(t + 1) : t + 1], c = wid[I ? I.getX(t + 2) : t + 2]; if (a === b || b === c || a === c) continue;
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2], vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const q of [a, b, c]) { nrm[3 * q] += fx; nrm[3 * q + 1] += fy; nrm[3 * q + 2] += fz; }
    for (const [i, j] of [[a, b], [b, c], [c, a]]) { edges.push(i, j); for (const [p, q] of [[i, j], [j, i]]) { sum[3 * p] += pos[3 * q]; sum[3 * p + 1] += pos[3 * q + 1]; sum[3 * p + 2] += pos[3 * q + 2]; cnt[p]++; el[p] += Math.hypot(pos[3 * q] - pos[3 * p], pos[3 * q + 1] - pos[3 * p + 1], pos[3 * q + 2] - pos[3 * p + 2]); } }
  }
  let c = new Float64Array(W);
  for (let i = 0; i < W; i++) { if (!cnt[i]) continue; const L = Math.hypot(nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]) || 1, e = el[i] / cnt[i] || 1;
    c[i] = ((sum[3 * i] / cnt[i] - pos[3 * i]) * nrm[3 * i] + (sum[3 * i + 1] / cnt[i] - pos[3 * i + 1]) * nrm[3 * i + 1] + (sum[3 * i + 2] / cnt[i] - pos[3 * i + 2]) * nrm[3 * i + 2]) / L / e; }
  for (let it = 0; it < LOOK.cavity_smooth; it++) { const acc = new Float64Array(W), k = new Float64Array(W);
    for (let e = 0; e < edges.length; e += 2) { const i = edges[e], j = edges[e + 1]; acc[i] += c[j]; k[i]++; acc[j] += c[i]; k[j]++; }
    const nx = new Float64Array(W); for (let i = 0; i < W; i++) nx[i] = k[i] ? 0.5 * c[i] + 0.5 * acc[i] / k[i] : c[i]; c = nx; }
  for (let v = 0; v < n; v++) out[v] = Math.min(1, Math.max(0, c[wid[v]] * LOOK.cavity_gain));
  return out;
}
function mesh(seed: number) {
  // a bumpy grid with UV seams (rows split into duplicate vertices) and positions that round to the same key
  let s = seed; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const N = 40, pos: number[] = [], idx: number[] = [], id = (x: number, y: number) => y * (N + 1) + x;
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) pos.push(x / N - 0.5, 0.05 * Math.sin(x * 0.7) * Math.cos(y * 0.5) + 0.01 * r(), y / N - 0.5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) idx.push(id(x, y), id(x + 1, y), id(x, y + 1), id(x + 1, y), id(x + 1, y + 1), id(x, y + 1));
  const base = pos.length / 3;
  for (let x = 0; x <= N; x++) { const v = id(x, N >> 1); pos.push(pos[3 * v] + (r() - 0.5) * 4e-6, pos[3 * v + 1], pos[3 * v + 2]); }      // seam copies within 0.01 mm
  for (let k = 0; k < idx.length; k += 3) if (r() < 0.3) for (let c = 0; c < 3; c++) { const v = idx[k + c], y = Math.floor(v / (N + 1)); if (y === N >> 1 && v < base) idx[k + c] = base + (v % (N + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
  return g;
}
test("cavityOf gives the reference implementation's values exactly", () => {
  for (const seed of [1, 7, 42]) {
    const g = mesh(seed), a = cavityOf(g), b = cavityOfReference(g);
    expect(a.length).toBe(b.length);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
    expect(Math.max(...a)).toBeGreaterThan(0);
  }
});
