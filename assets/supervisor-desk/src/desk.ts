// Supervisor desk, group "desk": worktop, fixed legs with their feet, base beam with the cable column, and what rides on the
// lifting columns under the top (frame, inner columns, cable tray with the modesty panel, upper cable column).
// Every number comes from params/*.toml.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import type { Part } from "../../../generator/kit.ts";
import { type P2, profileX, profileY, roundCorners, smooth, steps, topOutline } from "./lib/shape.ts";

const sided = (c: Ctx, parts: Part[]): Part[] => (c.side === "R" ? c.kit.mapParts(parts, c.kit.mirrorY) : parts);
/** Underside of the worktop above the floor, at the seated height. */
const underside = (c: Ctx) => c.p("top.height") - c.p("top.thickness");
/** Top of the foot's raised middle, where the leg's sleeve stands. */
const footTop = (c: Ctx) => (c.arr("foot.glide") as number[])[1] + (c.arr("foot.heights") as number[])[1];

/** Fixed leg. Node origin: on the floor under the centre of the lifting column; +x away from the user.
 *  The column's outer sleeve is a pale blade between a dark front edge and a dark rear edge that narrow gently upward (hollow:
 *  two side plates between the edges); it stands on a cast foot that rises toward it, on two glides. */
function leg(c: Ctx): Part[] {
  const k = c.kit, [d, t] = c.arr("leg.size") as number[], band = c.p("leg.band_depth"), b = c.p("detail.bevel"), z0 = footTop(c), z1 = c.p("leg.sleeve_top"), n = steps(c);
  const front = smooth((c.arr("leg.edge_curve") as P2[]).map(([u, s]): P2 => [-(d / 2) * s, z0 + u * (z1 - z0)]), n), rear = front.map(([x, z]): P2 => [-x, z]);
  const shift = (line: P2[], dx: number) => line.map(([x, z]): P2 => [x + dx, z]);
  const edge = (a: P2[], bb: P2[]) => profileY(c, [...a, ...bb.slice().reverse()], t, 0, 2 * b);
  // the blade is the sleeve's two side plates: the inner stage slides between them, with column.play at each side
  const face = [...shift(front, band - b), ...shift(rear, -band + b).reverse()], inner = (c.arr("column.size") as number[])[1] / 2 + c.p("column.play"), plate = t / 2 - 2 * b - inner;
  if (!(plate > b)) throw new Error("the leg is too thin for its lifting column: enlarge leg.size or reduce column.size");
  const blade = [1, -1].map((s) => profileY(c, face, plate, s * (inner + plate / 2)));
  const [fl, fw] = c.arr("foot.size") as number[], [he, hc] = c.arr("foot.heights") as number[], [gr, g] = c.arr("foot.glide") as number[], off = c.p("foot.offset"), [mx, my] = c.arr("foot.plateau_margin") as number[];
  const low = k.roundedRectOutline(fl, fw, fw / 2, 2 * n), high = k.roundedRectOutline(d + 2 * mx, t + 2 * my, t / 2 + my, 2 * n);
  const foot = k.loft([k.ring(low, [off, 0, g]), k.ring(low, [off, 0, g + he]), k.ring(high, [0, 0, g + hc])]);
  const at = fl / 2 - c.p("foot.glide_inset"), glide = (x: number) => k.translate(k.cylinder(gr, g + b, { segments: 4 * n }), [off + x, 0, 0]);
  return sided(c, [k.part("edge_anthracite", edge(front, shift(front, band)), edge(shift(rear, -band), rear), foot, glide(at), glide(-at)), k.part("laminate_grey", blade)]);
}

/** Inner stage of a lifting column: hangs from the top, slides in the leg's sleeve. Its length keeps column.overlap inside the
 *  sleeve at the standing height. Node origin: as the leg's, at the seated height. */
function column(c: Ctx): Part {
  const k = c.kit, [cd, ct] = c.arr("column.size") as number[], top = underside(c), low = c.p("leg.sleeve_top") - c.p("column.overlap") - c.p("lift.travel");
  if (low < footTop(c)) throw new Error("the lifting column's inner stage would pass through the foot at the seated height: shorten lift.travel or column.overlap, or raise leg.sleeve_top");
  return k.part("aluminium", k.translate(k.roundedBox(cd, ct, top - low, c.p("column.radius"), { segments: steps(c) }), [0, 0, low]));
}

export const components: GroupModule["components"] = {
  // Node origin: centre of the user-side edge, on the surface. An anthracite body whose soft top bevel is the dark rim, under a
  // thin wood surface; two round cable outlets beside the display's far corners.
  C_desk_top: (c) => {
    const k = c.kit, o = topOutline(c), t = c.p("top.thickness"), layer = c.p("top.surface_layer"), inset = c.p("top.edge_inset"), b = c.p("detail.bevel");
    const body = k.translate(k.extrude(o, t - layer, { bevelTop: inset, bevelBottom: b }), [0, 0, -t]);
    const surface = k.translate(k.extrude(k.offsetOutline(o, inset) as P2[], layer), [0, 0, -layer]);
    const [gx, gy] = c.arr("top.grommet_xy") as number[], g = k.translate(k.cylinder(c.p("top.grommet_diameter") / 2, layer, { segments: 6 * steps(c) }), [gx, gy, 0]);
    return [k.part("edge_anthracite", body, g, k.mirrorY(g)), k.part("wood_light", surface)];
  },
  C_leg_L: leg, C_leg_R: leg,
  C_leg_column_L: column, C_leg_column_R: column,
  // Node origin: on the floor under the centre of the cable column. A flat beam from foot to foot, the cable entry box, and the
  // fixed lower part of the cable column standing on it.
  C_base: (c) => {
    const k = c.kit, b = c.p("detail.bevel"), soft = c.p("detail.bevel_soft"), [bd, bh] = c.arr("base.beam") as number[], [sd, sw, sh] = c.arr("base.shoe") as number[], [pd, pw] = c.arr("base.pillar") as number[];
    const length = 2 * c.p("leg.y") - (c.arr("foot.size") as number[])[1] + 4 * b;   // from foot to foot, a little into each
    const beam = k.translate(k.box(bd, length, bh, { bevel: b }), [0, 0, c.p("base.beam_gap")]);
    const shoe = k.roundedBox(sd, sw, sh, soft, { bevelTop: soft, bevelBottom: b, segments: steps(c) });
    // the fixed lower part of the cable column: a hollow section with a slot down its far face, the upper part slides inside
    const [wall, slot] = c.arr("base.pillar_wall") as number[], x = pd / 2, y = pw / 2;
    const section = roundCorners([[x, slot / 2], [x, y], [-x, y], [-x, -y], [x, -y], [x, -slot / 2], [x - wall, -slot / 2], [x - wall, -y + wall], [-x + wall, -y + wall], [-x + wall, y - wall], [x - wall, y - wall], [x - wall, slot / 2]],
      (i) => (i >= 1 && i <= 4 ? soft : 0), steps(c));
    const pillar = k.translate(k.extrude(section, c.p("base.pillar_top") - sh + b, { bevelTop: wall / 4 }), [0, 0, sh - b]);
    return k.part("edge_anthracite", beam, shoe, pillar);
  },
  // Node origin: on the centre line, at the underside of the top; everything hangs down from it.
  C_top_frame: (c) => {
    const k = c.kit, b = c.p("detail.bevel"), y = c.p("leg.y"), [bl, bw, bh] = c.arr("frame.bracket") as number[], [rd, rh] = c.arr("frame.rail") as number[], [ml, mw, mh] = c.arr("frame.motor") as number[];
    const [pd, pw, ph] = c.arr("frame.paddle") as number[], [px, py] = c.arr("frame.paddle_xy") as number[], parts = [];
    for (const s of [1, -1]) {
      parts.push(k.translate(k.box(bl, bw, bh, { bevel: b }), [c.p("frame.bracket_x"), s * y, -bh]));
      parts.push(k.translate(k.box(ml, mw, mh, { bevel: b }), [c.p("leg.x"), s * (y - bw / 2 - mw / 2), -mh]));
    }
    for (const x of c.arr("frame.rail_x") as number[]) parts.push(k.translate(k.box(rd, 2 * y, rh, { bevel: b }), [x, 0, -rh]));
    parts.push(k.translate(k.roundedBox(pd, pw, ph, c.p("detail.bevel_soft"), { bevel: b, segments: steps(c) }), [px, py, -ph]));
    return k.part("base_grey", parts);
  },
  // Node origin: above the cable column, at the underside of the top. The tray hangs under the top; the upholstered modesty
  // panel hangs behind it (toward the video wall), lower corners rounded.
  C_cable_spine: (c) => {
    const k = c.kit, [td, tw, th] = c.arr("spine.tray") as number[], [pt, pw, ph] = c.arr("spine.panel") as number[], r = c.p("spine.panel_radius");
    const tray = k.translate(k.box(td, tw, th, { bevel: c.p("detail.bevel") }), [0, 0, -th]);
    const face = roundCorners([[-pw / 2, -ph], [pw / 2, -ph], [pw / 2, 0], [-pw / 2, 0]], (i) => (i < 2 ? r : 0), 2 * steps(c));
    return [k.part("base_grey", tray), k.part("fabric_navy", profileX(c, face, pt, c.p("spine.panel_x"), pt / 4))];
  },
  // Node origin: as the base's, at the seated height. Hangs from the tray and slides in the fixed lower part of the column.
  C_cable_duct: (c) => {
    const k = c.kit, [dd, dw] = c.arr("duct.size") as number[], b = c.p("detail.bevel"), top = underside(c) - (c.arr("spine.tray") as number[])[2] + b;
    const low = c.p("base.pillar_top") - c.p("duct.overlap") - c.p("lift.travel");
    if (low < (c.arr("base.shoe") as number[])[2]) throw new Error("the upper cable column would pass through the cable entry at the seated height: shorten lift.travel or duct.overlap, or raise base.pillar_top");
    const [pd, pw] = c.arr("base.pillar") as number[], wall = (c.arr("base.pillar_wall") as number[])[0];
    if (dd > pd - 2 * wall || dw > pw - 2 * wall) throw new Error("the upper cable column does not fit inside the lower part: reduce duct.size");
    return k.part("aluminium", k.translate(k.roundedBox(dd, dw, top - low, c.p("column.radius") / 2, { segments: steps(c) }), [0, 0, low]));
  },
};
