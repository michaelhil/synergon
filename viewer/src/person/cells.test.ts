// The skin and leather pore patterns (materials.ts cells) by grid search give the same heights as trying every point.
import { expect, test } from "bun:test";
import { cells } from "./materials.ts";
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function cellsReference(nCells: number, seed: number) {
  const r = rng(seed), pts: [number, number][] = []; for (let i = 0; i < nCells; i++) pts.push([r(), r()]);
  return (x: number, y: number) => { let d1 = 9, d2 = 9; for (const [px, py] of pts) { let dx = Math.abs(x - px), dy = Math.abs(y - py); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } return Math.sqrt(d2) - Math.sqrt(d1); };
}
test("cells: the grid search finds the same two nearest points as the full search", () => {
  for (const [k, seed, n] of [[160, 7, 256], [60, 3, 256], [5, 1, 64], [1000, 11, 128]]) {
    const a = cells(k, seed), b = cellsReference(k, seed);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = a(x / n, y / n), v = b(x / n, y / n); if (u !== v) throw new Error(`${k} cells, seed ${seed}: ${x},${y}: ${u} != ${v}`); }
  }
  expect(true).toBe(true);
});
