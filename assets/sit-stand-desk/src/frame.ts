// Sit-stand desk, group "frame": T-feet with the fixed outer stages, the inner stages and the crossbar. Numbers: params/frame.toml.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";

/** Foot lying along x with the fixed outer stage standing on it. Node origin: on the floor under the column centre. */
function foot(c: Ctx) {
  const k = c.kit, b = c.p("detail.bevel"), [fl, fw, fh] = c.arr("leg.foot_size") as number[], [od, ow] = c.arr("column.outer") as number[];
  const foot = k.translate(k.box(fl, fw, fh, { bevel: b }), [c.p("leg.foot_x"), 0, 0]);
  const sleeve = k.translate(k.box(od, ow, c.p("column.sleeve_top") - fh / 2, { bevel: b }), [0, 0, fh / 2]);
  return k.part("frame_black", foot, sleeve);
}

/** Inner stage, hung from the worktop's underside: from the lowest point (overlap inside the outer stage at the highest setting) to the underside. */
function column(c: Ctx) {
  const k = c.kit, [id, iw] = c.arr("column.inner") as number[];
  const low = c.p("column.sleeve_top") - c.p("column.overlap") - (c.p("lift.max") - c.p("top.height")), top = c.p("top.height") - c.p("top.thickness");
  if (low < (c.arr("leg.foot_size") as number[])[2]) throw new Error("the inner stage would pass through the foot at the seated height: reduce column.overlap or lift range, or raise column.sleeve_top");
  return k.part("frame_black", k.translate(k.box(id, iw, top - low, { bevel: c.p("detail.bevel") }), [0, 0, low]));
}

export const components: GroupModule["components"] = {
  C_foot_L: foot, C_foot_R: foot,
  C_column_L: column, C_column_R: column,
  // Node origin: centre of the bar, at the underside of the worktop; hangs down.
  C_crossbar: (c) => {
    const k = c.kit, [d, h] = c.arr("crossbar.size") as number[], len = 2 * c.p("leg.y") - (c.arr("column.inner") as number[])[1];
    return k.part("frame_black", k.translate(k.box(d, len, h, { bevel: c.p("detail.bevel") }), [0, 0, -h]));
  },
};
