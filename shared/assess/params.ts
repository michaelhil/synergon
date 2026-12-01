// The viewing check's run-time numbers: assets/manikin/params/runtime-assess.toml, one record per number (value, unit,
// range, class, tier, evidence). Code reads the values through this view; a browser bundle carries only the values
// (tools/bundle.ts strips the records), the server and `bun test` strip them here.
import raw from "../../assets/manikin/params/runtime-assess.toml";
import { stripRuntime } from "../runtime-params.ts";

export type Sex = "women" | "men";
export interface Population { mean: number; sd: number; p5: number; p95: number }
export interface AssessParams {
  posture: { relaxed_drop: number };
  rounding: { angle: number; length: number; ratio: number; share: number; coordinate: number; extra_digits: number };
  caps: { seats: number; targets_per_seat: number; solves_per_minute: number; solves_per_minute_visitor: number; memo_entries: number; label_chars: number };
  far_inside: { range_multiple: number; without_range: number };
  view: { standing_half_width: number };
  limiting: { search_sd: number };
  population: Record<Sex, Population>;
  body_model: Record<Sex, { mean: number; sd: number }>;
}
export const ASSESS = (stripRuntime(raw) as { assess: AssessParams }).assess;

/** The decimals a rounding step shows: 0.1 shows one, 1 shows none. */
export const digitsOf = (step: number) => Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
/** A number rounded to a step of runtime-assess.toml [assess.rounding], never "-0". */
export function roundTo(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(digitsOf(step))) + 0;
}
