// The picture-only render's verdict (picture-render.ts): which materials could make sheets drawn alone differ from a whole render,
// what a camera sees of a box, and when something blended or unordered rules the sheets out.
import { test, expect } from "bun:test";
import * as THREE from "three";
import { aloneVerdict, cover, EVERYWHERE, extentOf, hazardOf, projectPoints, rowsOf, type Extent, type Other, type Seen } from "./picture-render.ts";

/** The verdict in short: why not, "ask" when blended objects must be asked about, or null. */
/** The verdict in short, for sheets whose outline is their whole rectangle: why not, "ask <object>@<sheet> …", or null. */
const why = (sheets: Extent[], others: Other[], view: Extent) => {
  const v = aloneVerdict(sheets.map(e => ({ extent: e, rows: [[e.x0, e.y0, e.x1, e.y1]] }) as Seen), others, view);
  return v.why ?? (v.ask.length ? "ask " + v.ask.map(a => a.at + "@" + a.sheet).join(" ") : null);
};

test("only an opaque, depth-tested and depth-writing material is no hazard", () => {
  expect(hazardOf(new THREE.MeshStandardMaterial())).toBeNull();
  // the live screens' hole: written without blending, with depth
  expect(hazardOf(new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: false, blending: THREE.NoBlending }))).toBeNull();
  expect(hazardOf(new THREE.MeshBasicMaterial({ alphaTest: .5 }))).toBeNull();
  expect(hazardOf(new THREE.MeshBasicMaterial({ depthFunc: THREE.LessDepth }))).toBeNull();
  expect(hazardOf(new THREE.MeshStandardMaterial({ transparent: true, opacity: .27, depthWrite: false }))).toBe("blended");   // window glass
  expect(hazardOf(new THREE.MeshStandardMaterial({ transparent: true, opacity: .5 }))).toBe("blended");
  expect(hazardOf(new THREE.MeshBasicMaterial({ depthWrite: false }))).toBe("blended");
  expect(hazardOf(new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending }))).toBe("blended");
  expect(hazardOf(new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }))).toBe("unordered");   // the viewing check's veil
  expect(hazardOf(new THREE.MeshBasicMaterial({ colorWrite: false }))).toBe("unordered");
  expect(hazardOf(new THREE.MeshBasicMaterial({ depthFunc: THREE.GreaterDepth }))).toBe("unordered");
  expect(hazardOf(new THREE.MeshBasicMaterial({ stencilWrite: true }))).toBe("unordered");
});

function camera(kind: "perspective" | "orthographic") {
  const c = kind === "perspective" ? new THREE.PerspectiveCamera(60, 2, .1, 100) : new THREE.OrthographicCamera(-2, 2, 1, -1, .1, 100);
  c.position.set(0, 0, 5); c.lookAt(0, 0, 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
}
const unit = new THREE.Box3(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5));

test("a box as the camera sees it: its rectangle in CSS px and its distances", () => {
  for (const kind of ["perspective", "orthographic"] as const) {
    const c = camera(kind), e = extentOf(unit, new THREE.Matrix4(), c, 800, 400);
    expect(e.near).toBeCloseTo(4.5, 6); expect(e.far).toBeCloseTo(5.5, 6);
    expect((e.x0 + e.x1) / 2).toBeCloseTo(400, 6); expect((e.y0 + e.y1) / 2).toBeCloseTo(200, 6);
    // the same box from every vertex projected one by one
    const xs: number[] = [], ys: number[] = [];
    for (let k = 0; k < 8; k++) { const v = new THREE.Vector3(k & 1 ? .5 : -.5, k & 2 ? .5 : -.5, k & 4 ? .5 : -.5).project(c); xs.push((v.x + 1) / 2 * 800); ys.push((1 - v.y) / 2 * 400); }
    expect(e.x0).toBeCloseTo(Math.min(...xs), 6); expect(e.x1).toBeCloseTo(Math.max(...xs), 6); expect(e.y0).toBeCloseTo(Math.min(...ys), 6); expect(e.y1).toBeCloseTo(Math.max(...ys), 6);
    const m = extentOf(unit, new THREE.Matrix4(), c, 800, 400, 8);
    expect(m.x0).toBeCloseTo(e.x0 - 8, 6); expect(m.y1).toBeCloseTo(e.y1 + 8, 6);
  }
  // moved by its world matrix
  const c = camera("perspective"), moved = extentOf(unit, new THREE.Matrix4().makeTranslation(0, 0, -5), c, 800, 400);
  expect(moved.near).toBeCloseTo(9.5, 6);
  // reaching behind a perspective camera: anywhere
  expect(extentOf(unit, new THREE.Matrix4().makeTranslation(0, 0, 5), c, 800, 400)).toEqual(EVERYWHERE);
  expect(extentOf(new THREE.Box3(), new THREE.Matrix4(), c, 800, 400).x0).toBe(Infinity);
});

const box = (x0: number, y0: number, x1: number, y1: number, near: number, far: number): Extent => ({ x0, y0, x1, y1, near, far });
const view = box(0, 0, 800, 400, -Infinity, Infinity), sheet = box(100, 100, 300, 250, 3, 3.2);

test("sheets alone: nothing unordered over them, no other object with their picture; what is blended in front of them is asked about", () => {
  expect(why([sheet], [], view)).toBeNull();
  // glass in front of the screen, partly over it
  expect(why([sheet], [{ extent: box(250, 50, 500, 300, 1, 1.1), hazard: "blended" }], view)).toBe("ask 0@0");
  // glass that reaches into the screen's depth
  expect(why([sheet], [{ extent: box(250, 50, 500, 300, 3.1, 6), hazard: "blended" }], view)).toBe("ask 0@0");
  // glass behind it, or beside it: the whole render draws it the same
  expect(why([sheet], [{ extent: box(0, 0, 800, 400, 3.2, 9), hazard: "blended" }], view)).toBeNull();
  expect(why([sheet], [{ extent: box(301, 100, 500, 300, 1, 2), hazard: "blended" }], view)).toBeNull();
  // without depth order it counts wherever it overlaps, also behind
  expect(why([sheet], [{ extent: box(0, 0, 800, 400, 8, 9), hazard: "unordered" }], view)).toMatch(/depth order/);
  expect(why([sheet], [{ extent: box(400, 300, 500, 380, 1, 2), hazard: "unordered" }], view)).toBeNull();
  // another object with the picture: anywhere in the view, not out of it
  expect(why([sheet], [{ extent: box(600, 300, 700, 380, 8, 9), hazard: "shares" }], view)).toMatch(/picture/);
  expect(why([sheet], [{ extent: box(900, 300, 1000, 380, 8, 9), hazard: "shares" }], view)).toBeNull();
  // anywhere: over every sheet, at every distance
  expect(why([box(700, 10, 790, 60, 2, 3), sheet], [{ extent: EVERYWHERE, hazard: "blended" }], view)).toBe("ask 0@0 0@1");
  // a second sheet: each is judged; only what lies over one is asked about
  expect(why([sheet, box(500, 100, 700, 250, 5, 5.2)], [{ extent: box(20, 300, 60, 390, 1, 2), hazard: "blended" }, { extent: box(600, 50, 650, 300, 4, 4.1), hazard: "blended" }], view)).toBe("ask 1@1");
  // unordered wins over asking
  expect(why([sheet], [{ extent: box(250, 50, 500, 300, 1, 1.1), hazard: "blended" }, { extent: box(150, 150, 160, 160, 9, 9), hazard: "unordered" }], view)).toMatch(/depth order/);
});

test("a sheet's outline: rows that hold every triangle, and what reaches into them", () => {
  // a band bent like a curved monitor seen from above: a thin arc, far smaller than its rectangle
  const points: number[] = [], index: number[] = [];
  for (let i = 0; i <= 20; i++) { const u = i / 20, x = 100 + 400 * u, y = 100 + 160 * (u - .5) ** 2 * 4; points.push(x, y, x, y + 30); }
  for (let i = 0; i < 20; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const rows = rowsOf(points, index, 12, 2);
  expect(rows.length).toBeGreaterThan(12);
  // every vertex lies in some row
  for (let i = 0; i < points.length; i += 2) expect(rows.some(r => points[i]! >= r[0] && points[i]! <= r[2] && points[i + 1]! >= r[1] && points[i + 1]! <= r[3])).toBe(true);
  // the arc's middle lies high: a head below it, inside the rectangle, reaches into no row
  const head = box(270, 200, 330, 260, 1, 2);
  expect(cover(head, rows)).toBeNull();
  expect(cover(box(280, 105, 320, 125, 1, 2), rows)).not.toBeNull();
  const seen: Seen = { extent: box(98, 98, 502, 292, 3, 3.2), rows };
  expect(aloneVerdict([seen], [{ extent: head, hazard: "blended" }], view).ask).toEqual([]);
  expect(aloneVerdict([seen], [{ extent: head, hazard: "unordered" }], view).why).toBeNull();
  // the same without an index
  const flat: number[] = []; for (const k of index) flat.push(points[2 * k]!, points[2 * k + 1]!);
  expect(rowsOf(flat, null, 12, 2)).toEqual(rows);
});

test("points as the camera sees them, none behind it", () => {
  const c = camera("perspective"), pos = new THREE.BufferAttribute(new Float32Array([0, 0, 0, .5, .5, 0]), 3), p = projectPoints(pos, new THREE.Matrix4(), c, 800, 400)!;
  expect(p[0]).toBeCloseTo(400, 6); expect(p[1]).toBeCloseTo(200, 6);
  const v = new THREE.Vector3(.5, .5, 0).project(c); expect(p[2]).toBeCloseTo((v.x + 1) / 2 * 800, 6); expect(p[3]).toBeCloseTo((1 - v.y) / 2 * 400, 6);
  expect(projectPoints(pos, new THREE.Matrix4().makeTranslation(0, 0, 6), c, 800, 400)).toBeNull();
});

test("what is asked about is asked sheet by sheet, within the part of each outline it reaches, in the view", () => {
  const v = aloneVerdict([{ extent: sheet, rows: [[100, 100, 300, 250]] }, { extent: box(700, -40, 900, 60, 5, 5.2), rows: [[700, -40, 900, 60]] }],
    [{ extent: box(750, 0, 760, 10, 1, 2), hazard: "blended" }, { extent: box(0, 0, 800, 400, 1, 2), hazard: "blended" }], view);
  expect(v.ask).toEqual([{ sheet: 1, at: 0, rect: [750, 0, 760, 10] }, { sheet: 0, at: 1, rect: [100, 100, 300, 250] }, { sheet: 1, at: 1, rect: [700, 0, 800, 60] }]);
});
