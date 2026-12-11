// The cabling layer's commands on the real library: the furnished demo's cabling, layer.list, layer.connect, layer.set,
// undo, cables waiting for a removed asset, refusals, MCP tools, transfer and the lenient read.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { cablingView, newRoom, parseRoom, storedRecord, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { viewOf } from "./test-stored.ts";
import { packageScene } from "./project-package.ts";
import { roomToolList } from "../shared/room-commands.ts";
import type { RoomCatalog } from "../shared/room.ts";
import type { TrayPart } from "../shared/scene.ts";

// a build folder inside a folder of the test's own: the library keeps earlier editions in library-archive/ beside the build folder,
// which was the Mac's temp folder itself here, shared by every checkout (56 editions, 845 MB on 2026-12-02; T-01)
const dir = mkdtempSync(join(tmpdir(), "room-cabling-"));
let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const demo = () => newRoom("00000000-0000-4000-8000-0000000000c1", "Demo", catalog, "small");
function run(record: RoomRecord, id: string, args: object = {}) {
  const r = roomCommand(record, catalog, { id, args });
  return { record: r.record, result: r.result as any, recorded: r.recorded };
}
const refused = (record: RoomRecord, id: string, args: object) => { try { roomCommand(record, catalog, { id, args }); } catch (e) { if (e instanceof RoomError) return e.code; throw e; } return "accepted"; };
const W011 = { a: { part: "equipment-rack", port: "D_port_video#1" }, b: { part: "display-a", port: "D_port_video" } };

describe("the furnished demo's cabling", () => {
  test("a raised floor, two trays, equipment, 24 planned cables and one deliberate problem", () => {
    const list = run(demo(), "layer.list").result;
    expect(list.raised_floor).toEqual({ void: 0.3 });
    expect(list.trays.map((p: any) => [p.id, p.carries])).toEqual([["T1", ["data", "video"]], ["T2", ["power"]]]);
    expect(list.connections).toHaveLength(24);
    expect(list.problems.map((p: any) => p.code + " " + p.subject)).toEqual(["too_long W011"]);
    expect(list.problems[0].hint).toContain("HDBaseT");
    for (const p of list.trays) expect(p.fill).toBeLessThan(p.limit);
    // every device's power and data reach the board and the rack through a floor box
    for (const device of ["station-a", "station-b", "desk-a", "display-a", "wall-display"])
      expect(list.connections.some((c: any) => c.b.part === device && c.system === "power")).toBe(true);
    expect(list.equipment.map((e: any) => e.release.split("@")[0]).sort()).toEqual(["distribution-board", "equipment-rack", "floor-box"]);
    expect(list.cableTypes.find((t: any) => t.carrier === "data-fixed")).toMatchObject({ system: "data", install: "fixed", max_m: 90 });
  });
  test("layer.list {part} narrows to that asset", () => {
    const one = run(demo(), "layer.list", { part: "Station A" }).result;
    expect(new Set(one.ports.map((p: any) => p.part))).toEqual(new Set(["station-a"]));
    expect(one.connections.every((c: any) => c.a.part === "station-a" || c.b.part === "station-a")).toBe(true);
    expect(one.problems).toEqual([]);
  });
});

describe("editing", () => {
  test("layer.set fixes the too-long cord with HDBaseT in one undoable edit; undo brings it back", () => {
    const start = demo();
    const fixed = run(start, "layer.set", { connections: { W011: { ...W011, carrier: "video-hdbaset" } } });
    expect(fixed.recorded).toBe(start.doc.version + 1);
    expect(fixed.result.cabling.problems).toEqual([]);
    const row = run(fixed.record, "layer.list").result.connections.find((c: any) => c.id === "W011");
    expect(row).toMatchObject({ carrier: "video-hdbaset", install: "fixed", via: ["T1"], under: true });
    expect(fixed.record.history.at(-1)!.key).toBe("layer/cabling");
    const undone = run(fixed.record, "undo", {});
    expect(viewOf(undone.record, catalog).connections.W011!.carrier).toBe("video-hdmi");
  });
  test("layer.connect plans an asset's unconnected ports and numbers new cables after the highest", () => {
    let r = demo();
    const ids = run(r, "layer.list", { part: "station-a" }).result.connections.filter((c: any) => c.install === "cord").map((c: any) => c.id);
    r = run(r, "layer.set", { connections: Object.fromEntries(ids.map((id: string) => [id, null])) }).record;
    const planned = run(r, "layer.connect", { from: "station-a" });
    expect(planned.result.connected.map((c: any) => [c.id, c.a.part, c.carrier])).toEqual([["W025", "floor-box-2", "power-cord"], ["W026", "floor-box-2", "data-cord"]]);
    expect(planned.result.skipped).toEqual([]);
    // nothing left: planning again connects nothing
    expect(run(planned.record, "layer.connect", { from: "station-a" }).result.connected).toEqual([]);
  });
  test("one cable between named ports; a port's label or id finds a free socket", () => {
    let r = demo();
    r = run(r, "layer.set", { connections: { W011: null } }).record;
    const one = run(r, "layer.connect", { from: { part: "equipment-rack", port: "D_port_video" }, to: { part: "Freestanding display", port: "D_port_video" }, carrier: "video-hdbaset" });
    expect(one.result.connected).toHaveLength(1);
    expect(one.result.connected[0]).toMatchObject({ id: "W025", carrier: "video-hdbaset", a: { part: "equipment-rack" }, b: { part: "display-a", port: "D_port_video" } });
    expect(one.result.connected[0].a.port).toMatch(/^D_port_video#[1-4]$/);
  });
  test("layer.set writes the tree: a tray kept in its place, a new one at the end of the root, the raised floor on the room; undo puts back all three", () => {
    const start = demo(), ids = Object.keys(start.doc.parts), at = (r: RoomRecord, id: string) => Object.keys(r.doc.parts).indexOf(id);
    const { kind: _, ...t1 } = start.doc.parts.T1 as TrayPart;
    const t3 = { way: "trunking", points: [[1, 1, 0.8], [3, 1, 0.8]], section: [0.1, 0.06], carries: ["data"], label: "Desk\ntrunking" };
    const edited = run(start, "layer.set", { raised_floor: null, trays: { T1: { ...t1, section: [0.3, 0.054] }, T3: t3 } }).record;
    expect(at(edited, "T1")).toBe(ids.indexOf("T1"));
    expect(at(edited, "T3")).toBe(ids.length);
    expect(edited.doc.parts.T3).toEqual({ kind: "tray", way: "trunking", label: "Desk trunking", points: t3.points, section: t3.section, carries: t3.carries } as never);
    expect((edited.doc.parts.T1 as { section: number[] }).section).toEqual([0.3, 0.054]);
    expect((edited.doc.parts.room as { raised_floor?: unknown }).raised_floor).toBeUndefined();
    const list = run(edited, "layer.list").result;
    expect([list.raised_floor, list.trays.find((t: any) => t.id === "T3").way]).toEqual([null, "trunking"]);
    const gone = run(edited, "layer.set", { trays: { T3: null }, connections: { W011: null } }).record;
    expect([Object.hasOwn(gone.doc.parts, "T3"), Object.hasOwn(gone.doc.connections!, "W011")]).toEqual([false, false]);
    // undo, newest first: back to the tree as it was, every tray in its place
    const back = run(run(gone, "undo", {}).record, "undo", {}).record;
    expect(JSON.stringify([back.doc.parts, back.doc.connections])).toBe(JSON.stringify([start.doc.parts, start.doc.connections]));
  });
  test("refusals: a used port, ports that do not join, a cable of another system, unknown names, a malformed block", () => {
    const r = demo();
    expect(refused(r, "layer.connect", { from: { part: "equipment-rack", port: "D_port_video#1" }, to: { part: "wall-display", port: "D_port_video" } })).toBe("port_in_use");
    expect(refused(r, "layer.set", { connections: { W099: { a: { part: "station-a", port: "D_port_power" }, b: { part: "station-b", port: "D_port_data" }, carrier: "power-cord" } } })).toBe("incompatible");
    expect(refused(r, "layer.set", { connections: { W011: { ...W011, carrier: "power-cord" } } })).toBe("incompatible");
    expect(refused(r, "layer.set", { connections: { W011: { ...W011, carrier: "rope" } } })).toBe("invalid_cabling");
    expect(refused(r, "layer.set", { connections: { W011: { ...W011, carrier: "video-hdmi", via: ["T9"] } } })).toBe("invalid_cabling");
    expect(refused(run(r, "layer.set", { connections: { W011: { ...W011, carrier: "video-hdbaset", via: ["T1"] } } }).record, "layer.set", { trays: { T1: null } })).toBe("tray_in_use");
    expect(refused(r, "layer.set", { connections: { W500: null } })).toBe("unknown_connection");
    expect(refused(r, "layer.set", { trays: { T9: null } })).toBe("unknown_tray");
    expect(refused(r, "layer.connect", { from: "station-a", via: ["T9"] })).toBe("unknown_tray");
    expect(refused(r, "layer.connect", { from: "station-a", carrier: "rope" })).toBe("unknown_cable_type");
    expect(refused(r, "layer.set", { connections: { W011: { ...W011, a: { part: "nobody", port: "D_port_video#1" }, carrier: "video-hdmi" } } })).toBe("unknown_part");
    // the words before the tree's are refused by the command's arguments
    expect(refused(r, "layer.set", { links: { W011: null } })).toBe("invalid_args");
    expect(refused(r, "layer.connect", { from: { part: "station-a", port: "nothing" } , to: "floor-box-2" })).toBe("unknown_port");
    expect(refused(r, "layer.list", { layer: "piping" })).toBe("unknown_layer");
    expect(refused(r, "layer.set", { raised_floor: { void: -1 } })).toBe("invalid_cabling");
  });
  test("a removed asset's cables wait (the reply says which) and come back with undo", () => {
    const r = demo();
    const gone = run(r, "parts.remove", { part: "display-a" });
    expect(gone.result.layer.cabling.waiting).toEqual(["W010", "W011"]);
    expect(run(gone.record, "layer.list").result.problems.filter((p: any) => p.code === "dangling")).toHaveLength(2);
    const back = run(gone.record, "undo", {});
    expect(run(back.record, "layer.list").result.waiting).toEqual([]);
  });
  test("a cable whose part is still there but whose port its new build lacks waits with the package's finding; a removed part's cable says it is not in the scene", () => {
    const build = (asset: string) => catalog.releases.find(x => x.id.startsWith(asset + "@") && !x.retained)!;
    const supervisor = build("supervisor-desk"), operator = build("operator-desk");
    // the supervisor desk has a video port, the operator desk has none
    expect(supervisor.ports!.some(p => p.id === "D_port_video")).toBe(true);
    expect(operator.ports!.some(p => p.id === "D_port_video")).toBe(false);
    let r = run(demo(), "parts.swap", { part: "desk-a", release: supervisor.id }).record;
    const made = run(r, "layer.connect", { from: { part: "desk-a", port: "D_port_video" }, to: { part: "equipment-rack", port: "D_port_video" }, carrier: "video-hdbaset" });
    const id: string = made.result.connected[0].id;
    expect(made.result.connected[0].b).toMatchObject({ part: "desk-a", port: "D_port_video" });
    const swapped = run(made.record, "parts.swap", { part: "desk-a", release: operator.id });
    expect(swapped.result.layer.cabling.waiting).toEqual([id]);
    r = swapped.record;
    expect(viewOf(r, catalog).byId.has("desk-a")).toBe(true);
    const list = run(r, "layer.list").result, why = list.problems.find((p: any) => p.subject === id);
    expect(list.waiting).toEqual([id]);
    expect(why.message.startsWith(id + " waits: ")).toBe(true);
    expect(why.message).toContain('has no port "D_port_video"');
    expect(why.message).toContain("desk-a");
    expect(why.message).not.toContain("which is not in the scene");
    // the same through cablingView, the derivation layer.list reads
    expect(cablingView(viewOf(r, catalog), catalog).problems.find(p => p.subject === id)!.message).toBe(why.message);
    // a cable whose part is removed still says so
    const gone = run(r, "parts.remove", { part: "display-a" }).record, after = run(gone, "layer.list").result;
    expect(after.waiting).toEqual(["W010", "W011", id]);
    for (const w of ["W010", "W011"]) expect(after.problems.find((p: any) => p.subject === w).message).toBe(w + " waits for display-a, which is not in the scene.");
  });
  test("moving an asset changes its cables' lengths with no cabling edit", () => {
    const r = demo(), before = run(r, "layer.list").result.connections.find((c: any) => c.id === "W012").length.total;
    const moved = run(r, "parts.move", { part: "wall-display", x: 5 }).record;
    expect(run(moved, "layer.list").result.connections.find((c: any) => c.id === "W012").length.total).toBeGreaterThan(before);
  });
});

describe("storage, transfer and agents", () => {
  test("a stored scene with a malformed tray is refused with the reason: in the scene of parts a tray is a part, checked as any", () => {
    const stored = JSON.parse(storedRecord(demo()).text), tray = Object.keys(stored.scene.parts).find(id => stored.scene.parts[id].kind === "tray")!;
    stored.scene.parts[tray].points = "broken";
    expect(() => parseRoom(JSON.stringify(stored), catalog.editions)).toThrow(expect.objectContaining({ code: "invalid_scene", message: expect.stringContaining(tray + ": points are 2 to") }));
  });
  test("a project transfer keeps the cabling (raised floor, trays, connections) and refuses a malformed tray", () => {
    const doc = demo().doc, carried = packageScene(structuredClone(doc));   // a project's scene travels as its scene of parts
    const trays = (d: typeof doc) => Object.entries(d.parts).filter(([, p]) => (p as TrayPart).kind === "tray");
    expect(trays(doc).length).toBeGreaterThan(0);
    expect(Object.keys(doc.connections ?? {}).length).toBeGreaterThan(0);
    expect([(carried.parts.room as { raised_floor?: unknown }).raised_floor, trays(carried), carried.connections]).toEqual([(doc.parts.room as { raised_floor?: unknown }).raised_floor, trays(doc), doc.connections]);
    const bad = structuredClone(doc), [tray] = trays(bad)[0]!;
    (bad.parts[tray] as TrayPart).points = "broken" as unknown as TrayPart["points"];
    expect(() => packageScene(bad)).toThrow(tray + ": points are 2 to");
  });
  test("the MCP tool list has the layer commands, edits with expectedVersion", () => {
    const tools = roomToolList();
    for (const name of ["layer_list", "layer_connect", "layer_set"]) expect(tools.some(t => t.name === name)).toBe(true);
    expect((tools.find(t => t.name === "layer_set")!.inputSchema as any).properties.expectedVersion).toBeDefined();
    expect((tools.find(t => t.name === "layer_list")!.inputSchema as any).properties.expectedVersion).toBeUndefined();
  });
});
