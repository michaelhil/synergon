// The room's light in the scene viewer: assets/manikin/params/runtime-lighting.toml (one record per number; the browser bundle
// carries only the values, tools/bundle.ts; under `bun test` the records are stripped here).
import raw from "../../assets/manikin/params/runtime-lighting.toml";
import { stripRuntime } from "../../shared/runtime-params.ts";

const VALUES = stripRuntime(raw) as {
  key: { fit_margin: number; bias: number; normal_bias: number; radius: number };
  lamp_shadow: { normal_bias: number; radius: number; count: number };
  area: { far_field: number; far_blend: number; clearcoat_near: number; own_depth: number; own_margin: number };
  table: { spots: number; rects: number };
  ceiling_shadow: { bias: number; normal_bias: number; radius: number; contact: number; far_share: number; up: [number, number] };
  cabling: { floor_opacity: number };
  design: { stripe_period: number; outline_width: number; self_light: number; edge_angle: number; edge_opacity: number };
  daylight: { key: number; sky: number; environment: number; exposure: number };
  lighting_view: { key: number; sky: number; environment: number };
  ceiling: { candela: number };
  first_look: { env_irradiance: number[]; env_reflection: number[]; reflection: [number, number]; highlight: number; wait: number; fade: number; timely: number; timely_wait: number };
  queue: { quick: number; ahead: number; quiet: number; quiet_wait: number; moving_wait: number };
  context: { pictures_wait: number };
};
export const LIGHTING = VALUES;
