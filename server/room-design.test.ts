// Design mode's commands on the real library: every object's decisions derived from the scene and the builds (model,
// placement, the adjustments set up before use; the room's floor, ceiling, door, window), design.set confirming, flagging,
// assigning and reopening, the note and owner kept through every state, a confirmation that no longer matches, undo per object, edits of different objects at
// the same version, history entry sizes, transfer and the MCP tools.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { viewOf } from "./test-stored.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, storedRecord, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";
import { sceneShape } from "./project-package.ts";
import { packageSceneOf } from "./project-flat.ts";
import { roomToolList } from "../shared/room-commands.ts";
import { wallGaps } from "../shared/room-design.ts";
import { roomWalls } from "../shared/room-shape.ts";
import type { RoomCatalog } from "../shared/room.ts";

const dir = mkdtempSync(join(tmpdir(), "room-design-"));
let catalog: RoomCatalog;
beforeAll(async () => { catalog = (await loadRoomLibrary(join(dir, "build"))).catalog; }, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const view = (r: RoomRecord) => viewOf(r, catalog);
/** the design decisions a record stores (its scene of parts' design block) */
const stored = (r: RoomRecord) => r.doc.design as any;
const demo = () => newRoom("00000000-0000-4000-8000-0000000000d1", "Demo", catalog, "small");
function run(record: RoomRecord, id: string, args: object = {}, expectedVersion?: number) {
  const r = roomCommand(record, catalog, { id, args, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
  return { record: r.record, result: r.result as any, recorded: r.recorded };
}
const refused = (record: RoomRecord, id: string, args: object, expectedVersion?: number) => {
  try { run(record, id, args, expectedVersion); } catch (e) { if (e instanceof RoomError) return e.code; throw e; }
  return "accepted";
};
const one = (r: RoomRecord, object: string) => run(r, "design.list", { part: object }).result.objects[0];
const decision = (r: RoomRecord, object: string, id: string) => one(r, object).decisions.find((d: any) => d.id === id);

describe("which decisions", () => {
  test("every placed asset and the room, all open at first, a few human decisions each", () => {
    const r = demo(), list = run(r, "design.list").result;
    expect(list.objects.map((o: any) => o.id)).toEqual([...view(r).assets.map(i => i.id), "room"]);
    expect(list.statuses.open).toBe(list.objects.length);
    for (const o of list.objects) {
      expect(o.counts.settled).toBe(0);
      expect(o.decisions.length).toBeLessThanOrEqual(10);
      for (const d of o.decisions) { expect(d.s).toBe("open"); expect(d.value).not.toBe(""); expect(d.basis).toBeUndefined(); }
    }
    const first = list.objects[0];
    expect(first.decisions.slice(0, 2).map((d: any) => d.id)).toEqual(["model", "placement"]);
    expect(first.decisions[1].value).toMatch(/^\d+\.\d\d m to the [a-z-]+ wall · (\d+\.\d\d m to the [a-z-]+ wall · )?turned \d+°$/);
    const room = list.objects.at(-1);
    expect(room.decisions.map((d: any) => d.id)).toEqual(expect.arrayContaining(["floor", "ceiling", "door-1"]));
    expect(room.decisions.find((d: any) => d.id === "ceiling").value).toBe(view(r).room.height.toFixed(2) + " m");
  });
  test("adjustments set up before use are decisions, by section; controls (joysticks, pedals) and locked joints are not", () => {
    const r = demo(), all = run(r, "design.list").result.objects;
    const ids = all.flatMap((o: any) => o.decisions.map((d: any) => d.id));
    expect(ids.some((id: string) => id.startsWith("set-"))).toBe(true);
    for (const o of all) for (const d of o.decisions) expect(d.label).not.toMatch(/joystick|pedal|press/i);
    for (const o of all) {
      const item = view(r).byId.get(o.id); if (!item) continue;
      const release = catalog.releases.find(x => x.id === item.release)!;
      const sections = new Set(release.joints.filter(j => !j.locked && !j.control).map(j => { const [s, p] = (j.label ?? j.id).split(": "); return s === "Other" ? p : s; }));
      expect(o.decisions.filter((d: any) => d.id.startsWith("set-")).length).toBe(sections.size);
    }
    // a setting reads as a setting from its zero, never as a size; the model by its name; no decision repeats the model
    for (const o of all) for (const d of o.decisions.filter((d: any) => d.id.startsWith("set-")))
      for (const part of d.value.split(" · ")) expect(part).toMatch(/(^| )([+−]\d|0(\.00)?( m|°)$)/);
    for (const o of all) { expect(o.decisions.some((d: any) => d.id === "screens")).toBe(false); if (o.id !== "room") expect(o.decisions[0].value).not.toMatch(/@|\(/); }
  });
  test("the placement's gaps: square to the two nearest walls of different direction", () => {
    const room = { width: 6, depth: 4, height: 3, door: { offset: 1, width: 0.9 } } as any, walls = roomWalls(room);
    const gaps = wallGaps([[1, 0.5], [2, 0.5], [2, 1.5], [1, 1.5]], walls);
    expect(gaps.map(g => [g.wall, +g.metres.toFixed(3)])).toEqual([["south", 0.5], ["west", 1]]);
    expect(gaps[0]!.to).toEqual([1, 0]);
    // against a wall: the gap along it to the wall across, from the corners in line with that wall
    const against = wallGaps([[2, 0], [3, 0], [3, 0.3], [2, 0.3]], walls);
    expect(against.map(g => [g.wall, +g.metres.toFixed(3)])).toEqual([["south", 0], ["west", 2]]);
  });
  test("design.list {part} gives that object only, by id or name", () => {
    const r = demo(), item = view(r).assets[0]!;
    expect(run(r, "design.list", { part: item.label }).result.objects.map((o: any) => o.id)).toEqual([item.id]);
    expect(run(r, "design.list", { part: "room" }).result.objects.map((o: any) => o.id)).toEqual(["room"]);
  });
});

describe("design.set", () => {
  test("confirm a whole object, some decisions; reopen; the statuses follow", () => {
    let r = demo();
    const [a, b] = view(r).assets;
    r = run(r, "design.set", { object: a!.id, to: "confirmed", by: " Ana " }).record;
    const got = run(r, "design.set", { object: b!.id, decisions: ["placement", "model"], to: "confirmed" });
    r = got.record;
    expect(got.result.counts.settled).toBe(2);
    expect(got.result.status).toBe(got.result.counts.total > 2 ? "open" : "done");
    const list = run(r, "design.list").result;
    expect(list.objects.find((o: any) => o.id === a!.id).status).toBe("done");
    const placement = stored(r)[a!.id].placement;
    expect(placement).toMatchObject({ s: "confirmed", by: "Ana" });
    expect(placement.at).toMatch(/^\d{4}-\d\d-\d\d$/);
    // reopening everything leaves every decision unchecked, each keeping what it was
    r = run(r, "design.set", { object: a!.id, to: "open" }).record;
    r = run(r, "design.set", { object: b!.id, to: "open" }).record;
    for (const o of [a!, b!]) expect(one(r, o.id).counts.open).toBe(one(r, o.id).counts.total);
    expect(stored(r)[a!.id].placement).toMatchObject({ s: "open", prev: { s: "confirmed", by: "Ana" } });
  });
  test("assigned: with owner, due date and note, or with no owner yet; every decision named takes it; the due date a day", () => {
    let r = demo();
    const item = view(r).assets[0]!;
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "confirmed" }).record;
    const got = run(r, "design.set", { object: item.label, decisions: ["placement"], to: "delegated", owner: " Facilities ", due: "2027-01-15", note: "Check the floor box" });
    expect(got.result.status).toBe("waiting");
    expect(got.result.decisions[0].s).toBe("confirmed");
    expect(got.result.decisions[1]).toMatchObject({ s: "delegated", owner: "Facilities", due: "2027-01-15", note: "Check the floor box" });
    // the whole object: every decision is assigned, the confirmed one too; no owner yet
    const all = run(r, "design.set", { object: item.id, to: "delegated" }).result;
    expect(all.decisions.every((d: any) => d.s === "delegated" && d.owner === undefined)).toBe(true);
    expect(all.status).toBe("waiting");
    expect(refused(r, "design.set", { object: item.id, to: "delegated", owner: "A", due: "2027-02-30" })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id, to: "delegated", owner: "A", due: "soon" })).toBe("invalid_args");
  });
  test("a decision keeps its note and owner through every state, and has them again when assigned again", () => {
    let r = demo();
    const item = view(r).assets[0]!, set = (args: object) => { r = run(r, "design.set", { object: item.id, decisions: ["placement"], ...args }).record; };
    set({ to: "delegated", owner: "Bill", due: "2027-01-20", note: "Check the height against the canopy" });
    // round the cycle: unchecked, confirmed, deficient, not applicable, assigned
    for (const to of ["open", "confirmed", "deficient", "na"]) { set({ to }); expect(decision(r, item.id, "placement")).toMatchObject({ s: to, owner: "Bill", note: "Check the height against the canopy" }); }
    set({ to: "delegated" });
    expect(decision(r, item.id, "placement")).toMatchObject({ s: "delegated", owner: "Bill", due: "2027-01-20", note: "Check the height against the canopy" });
    // assigned is more pressing than unchecked: the object shows it
    expect(one(r, item.id).status).toBe("waiting");
    // another owner: the one written over is kept as what it was before; "" clears one
    set({ to: "delegated", owner: "Anna" });
    expect(decision(r, item.id, "placement")).toMatchObject({ owner: "Anna", prev: { s: "delegated", owner: "Bill" } });
    expect(decision(r, item.id, "placement").prev.note).toBeUndefined();
    set({ to: "delegated", owner: "", due: "" });
    expect(decision(r, item.id, "placement")).toMatchObject({ s: "delegated", note: "Check the height against the canopy" });
    expect(decision(r, item.id, "placement").owner).toBeUndefined();
    expect(decision(r, item.id, "placement").due).toBeUndefined();
    // overdue only while assigned
    set({ to: "delegated", owner: "Bill", due: "2020-01-01" });
    expect(decision(r, item.id, "placement").due).toBe("2020-01-01");
  });
  test("unknown decisions, objects and malformed arguments are refused", () => {
    const r = demo(), item = view(r).assets[0]!;
    expect(refused(r, "design.set", { object: item.id, decisions: ["colour"], to: "confirmed" })).toBe("unknown_decision");
    expect(refused(r, "design.set", { object: "no such desk", to: "confirmed" })).toBe("unknown_part");
    expect(refused(r, "design.set", { object: item.id, to: "maybe" })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id, to: "delegated", owner: "x".repeat(81) })).toBe("invalid_args");
    expect(refused(r, "design.set", { object: item.id, to: "confirmed", by: "x".repeat(81) })).toBe("invalid_args");
  });
  test("a confirmed placement that was changed afterwards counts as changed and says what it was", () => {
    let r = demo();
    const item = view(r).assets[0]!;
    r = run(r, "design.set", { object: item.id, decisions: ["placement"], to: "confirmed" }).record;
    const before = decision(r, item.id, "placement").value;
    r = run(r, "parts.move", { part: item.id, x: item.x + 0.25, y: item.y + 0.25 }).record;
    expect(decision(r, item.id, "placement")).toMatchObject({ s: "open", was: before, had: "confirmed" });
    expect(one(r, item.id).status).toBe("changed");
    // moved back where it was confirmed: confirmed again
    r = run(r, "parts.move", { part: item.id, x: item.x, y: item.y }).record;
    expect(decision(r, item.id, "placement").s).toBe("confirmed");
  });
  test("deficient and not applicable: stored with a note, the statuses follow, not applicable counts as settled", () => {
    let r = demo();
    const item = view(r).assets[0]!;
    r = run(r, "design.set", { object: item.id, decisions: ["placement"], to: "deficient", note: "Blocks the escape route" }).record;
    expect(stored(r)[item.id].placement).toMatchObject({ s: "deficient", note: "Blocks the escape route" });
    expect(one(r, item.id).status).toBe("deficient");
    // flagged again without a note keeps the note
    r = run(r, "design.set", { object: item.id, decisions: ["placement"], to: "deficient" }).record;
    expect(stored(r)[item.id].placement.note).toBe("Blocks the escape route");
    r = run(r, "design.set", { object: item.id, to: "na" }).record;
    expect(one(r, item.id).counts.settled).toBe(one(r, item.id).counts.total);
    expect(one(r, item.id).status).toBe("done");
    // a deficient decision assigned: assigned now, with its note; the deficiency is what it was before
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "deficient", note: "Wrong edition" }).record;
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "delegated", owner: "Vendor", due: "2027-01-10" }).record;
    expect(decision(r, item.id, "model")).toMatchObject({ s: "delegated", owner: "Vendor", due: "2027-01-10", note: "Wrong edition", prev: { s: "deficient" } });
    expect(one(r, item.id).status).toBe("waiting");
    // reopened, it is unchecked and keeps its note and owner: they are never lost
    r = run(r, "design.set", { object: item.id, to: "open" }).record;
    expect(one(r, item.id).counts.open).toBe(one(r, item.id).counts.total);
    expect(decision(r, item.id, "model")).toMatchObject({ s: "open", note: "Wrong edition", owner: "Vendor", prev: { s: "delegated" } });
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "confirmed" }).record;
    expect(decision(r, item.id, "model")).toMatchObject({ s: "confirmed", note: "Wrong edition", prev: { s: "open" } });
  });
  test("a removed object's decisions are kept for Undo, listed, can be discarded, and never go to a new object", () => {
    let r = demo();
    const v = view(r), item = v.assets.find(i => !v.people.some(p => p.seat === i.id))!;
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "deficient", note: "Too old" }).record;
    const gone = run(r, "parts.remove", { part: item.id });
    expect(gone.result.design).toEqual({ kept: 1, unsettled: 1 });
    r = gone.record;
    expect(run(r, "design.list").result.removed).toEqual([{ id: item.id, kept: 1, unsettled: 1 }]);
    expect(refused(r, "parts.add", { release: item.release, part: item.id })).toBe("duplicate_part");
    expect(refused(r, "design.set", { object: item.id, to: "confirmed" })).toBe("removed");
    const back = run(r, "undo").record;
    expect(decision(back, item.id, "model")).toMatchObject({ s: "deficient", note: "Too old" });
    r = run(r, "design.set", { object: item.id, to: "open" }).record;
    expect(run(r, "design.list").result.removed).toBeUndefined();
    // the undo history still names it, so a new part still does not take its id (REVIEW-D I1); nor while the scene's cables
    // still name it (REVIEW-D-COMPLETE-2 m-a); a fresh scene without them does
    expect(refused(r, "parts.add", { release: item.release, part: item.id })).toBe("duplicate_part");
    const fresh = { ...r, history: [], historyStart: r.doc.version };
    expect(refused(fresh, "parts.add", { release: item.release, part: item.id })).toBe("duplicate_part");
    const unnamed = { ...fresh, doc: { ...fresh.doc, connections: Object.fromEntries(Object.entries(fresh.doc.connections ?? {}).filter(([, c]) => c.a.part !== item.id && c.b.part !== item.id)) } };
    expect(refused(unnamed, "parts.add", { release: item.release, part: item.id })).toBe("accepted");
  });
  test("a room change reopens the room's confirmed ceiling and leaves its floor", () => {
    let r = demo();
    r = run(r, "design.set", { object: "room", decisions: ["ceiling", "floor"], to: "confirmed" }).record;
    r = run(r, "room.set", { height: view(r).room.height + 0.2 }).record;
    expect(decision(r, "room", "ceiling")).toMatchObject({ s: "open", had: "confirmed" });
    expect(decision(r, "room", "floor").s).toBe("confirmed");
  });
});

describe("history and concurrency", () => {
  test("each design edit is one undoable change of its object; undo restores only that object", () => {
    let r = demo();
    const [a, b] = view(r).assets;
    r = run(r, "design.set", { object: a!.id, to: "confirmed" }).record;
    r = run(r, "design.set", { object: b!.id, decisions: ["model"], to: "confirmed" }).record;
    r = run(r, "design.set", { object: a!.id, decisions: ["placement"], to: "open" }).record;
    expect(r.history.at(-1)!.key).toBe("layer/design/" + a!.id);
    r = run(r, "undo").record;
    const design = stored(r);
    expect(Object.keys(design[a!.id]).length).toBe(one(r, a!.id).counts.total);
    expect(Object.keys(design[b!.id])).toEqual(["model"]);
  });
  test("edits of different objects made at the same version both go through; a moved object refuses an old confirmation", () => {
    const start = demo(), v = start.doc.version, [a, b] = view(start).assets;
    let r = run(start, "design.set", { object: a!.id, to: "confirmed" }, v).record;
    r = run(r, "design.set", { object: b!.id, to: "confirmed" }, v).record;
    r = run(r, "design.set", { object: "room", to: "confirmed" }, v).record;
    expect(run(r, "design.list").result.statuses.done).toBe(3);
    const w = r.doc.version;
    r = run(r, "parts.move", { part: a!.id, x: a!.x + 0.1 }, w).record;
    expect(refused(r, "design.set", { object: a!.id, decisions: ["placement"], to: "confirmed" }, w)).toBe("stale");
    expect(refused(r, "design.set", { object: b!.id, decisions: ["placement"], to: "open" }, w)).toBe("accepted");
  });
  test("history entries stay small", () => {
    let r = demo();
    const item = view(r).assets[0]!;
    r = run(r, "design.set", { object: item.id, decisions: ["model"], to: "confirmed" }).record;
    r = run(r, "design.set", { object: item.id, decisions: ["placement"], to: "confirmed" }).record;
    expect(JSON.stringify(r.history.at(-1)).length).toBeLessThan(600);
    r = run(r, "design.set", { object: item.id, to: "delegated", owner: "Facilities", note: "n".repeat(600) }).record;
    r = run(r, "design.set", { object: item.id, to: "open" }).record;
    expect(JSON.stringify(r.history.at(-1)).length).toBeLessThan(10_000);
  });
});

describe("storage, transfer and agents", () => {
  test("a stored scene keeps the design layer; a malformed one opens with its bad parts left out", () => {
    let r = demo();
    const item = view(r).assets[0]!;
    r = run(r, "design.set", { object: item.id, to: "confirmed" }).record;
    const back = parseRoom(storedRecord(r).text, catalog.editions);
    expect(back.doc.design).toEqual(r.doc.design);
    const broken = parseRoom(storedRecord({ ...r, doc: { ...r.doc, design: { [item.id]: { placement: { s: "confirmed" } }, room: 3 } } }).text, catalog.editions);
    expect(run(broken, "design.list").result.statuses.open).toBe(view(r).assets.length + 1);
  });
  test("a project transfer keeps the design layer", () => {
    let r = demo();
    r = run(r, "design.set", { object: "room", decisions: ["door-1"], to: "delegated", owner: "Architect" }).record;
    // a project transfers its scenes flat (project-store.ts source), the design block in its layers
    const flat = packageSceneOf(r.doc, catalog.editions);
    expect(flat.layers?.design).toEqual(r.doc.design);
    expect(sceneShape(structuredClone(flat)).layers).toEqual(flat.layers);
  });
  test("the MCP tool list has design_list (a read) and design_set (an edit with expectedVersion)", () => {
    const tools = roomToolList();
    expect((tools.find(t => t.name === "design_set")!.inputSchema as any).properties.expectedVersion).toBeDefined();
    expect((tools.find(t => t.name === "design_list")!.inputSchema as any).properties.expectedVersion).toBeUndefined();
  });
});
