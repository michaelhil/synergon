// Task chair, group "base": what stands on the floor. Five-star base with its hub, five twin castors, the lower part of the
// gas-lift column. Every number comes from params/*.toml. Frame: origin on the floor on the swivel axis, Z up.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import type { Mesh } from "../../../generator/kit.ts";
import { type P2, type V3, arc, profileY } from "./lib/shape.ts";

/** Direction of each arm of the star, radians about Z. */
const armAngles = (c: Ctx) => { const n = Math.round(c.p("base.arms")); return Array.from({ length: n }, (_, i) => c.p("base.phase") + (i * 2 * Math.PI) / n); };
/** Height of the underside of an arm at its tip: where the castor's neck ends. */
const tipUnderside = (c: Ctx) => (c.arr("base.arm_top_z") as number[])[1] - (c.arr("base.arm_height") as number[])[1];

export const components: GroupModule["components"] = {
  // One arm is modelled along +x and copied round the hub: a tapering bar with a flat underside and a crowned top that
  // sweeps down from the hub to a round boss over the castor.
  C_base_star: (c) => {
    const k = c.kit, R = c.p("base.radius"), half = c.arr("base.arm_section") as P2[], [w0, w1] = c.arr("base.arm_width") as number[], [h0, h1] = c.arr("base.arm_height") as number[], [z0, z1] = c.arr("base.arm_top_z") as number[];
    const n = Math.round(c.p("base.arm_stations")), sweep = c.p("base.arm_sweep"), r0 = c.p("base.arm_root_radius"), b = c.p("detail.bevel"), seg = Math.round(c.p("detail.round_segments"));
    const rings: V3[][] = [];
    for (let j = 0; j <= n; j++) {
      const t = j / n, x = r0 + (R - r0) * t, w = w0 + (w1 - w0) * t, h = h0 + (h1 - h0) * t, top = z0 + (z1 - z0) * Math.pow(t, sweep);
      const right = half.map(([a, u]): V3 => [x, (-a * w) / 2, top - h + u * h]), left = half.slice(0, -1).reverse().map(([a, u]): V3 => [x, (a * w) / 2, top - h + u * h]);
      rings.push([...right, ...left]);
    }
    const boss = c.p("base.boss_radius"), lip = c.p("base.boss_lip");
    const arm = k.merge(k.loft(rings, { crease: c.p("detail.soft_crease") }), k.translate(k.cylinder(boss, h1 + 2 * lip, { bevel: 2 * b, segments: 2 * seg }), [R, 0, z1 - h1 - lip]));
    const [hz0, hz1] = c.arr("base.hub_z") as number[], [hr0, hr1] = c.arr("base.hub_radius") as number[];
    const hub = k.translate(k.cylinder(hr0, hz1 - hz0, { radiusTop: hr1, bevel: 2 * b, segments: 2 * seg }), [0, 0, hz0]);
    return k.part("aluminium", hub, ...armAngles(c).map((a) => k.rotate(arm, [0, 0, 1], a)));
  },

  // A twin castor in its own frame: the stem axis is Z through the origin, the wheels trail behind it along -x.
  C_base_castors: (c) => {
    const k = c.kit, R = c.p("base.radius"), r = c.p("castor.wheel_diameter") / 2, w = c.p("castor.wheel_width"), gap = c.p("castor.wheel_gap"), trail = c.p("castor.trail");
    const seg = Math.round(c.p("detail.round_segments")), b = c.p("detail.bevel"), top = tipUnderside(c), axle: P2 = [-trail, r];
    const wheel = k.translate(k.rotate(k.cylinder(r, w, { bevel: c.p("castor.tread_round"), segments: 2 * seg }), [1, 0, 0], Math.PI / 2), [-trail, w / 2, r]);
    const shift = (gap + w) / 2, wheels = k.merge(k.translate(wheel, [0, shift, 0]), k.translate(wheel, [0, -shift, 0]));
    // the body between the wheels, and the hood over them
    const outer = r + c.p("castor.hood_gap") + c.p("castor.hood_thickness"), low = c.p("castor.web_below"), [f0, f1] = c.arr("castor.hood_span") as number[];
    const web = profileY(k, arc(axle, outer, -low, Math.PI + low, seg), c.p("castor.web_width"), 0, b);
    const hood = profileY(k, [...arc(axle, outer, f0, f1, seg), ...arc(axle, r + c.p("castor.hood_gap"), f1, f0, seg)], 2 * w + gap, 0, b);
    const neck = k.translate(k.cylinder(c.p("castor.neck_radius"), top - r, { bevel: b, segments: seg }), [0, 0, r]);
    const yaw = c.arr("castor.yaw") as number[], body: Mesh[] = [], tyres: Mesh[] = [];
    armAngles(c).forEach((a, i) => {
      const put = (m: Mesh) => k.translate(k.rotate(m, [0, 0, 1], a + yaw[i % yaw.length]), [R * Math.cos(a), R * Math.sin(a), 0]);
      body.push(put(k.merge(web, hood, neck))); tyres.push(put(wheels));
    });
    return [k.part("plastic_black", body), k.part("wheel_grey", tyres)];
  },

  // The gas cylinder stands in the hub and shows below it; above the hub the lower shroud hides it.
  C_base_column: (c) => {
    const k = c.kit, [hz0, hz1] = c.arr("base.hub_z") as number[], b = c.p("detail.bevel"), seg = 2 * Math.round(c.p("detail.round_segments"));
    const tail = c.p("column.cylinder_bottom_z"), topZ = c.p("column.lower_top_z"), lowest = (c.arr("seat.height_range") as number[])[0] - (c.p("seat.thickness") + c.p("pan.thickness") + c.p("mechanism.height"));
    if (!(topZ < lowest)) throw new Error(`the lower shroud (top at ${topZ} m) would reach into the seat mechanism at the lowest seat height (underside at ${lowest} m)`);
    const cylinder = k.translate(k.cylinder(c.p("column.cylinder_radius"), hz0 + b - tail, { bevel: b, segments: seg }), [0, 0, tail]);
    const shroud = k.translate(k.cylinder(c.p("column.lower_radius"), topZ - hz1 + b, { bevel: b, segments: seg }), [0, 0, hz1 - b]);
    const collar = k.translate(k.cylinder(c.p("column.collar_radius"), c.p("column.collar_height"), { bevel: b, segments: seg }), [0, 0, hz1 - b]);
    return [k.part("metal_dark", cylinder), k.part("plastic_black", shroud, collar)];
  },
};
