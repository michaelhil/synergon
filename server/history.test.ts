// The undo history's bounds (campaign B1): a public scene is never locked by its own history, the stored file stays small, and
// what is stored opens in the releases before this one. Both wrong ways to do it (data review S7) are held here as refused.
import { testEditions } from "./test-editions.ts";
import { readStored, storedForm } from "./test-stored.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_EDITIONS, type RoomCatalog, type RoomRelease, type RoomScene } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { LIMITS } from "./limits.ts";
import { HISTORY_BYTES, HISTORY_KEEP, newRoom, parseRoom, ROOM_HISTORY, roomCommand, storedRecord, type RoomRecord } from "./room-model.ts";

const box: RoomRelease = { id: "box@1#aaa", label: "Box", asset: "box", version: "1", digest: "aaa", modelUrl: "/a", manifestUrl: "/b", anchor: [0, 0, 0], kind: "furniture",
  members: [], joints: [], footprint: { min: [-.3, -.3], max: [.3, .3] } };
const catalog: RoomCatalog = { editions: NO_EDITIONS, releases: [box], point: () => [0, 0, 0] };
catalog.editions = testEditions(catalog);   // one release per build: a scene can lock what it places
/** A cabling block of about `paths` × 1.5 KB. */
const trays = (paths: number, n: number) => Object.fromEntries(Array.from({ length: paths }, (_, p) => ["T" + p, { kind: "tray", label: "Tray " + p,
  points: Array.from({ length: 40 }, (_, k) => [1 + (k * 7 + n) % 60 / 10.1, 1.123456 + p / 100, -0.2]), section: [0.3, 0.06], carries: ["data"] }]));
const edit = (r: RoomRecord, paths: number, n: number) => roomCommand(r, catalog, { id: "layer.set", args: { paths: trays(paths, n) } }).record;
const size = (r: unknown) => Buffer.byteLength(JSON.stringify(r));

const dirs: string[] = [], apis: ReturnType<typeof createRoomApi>[] = [];
afterEach(() => { for (const a of apis.splice(0)) a.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
async function publicScene() {
  const dir = mkdtempSync(join(tmpdir(), "synergon-history-")); dirs.push(dir);
  let api = createRoomApi({ dataDir: dir, catalog, publicMode: true }); apis.push(api);
  const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
  const scene: string = (await post("projects/command", { id: "workspace.create", args: {} })).scene;
  const file = join(dir, "projects", (readdirSync(join(dir, "projects"), { recursive: true }) as string[]).find(f => f.endsWith(scene + ".json"))!);
  return { file, command: (id: string, args: object = {}) => post("scenes/" + scene + "/command", { id, args }), stored: () => JSON.parse(readFileSync(file, "utf8")),
    restart() { apis.pop()!.close(); api = createRoomApi({ dataDir: dir, catalog, publicMode: true }); apis.push(api); } };
}

describe("the undo history of a stored scene", () => {
  test("250 cabling edits of a furnished room's size are all taken, the file stays bounded, and Undo works all along", async () => {
    const s = await publicScene();
    for (let n = 0; n < 250; n++) expect((await s.command("layer.set", { paths: trays(6, n) })).ok).toBe(true);
    expect(size(trays(6, 0))).toBeGreaterThan(5000);       // the demo's cabling block is 6.6 KB
    const { record } = s.stored(), kept = record.history.length;
    expect(statSync(s.file).size).toBeLessThan(HISTORY_BYTES + 64 * 1024);
    expect(kept).toBeGreaterThan(50); expect(kept).toBeLessThan(ROOM_HISTORY);
    expect(record.historyStart).toBe(250 - kept);
    s.restart();
    const before = s.stored().record.scene.parts, undone = await s.command("undo");
    expect([undone.ok, undone.version]).toEqual([true, 251]);
    expect(s.stored().record.scene.parts).not.toEqual(before);
    expect((await s.command("undo", { version: 3 })).error.code).toBe("undo_unavailable");
  });
  test("ordinary edits keep all of their 200 undo steps, and nothing is added to such a file", async () => {
    let r = newRoom("00000000-0000-4000-8000-0000000000b1", "T", catalog);
    r = roomCommand(r, catalog, { id: "instances.add", args: { release: box.id, instance: "box-a", x: 1, y: 1 } }).record;
    for (let n = 0; n < 210; n++) r = roomCommand(r, catalog, { id: "instances.move", args: { instance: "box-a", x: 1 + n / 100 } }).record;
    const { record, text } = storedRecord(r, catalog.editions);
    expect(record).toBe(r);
    expect(record.history.length).toBe(ROOM_HISTORY);
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(storedForm(r, catalog.editions))));
    expect(parseRoom(text, catalog.editions).historyStart).toBeUndefined();
  });
  test("the newest 20 edits are kept whatever they weigh", () => {
    let r = newRoom("00000000-0000-4000-8000-0000000000b2", "T", catalog);
    for (let n = 0; n < 30; n++) r = storedRecord(edit(r, 60, n), catalog.editions).record;
    expect(size(r.history.at(-1))).toBeGreaterThan(HISTORY_BYTES / HISTORY_KEEP);
    expect([r.history.length, r.historyStart]).toEqual([HISTORY_KEEP, 10]);
    expect(parseRoom(storedRecord(r, catalog.editions).text, catalog.editions).scene.version).toBe(30);
  });
  test("refused design 1: dropping the oldest entries without historyStart makes the scene unreadable, here and in every earlier release", () => {
    let r = newRoom("00000000-0000-4000-8000-0000000000b3", "T", catalog);
    for (let n = 0; n < 120; n++) r = edit(r, 6, n);
    const { record, text } = storedRecord(r, catalog.editions), { historyStart: _, ...without } = JSON.parse(text);
    expect(record.history.length).toBeLessThan(120);
    expect(() => parseRoom(JSON.stringify(without), catalog.editions)).toThrow(/incomplete/);
    // and with it the scene goes on for as many edits as anyone makes
    let next = parseRoom(text, catalog.editions);
    for (let n = 0; n < 250; n++) next = parseRoom(storedRecord(edit(next, 1, n), catalog.editions).text, catalog.editions);
    expect(next.scene.version).toBe(370);
  });
  test("refused design 2: not counting the history without capping it stores 18 MB for one scene", () => {
    let uncapped = newRoom("00000000-0000-4000-8000-0000000000b4", "T", catalog), capped = uncapped;
    for (let n = 0; n < ROOM_HISTORY; n++) { uncapped = edit(uncapped, 60, n); capped = storedRecord(edit(capped, 60, n), catalog.editions).record; }
    expect(size(uncapped)).toBeGreaterThan(15 * 1024 * 1024);
    expect(size(capped)).toBeLessThan(2.5 * 1024 * 1024);      // 20 entries of the largest block a command takes, and the scene
    expect(uncapped.scene).toEqual(capped.scene);
  });
  test("a scene the release before had locked (its history counted against the limit) takes edits again", async () => {
    const s = await publicScene(), start = s.stored();
    let r: RoomRecord = readStored(start.record, catalog.editions);
    for (let n = 0; n < 190; n++) r = edit(r, 6, n);
    writeFileSync(s.file, JSON.stringify({ ...start, sourceRevision: r.scene.version, record: storedForm(r, catalog.editions) }));
    expect(statSync(s.file).size).toBeGreaterThan(1024 * 1024);
    expect((await s.command("undo")).ok).toBe(true);
    expect((await s.command("layer.set", { floor: { void: 0.3 } })).ok).toBe(true);
    expect(statSync(s.file).size).toBeLessThan(HISTORY_BYTES + 64 * 1024);
  });
  test("the public limit still holds for the scene itself, and such a scene may be made smaller", async () => {
    const s = await publicScene(), start = s.stored();
    const scene: RoomScene = { ...readStored(start.record, catalog.editions).scene, instances: [{ id: "huge", label: "x".repeat(LIMITS.sceneBytes), release: box.id, x: 1, y: 1, yaw: 0, pose: {} }, { id: "box-a", label: "Box", release: box.id, x: 3, y: 3, yaw: 0, pose: {} }] };
    writeFileSync(s.file, JSON.stringify({ ...start, record: storedForm({ scene, history: [] }, catalog.editions) }));
    expect((await s.command("instances.move", { instance: "box-a", x: 3.55555 })).error.code).toBe("scene_limit");
    expect((await s.command("instances.remove", { instance: "huge" })).ok).toBe(true);
    expect((await s.command("instances.move", { instance: "box-a", x: 3.5 })).ok).toBe(true);
    const many = { ...scene, instances: Array.from({ length: LIMITS.sceneInstances }, (_, n) => ({ id: "box-" + n, label: "Box", release: box.id, x: 1 + n % 60 / 10, y: 1 + n % 40 / 10, yaw: 0, pose: {} })) };
    writeFileSync(s.file, JSON.stringify({ ...start, record: storedForm({ scene: many, history: [] }, catalog.editions) }));
    expect((await s.command("instances.add", { release: box.id, x: 2, y: 2 })).error.code).toBe("scene_limit");
    expect((await s.command("instances.move", { instance: "box-1", x: 2 })).ok).toBe(true);
  });
});
