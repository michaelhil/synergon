// Supervisor desk, group "display": the touch display lying in the top, and the cradle it turns in.
// The display's node origin lies on its tilt axis, the centre line of its round lower (user-side) edge. Authored lying level:
// +x up the slope (away from the user), +z out of the glass. Every number comes from params/*.toml.
import type { Ctx, GroupModule } from "../../../generator/assemble.ts";
import { type P2, profileY, roundCorners, smooth, steps } from "./lib/shape.ts";

/** Width of the display's housing: the lit area, the glass borders and the rim at each side. */
const housingWidth = (c: Ctx) => (c.arr("display.active") as number[])[0] + 2 * (c.arr("display.glass_border") as number[])[0] + 2 * c.p("display.frame");
/** Length of the cover glass up the slope: the lit area and its borders. */
const glassLength = (c: Ctx) => { const [, near, far] = c.arr("display.glass_border") as number[]; return near + (c.arr("display.active") as number[])[1] + far; };

export const components: GroupModule["components"] = {
  // Node origin: on the worktop surface under the tilt axis, on the centre line. A thin tray on the top with a raised hinge
  // rail under the display's round lower edge; at each end a tilt drive whose top is rounded about the axis, with an axle cap.
  C_display_cradle: (c) => {
    const k = c.kit, b = c.p("detail.bevel"), h = c.p("display.axis_height"), [reach, tt] = c.arr("cradle.tray") as number[], [rf, rb] = c.arr("cradle.rail") as number[];
    const [dl, dw] = c.arr("drive.size") as number[], dome = c.p("drive.dome_radius"), [cr, ct] = c.arr("drive.cap") as number[], wh = housingWidth(c), railTop = h - c.p("display.nose_radius") - c.p("cradle.gap");
    const inner = wh / 2 + c.p("drive.gap"), width = 2 * (inner + dw + c.p("cradle.side_margin"));
    const [lipDepth, lipTop] = c.arr("cradle.lip") as number[];
    const tray = profileY(c, [[-rf, 0], [reach, 0], [reach, lipTop], [reach - lipDepth, lipTop], [reach - lipDepth, tt], [rb, tt], [rb, railTop], [-rf, railTop]], width, 0, tt / 3);
    const arch = roundCorners([[-dl / 2, 0], [dl / 2, 0], [dl / 2, h + dome], [-dl / 2, h + dome]], (i) => (i > 1 ? dome : 0), 2 * steps(c));
    const drive = profileY(c, arch, dw, inner + dw / 2, b);
    const cap = k.translate(k.rotate(k.cylinder(cr, 2 * ct, { segments: 6 * steps(c), bevel: ct / 2 }), [1, 0, 0], -Math.PI / 2), [0, inner + dw - ct, h]);   // axis along +y, half let into the housing
    return [k.part("edge_anthracite", tray, drive, k.mirrorY(drive)), k.part("aluminium", cap, k.mirrorY(cap))];
  },
  // One housing: a round lower edge about the tilt axis (the hinge barrel), full thickness for the keel's length, then a taper
  // to a thin far edge. One cover glass over the whole face, let into the housing. Four arms under it carry it from the barrel.
  C_display: (c) => {
    const k = c.kit, r = c.p("display.nose_radius"), [keel, edge] = c.arr("display.keel") as number[], off = c.p("display.near_offset"), [embed, proud] = c.arr("display.glass") as number[];
    const gl = glassLength(c), length = off + gl + c.p("display.frame"), n = 2 * steps(c), profile: P2[] = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (Math.PI * i) / n; profile.push([r * Math.cos(a), r * Math.sin(a)]); }
    profile.push([keel, -r], [length, r - edge], [length, r]);
    const last = profile.length - 1, er = c.p("display.edge_radius");
    const body = profileY(c, roundCorners(profile, (i) => (i >= last - 1 ? er : 0), steps(c)), housingWidth(c), 0, c.p("detail.bevel"));
    const glass = k.translate(k.box(gl, housingWidth(c) - 2 * c.p("display.frame"), embed + proud, { bevel: proud }), [off + gl / 2, 0, r - embed]);
    // cantilever arms under the housing, from the hinge barrel up the slope: a fish-belly lower edge that tapers into the housing
    const [bu, bd] = c.arr("arm.belly") as number[], reach = c.p("arm.reach"), aw = c.p("arm.width"), under = (u: number) => (u <= keel ? -r : -r + ((u - keel) / (length - keel)) * (2 * r - edge));
    const lower = smooth([[0, -r], [bu, -r - bd], [reach, under(reach)]], 2 * steps(c)), arm: P2[] = [...lower, [reach, under(reach) + er], [keel, -r + er], [0, -r + er]];
    const arms = (c.arr("arm.y") as number[]).flatMap((y) => [profileY(c, arm, aw, y, c.p("detail.bevel")), profileY(c, arm, aw, -y, c.p("detail.bevel"))]);
    return [k.part("housing_black", body), k.part("glass_black", glass), k.part("edge_anthracite", arms)];
  },
  // The lit area: one 32:9 surface with the plant overview (generator/textures.ts).
  S_display: (c) => { const [w, d] = c.arr("display.active") as number[]; return c.kit.part("screen_supervisor", c.kit.sheet(w, d)); },
};
