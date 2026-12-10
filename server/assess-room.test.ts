// The viewing check drawn in the room (viewer/src/assess-room.ts), for every finding of the furnished demo scene: the
// 3D zone places every checked eye, at its room position, on the side of the limit (and of the preferred band) that its
// word says; every limit and preferred line that is drawn lies on the zone's boundary; the arc's angle, computed from
// the two witness points, is the value; the labels carry the reply's numbers; the summary's eyes are the reply's. The
// picture cannot disagree with the number.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ASSESS } from "../shared/assess/params.ts";
import { zone } from "../shared/assess/measures.ts";
import type { CheckReply, Finding } from "../shared/assess/reply.ts";
import type { RoomCatalog } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { eyeName, sayValue, worstEye, zoneEdges } from "../viewer/src/assess-geometry.ts";
import { arc3, inZone3, placeIn, roomShapes, sayLimit, sayMeasured, stamp, summaryEyes, zone3 } from "../viewer/src/assess-room.ts";
import { CENTRE_PATCH } from "../viewer/src/room-assess-3d.ts";
import { createViewingCheck } from "./assess.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";

let catalog: RoomCatalog, reply: CheckReply;
/** The demo's view: a new scene each time, so a test may change it in place. */
const demo = (): SceneView => viewOf(newRoom("5c1e0a11-0d00-4000-8000-000000000002", "Control room", catalog, "small"), catalog);
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-assess-room-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  rmSync(dir, { recursive: true, force: true });
  reply = createViewingCheck()(demo(), catalog, { id: "assessment.check", args: {} });
}, 120_000);
const DEG = Math.PI / 180;

test("the demo's findings in the room: the 3D zone places every checked eye as its word says", () => {
  expect(reply.findings.length).toBe(14);
  let eyes = 0;
  const shapes = new Set<string>();
  for (const f of reply.findings) for (const v of f.values) {
    const zone = zone3(f, v);
    shapes.add(f.measure + " " + zone.shape);
    // the eye's room position, in the shape built for the room: inside the limit exactly when the word is not "outside"
    expect(inZone3(zone, "limit", v.at)).toBe(v.nominal !== "outside");
    if (f.preferred) expect(inZone3(zone, "preferred", v.at)).toBe(v.nominal === "preferred");
    else expect(inZone3(zone, "preferred", v.at)).toBe(false);
    // and by the shape's own measure the eye stands where the value says, to the reply's rounding
    const place = placeIn(zone, v.at), shown = f.measure === "elevation" ? 0 - v.value : f.measure === "normal-angle" ? Math.abs(place) === place ? v.value : -v.value
      : f.unit === "ratio" ? v.value * Math.max(...f.target.sizeMm!) / 1000 : v.value;
    const step = f.unit === "deg" ? ASSESS.rounding.angle : f.unit === "m" ? ASSESS.rounding.length / 1000 : ASSESS.rounding.ratio * Math.max(...f.target.sizeMm!) / 1000;
    expect(Math.abs(place - shown)).toBeLessThanOrEqual(step / 2 + 1e-6);
    eyes++;
  }
  expect(eyes).toBe(14 * 5);
  expect([...shapes].sort()).toEqual(["distance shell", "distance-ratio shell", "elevation cones", "normal-angle wedge", "plan-angle wedge"]);
});

test("the demo's findings in the room: what is drawn as a limit lies on the zone's boundary", () => {
  for (const f of reply.findings) for (const picked of [worstEye(f), 0, f.values.length - 1]) {
    const s = roomShapes(f, picked, reply), zone = s.zone, edges = zoneEdges(f);
    expect(s.target).toEqual(f.values[picked]!.to);
    const ends = (band: "limit" | "preferred"): number[] => ((zone[band] ?? []) as (number | null)[]).filter((x): x is number => x !== null);
    const onAnEnd = (band: "limit" | "preferred", p: [number, number, number], apex: number[]) => {
      // the apex itself belongs to every edge of a cone or a wedge
      if (zone.shape !== "shell" && Math.hypot(p[0] - apex[0]!, p[1] - apex[1]!, zone.shape === "cones" ? p[2] - apex[2]! : 0) < 1e-9) return true;
      const x = placeIn(zone, p);
      return ends(band).some(e => Math.abs(x - e) < 1e-6);
    };
    const apex = zone.shape === "shell" ? zone.centre : zone.apex;
    // every line drawn for a band, and every point of the one light surface, is on an end of that band
    const banded = s.lines.filter(l => l.band);
    expect(banded.length).toBeGreaterThan(0);
    for (const l of banded) for (const p of l.points) expect(onAnEnd(l.band!, p, apex)).toBe(true);
    // a cone's or a sphere's surface is the limit itself; a wedge's is the zone cut level at the picked eye's height:
    // every point of it within the limit, and (off the apex) at that height
    for (const surface of s.surfaces) for (let k = 0; k < surface.positions.length; k += 3) {
      const p = surface.positions.slice(k, k + 3) as [number, number, number];
      if (zone.shape !== "wedge") expect(onAnEnd("limit", p, apex)).toBe(true);
      else { expect(p[2]).toBe(f.values[picked]!.at[2]); expect(onAnEnd("limit", p, apex) || inZone3(zone, "limit", p)).toBe(true); }
    }
    expect(s.surfaces.length).toBe(zone.shape === "wedge" ? 1 : edges.filter(e => e.band === "limit").length);
    // each end of each band has its line in the plane of the check, and its label says the band's end
    for (const band of ["limit", "preferred"] as const) {
      const own = edges.filter(e => e.band === band);
      expect(s.lines.filter(l => l.style === band).length).toBe(own.length);
      expect(s.labels.filter(l => l.role === band).map(l => l.text)).toEqual(own.map(e => e.says));
    }
    // the eyes: every value, at its witness; one is picked; the sight line runs from it to the target point
    expect(s.eyes.map(e => e.room)).toEqual(f.values.map(v => v.at));
    expect(s.eyes.filter(e => e.picked).map(e => e.index)).toEqual([picked]);
    expect(s.lines.filter(l => l.style === "sight" || l.style === "thin").map(l => l.points)).toContainEqual([f.values[picked]!.at, f.values[picked]!.to]);
    // how a camera frames it: the eyes, the target and the labels are to be seen; the seat's and the target's objects hold it
    expect(s.frame.see.length).toBe(f.values.length + 1 + s.labels.length);
    expect(s.frame.own).toEqual([f.key.subject.eye, f.key.subject.target.split("/")[0]!]);
    expect(s.frame.from).toBe(zone.shape === "cones" ? "side" : zone.shape === "shell" ? "behind" : "above");
    expect(s.frame.standing).toBe(ASSESS.view.standing_half_width);
    // the box holds everything drawn
    for (const p of [...s.lines.flatMap(l => l.points), ...s.eyes.map(e => e.room)]) for (const k of [0, 1, 2])
      expect(p[k]! >= s.box[0][k]! - 1e-9 && p[k]! <= s.box[1][k]! + 1e-9).toBe(true);
    for (const l of s.lines) for (const p of l.points) expect(p.every(Number.isFinite)).toBe(true);
  }
});

test("the demo's findings in the room: the arc's angle is the value", () => {
  let arcs = 0;
  for (const f of reply.findings) for (const [n, v] of f.values.entries()) {
    const arc = arc3(f, n);
    if (f.unit !== "deg") { expect(arc).toBeNull(); continue; }
    expect(arc).not.toBeNull();
    const a = arc!;
    // the angle between the two directions that are drawn, from their own coordinates
    for (const d of [a.from, a.to]) expect(Math.abs(Math.hypot(...d) - 1)).toBeLessThan(1e-9);
    const between = Math.acos(Math.max(-1, Math.min(1, a.from[0] * a.to[0] + a.from[1] * a.to[1] + a.from[2] * a.to[2]))) / DEG;
    expect(Math.abs(between - Math.abs(v.value))).toBeLessThanOrEqual(ASSESS.rounding.angle / 2 + 1e-6);
    expect(Math.abs(a.deg - v.value)).toBeLessThanOrEqual(ASSESS.rounding.angle / 2 + 1e-6);
    // where it is taken: at the eye for an angle from the eye's own reference, at the display for one from its normal
    expect(a.at).toBe(f.reference.from as "eye" | "target");
    if (a.at === "eye") expect(a.centre).toEqual(v.at);
    else expect([a.centre[0], a.centre[1], a.centre[2]]).toEqual([v.to[0], v.to[1], v.at[2]]);
    // the reference is the reply's own direction; the measured line runs between the two witness points
    if (f.reference.direction) expect(Math.hypot(...a.from.map((x, k) => x - f.reference.direction![k]!))).toBeLessThan(2e-3);
    // the arc that is drawn joins the two directions about the centre
    const s = roomShapes(f, n, reply), curve = s.lines.filter(l => l.style === "thin").map(l => l.points).find(p => {
      const r = Math.hypot(...p[0]!.map((x, k) => x - a.centre[k]!));
      return r > 0.05 && p.every(q => Math.abs(Math.hypot(...q.map((x, k) => x - a.centre[k]!)) - r) < 1e-9) && Math.hypot(...p[0]!.map((x, k) => (x - a.centre[k]!) / r - a.from[k]!)) < 1e-9;
    });
    expect(curve).toBeDefined();
    const last = curve!.at(-1)!, r = Math.hypot(...last.map((x, k) => x - a.centre[k]!));
    expect(Math.hypot(...last.map((x, k) => (x - a.centre[k]!) / r - a.to[k]!))).toBeLessThan(1e-9);
    expect(s.labels.find(l => l.role === "value")!.text.startsWith(sayValue(f, v.value) + " · limit ")).toBe(true);
    arcs++;
  }
  expect(arcs).toBe(8 * 5);
});

test("the demo's findings in the room: the labels are the reply's numbers, the summary's eyes the reply's eyes", () => {
  const find = (check: string, seat: string, target: string) => reply.findings.find(f => f.key.check === check && f.key.subject.eye === seat && f.key.subject.target === target)!;
  const vertical = find("nureg0700r4.11.3.1.2-1", "station-b", "station-b/S_mon_screen");
  expect(sayLimit(vertical)).toBe("−40° to 0°");
  const worst = (f: Finding) => sayMeasured(f, worstEye(f));
  expect(worst(vertical)).toBe("+3.5° · limit −40° to 0°");
  expect(worst(find("nureg0700r4.12.1.1.3.1-3", "station-b", "wall-display/S_screen"))).toBe("25.8° · limit at most 30°");
  expect(worst(find("nureg0700r4.11.3.1.2-3", "station-b", "station-b/S_mon_screen"))).toBe("849 mm · limit at least 500 mm");
  expect(worst(find("nureg0700r4.12.1.1.3.1-2", "station-b", "wall-display/S_screen"))).toBe("2866 mm (1.76 ×) · limit at least 816 mm (0.5 ×)");
  // an end of a band is written by one function, for the plate and for the zone's own lines: a signed angle carries its plus
  const level = find("nureg0700r4.11.3.1.2-2", "station-b", "station-b/S_mon_screen");
  expect(worst(level)).toBe("0.0° · limit −35° to +35°");
  expect(zoneEdges(level).filter(e => e.band === "limit").map(e => e.says)).toEqual(["−35°", "+35°"]);
  // the limit is the reply's own (its "Limit: …" line), with a true minus and the plus of a signed end
  for (const f of reply.findings.filter(x => !x.far && x.unit !== "ratio")) {
    const line = reply.text.split("\n").slice(f.lines[0], f.lines[0] + f.lines[1]).find(l => l.startsWith("Limit: "))!;
    expect(line.replace(/-/g, "−").startsWith("Limit: " + sayLimit(f).replace(/\+/g, ""))).toBe(true);
  }
  // no word of judgement that the reply itself may not use, and nothing that is not a number or a fixed phrase
  const texts = reply.findings.flatMap(f => [...roomShapes(f, worstEye(f), reply).labels.map(l => l.text), ...roomShapes(f, worstEye(f), reply).eyes.map(e => e.says)]).concat(summaryEyes(reply).map(e => e.says), stamp(reply));
  // an eye's mark names the person seated in the scene as the reply's sentences do: by the server's handle, never by its id
  expect(texts.filter(t => t.startsWith("placed person 1 · ")).length).toBe(8); expect(texts.filter(t => t.startsWith("placed person 2 · ")).length).toBe(8);
  expect(texts.some(t => t.includes("placed:") || t.includes("operator-"))).toBe(false);
  expect(texts.join("\n")).not.toMatch(/\b(pass(ed)?|fail(ed)?|complian\w+|complies|meets|satisfies|acceptable|approved)\b|-0\b|NaN|undefined|Infinity/i);
  expect(stamp(reply)).toBe("Viewing check, model only · draft checks · scene version " + reply.sceneVersion);
  // the summary: every checked eye of every seat once, at the reply's place, with the worst word it has in any finding
  // of its seat: outside, too close to call, or neither. Three states, as the reply has them, and named so
  const eyes = summaryEyes(reply);
  expect(eyes.length).toBe(reply.seats.reduce((n, s) => n + s.eyes.length, 0));
  expect(new Set(eyes.map(e => e.room.join())).size).toBe(eyes.length);
  expect(new Set(eyes.map(e => e.room.join()))).toEqual(new Set(reply.seats.flatMap(s => s.eyes.map(e => e.at.join()))));
  for (const e of eyes) {
    const words = reply.findings.filter(f => f.key.subject.eye === e.seat).flatMap(f => f.values.filter(v => v.eye === e.eye && v.posture === e.posture).map(v => v.word));
    expect(e.word).toBe(words.includes("outside") ? "outside" : words.includes("too close to call") ? "too close to call" : null);
    const opened = reply.findings[e.finding]!, value = opened.values[e.index]!;
    expect(opened.key.subject.eye).toBe(e.seat);
    expect([value.eye, value.posture]).toEqual([e.eye, e.posture]);
    if (e.word) expect(value.word).toBe(e.word);
  }
  const said = (word: string | null) => eyes.filter(e => e.word === word).map(e => e.seat + ": " + e.says);
  expect(said("outside")).toEqual(["station-a: women-p5 relaxed · outside in 1 of 7 checks", "station-b: women-p5 relaxed · outside in 1 of 7 checks"]);
  expect(said("too close to call")).toEqual(["station-a: women-p5 upright · too close to call in 1 of 7 checks", "station-b: women-p5 upright · too close to call in 1 of 7 checks", "station-b: placed person 2 · too close to call in 1 of 7 checks"]);
  expect(said(null).length).toBe(5);
  expect(said(null).every(t => t.endsWith(" · no check outside or too close to call"))).toBe(true);
  // in drawing order: the worst last
  expect(eyes.map(e => e.word)).toEqual([null, null, null, null, null, "too close to call", "too close to call", "too close to call", "outside", "outside"]);
});

test("bands the demo does not have: both ends of a ratio, an upper end alone, an eye outside with no distance to give", () => {
  const ratio = reply.findings.find(f => f.measure === "distance-ratio")!, larger = Math.max(...ratio.target.sizeMm!) / 1000;
  const both = { ...ratio, limit: { min: 0.5, max: 4 }, figure: { ...ratio.figure, zone: zone("distance-ratio", { limit: { min: 0.5, max: 4 } }, larger) } };
  const [near, far] = zoneEdges(both);
  // each arc says its own end of the band (the upper one was labelled with the lower ratio)
  expect([near!.says, far!.says]).toEqual([Math.round(larger * 500) + " mm (0.5 ×)", Math.round(larger * 4000) + " mm (4 ×)"]);
  expect(sayLimit(both)).toBe(near!.says + " to " + far!.says);
  // a distance with an upper end only is "at most" (it read "at least")
  const distance = reply.findings.find(f => f.measure === "distance")!;
  const upper = { ...distance, limit: { min: 0, max: 2 }, figure: { ...distance.figure, zone: zone("distance", { limit: { min: 0, max: 2 } }) } };
  expect(sayLimit(upper)).toBe("at most 2000 mm");
  expect(sayLimit(distance)).toBe("at least 500 mm");
  // both shells are drawn, each on its own radius
  const shells = roomShapes(both, 0, reply);
  expect(shells.surfaces.length).toBe(2);
  expect(shells.labels.filter(l => l.role === "limit").map(l => l.text)).toEqual([near!.says, far!.says]);
  // the eye a finding opens on: one that is outside with no distance to give is beyond an eye that is inside
  const values = distance.values.map((v, n) => n === 3 ? { ...v, nominal: "outside" as const, word: "outside" as const, marginMm: null } : v);
  expect(distance.values[3]!.marginMm).not.toBeNull();
  expect(worstEye({ values })).toBe(3);
  expect(worstEye({ values: values.map((v, n) => n === 3 ? { ...v, nominal: "inside" as const } : v) })).not.toBe(3);
});

test("an eye of the person seated in the scene is named by the reply's handle, looked up by its id", () => {
  expect(eyeName("women-p5", reply)).toBe("women-p5");
  expect(eyeName("placed:operator-b", reply)).toBe("placed person 2");
  // whatever the handle's words are
  const other = { seats: reply.seats, handles: Object.fromEntries(Object.entries(reply.handles).map(([handle, id]) => [handle.replace("placed person", "Sitzende"), id])) };
  expect(eyeName("placed:operator-b", other)).toBe("Sitzende 2");
  // an instance that carries the person's id: the person's handle is still the one taken
  const same = { seats: reply.seats.map(s => s.seat === "station-b" ? { ...s, seat: "operator-b" } : s), handles: Object.fromEntries(Object.entries(reply.handles).map(([handle, id]) => [handle, id === "station-b" ? "operator-b" : id])) };
  expect(Object.entries(same.handles).filter(([, id]) => id === "operator-b").length).toBe(2);
  expect(eyeName("placed:operator-b", same)).toBe("placed person 2");
});

test("the long dash, dot of a reference axis: three's fat-line shader has each replaced piece exactly once", () => {
  const shader = readFileSync(join(import.meta.dir, "..", "node_modules", "three", "examples", "jsm", "lines", "LineMaterial.js"), "utf8");
  expect(CENTRE_PATCH.length).toBe(2);
  for (const [find, put] of CENTRE_PATCH) {
    expect(shader.split(find).length - 1).toBe(1);
    expect(put).toContain("dotSize");
  }
});

test("a name written by a person is in no label of the room's drawing", () => {
  const scene = demo(), SENTINEL = "ZZ-SENTINEL-<script>alert(1)</script>\"'&-ZZ";
  scene.name = SENTINEL;
  for (const i of scene.assets) i.label = SENTINEL + " " + i.id;
  for (const p of scene.people) p.label = SENTINEL + " " + p.id;
  const planted = createViewingCheck()(scene, catalog, { id: "assessment.check", args: {} });
  expect(Object.values(planted.labels).every(l => l.startsWith("ZZ-SENTINEL"))).toBe(true);
  const texts = planted.findings.flatMap(f => [...roomShapes(f, worstEye(f), planted).labels.map(l => l.text), ...roomShapes(f, worstEye(f), planted).eyes.map(e => e.says)]).concat(summaryEyes(planted).map(e => e.says), stamp(planted));
  expect(texts.length).toBeGreaterThan(100);
  expect(texts.some(t => /SENTINEL|<script|alert\(/i.test(t))).toBe(false);
});
