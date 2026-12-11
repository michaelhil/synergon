// Stored scenes follow the current builds of their assets, and the builds nothing names any more are deleted: what a person
// placed is all there afterwards, what cannot be moved stays with its build, and every step may be interrupted.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Manifest } from "../shared/manifest.ts";
import { editionOf, sceneReleases } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { currentBuilds, followDoc } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { assetRoles, loadRoomLibrary } from "./room-library.ts";
import { openPublicRoomLibrary, releaseLibrary } from "./room-public-library.ts";
import { addEmbedded, releasesFolder } from "./room-releases.ts";
import { canonical, releaseDigest, type Release } from "../shared/components/src/index.ts";
import { readStored, viewOf } from "./test-stored.ts";
import { FLOOR, isPerson, lockOrder, type AssetPart, type PersonPart, type SceneConnection, type SceneDoc } from "../shared/scene.ts";
import type { SceneView, ViewAsset } from "../shared/scene-view.ts";
import { newRoom, parseRoom, recordOf, sceneView, storedRecord, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
type Catalogue = Pick<Library, "catalog">;
const root = mkdtempSync(join(tmpdir(), "synergon-house-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const current = (lib: Catalogue, asset: string, version = "1") => lib.catalog.releases.find(r => r.asset === asset && r.version === version && !r.retained)!;
/** An earlier build of a current edition: the same files with another description. */
function earlier(lib: Library, asset: string, change: (m: Manifest) => void, version = "1") {
  const now = current(lib, asset, version), inventory = JSON.parse(lib.files.get(servedAt(now, "inventory.json"))!.toString()) as { path: string }[];
  const payload = new Map(inventory.map(f => [f.path, Buffer.from(lib.files.get(servedAt(now, f.path))!)])), manifest = JSON.parse(payload.get("manifest.json")!.toString());
  change(manifest); payload.set("manifest.json", Buffer.from(JSON.stringify(manifest)));
  const { digest } = releaseInventory(payload), pin = asset + "@" + version + "#" + digest;
  lib.install(pin, payload);
  lib.catalog.releases.find(r => r.id === pin)!.retained = true;
  // its release, as the archive's release store keeps one for every build it has (the current one's, of this build)
  const release = { ...structuredClone(lib.catalog.editions.of(now.id)!), build: pin } as Release;
  release.digest = releaseDigest(release);
  addEmbedded(lib.catalog.editions, [{ pin, release }]);
  return { pin, digest, payload, release };
}
/** A scene of parts (a copy) with its edition's lock entry of a build's release in it: every asset and person of that
 *  edition stands on the build. */
const locked = (d: SceneDoc, pin: string): SceneDoc => {
  const r = library.catalog.editions.of(pin)!, c = structuredClone(d);
  c.lock = lockOrder([...c.lock.filter(e => e.id !== r.id), { id: r.id, digest: r.digest }]);
  return c;
};
/** A scene of parts (a copy) on the given builds of its editions. */
const pinTo = (d: SceneDoc, ...pins: string[]) => pins.reduce(locked, d);
const demo = () => newRoom("00000000-0000-4000-8000-0000000000e1", "T", library.catalog, "demo");
/** A record of a scene of parts built by hand, with no history. */
const recordAt = (d: SceneDoc) => recordOf(d, [], library.catalog.editions);
const view = (r: Pick<RoomRecord, "doc">) => viewOf(r, library.catalog);
/** A scene of parts without its revision and its lock: what was placed, apart from the builds the lock pins. */
const bareDoc = (d: SceneDoc) => ({ ...structuredClone(d), version: 0, lock: [] });
/** A view's assets without their builds. */
const placed = (v: SceneView) => v.assets.map(a => ({ ...a, release: "" }));
/** A view's asset as a flat scene's instance (without its place in the tree). */
const flatAsset = ({ parent: _parent, path: _path, ...a }: ViewAsset) => a;
const releasesIn = (v: SceneView) => sceneReleases(v.assets, v.people);
/** A view's assets and people without their builds: where everything is, apart from the builds the lock pins. */
const placedBare = (v: SceneView) => ({ assets: placed(v), people: structuredClone(v.people).map(p => { if (p.stand) p.stand.release = ""; if (p.sit) p.sit.release = ""; return p; }) });
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };

describe("a scene on the current builds", () => {
  test("everything placed stays: placement, adjustments, people and their aims, cables; only the pins change, as one revision", () => {
    const rig = earlier(library, "rig-b", m => { m.title += " (earlier)"; }), desk = earlier(library, "operator-desk", m => { m.title += " (earlier)"; });
    const was = pinTo(demo().doc, rig.pin, desk.pin), before = structuredClone(was);
    const start = recordAt(was), startDoc = structuredClone(start.doc);
    const { record, limited } = currentBuilds(start, library.catalog);
    expect(limited).toBe(0);
    expect(was).toEqual(before);
    expect(start.doc).toEqual(startDoc);
    expect(bareDoc(record.doc)).toEqual(bareDoc(start.doc));
    const isCurrent = (p: string) => library.catalog.editions.current(editionOf(p))?.build === p;
    expect(releasesIn(view(start)).every(isCurrent)).toBe(false);
    expect(releasesIn(view(record)).every(isCurrent)).toBe(true);
    expect([record.doc.version, record.history.map(e => e.command)]).toEqual([1, ["builds.current"]]);
    // it opens, Undo does not offer the move, and a second pass changes nothing
    expect(parseRoom(storedRecord(record).text, library.catalog.editions).doc).toEqual(readStored(JSON.parse(storedRecord(record).text), library.catalog.editions).doc);
    expect(placed(view(parseRoom(storedRecord(record).text, library.catalog.editions)))).toEqual(placed(view(record)));
    expect(refusal(() => roomCommand(record, library.catalog, { id: "undo" })).code).toBe("undo_unavailable");
    expect(currentBuilds(record, library.catalog).record).toBe(record);
    // a build that is lost already (a damaged archive: its release is known, its build did not load) does not lock its
    // scenes: they open again on the current one
    const gone = earlier(library, "rig-b", m => { m.title += " (lost)"; }), doc = pinTo(demo().doc, gone.pin);
    const without = { ...library.catalog, releases: library.catalog.releases.filter(r => r.id !== gone.pin) };
    const lost = followDoc(doc, without).doc, unpinned = demo();
    expect(bareDoc(lost)).toEqual(bareDoc(unpinned.doc));
    expect(releasesIn(view({ doc: lost }))).toEqual(releasesIn(view(unpinned)));
  });
  test("a value beyond the new limits is set to the limit and counted; what the new build lacks keeps the scene as it is", () => {
    const high = earlier(library, "operator-desk", m => { m.joints.find(j => j.id === "J_desk_height")!.upper = 0.9; });
    /** An empty room with one desk on the given build. */
    const add = (pin: string, pose: AssetPart["pose"]): SceneDoc => {
      const d = newRoom("00000000-0000-4000-8000-0000000000e2", "T", library.catalog).doc;
      d.parts.desk = { is: editionOf(pin), label: "Desk", at: { pos: [4, 3, 0], turn: 30, frame: FLOOR }, pose };
      return pinTo(d, pin);
    };
    const upper = current(library, "operator-desk").joints.find(j => j.id === "J_desk_height")!.upper, moved = followDoc(add(high.pin, { J_desk_height: 0.85 }), library.catalog);
    expect([moved.counts.limited, flatAsset(view(moved).assets[0]!)]).toEqual([1, { id: "desk", label: "Desk", release: current(library, "operator-desk").id, x: 4, y: 3, yaw: 30, pose: { J_desk_height: upper } }]);
    const named = earlier(library, "operator-desk", m => { m.title += " (with another joint)"; });
    expect(refusal(() => followDoc(add(named.pin, { J_gone: 0.1 }), library.catalog)).message).toContain('desk: operator-desk@1 has no property "J_gone"');
    // an edition this installation no longer ships (a lock entry that opens nothing here, of an edition with no current build)
    const doc = add(named.pin, {});
    doc.lock = [{ ...doc.lock[0]!, id: "old-desk@1" }]; (doc.parts.desk as { is: string }).is = "old-desk@1";
    expect(refusal(() => followDoc(doc, library.catalog)).message).toContain("not shipped any more");
  });
  test("a person's aim, a screen with content and a cable that would find nothing keep the scene as it is", () => {
    const wall = earlier(library, "video-wall", m => { m.surfaces.push({ ...m.surfaces[0]!, id: "S_second" }); m.title += " (two screens)"; });
    const rig = earlier(library, "rig-b", m => { const d = m.datums.find(d => d.port)!; m.datums.push({ ...structuredClone(d), id: "D_port_second" }); m.title += " (two ports)"; });
    const scene = pinTo(demo().doc, wall.pin, rig.pin);
    expect(followDoc(scene, library.catalog).doc).not.toBe(scene);
    // the first standing person (people stand at the root)
    const looking = structuredClone(scene);
    (Object.values(looking.parts).find(p => isPerson(p) && p.at !== undefined) as PersonPart).aims = { look: { part: "wall-display", member: "S_second" } };
    expect(refusal(() => followDoc(looking, library.catalog)).message).toContain('wall-display: video-wall@1 has no frame "S_second"');
    const showing: SceneDoc = { ...structuredClone(scene), content: { sources: { page: { kind: "page", url: "https://example.org/", label: "x" } }, shows: { "wall-display": { S_second: { source: "page" } } } } };
    expect(refusal(() => followDoc(showing, library.catalog)).message).toContain('wall-display: video-wall@1 has no frame "S_second"');
    const cabled = structuredClone(scene), connections: Record<string, SceneConnection> = cabled.connections!;
    Object.values(connections).find(c => c.b.part === "station-a")!.b.port = "D_port_second";
    expect(refusal(() => followDoc(cabled, library.catalog)).message).toContain('station-a: rig-b@1 has no port "D_port_second"');
  });
  test("a round to new builds clears the undo history: the stored text names no earlier build, and undo answers nothing to undo", () => {
    const rig = earlier(library, "rig-b", m => { m.title += " (a)"; });
    let r: RoomRecord = recordAt(pinTo(demo().doc, rig.pin));
    const was = { ...library.catalog, releases: library.catalog.releases.map(x => ({ ...x, retained: x.id !== rig.pin && x.asset === "rig-b" ? true : undefined })) };
    const go = (id: string, args: object) => { r = roomCommand(r, was, { id, args }).record; };
    const joint = current(library, "rig-b").joints.find(j => j.type !== "ball" && !j.locked)!;
    go("parts.move", { part: "station-a", x: 4 }); go("pose.set", { part: "station-a", member: joint.id, value: joint.upper });
    const { record } = currentBuilds(r, library.catalog), text = storedRecord(record).text;
    for (const pin of [rig.digest, rig.release.digest]) expect(text).not.toContain(pin);
    const u = parseRoom(text, library.catalog.editions);
    expect([u.history.map(e => e.command), u.historyStart]).toEqual([["builds.current"], r.doc.version]);
    expect(refusal(() => roomCommand(u, library.catalog, { id: "undo" })).message).toBe("Nothing to undo. Undo history cleared: the assets moved to new releases.");
    // the scene itself is the one edited, on the current build
    expect(view(u).byId.get("station-a")!.x).toBe(4);
  });
  test("an adjustment at a limit the current build has too is kept by a round, and the history is cleared (REVIEW-D m10)", () => {
    const high = earlier(library, "operator-desk", m => { m.joints.find(j => j.id === "J_desk_height")!.upper = 0.9; m.title += " (higher)"; });
    const upper = current(library, "operator-desk").joints.find(j => j.id === "J_desk_height")!.upper, go = (r: RoomRecord, id: string, args: object) => roomCommand(r, library.catalog, { id, args }).record;
    let r = go(newRoom("00000000-0000-4000-8000-0000000000e4", "T", library.catalog), "parts.add", { release: current(library, "operator-desk").id, part: "desk", x: 4, y: 3 });
    r = parseRoom(storedRecord({ ...r, doc: { ...r.doc, lock: [{ id: high.release.id, digest: high.release.digest }] } }).text, library.catalog.editions);
    r = go(r, "pose.set", { part: "desk", member: "J_desk_height", value: 0.85, allowAssumed: true });
    r = go(r, "pose.set", { part: "desk", member: "J_desk_height", value: upper, allowAssumed: true });
    expect(r.history.map(e => e.command)).toEqual(["parts.add", "pose.set", "pose.set"]);
    const { record } = currentBuilds(r, library.catalog);
    expect([view(record).assets[0]!.release, view(record).assets[0]!.pose]).toEqual([current(library, "operator-desk").id, { J_desk_height: upper }]);
    expect([record.history.map(e => e.command), record.historyStart]).toEqual([["builds.current"], record.doc.version - 1]);
  });
  test("placing an asset by an older pin, also of a deleted build, gives the current build", () => {
    const pin = current(library, "task-chair").id, added = roomCommand(demo(), library.catalog, { id: "parts.add", args: { release: "task-chair@1#" + "0".repeat(64) } });
    expect((added.result as { part: ViewAsset }).part.release).toBe(pin);
  });
});


describe("a round of housekeeping", () => {
  // each test its own data folder with its own library: the archive must lie in the data folder. The public server's library
  // (a release folder, its archive with receipts), or the local one, which is built from source and takes 5 s.
  let n = 0, rig: ReturnType<typeof earlier>, desk: ReturnType<typeof earlier>, wall: ReturnType<typeof earlier>, deskX: ReturnType<typeof earlier>;
  const release = join(root, "release");
  beforeAll(() => {
    rig = earlier(library, "rig-b", m => { m.title += " (a build before)"; }); desk = earlier(library, "operator-desk", m => { m.title += " (unused)"; });
    // builds with a screen the current ones lack: a scene that aims at it stays on them
    wall = earlier(library, "video-wall", m => { m.surfaces.push({ ...m.surfaces[0]!, id: "S_second" }); m.title += " (a second screen)"; });
    deskX = earlier(library, "operator-desk", m => { m.surfaces.push({ ...m.surfaces[0]!, id: "S_extra" }); m.title += " (an extra screen)"; });
    const shipped = library.catalog.releases.filter(r => !r.retained);
    for (const [name, bytes] of library.onDisk()) if (shipped.some(r => name.startsWith(r.digest))) { const path = join(releaseLibrary(release), name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); }
    writeFileSync(join(release, "server", "room-catalog.json"), JSON.stringify(shipped.map(({ id, digest }) => ({ id, digest }))));
    writeFileSync(join(release, "server", "room-roles.json"), JSON.stringify(assetRoles()));
    writeFileSync(join(release, "server", "room-releases.json"), JSON.stringify(library.shipped));
  });
  /** `damage`: the earlier rig build's (or `damaged`'s) release record cannot be read ("release"), or its folder cannot be loaded ("build"). */
  async function installation(publicMode = false, local = false, damage?: "release" | "build", more: ReturnType<typeof earlier>[] = [], damaged?: ReturnType<typeof earlier>) {
    const dir = join(root, "data-" + n++), folder = join(dir, local ? "library-archive" : "public-library-v1");
    const put = (b: { digest: string; pin: string; payload: Map<string, Buffer>; release: Release }) => {
      for (const [name, bytes] of b.payload) { const path = join(folder, b.digest, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); }
      mkdirSync(releasesFolder(folder), { recursive: true }); writeFileSync(join(releasesFolder(folder), b.release.digest + ".json"), canonical(b.release));
      if (local) { writeFileSync(join(folder, b.digest, ".pin"), b.pin); rmSync(join(folder, b.digest, "inventory.json")); return; }
      mkdirSync(join(folder, "pins"), { recursive: true });
      writeFileSync(join(folder, "pins", createHash("sha256").update(b.pin).digest("hex") + ".json"), JSON.stringify({ id: b.pin, digest: b.digest }));
    };
    put(rig); put(desk); more.forEach(put);
    if (damage === "release") writeFileSync(join(releasesFolder(folder), (damaged ?? rig).release.digest + ".json"), "{\"damaged\":");
    if (damage === "build") writeFileSync(join(folder, (damaged ?? rig).digest, "manifest.json"), "{\"damaged\":");
    const lib = local ? await loadRoomLibrary(join(dir, "build")) : openPublicRoomLibrary(release, dir);
    let api = createRoomApi({ dataDir: dir, catalog: lib.catalog, publicMode });
    const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
    const get = async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>;
    /** A scene as the state route serves it (its scene of parts), and its view on this installation. */
    const state = async (id: string) => await get("scenes/" + id + "/state") as SceneDoc;
    const viewAt = async (id: string) => sceneView(await state(id), lib.catalog.editions);
    const project = (id: string, args: object = {}) => post("projects/command", { id, args });
    const made = await project("workspace.create", { template: "demo" }), scene: string = made.scene;
    const under = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? under(join(d, e.name)) : [join(d, e.name)]);
    const file = (id: string) => under(join(dir, "projects")).find(f => f.endsWith("scenes/" + id + ".json"))!;
    /** The scene as a release before stored it: its lock on the earlier rig's release. Returns its scene of parts as read. */
    const age = (id: string, on = rig) => {
      const d = JSON.parse(readFileSync(file(id), "utf8"));
      const pin = (p: { id: string }) => p.id === on.release.id ? { id: on.release.id, digest: on.release.digest } : p;
      d.record.scene.lock = d.record.scene.lock.map(pin);
      writeFileSync(file(id), JSON.stringify(d)); return readStored(d.record, lib.catalog.editions).doc;
    };
    return { dir, lib, rig, desk, get, post, state, viewAt, project, made, scene, file, age, under, api: () => api, archived: (d: string) => existsSync(join(folder, d)),
      restart() { api.close(); api = createRoomApi({ dataDir: dir, catalog: lib.catalog, publicMode }); }, close() { api.close(); } };
  }
  test("the scenes move, the unused builds go, and so does release B's copy of the projects; done again it changes nothing", async () => {
    const s = await installation(true), before = s.age(s.scene), was = sceneView(before, s.lib.catalog.editions);
    for (const name of ["before-2026-12-02T22-00-00-000Z", ".before-stage"]) { mkdirSync(join(s.dir, name, "projects"), { recursive: true }); writeFileSync(join(s.dir, name, "projects", "old.json"), s.rig.digest); }
    expect(await s.api().tidy()).toEqual({ moved: 1, limited: 0, renamed: 0, stay: 0, open: 0, deleted: 2, kept: 0, unread: false, done: true });
    const now = await s.state(s.scene);
    expect(bareDoc(now)).toEqual(bareDoc(before));
    expect(placedBare(sceneView(now, s.lib.catalog.editions))).toEqual(placedBare(was));
    expect(now.version).toBe(1);
    expect([s.archived(s.rig.digest), s.archived(s.desk.digest)]).toEqual([false, false]);
    expect((await s.get("catalog")).releases.length).toBe(12);
    expect((await s.get("catalog")).releases.some((r: { retained?: boolean }) => r.retained)).toBe(false);
    // the people's files are served at their own address, also after the other build with the same people went
    const rig = current(s.lib, "rig-b");
    expect(rig.peopleUrl).toMatch(/^\/api\/library\/[0-9a-f]{64}\/$/);
    expect(rig.peopleUrl).not.toContain(rig.digest);
    expect(s.lib.files.has(rig.peopleUrl + "operator-m/operator-m.avatar.json")).toBe(true);
    expect(s.lib.files.has("/api/library/" + rig.digest + "/manikin/operator-m/operator-m.avatar.json")).toBe(false);
    expect(readdirSync(s.dir).filter(f => f.includes("before-"))).toEqual([]);
    const files = s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    expect(await s.api().tidy()).toEqual({ moved: 0, limited: 0, renamed: 0, stay: 0, open: 0, deleted: 0, kept: 0, unread: false, done: true });
    expect(s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"))).toEqual(files);
    // what the public health page may say: not how much there was to move
    expect((await s.get("health")).store.house).toEqual({ stay: false, limited: false, kept: 0, unread: false, done: true, scenesOpen: false, round: 2 });
    s.close();
  }, 60_000);
  test("a release record that cannot be read: a round deletes nothing, and the health says why (DESIGN-v6 section 7's gate scene, REVIEW-D B2)", async () => {
    const s = await installation(true, false, "release");
    s.age(s.scene);
    expect(readFileSync(s.file(s.scene), "utf8")).toContain(s.rig.release.digest);
    expect((s.lib as { health(): { releases: { skipped: number } } }).health().releases.skipped).toBe(1);
    // the scene opens read-only, with the reason
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toContain("This scene opens read-only");
    expect(await s.api().tidy()).toMatchObject({ deleted: 0, kept: 2, unread: true, done: false });
    expect([s.archived(s.rig.digest), s.archived(s.desk.digest)]).toEqual([true, true]);
    expect((await s.get("health")).store.house).toMatchObject({ unread: true, done: false, kept: 2 });
    // repaired while the server runs: the next round reads it, without a restart (REVIEW-D-2 m-g), and follows the scene
    writeFileSync(join(releasesFolder(s.lib.catalog.archive!.folder), s.rig.release.digest + ".json"), canonical(s.rig.release));
    expect(await s.api().tidy()).toMatchObject({ moved: 1, deleted: 2, unread: false, done: true });
    expect((await s.get("health")).store.house).toMatchObject({ unread: false, done: true });
    s.close();
  }, 60_000);
  test("while a release record cannot be read a round follows no scene, so no history is cleared for a fault that is repaired (REVIEW-D-COMPLETE-2 m-d)", async () => {
    // the wall's earlier release cannot be read; the scene stands on the earlier rig (readable) and its history carries the
    // earlier wall, removed while it stood on that build: a round would follow the scene and end the history at the removal
    const s = await installation(false, false, "release", [wall], wall);
    const display = (await s.viewAt(s.scene)).assets.find(i => i.release.startsWith("video-wall@1#"))!.id;
    expect((await s.post("scenes/" + s.scene + "/command", { id: "parts.remove", args: { part: display } })).error).toBeUndefined();
    s.age(s.scene);
    const d = JSON.parse(readFileSync(s.file(s.scene), "utf8")), entry = d.record.history.at(-1);
    entry.lock.dropped = entry.lock.dropped.map((p: { id: string }) => p.id === "video-wall@1" ? { id: p.id, digest: wall.release.digest } : p);
    writeFileSync(s.file(s.scene), JSON.stringify(d));
    const text = readFileSync(s.file(s.scene), "utf8");
    expect(await s.api().tidy()).toMatchObject({ moved: 0, stay: 0, deleted: 0, unread: true, done: false });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    expect((await s.get("health")).store.house).toMatchObject({ unread: true, done: false });
    // repaired: the next round follows the scene, and, as any round that moves a scene, clears its history
    writeFileSync(join(releasesFolder(s.lib.catalog.archive!.folder), wall.release.digest + ".json"), canonical(wall.release));
    expect(await s.api().tidy()).toMatchObject({ moved: 1, unread: false, done: true });
    expect(JSON.parse(readFileSync(s.file(s.scene), "utf8")).record.history.map((e: { command: string }) => e.command)).toEqual(["builds.current"]);
    s.close();
  }, 60_000);
  test("a build whose folder cannot be loaded is kept while anything stored names its release: the name is read from its release record (REVIEW-D B2)", async () => {
    const s = await installation(true, false, "build");
    expect(s.lib.catalog.releases.some(r => r.id === s.rig.pin)).toBe(false);
    s.age(s.scene);
    writeFileSync(join(s.dir, "projects", "names.txt"), s.rig.release.digest);
    expect(await s.api().tidy()).toMatchObject({ deleted: 1, kept: 1, unread: false });
    expect([s.archived(s.rig.digest), s.archived(s.desk.digest)]).toEqual([true, false]);
    s.close();
  }, 60_000);
  test("a scene whose locked build is lost opens read-only, and the round follows it to the current release (REVIEW-D-2 I-B.2)", async () => {
    const s = await installation(true, false, "build");
    s.age(s.scene);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toContain("is not installed here");
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 0, deleted: 2, unread: false, done: true });
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toBeUndefined();
    expect((await s.viewAt(s.scene)).byId.get("station-a")!.release).toBe(current(s.lib, "rig-b").id);
    s.close();
  }, 60_000);
  test("a staying scene's last use of an edition removed, a round, then undo: the round moved nothing, so undo brings it back on its own build (DESIGN-v7 I1)", async () => {
    for (const other of [false, true]) {
      const s = await installation(false, false, undefined, [wall, deskX]);
      s.age(s.scene, wall); if (other) s.age(s.scene, deskX);
      const command = async (id: string, args: object = {}) => { const out = await s.post("scenes/" + s.scene + "/command", { id, args }); expect([id, out.error]).toEqual([id, undefined]); return out; };
      const state = await s.viewAt(s.scene), display = state.assets.find(i => i.release === wall.pin)!.id;
      const [first, second] = state.people.filter(p => p.stand).map(p => p.id);
      // a look at the screen only that build has keeps the scene on it; with `other`, a look at the desk's extra screen too
      await command("person.set", { person: first, aims: { look: { part: display, member: "S_second" } } });
      if (other) await command("person.set", { person: second, aims: { look: { part: "desk-a", member: "S_extra" } } });
      expect(await s.api().tidy()).toMatchObject({ stay: 1 });
      await command("parts.remove", { part: display });
      const round = await s.api().tidy();
      expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toBeUndefined();
      expect([other, round.stay]).toEqual([other, other ? 1 : 0]);
      // the round moved no lock entry (the remove dropped the wall's), so the history is kept, and undo brings the wall back on
      // its own build, which housekeeping keeps while the history names it
      await command("undo");
      expect((await s.viewAt(s.scene)).byId.get(display)!.release).toBe(wall.pin);
      s.close();
    }
  }, 120_000);
  test("a scene whose only use of an edition is a standing person's drawn_by keeps that build (DESIGN-v6 section 10)", async () => {
    const s = await installation(), only = (await s.project("project.scene", { project: s.made.project, template: "empty" })).scene as string;
    expect((await s.post("scenes/" + only + "/command", { id: "person.add", args: { stand: { x: 3, y: 3, heading: 0 } } })).ok).toBe(true);
    s.age(only);
    expect(JSON.parse(readFileSync(s.file(only), "utf8")).record.scene.lock.map((p: { digest: string }) => p.digest)).toEqual([s.rig.release.digest]);
    const reader = (await s.api().fetch(new Request("http://localhost/api/scenes/" + only + "/live"))).body!.getReader();
    await reader.read();
    expect(await s.api().tidy()).toMatchObject({ open: 1, deleted: 1, kept: 1 });
    expect([s.archived(s.rig.digest), s.archived(s.desk.digest)]).toEqual([true, false]);
    await reader.cancel();
    s.close();
  }, 60_000);
  test("a local installation changes nothing by itself; the public one begins after its time", async () => {
    const here = await installation(); here.age(here.scene); here.close();
    const wait = async (publicMode: boolean, houseAfterMs?: number) => {
      const api = createRoomApi({ dataDir: here.dir, catalog: here.lib.catalog, publicMode, houseAfterMs }), t = Date.now();
      let health: any; do { await Bun.sleep(50); health = api.health(); } while (!health.house && Date.now() - t < 1500);
      api.close(); return health.house;
    };
    expect(await wait(false)).toBeUndefined();
    expect(here.archived(here.rig.digest)).toBe(true);
    expect(await wait(true, 20)).toEqual({ stay: false, limited: false, kept: 0, unread: false, done: true, scenesOpen: false, round: 1 });
    expect(here.archived(here.rig.digest)).toBe(false);
  }, 60_000);
  test("a scene someone has open is left alone until they leave, and its build with it", async () => {
    const s = await installation(); s.age(s.scene);
    const live = await s.api().fetch(new Request("http://localhost/api/scenes/" + s.scene + "/live")), reader = live.body!.getReader();
    await reader.read();
    const text = readFileSync(s.file(s.scene), "utf8");
    expect(await s.api().tidy()).toMatchObject({ moved: 0, open: 1, deleted: 1, kept: 1, done: false });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    expect(s.archived(s.rig.digest)).toBe(true);
    await reader.cancel();
    expect(await s.api().tidy()).toMatchObject({ moved: 1, open: 0, deleted: 1, kept: 0, done: true });
    s.close();
  }, 60_000);
  test("an open scene that is current already holds nothing up", async () => {
    const s = await installation(), text = readFileSync(s.file(s.scene), "utf8");
    const reader = (await s.api().fetch(new Request("http://localhost/api/scenes/" + s.scene + "/live"))).body!.getReader();
    await reader.read();
    expect(await s.api().tidy()).toMatchObject({ moved: 0, stay: 0, open: 0, done: true });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    await reader.cancel();
    s.close();
  }, 60_000);
  test("a saved assessment is never changed: its scene moves, its build stays, and it replays to the same report", async () => {
    const s = await installation(); s.age(s.scene);
    const command = (id: string, args: object = {}) => s.post("scenes/" + s.scene + "/command", { id, args });
    const saved = await command("assessment.run", { saveName: "Before" });
    expect(saved.ok).toBe(true);
    const file = s.under(join(s.dir, "projects")).find(f => f.endsWith("assessment.json"))!, text = readFileSync(file, "utf8");
    expect(text).toContain(s.rig.digest);
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 0, deleted: 1, kept: 1, done: true });
    expect(readFileSync(file, "utf8")).toBe(text);
    const replayed = await command("assessment.replay", { id: saved.result.saved.id });
    expect([replayed.ok, replayed.result.report]).toEqual([true, saved.result.report]);
    expect((await s.get("catalog")).releases.filter((r: { retained?: boolean }) => r.retained).map((r: { digest: string }) => r.digest)).toEqual([s.rig.digest]);
    s.close();
  }, 60_000);
  test("a saved run whose scene's only use of an edition is a standing person, then a round: the build is kept, the replay the same (DESIGN-v6 section 7's gate scene, REVIEW-D-COMPLETE m-4)", async () => {
    const s = await installation(), only = (await s.project("project.scene", { project: s.made.project, template: "empty" })).scene as string;
    const command = (id: string, args: object = {}) => s.post("scenes/" + only + "/command", { id, args });
    expect((await command("person.add", { stand: { x: 3, y: 3, heading: 0 } })).ok).toBe(true);
    s.age(only);
    const saved = await command("assessment.run", { saveName: "Standing" });
    expect(saved.ok).toBe(true);
    const file = s.under(join(s.dir, "projects")).find(f => f.endsWith("assessment.json"))!, text = readFileSync(file, "utf8");
    // the run stores the scene of parts: its lock names the person's release, never the build itself; the text rule
    // (a release digest names its build) is what keeps the build
    expect([text.includes(s.rig.release.digest), text.includes(s.rig.digest)]).toEqual([true, false]);
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 0, kept: 1, done: true });
    // the scene is on the current release now; the run's build stays, and the run is unchanged
    expect(JSON.parse(readFileSync(s.file(only), "utf8")).record.scene.lock.map((p: { digest: string }) => p.digest)).not.toContain(s.rig.release.digest);
    expect([s.archived(s.rig.digest), readFileSync(file, "utf8")]).toEqual([true, text]);
    const replayed = await command("assessment.replay", { id: saved.result.saved.id });
    expect([replayed.ok, replayed.result.report]).toEqual([true, saved.result.report]);
    s.close();
  }, 60_000);
  test("named versions and embedded editions: the version moves too, a package's older build is dropped from the project when nothing names it", async () => {
    const s = await installation(false, true); s.age(s.scene);
    await s.project("project.save", { project: s.made.project, scene: s.scene, name: "Then" });
    const pack = await s.project("project.export", { project: s.made.project });
    expect(pack.dependencies.some((d: { pin: string; mode: string }) => d.pin === s.rig.pin && d.mode === "embed")).toBe(true);
    await s.project("project.rename", { project: s.made.project, name: "Changed since" });
    const got = await s.project("project.import", { package: pack, separateCopy: true });
    expect(got.status).toBe("copied");
    const embedded = s.under(join(s.dir, "projects")).find(f => f.endsWith("embedded.json"))!;
    expect(readFileSync(embedded, "utf8")).toContain(s.rig.pin);
    expect(await s.api().tidy()).toMatchObject({ moved: 4, stay: 0, deleted: 2, kept: 0, unread: false, done: true });   // two scenes, two versions
    expect(readFileSync(embedded, "utf8")).not.toContain(s.rig.pin);
    for (const f of s.under(join(s.dir, "projects"))) expect([f, readFileSync(f, "utf8").includes(s.rig.digest)]).toEqual([f, false]);
    const open = await s.project("project.open", { project: s.made.project }), state = await s.state(s.scene);
    expect((await s.project("project.restore", { project: s.made.project, version: open.versions[0].id, expectedVersion: state.version })).error).toBeUndefined();
    // the package itself, a file on the user's disk, still goes in: it carries its own build, which the next round moves on from
    expect((await s.project("project.import", { package: pack, separateCopy: true })).status).toBe("copied");
    expect(await s.api().tidy()).toMatchObject({ moved: 2, stay: 0, kept: 0, done: true });
    s.close();
  }, 120_000);
  test("an imported project's embedded edition is kept by a round and a restart while only its release digest is named, and goes when nothing names it (DESIGN-v6 section 7, renewEmbedded)", async () => {
    const s = await installation(false, true); s.age(s.scene);
    const pack = await s.project("project.export", { project: s.made.project });
    const dep = pack.dependencies.find((d: { pin: string }) => d.pin === s.rig.pin);
    expect([dep.mode, dep.digest]).toEqual(["embed", s.rig.release.digest]);
    await s.project("project.rename", { project: s.made.project, name: "Changed since" });
    const got = await s.project("project.import", { package: pack, separateCopy: true });
    expect(got.status).toBe("copied");
    const copy = got.project.scenes[0].id as string, embedded = s.under(join(s.dir, "projects")).find(f => f.endsWith("embedded.json"))!;
    // the copy cannot move: an adjustment the current build lacks keeps it on the embedded build
    const d = JSON.parse(readFileSync(s.file(copy), "utf8")); d.record.scene.parts["station-a"].pose.J_gone = 0.1; writeFileSync(s.file(copy), JSON.stringify(d));
    // the copy's files name the release by its digest (its lock), never the build by its pin
    const folder = dirname(dirname(s.file(copy))), texts = () => s.under(folder).filter(f => !f.endsWith("embedded.json")).map(f => readFileSync(f, "utf8"));
    expect([texts().some(t => t.includes(s.rig.release.digest)), texts().some(t => t.includes(s.rig.pin))]).toEqual([true, false]);
    const entry = () => existsSync(embedded) ? (JSON.parse(readFileSync(embedded, "utf8")) as { pin: string; digest: string }[]).map(e => [e.pin, e.digest]) : [];
    expect(entry()).toContainEqual([s.rig.pin, s.rig.release.digest]);
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 1, kept: 1, done: true });
    expect(entry()).toContainEqual([s.rig.pin, s.rig.release.digest]);
    s.restart();
    expect((await s.get("scenes/" + copy + "/meta")).readOnly).toBeUndefined();
    expect(releasesIn(await s.viewAt(copy))).toContain(s.rig.pin);
    expect(await s.api().tidy()).toMatchObject({ moved: 0, stay: 1, kept: 1, done: true });
    expect(entry()).toContainEqual([s.rig.pin, s.rig.release.digest]);
    // once the copy can move, nothing names the release: its entry goes with its files, and the build with it; the
    // entries of the current builds, which the copy still names, stay
    delete d.record.scene.parts["station-a"].pose.J_gone; writeFileSync(s.file(copy), JSON.stringify(d));
    const others = entry().filter(([pin]) => pin !== s.rig.pin);
    expect(others.length).toBeGreaterThan(0);
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 0, deleted: 1, kept: 0, done: true });
    expect(entry()).toEqual(others);
    expect(s.archived(s.rig.digest)).toBe(false);
    s.close();
  }, 120_000);
  test("a scene that cannot move keeps its build and is counted, its neighbours move", async () => {
    const s = await installation(), second = (await s.project("project.scene", { project: s.made.project, template: "demo" })).scene as string;
    s.age(second); const scene = s.age(s.scene);
    // an adjustment that the current build does not have
    const d = JSON.parse(readFileSync(s.file(s.scene), "utf8")); d.record.scene.parts["station-a"].pose.J_gone = 0.1; writeFileSync(s.file(s.scene), JSON.stringify(d));
    const kept = readFileSync(s.file(s.scene), "utf8");
    expect(await s.api().tidy()).toMatchObject({ moved: 1, stay: 1, deleted: 1, kept: 1, done: true });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(kept);
    expect(releasesIn(await s.viewAt(s.scene))).toContain(s.rig.pin);
    expect(releasesIn(sceneView(scene, s.lib.catalog.editions))).toContain(s.rig.pin);
    expect(releasesIn(await s.viewAt(second))).not.toContain(s.rig.pin);
    s.close();
  }, 60_000);
  test("a build that is named by a write during the search for names is not deleted", async () => {
    const s = await installation(), round = s.api().tidy();
    // while the round reads the files, a scene that was read already is written with the old pin (an import or an undo could)
    const write = async () => { for (let k = 0; k < 200; k++) { if (s.archived(s.rig.digest)) { const d = JSON.parse(readFileSync(s.file(s.scene), "utf8")); if (d.record.scene.name !== "x" + k) await s.project("scene.rename", { scene: s.scene, name: "rig " + s.rig.digest }); } await Bun.sleep(2); } };
    await Promise.all([round, write()]);
    expect([(await round).deleted, (await round).kept]).toEqual([1, 1]);
    expect(s.archived(s.rig.digest)).toBe(true);
    s.close();
  }, 60_000);
});
