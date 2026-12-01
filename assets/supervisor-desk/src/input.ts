// Supervisor desk, group "input": a slim keyboard and a trackpad on the working strip. Loose objects. One low block per key
// position (no legends, no wider keys but the space bar). Every number comes from params/*.toml.
import type { GroupModule } from "../../../generator/assemble.ts";
import { profileY, roundCorners, steps } from "./lib/shape.ts";

export const components: GroupModule["components"] = {
  // Node origin: centre of the keyboard's user-side edge, on the worktop; +x away from the user. A low wedge with its keys.
  C_keyboard: (c) => {
    const k = c.kit, [d, w] = c.arr("keyboard.size") as number[], [hf, hr] = c.arr("keyboard.heights") as number[], [kd, kw, kt] = c.arr("keyboard.keys") as number[];
    const body = profileY(c, roundCorners([[0, 0], [d, 0], [d, hr], [0, hf]], (i) => (i > 1 ? hf / 2 : 0), steps(c)), w, 0, hf / 3);
    const rows = Math.round(c.p("keyboard.key_row_count")), cols = Math.round(c.p("keyboard.key_columns")), space = Math.round(c.p("keyboard.space_keys")), gap = c.p("keyboard.key_gap");
    const rowDepth = c.p("keyboard.key_row_depth"), pitch = kd / rows, across = kw / cols, slope = Math.atan2(hr - hf, d), first = Math.round((cols - space) / 2) - 1, keys = [];
    // one block per key position; in the row nearest the user the space bar takes `space` positions
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const n = i === 0 && j === first ? space : 1;
      if (i === 0 && j > first && j < first + space) continue;
      const key = k.translate(k.box(rowDepth, n * across - gap, kt, { bevel: kt / 3 }), [(i + 0.5 - rows / 2) * pitch, kw / 2 - (j + n / 2) * across, 0]);
      keys.push(k.place(key, [d / 2, 0, (hf + hr) / 2], [0, -slope, 0]));
    }
    return [k.part("kb_charcoal", body), k.part("key_black", keys)];
  },
  // Node origin: centre of the trackpad, on the worktop. A low rounded slab with a dark touch surface.
  C_trackpad: (c) => {
    const k = c.kit, [d, w, h] = c.arr("trackpad.size") as number[], r = c.p("trackpad.radius"), [inset, proud] = c.arr("trackpad.pad") as number[], n = steps(c);
    const body = k.roundedBox(d, w, h, r, { bevelTop: h / 4, bevelBottom: h / 8, segments: n });
    const pad = k.translate(k.extrude(k.roundedRectOutline(d - 2 * inset, w - 2 * inset, r - inset, n), 2 * proud), [0, 0, h - proud]);
    return [k.part("kb_charcoal", body), k.part("key_black", pad)];
  },
};
