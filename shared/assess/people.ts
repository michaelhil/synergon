// The eyes of the viewing check.
//
// Every viewing check of this release is decided by one body dimension, sitting eye height (the survey's erect measure
// on a hard seat). So the checked eyes are percentiles of that dimension, not of stature: the 5th percentile of women
// and the 95th of men in the survey the body model was fitted to (runtime-assess.toml [assess.population]). An eye at a
// sitting eye height is not solved for: the solved eye's height is a straight line of this measure (the seat rule puts
// the eye at the survey height less the cushion's compression; tested to a tenth of a millimetre), so it is the eye of
// a solved body of that sex moved straight up or down along the line through two solved bodies. The eye's fore-and-aft
// position does not follow this measure (it depends on the body's build) and stays the solved body's.
//
//   upright   the solved eye: the erect sitting eye height less the cushion allowance, on the reclined backrest. An
//             upper bound on eye height: nobody sits erect for a shift.
//   relaxed   the upright eye moved straight down by [assess.posture] relaxed_drop. An allowance, not a posture, and
//             Synergon's, not a guideline's.
//
// The share of the surveyed women or men beyond a sitting eye height is a normal distribution's, from the survey's
// mean and spread: a formula, no sampling. It agrees with the survey's own counts to about a percentage point.
import { ASSESS, type Sex } from "./params.ts";
import type { V3 } from "./measures.ts";

/** A solved body: its sitting eye height (the body model's survey measure, mm) and its seated eye (room frame, m). */
export interface SolvedBody { mm: number; eye: V3 }
export interface NamedEye { id: "women-p5" | "men-p95"; sex: Sex; percentile: number; mm: number }
/** The eyes checked at every seat: the ends of the range a workplace is usually asked to fit, on the governing dimension. */
export const NAMED_EYES: NamedEye[] = [
  { id: "women-p5", sex: "women", percentile: 5, mm: ASSESS.population.women.p5 },
  { id: "men-p95", sex: "men", percentile: 95, mm: ASSESS.population.men.p95 },
];
export const POSTURES = ["upright", "relaxed"] as const;
export type Posture = typeof POSTURES[number] | "as placed";

/** Metres of eye height per millimetre of sitting eye height, from two solved bodies of one sex. */
export function eyeSlope(a: SolvedBody, b: SolvedBody): number {
  if (Math.abs(a.mm - b.mm) < 1) throw new Error("two bodies of the same sitting eye height give no slope");
  return (a.eye[2] - b.eye[2]) / (a.mm - b.mm);
}
/** The eye at a sitting eye height: the solved body's eye moved straight up or down. */
export function eyeAtHeight(body: SolvedBody, slope: number, mm: number): V3 {
  return [body.eye[0], body.eye[1], body.eye[2] + (mm - body.mm) * slope];
}
/** The eye in a posture of the envelope. */
export function postured(eye: V3, posture: Posture): V3 {
  return posture === "relaxed" ? [eye[0], eye[1], eye[2] - ASSESS.posture.relaxed_drop / 1000] : eye;
}

/** The standard normal distribution's share below z (Abramowitz and Stegun 7.1.26; error under 2 in 10 million). */
export function normalShare(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 + erf / 2 : 0.5 - erf / 2;
}
/** The share of the surveyed women or men with a sitting eye height below `mm`. */
export function shareBelow(sex: Sex, mm: number): number {
  const p = ASSESS.population[sex];
  return normalShare((mm - p.mean) / p.sd);
}
/** The sitting eye height at which `f` (a value less a limit, along the eye line) crosses zero, looked for within
 *  [assess.limiting] search_sd standard deviations of the sex's surveyed mean; null when it does not cross there. */
export function limitingHeight(sex: Sex, f: (mm: number) => number): number | null {
  const p = ASSESS.population[sex], span = ASSESS.limiting.search_sd * p.sd;
  let lo = p.mean - span, hi = p.mean + span, flo = f(lo);
  const fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo === 0 && fhi === 0 || flo * fhi > 0) return null;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if ((fm > 0) === (flo > 0) && fm !== 0) { lo = mid; flo = fm; } else hi = mid;
  }
  return (lo + hi) / 2;
}
