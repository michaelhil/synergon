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
import { newRoom, parseRoom, recordOf, RoomError, roomCommand, storedRecord, type RoomRecord } from "./room-model.ts";
import { releaseDigest, type Release } from "../shared/components/src/index.ts";
import { editionOf, type AssetPlace } from "../shared/room.ts";
import { aimModes } from "../shared/person-aims.ts";
import type { AssetPart, WorkstationPart } from "../shared/scene.ts";
import runtimeScene from "../assets/manikin/params/runtime-scene.toml";
import { windowOf } from "../shared/scene-view.ts";
import { viewOf } from "./test-stored.ts";
import { footprint } from "../shared/room-geometry.ts";
import { insideRoom } from "../shared/room-shape.ts";
import { kindName, sceneWords } from "../shared/scene-words.ts";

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
const v = (r: RoomRecord) => viewOf(r, library.catalog);
const at = (r: RoomRecord, id: string) => v(r).byId.get(id)!;
const lockIds = (r: RoomRecord) => r.doc.lock.map(p => p.id);

describe("a workstation: a desk and its seat as one part", () => {
  test("the seat stands its setback behind the desk's front edge, facing the desk; one entry with three keys; one undo removes it", () => {
    const r0 = empty(), made = run(r0, "workstation.add", { x: 4, y: 3, yaw: 90 }), r = made.record;
    const { id } = made.result.workstation, [desk, seat] = made.result.parts as AssetPlace[];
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
    // its parts named by their kind and the workstation (second design look S-d): the library's default pair here
    expect([ws.label, desk.label, seat.label]).toEqual(["Workstation 1", "Desk, Workstation 1", "Task chair, Workstation 1"]);
    const undone = run(r, "undo").record;
    expect([id in undone.doc.parts, v(undone).assets, undone.doc.lock]).toEqual([false, [], []]);
  });
  test("every desk and seat the library offers: the parts named by their kind and the workstation's label, the parting told by their names", () => {
    const desks = library.catalog.releases.filter(x => !x.retained && x.kind === "desk" && x.members.some(m => m.id === "D_desk_front_edge"));
    const seats = library.catalog.releases.filter(x => !x.retained && x.seat);
    expect(desks.length * seats.length).toBeGreaterThan(1);
    let n = 0, told = 0;
    for (const d of desks) for (const s of seats) {
      const label = "Bench " + ++n, made = run(empty(), "workstation.add", { desk: d.id, seat: s.id, label, x: 4, y: 3 });
      const [desk, seat] = made.result.parts as AssetPlace[];
      expect([desk!.label, seat!.label]).toEqual([kindName(d) + ", " + label, kindName(s) + ", " + label]);
      // its seat moved away from its desk: where the seat stood at the desk (a chair, by the chair binding's rule; a station
      // is no seat at a desk), the warning in a page's words names both by their labels and no id
      const away = run(made.record, "parts.move", { part: seat!.id, y: seat!.y + 2 }), warnings = away.result.warnings as string[] | undefined;
      if (!warnings) { expect(s.kind).toBe("station"); continue; }
      expect(sceneWords(warnings.join(" "), v(away.record))).toBe(seat!.label + " is no longer at " + desk!.label + ".");
      // and with a person in the seat, the person by name
      const sat = run(made.record, "person.add", { seat: seat!.id, label: "Ada" }).record;
      const parted = run(sat, "parts.move", { part: seat!.id, y: seat!.y + 2 });
      expect(sceneWords((parted.result.warnings as string[]).join(" "), v(parted.record))).toBe(seat!.label + " is no longer at " + desk!.label + ", so Ada no longer sits at it.");
      told++;
    }
    expect(told).toBeGreaterThan(1);
  });
  test("without x and y it goes to a free place for the desk and its seat together, in the room and clear of every door", () => {
    let r = run(empty(), "workstation.add", { part: "w1" }).record;
    for (let k = 2; k <= 3; k++) r = run(r, "workstation.add", { part: "w" + k }).record;
    const placed = v(r).assets, plan = (a: AssetPlace) => footprint(a, library.catalog.releases.find(x => x.id === a.release)!).vertices;
    expect(placed.length).toBe(6);
    for (const a of placed) for (const [x, y] of plan(a)) expect(insideRoom(v(r).room, x, y, 1e-6)).toBe(true);
    // no two workstations' desks and seats overlap: their boxes are apart along some axis of one of them
    const ws = (k: number) => placed.filter(a => a.path[0] === "w" + k).flatMap(plan);
    for (const [p, q] of [[1, 2], [1, 3], [2, 3]] as const) expect(Math.max(...ws(p).map(c => c[0])) <= Math.min(...ws(q).map(c => c[0])) + 1e-9 || Math.max(...ws(q).map(c => c[0])) <= Math.min(...ws(p).map(c => c[0])) + 1e-9
      || Math.max(...ws(p).map(c => c[1])) <= Math.min(...ws(q).map(c => c[1])) + 1e-9 || Math.max(...ws(q).map(c => c[1])) <= Math.min(...ws(p).map(c => c[1])) + 1e-9).toBe(true);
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
    // library.for answers the same rule, read only: the locked build here, the current one where the lock lacks the edition
    expect(run(r, "library.for", { edition: editionOf(desk.id) }).result).toMatchObject({ edition: editionOf(desk.id), build: old.pin, locked: true });
    expect(run(empty(), "library.for", { edition: old.pin }).result).toMatchObject({ build: desk.id, locked: false });
    expect(run(r, "library.for", { edition: editionOf(desk.id) }).record).toBe(r);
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
    // once the person is gone, a later edit still puts it back into the seat (REVIEW-D m1): that undo first, or it could never
    // be undone; then the person's add, then the seat's
    r = run(r, "person.remove", { person: "p" }).record;
    const left = r.doc.version, m1 = refusal(() => run(r, "undo", { version: added }));
    expect([m1.code, m1.message]).toEqual(["occupied", expect.stringContaining("Undo version " + left + " (person.remove p) first")]);
    r = run(run(r, "undo", { version: left }).record, "undo").record;
    expect(v(r).people).toEqual([]);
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
    expect(v(run(r, "undo", { version: left }).record).people.map(p => p.seat)).toEqual(["c"]);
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

describe("undo never replaces a part that has since taken the same id (REVIEW-D B1, I1)", () => {
  /** A record whose history goes on from `then`'s, after `edit` ran on a copy with no history: as an installation before I1
   *  could have written it, when a new part could take an id the history still named. */
  const without = (then: RoomRecord, edit: (r: RoomRecord) => RoomRecord) => {
    const next = edit({ ...then, history: [] });
    return parseRoom(storedRecord({ ...next, history: [...then.history, ...next.history] }).text, library.catalog.editions);
  };
  const chair = () => pick("task-chair").id, desk = () => pick("operator-desk").id;
  const kinds = (r: RoomRecord) => Object.entries(r.doc.parts).filter(([k]) => k !== "room").map(([k, p]) => k + ":" + ((p as { is?: string }).is ?? (p as { kind: string }).kind));
  test("a person removed, a chair under its id, then undo of the removal: the chair is never replaced", () => {
    let r = run(empty(), "parts.add", { release: chair(), part: "c1", x: 2, y: 2 }).record;
    r = run(r, "person.add", { person: "x1", stand: { x: 5, y: 4, heading: 0 } }).record;
    r = run(r, "person.remove", { person: "x1" }).record;
    const gone = r.doc.version;
    // a new part never takes an id the history names (I1)
    expect(refusal(() => run(r, "parts.add", { release: chair(), part: "x1", x: 6, y: 1 })).code).toBe("duplicate_part");
    const clash = without(r, q => run(q, "parts.add", { release: chair(), part: "x1", x: 6, y: 1 }).record), text = storedRecord(clash).text;
    const e = refusal(() => run(clash, "undo", { version: gone }));
    expect([e.code, e.message]).toEqual(["id_taken", expect.stringMatching(/^Undo would put back the person x1 \(.+\), but the scene now has the asset x1 \(.+\) under that id\.$/)]);
    expect(storedRecord(clash).text).toBe(text);
  });
  test("a desk removed, a standing person under its id, then undo of the removal: the person is never replaced", () => {
    let r = run(empty(), "parts.add", { release: chair(), part: "c1", x: 2, y: 2 }).record;
    r = run(r, "parts.add", { release: desk(), part: "x1", x: 6, y: 1 }).record;
    r = run(r, "parts.remove", { part: "x1" }).record;
    const gone = r.doc.version;
    expect(refusal(() => run(r, "person.add", { person: "x1", stand: { x: 5, y: 4, heading: 0 } })).code).toBe("duplicate_part");
    const clash = without(r, q => run(q, "person.add", { person: "x1", stand: { x: 5, y: 4, heading: 0 } }).record);
    const e = refusal(() => run(clash, "undo", { version: gone }));
    expect([e.code, e.message]).toEqual(["id_taken", expect.stringContaining("but the scene now has the person x1")]);
    expect(v(clash).people.map(p => p.id)).toEqual(["x1"]);
  });
  test("a tray removed, a chair under its id, then undo of the removal: the chair is never replaced", () => {
    const tray = { way: "tray", points: [[1, 1, 2.5], [5, 1, 2.5]], section: [0.2, 0.05], carries: ["data"] };
    let r = run(empty(), "parts.add", { release: chair(), part: "c1", x: 2, y: 2 }).record;
    r = run(r, "layer.set", { trays: { T9: tray } }).record;
    r = run(r, "layer.set", { trays: { T9: null } }).record;
    const gone = r.doc.version;
    expect(refusal(() => run(r, "parts.add", { release: chair(), part: "T9", x: 4, y: 3 })).code).toBe("duplicate_part");
    const clash = without(r, q => run(q, "parts.add", { release: chair(), part: "T9", x: 4, y: 3 }).record), before = kinds(clash);
    const e = refusal(() => run(clash, "undo", { version: gone }));
    expect([e.code, e.message]).toEqual(["id_taken", expect.stringContaining("the tray T9, but the scene now has the asset T9")]);
    expect(kinds(clash)).toEqual(before);
  });
  test("a new workstation never takes the ids of a removed one the history names, so an undo never seats a person in another chair", () => {
    let r = run(empty(), "workstation.add", { x: 2, y: 2, yaw: 0 }).record;
    r = run(r, "person.add", { person: "p", seat: "workstation-1-seat" }).record;
    r = run(r, "person.set", { person: "p", stand: { x: 5, y: 4, heading: 0 } }).record;
    const stood = r.doc.version;
    r = run(r, "parts.remove", { part: "workstation-1" }).record;
    const removed = r.doc.version, again = run(r, "workstation.add", { x: 6, y: 1, yaw: 180 });
    expect([again.result.workstation.id, again.result.parts.map((p: AssetPlace) => p.id)]).toEqual(["workstation-2", ["workstation-2-desk", "workstation-2-seat"]]);
    const e = refusal(() => run(again.record, "undo", { version: stood }));
    expect([e.code, e.message]).toEqual(["parent_gone", "Undo version " + removed + " (parts.remove workstation-1), which removed workstation-1-seat, first."]);
  });
  test("an empty seat's add is not undone while a later edit would put its person back into it (m1)", () => {
    let r = run(empty(), "workstation.add", { x: 2, y: 2, yaw: 0 }).record;
    const add = r.doc.version;
    r = run(r, "person.add", { person: "p", seat: "workstation-1-seat" }).record;
    r = run(r, "person.set", { person: "p", stand: { x: 5, y: 4, heading: 0 } }).record;
    const stood = r.doc.version, e = refusal(() => run(r, "undo", { version: add }));
    expect([e.code, e.message]).toEqual(["occupied", "Undo would remove workstation-1-seat, into which a later edit puts p back. Undo version " + stood + " (person.set p) first."]);
    // in that order every step can be undone, back to the empty room
    for (let n = 0; n < 3; n++) r = run(r, "undo").record;
    expect([Object.keys(r.doc.parts), r.doc.lock]).toEqual([["room"], []]);
  });
});

describe("the REVIEW-D-2 fixes", () => {
  const demo = () => newRoom("00000000-0000-4000-8000-0000000000f3", "T", library.catalog, "demo");
  const chair = () => pick("task-chair").id;
  const tray = { way: "tray", points: [[1, 1, 2.5], [5, 1, 2.5]], section: [0.2, 0.05], carries: ["data"] };
  test("every aim form the commands' schema offers is refused plainly or reads back, at a station, in a chair and standing (I-A)", () => {
    const r = demo(), rig = library.catalog.releases.find(x => x.id === at(r, "station-a").release)!;
    const own = rig.members.find(m => m.id.startsWith("S_"))!.id, screen = { part: "desk-a", member: "S_big_screen_L" }, accepted: string[] = [];
    for (const [person, target] of [["operator-a", own], ["operator-d", screen], ["standing-1", screen]] as const) for (const kind of ["hand", "foot"] as const) {
      const { bare, aimed } = aimModes(kind), limb = "left_" + kind;
      for (const form of [...bare.map(mode => ({ mode })), ...aimed.map(mode => ({ mode, target }))]) {
        try {
          const out = run(r, "person.set", { person, aims: { [limb]: form } });
          parseRoom(storedRecord(out.record).text, library.catalog.editions);
          accepted.push(person + " " + limb + " " + form.mode + ("target" in form ? " on" : ""));
        } catch (e) { expect([person, limb, form.mode, (e as RoomError).code]).toEqual([person, limb, form.mode, "invalid_args"]); }
      }
    }
    expect(accepted).toEqual(expect.arrayContaining(["operator-a left_hand rest", "operator-a left_hand rest on", "operator-a left_hand touch on", "operator-a left_foot on on",
      "operator-d left_hand armrest", "operator-d left_hand lap", "operator-d left_hand rest on", "standing-1 left_hand point on"]));
    // armrest and lap are a chair's: at a station they are refused with a plain message
    expect(accepted.filter(a => /^operator-a left_hand (armrest|lap)/.test(a))).toEqual([]);
    expect(refusal(() => run(r, "person.set", { person: "operator-a", aims: { left_hand: { mode: "lap" } } })).message).toContain("for a person on a chair");
    // a standing person's resting hand takes no target: refused plainly, never dropped unseen (REVIEW-D-3 m-5)
    expect(accepted).not.toContain("standing-1 left_hand rest on");
    expect(refusal(() => run(r, "person.set", { person: "standing-1", aims: { left_hand: { mode: "rest", target: screen } } })).message).toContain("takes no target");
  });
  test("an id the retained history names anywhere is never given to a new part: refused with the reason, skipped when generated", () => {
    const stand = { x: 5, y: 4, heading: 0 };
    // added and undone: the undone entry still names it, so it stays taken (no undo can bring it back, the rule is simple)
    let r = run(run(empty(), "person.add", { person: "visitor", stand }).record, "undo").record;
    const e = refusal(() => run(r, "person.add", { person: "visitor", stand }));
    expect([e.code, e.message, e.hint]).toEqual(["duplicate_part", "The undo history still names visitor: a new part never takes its id, so that no undo puts something else back under it.", "Choose another id."]);
    // removed: refused, naming the undo that brings it back
    r = run(run(r, "person.add", { person: "guest", stand }).record, "person.remove", { person: "guest" }).record;
    expect(refusal(() => run(r, "person.add", { person: "guest", stand })).hint).toBe("Choose another id or undo version " + r.doc.version + " (person.remove) to bring it back.");
    // a generated id skips both
    r = run(r, "parts.add", { release: chair(), part: "chair", x: 2, y: 2 }).record;
    r = run(r, "parts.remove", { part: "chair" }).record;
    expect((run(r, "parts.add", { release: chair(), x: 3, y: 3 }).result as { part: { id: string } }).part.id).not.toBe("chair");
  });
  test("a new tray or opening never takes an id the history names as another part, and comes back under its own (I-C)", () => {
    let r = run(empty(), "parts.add", { release: chair(), part: "t1", x: 2, y: 2 }).record;
    r = run(r, "parts.remove", { part: "t1" }).record;
    expect(refusal(() => run(r, "layer.set", { trays: { T1: tray } })).code).toBe("duplicate_part");
    expect(refusal(() => run(r, "room.set", { openings: { "window-1": null, T1: { kind: "window", wall: "wall-0", offset: 4, width: 1 } } })).code).toBe("duplicate_part");
    // a tray removed comes back under its own id; so does a window
    r = run(run(r, "layer.set", { trays: { T9: tray } }).record, "layer.set", { trays: { T9: null } }).record;
    r = run(r, "layer.set", { trays: { T9: tray } }).record;
    r = run(r, "room.set", { openings: { "window-1": null, hatch: { kind: "window", wall: "wall-0", offset: 4, width: 1 } } }).record;
    expect(refusal(() => run(r, "parts.add", { release: chair(), part: "window-1", x: 4, y: 3 })).code).toBe("duplicate_part");
    r = run(r, "room.set", { openings: { hatch: null, "window-1": { kind: "window", wall: "wall-2", offset: 1, width: 1 } } }).record;
    expect(windowOf(v(r))?.id).toBe("window-1");
    // a live part's id is refused for a tray, ignoring case (the one tray-id rule, m-i)
    r = run(r, "parts.add", { release: chair(), part: "c5", x: 4, y: 3 }).record;
    expect(refusal(() => run(r, "layer.set", { trays: { C5: tray } })).code).toBe("duplicate_part");
  });
  test("a refusal that a later edit would be stranded names the newest edit to undo first, also for a swap (m-b, m-c)", () => {
    let r = run(empty(), "workstation.add", { x: 2, y: 2, yaw: 0 }).record;
    const add = r.doc.version, stand = { x: 5, y: 4, heading: 0 };
    r = run(r, "person.add", { person: "p", seat: "workstation-1-seat" }).record;
    r = run(r, "person.set", { person: "p", stand }).record;
    r = run(r, "person.set", { person: "p", stand: { x: 6 } }).record;
    expect(refusal(() => run(r, "undo", { version: add })).message).toContain("Undo version " + r.doc.version + " (person.set p) first.");
    // a desk swapped into a chair, a person seated in it and removed: the swap's undo would leave no seat to put them back in
    let q = run(empty(), "parts.add", { release: pick("operator-desk").id, part: "d1", x: 3, y: 3 }).record;
    q = run(q, "parts.swap", { part: "d1", release: chair() }).record;
    const swap = q.doc.version;
    q = run(run(q, "person.add", { person: "p", seat: "d1" }).record, "person.remove", { person: "p" }).record;
    const e = refusal(() => run(q, "undo", { version: swap }));
    expect([e.code, e.message]).toEqual(["occupied", expect.stringContaining("which cannot seat p, whom a later edit puts back into it. Undo version " + q.doc.version + " (person.remove p) first.")]);
    for (let n = 0; n < 4; n++) q = run(q, "undo").record;
    expect(Object.keys(q.doc.parts)).toEqual(["room"]);
  });
  test("a workstation's id may use the id rule's whole length: its assets' ids keep their suffix (m-f)", () => {
    const id = "w" + "x".repeat(79), out = run(empty(), "workstation.add", { part: id, x: 3, y: 3 });
    expect(out.result.parts.map((p: AssetPlace) => [p.id.length, p.id.slice(-5)])).toEqual([[80, "-desk"], [80, "-seat"]]);
  });
});

describe("the REVIEW-D-COMPLETE-2 fixes", () => {
  // what the scene still names of a part whose history is gone (a round that moved the scene's builds, the 200-entry limit): here the
  // history is dropped by hand
  const forgotten = (r: RoomRecord) => recordOf(r.doc, []);
  const stand = { x: 5, y: 4, heading: 0 }, look = (r: RoomRecord, p: string) => (r.doc.parts[p] as { aims?: { look?: unknown } }).aims?.look;
  test("a new part never takes an id the scene's looks and aims still name: given, it is refused naming them; generated, it is skipped (m-a)", () => {
    let r = run(empty(), "parts.add", { release: pick("video-wall").id, x: 3, y: 1 }).record;
    for (const [person, x] of [["watcher", 5], ["visitor", 6], ["guest", 7]] as const) r = run(r, "person.add", { person, stand: { ...stand, x } }).record;
    const screen = pick("video-wall").members.find(m => m.id.startsWith("S_"))!.id;
    r = run(r, "person.set", { person: "watcher", aims: { look: { part: "video-wall-1", member: screen }, right_hand: { mode: "point", target: { part: "video-wall-1", member: screen } } } }).record;
    r = run(r, "person.set", { person: "visitor", aims: { look: { person: "guest" } } }).record;
    r = forgotten(run(run(r, "parts.remove", { part: "video-wall-1" }).record, "person.remove", { person: "guest" }).record);
    // generated: the next free id
    const added = run(r, "parts.add", { release: pick("video-wall").id, x: 3, y: 1 });
    expect([added.result.part.id, look(added.record, "watcher")]).toEqual(["video-wall-2", { part: "video-wall-1", member: screen }]);
    // given: refused for a part, a person and a workstation, naming what names it
    for (const [id, args] of [["parts.add", { release: pick("video-wall").id, part: "Video-Wall-1", x: 3, y: 1 }], ["person.add", { person: "video-wall-1", stand }], ["workstation.add", { part: "video-wall-1", x: 2, y: 2 }]] as const) {
      const e = refusal(() => run(r, id, args));
      expect([id, e.code, e.message]).toEqual([id, "duplicate_part", expect.stringContaining(" is still named by watcher's look and right hand")]);
    }
    // a look at a person names it too
    expect(refusal(() => run(r, "person.add", { person: "guest", stand })).message).toContain("guest is still named by visitor's look");
    expect(refusal(() => run(r, "parts.add", { release: pick("video-wall").id, part: "video-wall-1", x: 3, y: 1 })).message).toBe(
      "video-wall-1 is still named by watcher's look and right hand: a new part never takes over what waits for an earlier one.");
  });
  test("a workstation's desk and seat ids skip what the scene still names (m-a)", () => {
    let r = run(empty(), "workstation.add", { x: 3, y: 3 }).record;
    const screen = library.catalog.releases.find(x => x.id === at(r, "workstation-1-desk").release)!.members.find(m => m.id.startsWith("S_"))!.id;
    r = run(run(r, "person.add", { person: "p", stand }).record, "person.set", { person: "p", aims: { look: { part: "workstation-1-desk", member: screen } } }).record;
    r = forgotten(run(r, "parts.remove", { part: "workstation-1" }).record);
    const made = run(r, "workstation.add", { x: 3, y: 3 });
    expect([made.result.workstation.id, ...made.result.parts.map((p: AssetPlace) => p.id), look(made.record, "p")])
      .toEqual(["workstation-1", "workstation-1-desk-1", "workstation-1-seat", { part: "workstation-1-desk", member: screen }]);
  });
});

describe("undo in any order restores the release a part stood on (REVIEW-D I2)", () => {
  test("two chairs on a retained build, removed one by one, undone in either order: both on that build, never the current one", () => {
    const chair = pick("task-chair"), old = earlier("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c1", x: 2, y: 2 }).record;
    r = run(r, "parts.add", { release: chair.id, part: "c2", x: 4, y: 2 }).record;
    r = parseRoom(storedRecord({ ...r, doc: { ...r.doc, lock: [{ id: old.release.id, digest: old.release.digest }] } }).text, library.catalog.editions);
    r = run(r, "parts.remove", { part: "c1" }).record; const v1 = r.doc.version;
    r = run(r, "parts.remove", { part: "c2" }).record; const v2 = r.doc.version;
    expect(r.history.at(-2)!.lock).toBeUndefined();
    for (const order of [[v2, v1], [v1, v2]]) {
      let q = r;
      const placed = order.map(v => { const u = run(q, "undo", { version: v }); q = u.record; return u.result.placed; });
      expect(placed.flat().map((p: { build: string }) => p.build)).toEqual([old.pin, old.pin]);
      expect(q.doc.lock).toEqual([{ id: old.release.id, digest: old.release.digest }]);
      expect([at(q, "c1").release, at(q, "c2").release]).toEqual([old.pin, old.pin]);
    }
  });
  test("when the history does not record the release, undo refuses and never takes the current one", () => {
    const chair = pick("task-chair");
    let r = run(empty(), "parts.add", { release: chair.id, part: "c1", x: 2, y: 2 }).record;
    r = run(r, "parts.remove", { part: "c1" }).record;
    const last = r.history.at(-1)!, forged = { ...r, history: [...r.history.slice(0, -1), { ...last, lock: undefined }] };
    const e = refusal(() => run(forged, "undo"));
    expect([e.code, e.message]).toEqual(["missing_release", expect.stringContaining("the history does not record the release")]);
  });
});

describe("a stored scene that is malformed is reported, never thrown on (REVIEW-D m2, m3)", () => {
  test("malformed aims", () => {
    const base = JSON.parse(storedRecord(newRoom("00000000-0000-4000-8000-0000000000f2", "T", library.catalog, "demo")).text);
    const standing = Object.entries(base.scene.parts).find(([, p]) => (p as { kind?: string }).kind === "person" && (p as { aims?: unknown }).aims)![0];
    for (const bad of [true, { look: true }, { look: { part: "x" } }, { left_hand: { mode: "point" } }, { feet: {} }]) {
      const d = structuredClone(base);
      d.scene.parts[standing].aims = bad;
      const e = refusal(() => parseRoom(JSON.stringify(d), library.catalog.editions));
      expect([e.code, e.message]).toEqual(["invalid_scene", expect.stringContaining(standing + ": aims is")]);
    }
  });
  test("no record, or no JSON", () => {
    for (const text of ["undefined", "", "{\"record\":1}", "null"]) expect(refusal(() => parseRoom(text, library.catalog.editions)).code).toBe("unsupported_format");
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

describe("history on the tree: DESIGN-v6 section 7's gate scenes (D2)", () => {
  const demo = () => newRoom("00000000-0000-4000-8000-0000000000f4", "T", library.catalog, "demo");
  /** The stored scene as serialised JSON, key order included, without its revision (every undo writes a new one). */
  const text = (r: RoomRecord) => { const { version: _, ...doc } = r.doc; return JSON.stringify(doc); };
  const seated = (r: RoomRecord) => {
    const ws = r.doc.parts["workstation-a"] as WorkstationPart, [chair, seat] = Object.entries(ws.parts).find(([, p]) => p.parts)!;
    return { chair, person: Object.keys(seat.parts!)[0]! };
  };
  test("a workstation moved after an edit to its person, then undo of each in turn, in both orders", () => {
    for (const personFirst of [true, false]) {
      let r = demo();
      const start = text(r), { person } = seated(r);
      r = run(r, "person.set", { person, label: "Operator, renamed" }).record;
      const edited = text(r), v1 = r.doc.version;
      r = run(r, "parts.move", { part: "workstation-a", x: (r.doc.parts["workstation-a"] as WorkstationPart).at.pos[0] + 0.5 }).record;
      const v2 = r.doc.version, moved = (r.doc.parts["workstation-a"] as WorkstationPart).at.pos[0];
      if (personFirst) {
        r = run(r, "undo", { version: v1 }).record;
        // the person's label is back, and it is still in its chair of the moved workstation
        expect([seated(r).person, (r.doc.parts["workstation-a"] as WorkstationPart).at.pos[0]]).toEqual([person, moved]);
        expect(JSON.stringify(r.doc).includes("Operator, renamed")).toBe(false);
        r = run(r, "undo", { version: v2 }).record;
      } else {
        r = run(r, "undo", { version: v2 }).record;
        expect(text(r)).toBe(edited);
        r = run(r, "undo", { version: v1 }).record;
      }
      expect([personFirst, text(r)]).toEqual([personFirst, start]);
    }
  });
  test("a cascade remove and its one-step undo, compared as serialised JSON", () => {
    let r = demo();
    const start = text(r), { person } = seated(r);
    const out = run(r, "parts.remove", { part: "workstation-a" });
    expect(out.result.people.map((p: { id: string }) => p.id)).toEqual([person]);
    r = run(out.record, "undo").record;
    expect(text(r)).toBe(start);
  });
});
