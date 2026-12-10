// The commands on the scene of parts and their undo (component library step 5, piece D; DESIGN-v6 sections 1 and 7,
// DESIGN-v7 B1, I1, I2): a workstation as one part, a part removed with what it holds as one entry, the lock kept to its
// rule through every edit and every undo, and the undos that are refused with the reason.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addEmbedded } from "./room-releases.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, parseRoom, RoomError, roomCommand, storedRecord, type RoomRecord } from "./room-model.ts";
import { releaseDigest, type Release } from "../shared/components/src/index.ts";
import { editionOf, type RoomInstance } from "../shared/room.ts";
import type { AssetPart, WorkstationPart } from "../shared/scene.ts";
import runtimeScene from "../assets/manikin/params/runtime-scene.toml";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "scene-commands-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const SETBACK = (runtimeScene as { workstation: { seat_setback: { value: number } } }).workstation.seat_setback.value;
const empty = () => newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "empty");
const pick = (asset: string) => library.catalog.releases.find(r => r.asset === asset && !r.retained)!;
const edition = (asset: string) => editionOf(pick(asset).id);
const run = (r: RoomRecord, id: string, args: object = {}) => { const out = roomCommand(r, library.catalog, { id, args }); return { record: out.record, result: out.result as any }; };
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };
const at = (r: RoomRecord, id: string) => r.scene.instances.find(i => i.id === id)!;
const lockIds = (r: RoomRecord) => r.doc.lock.map(p => p.id);

describe("a workstation: a desk and its seat as one part", () => {
  test("the seat stands its setback behind the desk's front edge, facing the desk; one entry with three keys; one undo removes it", () => {
    const r0 = empty(), made = run(r0, "workstation.add", { x: 4, y: 3, yaw: 90 }), r = made.record;
    const { id } = made.result.workstation, [desk, seat] = made.result.parts as RoomInstance[];
    expect(id).toBe("workstation-1");
    const ws = r.doc.parts[id] as WorkstationPart;
    expect([ws.kind, Object.keys(ws.parts)]).toEqual(["workstation", [desk.id, seat.id]]);
    expect(r.history.at(-1)).toMatchObject({ command: "workstation.add", key: "part/" + id, keys: ["part/" + id, "part/" + desk.id, "part/" + seat.id] });
    expect(lockIds(r).sort()).toEqual([editionOf(desk.release), editionOf(seat.release)].sort());
    // the swivel axis: the setback behind the front edge along the desk's facing, on the edge's line across it, facing the desk
    const local = library.catalog.point(desk, "D_desk_front_edge"), yaw = desk.yaw * Math.PI / 180;
    const edge = [desk.x + local[0] * Math.cos(yaw) - local[1] * Math.sin(yaw), desk.y + local[0] * Math.sin(yaw) + local[1] * Math.cos(yaw)];
    const ahead = (edge[0] - seat.x) * Math.cos(yaw) + (edge[1] - seat.y) * Math.sin(yaw), across = -(edge[0] - seat.x) * Math.sin(yaw) + (edge[1] - seat.y) * Math.cos(yaw);
    expect(ahead).toBeCloseTo(SETBACK, 9); expect(across).toBeCloseTo(0, 9);
    expect(seat.yaw).toBe(desk.yaw);
    const undone = run(r, "undo").record;
    expect([id in undone.doc.parts, undone.scene.instances, undone.doc.lock]).toEqual([false, [], []]);
  });
  test("moves with all it holds; its assets move in room coordinates; its last asset takes it along, as one entry, and undo brings both", () => {
    let r = run(empty(), "workstation.add", { x: 4, y: 3, yaw: 90, part: "ws" }).record;
    const desk = "ws-desk", seat = "ws-seat", gap = (s: RoomRecord) => [at(s, seat).x - at(s, desk).x, at(s, seat).y - at(s, desk).y];
    const before = gap(r);
    r = run(r, "parts.move", { part: "ws", x: 5, yaw: 0 }).record;
    expect([at(r, desk).x, at(r, desk).y, at(r, desk).yaw]).toEqual([5, 3, 0]);
    expect(Math.hypot(...gap(r))).toBeCloseTo(Math.hypot(...before), 9);
    // an asset of the workstation, in the room's coordinates; stored relative to the workstation
    r = run(r, "parts.move", { part: seat, x: 4.5, y: 3.2 }).record;
    expect([at(r, seat).x, at(r, seat).y]).toEqual([4.5, 3.2]);
    expect((r.doc.parts.ws as WorkstationPart).parts[seat]!.at.pos.slice(0, 2).map(n => +n.toFixed(9))).toEqual([-0.5, 0.2]);
    // a workstation cannot be swapped or adjusted: one of its assets is named
    expect(refusal(() => run(r, "parts.swap", { part: "ws", release: pick("task-chair").id })).message).toContain("ws-desk, ws-seat");
    r = run(r, "parts.remove", { part: seat }).record;
    const gone = run(r, "parts.remove", { part: desk });
    expect(gone.result).toMatchObject({ part: { id: desk, removed: true }, removed: ["ws", desk] });
    expect(gone.record.history.at(-1)).toMatchObject({ command: "parts.remove", key: "part/ws", keys: ["part/ws", "part/" + desk] });
    expect(gone.record.doc.parts.ws).toBeUndefined();
    const back = run(gone.record, "undo").record;
    expect(Object.keys((back.doc.parts.ws as WorkstationPart).parts)).toEqual([desk]);
    expect(at(back, desk)).toEqual(at(r, desk));
  });
});

describe("the lock through edits", () => {
  test("a new edition adds its entry, the last use going drops it, and the entry travels in the history", () => {
    const chair = pick("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c1", x: 2, y: 2 }).record;
    expect(r.doc.lock.map(p => p.id)).toEqual([edition("task-chair")]);
    expect(r.history.at(-1)!.lock!.added.map(p => p.id)).toEqual([edition("task-chair")]);
    r = run(r, "parts.add", { release: chair.id, part: "c2", x: 3, y: 2 }).record;
    expect(r.history.at(-1)!.lock).toBeUndefined();
    r = run(r, "parts.remove", { part: "c1" }).record;
    expect(r.history.at(-1)!.lock).toBeUndefined();
    r = run(r, "parts.remove", { part: "c2" }).record;
    expect([r.doc.lock, r.history.at(-1)!.lock!.dropped.map(p => p.id)]).toEqual([[], [edition("task-chair")]]);
    // the entries in history survive a store and a read
    const read = parseRoom(storedRecord(r).text, library.catalog.editions);
    expect(read.history.at(-1)!.lock).toEqual(r.history.at(-1)!.lock);
    // undo carries the dropped entry back
    const back = run(read, "undo");
    expect(back.record.doc.lock).toEqual(r.history.at(-1)!.lock!.dropped);
    expect(back.result).toEqual({ undone: r.doc.version, placed: [{ part: "c2", build: chair.id }] });
  });
  test("a new use of an edition the lock holds takes the locked build, even a retained one; elsewhere an earlier pin takes the current build", () => {
    const desk = pick("operator-desk"), old = earlier("operator-desk");
    let r = run(empty(), "parts.add", { release: desk.id, part: "d1", x: 3, y: 3 }).record;
    // the scene stands on the earlier build of the edition (as a scene of another installation might)
    r = { ...r, doc: { ...r.doc, lock: [{ id: old.release.id, digest: old.release.digest }] } };
    r = parseRoom(storedRecord(r).text, library.catalog.editions);
    expect(at(r, "d1").release).toBe(old.pin);
    // by the current pin or by the edition: the locked build
    for (const release of [desk.id, editionOf(desk.id)]) {
      const added = run(r, "parts.add", { release, part: "d2", x: 6, y: 3 });
      expect([added.result.build, at(added.record, "d2").release, added.record.history.at(-1)!.lock]).toEqual([old.pin, old.pin, undefined]);
    }
    // in a scene that does not stand on it, the earlier pin means the edition's current build
    expect(run(empty(), "parts.add", { release: old.pin, x: 3, y: 3 }).result.build).toBe(desk.id);
  });
  test("undo restores what the history carried, and refuses when that release does not open here", () => {
    const chair = pick("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c1", x: 2, y: 2 }).record;
    r = run(r, "parts.remove", { part: "c1" }).record;
    const last = r.history.at(-1)!, forged = { ...r, history: [...r.history.slice(0, -1), { ...last, lock: { added: [], dropped: [{ id: last.lock!.dropped[0]!.id, digest: "f".repeat(64) }] } }] };
    const e = refusal(() => run(forged, "undo"));
    expect([e.code, e.message]).toEqual(["missing_release", expect.stringContaining("does not open here")]);
  });
});

describe("a part goes with what it holds; undo is refused with the reason", () => {
  test("undo of an added seat that now holds a person is refused, naming the person (B1)", () => {
    const chair = pick("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c", x: 2, y: 2 }).record;
    const added = r.doc.version;
    r = run(r, "person.add", { person: "p", seat: "c", label: "Pat" }).record;
    expect((r.doc.parts.c as AssetPart & { parts: Record<string, unknown> }).parts.p).toMatchObject({ kind: "person", label: "Pat" });
    const e = refusal(() => run(r, "undo", { version: added }));
    expect([e.code, e.message]).toEqual(["occupied", expect.stringContaining("which holds Pat")]);
    // once the person is gone, the undo removes the seat
    r = run(r, "person.remove", { person: "p" }).record;
    expect(run(r, "undo", { version: added }).record.doc.parts.c).toBeUndefined();
  });
  test("undo of a person whose seat has gone names the entry to undo first (I2)", () => {
    const chair = pick("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c", x: 2, y: 2 }).record;
    r = run(r, "person.add", { person: "p", seat: "c" }).record;
    r = run(r, "person.remove", { person: "p" }).record;
    const left = r.doc.version;
    r = run(r, "parts.remove", { part: "c" }).record;
    const e = refusal(() => run(r, "undo", { version: left }));
    expect([e.code, e.message]).toEqual(["parent_gone", "Undo version " + r.doc.version + " (parts.remove c), which removed c, first."]);
    r = run(r, "undo", { version: r.doc.version }).record;
    expect(run(r, "undo", { version: left }).record.scene.people.map(p => p.seat)).toEqual(["c"]);
  });
  test("a person is not removed by parts.remove, nor a tray or a wall", () => {
    let r = run(empty(), "parts.add", { release: pick("task-chair").id, part: "c", x: 2, y: 2 }).record;
    r = run(r, "person.add", { person: "p", seat: "c" }).record;
    expect(refusal(() => run(r, "parts.remove", { part: "p" })).message).toContain("person.remove");
    expect(refusal(() => run(r, "parts.remove", { part: "wall-0" })).message).toContain("room.set");
    expect(refusal(() => run(r, "parts.move", { part: "room", x: 1 })).code).toBe("room");
  });
});

describe("room.set on the room's parts", () => {
  test("an opening whose id another part has, ignoring case, is refused by the form's rules (m-c)", () => {
    const r = run(empty(), "parts.add", { release: pick("task-chair").id, part: "Hatch", x: 2, y: 2 }).record;
    const e = refusal(() => run(r, "room.set", { openings: { "window-1": null, hatch: { kind: "window", wall: "wall-2", offset: 1, width: 1 } } }));
    expect([e.code, e.message]).toEqual(["invalid_scene", expect.stringMatching(/hatch/i)]);
  });
  test("a finding of a connection is listed once (m-f); an end whose part has gone waits and is none", () => {
    const r = empty(), raw = JSON.parse(storedRecord(r).text);
    raw.scene.connections = { W001: { a: { part: "nowhere", port: "D_port" }, b: { part: "room", port: "D_port" }, carrier: "cable-a" } };
    const e = refusal(() => parseRoom(JSON.stringify(raw), library.catalog.editions));
    expect([e.message.split("untyped part").length - 1, e.message.includes("nowhere")]).toEqual([1, false]);
  });
});

/** An earlier build of a current edition, with its release, kept as a retained build (as housekeeping.test.ts does). */
function earlier(asset: string) {
  const now = pick(asset), inventory = JSON.parse(library.files.get(servedAt(now, "inventory.json"))!.toString()) as { path: string }[];
  const payload = new Map(inventory.map(f => [f.path, Buffer.from(library.files.get(servedAt(now, f.path))!)])), manifest = JSON.parse(payload.get("manifest.json")!.toString());
  manifest.title += " (earlier)"; payload.set("manifest.json", Buffer.from(JSON.stringify(manifest)));
  const pin = asset + "@" + now.version + "#" + releaseInventory(payload).digest;
  library.install(pin, payload);
  library.catalog.releases.find(r => r.id === pin)!.retained = true;
  const release = { ...structuredClone(library.catalog.editions.of(now.id)!), build: pin } as Release;
  release.digest = releaseDigest(release);
  addEmbedded(library.catalog.editions, [{ pin, release }]);
  return { pin, release };
}
