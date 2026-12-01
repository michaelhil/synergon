// The viewing check's measures (shared/assess/measures.ts): known answers, a mirrored and a moved room, a value exactly
// on a limit, the drawn zone against the word, and the flip distance against an eye actually moved.
import { expect, test } from "bun:test";
import { edgeAngles, flip, inZone, measure, MEASURES, valueAt, wordOf, zone, type Limits, type Measured, type MeasureKind, type Subject, type V3 } from "../shared/assess/measures.ts";

const DEG = 180 / Math.PI;
const ok = (m: Measured | string): Measured => { if (typeof m === "string") throw new Error(m); return m; };
/** A flat display at `point` facing `normal` (horizontal), width along the horizontal, height up. */
const sheet = (point: V3, normal: V3, size: [number, number] = [1.6, 0.9]) => ({ point, normal, across: [normal[1], -normal[0], 0] as V3, up: [0, 0, 1] as V3, size, flat: true });
const LIMITS: Record<MeasureKind, Limits> = {
  "elevation": { limit: { min: -40, max: 0 }, preferred: { min: -25, max: -15 } },
  "plan-angle": { limit: { min: -35, max: 35 }, preferred: { min: -15, max: 15 } },
  "normal-angle": { limit: { max: 30 }, preferred: { max: 20 } },
  "distance": { limit: { min: 0.5 } },
  "distance-ratio": { limit: { min: 0.5 } },
};

test("known answers", () => {
  // a target 0.20 m below the eye, 0.80 m ahead: 14.0° below the horizontal
  const below = ok(measure("elevation", { eye: [0, 0, 1.2], target: { point: [0.8, 0, 1.0] } }));
  expect(below.value).toBeCloseTo(-Math.atan(0.2 / 0.8) * DEG, 12);
  expect(below.at).toEqual([0.8, expect.closeTo(0.2, 12)]);
  expect(below.witness).toEqual([[0, 0, 1.2], [0.8, 0, 1.0]]);
  expect(below.reference).toEqual([-1, 0, 0]);                       // from the target toward the eye
  expect(ok(measure("elevation", { eye: [0, 0, 1.2], target: { point: [0.8, 0, 1.25] } })).value).toBeCloseTo(Math.atan(0.05 / 0.8) * DEG, 12);
  expect(Object.is(ok(measure("elevation", { eye: [0, 0, 1.2], target: { point: [0.8, 0, 1.2] } })).value, -0) || ok(measure("elevation", { eye: [0, 0, 1.2], target: { point: [0.8, 0, 1.2] } })).value === 0).toBe(true);
  // a target 0.30 m to the left of the forward axis, 0.80 m ahead: +20.6°; to the right: negative; height plays no part
  const leftOf = (y: number, z = 1.1) => ok(measure("plan-angle", { eye: [0, 0, 1.2], axis: [1, 0, 0], target: { point: [0.8, y, z] } })).value;
  expect(leftOf(0.3)).toBeCloseTo(Math.atan(0.3 / 0.8) * DEG, 12);
  expect(leftOf(-0.3)).toBeCloseTo(-Math.atan(0.3 / 0.8) * DEG, 12);
  expect(leftOf(0.3, 2.5)).toBeCloseTo(leftOf(0.3), 12);
  expect(ok(measure("plan-angle", { eye: [0, 0, 1.2], axis: [1, 0, 0], target: { point: [0.6, 0.5, 1.1] } })).value).toBeCloseTo(39.8056, 3);
  // a display at the origin facing +y, an eye 3 m in front and 1 m to the side: 18.4° off its centre line, either side
  const wall = sheet([0, 0, 1.6], [0, 1, 0]);
  expect(ok(measure("normal-angle", { eye: [1, 3, 1.2], target: wall })).value).toBeCloseTo(Math.atan(1 / 3) * DEG, 12);
  expect(ok(measure("normal-angle", { eye: [-1, 3, 1.2], target: wall })).value).toBeCloseTo(Math.atan(1 / 3) * DEG, 12);
  expect(ok(measure("normal-angle", { eye: [2, 3, 0.2], target: wall })).value).toBeCloseTo(Math.atan(2 / 3) * DEG, 12);
  expect(ok(measure("normal-angle", { eye: [1, -3, 1.2], target: wall })).value).toBeCloseTo(180 - Math.atan(1 / 3) * DEG, 12);   // behind it
  // distances
  expect(ok(measure("distance", { eye: [0, 0, 1.2], target: { point: [0.6, 0, 1.0] } })).value).toBeCloseTo(Math.sqrt(0.4), 12);
  // a 1.6 × 0.9 m display, an eye 2 m straight in front of its centre: 2.00 m / 1.6 = 1.25, measured to the centre
  const front = ok(measure("distance-ratio", { eye: [0, 2, 1.6], target: wall }));
  expect(front.value).toBeCloseTo(1.25, 12); expect(front.scale).toBe(1.6); expect(front.witness[1]).toEqual([0, 0, 1.6]);
  // an eye beyond its right edge and below it: measured to the nearest corner of the active area
  const corner = ok(measure("distance-ratio", { eye: [-1.4, 0.6, 0.8], target: wall }));
  expect(corner.witness[1]).toEqual([-0.8, 0, expect.closeTo(1.15, 12)]);
  expect(corner.value).toBeCloseTo(Math.hypot(0.6, 0.6, 0.35) / 1.6, 12);
  // the larger dimension, not the width: a tall display
  expect(ok(measure("distance-ratio", { eye: [0, 2, 1.6], target: sheet([0, 0, 1.6], [0, 1, 0], [0.5, 2.0]) })).value).toBeCloseTo(1.0, 12);
});

test("what cannot be measured says why", () => {
  expect(measure("elevation", { eye: [1, 1, 1], target: { point: [1, 1, 1] } })).toBe("the eye is at the target point");
  expect(measure("plan-angle", { eye: [0, 0, 1], target: { point: [1, 0, 1] } })).toBe("no forward axis");
  expect(measure("normal-angle", { eye: [0, 0, 1], target: { point: [1, 0, 1], normal: [0, 0, 1] } })).toBe("the display has no horizontal facing");
  expect(measure("distance-ratio", { eye: [0, 0, 1], target: { point: [1, 0, 1] } })).toBe("the display is not a flat sheet with a known size");
  expect(measure("distance-ratio", { eye: [0, 3, 1], target: { ...sheet([0, 0, 1], [0, 1, 0]), flat: false } })).toBe("the display is not a flat sheet with a known size");
  expect(measure("distance", { eye: [0, NaN, 1], target: { point: [1, 0, 1] } })).toBe("a position is not a number");
});

/** A deterministic stream of numbers in [0, 1). */
function stream(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function subjects(n: number, seed: number): Subject[] {
  const r = stream(seed), out: Subject[] = [];
  for (let k = 0; k < n; k++) {
    const yaw = r() * 2 * Math.PI, normal: V3 = [Math.cos(yaw), Math.sin(yaw), 0], point: V3 = [r() * 8, r() * 6, 0.6 + r() * 2];
    const turn = (r() - 0.5) * Math.PI, axis: V3 = [-Math.cos(yaw + turn), -Math.sin(yaw + turn), 0];
    out.push({ eye: [point[0] + normal[0] * (0.3 + r() * 4) + (r() - 0.5) * 4, point[1] + normal[1] * (0.3 + r() * 4) + (r() - 0.5) * 4, 0.9 + r() * 0.8], axis, target: sheet(point, normal, [0.4 + r() * 2, 0.3 + r()]) });
  }
  return out;
}

test("a mirrored room and a moved room measure the same", () => {
  const rz = (p: V3, a: number): V3 => [Math.cos(a) * p[0] - Math.sin(a) * p[1], Math.sin(a) * p[0] + Math.cos(a) * p[1], p[2]];
  const move = (s: Subject, a: number, d: V3): Subject => {
    const at = (p: V3): V3 => { const q = rz(p, a); return [q[0] + d[0], q[1] + d[1], q[2] + d[2]]; }, t = s.target;
    return { eye: at(s.eye), axis: rz(s.axis!, a), target: { ...t, point: at(t.point), normal: rz(t.normal!, a), across: rz(t.across!, a), up: rz(t.up!, a) } };
  };
  const mirror = (s: Subject): Subject => {
    const m = (p: V3): V3 => [p[0], -p[1], p[2]], t = s.target;
    return { eye: m(s.eye), axis: m(s.axis!), target: { ...t, point: m(t.point), normal: m(t.normal!), across: m(t.across!), up: m(t.up!) } };
  };
  for (const s of subjects(60, 11)) for (const kind of MEASURES) {
    const a = ok(measure(kind, s)), moved = ok(measure(kind, move(s, 1.234, [3.5, -2.25, 0.4]))), flipped = ok(measure(kind, mirror(s)));
    expect(moved.value).toBeCloseTo(a.value, 9);
    expect(moved.at[0]).toBeCloseTo(a.at[0], 9); expect(moved.at[1]).toBeCloseTo(a.at[1], 9);
    // only the plan-angle has a side: mirrored, left becomes right
    expect(flipped.value).toBeCloseTo(kind === "plan-angle" ? -a.value : a.value, 9);
  }
});

test("exactly on a limit is inside; the value is compared as it is, not rounded", () => {
  expect(wordOf(0, LIMITS.elevation)).toBe("inside");
  expect(wordOf(-0, LIMITS.elevation)).toBe("inside");
  expect(wordOf(1e-12, LIMITS.elevation)).toBe("outside");          // shown as 0.0, still outside
  expect(wordOf(-40, LIMITS.elevation)).toBe("inside");
  expect(wordOf(-40.0000001, LIMITS.elevation)).toBe("outside");
  expect(wordOf(-15, LIMITS.elevation)).toBe("preferred");
  expect(wordOf(-25, LIMITS.elevation)).toBe("preferred");
  expect(wordOf(-14.999, LIMITS.elevation)).toBe("inside");
  expect(wordOf(35, LIMITS["plan-angle"])).toBe("inside");
  expect(wordOf(0.5, LIMITS.distance)).toBe("inside");
  expect(wordOf(0.49999, LIMITS.distance)).toBe("outside");
  expect(wordOf(30, LIMITS["normal-angle"])).toBe("inside");
  expect(wordOf(20, LIMITS["normal-angle"])).toBe("preferred");
  // an eye level with the target: 0.0 is inside, and a flip distance of nothing
  const level = ok(measure("elevation", { eye: [0, 0, 1.2], target: { point: [0.8, 0, 1.2] } }));
  expect(wordOf(level.value, LIMITS.elevation)).toBe("inside");
  expect(flip("elevation", LIMITS.elevation, level.at)).toEqual({ flip: 0, to: "outside", margin: 0 });
  // exactly 0.500 m
  const half = ok(measure("distance", { eye: [0, 0, 1], target: { point: [0.3, 0.4, 1] } }));
  expect(half.value).toBe(0.5);
  expect(wordOf(half.value, LIMITS.distance)).toBe("inside");
});

test("the drawn zone and the word agree at every position", () => {
  let checked = 0;
  for (const s of subjects(400, 5)) for (const kind of MEASURES) {
    const m = ok(measure(kind, s)), limits = LIMITS[kind], z = zone(kind, limits, m.scale), word = wordOf(m.value, limits);
    const drawn = !inZone(z, "limit", m.at) ? "outside" : inZone(z, "preferred", m.at) ? "preferred" : "inside";
    // within a billionth of a band's end the two computations may round differently; nowhere else
    const ends = [limits.limit.min, limits.limit.max, limits.preferred?.min, limits.preferred?.max].filter((b): b is number => b !== undefined);
    if (ends.some(b => Math.abs(b - m.value) < 1e-9)) continue;
    expect(drawn).toBe(word); checked++;
  }
  expect(checked).toBeGreaterThan(1900);
  // the shapes themselves
  expect(zone("elevation", LIMITS.elevation)).toEqual({ shape: "wedge", unit: "deg", limit: [0, 40], preferred: [15, 25] });
  expect(zone("plan-angle", LIMITS["plan-angle"])).toEqual({ shape: "wedge", unit: "deg", limit: [-35, 35], preferred: [-15, 15] });
  expect(zone("normal-angle", LIMITS["normal-angle"])).toEqual({ shape: "wedge", unit: "deg", limit: [-30, 30], preferred: [-20, 20] });
  expect(zone("distance", LIMITS.distance)).toEqual({ shape: "ring", unit: "m", limit: [0.5, null] });
  expect(zone("distance-ratio", LIMITS["distance-ratio"], 1.6)).toEqual({ shape: "ring", unit: "m", limit: [0.8, null] });
});

test("the flip distance is how far the eye moves before the word changes", () => {
  // each measure's own direction of movement, as a change of the eye
  const along = (kind: MeasureKind, s: Subject, m: Measured): V3[] => {
    if (kind === "elevation") return [[0, 0, 1], [0, 0, -1]];
    if (kind === "plan-angle") { const a = s.axis!; return [[-a[1], a[0], 0], [a[1], -a[0], 0]]; }
    if (kind === "normal-angle") { const a = s.target.across!; return [a, [-a[0], -a[1], -a[2]]]; }
    const d = m.witness[0].map((x, k) => x - m.witness[1][k]!) as V3, n = Math.hypot(...d);
    return [d.map(x => x / n) as V3, d.map(x => -x / n) as V3];
  };
  let seen = 0;
  for (const s of subjects(300, 23)) for (const kind of MEASURES) {
    const m = ok(measure(kind, s)), limits = LIMITS[kind], f = flip(kind, limits, m.at, m.scale), word = wordOf(m.value, limits);
    if (f.flip === null) continue;
    const moved = (dir: V3, by: number): string => {
      const eye = s.eye.map((x, k) => x + dir[k]! * by) as V3;
      // for the ratio the eye moves along the line to the nearest point of the display, which stays the nearest
      return wordOf(ok(measure(kind, { ...s, eye })).value, limits);
    };
    const dirs = along(kind, s, m);
    // a little less than the flip distance, either way: the same word
    for (const d of dirs) expect(moved(d, Math.max(0, f.flip - 1e-6))).toBe(word);
    // a little more, one of the two ways: the other word
    const after = dirs.map(d => moved(d, f.flip! + 1e-6));
    expect(after.some(w => w !== word)).toBe(true);
    expect(after.filter(w => w !== word)).toContain(f.to!);
    // the margin is the same kind of distance to the limit band's nearest end, signed
    if (f.margin !== null) { expect(Math.sign(f.margin) >= 0).toBe(word !== "outside" || f.margin === 0); expect(Math.abs(f.margin)).toBeGreaterThanOrEqual(f.flip - 1e-12); }
    seen++;
  }
  expect(seen).toBeGreaterThan(1200);
  // known flips: an eye 0.142 m above a target 0.84 m ahead, limits 0 … −40°, preferred −15 … −25°
  const f = flip("elevation", LIMITS.elevation, [0.84, 0.142]);
  expect(f.margin).toBeCloseTo(0.142, 12);                                   // down to level with the target
  expect(f.flip).toBeCloseTo(0.84 * Math.tan(15 / DEG) - 0.142, 12);         // up into the preferred band
  expect(f.to).toBe("preferred");
  // a seat 2.82 m in front of a display and 1.35 m off its centre line: 0.278 m inside the 30° line, 0.324 m outside the 20° line
  const g = flip("normal-angle", LIMITS["normal-angle"], [2.82, -1.35]);
  expect(g.margin).toBeCloseTo(2.82 * Math.tan(30 / DEG) - 1.35, 12);
  expect(g.flip).toBeCloseTo(g.margin!, 12); expect(g.to).toBe("outside");
  expect(flip("normal-angle", { limit: { max: 10 } }, [2.82, -1.35]).margin).toBeCloseTo(-(1.35 - 2.82 * Math.tan(10 / DEG)), 12);
  // behind the display no sideways move helps
  expect(flip("normal-angle", LIMITS["normal-angle"], [-1, 0.2])).toEqual({ flip: null, to: null, margin: null });
  expect(flip("distance", LIMITS.distance, [0.8, 0.3]).flip).toBeCloseTo(Math.hypot(0.8, 0.3) - 0.5, 12);
  expect(flip("distance-ratio", LIMITS["distance-ratio"], [3, -0.6], 1.632).margin).toBeCloseTo(Math.hypot(3, 0.6) - 0.816, 12);
});

test("the value comes from the plane position alone", () => {
  for (const s of subjects(50, 3)) for (const kind of MEASURES) { const m = ok(measure(kind, s)); expect(valueAt(kind, m.at, m.scale)).toBe(m.value); }
});

test("the side edges of a flat and of a curved screen, seen from above", () => {
  // a 1.2 m wide flat screen 0.9 m ahead: its edges are at ±atan(0.6 / 0.9)
  const flat: Subject = { eye: [0, 0, 1.2], axis: [1, 0, 0], target: sheet([0.9, 0, 1.2], [-1, 0, 0], [1.2, 0.34]) };
  const [a, b] = edgeAngles(flat)!;
  expect(a).toBeCloseTo(-Math.atan(0.6 / 0.9) * DEG, 9); expect(b).toBeCloseTo(Math.atan(0.6 / 0.9) * DEG, 9);
  // the same chord with its edges 0.1 m nearer the eye: wider angles
  const [c, d] = edgeAngles({ ...flat, target: { ...flat.target, bow: 0.1 } })!;
  expect(d).toBeCloseTo(Math.atan(0.6 / 0.8) * DEG, 9); expect(c).toBeCloseTo(-d, 9);
  expect(edgeAngles({ eye: [0, 0, 1], target: { point: [1, 0, 1] } })).toBeNull();
});
