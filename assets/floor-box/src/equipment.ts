// The cabling layer's distribution elements: a flush floor box, a wall-mounted distribution board and a local equipment
// cabinet. One module for the three assets (each spec names only its own components; the other two assets re-export this).
// Frames: Z up, the floor at z = 0. Wall-mounted and wall-standing products face -X with their back face on x = 0.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import type { Mesh } from "../../../generator/kit.ts";

/** A box of size [x, y, z] whose x runs from `x0` toward -x (a product standing against a wall at x = 0), centred on `y`,
 *  from height `z`. */
const backed = (c: Ctx, size: number[], x0: number, y: number, z: number, bevel: number): Mesh =>
  c.kit.translate(c.kit.box(size[0], size[1], size[2], { bevel }), [x0 - size[0] / 2, y, z]);

export const components: GroupModule["components"] = {
  // ---------------------------------------------------------------------------------------------------- floor box
  // Body under the floor: the box that the floor tile's cut-out takes, below the lid.
  C_box_body(c) {
    const p = (k: string) => c.p("box." + k), s = p("body_size"), d = p("body_depth");
    return c.kit.part("metal_dark", c.kit.translate(c.kit.box(s, s, d, { bevel: p("bevel") }), [0, 0, -p("lid_thickness") - d]));
  },
  // Lid plate flush with the floor and the trim frame round it, standing a few millimetres proud.
  C_box_lid(c) {
    const k = c.kit, p = (key: string) => c.p("box." + key), L = p("lid_size"), w = p("trim_width"), t = p("lid_thickness"), h = p("trim_height"), b = p("bevel");
    // the plate stands a little proud of the floor, so its face never shares the floor's plane (no flicker between the two)
    const plate = k.translate(k.box(L - 2 * w, L - 2 * w, t), [0, 0, p("lid_proud") - t]);
    const side = (sx: number, sy: number, x: number, y: number) => k.translate(k.box(sx, sy, t + h, { bevel: b }), [x, y, -t]);
    const trim = [side(L, w, 0, (L - w) / 2), side(L, w, 0, -(L - w) / 2), side(w, L - 2 * w, (L - w) / 2, 0), side(w, L - 2 * w, -(L - w) / 2, 0)];
    return [k.part("panel_dark", plate), k.part("metal_bright", trim)];
  },
  // Brush strip in the lid where the cords come up.
  C_box_flap(c) {
    const [sx, sy] = c.arr("box.flap") as number[];
    return c.kit.part("rubber_black", c.kit.translate(c.kit.box(sx, sy, c.p("box.trim_height")), [c.p("ports.flap_x"), 0, 0]));
  },

  // ---------------------------------------------------------------------------------------------------- distribution board
  C_board_body(c) {
    const p = (k: string) => c.p("board." + k);
    return c.kit.part("enclosure_grey", backed(c, [p("depth"), p("width"), p("height")], 0, 0, p("bottom"), p("bevel")));
  },
  // Door on the front face with the window over the breaker row and the latch.
  C_board_door(c) {
    const k = c.kit, p = (key: string) => c.p("board." + key), inset = p("door_inset"), t = p("door_thickness"), x0 = -p("depth");
    const door = backed(c, [t, p("width") - 2 * inset, p("height") - 2 * inset], x0, 0, p("bottom") + inset, p("bevel"));
    const [ww, wh, wz] = c.arr("board.window") as number[], lift = p("glass_lift");
    const glass = backed(c, [t + 2 * lift, ww, wh], x0 + lift, 0, p("bottom") + wz, 0);
    const [ld, lw, lh, ly, lz] = c.arr("board.latch") as number[];
    const latch = backed(c, [ld, lw, lh], x0 - t, ly, p("bottom") + lz, p("bevel"));
    return [k.part("enclosure_grey", door), k.part("glass_black", glass), k.part("plastic_black", latch)];
  },
  // Cable trunking from the board's underside down to the floor, flat on the wall: the fixed cables run in it.
  C_board_trunking(c) {
    const [d, w] = c.arr("board.trunking") as number[];
    return c.kit.part("enclosure_grey", backed(c, [d, w, c.p("board.bottom")], 0, 0, 0, c.p("board.bevel")));
  },

  // ---------------------------------------------------------------------------------------------------- equipment cabinet
  C_rack_plinth(c) {
    const p = (k: string) => c.p("rack." + k), i = p("plinth_inset");
    return c.kit.part("metal_dark", backed(c, [p("depth") - 2 * i, p("width") - 2 * i, p("plinth_height")], -i, 0, 0, p("bevel")));
  },
  // Carcass with the sound-insulated side, top and rear panels; the door is in front of it.
  C_rack_body(c) {
    const p = (k: string) => c.p("rack." + k);
    return c.kit.part("panel_dark", backed(c, [p("depth") - p("door_thickness"), p("width"), p("height") - p("plinth_height")], 0, 0, p("plinth_height"), p("bevel")));
  },
  // Solid front door with the air inlet grille near its top and the handle.
  C_rack_door(c) {
    const k = c.kit, p = (key: string) => c.p("rack." + key), gap = p("door_gap"), t = p("door_thickness"), x0 = -p("depth") + t, z0 = p("plinth_height");
    const door = backed(c, [t, p("width") - 2 * gap, p("height") - z0 - 2 * gap], x0, 0, z0 + gap, p("bevel"));
    const [gw, gh, gz] = c.arr("rack.grille") as number[], lift = p("grille_lift");
    const grille = backed(c, [lift, gw, gh], x0 - t, 0, z0 + gz, 0);
    const [hd, hw, hh, hy, hz] = c.arr("rack.handle") as number[];
    const handle = backed(c, [hd, hw, hh], x0 - t, hy, z0 + hz, p("bevel"));
    return [k.part("plastic_black", door), k.part("metal_dark", grille), k.part("metal_bright", handle)];
  },
};
