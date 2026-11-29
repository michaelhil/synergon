// The room's light in the scene viewer: assets/manikin/params/runtime-lighting.toml (one record per number; the browser bundle
// carries only the values, tools/bundle.ts; under `bun test` the records are stripped here).
import raw from "../../assets/manikin/params/runtime-lighting.toml";
import { stripRuntime } from "../../shared/runtime-params.ts";

const VALUES = stripRuntime(raw) as {
  key: { fit_margin: number; bias: number; normal_bias: number; radius: number };
  lamp_shadow: { normal_bias: number; radius: number };
  area: { far_field: number; clearcoat_near: number };
  ceiling_shadow: { bias: number; normal_bias: number; radius: number; contact: number; far_share: number; up: [number, number] };
};
export const LIGHTING = VALUES;
