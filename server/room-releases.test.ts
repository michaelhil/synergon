// Releases of the editions (component library step 4): every build frozen with a digest and a lock, its own pin its second
// key; a stored scene names its releases, verified when it is opened (one that fails opens it read-only, and nothing changes);
// following to a new release passes the names a scene and its undo history hold through the release's earlier names (was),
// and refuses a name that is gone.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { viewOf } from "./test-stored.ts";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { currentBuilds, followDoc } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { editionRelease, editions, loadRoomLibrary } from "./room-library.ts";
import { HISTORY_CLEARED, newRoom, parseRoom, recordOf, RoomError, roomCommand, storedRecord } from "./room-model.ts";
import { isPerson, type AssetPart, type PersonPart, type SceneConnection, type SceneDoc, type ScenePart } from "../shared/scene.ts";
import { addEmbedded, dropEmbedded, memoryEditions, openEditions, pinNotice } from "./room-releases.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "synergon-releases-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const shipped = (asset: string) => library.catalog.releases.find(r => r.asset === asset && r.version === "1" && !r.retained)!;
const demo = () => newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
/** A part of a scene by its id, wherever it is placed in the tree. */
const partAt = (parts: Record<string, ScenePart>, id: string): ScenePart | undefined => {
  for (const [k, p] of Object.entries(parts)) {
    if (k === id) return p;
    const inner = (p as { parts?: Record<string, ScenePart> }).parts, found = inner && partAt(inner, id);
    if (found) return found;
  }
};
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };
const under = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? under(join(d, e.name)) : [join(d, e.name)]);
/** The files of a build of an edition, with another description: another build of it. */
function another(asset: string, change: (manifest: string) => string) {
  const now = shipped(asset), inventory = JSON.parse(library.files.get(servedAt(now, "inventory.json"))!.toString()) as { path: string }[];
  const payload = new Map(inventory.map(f => [f.path, Buffer.from(library.files.get(servedAt(now, f.path))!)]));
  payload.set("manifest.json", Buffer.from(change(payload.get("manifest.json")!.toString())));
  const { digest } = releaseInventory(payload);
  return { digest, pin: asset + "@1#" + digest, payload };
}

describe("a project's embedded releases (DESIGN-v7 I2, I5)", () => {
  test("added in memory, each verified and of its entry's own build; a failing one skipped and named; dropped with its build", () => {
    const [r, other] = library.shipped as [typeof library.shipped[0], typeof library.shipped[0]];
    const editions = memoryEditions(), pin = { id: r.id, digest: r.digest };
    expect("problem" in editions.open(pin)).toBe(true);
    const tampered = { ...structuredClone(r), type: r.type + "-x" };
    const added = addEmbedded(editions, [{ pin: r.build! , release: r }, { pin: other.build!, release: r }, { pin: other.build!, release: tampered }, { pin: other.build! }]);
    expect(added.added).toBe(1);
    expect(added.skipped.map(s => s.pin)).toEqual([other.build!, other.build!]);
    expect(added.skipped[0]!.why).toContain("not of " + other.build);
    expect(editions.open(pin)).toEqual({ release: r });
    expect([editions.of(r.build!)?.digest, editions.digests(r.build!)]).toEqual([r.digest, [r.digest]]);
    dropEmbedded(editions, r.build!);
    expect("problem" in editions.open(pin)).toBe(true);
  });
  test("an archive's store keeps embedded releases out of its folder and its drop", () => {
    const folder = join(root, "embedded-store"), [r] = library.shipped;
    const store = openEditions(folder, []);
    addEmbedded(store.editions, [{ pin: r!.build!, release: r }]);
    store.drop(r!.build!);
    expect("release" in store.editions.open({ id: r!.id, digest: r!.digest })).toBe(true);
    expect(readdirSync(folder)).toEqual([]);
  });
});

describe("the releases of the editions", () => {
  test("every edition's build is released: its id the edition, its second key the build's pin, and it opens by its pin", () => {
    expect(library.shipped.length).toBe(editions.length);
    for (const r of library.shipped) {
      const build = library.catalog.releases.find(b => r.build === b.id)!;
      expect([r.id, r.build, r.format]).toEqual([build.asset + "@" + build.version, build.id, "components-release/1"]);
      expect("release" in open(r, { id: r.id, digest: r.digest })).toBe(true);
      expect(library.catalog.editions.of(build.id)!.digest).toBe(r.digest);
      expect(library.catalog.editions.current(r.id)!.digest).toBe(r.digest);
    }
    // the same build released twice gives the same digest (the release is of what the build is, not of when it was made)
    const rig = library.shipped.find(r => r.id === "rig-b@1")!, again = editionRelease({ asset: "rig-b", version: "1", lifted: join(root, "lib", "build", "rig-b@1", "lifted"), build: rig.build!.slice(-64) });
    expect(again.digest).toBe(rig.digest);
  });
  test("a scene names the releases of its builds; a pin that does not verify opens it read-only, with a plain notice", () => {
    const editions = library.catalog.editions, room = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo"), pins = room.doc.lock, v = viewOf(room, library.catalog);
    expect(pins.length).toBe(new Set(sceneReleases(v.assets, v.people).map(b => b.split("#")[0])).size);
    expect(pinNotice(pins, editions)).toBeUndefined();
    const wrong = [{ ...pins[0]!, digest: "0".repeat(64) }], other = [{ ...pins[0]!, id: pins[1]!.id }];
    expect(pinNotice(wrong, editions)).toMatch(/^This scene opens read-only: it names releases this installation cannot verify \(.* is not a release of this installation\)\. Nothing in it has been changed\./);
    expect(pinNotice(other, editions)).toContain("is of " + pins[0]!.id + ", not of " + pins[1]!.id);
    // a stored release file that was changed does not verify, and is left out of the store; a write left half done goes
    const folder = join(root, "tampered"), r = library.shipped[0]!;
    openEditions(folder, [r]);
    const file = join(folder, r.digest + ".json"), text = readFileSync(file, "utf8");
    writeFileSync(file, text.replace(/"build":"/, "\"build\":\"x"));
    writeFileSync(join(folder, "." + r.digest + ".1.tmp"), "{");
    const back = openEditions(folder, []);
    expect(back.health()).toEqual({ releases: 0, skipped: 1 });
    expect(readdirSync(folder)).toEqual([r.digest + ".json"]);
    expect(pinNotice([{ id: r.id, digest: r.digest }], back.editions)).toContain("is not a release of this installation");
    // a release this installation ships is written again from the release when its file was changed
    const again = openEditions(folder, [r]);
    expect(again.health()).toEqual({ releases: 1, skipped: 0 });
    expect(readFileSync(file, "utf8")).toBe(text);
    // the releases of a build go with it, but never one that ships
    again.drop(r.build!);
    expect(existsSync(file)).toBe(true);
    openEditions(folder, []).drop(r.build!);
    expect(existsSync(file)).toBe(false);
  });
});

describe("following to a new release", () => {
  // A new build of the video wall in which the screen, the two ports and the lift have new names, each naming the old one as
  // an earlier name (was): the build's description and its release are both made from the built ones.
  function renamed(withWas = true) {
    const now = shipped("video-wall"), names: [string, string][] = [["S_screen", "S_display"], ["D_port_power", "D_power_in"], ["D_port_video", "D_video_in"], ["J_mount_height", "J_lift"]];
    const { digest, pin, payload } = another("video-wall", m => { for (const [a, b] of names) m = m.replaceAll(a, b); return m; });
    if (!library.catalog.releases.some(r => r.id === pin)) library.install(pin, payload);
    const lifted = join(root, "renamed-" + withWas + "-" + digest.slice(0, 8)), from = join(root, "lib", "build", "video-wall@1", "lifted");
    cpSync(from, lifted, { recursive: true });
    const file = join(lifted, "video-wall", "build.toml");
    let toml = readFileSync(file, "utf8");
    for (const [a, b] of names) toml = toml.replaceAll(a, b);
    if (withWas) {
      for (const [a, b] of names.slice(0, 3)) toml = toml.replace("[frames." + b + "]\n", "[frames." + b + "]\nwas = [\"" + a + "\"]\n");
      for (const [a, b] of names.slice(1, 3)) toml = toml.replace("[ports." + b + "]\n", "[ports." + b + "]\nwas = [\"" + a + "\"]\n");
      toml = toml.replace("[frames.J_lift]\n", "[frames.J_lift]\nwas = [\"J_mount_height\"]\n").replace("J_lift = { value", "J_lift = { was = [\"J_mount_height\"], value");
    }
    writeFileSync(file, toml);
    const release = editionRelease({ asset: "video-wall", version: "1", lifted, build: digest });
    const releases = library.catalog.releases.map(r => r.id === now.id ? { ...r, retained: true } : r.id === pin ? { ...r, retained: undefined } : r);
    const store = join(root, "store-" + digest.slice(0, 8) + "-" + withWas);
    // the store keeps the release of the build the scene comes from, as an installation keeps it after a new one ships
    const old = library.shipped.find(r => r.id === "video-wall@1")!, others = library.shipped.filter(r => r !== old);
    openEditions(store, [old]);
    const catalog: RoomCatalog = { ...library.catalog, releases, shipped: new Set([...library.catalog.shipped!].filter(id => id !== now.id).concat(pin)), editions: openEditions(store, [...others, release]).editions };
    return { catalog, pin, release, old };
  }
  /** The demo with the wall's lift set, a page on its screen, a person looking at it; its cables end at the wall's ports. */
  function holding(): { scene: SceneDoc; wall: string } {
    const room = demo(), wall = viewOf(room, library.catalog).assets.find(i => i.release.startsWith("video-wall@1#"))!.id, scene = structuredClone(room.doc);
    (partAt(scene.parts, wall) as AssetPart).pose = { J_mount_height: 0.1 };
    scene.content = { sources: { page: { kind: "page", url: "https://example.org/", label: "x" } }, shows: { [wall]: { S_screen: { source: "page" } } } };
    // the first standing person (people stand at the root)
    (Object.values(scene.parts).find(p => isPerson(p) && p.at !== undefined) as PersonPart).aims = { look: { part: wall, member: "S_screen" } };
    return { scene, wall };
  }
  /** The ports of a part that a scene's cables end at. */
  const ends = (connections: Record<string, SceneConnection> | undefined, wall: string) => Object.values(connections ?? {}).flatMap(c => [c.a, c.b]).filter(e => e.part === wall).map(e => e.port).sort();
  test("a rename through was is followed: the build, the adjustment, the screen, the look and the cables, each counted once", () => {
    const { catalog, pin, release, old } = renamed(), { scene, wall } = holding(), before = structuredClone(scene);
    const f = followDoc(scene, catalog), v = viewOf(f, catalog);
    const now = v.byId.get(wall)!;
    expect([now.release, now.pose]).toEqual([pin, { J_lift: 0.1 }]);
    expect(f.doc.content!.shows![wall]).toEqual({ S_display: { source: "page" } });
    expect(v.people.find(p => p.stand)!.stand!.aims!.look).toEqual({ part: wall, member: "S_display" });
    expect([ends(scene.connections, wall), ends(f.doc.connections, wall)]).toEqual([["D_port_power", "D_port_video"], ["D_power_in", "D_video_in"]]);
    expect(f.counts.renamed).toBe(4);   // the screen, the lift, the two ports
    expect(f.counts.moved).toBe(1);
    expect(f.doc.lock.find(p => p.id === "video-wall@1")).toEqual({ id: "video-wall@1", digest: release.digest });
    expect(f.doc.lock.some(p => p.digest === old.digest)).toBe(false);
    // the scene it came from is as it was, and following again changes nothing
    expect((partAt(scene.parts, wall) as AssetPart).pose).toEqual({ J_mount_height: 0.1 });
    expect(scene).toEqual(before);
    expect(followDoc(f.doc, catalog).doc).toBe(f.doc);
    // the same for a stored record with its undo history (what a round writes): a second follow changes nothing
    const once = currentBuilds(recordOf(scene, [], catalog.editions), catalog), twice = currentBuilds(once.record, catalog);
    expect([once.record.doc.version, twice.record === once.record, twice.limited]).toEqual([scene.version + 1, true, 0]);
  });
  test("a name that is gone without an earlier name is refused, and the scene keeps its build", () => {
    const { catalog } = renamed(false), { scene } = holding();
    const e = refusal(() => followDoc(scene, catalog));
    expect(e.code).toBe("stays");
    expect(e.message).toContain('video-wall@1 has no property "J_mount_height"');
    expect(e.message).toContain('video-wall@1 has no frame "S_screen"');
  });
  // the owner's rule (2026-12-10): a round that moves a scene to new releases clears its undo history, and says why
  test("a round that moves a scene's builds clears its undo history and says why; undo answers nothing to undo; one that moves nothing keeps it", () => {
    const { catalog, release, old } = renamed(), at = "2026-12-10T12:00:00.000Z";
    let r = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
    r = roomCommand(r, library.catalog, { id: "pose.set", args: { part: "wall-display", member: "J_mount_height", value: 0.1, allowAssumed: true } }).record;
    r = roomCommand(r, library.catalog, { id: "parts.remove", args: { part: "display-a" } }).record;
    // nothing to move: the same record, its history kept
    expect(currentBuilds(r, library.catalog).record).toBe(r);
    const round = currentBuilds(r, catalog, at).record, version = r.doc.version + 1;
    expect(round.history).toEqual([{ version, command: "builds.current", key: "builds", before: null,
      cleared: { at, moved: [{ edition: "video-wall@1", from: old.digest.slice(0, 12), to: release.digest.slice(0, 12) }], note: HISTORY_CLEARED } }]);
    expect(HISTORY_CLEARED).toBe("Undo history cleared: the assets moved to new releases.");
    // stored and read back as it is; the stored text names no earlier release, so it keeps no old build
    const text = storedRecord(round).text, back = parseRoom(text, catalog.editions);
    expect([back.doc, back.history]).toEqual([round.doc, round.history]);
    expect(text).not.toContain(old.digest);
    // history.list says it; undo answers nothing to undo, with the note
    expect((roomCommand(back, catalog, { id: "history.list" }).result as { cleared?: unknown }).cleared).toEqual({ version, at, moved: round.history[0]!.cleared!.moved, note: HISTORY_CLEARED });
    const e = refusal(() => roomCommand(back, catalog, { id: "undo" }));
    expect([e.code, e.message]).toEqual(["undo_unavailable", "Nothing to undo. " + HISTORY_CLEARED]);
    // an edit after the round is undone as ever, back to the state the round left
    const edited = roomCommand(back, catalog, { id: "pose.set", args: { part: "wall-display", member: "J_lift", value: 0.05, allowAssumed: true } }).record;
    expect((roomCommand(edited, catalog, { id: "undo" }).record.doc.parts["wall-display"] as { pose: object }).pose).toEqual({ J_lift: 0.1 });
    // a second round moves nothing and keeps the history
    expect(currentBuilds(edited, catalog).record).toBe(edited);
  });
  const ofPart = (d: SceneDoc, id: string) => ({ is: (d.parts[id] as { is?: string } | undefined)?.is?.split("#")[0],
    look: (d.parts["standing-1"] as { aims?: { look?: unknown } }).aims?.look,
    ends: Object.entries(d.connections ?? {}).flatMap(([w, c]) => [c.a, c.b].filter(e => e.part === id).map(e => w + ":" + e.port)).sort() });
  test("a removed part's id is never taken while the scene still names it: its look and its cables wait (m-a)", () => {
    const { catalog } = renamed();
    // a second video wall stays, so the round moves the scene and clears the history; what the scene names of the removed wall waits
    let r = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
    r = roomCommand(r, library.catalog, { id: "parts.add", args: { release: shipped("video-wall").id, part: "second-wall", x: 5, y: 5 } }).record;
    r = roomCommand(r, library.catalog, { id: "parts.remove", args: { part: "wall-display" } }).record;
    const round = currentBuilds(r, catalog).record;
    expect(round.history.map(e => e.command)).toEqual(["builds.current"]);
    expect(ofPart(round.doc, "wall-display")).toEqual({ is: undefined, look: { part: "wall-display", member: "S_screen" }, ends: ["W019:D_port_power", "W020:D_port_video"] });
    const e = refusal(() => roomCommand(round, catalog, { id: "parts.add", args: { release: shipped("wall-display").id, part: "wall-display", x: 5, y: 5 } }));
    expect([e.code, e.message]).toEqual(["duplicate_part", expect.stringContaining("wall-display is still named by ")]);
    expect(e.message).toContain("standing-1's look and right hand, standing-2's look, cables W019 and W020");
  });
});

describe("a store", () => {
  /** A local installation with a demo scene. */
  async function installation() {
    const dir = mkdtempSync(join(root, "data-")), build = join(dir, "build");
    cpSync(join(root, "lib", "build"), build, { recursive: true });
    const lib = await loadRoomLibrary(build);
    const api = createRoomApi({ dataDir: dir, catalog: lib.catalog });
    const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
    const get = async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>;
    const made = await post("projects/command", { id: "workspace.create", args: { template: "demo" } });
    const file = (id: string) => under(join(dir, "projects")).find(f => f.endsWith("scenes/" + id + ".json"))!;
    const stored = (id: string) => JSON.parse(readFileSync(file(id), "utf8"));
    /** A scene as the state route serves it (its scene of parts), and its view on this installation. */
    const state = async (id: string) => await get("scenes/" + id + "/state") as SceneDoc;
    const viewAt = async (id: string) => viewOf({ doc: await state(id) }, lib.catalog);
    return { dir, lib, api, post, get, state, viewAt, made, scene: made.scene as string, file, stored };
  }
  /** Everything the public health says of the round and the stored data, as it is asked every 2 ms until `until`. */
  async function watch(api: ReturnType<typeof createRoomApi>, until: (h: any) => boolean) {
    const seen: unknown[] = [];
    for (let h: any = api.health(); ; await Bun.sleep(2), h = api.health()) { seen.push(h.house, h.selfCheck, h.skipped); if (until(h)) return seen; }
  }
  /** A public health says no number that grows with the store: yes or no, but the round, the builds kept and the stop. */
  const noCount = (seen: unknown[]) => seen.every(x => x === undefined || typeof x === "boolean" || Object.entries(x as object).every(([k, v]) => typeof v === "boolean" || ["round", "kept", "stopped"].includes(k)));
  test("a new project's demo scene is newRoom's scene of parts, its three workstations kept (REVIEW-E4 I-1)", async () => {
    const s = await installation(), workstations = (id: string) => Object.keys(s.stored(id).record.scene.parts).filter(k => k.startsWith("workstation-"));
    const created = (await s.post("projects/command", { id: "project.create", args: { name: "Demo study", template: "demo" } })).scene as string;
    const demo = (await s.post("projects/command", { id: "demo.open", args: {} })).scene as string;
    for (const id of [s.scene, created, demo]) expect(workstations(id)).toEqual(["workstation-a", "workstation-b", "workstation-s"]);
    s.api.close();
  }, 120_000);
  test("the public health says yes or no through a round, of a scene that opens read-only and of one it cannot read", async () => {
    const s = await installation();
    const d = s.stored(s.scene);
    d.record.scene.lock[0].digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(d));
    const other = (await s.post("projects/command", { id: "project.scene", args: { project: s.made.project, template: "demo" } })).scene as string;
    s.api.close();
    const pub = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void pub.selfCheck();
    const round = pub.tidy(), seen = await watch(pub, h => h.house?.round === 1 && h.selfCheck?.round === 1 && h.selfCheck.done === true);
    expect(await round).toMatchObject({ stay: 1, done: true });
    expect(noCount(seen)).toBe(true);
    expect(pub.health().selfCheck).toMatchObject({ missingEdition: false, unreadable: false, readOnly: true });
    expect(pub.health().house?.stay).toBe(true);
    pub.close();
    // a scene file that is not JSON: the store skips it and its look cannot read it; the public health says only that there is one
    writeFileSync(s.file(other), "{");
    const again = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void again.selfCheck();
    const seen2 = await watch(again, h => h.selfCheck?.done === true);
    expect(noCount(seen2)).toBe(true);
    expect(again.health().selfCheck).toMatchObject({ unreadable: true, readOnly: true });
    expect(typeof again.health().skipped.scenes).toBe("boolean");
    again.close();
  }, 120_000);



  test("a lock entry that does not open makes the scene read-only with the reason, as a bad pin does, never a missing edition", async () => {
    const s = await installation();
    await s.api.tidy();
    // the scene of parts' own lock, not the pins beside it: an entry whose release this installation does not have
    const bad = s.stored(s.scene), entry = bad.record.scene.lock.find((p: { id: string }) => p.id.startsWith("video-wall@"));
    entry.digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const text = readFileSync(s.file(s.scene), "utf8");
    expect((await s.get("scenes/" + s.scene + "/state")).id).toBe(s.scene);
    const why = (await s.get("scenes/" + s.scene + "/meta")).readOnly as string;
    expect(why).toContain("This scene opens read-only");
    expect(why).toContain(entry.id);
    const wall = (await s.viewAt(s.scene)).byId.get("wall-display")!;
    const refused = await s.post("scenes/" + s.scene + "/command", { id: "parts.move", args: { part: wall.id, x: wall.x + 0.1 } });
    expect([refused.ok, refused.error.code]).toEqual([false, "read_only"]);
    expect(await s.api.tidy()).toMatchObject({ stay: 1 });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    s.api.close();
    // the self-check counts it as read-only, not as a scene on a missing edition
    const pub = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void pub.selfCheck();
    await watch(pub, h => h.selfCheck?.done === true);
    expect(pub.health().selfCheck).toMatchObject({ missingEdition: false, unreadable: false, readOnly: true });
    pub.close();
  }, 120_000);

  test("a lock entry of an edition with no build here opens the scene read-only with the reason (REVIEW-D m4)", async () => {
    const s = await installation();
    await s.api.tidy();
    const bad = s.stored(s.scene), entry = bad.record.scene.lock.find((p: { id: string }) => p.id.startsWith("video-wall@"));
    const part = Object.values(bad.record.scene.parts).find((p: any) => p.is === entry.id) as { is: string };
    entry.id = part.is = "ghost-wall@1"; entry.digest = "f".repeat(64);
    bad.record.scene.lock.sort((a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : 1);
    writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const state = await s.state(s.scene);
    expect(state.id).toBe(s.scene);
    expect(viewOf({ doc: state }, s.lib.catalog).assets.find(i => i.release === "ghost-wall@1")).toBeDefined();
    const why = (await s.get("scenes/" + s.scene + "/meta")).readOnly as string;
    expect([why, why]).toEqual([expect.stringContaining("This scene opens read-only"), expect.stringContaining("ghost-wall@1")]);
    // its state and history answer; every command that reads the builds is refused with the reason, never an internal error
    // (REVIEW-D-2 I-B.1)
    const ghost = Object.entries(bad.record.scene.parts).find(([, p]) => p === part)![0], command = (id: string, args: object = {}) => s.post("scenes/" + s.scene + "/command", { id, args });
    for (const id of ["state", "history.list"]) expect((await command(id)).ok).toBe(true);
    for (const [id, args] of [["content.list", {}], ["measure.clearance", { part: ghost }], ["person.report", {}], ["person.measure", { person: "operator-a", to: { part: "station-a", member: "floor" } }],
      ["discover", {}], ["layer.list", {}], ["design.list", {}], ["assessment.check", {}]] as const) {
      const out = await command(id, args);
      expect([id, out.ok, out.error?.code, out.error?.message]).toEqual([id, false, "read_only", why]);
    }
    // the page's own reads of content (polled every minute) and discover go by the same rule (REVIEW-D-3 I-1)
    for (const route of ["content", "discover"]) {
      const res = await s.api.fetch(new Request("http://localhost/api/scenes/" + s.scene + "/" + route)), out = await res.json() as any;
      expect([route, res.status < 500, JSON.stringify(out).includes("read_only"), JSON.stringify(out).includes("ghost-wall@1")]).toEqual([route, true, true, true]);
    }
    s.api.close();
  }, 120_000);
  test("an edit keeps a scene's releases, and a pin that does not verify makes it read-only", async () => {
    const s = await installation();
    await s.api.tidy();
    const stored = s.stored(s.scene), wall = (await s.viewAt(s.scene)).assets.find(i => i.release.startsWith("video-wall@1#"))!;
    expect((await s.post("scenes/" + s.scene + "/command", { id: "parts.move", args: { part: wall.id, x: wall.x + 0.1 } })).ok).toBe(true);
    expect(s.stored(s.scene).record.scene.lock).toEqual(stored.record.scene.lock);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toBeUndefined();
    // a pin to a release this installation does not have: the scene opens, says why it is read-only, and refuses edits
    const bad = s.stored(s.scene);
    bad.record.scene.lock[0].digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const text = readFileSync(s.file(s.scene), "utf8");
    expect((await s.get("scenes/" + s.scene + "/state")).id).toBe(s.scene);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toContain("This scene opens read-only");
    const refused = await s.post("scenes/" + s.scene + "/command", { id: "parts.move", args: { part: wall.id, x: wall.x } });
    expect([refused.ok, refused.error.code]).toEqual([false, "read_only"]);
    // an assessment is run and read, never saved or configured
    expect((await s.post("scenes/" + s.scene + "/command", { id: "assessment.run", args: {} })).ok).toBe(true);
    for (const [id, args] of [["assessment.run", { saveName: "Baseline" }], ["assessment.configure", {}]] as const) {
      const r = await s.post("scenes/" + s.scene + "/command", { id, args });
      expect([id, r.ok, r.error?.code]).toEqual([id, false, "read_only"]);
    }
    // nor a named version saved of it
    const versions = under(join(s.dir, "projects")).filter(f => f.includes("/versions/")).length;
    const save = await s.post("projects/command", { id: "project.save", args: { project: s.made.project, scene: s.scene, name: "Of a read-only scene" } });
    expect([save.ok, save.error?.code]).toEqual([false, "read_only"]);
    expect(under(join(s.dir, "projects")).filter(f => f.includes("/versions/")).length).toBe(versions);
    expect(await s.api.tidy()).toMatchObject({ stay: 1 });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    // the one write of a read-only scene: opening the demo resets the visitor's own demo scene to the furnished default, on
    // today's releases (the owner's decision: the demo is a fresh start each time)
    const own = (await s.post("projects/command", { id: "demo.open", args: {} })).scene as string;
    const ownBad = s.stored(own); ownBad.record.scene.lock[0].digest = "f".repeat(64); writeFileSync(s.file(own), JSON.stringify(ownBad));
    expect((await s.get("scenes/" + own + "/meta")).readOnly).toContain("This scene opens read-only");
    const reset = await s.post("projects/command", { id: "demo.open", args: { scene: own } });
    expect(reset).toMatchObject({ scene: own, reset: true });
    expect((await s.get("scenes/" + own + "/meta")).readOnly).toBeUndefined();
    expect(pinNotice(s.stored(own).record.scene.lock, s.lib.catalog.editions)).toBeUndefined();
    s.api.close();
  }, 120_000);

});
