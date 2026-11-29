// Several people in one page (2026-11-29): each person's eye materials keep their own uniforms. With one table for the
// page, every eye took the last-built tone's iris (the designer's REVIEW-P1: pale irises in dark and medium faces again)
// and the last-posed person's lids and eye frame (eyes rolled away from their targets).
import { test, expect } from "bun:test";
import { eyeShell } from "./materials.ts";

test("two people's eyes keep their own iris and eye frame", () => {
  const src = { name: "eye_ball", map: null, userData: {} }, shell = { kind: "shell" };
  const a: Record<string, any> = {}, b: Record<string, any> = {};
  const dark = { outer: [0.085, 0.045, 0.024], inner: [0.14, 0.075, 0.035] }, light = { outer: [0.34, 0.33, 0.16], inner: [0.5, 0.33, 0.12] };
  const ma: any = eyeShell(src, "eye_l", shell, { iris: dark, eyeUniforms: a });
  eyeShell(src, "eye_l", shell, { iris: light, eyeUniforms: b });
  const iris = (m: any) => m.userData.labEye.labIrisA.value.toArray().map((x: number) => Math.round(x * 1000) / 1000);
  expect(iris(ma)).toEqual(dark.outer);
  expect(a.eye_l).not.toBe(b.eye_l);
  expect(a.eye_l.labLid).not.toBe(b.eye_l.labLid);
  // a rebuild of the same person (a tone switch) keeps its uniform objects and takes the new colour
  const again: any = eyeShell(src, "eye_l", shell, { iris: light, eyeUniforms: a });
  expect(again.userData.labEye.labIrisA).toBe(ma.userData.labEye.labIrisA);
  expect(iris(again)).toEqual(light.outer);
});
