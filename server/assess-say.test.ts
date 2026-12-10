// A value as shown and as text (shared/assess/say.ts): a number that sits just past an inclusive end of a band is not
// printed as that end beside the word of the other side. The rule alone, then a whole reply made for the case, read by
// the sentence, the figure and the room's label alike.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wordOf, type Limits } from "../shared/assess/measures.ts";
import { ASSESS } from "../shared/assess/params.ts";
import type { CheckReply } from "../shared/assess/reply.ts";
import { sayShown, shownValue, stepOf, type ValueUnit } from "../shared/assess/say.ts";
import type { RoomCatalog } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { figureMarks, type Mark } from "../viewer/src/assess-figure.ts";
import { sayValue } from "../viewer/src/assess-geometry.ts";
import { roomShapes, sayMeasured } from "../viewer/src/assess-room.ts";
import { createViewingCheck } from "./assess.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";

const shown = (unit: ValueUnit, value: number, limits: Limits, signed = false) => { const s = shownValue(unit, value, limits, wordOf(value, limits)); return [s, sayShown(unit, s, signed)]; };

test("a value just past an end of a band is shown with the decimals that say so; every other value as before", () => {
  // the review's three cases: each was printed as the limit itself beside "outside"
  expect(shown("ratio", 0.4996, { limit: { min: 0.5 } })).toEqual([0.4996, "0.4996 ×"]);
  expect(shown("deg", 10.04, { limit: { max: 10 } })).toEqual([10.04, "10.04°"]);
  expect(shown("m", 0.4996, { limit: { min: 0.5 } })).toEqual([0.4996, "499.6 mm"]);
  // one more decimal when one is enough, two when it takes two, never more
  expect(ASSESS.rounding.extra_digits).toBe(2);
  expect(shown("ratio", 0.496, { limit: { min: 0.5 } })).toEqual([0.496, "0.496 ×"]);
  expect(shown("deg", 10.004, { limit: { max: 10 } })).toEqual([10.004, "10.004°"]);
  expect(shown("deg", 10.0004, { limit: { max: 10 } })).toEqual([10, "10.0°"]);                 // nearer than a hundredth of the step: the end itself
  expect(shown("m", 0.50004, { limit: { max: 0.5 } })).toEqual([0.50004, "500.04 mm"]);
  // a signed angle, and the end of a preferred band
  expect(shown("deg", 0.04, { limit: { min: -40, max: 0 } }, true)).toEqual([0.04, "+0.04°"]);
  expect(shown("deg", -40.02, { limit: { min: -40, max: 0 } }, true)).toEqual([-40.02, "-40.02°"]);
  expect(shown("deg", -14.96, { limit: { min: -40, max: 0 }, preferred: { min: -25, max: -15 } }, true)).toEqual([-14.96, "-14.96°"]);
  // on the inside of an inclusive end the rounded number reads as its word already: nothing is added
  expect(shown("ratio", 0.5004, { limit: { min: 0.5 } })).toEqual([0.5, "0.50 ×"]);
  expect(shown("deg", 9.96, { limit: { max: 10 } })).toEqual([10, "10.0°"]);
  expect(shown("m", 0.5, { limit: { min: 0.5 } })).toEqual([0.5, "500 mm"]);
  expect(shown("deg", -0.04, { limit: { min: -40, max: 0 } }, true)).toEqual([0, "0.0°"]);       // never "-0"
  // away from an end: the unit's own step
  expect(shown("deg", 3.5449, { limit: { min: -40, max: 0 } }, true)).toEqual([3.5, "+3.5°"]);
  expect(shown("m", 0.86849, { limit: { min: 0.5 } })).toEqual([0.868, "868 mm"]);
  expect(shown("ratio", 1.7849, { limit: { min: 0.5 } })).toEqual([1.78, "1.78 ×"]);
  // the number as shown always reads as the word of the unrounded value, wherever it lies about an end
  // (but for the sliver nearer than the finest step shown)
  const finest = (unit: ValueUnit) => stepOf(unit) / 10 ** ASSESS.rounding.extra_digits;
  for (const [unit, limits] of [["deg", { limit: { min: -40, max: 0 }, preferred: { min: -25, max: -15 } }], ["deg", { limit: { max: 10 } }], ["m", { limit: { min: 0.5 } }], ["ratio", { limit: { min: 0.5 } }]] as [ValueUnit, Limits][])
    for (const end of [limits.limit.min, limits.limit.max, limits.preferred?.min, limits.preferred?.max]) if (end !== undefined)
      for (let k = -300; k <= 300; k++) {
        const value = end + k * finest(unit) * 0.37, word = wordOf(value, limits), s = shownValue(unit, value, limits, word);
        if (Math.abs(value - end) > finest(unit) / 2) expect([unit, value, wordOf(s, limits)]).toEqual([unit, value, word]);
        expect(Math.abs(s - value)).toBeLessThanOrEqual(stepOf(unit) / 2 + 1e-12);
        expect(sayShown(unit, s)).toMatch(/^-?\d+(\.\d+)? ?(°|mm|×)$/);
      }
});

let catalog: RoomCatalog;
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-assess-say-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  rmSync(dir, { recursive: true, force: true });
}, 120_000);

test("a whole reply: a display moved to just nearer than its distance limit reads the same in the sentence, the figure and the room", () => {
  const RATIO = "nureg0700r4.12.1.1.3.1-2", demo: SceneView = viewOf(newRoom("5c1e0a11-0d00-4000-8000-000000000002", "Control room", catalog, "small"), catalog);
  const station = demo.byId.get("station-b")!, from = demo.byId.get("display-a")!;
  // the display slid toward the seat by t (0: where it stands, 1: on the seat's own place)
  const at = (t: number): CheckReply => {
    const scene = structuredClone(demo), display = scene.byId.get("display-a")!;
    display.x = from.x + (station.x - from.x) * t; display.y = from.y + (station.y - from.y) * t;
    return createViewingCheck()(scene, catalog, { id: "assessment.check", args: { viewer: "station-b", target: "display-a", checks: [RATIO] } });
  };
  const first = (r: CheckReply) => r.findings[0]!.values[0]!;
  expect(first(at(0)).nominal).toBe("inside"); expect(first(at(0.9)).nominal).toBe("outside");
  // where the first eye crosses the limit of half the display's larger dimension, then a little past it
  let lo = 0, hi = 0.9;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (first(at(mid)).nominal === "outside") hi = mid; else lo = mid; }
  const span = Math.hypot(station.x - from.x, station.y - from.y), past = [1, 2, 3, 4, 5, 6].map(n => at(hi + n * 0.0001 / span)).find(r => { const v = first(r).value; return v >= 0.4995 && v < 0.49995; });
  // (before the rule every one of these was shown as 0.5)
  expect(past).toBeDefined();
  const reply = past!, f = reply.findings[0]!, v = f.values[0]!, text = sayShown("ratio", v.value);
  expect(f.limit).toEqual({ min: 0.5 }); expect(f.rests.rangeMm).toBeNull();
  expect([v.nominal, v.word]).toEqual(["outside", "outside"]);
  expect(text).toMatch(/^0\.499\d ×$/);
  // the sentence: the word and a number that reads as that word
  const lines = reply.text.split("\n").slice(f.lines[0], f.lines[0] + f.lines[1]);
  expect(lines[1]).toContain("outside in the model for women-p5 upright (" + text + ")");
  expect(lines[1]).not.toContain("(0.50 ×)");
  expect(lines[2]).toStartWith("Limit: at least 0.5 × the display's larger dimension.");
  for (const x of f.values) expect(wordOf(x.value, { limit: f.limit })).toBe(x.nominal);
  // the figure's list of eyes and the room's label print the same number
  expect(sayValue(f, v.value)).toBe(text);
  const texts = (m: Mark): string[] => [...(m.text !== undefined ? [m.text] : []), ...m.kids.flatMap(texts)];
  expect(texts(figureMarks(reply, f, 0))).toContain(text);
  expect(sayMeasured(f, 0)).toContain("(" + text + ")");
  expect(roomShapes(f, 0, reply).eyes[0]!.says).toBe("women-p5 upright · " + text + " · outside");
});
