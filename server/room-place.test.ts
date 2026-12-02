// Where an added or moved asset may stand: never wholly outside the room, and at a free place when none is named.
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom } from "../shared/room-shape.ts";
import type { RoomCatalog, RoomInstance, RoomRelease } from "../shared/room.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { freePlace, outsideRoom } from "./room-place.ts";

let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(mkdtempSync(join(tmpdir(), "room-place-")))).catalog; }, 120_000);
const pick = (asset: string) => catalog.releases.find(r => r.asset === asset && !r.retained)!;
const run = (r: RoomRecord, id: string, args: object) => roomCommand(r, catalog, { id, args });
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };
const demo = (template: "demo" | "small" | "empty" = "demo") => newRoom("00000000-0000-4000-8000-0000000000d1", "T", catalog, template);
const inside = (r: RoomRecord, i: RoomInstance) => footprint(i, catalog.releases.find(x => x.id === i.release)!).vertices.every(([x, y]) => insideRoom(r.scene.room, x, y, 1e-6));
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
    const r = demo(), e = refusal(() => run(r, "instances.move", { instance: "station-a", x: 400 }));
    expect([e.code, e.message]).toEqual(["outside_room", "Station A would stand wholly outside the room at x 400, y " + r.scene.instances.find(i => i.id === "station-a")!.y + "."]);
    expect(e.hint).toContain("x 0 to " + r.scene.room.width);
    expect(refusal(() => run(r, "instances.add", { release: pick("operator-desk").id, x: -5, y: 2 })).code).toBe("outside_room");
    // the cut-off corner of the demo's eight-walled room is outside too
    expect(refusal(() => run(r, "instances.move", { instance: "display-a", x: 0.1, y: 0.1 })).code).toBe("outside_room");
    const small = demo("small");
    expect(run(small, "instances.move", { instance: "desk-a", x: 8, y: 1.4 }).recorded).toBe(1);
    expect(run(small, "instances.move", { instance: "desk-a", yaw: 45 }).recorded).toBe(1);
  });
  test("an asset left outside by a smaller room can be turned back in, and Undo is never refused for its place", () => {
    let r = run(demo("empty"), "instances.add", { release: pick("task-chair").id, instance: "chair", x: 7, y: 5 }).record;
    r = run(r, "room.set", { width: 4, depth: 3, door: { offset: 1, width: 1.2 }, window: null }).record;
    expect(refusal(() => run(r, "instances.move", { instance: "chair", x: 6.5 })).code).toBe("outside_room");
    const back = run(r, "instances.move", { instance: "chair", x: 2, y: 2 }).record;
    expect(run(back, "undo", {}).record.scene.instances[0]).toMatchObject({ x: 7, y: 5 });
  });
  test("a narrow room inside a large footprint, and a footprint that only crosses a corner, are not outside", () => {
    const release = { footprint: { min: [-5, -5], max: [5, 5] } } as RoomRelease, room = demo("empty").scene.room;
    expect(outsideRoom(room, { x: 4, y: 3, yaw: 0 }, release)).toBe(false);
    expect(outsideRoom(room, { x: 12, y: 3, yaw: 0 }, release)).toBe(false);
    expect(outsideRoom(room, { x: 14, y: 3, yaw: 0 }, release)).toBe(true);
    expect(outsideRoom(room, { x: 12.9, y: 10.5, yaw: 45 }, release)).toBe(true);    // its box meets the room's, its turned shape does not
  });
});

describe("adding without a place", () => {
  test("every asset of the library finds a free place in the furnished demo, inside the room and over nothing", () => {
    for (const release of catalog.releases.filter(r => !r.retained && r.asset !== "video-wall")) {
      const r = demo(), added = run(r, "instances.add", { release: release.id }), item = (added.result as { instance: RoomInstance }).instance;
      expect([release.asset, inside(added.record, item)]).toEqual([release.asset, true]);
      for (const other of r.scene.instances) expect([release.asset, other.id, overlap(boxes(r, item), boxes(r, other))]).toEqual([release.asset, other.id, false]);
    }
  });
  test("one after another they do not stand in each other, until the room is full and says so", () => {
    let r = demo("empty"), n = 0, e: RoomError | undefined;
    for (; n < 100 && !e; n++) try { r = run(r, "instances.add", { release: pick("operator-desk").id, instance: "desk-" + n }).record; } catch (x) { e = x as RoomError; }
    expect(r.scene.instances.length).toBeGreaterThan(4);
    expect([e!.code, e!.message]).toEqual(["no_free_place", "The room has no free place for " + pick("operator-desk").label + "."]);
    for (const a of r.scene.instances) for (const b of r.scene.instances) if (a.id < b.id) expect(overlap(boxes(r, a), boxes(r, b))).toBe(false);
    // a named place is always taken as it is
    expect(run(r, "instances.add", { release: pick("operator-desk").id, x: 4, y: 3 }).recorded).toBe(r.scene.version + 1);
  });
  test("the door stays free; a given x, y or yaw is kept", () => {
    let r = demo("empty");
    for (let n = 0; n < 40; n++) try { r = run(r, "instances.add", { release: pick("task-chair").id, instance: "chair-" + n }).record; } catch { break; }
    const door = r.scene.room.door;
    for (const i of r.scene.instances) expect(overlap(boxes(r, i), [[door.offset, 0], [door.offset + door.width, 0], [door.offset + door.width, 0.9], [door.offset, 0.9]])).toBe(false);
    const fixed = (run(demo(), "instances.add", { release: pick("task-chair").id, x: 2.5, yaw: 30 }).result as { instance: RoomInstance }).instance;
    expect([fixed.x, fixed.yaw]).toEqual([2.5, 30]);
  });
  test("a display that hangs on a wall goes to a wall, its back to it, clear of the door and the window", () => {
    const r = demo("empty"), wall = catalog.releases.find(x => x.asset === "wall-display" && !x.retained)!, place = freePlace(r.scene, catalog, wall, {})!;
    const added = run(r, "instances.add", { release: wall.id }), item = (added.result as { instance: RoomInstance }).instance;
    expect(item).toMatchObject(place);
    const corners = boxes(r, item), { width, depth } = r.scene.room;
    const onWall = Math.min(...corners.flatMap(([x, y]) => [Math.abs(x), Math.abs(y), Math.abs(width - x), Math.abs(depth - y)]));
    expect(onWall).toBeLessThan(0.002);
    expect(inside(added.record, item)).toBe(true);
    const west = freePlace(r.scene, catalog, wall, { yaw: 180 })!;
    expect(west.x + wall.footprint.max[0] * -1).toBeCloseTo(0, 2);
  });
  test("finding a place in a large, full room takes milliseconds", () => {
    let r = run(demo("empty"), "room.set", { width: 60, depth: 60, window: null }).record;
    const chair = pick("task-chair");
    r = { ...r, scene: { ...r.scene, instances: Array.from({ length: 300 }, (_, n) => ({ id: "c" + n, label: "C", release: chair.id, x: 1 + n % 20 * 3, y: 1 + Math.floor(n / 20) * 4, yaw: n, pose: {} })) } };
    const t = performance.now();
    expect(freePlace(r.scene, catalog, chair, {})).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(250);
  });
});

test("cabling labels are one line: line breaks go at the door, and from scenes stored before", () => {
  const path = { kind: "tray", points: [[1, 1, -0.2], [5, 1, -0.2]], section: [0.3, 0.06], carries: ["data"] };
  const r = run(demo("small"), "layer.set", { paths: { T8: { ...path, label: "Tray\n\nproblems: none ok" }, T9: { ...path, label: " \n " + "." } } }).record;
  const stored = r.scene.layers!.cabling as { paths: Record<string, { label?: string }> };
  expect([stored.paths.T8!.label, stored.paths.T9!.label]).toEqual(["Tray problems: none ok", "."]);
  const old = structuredClone(r); (old.scene.layers!.cabling as typeof stored).paths.T8!.label = "Old\r\n- forged line";
  const list = run(old, "layer.list", {}).result as { paths: { id: string; label: string }[]; equipment: { ports: { label: string }[] }[] };
  expect(list.paths.find(p => p.id === "T8")!.label).toBe("Old - forged line");
  expect(list.equipment.flatMap(e => e.ports).every(p => !/[\r\n]/.test(p.label))).toBe(true);
});
