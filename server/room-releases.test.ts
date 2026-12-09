// Releases of the editions (component library step 4): every build frozen with a digest and a lock, its own pin its second
// key; a stored scene names its releases, verified when it is opened (one that fails opens it read-only, and nothing changes);
// following to a new release passes the names a scene holds through the release's earlier names (was), and refuses a name
// that is gone; the one-time rewrite of a store, on a copy first, a second time changing nothing.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog, type RoomScene } from "../shared/room.ts";
import { COPY } from "./housekeeping.ts";
import { createRoomApi } from "./room-api.ts";
import { followScene } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { editionRelease, loadRoomLibrary } from "./room-library.ts";
import { newRoom, RoomError } from "./room-model.ts";
import { openEditions, pinNotice, pinsFor } from "./room-releases.ts";
import { convert } from "../tools/room-releases.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "synergon-releases-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const shipped = (asset: string) => library.catalog.releases.find(r => r.asset === asset && r.version === "1" && !r.retained)!;
const demo = () => newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo").scene;
const refusal = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof RoomError) return e; throw e; } throw new Error("accepted"); };

describe("the releases of the editions", () => {
  test("every edition's build is released: its id the edition, its second key the build's pin, and it opens by its pin", () => {
    expect(library.shipped.length).toBe(12);
    for (const r of library.shipped) {
      const build = library.catalog.releases.find(b => r.keys.includes(b.id))!;
      expect([r.id, r.keys]).toEqual([build.asset + "@" + build.version, [build.id]]);
      expect("release" in open(r, { id: r.id, digest: r.digest })).toBe(true);
      expect(library.catalog.editions!.of(build.id)!.digest).toBe(r.digest);
      expect(library.catalog.editions!.current(r.id)!.digest).toBe(r.digest);
    }
    // the same build released twice gives the same digest (the release is of what the build is, not of when it was made)
    const rig = library.shipped.find(r => r.id === "rig-b@1")!, again = editionRelease({ asset: "rig-b", version: "1", lifted: join(root, "lib", "build", "rig-b@1", "lifted"), build: rig.keys[0]!.slice(-64) });
    expect(again.digest).toBe(rig.digest);
  });
  test("a scene names the releases of its builds; a pin that does not verify opens it read-only, with a plain notice", () => {
    const scene = demo(), pins = pinsFor(scene, library.catalog)!;
    expect(pins.length).toBe(new Set(sceneReleases(scene).map(b => b.split("#")[0])).size);
    expect(pinNotice(pins, library.catalog)).toBeUndefined();
    const wrong = [{ ...pins[0]!, digest: "0".repeat(64) }], other = [{ ...pins[0]!, id: pins[1]!.id }];
    expect(pinNotice(wrong, library.catalog)).toMatch(/^This scene opens read-only: it names releases this installation cannot verify \(.* is not a release of this installation\)\. Nothing in it has been changed\./);
    expect(pinNotice(other, library.catalog)).toContain("is of " + pins[0]!.id + ", not of " + pins[1]!.id);
    // a stored release file that was changed does not verify, and is left out of the store
    const folder = join(root, "tampered"), r = library.shipped[0]!;
    openEditions(folder, [r]);
    const file = join(folder, r.digest + ".json"), text = readFileSync(file, "utf8");
    writeFileSync(file, text.replace(/"keys":\["/, "\"keys\":[\"x"));
    const back = openEditions(folder, []);
    expect(back.health()).toEqual({ releases: 0, skipped: 1 });
    expect(pinNotice([{ id: r.id, digest: r.digest }], { editions: back })).toContain("is not a release of this installation");
    // a release this installation ships is written again from the release when its file was changed
    expect(openEditions(folder, [r]).health()).toEqual({ releases: 1, skipped: 0 });
    expect(readFileSync(file, "utf8")).toBe(text);
  });
});

describe("following to a new release", () => {
  // A new build of the video wall in which the screen, the two ports and the lift have new names, each naming the old one as
  // an earlier name (was): the build's description and its release are both made from the built ones.
  function renamed(withWas = true) {
    const now = shipped("video-wall"), names: [string, string][] = [["S_screen", "S_display"], ["D_port_power", "D_power_in"], ["D_port_video", "D_video_in"], ["J_mount_height", "J_lift"]];
    const inventory = JSON.parse(library.files.get(servedAt(now, "inventory.json"))!.toString()) as { path: string }[];
    const payload = new Map(inventory.map(f => [f.path, Buffer.from(library.files.get(servedAt(now, f.path))!)]));
    let manifest = payload.get("manifest.json")!.toString();
    for (const [a, b] of names) manifest = manifest.replaceAll(a, b);
    payload.set("manifest.json", Buffer.from(manifest));
    const { digest } = releaseInventory(payload), pin = "video-wall@1#" + digest;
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
    const catalog: RoomCatalog = { ...library.catalog, releases, shipped: new Set([...library.catalog.shipped!].filter(id => id !== now.id).concat(pin)), editions: openEditions(store, [...others, release]) };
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
  test("a rename through was is followed: the build, the adjustment, the screen, the look and the cables, each counted once", () => {
    const { catalog, pin, release, old } = renamed(), scene = holding(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!;
    const cabled = JSON.stringify(scene.layers?.cabling).includes('"instance":"' + wall.id + '"');
    const f = followScene(scene, catalog, pinsFor(scene, library.catalog));
    const now = f.scene.instances.find(i => i.id === wall.id)!;
    expect([now.release, now.pose]).toEqual([pin, { J_lift: 0.1 }]);
    expect(f.scene.content!.shows![wall.id]).toEqual({ S_display: { source: "page" } });
    expect(f.scene.people.find(p => p.stand)!.stand!.aims!.look).toEqual({ instance: wall.id, member: "S_display" });
    const ends = (s: RoomScene) => Object.values((s.layers!.cabling as { links: Record<string, { from: { instance: string; port: string }; to: { instance: string; port: string } }> }).links)
      .flatMap(l => [l.from, l.to]).filter(e => e.instance === wall.id).map(e => e.port).sort();
    expect(cabled).toBe(true);
    expect([ends(scene), ends(f.scene)]).toEqual([["D_port_power", "D_port_video"], ["D_power_in", "D_video_in"]]);
    expect(f.counts.renamed).toBe(4);   // the screen, the lift, the two ports
    expect(f.counts.moved).toBe(1);
    expect(f.pins!.find(p => p.id === "video-wall@1")).toEqual({ id: "video-wall@1", digest: release.digest });
    expect(f.pins!.some(p => p.digest === old.digest)).toBe(false);
    // the scene it came from is as it was, and following again changes nothing
    expect(scene.instances.find(i => i.id === wall.id)!.pose).toEqual({ J_mount_height: 0.1 });
    const again = followScene(f.scene, catalog, f.pins);
    expect([again.scene === f.scene, again.pins]).toEqual([true, f.pins]);
  });
  test("a name that is gone without an earlier name is refused, and the scene keeps its build", () => {
    const { catalog } = renamed(false), scene = holding();
    const e = refusal(() => followScene(scene, catalog, pinsFor(scene, library.catalog)));
    expect(e.code).toBe("stays");
    expect(e.message).toContain('video-wall@1 has no property "J_mount_height"');
    expect(e.message).toContain('video-wall@1 has no frame "S_screen"');
  });
});

describe("a store", () => {
  async function installation() {
    const dir = mkdtempSync(join(root, "data-")), build = join(dir, "build");
    mkdirSync(build, { recursive: true });
    cpSync(join(root, "lib", "build"), build, { recursive: true });
    const lib = await loadRoomLibrary(build);
    const api = createRoomApi({ dataDir: dir, catalog: lib.catalog });
    const post = async (path: string, body: unknown) => (await api.fetch(new Request("http://localhost/api/" + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify(body) }))).json() as Promise<any>;
    const get = async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>;
    const made = await post("projects/command", { id: "workspace.create", args: { template: "demo" } });
    const under = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? under(join(d, e.name)) : [join(d, e.name)]);
    const file = (id: string) => under(join(dir, "projects")).find(f => f.endsWith("scenes/" + id + ".json"))!;
    return { dir, lib, api, post, get, made, scene: made.scene as string, file, under };
  }
  test("a scene is made naming its releases, an edit keeps them, and a pin that does not verify makes it read-only", async () => {
    const s = await installation(), stored = JSON.parse(readFileSync(s.file(s.scene), "utf8"));
    expect(stored.pins.length).toBeGreaterThan(5);
    const wall = stored.record.scene.instances.find((i: { release: string }) => i.release.startsWith("video-wall@1#"));
    expect((await s.post("scenes/" + s.scene + "/command", { id: "instances.move", args: { instance: wall.id, x: wall.x + 0.1 } })).ok).toBe(true);
    expect(JSON.parse(readFileSync(s.file(s.scene), "utf8")).pins).toEqual(stored.pins);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toBeUndefined();
    // a pin to a release this installation does not have: the scene opens, says why it is read-only, and refuses edits
    const bad = JSON.parse(readFileSync(s.file(s.scene), "utf8"));
    bad.pins[0].digest = "f".repeat(64); writeFileSync(s.file(s.scene), JSON.stringify(bad));
    const text = readFileSync(s.file(s.scene), "utf8");
    expect((await s.get("scenes/" + s.scene + "/state")).id).toBe(s.scene);
    expect((await s.get("scenes/" + s.scene + "/meta")).readOnly).toContain("This scene opens read-only");
    const refused = await s.post("scenes/" + s.scene + "/command", { id: "instances.move", args: { instance: wall.id, x: wall.x } });
    expect([refused.ok, refused.error.code]).toEqual([false, "read_only"]);
    expect(await s.api.tidy()).toMatchObject({ stay: 1 });
    expect(readFileSync(s.file(s.scene), "utf8")).toBe(text);
    s.api.close();
  }, 120_000);
  test("the one-time rewrite: a scene from before releases comes to name them, on a complete copy first; a second run changes nothing", async () => {
    const s = await installation();
    await s.post("projects/command", { id: "project.save", args: { project: s.made.project, scene: s.scene, name: "Then" } });
    s.api.close();
    // as a release before releases left it: no pins anywhere
    for (const f of s.under(join(s.dir, "projects"))) {
      if (f.endsWith(".pins.json")) rmSync(f);
      else if (f.includes("/scenes/")) { const d = JSON.parse(readFileSync(f, "utf8")); delete d.pins; writeFileSync(f, JSON.stringify(d)); }
    }
    const before = s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    const dry = await convert({ data: s.dir, local: true, dryRun: true });
    // the example a new installation opens with, the demo scene, and its named version
    expect([dry.scenes, dry.versions]).toEqual([{ read: 2, converted: 2, moved: 0, unchanged: 0, refused: 0, unreadable: 0 }, { read: 1, converted: 1, moved: 0, unchanged: 0, refused: 0, unreadable: 0 }]);
    expect(s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"))).toEqual(before);
    expect(existsSync(join(s.dir, COPY))).toBe(false);
    const run = await convert({ data: s.dir, local: true });
    expect([run.scenes.converted, run.versions.converted, run.pins.installed, run.pins.released]).toEqual([2, 1, run.pins.builds, run.pins.builds]);
    expect((run as { after: object }).after).toEqual({ pinned: 3, unpinned: 0, readOnly: 0, missingBuild: 0, unreadable: 0 });
    // the copy holds the files as they were
    expect(s.under(join(s.dir, COPY, "projects")).map(f => readFileSync(f, "utf8")).sort()).toEqual([...before].sort());
    expect(JSON.parse(readFileSync(join(s.dir, COPY, "copied.json"), "utf8"))).toMatchObject({ scenes: 2 });
    const after = s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"));
    const again = await convert({ data: s.dir, local: true });
    expect([again.scenes.unchanged, again.versions.unchanged, again.scenes.converted, again.versions.converted]).toEqual([2, 1, 0, 0]);
    expect(s.under(join(s.dir, "projects")).map(f => readFileSync(f, "utf8"))).toEqual(after);
  }, 180_000);
});
