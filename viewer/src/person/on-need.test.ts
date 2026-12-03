// Helpers started on need and ended when idle (on-need.ts): the people's decoder workers.
import { test, expect } from "bun:test";
import { OnNeed } from "./on-need.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const make = (keepMs = 20) => { const log: string[] = [], n = new OnNeed({ start: () => log.push("start"), stop: () => log.push("stop"), keepMs }); return { log, n }; };

test("started by the first use, ended only after the last one and the time kept", async () => {
  const { log, n } = make();
  expect(n.running).toBe(false);
  let endA = () => {}, endB = () => {};
  const a = n.use(() => new Promise<void>((r) => { endA = r; })), b = n.use(() => new Promise<void>((r) => { endB = r; }));
  expect(log).toEqual(["start"]); expect(n.running).toBe(true);
  endA(); await a; await sleep(40);
  expect(log).toEqual(["start"]);      // b still runs: however long, they stay
  endB(); await b; await sleep(5);
  expect(log).toEqual(["start"]);      // kept a while
  await sleep(40);
  expect(log).toEqual(["start", "stop"]); expect(n.running).toBe(false);
});

test("a use within the time kept keeps them; one after it starts them again", async () => {
  const { log, n } = make();
  await n.use(() => 1); await sleep(5);
  expect(await n.use(async () => 2)).toBe(2);
  await sleep(10); expect(log).toEqual(["start"]);      // the first use's time has run out, the second's has not
  await sleep(30); expect(log).toEqual(["start", "stop"]);
  await n.use(() => 3);
  expect(log).toEqual(["start", "stop", "start"]); expect(n.starts).toBe(2);
  await sleep(40); expect(log).toEqual(["start", "stop", "start", "stop"]);
});

test("work that fails is over like any other", async () => {
  const { log, n } = make();
  await expect(n.use(async () => { throw new Error("no file"); })).rejects.toThrow("no file");
  await sleep(40);
  expect(log).toEqual(["start", "stop"]);
});

test("kept for good when the time kept is not finite", async () => {
  const { log, n } = make(Infinity);
  await n.use(() => 1); await sleep(30);
  expect(log).toEqual(["start"]); expect(n.running).toBe(true);
});
