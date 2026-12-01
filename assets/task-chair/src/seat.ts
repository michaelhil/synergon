// Task chair, group "seat": everything that turns and rises on the column. Upper column sleeve, mechanism, cushion on its
// pan, armrests, and the backrest with its spine, headrest bracket and headrest. Every number comes from params/*.toml.
// Seat frame: on the swivel axis at the height of the cushion top; X the way the sitter faces, Y to the sitter's left.
// Back frame: on the hinge axis at the rear of the mechanism, parallel to the seat frame at recline 0.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import type { Part } from "../../../generator/kit.ts";
import { type P2, type V3, arc, clamp01, lerp, pad, profileX, profileY, ribbon, smooth, valueAt } from "./lib/shape.ts";

const sided = (c: Ctx, parts: Part[]): Part[] => (c.side === "R" ? c.kit.mapParts(parts, c.kit.mirrorY) : parts);
const detail = (c: Ctx, key: string) => c.arr("detail." + key) as number[];
const sq = (v: number) => v * v;

/** Where a point of the seat cushion (s from its rear edge forward, y across, n down from the unloaded top) lies in the seat
 *  frame: raised side bolsters and a raised rear on the top, and a front that falls away (the waterfall edge). */
function seatWarp(c: Ctx) {
  const t = c.p("seat.thickness"), front = c.p("seat.front_x"), rear = front - c.p("seat.depth"), hw = c.p("seat.width") / 2;
  const drop = c.p("seat.waterfall_drop"), len = c.p("seat.waterfall_length"), fall = c.p("seat.waterfall_falloff"), bolster = c.p("seat.bolster"), rise = c.p("seat.rear_rise"), riseLen = c.p("seat.rear_rise_length");
  return (s: number, y: number, n: number): V3 => {
    const x = rear + s, top = clamp01(1 + n / t), uf = clamp01((x - (front - len)) / len), ur = clamp01((rear + riseLen - x) / riseLen);
    return [x, y, n + top * (bolster * sq(y / hw) + rise * sq(ur)) - drop * sq(uf) * Math.max(1 + (fall * n) / t, 0)];
  };
}

/** The backrest's own coordinates (s up its length from the lower edge, y across, n back from the unloaded face) placed in
 *  the back frame: raked, with the lumbar curve, the wrap across its width and the top that falls back. */
function backShape(c: Ctx) {
  const rake = c.p("back.rake"), [ox, oz] = c.arr("back.pad_origin") as number[], H = c.p("back.height"), t = c.p("back.thickness"), shell = c.p("back.shell_thickness");
  const sl = c.p("back.lumbar_height"), ld = c.p("back.lumbar_depth"), lw = c.p("back.lumbar_spread"), wrap = c.p("back.wrap"), half = c.p("back.wrap_half_width"), curl = c.p("back.top_curl"), curlLen = c.p("back.top_curl_length");
  const bend = (s: number, y: number) => ld * Math.exp(-sq((s - sl) / lw)) + wrap * sq(y / half) - curl * sq(clamp01((s - (H - curlLen)) / curlLen));
  const at = (s: number, y: number, n: number): V3 => { const d = n + bend(s, y); return [ox - s * Math.sin(rake) + d * Math.cos(rake), y, oz + s * Math.cos(rake) + d * Math.sin(rake)]; };
  const widths = smooth(c.arr("back.width_stations") as P2[], Math.round(c.p("detail.curve_steps")));
  return { H, t, shell, at, rake, width: (s: number) => valueAt(widths, s) };
}

/** The headrest's own coordinates placed in the back frame: it stands above the backrest's top edge, turned forward. */
function headShape(c: Ctx) {
  const B = backShape(c), a = B.rake - c.p("headrest.forward_tilt"), o = B.at(B.H, 0, 0), up = c.p("headrest.gap"), fwd = c.p("headrest.forward");
  const ox = o[0] - up * Math.sin(B.rake) + fwd * Math.cos(B.rake), oz = o[2] + up * Math.cos(B.rake) + fwd * Math.sin(B.rake);
  const wrap = c.p("headrest.wrap"), half = c.p("headrest.width") / 2, H = c.p("headrest.height"), t = c.p("headrest.thickness"), shell = c.p("headrest.shell_thickness");
  const at = (s: number, y: number, n: number): V3 => { const d = n + wrap * sq(y / half); return [ox - s * Math.sin(a) + d * Math.cos(a), y, oz + s * Math.cos(a) + d * Math.sin(a)]; };
  return { H, t, shell, at };
}

/** An upholstered pad and the moulded shell behind (or under) it: the shell is a little smaller in plan and reaches into the pad. */
function padAndShell(c: Ctx, o: { length: number; width: (s: number) => number; corner: [number, number]; thickness: number; edge: [number, number]; shell: number; shellEdge: number; inset: number; at: (s: number, y: number, n: number) => V3; fine: number[]; coarse: number[]; seams: number[] }): Part[] {
  const k = c.kit, crease = c.p("detail.soft_crease"), over = c.p("detail.shell_overlap"), i = o.inset;
  const cushion = pad(k, { length: o.length, width: o.width, corner: o.corner, thickness: o.thickness, edge: o.edge, detail: o.fine, warp: o.at, crease, seam: { at: o.seams, half: c.p("detail.seam_half_width"), depth: c.p("detail.seam_depth") } });
  const shell = pad(k, { length: o.length - 2 * i, width: (s) => o.width(s + i) - 2 * i, corner: [o.corner[0] - i, o.corner[1] - i], thickness: o.shell + over, edge: [0, o.shellEdge], detail: o.coarse,
    warp: (s, y, n) => o.at(s + i, y, n - o.thickness + over), crease });
  return [k.part("fabric_navy", cushion), k.part("shell_anthracite", shell)];
}

function armrest(c: Ctx): Part[] {
  const k = c.kit, b = c.p("detail.bevel"), seg = Math.round(c.p("detail.round_segments")), under = -(c.p("seat.thickness") + c.p("pan.thickness"));
  const reach = c.p("armrest.y") - c.p("armrest.attach_y"), [sx, sy] = c.arr("armrest.sleeve") as number[], bar = c.p("armrest.bar_thickness"), sleeveTop = c.p("armrest.sleeve_top"), ro = c.p("armrest.bend_radius"), ri = c.p("armrest.fillet");
  const top = c.p("armrest.top"), [px, py, pt] = c.arr("armrest.pad") as number[], [qx, qy, qt] = c.arr("armrest.plate") as number[], fwd = c.p("armrest.pad_forward");
  // the bracket seen from the front: a flat bar under the seat that bends up into the sleeve of the post
  const zb = under - bar + c.p("detail.shell_overlap");
  const bracket: P2[] = [[-reach, zb], ...arc([sy / 2 - ro, zb + ro], ro, -Math.PI / 2, 0, seg), [sy / 2, sleeveTop], [-sy / 2, sleeveTop], ...arc([-sy / 2 - ri, zb + bar + ri], ri, 0, -Math.PI / 2, seg), [-reach, zb + bar]];
  const [ux, uy] = c.arr("armrest.post") as number[], plateZ = top - pt - qt;
  const post = k.translate(k.roundedBox(ux, uy, plateZ - sleeveTop + c.p("armrest.post_inside") + b, c.p("armrest.post_round"), { bevel: b, segments: seg / 2 }), [0, 0, sleeveTop - c.p("armrest.post_inside")]);
  const plate = k.translate(k.extrude(k.obroundOutline(qx, qy, seg), qt + b, { bevel: b }), [fwd, 0, plateZ]);
  const cushion = pad(k, { length: px, width: () => py, corner: [c.p("armrest.pad_corner"), c.p("armrest.pad_corner")], thickness: pt, edge: [c.p("armrest.pad_edge"), c.p("armrest.pad_under_edge")], detail: detail(c, "pad_small"),
    warp: (s, y, n) => [fwd - px / 2 + s, y, top + n], crease: c.p("detail.soft_crease") });
  return sided(c, [k.part("plastic_black", profileX(k, bracket, sx, 0, c.p("armrest.sleeve_bevel")), plate), k.part("metal_dark", post), k.part("pad_black", cushion)]);
}

export const components: GroupModule["components"] = {
  // Node origin: underside of the mechanism on the swivel axis. The sleeve hangs from it and slides over the lower shroud.
  C_seat_column: (c) => {
    const k = c.kit, len = c.p("column.sleeve_length"), [ro, ri] = c.arr("column.sleeve_radius") as number[], b = c.p("detail.bevel"), seg = 2 * Math.round(c.p("detail.round_segments"));
    const under = c.p("seat.thickness") + c.p("pan.thickness") + c.p("mechanism.height"), [low, high] = c.arr("seat.height_range") as number[], hubTop = (c.arr("base.hub_z") as number[])[1] + c.p("column.collar_height");
    if (low - under - len < hubTop) throw new Error(`the column sleeve (${len} m long) would reach into the hub's collar at the lowest seat height`);
    if (high - under - len > c.p("column.lower_top_z")) throw new Error(`the column sleeve (${len} m long) would leave the lower shroud at the highest seat height`);
    if (!(ri > c.p("column.lower_radius"))) throw new Error("the column sleeve must be wider inside than the lower shroud");
    return k.part("plastic_black", k.translate(k.tube(ro, ri, len, { bevel: b, segments: seg }), [0, 0, -len]));
  },

  // Node origin: underside of the seat pan, at the centre of the mechanism. A mounting plate under the pan, the tapered body
  // below it, the hinge barrel of the backrest at its rear, a lever to each side and the tension knob at the front.
  C_seat_mechanism: (c) => {
    const k = c.kit, b = c.p("detail.bevel"), seg = Math.round(c.p("detail.round_segments")), h = c.p("mechanism.height"), [px, py, pt] = c.arr("mechanism.plate") as number[], [bx, by] = c.arr("mechanism.body") as number[], taper = c.p("mechanism.taper");
    const plate = k.translate(k.roundedBox(px, py, pt, c.p("mechanism.plate_round"), { bevel: b, segments: seg / 2 }), [0, 0, -pt]);
    const rect = (f: number, z: number): V3[] => [[-bx / 2 * f, -by / 2 * f, z], [bx / 2 * f, -by / 2 * f, z], [bx / 2 * f, by / 2 * f, z], [-bx / 2 * f, by / 2 * f, z]];
    const body = k.prism(rect(1, -pt + b), rect(taper, -h), { bevel: 2 * b });
    const [hx, hz] = c.arr("back.hinge") as number[], hinge: V3 = [hx - c.p("mechanism.x"), 0, hz + c.p("seat.thickness") + c.p("pan.thickness")], [br, bl] = c.arr("mechanism.barrel") as number[];
    const barrel = k.translate(k.rotate(k.cylinder(br, bl, { bevel: b, segments: 2 * seg }), [1, 0, 0], Math.PI / 2), [hinge[0], bl / 2, hinge[2]]);
    const yoke = profileY(k, [[hinge[0], hinge[2] - br], [-bx / 2 * taper, -h + b], [-bx / 2, -pt], [hinge[0], hinge[2] + br]], bl - 4 * b, 0, b);
    // levers: a rod from the body's side out under the edge of the cushion, with a paddle at its end
    const [lx, ly, lz] = c.arr("mechanism.lever") as number[], [dx, dy, dz] = c.arr("mechanism.paddle") as number[], rod = c.p("mechanism.rod_radius");
    const lever = k.merge(k.tubePath([[lx, by / 4, lz], [lx, ly - dy, lz]], rod, { segments: seg }), k.translate(k.roundedBox(dx, dy, dz, dy / 3, { bevel: b, segments: seg / 2 }), [lx, ly - dy / 2, lz - dz / 2]));
    const [kr, kl] = c.arr("mechanism.knob") as number[], knob = k.translate(k.rotate(k.cylinder(kr, kl + bx / 4, { bevel: 2 * b, segments: 2 * seg }), [0, 1, 0], Math.PI / 2), [bx / 4, 0, -(h + pt) / 2]);
    return [k.part("metal_dark", plate, body, barrel, yoke), k.part("plastic_black", lever, k.mirrorY(lever), knob)];
  },

  C_seat_cushion: (c) => {
    const L = c.p("seat.depth"), wr = c.p("seat.width_rear"), wf = c.p("seat.width");
    // what a seated person sinks into the cushion (read by the person's chair binding) cannot be more than the upholstery
    if (!(c.p("seat.eye_cushion_compression") < c.p("seat.thickness"))) throw new Error("seat.eye_cushion_compression must be less than the cushion's thickness (seat.thickness)");
    return padAndShell(c, { length: L, width: (s) => lerp(wr, wf, clamp01(s / (L * c.p("seat.widest_at")))), corner: [c.p("seat.corner_rear"), c.p("seat.corner_front")], thickness: c.p("seat.thickness"),
      edge: [c.p("seat.edge_radius"), c.p("seat.under_radius")], shell: c.p("pan.thickness"), shellEdge: c.p("pan.edge_radius"), inset: c.p("pan.inset"), at: seatWarp(c), fine: detail(c, "pad_fine"), coarse: detail(c, "pad_coarse"), seams: c.arr("seat.seams") as number[] });
  },

  C_armrest_L: armrest, C_armrest_R: armrest,

  // The spine: from the hinge it runs back under the seat, bends up behind the cushion and lies on the rear of the backrest,
  // narrowing to a rounded end.
  C_back_upright: (c) => {
    const k = c.kit, B = backShape(c), [t0, t1] = c.arr("spine.thickness") as number[], [w0, w1] = c.arr("spine.width") as number[], run = c.p("spine.run"), [sa, sb] = c.arr("spine.span") as number[], n = Math.round(c.p("detail.curve_steps")), lift = t1 / 2 - c.p("spine.embed");
    const rear = (s: number): P2 => { const p = B.at(s, 0, -(B.t + B.shell) - lift); return [p[0], p[2]]; };
    const first = rear(sa), R = -run - first[0];
    if (!(R > t0 && first[1] > R)) throw new Error("the spine's bend does not fit between the hinge and the backrest (spine.run, spine.span, back.pad_origin)");
    const line: P2[] = [[0, 0], [-run, 0]];
    for (let i = 1; i <= n; i++) { const a = (i / n) * (Math.PI / 2); line.push([-run - R * Math.sin(a), R - R * Math.cos(a)]); }
    for (let i = 0; i <= 2 * n; i++) line.push(rear(lerp(sa, sb, i / (2 * n))));
    const bent = c.p("spine.taper_from");
    return k.part("aluminium", ribbon(k, line, (u) => lerp(t0, t1, clamp01(u / bent)), (u) => lerp(w0, w1, clamp01((u - bent) / (1 - bent))), { round: c.p("spine.edge_round"), segments: 3, tip: [0, w1 / 2], tipSteps: n, crease: c.p("detail.soft_crease") }));
  },

  C_back_cushion: (c) => {
    const B = backShape(c), bolster = c.p("back.bolster"), half = c.p("back.wrap_half_width");
    return padAndShell(c, { length: B.H, width: B.width, corner: [c.p("back.corner_bottom"), c.p("back.corner_top")], thickness: B.t, edge: [c.p("back.edge_radius"), c.p("back.rear_radius")],
      shell: B.shell, shellEdge: c.p("back.shell_edge_radius"), inset: c.p("back.shell_inset"), at: (s, y, n) => B.at(s, y, n + bolster * clamp01(1 + n / B.t) * Math.pow(Math.abs(y) / half, 3)), fine: detail(c, "pad_fine"), coarse: detail(c, "pad_coarse"), seams: c.arr("back.seams") as number[] });
  },

  // A flat aluminium bar with rounded ends, from the upper rear of the backrest to the rear of the headrest.
  C_back_bracket: (c) => {
    const k = c.kit, B = backShape(c), G = headShape(c), t = c.p("bracket.thickness"), w = c.p("bracket.width"), lift = t / 2 - c.p("spine.embed"), on = c.arr("bracket.on_back") as number[], at = c.arr("bracket.on_headrest") as number[], n = Math.round(c.p("detail.curve_steps"));
    const pts: P2[] = [...on.map((s): P2 => { const p = B.at(B.H - s, 0, -(B.t + B.shell) - lift); return [p[0], p[2]]; }), ...at.map((s): P2 => { const p = G.at(s, 0, -(G.t + G.shell) - lift); return [p[0], p[2]]; })];
    return k.part("aluminium", ribbon(k, smooth(pts, n), () => t, () => w, { round: c.p("spine.edge_round"), segments: 3, tip: [w / 2, w / 2], tipSteps: n, crease: c.p("detail.soft_crease") }));
  },

  C_back_headrest: (c) => {
    const G = headShape(c), w = c.p("headrest.width"), r = c.p("headrest.corner");
    return padAndShell(c, { length: G.H, width: () => w, corner: [r, r], thickness: G.t, edge: [c.p("headrest.edge_radius"), c.p("headrest.rear_radius")],
      shell: G.shell, shellEdge: c.p("headrest.shell_edge_radius"), inset: c.p("back.shell_inset"), at: G.at, fine: detail(c, "pad_medium"), coarse: detail(c, "pad_small"), seams: [] });
  },
};
