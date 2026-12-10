// The figure of a viewing-check finding (viewer/src/assess-figure.ts), drawn for every finding of the furnished demo
// scene: every checked eye lies on the side of the drawn limit that its word says (the picture's own test, inZone, on the
// place the mark was drawn at), the drawn limit lines are the zone's, and a name written by a person reaches the
// drawing as text only, put in with textContent: never in an attribute, never as markup.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inZone } from "../shared/assess/measures.ts";
import { ASSESS } from "../shared/assess/params.ts";
import type { CheckReply, Finding } from "../shared/assess/reply.ts";
import type { RoomCatalog } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { eyeMark, figureMarks, renderMarks, wordMark, type Mark } from "../viewer/src/assess-figure.ts";
import { dimensionAnchor, eyePoints, limitMargin, planeAxes, sayValue, sightLine, toRoom, worstEye, zoneEdges } from "../viewer/src/assess-geometry.ts";
import { createViewingCheck } from "./assess.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";

let catalog: RoomCatalog, reply: CheckReply;
/** The demo's view: a new scene each time, so a test may change it in place. */
const demo = (): SceneView => viewOf(newRoom("5c1e0a11-0d00-4000-8000-000000000002", "Control room", catalog, "small"), catalog);
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-assess-figure-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  rmSync(dir, { recursive: true, force: true });
  reply = createViewingCheck()(demo(), catalog, { id: "assessment.check", args: {} });
}, 120_000);

const all = (m: Mark, test: (m: Mark) => boolean, out: Mark[] = []): Mark[] => { if (test(m)) out.push(m); m.kids.forEach(k => all(k, test, out)); return out; };
const has = (m: Mark, cls: string) => (m.attrs.class ?? "").split(" ").includes(cls);
const numbers = (s: string) => s.split(/[ ,]/).map(Number);
/** A view of the sheet, and the place in the figure's plane (metres from the apex) of a point of the sheet. */
function views(sheet: Mark) {
  return all(sheet, m => has(m, "as-view")).map(view => {
    const [ox, oy] = numbers(view.attrs["data-origin"]!), s = Number(view.attrs["data-scale"]), [ux, uy] = numbers(view.attrs["data-u"]!), [vx, vy] = numbers(view.attrs["data-v"]!);
    const plane = (x: number, y: number): [number, number] => [((x - ox!) * ux! + (y - oy!) * uy!) / s, ((x - ox!) * vx! + (y - oy!) * vy!) / s];
    return { view, name: view.attrs["data-view"]!, origin: [ox!, oy!] as [number, number], scale: s, plane };
  });
}
const drawnAt = (eye: Mark) => numbers(/^translate\((.+)\)$/.exec(eye.attrs.transform!)![1]!) as [number, number];

test("the demo's figures: every eye is drawn on the side of the limit its word says", () => {
  expect(reply.findings.length).toBe(14);
  let eyes = 0;
  for (const f of reply.findings) for (const picked of [undefined, 0, f.values.length - 1]) {
    const sheet = figureMarks(reply, f, picked ?? worstEye(f)), zone = f.figure.zone;
    expect(sheet.tag).toBe("svg");
    expect(sheet.attrs["data-plane"]).toBe(f.figure.plane);
    expect(sheet.attrs["data-picked"]).toBe(String(picked ?? worstEye(f)));
    const two = views(sheet);
    expect(two.map(v => v.name)).toEqual(["main", "detail"]);
    for (const { view, plane } of two) {
      const marks = all(view, m => has(m, "as-eye"));
      expect(marks.length).toBe(f.values.length);
      for (const mark of marks) {
        const v = f.values[Number(mark.attrs["data-eye"])]!, at = plane(...drawnAt(mark));
        // the mark stands where the reply says the eye is (to the drawing's hundredth of a pixel) …
        expect(Math.hypot(at[0] - v.inPlane[0], at[1] - v.inPlane[1])).toBeLessThan(0.0005);
        // … and that place is inside the drawn limit exactly when the word says so
        expect(inZone(zone, "limit", at)).toBe(v.nominal !== "outside");
        if (zone.preferred) expect(inZone(zone, "preferred", at)).toBe(v.nominal === "preferred");
        // its style is its word's
        expect(has(mark, v.word === "outside" ? "as-eye-outside" : v.word === "too close to call" ? "as-eye-close" : "as-eye-inside")).toBe(true);
        expect(mark.attrs["data-posture"]).toBe(v.posture);
        eyes++;
      }
    }
    // the list of eyes has a row for each, and the picked one is marked
    const rows = all(sheet, m => has(m, "as-row"));
    expect(rows.length).toBe(f.values.length);
    expect(rows.filter(r => has(r, "as-picked")).map(r => r.attrs["data-eye"])).toEqual([String(picked ?? worstEye(f))]);
  }
  expect(eyes).toBe(14 * 3 * 2 * 5);
});

test("the demo's figures: the limit and the preferred band are drawn from the target, as the zone has them", () => {
  for (const f of reply.findings) {
    const sheet = figureMarks(reply, f, worstEye(f)), zone = f.figure.zone;
    for (const { view, origin, scale, plane } of views(sheet)) for (const band of ["limit", "preferred"] as const) {
      const lines = all(view, m => has(m, band === "limit" ? "as-limit" : "as-preferred")), ends = zone[band];
      if (!ends) { expect(lines.length).toBe(0); continue; }
      if (zone.shape === "ring") {
        const radii = ends.filter((r): r is number => r !== null && r > 0);
        expect(lines.map(l => l.tag)).toEqual(radii.map(() => "circle"));
        lines.forEach((c, n) => {
          expect([Number(c.attrs.cx), Number(c.attrs.cy)]).toEqual(origin.map(x => Math.round(x * 100) / 100));
          expect(Math.abs(Number(c.attrs.r) / scale - radii[n]!)).toBeLessThan(0.0005);
        });
      } else {
        const drawn = lines.map(l => { const [u, v] = plane(Number(l.attrs.x2), Number(l.attrs.y2)); expect(plane(Number(l.attrs.x1), Number(l.attrs.y1)).every(x => Math.abs(x) < 0.0005)).toBe(true); return Math.atan2(v, u) * 180 / Math.PI; });
        const want = [...new Set(ends as number[])];
        expect(drawn.length).toBe(want.length);
        drawn.forEach((deg, n) => expect(Math.abs(deg - want[n]!)).toBeLessThan(0.01));
      }
    }
  }
});

test("the demo's figures: the worked example's values are written as the reply's text writes them", () => {
  const f = reply.findings.find(x => x.key.check === "nureg0700r4.11.3.1.2-1" && x.key.subject.eye === "station-b")!;
  const sheet = figureMarks(reply, f, worstEye(f)), texts = all(sheet, m => m.tag === "text").map(m => m.text);
  // the worst eye is picked: the small woman's relaxed eye, 54 mm beyond the 0° limit
  expect(f.values[worstEye(f)]).toMatchObject({ eye: "women-p5", posture: "relaxed" });
  for (const want of ["+3.5°", "54 mm", "−40°", "0°", "−54 mm", "698 mm", "too close to call", "outside", "draft check, not accepted by a person", "nureg0700r4.11.3.1.2-1", "Station B → Station B · S_mon_screen", "SIDE VIEW", "DETAIL A"])
    expect(texts).toContain(want);
  expect(texts.join("\n")).not.toMatch(/-0\b|NaN|undefined|Infinity/);
  expect(sayValue(f, 0)).toBe("0.0°");
  const wall = reply.findings.find(x => x.key.check === "nureg0700r4.12.1.1.3.1-3" && x.key.subject.eye === "station-b" && x.key.subject.target === "wall-display/S_screen")!;
  const wallTexts = all(figureMarks(reply, wall, worstEye(wall)), m => m.tag === "text").map(m => m.text);
  for (const want of ["25.8°", "264 mm", "30°", "20°", "PLAN", "the display's normal"]) expect(wallTexts).toContain(want);
  // the person seated in the scene goes by the name the reply's sentences use, the server's handle; the id in the
  // eye's `placed:<person id>` is written nowhere
  expect(reply.text).toContain("placed person 2 (");
  expect(texts).toContain("placed person 2"); expect(texts).toContain("women-p5, men-p95 (upright, relaxed); placed person 2");
  expect(all(sheet, m => m.tag === "title").map(m => m.text)).toContain("placed person 2: too close to call");
  expect(all(sheet, m => m.attrs["aria-label"] !== undefined).map(m => m.attrs["aria-label"]).filter(a => String(a).includes("placed"))).toEqual(["Item 5: placed person 2, −0.5°, too close to call"]);
  for (const x of reply.findings) for (const m of all(figureMarks(reply, x, worstEye(x)), () => true)) {
    expect(m.text ?? "").not.toContain("placed:"); expect(m.text ?? "").not.toContain("operator-");
    for (const value of Object.values(m.attrs)) { expect(String(value)).not.toContain("placed:"); expect(String(value)).not.toContain("operator-"); }
  }
  // no word of judgement that the reply itself may not use
  for (const x of reply.findings) expect(all(figureMarks(reply, x, worstEye(x)), m => m.tag === "text").map(m => m.text).join("\n")).not.toMatch(/\b(pass(ed)?|fail(ed)?|complian\w+|complies|meets|satisfies|acceptable|approved)\b/i);
});

test("the geometry of the demo's findings as numbers (assess-geometry.ts): one set for the sheet and for the room", () => {
  const dist = (a: number[], b: number[]) => Math.hypot(...a.map((x, n) => x - b[n]!));
  for (const f of reply.findings) {
    const { u, v } = planeAxes(f.figure), zone = f.figure.zone;
    expect(Math.abs(Math.hypot(...u) - 1)).toBeLessThan(1e-3); expect(Math.abs(Math.hypot(...v) - 1)).toBeLessThan(1e-3);
    expect(Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2])).toBeLessThan(1e-6);
    // the eyes: where the reply puts them, in the plane and in the room; a plane position taken to the room is the eye
    const eyes = eyePoints(f);
    expect(eyes.map(e => e.index)).toEqual(f.values.map((_, n) => n));
    for (const e of eyes) {
      const value = f.values[e.index]!;
      expect(e.room).toEqual(value.at);
      // (a plan has no height: there the comparison is of the two horizontal coordinates)
      const flat = (p: number[]) => f.figure.plane === "plan" ? p.slice(0, 2) : p;
      expect(Math.abs(dist(flat(value.at), flat(value.to)) - Math.hypot(...value.inPlane))).toBeLessThan(0.0005);
      expect(dist(flat(toRoom(f.figure, value.inPlane, value)), flat(e.room))).toBeLessThan(0.0005);
      if (e.index === 0) expect(dist(flat(toRoom(f.figure, value.inPlane)), flat(e.room))).toBeLessThan(0.001);
      expect(inZone(zone, "limit", value.inPlane)).toBe(value.nominal !== "outside");
      // the sight line and its dimension
      const line = sightLine(f, e.index, reply), anchor = dimensionAnchor(f, e.index);
      expect(line.room).toEqual([value.at, value.to]);
      expect(line.label.endsWith(" · " + sayValue(f, value.value))).toBe(true);
      if (anchor.kind === "angle") {
        expect(f.unit).toBe("deg");
        const turn = Math.atan2(anchor.from[0] * anchor.to[1] - anchor.from[1] * anchor.to[0], anchor.from[0] * anchor.to[0] + anchor.from[1] * anchor.to[1]) * 180 / Math.PI;
        expect(Math.abs(Math.abs(turn) - Math.abs(value.value))).toBeLessThan(0.06);
        expect(anchor.centre).toEqual(anchor.at === "eye" ? value.inPlane : [0, 0]);
        expect(anchor.at).toBe(f.reference.from);
      } else { expect(anchor.from).toEqual(value.inPlane); expect(anchor.to).toEqual([0, 0]); }
      // the distance to the nearest limit: the reply's number, ending on the zone's edge
      const margin = limitMargin(f, e.index);
      if (value.marginMm !== null) {
        expect(margin).not.toBeNull();
        // (to the step the reply gives a distance to: [assess.rounding] length)
        expect(Math.abs(dist(margin!.from, margin!.to) * 1000 - Math.abs(value.marginMm))).toBeLessThanOrEqual(ASSESS.rounding.length);
        const beyond = ([a, b]: number[], k: number): [number, number] => [margin!.from[0] + (a! - margin!.from[0]) * k, margin!.from[1] + (b! - margin!.from[1]) * k];
        expect(inZone(zone, "limit", beyond(margin!.to, 0.98))).toBe(value.nominal !== "outside");
        expect(inZone(zone, "limit", beyond(margin!.to, 1.02))).toBe(value.nominal === "outside");
      }
    }
    // the zone's edges: a ray per end of a wedge, an arc per radius of a ring, each saying the band's end it stands for
    const edges = zoneEdges(f);
    for (const band of ["limit", "preferred"] as const) {
      const ends = zone[band], own = edges.filter(e => e.band === band);
      if (!ends) { expect(own.length).toBe(0); continue; }
      if (zone.shape === "ring") expect(own.map(e => e.shape === "arc" ? e.radius : NaN)).toEqual((ends as (number | null)[]).filter((r): r is number => r !== null && r > 0));
      else expect(own.map(e => e.shape === "ray" ? e.deg : NaN)).toEqual([...new Set(ends as number[])]);
    }
  }
  const says = (check: string) => zoneEdges(reply.findings.find(f => f.key.check === check)!).map(e => e.band + " " + e.says);
  expect(says("nureg0700r4.11.3.1.2-1")).toEqual(["limit 0°", "limit \u221240°", "preferred \u221215°", "preferred \u221225°"]);
  expect(says("nureg0700r4.11.3.1.2-2")).toEqual(["limit \u221235°", "limit +35°", "preferred \u221215°", "preferred +15°"]);
  expect(says("nureg0700r4.12.1.1.3.1-3")).toEqual(["limit 30°", "limit 30°", "preferred 20°", "preferred 20°"]);
  expect(says("nureg0700r4.11.3.1.2-3")).toEqual(["limit 500 mm"]);
});

test("the figure for a screen reader and a pointer: a group with buttons in it, rows 24 high; a word this page does not know is no calm disc", () => {
  const f = reply.findings[0]!, sheet = figureMarks(reply, f, worstEye(f));
  // (an image's children are presentational: the rows inside would take focus without being announced)
  expect(sheet.attrs.role).toBe("group");
  const rows = all(sheet, m => has(m, "as-row"));
  expect(rows.map(r => r.attrs.role)).toEqual(f.values.map(() => "button"));
  const hits = rows.map(r => r.kids.find(k => has(k, "as-row-hit"))!);
  expect(hits.every(h => Number(h.attrs.height) >= 24)).toBe(true);
  expect(hits.map(h => Number(h.attrs.y))).toEqual(hits.map((_, n) => Number(hits[0]!.attrs.y) + 24 * n));
  // each row's own marks and texts lie within its hit rectangle
  for (const [n, row] of rows.entries()) for (const t of all(row, m => m.tag === "text"))
    expect(Number(t.attrs.y) > Number(hits[n]!.attrs.y) && Number(t.attrs.y) < Number(hits[n]!.attrs.y) + 24).toBe(true);
  // the words this page knows have their marks; any other gets a mark of its own, with the word written beside it
  const cls = (word: string) => eyeMark([0, 0], { word, posture: "upright" }, 3).attrs.class;
  expect(["outside", "too close to call", "inside", "preferred"].map(cls)).toEqual(["as-key-eye as-eye-outside", "as-key-eye as-eye-close", "as-key-eye as-eye-inside", "as-key-eye as-eye-inside"]);
  expect(cls("not assessed")).toBe("as-key-eye as-eye-unknown");
  expect(all(wordMark("could not be measured"), m => has(m, "as-eye-unknown")).length).toBe(1);
  expect(all(wordMark("no checked eye outside"), m => has(m, "as-eye-inside")).length).toBe(1);
  const odd = { ...f, values: f.values.map((v, n) => n === 0 ? { ...v, word: "not assessed" as never } : v) }, oddSheet = figureMarks(reply, odd, 0);
  expect(all(oddSheet, m => has(m, "as-eye-inside") && m.attrs["data-eye"] === "0").length).toBe(0);
  expect(all(oddSheet, m => has(m, "as-eye-unknown") && m.attrs["data-eye"] === "0").length).toBe(3);
  expect(all(oddSheet, m => m.tag === "text").map(m => m.text)).toContain("not assessed");
});

const SENTINEL = "ZZ-SENTINEL-<script>alert(1)</script>\"'&-ZZ";
test("a name written by a person reaches the drawing as text only, through textContent", () => {
  const scene = demo();
  scene.name = SENTINEL;
  for (const i of scene.assets) i.label = SENTINEL + " " + i.id;
  for (const p of scene.people) p.label = SENTINEL + " " + p.id;
  const planted = createViewingCheck()(scene, catalog, { id: "assessment.check", args: {} });
  expect(Object.values(planted.labels).every(l => l.startsWith("ZZ-SENTINEL"))).toBe(true);
  const dirty = (s: string | undefined) => !!s && /SENTINEL|<script|alert\(/i.test(s);
  let asText = 0;
  for (const f of planted.findings) {
    const sheet = figureMarks(planted, f, worstEye(f));
    for (const m of all(sheet, () => true)) {
      for (const [name, value] of Object.entries(m.attrs)) { expect(dirty(name)).toBe(false); expect(dirty(value)).toBe(false); }
      expect(dirty(m.tag)).toBe(false);
      if (dirty(m.text)) { expect(m.tag).toBe("text"); asText++; }
    }
    // a document that takes nothing but elements, attributes and textContent: any other way in throws
    const seen: { attrs: string[]; texts: string[]; tags: string[] } = { attrs: [], texts: [], tags: [] };
    const fake = { createElementNS(ns: string, tag: string) {
      expect(ns).toBe("http://www.w3.org/2000/svg"); seen.tags.push(tag);
      const node: Record<string, unknown> = { setAttribute(name: string, value: string) { seen.attrs.push(name + "=" + value); }, append(...kids: unknown[]) { for (const k of kids) expect(typeof k).toBe("object"); } };
      Object.defineProperty(node, "textContent", { set(value: string) { seen.texts.push(value); } });
      for (const way of ["innerHTML", "outerHTML"]) Object.defineProperty(node, way, { set() { throw new Error(way + " used"); } });
      node.insertAdjacentHTML = () => { throw new Error("insertAdjacentHTML used"); };
      return node;
    } };
    renderMarks(sheet, fake as unknown as Pick<Document, "createElementNS">);
    expect(seen.attrs.some(dirty)).toBe(false); expect(seen.tags.some(dirty)).toBe(false);
    expect(seen.texts.some(dirty)).toBe(true);
    expect(seen.tags.every(t => /^[a-zA-Z]+$/.test(t))).toBe(true);
  }
  expect(asText).toBeGreaterThanOrEqual(planted.findings.length);
  expect(all(wordMark("outside"), () => true).some(m => m.text !== undefined)).toBe(false);
});
