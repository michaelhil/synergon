// A measured value as the viewing check shows it: the number in the reply, and that number as text. One rule for the
// server's sentences, the figure and the labels in the room, so the three cannot disagree.
//
// The word of a value is decided on the unrounded value, both ends of a band inclusive (measures.ts wordOf). A value
// just past an end rounds onto that end: 0.4996 × is outside "at least 0.5 ×" and would be printed "0.50 ×", which
// reads as inside. shownValue() therefore gives such a value one more decimal, and one more again ([assess.rounding]
// extra_digits at most), until the number as shown reads as the word of the unrounded value. sayShown() prints a
// shown value with the decimals it carries. No word is changed by either.
import { wordOf, type Limits, type Word } from "./measures.ts";
import { ASSESS, digitsOf, roundTo } from "./params.ts";

export type ValueUnit = "deg" | "m" | "ratio";
const R = ASSESS.rounding;
/** The step a value of a unit is shown to, in that unit (a length is held in metres and shown in millimetres). */
export const stepOf = (unit: ValueUnit) => unit === "deg" ? R.angle : unit === "m" ? R.length / 1000 : R.ratio;

/** A value rounded for display against its bands. `nominal`: the word of the unrounded value. */
export function shownValue(unit: ValueUnit, value: number, limits: Limits, nominal: Word): number {
  let shown = roundTo(value, stepOf(unit));
  for (let extra = 1; extra <= R.extra_digits && wordOf(shown, limits) !== nominal; extra++) shown = roundTo(value, stepOf(unit) / 10 ** extra);
  return shown;
}
/** A shown value as text: 12.3°, 868 mm, 1.78 ×; a signed angle carries its plus. The decimals of the unit's step, and
 *  the further ones a value from shownValue() carries: 10.04°, 499.6 mm, 0.4996 ×. */
export function sayShown(unit: ValueUnit, value: number, signed = false): string {
  const least = digitsOf(stepOf(unit));
  let digits = least;
  while (digits < least + R.extra_digits && Number(value.toFixed(digits)) !== value) digits++;
  if (unit === "deg") return (signed && value > 0 ? "+" : "") + value.toFixed(digits) + "°";
  return unit === "m" ? (value * 1000).toFixed(Math.max(0, digits - 3)) + " mm" : value.toFixed(digits) + " ×";
}
