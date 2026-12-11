import { expect, test } from "bun:test";
import { mergeLights } from "./room.ts";

test("mergeLights keeps few points as they are and merges the closest pair into a weighted centroid", () => {
  expect(mergeLights([[1, 1], [3, 3]], 5)).toEqual([{ x: 1, y: 1, count: 1 }, { x: 3, y: 3, count: 1 }]);
  const g = mergeLights([[0, 0], [0.2, 0], [4, 0], [4.2, 0], [8, 0]], 3);
  expect(g.length).toBe(3);
  expect(g.reduce((n, p) => n + p.count, 0)).toBe(5);
  expect(g.map(p => p.x).sort((a, b) => a - b)).toEqual([expect.closeTo(0.1, 6), expect.closeTo(4.1, 6), 8]);
  // a merged group weighs more than a single light
  const w = mergeLights([[0, 0], [0, 0], [1, 0], [10, 0]], 2);
  expect(w.find(p => p.count === 3)?.x).toBeCloseTo(1 / 3, 6);
});
