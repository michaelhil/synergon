// Design mode's commands on the real library: every object's properties derived from the scene and the builds, design.set
// confirming, delegating and reopening (whole object, a group, one property), a confirmation that no longer matches, undo
// per object, edits of different objects at the same version, history entry sizes, transfer and the MCP tools.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { sceneShape } from "./project-package.ts";
import { roomToolList } from "../shared/room-commands.ts";
import type { RoomCatalog } from "../shared/room.ts";

const dir = mkdtempSync(join(tmpdir(), "room-design-"));
let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const demo = () => newRoom("00000000-0000-4000-8000-0000000000d1", "Demo", catalog, "small");
function run(record: RoomRecord, id: string, args: object = {}, expectedVersion?: number) {
  const r = roomCommand(record, catalog, { id, args, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
  return { record: r.record, result: r.result as any, recorded: r.recorded };
}
const refused = (record: RoomRecord, id: string, args: object, expectedVersion?: number) => {
  try { run(record, id, args, expectedVersion); } catch (e) { if (e instanceof RoomError) return e.code; throw e; }
  return "accepted";
};
const props = (o: any) => o.groups.flatMap((g: any) => g.properties.map((p: any) => ({ key: g.id + "/" + p.id, ...p })));

describe("which properties", () => {
  test("every placed asset and the room, all open at first, with values from the scene and the builds", () => {
    const r = demo(), list = run(r, "design.list").result;
    expect(list.objects.map((o: any) => o.id)).toEqual([...r.scene.instances.map(i => i.id), "room"]);
    expect(list.looks).toEqual({ open: list.objects.length });
    for (const o of list.objects) {
      expect(o.counts.confirmed).toBe(0);
      for (const p of props(o)) { expect(p.s).toBe("open"); expect(p.value).not.toBe(""); }
    }
    const first = list.objects[0], item = r.scene.instances[0]!;
    expect(first.groups.slice(0, 3).map((g: any) => g.label)).toEqual(["Position", "Size", "Model"]);
    expect(props(first).find((p: any) => p.key === "position/east").value).toBe(item.x.toFixed(2) + " m");
    const room = list.objects.at(-1);
    expect(room.groups.map((g: any) => g.id)).toContain("shape");
    expect(room.groups.filter((g: any) => g.id.startsWith("wall-")).length).toBeGreaterThanOrEqual(4);
    expect(props(room).find((p: any) => p.key === "shape/height").value).toBe(r.scene.room.height.toFixed(2) + " m");
  });
  test("assets with screens list their sizes and an unstated resolution; adjustable ones their settings", () => {
    const all = run(demo(), "design.list").result.objects;
    const screened = all.filter((o: any) => o.groups.some((g: any) => g.id === "screens"));
    expect(screened.length).toBeGreaterThan(0);
    for (const o of screened) {
      const sizes = o.groups.find((g: any) => g.id === "screens").properties, res = o.groups.find((g: any) => g.id === "resolution").properties;
      expect(res.map((p: any) => p.id)).toEqual(sizes.map((p: any) => p.id));
      for (const p of sizes) expect(p.value).toMatch(/^\d+\.\d\d × \d+\.\d\d m$/);
      for (const p of res) expect(p.value).toBe("not stated");
    }
    expect(all.some((o: any) => o.groups.some((g: any) => g.id === "settings"))).toBe(true);
  });
  test("design.list {instance} gives that object only, by id or name", () => {
    const r = demo(), item = r.scene.instances[0]!;
    expect(run(r, "design.list", { instance: item.label }).result.objects.map((o: any) => o.id)).toEqual([item.id]);
    expect(run(r, "design.list", { instance: "room" }).result.objects.map((o: any) => o.id)).toEqual(["room"]);
  });
});

describe("design.set", () => {
  test("confirm a whole object, a group, one property; reopen; the looks follow", () => {
    let r = demo();
    const [a, b, c] = r.scene.instances;
    r = run(r, "design.set", { object: a!.id, to: "confirmed" }).record;
    let got = run(r, "design.set", { object: b!.id, properties: ["position"], to: "confirmed" });
    r = got.record;
    expect(got.result.look).toBe("partly");
    expect(got.result.counts.confirmed).toBe(3);
    r = run(r, "design.set", { object: c!.id, properties: ["size/width"], to: "confirmed" }).record;
    const list = run(r, "design.list").result;
    const look = (id: string) => list.objects.find((o: any) => o.id === id).look;
    expect([look(a!.id), look(b!.id), look(c!.id), look("room")]).toEqual(["confirmed", "partly", "partly", "open"]);
    const stored = (r.scene.layers as any).design[b!.id]["position/east"];
    expect(stored).toMatchObject({ s: "confirmed", value: b!.x.toFixed(2) + " m" });
    expect(stored.at).toMatch(/^\d{4}-\d\d-\d\d$/);
    got = run(r, "design.set", { object: a!.id, properties: ["model"], to: "open" });
    expect(got.result.look).toBe("partly");
    // reopening everything removes the object's block, and the layer with the last one
    r = run(got.record, "design.set", { object: a!.id, to: "open" }).record;
    r = run(r, "design.set", { object: b!.id, to: "open" }).record;
    r = run(r, "design.set", { object: c!.id, to: "open" }).record;
    expect(r.scene.layers?.design).toBeUndefined();
  });
  test("delegate with owner and note; confirmed properties stay confirmed; owner is required", () => {
    let r = demo();
    const item = r.scene.instances[0]!;
    r = run(r, "design.set", { object: item.id, properties: ["position/east"], to: "confirmed" }).record;
    const got = run(r, "design.set", { object: item.label, properties: ["position"], to: "delegated", owner: " Facilities ", note: "Check the floor box" });
    expect(got.result.look).toBe("delegated-partly");
    const position = got.result.groups.find((g: any) => g.id === "position").properties;
    expect(position.map((p: any) => p.s)).toEqual(["confirmed", "delegated", "delegated"]);
    expect(position[1]).toMatchObject({ owner: "Facilities", note: "Check the floor box" });
    expect(refused(r, "design.set", { object: item.id, to: "delegated" })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id, to: "delegated", owner: "  " })).toBe("invalid_args");
    // only delegated, nothing confirmed
    const only = run(demo(), "design.set", { object: "room", properties: ["door"], to: "delegated", owner: "Architect" });
    expect(only.result.look).toBe("delegated");
  });
  test("unknown properties, objects and malformed arguments are refused", () => {
    const r = demo(), item = r.scene.instances[0]!;
    expect(refused(r, "design.set", { object: item.id, properties: ["position/up"], to: "confirmed" })).toBe("unknown_property");
    expect(refused(r, "design.set", { object: item.id, properties: ["colour"], to: "confirmed" })).toBe("unknown_property");
    expect(refused(r, "design.set", { object: "no such desk", to: "confirmed" })).toBe("unknown_instance");
    expect(refused(r, "design.set", { object: item.id, to: "maybe" })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id, to: "delegated", owner: "x".repeat(81) })).toBe("invalid_args");
  });
  test("a confirmed position that was changed afterwards counts as open and says what it was", () => {
    let r = demo();
    const item = r.scene.instances[0]!;
    r = run(r, "design.set", { object: item.id, properties: ["position"], to: "confirmed" }).record;
    r = run(r, "instances.move", { instance: item.id, x: item.x + 0.25 }).record;
    const east = run(r, "design.list", { instance: item.id }).result.objects[0].groups[0].properties[0];
    expect(east).toMatchObject({ s: "open", was: item.x.toFixed(2) + " m", value: (item.x + 0.25).toFixed(2) + " m" });
    // confirming again stores the new value
    r = run(r, "design.set", { object: item.id, properties: ["position/east"], to: "confirmed" }).record;
    expect((r.scene.layers as any).design[item.id]["position/east"].value).toBe((item.x + 0.25).toFixed(2) + " m");
  });
  test("deficient and not applicable: stored with a note, the looks follow, not applicable counts as settled", () => {
    let r = demo();
    const item = r.scene.instances[0]!, look = (rec: RoomRecord) => run(rec, "design.list", { instance: item.id }).result.objects[0];
    r = run(r, "design.set", { object: item.id, properties: ["position"], to: "deficient", note: "Blocks the escape route" }).record;
    const stored = (r.scene.layers as any).design[item.id];
    expect(stored["position/east"]).toMatchObject({ s: "deficient", value: item.x.toFixed(2) + " m", note: "Blocks the escape route" });
    expect(look(r).look).toBe("deficient");
    expect(look(r).counts).toMatchObject({ deficient: 3, confirmed: 0, na: 0 });
    // everything else not applicable, then the position confirmed: all settled, its own colours
    r = run(r, "design.set", { object: item.id, to: "na" }).record;
    expect(look(r).counts.na).toBe(look(r).counts.total);
    r = run(r, "design.set", { object: item.id, properties: ["position"], to: "confirmed" }).record;
    expect(look(r).look).toBe("confirmed");
    expect(look(r).counts.confirmed).toBe(3);
    // delegating leaves settled ones (confirmed, not applicable) alone and takes a deficient one
    r = run(r, "design.set", { object: item.id, properties: ["size"], to: "deficient" }).record;
    r = run(r, "design.set", { object: item.id, to: "delegated", owner: "Vendor" }).record;
    const after = (r.scene.layers as any).design[item.id];
    expect(after["position/east"].s).toBe("confirmed"); expect(after["model/build"].s).toBe("na"); expect(after["size/width"]).toMatchObject({ s: "delegated", owner: "Vendor" });
    // a deficiency whose value changed reopens, saying what it was
    r = run(r, "design.set", { object: item.id, properties: ["position/north"], to: "deficient" }).record;
    r = run(r, "instances.move", { instance: item.id, y: item.y + 0.5 }).record;
    expect(look(r).groups[0].properties[1]).toMatchObject({ s: "open", had: "deficient", was: item.y.toFixed(2) + " m" });
    // open clears every state
    r = run(r, "design.set", { object: item.id, to: "open" }).record;
    expect((r.scene.layers as any)?.design?.[item.id]).toBeUndefined();
    expect(refused(r, "design.set", { object: item.id, to: "wrong" })).toBe("invalid_args");
  });
  test("a room change reopens the room's confirmed shape", () => {
    let r = demo();
    r = run(r, "design.set", { object: "room", properties: ["shape/height"], to: "confirmed" }).record;
    r = run(r, "room.set", { height: r.scene.room.height + 0.2 }).record;
    const height = run(r, "design.list", { instance: "room" }).result.objects[0].groups[0].properties.find((p: any) => p.id === "height");
    expect(height.s).toBe("open");
    expect(height.was).toBeDefined();
  });
});

describe("history and concurrency", () => {
  test("each design edit is one undoable change of its object; undo restores only that object", () => {
    let r = demo();
    const [a, b] = r.scene.instances;
    r = run(r, "design.set", { object: a!.id, to: "confirmed" }).record;
    r = run(r, "design.set", { object: b!.id, properties: ["model"], to: "confirmed" }).record;
    r = run(r, "design.set", { object: a!.id, properties: ["position"], to: "open" }).record;
    expect(r.history.at(-1)!.key).toBe("layer/design/" + a!.id);
    r = run(r, "undo").record;
    const design = (r.scene.layers as any).design;
    expect(Object.keys(design[a!.id]).length).toBe(run(r, "design.list", { instance: a!.id }).result.objects[0].counts.total);
    expect(Object.keys(design[b!.id])).toEqual(["model/build"]);
  });
  test("edits of different objects made at the same version both go through; a moved object refuses an old confirmation", () => {
    const start = demo(), v = start.scene.version, [a, b] = start.scene.instances;
    let r = run(start, "design.set", { object: a!.id, to: "confirmed" }, v).record;
    r = run(r, "design.set", { object: b!.id, to: "confirmed" }, v).record;
    r = run(r, "design.set", { object: "room", to: "confirmed" }, v).record;
    expect(run(r, "design.list").result.looks.confirmed).toBe(3);
    const w = r.scene.version;
    r = run(r, "instances.move", { instance: a!.id, x: a!.x + 0.1 }, w).record;
    expect(refused(r, "design.set", { object: a!.id, properties: ["position"], to: "confirmed" }, w)).toBe("stale");
    expect(refused(r, "design.set", { object: b!.id, properties: ["position"], to: "open" }, w)).toBe("accepted");
  });
  test("history entries stay small: one property's edit and a whole object's", () => {
    let r = demo();
    const item = r.scene.instances[0]!;
    r = run(r, "design.set", { object: item.id, properties: ["position/east"], to: "confirmed" }).record;
    r = run(r, "design.set", { object: item.id, properties: ["position/north"], to: "confirmed" }).record;
    expect(JSON.stringify(r.history.at(-1)).length).toBeLessThan(300);
    r = run(r, "design.set", { object: item.id, to: "delegated", owner: "Facilities", note: "n".repeat(600) }).record;
    r = run(r, "design.set", { object: item.id, to: "open" }).record;
    expect(JSON.stringify(r.history.at(-1)).length).toBeLessThan(40_000);
  });
});

describe("storage, transfer and agents", () => {
  test("a stored scene keeps the design layer; a malformed one opens with its bad parts left out", () => {
    let r = demo();
    const item = r.scene.instances[0]!;
    r = run(r, "design.set", { object: item.id, to: "confirmed" }).record;
    const back = parseRoom(JSON.stringify(r));
    expect(back.scene.layers).toEqual(r.scene.layers);
    const broken = parseRoom(JSON.stringify({ ...r, scene: { ...r.scene, layers: { design: { [item.id]: { "position/east": { s: "confirmed" } }, room: 3 } } } }));
    expect(run(broken, "design.list").result.looks).toEqual({ open: r.scene.instances.length + 1 });
  });
  test("a project transfer keeps the design layer", () => {
    let r = demo();
    r = run(r, "design.set", { object: "room", properties: ["door"], to: "delegated", owner: "Architect" }).record;
    expect(sceneShape(structuredClone(r.scene)).layers).toEqual(r.scene.layers);
  });
  test("the MCP tool list has design_list (a read) and design_set (an edit with expectedVersion)", () => {
    const tools = roomToolList();
    expect((tools.find(t => t.name === "design_set")!.inputSchema as any).properties.expectedVersion).toBeDefined();
    expect((tools.find(t => t.name === "design_list")!.inputSchema as any).properties.expectedVersion).toBeUndefined();
  });
});
