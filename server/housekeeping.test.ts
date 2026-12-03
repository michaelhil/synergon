// Stored scenes follow the current builds of their assets, and the builds nothing names any more are deleted: what a person
// placed is all there afterwards, what cannot be moved stays with its build, and every step may be interrupted.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Manifest } from "../shared/manifest.ts";
import { currentBuild, ROOM_SCHEMA_V1, sceneReleases, type RoomInstance, type RoomScene } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { currentBuilds, moveScene } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { openPublicRoomLibrary, releaseLibrary } from "./room-public-library.ts";
import { newRoom, parseRoom, RoomError, roomCommand, type RoomRecord } from "./room-model.ts";

process.env.SYNERGON_DEMO_CONTENT = "off";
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
  return { pin, digest, payload };
}
const pinTo = (s: RoomScene, asset: string, pin: string): RoomScene => {
  const p = (x: string) => x.startsWith(asset + "@1#") ? pin : x, c = structuredClone(s);
  for (const i of c.instances) i.release = p(i.release);
  for (const q of c.people) { if (q.stand) q.stand.release = p(q.stand.release); if (q.sit) q.sit.release = p(q.sit.release); }
  return c;
};
const demo = () => newRoom("00000000-0000-4000-8000-0000000000e1", "T", library.catalog, "demo");
const bare = (s: RoomScene) => { const c = structuredClone(s); c.version = 0; for (const i of c.instances) i.release = ""; for (const p of c.people) { if (p.stand) p.stand.release = ""; if (p.sit) p.sit.release = ""; } return c; };
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };

describe("a scene on the current builds", () => {
  test("everything placed stays: placement, adjustments, people and their aims, cables; only the pins change, as one revision", () => {
    const rig = earlier(library, "rig-b", m => { m.title += " (earlier)"; }), desk = earlier(library, "operator-desk", m => { m.title += " (earlier)"; });
    const was = pinTo(pinTo(demo().scene, "rig-b", rig.pin), "operator-desk", desk.pin), before = structuredClone(was);
    const { record, limited } = currentBuilds({ scene: was, history: [] }, library.catalog);
    expect(limited).toBe(0);
    expect(was).toEqual(before);
    expect(bare(record.scene)).toEqual(bare(was));
    expect(sceneReleases(record.scene).every(p => currentBuild(library.catalog, p)!.id === p)).toBe(true);
    expect([record.scene.version, record.history.map(e => e.command)]).toEqual([1, ["builds.current"]]);
    // it opens, Undo does not offer the move, and a second pass changes nothing
    expect(parseRoom(JSON.stringify(record)).scene).toEqual(record.scene);
    expect(refusal(() => roomCommand(record, library.catalog, { id: "undo" })).code).toBe("undo_unavailable");
    expect(currentBuilds(record, library.catalog).record).toBe(record);
    // a build that is lost already (a damaged archive) does not lock its scenes: they open again on the current one
    const lost = moveScene(pinTo(demo().scene, "rig-b", "rig-b@1#" + "0".repeat(64)), library.catalog).scene;
    expect(bare(lost)).toEqual(bare(demo().scene));
    expect(sceneReleases(lost)).toEqual(sceneReleases(demo().scene));
  });
  test("a value beyond the new limits is set to the limit and counted; what the new build lacks keeps the scene as it is", () => {
    const high = earlier(library, "operator-desk", m => { m.joints.find(j => j.id === "J_desk_height")!.upper = 0.9; });
    const add = (pin: string, pose: RoomInstance["pose"]): RoomScene => ({ ...newRoom("00000000-0000-4000-8000-0000000000e2", "T", library.catalog).scene, instances: [{ id: "desk", label: "Desk", release: pin, x: 4, y: 3, yaw: 30, pose }] });
    const upper = current(library, "operator-desk").joints.find(j => j.id === "J_desk_height")!.upper, moved = moveScene(add(high.pin, { J_desk_height: 0.85 }), library.catalog);
    expect([moved.limited, moved.scene.instances[0]]).toEqual([1, { id: "desk", label: "Desk", release: current(library, "operator-desk").id, x: 4, y: 3, yaw: 30, pose: { J_desk_height: upper } }]);
    const named = earlier(library, "operator-desk", m => { m.title += " (with another joint)"; });
    expect(refusal(() => moveScene(add(named.pin, { J_gone: 0.1 }), library.catalog)).message).toContain("no J_gone");
    expect(refusal(() => moveScene(add(named.pin.replace("operator-desk", "old-desk"), {}), library.catalog)).message).toContain("not shipped any more");
  });
  test("a person's aim, a screen with content and a cable that would find nothing keep the scene as it is", () => {
    const wall = earlier(library, "video-wall", m => { m.surfaces.push({ ...m.surfaces[0]!, id: "S_second" }); m.title += " (two screens)"; });
    const rig = earlier(library, "rig-b", m => { const d = m.datums.find(d => d.port)!; m.datums.push({ ...structuredClone(d), id: "D_port_second" }); m.title += " (two ports)"; });
    const scene = pinTo(pinTo(demo().scene, "video-wall", wall.pin), "rig-b", rig.pin);
    expect(moveScene(scene, library.catalog).scene).not.toBe(scene);
    const looking = structuredClone(scene); looking.people.find(p => p.stand)!.stand!.aims = { look: { instance: "wall-display", member: "S_second" } };
    expect(refusal(() => moveScene(looking, library.catalog)).message).toContain("wall-display/S_second");
    const showing: RoomScene = { ...scene, content: { sources: { page: { kind: "page", url: "https://example.org/", label: "x" } }, shows: { "wall-display": { S_second: { source: "page" } } } } };
    expect(refusal(() => moveScene(showing, library.catalog)).message).toContain("screen wall-display/S_second");
    const cabled = structuredClone(scene), links = (cabled.layers!.cabling as { links: Record<string, { to: { instance: string; port: string } }> }).links;
    Object.values(links).find(l => l.to.instance === "station-a")!.to.port = "D_port_second";
    expect(refusal(() => moveScene(cabled, library.catalog)).message).toContain("station-a/D_port_second");
  });
  test("no undo step brings an earlier build back, none is stuck, and at a state that cannot be moved the history ends", () => {
    const rig = earlier(library, "rig-b", m => { m.title += " (a)"; }), other = earlier(library, "rig-b", m => { m.title += " (b)"; });
    let r: RoomRecord = { ...demo(), scene: pinTo(demo().scene, "rig-b", rig.pin) };
    const was = { ...library.catalog, releases: library.catalog.releases.map(x => ({ ...x, retained: x.id !== rig.pin && x.asset === "rig-b" ? true : undefined })) };
    const go = (id: string, args: object) => { r = roomCommand(r, was, { id, args }).record; };
    const joint = current(library, "rig-b").joints.find(j => j.type !== "ball" && !j.locked)!;
    go("instances.move", { instance: "station-a", x: 4 }); go("pose.set", { instance: "station-a", member: joint.id, value: joint.upper });
    // a swap between two builds of one edition, as the interface allowed before
    const i = r.scene.instances.find(x => x.id === "station-a")!, scene = structuredClone(r.scene); scene.version++; scene.instances.find(x => x.id === "station-a")!.release = other.pin;
    r = { scene, history: [...r.history, { version: scene.version, command: "instances.swap", key: "instance/station-a", before: structuredClone(i), index: 0 }] };
    const { record } = currentBuilds(r, library.catalog), text = JSON.stringify(record);
    for (const pin of [rig.digest, other.digest]) expect(text).not.toContain(pin);
    let u = parseRoom(text), undone = 0;
    for (;; undone++) { const before = u.scene.version; try { u = roomCommand(u, library.catalog, { id: "undo" }).record; } catch (e) { expect((e as RoomError).code).toBe("undo_unavailable"); break; } expect(u.scene.version).toBe(before + 1); }
    expect(undone).toBe(2);   // the joint and the move; the swap between two builds is none any more
    expect(u.scene.instances.find(x => x.id === "station-a")!.x).toBe(demo().scene.instances.find(x => x.id === "station-a")!.x);
    const gone: RoomRecord = { ...r, history: r.history.map((e, n) => n === 1 ? { ...e, before: { ...(e.before as RoomInstance), release: "old-rig@1#" + "0".repeat(64) } } : e) };
    const cut = currentBuilds(gone, library.catalog).record;
    expect([cut.history.length, cut.historyStart]).toEqual([2, 2]);
    expect(parseRoom(JSON.stringify(cut)).scene.version).toBe(4);
  });
  test("placing an asset by an older pin, also of a deleted build, gives the current build", () => {
    const pin = current(library, "task-chair").id, added = roomCommand(demo(), library.catalog, { id: "instances.add", args: { release: "task-chair@1#" + "0".repeat(64) } });
    expect((added.result as { instance: RoomInstance }).instance.release).toBe(pin);
  });
});

test("an edition that only packages brought along: each of its builds is its own, whatever else of the scene moves", () => {
  const now = current(library, "task-chair"), foreign = (d: string) => ({ ...now, id: "cabin@1#" + d.repeat(64), asset: "cabin", digest: d.repeat(64), retained: undefined });
  const rig = earlier(library, "rig-b", m => { m.title += " (beside a package)"; }), catalog = { ...library.catalog, shipped: library.catalog.shipped, releases: [...library.catalog.releases, foreign("a"), foreign("b")] };
  const scene: RoomScene = { ...newRoom("00000000-0000-4000-8000-0000000000e3", "T", library.catalog).scene, instances: ["a", "b"].map((d, n) => ({ id: "cabin-" + d, label: d, release: "cabin@1#" + d.repeat(64), x: 2 + n, y: 3, yaw: 0, pose: {} })) };
  expect(moveScene(scene, catalog).scene).toBe(scene);
  const mixed = { ...scene, instances: [...scene.instances, { id: "rig", label: "Rig", release: rig.pin, x: 5, y: 3, yaw: 0, pose: {} }] };
  expect(moveScene(mixed, catalog).scene.instances.map(i => i.release)).toEqual([...scene.instances.map(i => i.release), current(library, "rig-b").id]);
});

describe("a round of housekeeping", () => {
  // each test its own data folder with its own library: the archive must lie in the data folder. The public server's library
  // (a release folder, its archive with receipts), or the local one, which is built from source and takes 5 s.
  let n = 0, rig: ReturnType<typeof earlier>, desk: ReturnType<typeof earlier>;
  const release = join(root, "release");
  beforeAll(() => {
    rig = earlier(library, "rig-b", m => { m.title += " (a build before)"; }); desk = earlier(library, "operator-desk", m => { m.title += " (unused)"; });
    const shipped = library.catalog.releases.filter(r => !r.retained);
    for (const [name, bytes] of library.onDisk()) if (shipped.some(r => name.startsWith(r.digest))) { const path = join(releaseLibrary(release), name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); }
    writeFileSync(join(release, "server", "room-catalog.json"), JSON.stringify(shipped.map(({ id, digest }) => ({ id, digest }))));
  });
  async function installation(publicMode = false, local = false) {
    const dir = join(root, "data-" + n++), folder = join(dir, local ? "library-archive" : "public-library-v1");
    const put = (b: { digest: string; pin: string; payload: Map<string, Buffer> }) => {
      for (const [name, bytes] of b.payload) { const path = join(folder, b.digest, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); }
      if (local) { writeFileSync(join(folder, b.digest, ".pin"), b.pin); rmSync(join(folder, b.digest, "inventory.json")); return; }
      mkdirSync(join(folder, "pins"), { recursive: true });
      writeFileSync(join(folder, "pins", createHash("sha256").update(b.pin).digest("hex") + ".json"), JSON.stringify({ id: b.pin, digest: b.digest }));
    };
    put(rig); put(desk);
    const lib = local ? await loadRoomLibrary(join(dir, "build")) : openPublicRoomLibrary(release, dir);
    let api = createRoomApi({ dataDir: dir, catalog: lib.catalog, publicMode });
    const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
    const get = async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>;
    const project = (id: string, args: object = {}) => post("projects/command", { id, args });
    const made = await project("workspace.create", { template: "demo" }), scene: string = made.scene;
    const under = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? under(join(d, e.name)) : [join(d, e.name)]);
    const file = (id: string) => under(join(dir, "projects")).find(f => f.endsWith("scenes/" + id + ".json"))!;
    /** The scene as a release before stored it: pinned to the earlier rig. */
    const age = (id: string, pin = rig.pin) => { const d = JSON.parse(readFileSync(file(id), "utf8")); d.record.scene = pinTo(d.record.scene, "rig-b", pin); writeFileSync(file(id), JSON.stringify(d)); return d.record.scene as RoomScene; };
    return { dir, lib, rig, desk, get, post, project, made, scene, file, age, under, api: () => api, archived: (d: string) => existsSync(join(folder, d)),
      restart() { api.close(); api = createRoomApi({ dataDir: dir, catalog: lib.catalog, publicMode }); }, close() { api.close(); } };
  }
  test("the scenes move, the unused builds go, one copy of the projects stays beside them; done again it changes nothing", async () => {
    const s = await installation(true), before = s.age(s.scene);
    expect(await s.api().tidy()).toEqual({ moved: 1, limited: 0, stay: 0, open: 0, deleted: 2, kept: 0, done: true });
    const now = await s.get("scenes/" + s.scene + "/state");
    expect(bare(now)).toEqual(bare(before));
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
    const copies = readdirSync(s.dir).filter(f => f.startsWith("before-"));
    expect(copies.length).toBe(1);
    expect(readFileSync(s.under(join(s.dir, copies[0]!)).find(f => f.endsWith(s.scene + ".json"))!, "utf8")).toContain(s.rig.digest);
    const files = s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    expect(await s.api().tidy()).toEqual({ moved: 0, limited: 0, stay: 0, open: 0, deleted: 0, kept: 0, done: true });
    expect(s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"))).toEqual(files);
    expect(readdirSync(s.dir).filter(f => f.startsWith("before-"))).toEqual(copies);
    // what the public health page may say: not how much there was to move
    expect((await s.get("health")).store.house).toEqual({ stay: 0, limited: 0, kept: 0, done: true });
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
    expect(await wait(true, 20)).toEqual({ stay: 0, limited: 0, kept: 0, done: true });
    expect(here.archived(here.rig.digest)).toBe(false);
  }, 60_000);
  test("a scene someone has open is left alone until they leave, and its build with it", async () => {
    const s = await installation(); s.age(s.scene);
    const live = await s.api().fetch(new Request("http://localhost/api/scenes/" + s.scene + "/live")), reader = live.body!.getReader();
    await reader.read();
    expect(await s.api().tidy()).toMatchObject({ moved: 0, open: 1, deleted: 1, kept: 1, done: false });
    expect(s.archived(s.rig.digest)).toBe(true);
    await reader.cancel();
    expect(await s.api().tidy()).toMatchObject({ moved: 1, open: 0, deleted: 1, kept: 0, done: true });
    s.close();
  }, 60_000);
  test("an open scene that is current already holds nothing up; one that would be written does, and is not written", async () => {
    const s = await installation(), live = async () => { const r = (await s.api().fetch(new Request("http://localhost/api/scenes/" + s.scene + "/live"))).body!.getReader(); await r.read(); return r; };
    let reader = await live(), text = readFileSync(s.file(s.scene), "utf8");
    expect(await s.api().tidy()).toMatchObject({ moved: 0, stay: 0, open: 0, done: true });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    await reader.cancel();
    // on current builds, but stored in the old format: still something to write
    const d = JSON.parse(text); d.record.scene.schema = ROOM_SCHEMA_V1; text = JSON.stringify(d); writeFileSync(s.file(s.scene), text);
    reader = await live();
    expect(await s.api().tidy()).toMatchObject({ moved: 0, open: 1, done: false });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    await reader.cancel();
    expect(await s.api().tidy()).toMatchObject({ moved: 1, open: 0, done: true });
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
    expect(await s.api().tidy()).toMatchObject({ moved: 4, stay: 0, deleted: 2, kept: 0, done: true });   // two scenes, two versions
    expect(readFileSync(embedded, "utf8")).not.toContain(s.rig.pin);
    for (const f of s.under(join(s.dir, "projects"))) expect([f, readFileSync(f, "utf8").includes(s.rig.digest)]).toEqual([f, false]);
    const open = await s.project("project.open", { project: s.made.project }), state = await s.get("scenes/" + s.scene + "/state");
    expect((await s.project("project.restore", { project: s.made.project, version: open.versions[0].id, expectedVersion: state.version })).error).toBeUndefined();
    // the package itself, a file on the user's disk, still goes in: it carries its own build, which the next round moves on from
    expect((await s.project("project.import", { package: pack, separateCopy: true })).status).toBe("copied");
    expect(await s.api().tidy()).toMatchObject({ moved: 2, stay: 0, kept: 0, done: true });
    s.close();
  }, 120_000);
  test("a scene that cannot move keeps its build and is counted, its neighbours move; a scene of the old format is written in the current one", async () => {
    const s = await installation(), second = (await s.project("project.scene", { project: s.made.project, template: "demo" })).scene as string;
    s.age(second); const scene = s.age(s.scene);
    // an adjustment that the current build does not have
    const d = JSON.parse(readFileSync(s.file(s.scene), "utf8")); d.record.scene.instances.find((i: RoomInstance) => i.id === "station-a").pose.J_gone = 0.1; writeFileSync(s.file(s.scene), JSON.stringify(d));
    const third = (await s.project("project.scene", { project: s.made.project })).scene as string, t = JSON.parse(readFileSync(s.file(third), "utf8"));
    const { people: _, ...rest } = t.record.scene; writeFileSync(s.file(third), JSON.stringify({ ...t, record: { ...t.record, scene: { ...rest, schema: "synergon-room/1", person: null } } }));
    const kept = readFileSync(s.file(s.scene), "utf8");
    expect(await s.api().tidy()).toMatchObject({ moved: 2, stay: 1, deleted: 1, kept: 1, done: true });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(kept);
    expect(sceneReleases(await s.get("scenes/" + s.scene + "/state"))).toContain(s.rig.pin);
    expect(sceneReleases(scene)).toContain(s.rig.pin);
    expect(sceneReleases(await s.get("scenes/" + second + "/state"))).not.toContain(s.rig.pin);
    expect(readFileSync(s.file(third), "utf8")).toContain('"synergon-room/2"');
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
