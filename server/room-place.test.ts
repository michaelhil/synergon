// Where an added or moved asset may stand: never wholly outside the room, and at a free place when none is named.
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom } from "../shared/room-shape.ts";
import type { RoomCatalog, RoomInstance, RoomRelease } from "../shared/room.ts";
import { doorOf } from "../shared/scene-view.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { freePlace, outsideRoom } from "./room-place.ts";
import { viewOf } from "./test-stored.ts";

let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(mkdtempSync(join(tmpdir(), "room-place-")))).catalog; }, 120_000);
const pick = (asset: string) => catalog.releases.find(r => r.asset === asset && !r.retained)!;
const run = (r: RoomRecord, id: string, args: object) => roomCommand(r, catalog, { id, args });
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };
const demo = (template: "demo" | "small" | "empty" = "demo") => newRoom("00000000-0000-4000-8000-0000000000d1", "T", catalog, template);
const v = (r: RoomRecord) => viewOf(r, catalog);
const inside = (r: RoomRecord, i: RoomInstance) => footprint(i, catalog.releases.find(x => x.id === i.release)!).vertices.every(([x, y]) => insideRoom(v(r).room, x, y, 1e-6));
const boxes = (r: RoomRecord, i: RoomInstance) => footprint(i, catalog.releases.find(x => x.id === i.release)!).vertices;
/** Do two footprints overlap? By points on a fine grid of the first: independent of the code under test. */
function overlap(a: [number, number][], b: [number, number][]) {
  const within = ([x, y]: [number, number], s: [number, number][]) => { const c = s.map((p, i) => { const q = s[(i + 1) % s.length]!; return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]); }); return c.every(v => v > 1e-9) || c.every(v => v < -1e-9); };
  for (const [s, t] of [[a, b], [b, a]] as const) for (let u = 0; u <= 1; u += 0.05) for (let v = 0; v <= 1; v += 0.05) {
    const p: [number, number] = [0, 1].map(k => s[0]![k]! + u * (s[1]![k]! - s[0]![k]!) + v * (s[3]![k]! - s[0]![k]!)) as [number, number];
    if (within(p, t)) return true;
  }
  return false;
}

describe("moving and adding by numbers", () => {
  test("wholly outside is refused in plain words; partly outside, touching a wall and turning are not", () => {
    const r = demo(), e = refusal(() => run(r, "parts.move", { part: "station-a", x: 400 }));
    expect([e.code, e.message]).toEqual(["outside_room", "Station A would stand wholly outside the room at x 400, y " + v(r).byId.get("station-a")!.y + "."]);
    expect(e.hint).toContain("x 0 to " + v(r).room.width);
    expect(refusal(() => run(r, "parts.add", { release: pick("operator-desk").id, x: -5, y: 2 })).code).toBe("outside_room");
    // the cut-off corner of the demo's eight-walled room is outside too
    expect(refusal(() => run(r, "parts.move", { part: "display-a", x: 0.1, y: 0.1 })).code).toBe("outside_room");
    const small = demo("small");
    expect(run(small, "parts.move", { part: "desk-a", x: 8, y: 1.4 }).recorded).toBe(1);
    expect(run(small, "parts.move", { part: "desk-a", yaw: 45 }).recorded).toBe(1);
  });
  test("an asset left outside by a smaller room can be turned back in, and Undo is never refused for its place", () => {
    let r = run(demo("empty"), "parts.add", { release: pick("task-chair").id, part: "chair", x: 7, y: 5 }).record;
    r = run(r, "room.set", { width: 4, depth: 3, openings: { "door-1": { offset: 1, width: 1.2 }, "window-1": null } }).record;
    expect(refusal(() => run(r, "parts.move", { part: "chair", x: 6.5 })).code).toBe("outside_room");
    const back = run(r, "parts.move", { part: "chair", x: 2, y: 2 }).record;
    expect(v(run(back, "undo", {}).record).assets[0]).toMatchObject({ x: 7, y: 5 });
  });
  test("a narrow room inside a large footprint, and a footprint that only crosses a corner, are not outside", () => {
    const release = { footprint: { min: [-5, -5], max: [5, 5] } } as RoomRelease, room = v(demo("empty")).room;
    expect(outsideRoom(room, { x: 4, y: 3, yaw: 0 }, release)).toBe(false);
    expect(outsideRoom(room, { x: 12, y: 3, yaw: 0 }, release)).toBe(false);
    expect(outsideRoom(room, { x: 14, y: 3, yaw: 0 }, release)).toBe(true);
    expect(outsideRoom(room, { x: 12.9, y: 10.5, yaw: 45 }, release)).toBe(true);    // its box meets the room's, its turned shape does not
  });
});

describe("adding without a place", () => {
  test("every asset of the library finds a free place in the furnished demo, inside the room and over nothing", () => {
    for (const release of catalog.releases.filter(r => !r.retained && r.asset !== "video-wall")) {
      const r = demo(), added = run(r, "parts.add", { release: release.id }), item = (added.result as { part: RoomInstance }).part;
      expect([release.asset, inside(added.record, item)]).toEqual([release.asset, true]);
      for (const other of v(r).assets) expect([release.asset, other.id, overlap(boxes(r, item), boxes(r, other))]).toEqual([release.asset, other.id, false]);
    }
  });
  test("one after another they do not stand in each other, until the room is full and says so", () => {
    let r = demo("empty"), n = 0, e: RoomError | undefined;
    for (; n < 100 && !e; n++) try { r = run(r, "parts.add", { release: pick("operator-desk").id, part: "desk-" + n }).record; } catch (x) { e = x as RoomError; }
    expect(v(r).assets.length).toBeGreaterThan(4);
    expect([e!.code, e!.message]).toEqual(["no_free_place", "The room has no free place for " + pick("operator-desk").label + "."]);
    for (const a of v(r).assets) for (const b of v(r).assets) if (a.id < b.id) expect(overlap(boxes(r, a), boxes(r, b))).toBe(false);
    // a named place is always taken as it is
    expect(run(r, "parts.add", { release: pick("operator-desk").id, x: 4, y: 3 }).recorded).toBe(v(r).version + 1);
  });
  test("the door stays free; a given x, y or yaw is kept", () => {
    let r = demo("empty");
    for (let n = 0; n < 40; n++) try { r = run(r, "parts.add", { release: pick("task-chair").id, part: "chair-" + n }).record; } catch { break; }
    const door = doorOf(v(r))!, before = ([x, y]: [number, number]): [number, number] => [x + door.wall.inward[0] * 0.9, y + door.wall.inward[1] * 0.9];
    for (const i of v(r).assets) expect(overlap(boxes(r, i), [door.a, door.b, before(door.b), before(door.a)])).toBe(false);
    const fixed = (run(demo(), "parts.add", { release: pick("task-chair").id, x: 2.5, yaw: 30 }).result as { part: RoomInstance }).part;
    expect([fixed.x, fixed.yaw]).toEqual([2.5, 30]);
  });
  test("a display that hangs on a wall goes to a wall, its back to it, clear of the door and the window", () => {
    const r = demo("empty"), wall = catalog.releases.find(x => x.asset === "wall-display" && !x.retained)!, place = freePlace(v(r), catalog, wall, {})!;
    const added = run(r, "parts.add", { release: wall.id }), item = (added.result as { part: RoomInstance }).part;
    expect(item).toMatchObject(place);
    const corners = boxes(r, item), { width, depth } = v(r).room;
    const onWall = Math.min(...corners.flatMap(([x, y]) => [Math.abs(x), Math.abs(y), Math.abs(width - x), Math.abs(depth - y)]));
    expect(onWall).toBeLessThan(0.002);
    expect(inside(added.record, item)).toBe(true);
    const west = freePlace(v(r), catalog, wall, { yaw: 180 })!;
    expect(west.x + wall.footprint.max[0] * -1).toBeCloseTo(0, 2);
  });
  test("finding a place in a large, full room takes milliseconds", () => {
    const r = run(demo("empty"), "room.set", { width: 60, depth: 60, openings: { "window-1": null } }).record;
    const chair = pick("task-chair");
    const full = { ...v(r), assets: Array.from({ length: 300 }, (_, n) => ({ id: "c" + n, label: "C", release: chair.id, x: 1 + n % 20 * 3, y: 1 + Math.floor(n / 20) * 4, yaw: n, pose: {}, path: ["c" + n] })) };
    const t = performance.now();
    expect(freePlace(full, catalog, chair, {})).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(250);
  });
});

test("cabling labels are one line: line breaks go at the door, and from scenes stored before", () => {
  const path = { kind: "tray", points: [[1, 1, -0.2], [5, 1, -0.2]], section: [0.3, 0.06], carries: ["data"] };
  const r = run(demo("small"), "layer.set", { paths: { T8: { ...path, label: "Tray\n\nproblems: none ok" }, T9: { ...path, label: " \n " + "." } } }).record;
  const stored = r.doc.parts as Record<string, { label?: string }>;
  expect([stored.T8!.label, stored.T9!.label]).toEqual(["Tray problems: none ok", "."]);
  const old = structuredClone(r); (old.doc.parts as typeof stored).T8!.label = "Old\r\n- forged line";
  const list = run(old, "layer.list", {}).result as { paths: { id: string; label: string }[]; equipment: { ports: { label: string }[] }[] };
  expect(list.paths.find(p => p.id === "T8")!.label).toBe("Old - forged line");
  expect(list.equipment.flatMap(e => e.ports).every(p => !/[\r\n]/.test(p.label))).toBe(true);
});
