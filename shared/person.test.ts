// bun test shared — a person's look, body and posture (shared/person.ts) and the argument schemas (shared/schema.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applySet, defaultPerson, resolvePosture } from "./person.ts";
import { readPackage, type PersonPackage } from "./person-model.ts";
import { check, Refusal } from "./schema.ts";

const MANIKIN = join(import.meta.dir, "..", "assets", "manikin");
const pkg = (id: string): PersonPackage => {
  const d = join(MANIKIN, id), m = JSON.parse(readFileSync(join(d, `${id}.avatar.json`), "utf8"));
  return readPackage(id, m, new Uint8Array(readFileSync(join(d, m.glb))), JSON.parse(readFileSync(join(d, m.posesFile), "utf8")));
};
const packages = Object.fromEntries(["operator-m", "operator-f", "clay-m", "clay-f"].map((id) => [id, pkg(id)])), man = defaultPerson(packages)!, people = { packages, defaultPerson: man };
const refused = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof Refusal) return [e.code, e.message] as const; throw e; } return ["ok", ""] as const; };

describe("a person's look and body", () => {
  test("the default is the median man at work; a change leaves the person it starts from alone", () => {
    expect(man).toEqual({ style: "dressed", sex: "male", tone: "light", glasses: true, headset: true, preset: "P50 man", posture: "operating", body: { stature: 1756.2, mass: 85.5 } });
    const before = structuredClone(man), p = applySet(people, man, { style: "clay", glasses: false, headset: false, tone: "dark" });
    expect(p).toMatchObject({ style: "clay", glasses: false, headset: false, tone: "dark", preset: "P50 man" });
    expect(man).toEqual(before);
  });
  test("the percentile presets are the package's own, with their exact values, and set the sex; a preset of the other sex's package by name", () => {
    for (const [preset, name] of [["P5 woman", "Small woman (stature P5)"], ["P50 man", "Median man"], ["P95 man", "Tall man (stature P95)"]]) {
      const p = applySet(people, man, { preset }), id = preset.endsWith("woman") ? "operator-f" : "operator-m";
      expect([preset, p.sex, p.body]).toEqual([preset, id === "operator-f" ? "female" : "male", packages[id].manifest.shape.presets.find((x: any) => x.name === name).values]);
    }
    expect(applySet(people, man, { preset: "Tall woman (stature P95)" })).toMatchObject({ sex: "female", preset: "Tall woman (stature P95)", body: { stature: 1740, mass: 77.9 } });
    expect(applySet(people, applySet(people, man, { preset: "P5 woman" }), { preset: "M95H" })).toMatchObject({ sex: "male", preset: "M95H", body: { stature: 1869, mass: 115 } });
  });
  test("body controls keep the others; a sex changed alone gives that sex's median", () => {
    const p = applySet(people, man, { body: { stature: 1800, r_sittingheight: 1.5 } });
    expect([p.body, p.preset]).toEqual([{ stature: 1800, mass: 85.5, r_sittingheight: 1.5 }, null]);
    expect(applySet(people, p, { sex: "female" }).body).toEqual({ stature: 1628.5, mass: 67.8 });
  });
  test("refusals say what is possible", () => {
    expect(refused(() => applySet(people, man, { body: { stature: 2500 } }))).toEqual(["out_of_range", expect.stringContaining("1431 … 2053 mm")]);
    expect([refused(() => applySet(people, man, { body: { wingspan: 2 } })), refused(() => applySet(people, man, { preset: "P99 giant" })), refused(() => applySet(people, man, { preset: "P5 woman", sex: "male" }))].map(r => r[0]))
      .toEqual(["unknown_control", "unknown_preset", "invalid_args"]);
  });
  test("postures: operating, relaxed stand, the package's library by id or name", () => {
    expect(["operating", "Relaxed stand", "E37", "W08 seated_reach_both"].map((x) => resolvePosture(people, man, x))).toEqual(["operating", "RELAXED_STAND", "E37 seated_slump", "W08 seated_reach_both"]);
    expect(refused(() => resolvePosture(people, man, "cartwheel"))[0]).toBe("unknown_posture");
  });
});

test("the validator of argument schemas", () => {
  expect(check({ type: "object", additionalProperties: { type: "number" }, propertyNames: { pattern: "^J_" } }, { J_a: 1, X: 2 })).toContain("does not match");
  expect(check({ type: "object", properties: { a: { type: "number" } }, required: ["a"], additionalProperties: false }, {})).toBe("args.a: required");
  expect(check({ type: "object", properties: { a: { type: "number" } }, additionalProperties: false }, { a: 1, b: 2 })).toContain("unknown argument");
  expect(check({ anyOf: [{ type: "number" }, { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3 }] }, [1, 2, 3])).toBeNull();
  expect(check({ type: "integer", minimum: 1 }, 0)).toContain("below the minimum");
  expect(check({ type: "integer" }, 1.5)).toContain("whole number");
  expect(check({ type: "number" }, Number.NaN)).toContain("expected a number");
  expect(check({ type: "string", maxLength: 3 }, "abcd")).toContain("longer than");
  expect(check({ type: "string", enum: ["a"] }, "b")).toContain("is not one of");
});
