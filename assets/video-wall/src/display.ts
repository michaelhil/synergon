// Video wall, group "display": LED cabinets behind one seamless lit sheet, a mitred trim frame round it, the mounting that
// stands it off the wall (wall rails, uprights) and the entry box behind the lower edge. The screen faces -x; the wall is x = 0.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import type { Mesh } from "../../../generator/kit.ts";

type P3 = [number, number, number];
const size = (c: Ctx) => ({ w: c.p("screen.width"), h: c.p("screen.height") });

export const components: GroupModule["components"] = {
  // Node: on the wall plane at the height of the screen centre. Wall rails lie on the wall; the uprights stand on them and
  // reach forward to the cabinets' rear faces.
  C_mount(c) {
    const k = c.kit, { w, h } = size(c), [rd, rh] = c.arr("mount.wall_rail") as number[], bevel = c.p("mount.bevel");
    const rail = k.box(rd, w - 2 * c.p("mount.wall_rail_inset"), rh, { bevel });
    const rails = (c.arr("mount.wall_rail_levels") as number[]).map((level) => k.translate(rail, [-rd / 2, 0, level * h - rh / 2]));
    const n = c.p("mount.upright_count"), pitch = c.p("mount.upright_pitch"), ud = c.p("mount.standoff") - rd, uh = h - 2 * c.p("mount.upright_inset");
    const upright = k.box(ud, c.p("mount.upright_width"), uh, { bevel });
    const uprights = Array.from({ length: n }, (_, i) => k.translate(upright, [-rd - ud / 2, (i - (n - 1) / 2) * pitch, -uh / 2]));
    return k.part("aluminium", rails, uprights);
  },
  // Node: the middle of the cabinet body. One body per cabinet, a fine joint between neighbours.
  C_cabinet(c) {
    const k = c.kit, { w, h } = size(c), cols = c.p("cabinet.columns"), rows = c.p("cabinet.rows"), seam = c.p("cabinet.seam"), cw = w / cols, ch = h / rows;
    const body = k.box(c.p("cabinet.depth"), cw - seam, ch - seam, { bevel: c.p("cabinet.bevel") }), all: Mesh[] = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) all.push(k.translate(body, [0, (i - (cols - 1) / 2) * cw, (j - rows / 2) * ch + seam / 2]));
    return k.part("housing_black", all);
  },
  // Cabinet frame. Four profiles round the active area, mitred at the corners; the front stands a little proud of the LED faces.
  C_trim(c) {
    const k = c.kit, { w, h } = size(c), t = c.p("trim.width"), front = -c.p("cabinet.depth") / 2 - c.p("trim.proud"), rear = front + c.p("trim.depth");
    const ring = (y: number, z: number): [number, number][] => [[-y, z], [y, z], [y, -z], [-y, -z]];
    const outer = ring(w / 2 + t, h / 2 + t), inner = ring(w / 2, h / 2);
    const bars = outer.map((_, i) => {
      const j = (i + 1) % outer.length, face = [outer[i], outer[j], inner[j], inner[i]];
      return k.prism(face.map(([y, z]): P3 => [front, y, z]), face.map(([y, z]): P3 => [rear, y, z]), { bevel: c.p("trim.bevel") });
    });
    return k.part("edge_anthracite", bars);
  },
  S_screen(c) {
    const { w, h } = size(c);
    return c.kit.part("screen_wall", c.kit.sheet(w, h));
  },
  // Node: on the cabinets' rear face, at the underside of the box. The box reaches back toward the wall; two glands point down.
  C_service(c) {
    const k = c.kit, [d, w, h] = c.arr("service.size") as number[], r = c.p("service.gland_radius"), len = c.p("service.gland_length");
    const gland = (y: number) => k.translate(k.cylinder(r, len, { segments: 12 }), [d / 2, y, -len]);
    return k.part("metal_dark", k.translate(k.box(d, w, h, { bevel: c.p("service.bevel") }), [d / 2, 0, 0]), gland(c.p("ports.power_y")), gland(c.p("ports.video_y")));
  },
};
