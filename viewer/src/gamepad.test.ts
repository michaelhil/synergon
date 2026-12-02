import { describe, expect, test } from "bun:test";
import { readPads, still, stick, trigger } from "./gamepad.ts";

const pad = (o: { axes?: number[]; pressed?: number[]; lt?: number; rt?: number; mapping?: string } = {}) => {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = i === 6 ? o.lt ?? 0 : i === 7 ? o.rt ?? 0 : o.pressed?.includes(i) ? 1 : 0;
    return { pressed: value > 0.5, touched: value > 0, value };
  });
  return { axes: o.axes ?? [0, 0, 0, 0], buttons, mapping: o.mapping ?? "standard", connected: true, id: "test", index: 0, timestamp: 0 } as unknown as Gamepad;
};

describe("game controller input", () => {
  test("a stick at rest or drifting inside the dead zone asks for nothing", () => {
    expect(stick(0, 0)).toEqual([0, 0]);
    expect(stick(0.12, -0.1)).toEqual([0, 0]);
  });
  test("full deflection gives 1, the response is gentle near the centre, the direction is kept", () => {
    const [x, y] = stick(1, 0);
    expect(x).toBeCloseTo(1, 6); expect(y).toBe(0);
    const [hx] = stick(0.59, 0);                 // half way between the dead zone and the edge
    expect(hx).toBeCloseTo(0.25, 2);
    const [dx, dy] = stick(-0.6, 0.8);           // a diagonal at full deflection
    expect(Math.hypot(dx, dy)).toBeCloseTo(1, 6); expect(dx / dy).toBeCloseTo(-0.75, 6);
  });
  test("triggers: dead zone, then 0 … 1", () => {
    expect(trigger(0.03)).toBe(0); expect(trigger(1)).toBeCloseTo(1, 6); expect(trigger(0.5)).toBeGreaterThan(0);
  });
  test("one pad: sticks, triggers and buttons read in the standard layout", () => {
    const { input, pressed, standard, other } = readPads([pad({ axes: [1, 0, 0, -1], rt: 1, pressed: [3, 5, 12] })]);
    expect(standard).toBe(1); expect(other).toBe(0);
    expect(input.move[0]).toBeCloseTo(1, 6); expect(input.turn[1]).toBeCloseTo(-1, 6);
    expect(input.zoom).toBeCloseTo(1, 6); expect(input.rise).toBe(1);
    expect([...pressed].sort()).toEqual(["rb", "up", "y"]);
  });
  test("the left trigger zooms out, both together cancel", () => {
    expect(readPads([pad({ lt: 1 })]).input.zoom).toBeCloseTo(-1, 6);
    expect(readPads([pad({ lt: 1, rt: 1 })]).input.zoom).toBeCloseTo(0, 6);
  });
  test("a controller listed twice (Safari) reads once; the strongest value of two pads wins", () => {
    const twice = readPads([pad({ axes: [0.9, 0, 0, 0], pressed: [0] }), pad({ axes: [0.9, 0, 0, 0], pressed: [0] })]);
    expect(twice.input.move[0]).toBeCloseTo(stick(0.9, 0)[0], 6); expect([...twice.pressed]).toEqual(["a"]);
    const two = readPads([pad({ axes: [0.3, 0, 0, 0] }), pad({ axes: [-0.8, 0, 0, 0] })]);
    expect(two.input.move[0]).toBeLessThan(-0.5);
  });
  test("a pad outside the standard layout is counted, not read; empty slots are skipped", () => {
    const r = readPads([null, pad({ axes: [1, 1, 1, 1], pressed: [0], mapping: "" })]);
    expect(r.standard).toBe(0); expect(r.other).toBe(1); expect(r.pressed.size).toBe(0); expect(still(r.input)).toBe(true);
  });
});
