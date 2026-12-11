// Sit-stand desk, group "top": the worktop. Numbers: params/top.toml.
import type { GroupModule } from "../../../generator/assemble.ts";

export const components: GroupModule["components"] = {
  // Node origin: centre of the user-side edge, on the surface; the board extends +x (away from the user) and down.
  C_desk_top: (c) => {
    const k = c.kit, t = c.p("top.thickness"), d = c.p("top.depth");
    return k.part(c.p("top.dark") >= 0.5 ? "top_dark" : "top_white", k.translate(k.box(d, c.p("top.width"), t, { bevel: c.p("top.bevel") }), [d / 2, 0, -t]));
  },
};
