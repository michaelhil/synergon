// Releases of the editions (component library step 4): every build frozen with a digest and a lock, its own pin its second
// key; a stored scene names its releases, verified when it is opened (one that fails opens it read-only, and nothing changes);
// following to a new release passes the names a scene and its undo history hold through the release's earlier names (was),
// and refuses a name that is gone; the first round copies the projects once, then names releases; the tool for a copy.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { open } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog, type RoomScene } from "../shared/room.ts";
import { COPY, keepHouse } from "./housekeeping.ts";
import { ProjectStore } from "./project-store.ts";
import { createRoomApi } from "./room-api.ts";
import { currentBuilds, followScene } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { editionRelease, loadRoomLibrary } from "./room-library.ts";
import { newRoom, RoomError, type RoomRecord } from "./room-model.ts";
import { addEmbedded, CONVERTED, dropEmbedded, memoryEditions, openEditions, pinNotice, pinsFor, readPins } from "./room-releases.ts";
import { convert } from "../tools/room-releases.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "synergon-releases-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const shipped = (asset: string) => library.catalog.releases.find(r => r.asset === asset && r.version === "1" && !r.retained)!;
const demo = () => newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo").scene;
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
    expect(library.shipped.length).toBe(12);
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
    const editions = library.catalog.editions, scene = demo(), pins = pinsFor(scene, editions);
    expect(pins.length).toBe(new Set(sceneReleases(scene).map(b => b.split("#")[0])).size);
    expect(pinNotice(pins, editions)).toBeUndefined();
    const wrong = [{ ...pins[0]!, digest: "0".repeat(64) }], other = [{ ...pins[0]!, id: pins[1]!.id }];
    expect(pinNotice(wrong, editions)).toMatch(/^This scene opens read-only: it names releases this installation cannot verify \(.* is not a release of this installation\)\. Nothing in it has been changed\./);
    expect(pinNotice(other, editions)).toContain("is of " + pins[0]!.id + ", not of " + pins[1]!.id);
    // a release list out of its shape says so, in words
    for (const raw of ["x", [{ id: 1 }], [{ ...pins[0], more: 1 }]]) expect(pinNotice(readPins(raw), editions)).toContain("(the scene's release list is damaged)");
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
  function holding(): RoomScene {
    const scene = demo(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!;
    wall.pose = { J_mount_height: 0.1 };
    scene.content = { sources: { page: { kind: "page", url: "https://example.org/", label: "x" } }, shows: { [wall.id]: { S_screen: { source: "page" } } } };
    scene.people.find(p => p.stand)!.stand!.aims = { look: { instance: wall.id, member: "S_screen" } };
    return scene;
  }
  type Ends = { links: Record<string, { from: { instance: string; port: string }; to: { instance: string; port: string } }> };
  const ends = (cabling: unknown, wall: string) => Object.values((cabling as Ends).links).flatMap(l => [l.from, l.to]).filter(e => e.instance === wall).map(e => e.port).sort();
  test("a rename through was is followed: the build, the adjustment, the screen, the look and the cables, each counted once", () => {
    const { catalog, pin, release, old } = renamed(), scene = holding(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!;
    const f = followScene(scene, catalog, pinsFor(scene, library.catalog.editions));
    const now = f.scene.instances.find(i => i.id === wall.id)!;
    expect([now.release, now.pose]).toEqual([pin, { J_lift: 0.1 }]);
    expect(f.scene.content!.shows![wall.id]).toEqual({ S_display: { source: "page" } });
    expect(f.scene.people.find(p => p.stand)!.stand!.aims!.look).toEqual({ instance: wall.id, member: "S_display" });
    expect([ends(scene.layers!.cabling, wall.id), ends(f.scene.layers!.cabling, wall.id)]).toEqual([["D_port_power", "D_port_video"], ["D_power_in", "D_video_in"]]);
    expect(f.counts.renamed).toBe(4);   // the screen, the lift, the two ports
    expect(f.counts.moved).toBe(1);
    expect(f.pins.find(p => p.id === "video-wall@1")).toEqual({ id: "video-wall@1", digest: release.digest });
    expect(f.pins.some(p => p.digest === old.digest)).toBe(false);
    // the scene it came from is as it was, and following again changes nothing
    expect(scene.instances.find(i => i.id === wall.id)!.pose).toEqual({ J_mount_height: 0.1 });
    const again = followScene(f.scene, catalog, f.pins);
    expect([again.scene === f.scene, again.pins]).toEqual([true, f.pins]);
    // the same for a stored record with its undo history (what a round writes): a second follow changes nothing
    const once = currentBuilds({ scene, history: [] }, catalog, pinsFor(scene, library.catalog.editions)), twice = currentBuilds(once.record, catalog, once.pins);
    expect([once.record.scene.version, twice.record === once.record, twice.pins, twice.limited]).toEqual([scene.version + 1, true, once.pins, 0]);
  });
  test("the undo history follows the same renames: an undo brings back no name the build does not have", () => {
    const { catalog } = renamed(), scene = holding(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!, person = scene.people.find(p => p.stand)!;
    const record: RoomRecord = { scene: { ...scene, version: 4 }, history: [
      { version: 1, command: "content.set", key: "content", before: scene.content! },
      { version: 2, command: "cabling.set", key: "layer/cabling", before: scene.layers!.cabling },
      { version: 3, command: "people.aim", key: "person/" + person.id, before: person },
      { version: 4, command: "poses.set", key: "poses", before: [{ instance: wall.id, pose: { J_mount_height: 0.2 } }] },
    ] as unknown as RoomRecord["history"] };
    const h = currentBuilds(record, catalog, pinsFor(scene, library.catalog.editions)).record.history;
    expect((h[0]!.before as RoomScene["content"])!.shows![wall.id]).toEqual({ S_display: { source: "page" } });
    expect(ends(h[1]!.before, wall.id)).toEqual(["D_power_in", "D_video_in"]);
    expect((h[2]!.before as typeof person).stand!.aims!.look).toEqual({ instance: wall.id, member: "S_display" });
    expect((h[3]!.before as { pose: object }[])[0]!.pose).toEqual({ J_lift: 0.2 });
  });
  test("a name that is gone without an earlier name is refused, and the scene keeps its build", () => {
    const { catalog } = renamed(false), scene = holding();
    const e = refusal(() => followScene(scene, catalog, pinsFor(scene, library.catalog.editions)));
    expect(e.code).toBe("stays");
    expect(e.message).toContain('video-wall@1 has no property "J_mount_height"');
    expect(e.message).toContain('video-wall@1 has no frame "S_screen"');
  });
});

describe("a store", () => {
  /** A local installation with a demo scene and, beside its builds, an earlier build of the rig (`older`). */
  async function installation() {
    const dir = mkdtempSync(join(root, "data-")), build = join(dir, "build"), older = another("rig-b", m => { const j = JSON.parse(m); j.title += " (a build before)"; return JSON.stringify(j); });
    for (const [name, bytes] of older.payload) { const path = join(dir, "library-archive", older.digest, name); mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, bytes); }
    writeFileSync(join(dir, "library-archive", older.digest, ".pin"), older.pin); rmSync(join(dir, "library-archive", older.digest, "inventory.json"), { force: true });
    cpSync(join(root, "lib", "build"), build, { recursive: true });
    const lib = await loadRoomLibrary(build);
    const api = createRoomApi({ dataDir: dir, catalog: lib.catalog });
    const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
    const get = async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>;
    const made = await post("projects/command", { id: "workspace.create", args: { template: "demo" } });
    const file = (id: string) => under(join(dir, "projects")).find(f => f.endsWith("scenes/" + id + ".json"))!;
    const stored = (id: string) => JSON.parse(readFileSync(file(id), "utf8"));
    return { dir, lib, older, api, post, get, made, scene: made.scene as string, file, stored };
  }
  test("the first round copies the projects once, then scenes name their releases; the copy's builds are kept while it is there", async () => {
    const s = await installation();
    await s.api.selfCheck();   // the look at the start, as the server makes it
    expect(s.api.health().conversion).not.toHaveProperty("unpinned");   // before the marker: it would say how many scenes there are
    // before the first round nothing names a release: a scene made, an edit, a version saved
    expect(s.stored(s.scene).pins).toBeUndefined();
    await s.post("projects/command", { id: "project.save", args: { project: s.made.project, scene: s.scene, name: "Then" } });
    const version = under(join(s.dir, "projects")).find(f => f.includes("/versions/"))!;
    expect(Object.keys(JSON.parse(readFileSync(version, "utf8")))).toEqual(["id", "name", "scene"]);
    // the scene as the earlier rig build left it
    const d = s.stored(s.scene);
    for (const i of d.record.scene.instances) if (i.release.startsWith("rig-b@1#")) i.release = s.older.pin;
    for (const p of d.record.scene.people) for (const at of [p.sit, p.stand]) if (at?.release.startsWith("rig-b@1#")) at.release = s.older.pin;
    writeFileSync(s.file(s.scene), JSON.stringify(d));
    const before = readFileSync(s.file(s.scene), "utf8");
    // a copy that does not hold what its manifest says is left for the owner: nothing is converted
    mkdirSync(join(s.dir, COPY, "projects"), { recursive: true });
    writeFileSync(join(s.dir, COPY, "manifest.json"), JSON.stringify({ files: 99, bytes: 1, sha256: {} }));
    expect(await s.api.tidy()).toMatchObject({ stopped: "copy", moved: 0, pinned: 0 });
    expect(existsSync(join(s.dir, CONVERTED))).toBe(false);
    expect(s.api.health().conversion).toMatchObject({ marker: false, copyChecked: false, converted: 0, moved: 0, refused: 0 });
    rmSync(join(s.dir, COPY), { recursive: true });
    // a copy whose file changed, its size the same: the manifest's sha256 says so, and nothing is converted
    const { copyBeforeReleases } = await import("./housekeeping.ts"), logged: any[] = [], log = (w: object) => logged.push(w);
    const sceneIn = (dir: string) => under(dir).find(f => f.endsWith("scenes/" + s.scene + ".json"))!;
    const copy = mkdtempSync(join(root, "copy-")); cpSync(join(s.dir, "projects"), join(copy, "projects"), { recursive: true });
    expect(copyBeforeReleases(copy, log)).toBe(true);   // made, checked, marker
    expect(JSON.parse(readFileSync(join(copy, COPY, "manifest.json"), "utf8")).sha256[relative(join(copy, "projects"), sceneIn(join(copy, "projects"))).split("\\").join("/")]).toMatch(/^[0-9a-f]{64}$/);
    rmSync(join(copy, CONVERTED));
    const inCopy = sceneIn(join(copy, COPY, "projects")), text = readFileSync(inCopy, "utf8");
    writeFileSync(inCopy, text.replace(/"version":(\d)/, (_, d) => `"version":${(+d + 1) % 10}`));
    expect(copyBeforeReleases(copy, log)).toBe(false);
    expect(existsSync(join(copy, CONVERTED))).toBe(false);
    // a manifest of an earlier kind, without a sha256 per file: the copy is made again
    writeFileSync(inCopy, text);
    const manifest = JSON.parse(readFileSync(join(copy, COPY, "manifest.json"), "utf8"));
    writeFileSync(join(copy, COPY, "manifest.json"), JSON.stringify({ files: manifest.files, bytes: manifest.bytes }));
    expect(copyBeforeReleases(copy, log)).toBe(true);
    expect(logged.some(w => w.why === "its manifest has no sha256 per file")).toBe(true);
    expect(Object.keys(JSON.parse(readFileSync(join(copy, COPY, "manifest.json"), "utf8")).sha256).length).toBe(manifest.files);
    rmSync(join(copy, CONVERTED));
    // a copy of an earlier state (a start that stopped before the marker, then edits under the release before): made again
    writeFileSync(inCopy, text);
    writeFileSync(sceneIn(join(copy, "projects")), text.replace(/"name":"([^"]*)"/, '"name":"$1 edited"'));
    expect(copyBeforeReleases(copy, log)).toBe(true);
    expect(logged.some(w => "copyRemade" in w)).toBe(true);
    expect(readFileSync(sceneIn(join(copy, COPY, "projects")), "utf8")).toBe(readFileSync(sceneIn(join(copy, "projects")), "utf8"));
    expect(JSON.parse(readFileSync(join(copy, CONVERTED), "utf8"))).toMatchObject({ checked: true, copy: COPY });
    rmSync(copy, { recursive: true });
    // during the round and the check after it, the health never says how many scenes name no releases: the look that began
    // before the marker says nothing, the one after it says 0
    const seen = new Set<unknown>(), round = s.api.tidy();
    for (let done = false; !done; await Bun.sleep(2)) {
      const h: any = s.api.health(); seen.add(h.conversion.unpinned);
      done = h.house?.round === 2 && h.selfCheck?.round === 2 && h.selfCheck.done;
    }
    expect(await round).toMatchObject({ moved: 1, pinned: 2, stay: 0, deleted: 0, kept: 1, done: true });
    expect([...seen].sort()).toEqual([0, undefined]);
    expect(existsSync(join(s.dir, CONVERTED))).toBe(true);
    expect(s.api.health().conversion).toMatchObject({ marker: true, copyChecked: true, copy: true, unpinned: 0, converted: 3, moved: 1, refused: 0 });
    expect(JSON.parse(readFileSync(join(s.dir, COPY, "manifest.json"), "utf8"))).toMatchObject({ files: under(join(s.dir, COPY, "projects")).length });
    const copied = under(join(s.dir, COPY)).find(f => f.endsWith("scenes/" + s.scene + ".json"))!;
    expect(readFileSync(copied, "utf8")).toBe(before);
    // from now on every scene names its releases; a named version holds them in its own file
    const pins = s.stored(s.scene).pins;
    expect(pins.length).toBeGreaterThan(5);
    expect(pinNotice(pins, s.lib.catalog.editions)).toBeUndefined();
    expect(Object.keys(JSON.parse(readFileSync(version, "utf8")))).toEqual(["id", "name", "scene", "pins"]);
    expect(existsSync(version.replace(".json", ".pins.json"))).toBe(false);
    // going back to the copy: the scene put back opens on the build it names, kept for it
    const now = readFileSync(s.file(s.scene), "utf8");
    writeFileSync(s.file(s.scene), before);
    expect((await s.get("scenes/" + s.scene + "/state")).instances.some((i: { release: string }) => i.release === s.older.pin)).toBe(true);
    writeFileSync(s.file(s.scene), now);
    // with the copy removed (on the owner's word) its builds go, and no copy is ever made again: the data is converted
    rmSync(join(s.dir, COPY), { recursive: true });
    expect(await s.api.tidy()).toMatchObject({ moved: 0, deleted: 1, kept: 0, done: true });
    expect(s.api.health().conversion).toMatchObject({ marker: true, copyChecked: true, copy: false });
    expect(existsSync(join(s.dir, COPY))).toBe(false);
    expect(s.stored(s.scene).pins).toEqual(pins);
    s.api.close();
  }, 120_000);
  /** The scene as the earlier rig build left it: something to move, not only pins. */
  const aged = (s: Awaited<ReturnType<typeof installation>>, id: string) => {
    const d = s.stored(id);
    for (const i of d.record.scene.instances) if (i.release.startsWith("rig-b@1#")) i.release = s.older.pin;
    for (const p of d.record.scene.people) for (const at of [p.sit, p.stand]) if (at?.release.startsWith("rig-b@1#")) at.release = s.older.pin;
    writeFileSync(s.file(id), JSON.stringify(d));
  };
  /** Everything the public health says of the conversion and the round, as it is asked every 2 ms until `until`. */
  async function watch(api: ReturnType<typeof createRoomApi>, until: (h: any) => boolean) {
    const seen: unknown[] = [];
    for (let h: any = api.health(); ; await Bun.sleep(2), h = api.health()) { seen.push(h.conversion, h.house, h.selfCheck, h.skipped); if (until(h)) return seen; }
  }
  /** A public health says no number that grows with the store: yes or no, but the round, the builds kept and the stop. */
  const noCount = (seen: unknown[]) => seen.every(x => x === undefined || typeof x === "boolean" || Object.entries(x as object).every(([k, v]) => typeof v === "boolean" || ["round", "kept", "stopped"].includes(k)));
  test("the public health says yes or no through a round on a lost build, and of a scene it cannot read", async () => {
    const s = await installation();
    const d = s.stored(s.scene), lost = "rig-b@1#" + "0".repeat(64);
    for (const i of d.record.scene.instances) if (i.release.startsWith("rig-b@1#")) i.release = lost;
    writeFileSync(s.file(s.scene), JSON.stringify(d));
    const other = (await s.post("projects/command", { id: "project.scene", args: { project: s.made.project, template: "demo" } })).scene as string;
    s.api.close();
    const pub = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void pub.selfCheck();
    const round = pub.tidy(), seen = await watch(pub, h => h.house?.round === 1 && h.selfCheck?.round === 1 && h.selfCheck.done === true);
    expect(await round).toMatchObject({ stay: 1, done: true });
    expect(noCount(seen)).toBe(true);
    expect(pub.health().selfCheck).toMatchObject({ missingEdition: true, unreadable: false, readOnly: false });
    expect([pub.health().conversion, pub.health().house?.stay]).toEqual([{ marker: true, copyChecked: true, copy: true, allConverted: false, refused: true }, true]);
    pub.close();
    // a scene file that is not JSON: the store skips it and its look cannot read it; the public health says only that there is one
    writeFileSync(s.file(other), "{");
    const again = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void again.selfCheck();
    const seen2 = await watch(again, h => h.selfCheck?.done === true);
    expect(noCount(seen2)).toBe(true);
    expect(again.health().selfCheck).toMatchObject({ unreadable: true, missingEdition: true });
    expect(typeof again.health().skipped.scenes).toBe("boolean");
    again.close();
  }, 120_000);
  test("the public health says no count of the store, also after a restart in the middle of the first round", async () => {
    const s = await installation();
    for (let n = 0; n < 5; n++) await s.post("projects/command", { id: "project.scene", args: { project: s.made.project, template: "demo" } });
    s.api.close();
    const files = () => under(join(s.dir, "projects")).filter(f => f.includes("/scenes/")), pinned = () => files().filter(f => JSON.parse(readFileSync(f, "utf8")).pins).length;
    // the first round, stopped after three scenes (the service killed): the marker is written, some scenes converted, not all
    let n = 0;
    const killed = await keepHouse({ dataDir: s.dir, catalog: s.lib.catalog, store: new ProjectStore(s.dir, s.lib.catalog, () => {}, true), viewers: () => 0, stopped: () => ++n > 3, log: () => {} });
    expect([killed.done, existsSync(join(s.dir, CONVERTED)), pinned() > 0, pinned() < files().length]).toEqual([false, true, true, true]);
    // the restart: its look at the start begins after the marker, and the public health says whether all converted, not how many did not
    const pub = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true });
    void pub.selfCheck();
    const first = await watch(pub, h => h.selfCheck?.done === true);
    expect(noCount(first)).toBe(true);
    expect(pub.health().conversion).toEqual({ marker: true, copyChecked: true, copy: true, allConverted: false });
    // the round after it converts the rest; through the round and the check after it, still no count
    const round = pub.tidy(), after = await watch(pub, h => h.house?.round === 1 && h.selfCheck?.round === 1 && h.selfCheck.done === true);
    await round;
    expect(noCount(after)).toBe(true);
    expect(pinned()).toBe(files().length);
    expect(pub.health().conversion).toEqual({ marker: true, copyChecked: true, copy: true, allConverted: true, refused: false });
    pub.close();
  }, 120_000);
  test("scenes open during the first round: pins are written all the same, a move waits; the public health says yes or no", async () => {
    const s = await installation(), other = (await s.post("projects/command", { id: "project.scene", args: { project: s.made.project, template: "demo" } })).scene as string;
    aged(s, s.scene);   // something to move
    s.api.close();
    const pub = createRoomApi({ dataDir: s.dir, catalog: s.lib.catalog, publicMode: true, houseAfterMs: 100_000 });
    void pub.selfCheck();
    const hold = async (id: string) => { const r = (await pub.fetch(new Request("http://localhost/api/scenes/" + id + "/live"))).body!.getReader(); await r.read(); return r; };
    const movers = await hold(s.scene), current = await hold(other), before = readFileSync(s.file(s.scene), "utf8");
    const round = pub.tidy(), seen = await watch(pub, h => h.house?.round === 1 && h.selfCheck?.round === 1 && h.selfCheck.done === true);
    expect(await round).toMatchObject({ open: 1, moved: 0, stay: 0, done: false });
    expect(noCount(seen)).toBe(true);
    // the scene that only needed its pins has them though it is open; the one with a move waits, unchanged
    expect(s.stored(other).pins?.length).toBeGreaterThan(0);
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(before);
    expect(pub.health().house).toMatchObject({ done: false, scenesOpen: true, stay: false });
    expect(pub.health().conversion).toMatchObject({ allConverted: false, refused: false });
    // once its visitor leaves, the next round moves it
    await movers.cancel();
    const next = pub.tidy(), seen2 = await watch(pub, h => h.house?.round === 2 && h.selfCheck?.round === 2 && h.selfCheck.done === true);
    expect(await next).toMatchObject({ open: 0, moved: 1, done: true });
    expect(noCount(seen2)).toBe(true);
    expect(pub.health().conversion).toMatchObject({ allConverted: true, refused: false });
    await current.cancel();
    pub.close();
  }, 120_000);
  test("the conversion never moves a scene off a build that is gone: refused, counted, unchanged", async () => {
    const s = await installation();
    const d = s.stored(s.scene), lost = "rig-b@1#" + "0".repeat(64);
    for (const i of d.record.scene.instances) if (i.release.startsWith("rig-b@1#")) i.release = lost;
    writeFileSync(s.file(s.scene), JSON.stringify(d));
    const text = readFileSync(s.file(s.scene), "utf8");
    await s.api.selfCheck();
    expect(s.api.health().selfCheck).toMatchObject({ missingEdition: 1 });
    expect(await s.api.tidy()).toMatchObject({ stay: 1, done: true });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    expect(s.api.health().conversion).toMatchObject({ refused: 1 });
    s.api.close();
    // the tool: its look before says so, the scene is refused with why, and it fails
    rmSync(join(s.dir, CONVERTED)); rmSync(join(s.dir, COPY), { recursive: true });
    const run = await convert({ data: s.dir, local: true });
    expect([run.before.missingEdition, run.pins.installed < run.pins.builds, run.scenes.refused, run.ok]).toEqual([1, true, 1, false]);
    expect(run.refused).toEqual([{ file: relative(join(s.dir, "projects"), s.file(s.scene)), why: expect.stringContaining("stands on a build this installation does not have (" + lost) }]);
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
  }, 120_000);
  test("an edit keeps a scene's releases, and a pin that does not verify makes it read-only", async () => {
    const s = await installation();
    await s.api.tidy();
    const stored = s.stored(s.scene), wall = stored.record.scene.instances.find((i: { release: string }) => i.release.startsWith("video-wall@1#"));
    expect((await s.post("scenes/" + s.scene + "/command", { id: "instances.move", args: { instance: wall.id, x: wall.x + 0.1 } })).ok).toBe(true);
    expect(s.stored(s.scene).pins).toEqual(stored.pins);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toBeUndefined();
    // a pin to a release this installation does not have: the scene opens, says why it is read-only, and refuses edits
    const bad = s.stored(s.scene);
    bad.pins[0].digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const text = readFileSync(s.file(s.scene), "utf8");
    expect((await s.get("scenes/" + s.scene + "/state")).id).toBe(s.scene);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toContain("This scene opens read-only");
    const refused = await s.post("scenes/" + s.scene + "/command", { id: "instances.move", args: { instance: wall.id, x: wall.x } });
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
    expect(s.api.health().conversion).toMatchObject({ refused: 1 });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    // the one write of a read-only scene: opening the demo resets the visitor's own demo scene to the furnished default, on
    // today's releases (the owner's decision: the demo is a fresh start each time)
    const own = (await s.post("projects/command", { id: "demo.open", args: {} })).scene as string;
    const ownBad = s.stored(own); ownBad.pins[0].digest = "f".repeat(64); writeFileSync(s.file(own), JSON.stringify(ownBad));
    expect((await s.get("scenes/" + own + "/meta")).readOnly).toContain("This scene opens read-only");
    const reset = await s.post("projects/command", { id: "demo.open", args: { scene: own } });
    expect(reset).toMatchObject({ scene: own, reset: true });
    expect((await s.get("scenes/" + own + "/meta")).readOnly).toBeUndefined();
    expect(pinNotice(s.stored(own).pins, s.lib.catalog.editions)).toBeUndefined();
    s.api.close();
  }, 120_000);
  test("the tool: what it reads matches the disk, it copies first, a second run changes nothing; it refuses a folder in use", async () => {
    const s = await installation();
    await s.post("projects/command", { id: "project.save", args: { project: s.made.project, scene: s.scene, name: "Then" } });
    // a server holds the folder: the tool is refused, before it reads anything
    const busy = Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "tools", "room-releases.ts"), "--data", s.dir, "--local"]);
    expect([busy.exitCode, busy.stderr.toString()]).toEqual([1, expect.stringContaining("uses the data folder")]);
    s.api.close();
    const before = under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    const run = await convert({ data: s.dir, local: true });
    // the example a new installation opens with, the demo scene, and its named version
    expect(run.read).toEqual(run.disk);
    expect([run.disk.projects, run.disk.scenes, run.disk.versions]).toEqual([2, 2, 1]);
    expect([run.scenes.converted, run.versions.converted, run.pins.installed, run.pins.released, run.again, run.ok]).toEqual([2, 1, run.pins.builds, run.pins.builds, 0, true]);
    expect([run.unread, run.refusedAgain, run.refused]).toEqual([[], 0, []]);
    expect(run.before).toMatchObject({ unreadable: 0, missingEdition: 0, readOnly: 0, done: true });
    // the tool reads numbers also from a store of the public layout, whose health says yes or no
    const pubStore = new ProjectStore(s.dir, s.lib.catalog, () => {}, true);
    await pubStore.selfCheck(0, () => false);
    expect([pubStore.health().selfCheck?.readOnly, pubStore.selfCheckCounts()]).toEqual([false, expect.objectContaining({ readOnly: 0, missingEdition: 0, unreadable: 0, done: true })]);
    expect(run.entries).toEqual({ all: 3, folders: 2, files: 1 });   // two project folders and workspaces.json
    expect(run.selfCheck).toMatchObject({ scenes: 2, versions: 1, unreadable: 0, missingEdition: 0, readOnly: 0, done: true });
    // like the server's first round, it begins with the copy and its manifest, then the marker
    expect(under(join(s.dir, COPY, "projects")).map(f => readFileSync(f, "utf8")).sort()).toEqual([...before].sort());
    expect(existsSync(join(s.dir, CONVERTED))).toBe(true);
    const after = under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    expect(after).not.toEqual(before);
    const again = await convert({ data: s.dir, local: true });
    expect([again.scenes.unchanged, again.versions.unchanged, again.scenes.converted, again.versions.converted, again.ok]).toEqual([2, 1, 0, 0, true]);
    expect(under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"))).toEqual(after);
    // a project the store cannot read is counted on the disk, not read, and the tool says so
    mkdirSync(join(s.dir, "projects", "damaged"));
    writeFileSync(join(s.dir, "projects", "damaged", "project.json"), "{");
    const damaged = await convert({ data: s.dir, local: true });
    expect([damaged.disk.projects, damaged.read.projects, damaged.skipped.projects, damaged.ok]).toEqual([3, 2, 1, false]);
    rmSync(join(s.dir, "projects", "damaged"), { recursive: true });
    // a scene refused (a release it names does not verify here): the tool fails, and names it with why
    const good = readFileSync(s.file(s.scene), "utf8"), bad = JSON.parse(good);
    bad.pins[0].digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const refused = await convert({ data: s.dir, local: true });
    expect([refused.scenes.refused, refused.refusedAgain, refused.ok]).toEqual([1, 1, false]);
    expect(refused.refused).toEqual([{ file: relative(join(s.dir, "projects"), s.file(s.scene)), why: expect.stringContaining("This scene opens read-only") }]);
    expect(Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "tools", "room-releases.ts"), "--data", s.dir, "--local"]).exitCode).toBe(1);
    writeFileSync(s.file(s.scene), good);
    // a named version or a scene file whose assets or people are not as a stored scene's must be: not read, listed with why, the
    // report written all the same, the store's look counts it as not read (and so not converted), and the file is left as it is
    const versions = join(dirname(dirname(s.file(s.scene))), "versions"), named = join(versions, readdirSync(versions)[0]!), kept = readFileSync(named, "utf8");
    const withNull = (() => { const d = JSON.parse(good); d.record.scene.instances.push(null); return JSON.stringify(d); })();
    for (const [file, text] of [[named, '{"scene":{"nope":1}}'], [named, '{"scene":{"instances":[null],"people":[]}}'], [named, '{"scene":{"instances":[],"people":[null]}}'],
      [named, '{"scene":{"instances":[{"release":5}],"people":[]}}'], [s.file(s.scene), withNull]] as const) {
      writeFileSync(file, text);
      const malformed = await convert({ data: s.dir, local: true }), kind = file === named ? malformed.versions : malformed.scenes;
      expect([text, kind.unreadable, malformed.again, (malformed.selfCheck as { unreadable: number }).unreadable, malformed.ok]).toEqual([text, 1, 0, 1, false]);
      expect(malformed.refused).toEqual([{ file: relative(join(s.dir, "projects"), file), why: expect.stringContaining("could not be read") }]);
      expect(readFileSync(file, "utf8")).toBe(text);   // left as it is, for whoever repairs it
      if (text.includes("[null]}")) {   // and on the command line: the report, and exit 1
        const printed = Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "tools", "room-releases.ts"), "--data", s.dir, "--local"]);
        expect([printed.exitCode, JSON.parse(printed.stdout.toString()).refused.length]).toEqual([1, 1]);
      }
      writeFileSync(named, kept); writeFileSync(s.file(s.scene), good);
    }
    // the store's own look (the health): such a version is not read, so not counted as naming its releases either
    {
      writeFileSync(named, '{"scene":{"instances":[{"release":5}],"people":[]}}');
      const look = new ProjectStore(s.dir, s.lib.catalog, () => {}, false);
      await look.selfCheck(0, () => false);
      expect([look.selfCheckCounts()?.unreadable, look.unpinned()]).toEqual([1, 1]);
      writeFileSync(named, kept);
    }
    // files the store would never read: each listed by its path, and the tool fails
    const project = dirname(dirname(s.file(s.scene))), scene = readFileSync(s.file(s.scene), "utf8"), rel = (p: string) => relative(join(s.dir, "projects"), p);
    const odd = [
      join(s.dir, "projects", "no-project-json", "scenes", "00000000-0000-4000-8000-00000000aa01.json"),   // a project folder without project.json
      join(s.dir, "projects", ".hidden", "project.json"),                                                    // a project in a dot folder
      join(project, "scenes", "00000000-0000-4000-8000-00000000aa02.JSON"),                                   // a scene file ending .JSON
      join(project, "scenes", "nested", "project.json"),                                                      // a project inside another's scenes/
    ];
    for (const f of odd) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, f.endsWith("project.json") ? readFileSync(join(project, "project.json")) : scene); }
    const strange = await convert({ data: s.dir, local: true });
    expect([[...strange.unread].sort(), strange.ok]).toEqual([odd.map(rel).sort(), false]);
    expect(Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "tools", "room-releases.ts"), "--data", s.dir, "--local"]).exitCode).toBe(1);
  }, 240_000);
});
