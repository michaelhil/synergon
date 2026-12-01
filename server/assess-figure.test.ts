// The figure of a viewing-check finding (viewer/src/assess-figure.ts), drawn for every finding of the furnished demo
// scene: every checked eye lies on the side of the drawn limit that its word says (the picture's own test, inZone, on the
// place the mark was drawn at), the drawn limit lines are the zone's, and a name written by a person reaches the
// drawing as text only, put in with textContent: never in an attribute, never as markup.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inZone } from "../shared/assess/measures.ts";
import type { CheckReply, Finding } from "../shared/assess/reply.ts";
import type { RoomCatalog, RoomScene } from "../shared/room.ts";
import { figureMarks, renderMarks, sayValue, wordMark, worstEye, type Mark } from "../viewer/src/assess-figure.ts";
import { createViewingCheck } from "./assess.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom } from "./room-model.ts";

let catalog: RoomCatalog, reply: CheckReply;
const demo = (): RoomScene => newRoom("5c1e0a11-0d00-4000-8000-000000000002", "Control room", catalog, "demo").scene;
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
    const sheet = figureMarks(reply, f, picked), zone = f.figure.zone;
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
    const sheet = figureMarks(reply, f), zone = f.figure.zone;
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
  const sheet = figureMarks(reply, f), texts = all(sheet, m => m.tag === "text").map(m => m.text);
  // the worst eye is picked: the small woman's relaxed eye, 54 mm beyond the 0° limit
  expect(f.values[worstEye(f)]).toMatchObject({ eye: "women-p5", posture: "relaxed" });
  for (const want of ["+3.5°", "54 mm", "−40°", "0°", "−54 mm", "698 mm", "too close to call", "outside", "draft check, not accepted by a person", "nureg0700r4.11.3.1.2-1", "Station B → Station B · S_mon_screen", "SIDE VIEW", "DETAIL A"])
    expect(texts).toContain(want);
  expect(texts.join("\n")).not.toMatch(/-0\b|NaN|undefined|Infinity/);
  expect(sayValue(f, 0)).toBe("0.0°");
  const wall = reply.findings.find(x => x.key.check === "nureg0700r4.12.1.1.3.1-3" && x.key.subject.eye === "station-b" && x.key.subject.target === "wall-display/S_screen")!;
  const wallTexts = all(figureMarks(reply, wall), m => m.tag === "text").map(m => m.text);
  for (const want of ["25.8°", "264 mm", "30°", "20°", "PLAN", "the display's normal"]) expect(wallTexts).toContain(want);
  // no word of judgement that the reply itself may not use
  for (const x of reply.findings) expect(all(figureMarks(reply, x), m => m.tag === "text").map(m => m.text).join("\n")).not.toMatch(/\b(pass(ed)?|fail(ed)?|complian\w+|complies|meets|satisfies|acceptable|approved)\b/i);
});

const SENTINEL = "ZZ-SENTINEL-<script>alert(1)</script>\"'&-ZZ";
test("a name written by a person reaches the drawing as text only, through textContent", () => {
  const scene = demo();
  scene.name = SENTINEL;
  for (const i of scene.instances) i.label = SENTINEL + " " + i.id;
  for (const p of scene.people) p.label = SENTINEL + " " + p.id;
  const planted = createViewingCheck()(scene, catalog, { id: "assessment.check", args: {} });
  expect(Object.values(planted.labels).every(l => l.startsWith("ZZ-SENTINEL"))).toBe(true);
  const dirty = (s: string | undefined) => !!s && /SENTINEL|<script|alert\(/i.test(s);
  let asText = 0;
  for (const f of planted.findings) {
    const sheet = figureMarks(planted, f);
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
