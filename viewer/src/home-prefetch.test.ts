// bun test viewer/src — when the homepage fetches the demo's files ahead, and how it stops.
import { expect, test } from "bun:test";
import { fetchAhead, mayPrefetch } from "./home-prefetch.ts";

test("never for a touch screen, a browser that saves data or a slow line", () => {
  expect(mayPrefetch(undefined, false, false)).toBe(true);              // Safari and Firefox say nothing of the line
  expect(mayPrefetch({ effectiveType: "4g", downlink: 10 }, false, false)).toBe(true);
  for (const line of [{ saveData: true }, { effectiveType: "3g" }, { effectiveType: "slow-2g" }, { effectiveType: "4g", downlink: 1.2 }]) expect(mayPrefetch(line, false, false)).toBe(false);
  expect(mayPrefetch(undefined, true, false)).toBe(false);
  expect(mayPrefetch(undefined, false, true)).toBe(false);
});
function line(bytesPerMs: number, size = 100_000) {
  let now = 1, active = 0, most = 0; const got: string[] = [], waiting: (() => void)[] = [];
  const get = (url: string) => new Promise<number>(r => { got.push(url); most = Math.max(most, ++active); waiting.push(() => { active--; now += size / bytesPerMs; r(size); }); });
  const run = async () => { while (waiting.length) { waiting.shift()!(); for (let i = 0; i < 5; i++) await Promise.resolve(); } };
  return { get, run, got, now: () => now, most: () => most };
}
const LIST = Array.from({ length: 12 }, (_, i) => "/f" + i);
test("in order, each once, at most so many at a time", async () => {
  const l = line(2500), job = fetchAhead(LIST, () => 2, () => true, l.get, l.now); job.more(); await l.run();
  expect(await job.done).toBe(true); expect(l.got).toEqual(LIST); expect(l.most()).toBe(2);
});
test("a line that shows itself too slow ends it", async () => {
  const l = line(100), job = fetchAhead(LIST, () => 2, () => true, l.get, l.now); job.more(); await l.run();
  expect(await job.done).toBe(false); expect(l.got.length).toBeLessThan(8);
});
test("a hidden page pauses, a click ends", async () => {
  let front = true; const l = line(2500), job = fetchAhead(LIST, () => 2, () => front, l.get, l.now); job.more(); front = false; await l.run();
  expect(l.got.length).toBe(2);
  front = true; job.more(); expect(l.got.length).toBe(4); job.stop(); await l.run();
  expect(await job.done).toBe(false); expect(l.got.length).toBe(4);
});
