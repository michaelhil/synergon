// Bookcase, group "carcass": sides, top, bottom board, plinth, back, shelves. Numbers: params/carcass.toml.
import type { GroupModule } from "../../../generator/assemble.ts";

export const components: GroupModule["components"] = {
  C_carcass: (c) => {
    const k = c.kit, w = c.p("case.width"), d = c.p("case.depth"), h = c.p("case.height"), t = c.p("case.board"), bk = c.p("case.back"), pl = c.p("case.plinth"), sb = c.p("case.plinth_setback"), b = c.p("detail.bevel");
    const n = Math.round(c.p("shelves.count")), inner = w - 2 * t, parts = [];
    // box centred in x/y at (x, y) from height z
    const at = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => k.translate(k.box(sx, sy, sz, { bevel: b }), [x, y, z]);
    parts.push(at(d, t, h - pl, 0, (w - t) / 2, pl), at(d, t, h - pl, 0, -(w - t) / 2, pl));            // sides
    parts.push(at(d, inner, t, 0, 0, h - t));                                                           // top
    parts.push(at(d - bk, inner, t, -bk / 2, 0, pl));                                                   // bottom board
    parts.push(at(d - sb - bk, inner, pl, -(sb + bk) / 2, 0, 0));                                       // plinth
    parts.push(at(bk, inner, h - t - pl, -(d - bk) / 2, 0, pl));                                        // back
    // shelves spaced evenly between the bottom board's top and the top board's underside, inside the back
    const lo = pl + t, span = h - t - lo;
    for (let i = 1; i <= n; i++) parts.push(at(d - bk, inner, t, -bk / 2, 0, lo + (span * i) / (n + 1) - t / 2));
    return k.part("board_white", ...parts);
  },
};
