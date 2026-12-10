// Releases of the editions (component library step 4): every build frozen with a digest and a lock, its own pin its second
// key; a stored scene names its releases, verified when it is opened (one that fails opens it read-only, and nothing changes);
// following to a new release passes the names a scene and its undo history hold through the release's earlier names (was),
// and refuses a name that is gone.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { followScene, recordFrom, viewOf } from "./test-stored.ts";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { open } from "../shared/components/src/index.ts";
import { sceneReleases, type RoomCatalog, type RoomEditions, type RoomScene } from "../shared/room.ts";
import { createRoomApi } from "./room-api.ts";
import { currentBuilds, followDoc } from "./room-builds.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { editionRelease, loadRoomLibrary } from "./room-library.ts";
import { flatOf, newRoom, RoomError, roomCommand, storedRecord, type RoomRecord } from "./room-model.ts";
import type { SceneDoc } from "../shared/scene.ts";
import { addEmbedded, dropEmbedded, memoryEditions, openEditions, pinNotice } from "./room-releases.ts";
import { cablingPrior, idOfKey, lockChangeOf, priorOf, treePriors, type CablingPrior, type TreePrior } from "./scene-edit.ts";

type Library = Awaited<ReturnType<typeof loadRoomLibrary>>;
const root = mkdtempSync(join(tmpdir(), "synergon-releases-"));
let library: Library;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "lib", "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));
const shipped = (asset: string) => library.catalog.releases.find(r => r.asset === asset && r.version === "1" && !r.retained)!;
/** The demo as a flat scene, for the tests that build on it by hand (TEMPORARY, the bridge). */
const demo = () => flatOf(newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo").doc, library.catalog.editions);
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
  function holding(): RoomScene {
    const scene = demo(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!;
    wall.pose = { J_mount_height: 0.1 };
    scene.content = { sources: { page: { kind: "page", url: "https://example.org/", label: "x" } }, shows: { [wall.id]: { S_screen: { source: "page" } } } };
    scene.people.find(p => p.stand)!.stand!.aims = { look: { instance: wall.id, member: "S_screen" } };
    return scene;
  }
  type Ends = { links: Record<string, { from: { instance: string; port: string }; to: { instance: string; port: string } }> };
  /** A flat scene followed on the tree: the follow of its scene of parts, and the flat scene it then gives. */
  const ends = (cabling: unknown, wall: string) => Object.values((cabling as Ends).links).flatMap(l => [l.from, l.to]).filter(e => e.instance === wall).map(e => e.port).sort();
  test("a rename through was is followed: the build, the adjustment, the screen, the look and the cables, each counted once", () => {
    const { catalog, pin, release, old } = renamed(), scene = holding(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!;
    const f = followScene(scene, catalog);
    const now = f.scene.instances.find(i => i.id === wall.id)!;
    expect([now.release, now.pose]).toEqual([pin, { J_lift: 0.1 }]);
    expect(f.scene.content!.shows![wall.id]).toEqual({ S_display: { source: "page" } });
    expect(f.scene.people.find(p => p.stand)!.stand!.aims!.look).toEqual({ instance: wall.id, member: "S_display" });
    expect([ends(scene.layers!.cabling, wall.id), ends(f.scene.layers!.cabling, wall.id)]).toEqual([["D_port_power", "D_port_video"], ["D_power_in", "D_video_in"]]);
    expect(f.counts.renamed).toBe(4);   // the screen, the lift, the two ports
    expect(f.counts.moved).toBe(1);
    expect(f.doc.lock.find(p => p.id === "video-wall@1")).toEqual({ id: "video-wall@1", digest: release.digest });
    expect(f.doc.lock.some(p => p.digest === old.digest)).toBe(false);
    // the scene it came from is as it was, and following again changes nothing
    expect(scene.instances.find(i => i.id === wall.id)!.pose).toEqual({ J_mount_height: 0.1 });
    expect(followDoc(f.doc, catalog).doc).toBe(f.doc);
    // the same for a stored record with its undo history (what a round writes): a second follow changes nothing
    const once = currentBuilds(recordFrom({ scene }, catalog.editions), catalog), twice = currentBuilds(once.record, catalog);
    expect([once.record.doc.version, twice.record === once.record, twice.limited]).toEqual([scene.version + 1, true, 0]);
  });
  test("the undo history follows the same renames on the tree: an undo brings back no name the build does not have (D2)", () => {
    const { catalog } = renamed(), scene = holding(), wall = scene.instances.find(i => i.release.startsWith("video-wall@1#"))!, person = scene.people.find(p => p.stand)!;
    const doc = recordFrom({ scene: { ...scene, version: 5 } }, catalog.editions).doc, prior = (key: string) => priorOf(doc, key);
    const asset = prior("part/" + wall.id), removed: TreePrior = { key: "part/wall-old", part: { ...asset.part, label: "Removed wall", pose: { J_mount_height: 0.3 } }, index: 0 };
    const record: RoomRecord = recordFrom({ scene: { ...scene, version: 5 }, history: [
      { version: 1, command: "content.set", key: "content", before: doc.content! },
      { version: 2, command: "layer.set", key: "layer/cabling", before: cablingPrior(doc) },
      { version: 3, command: "person.set", key: "person/" + person.id, before: [prior("person/" + person.id)] },
      { version: 4, command: "pose.set", key: "part/" + wall.id, before: [{ ...asset, part: { ...asset.part, pose: { J_mount_height: 0.2 } } }] },
      // an asset removed since: its adjustments are renamed by its own build's step (D2)
      { version: 5, command: "parts.remove", key: "part/wall-old", before: [removed] },
    ] as unknown as RoomRecord["history"] }, catalog.editions);
    const h = currentBuilds(record, catalog).record.history;
    expect((h[0]!.before as RoomScene["content"])!.shows![wall.id]).toEqual({ S_display: { source: "page" } });
    expect(Object.values((h[1]!.before as CablingPrior).connections!).flatMap(c => [c.a, c.b]).filter(e => e.part === wall.id).map(e => e.port).sort()).toEqual(["D_power_in", "D_video_in"]);
    expect(((h[2]!.before as TreePrior[])[0]!.part as { aims: { look: unknown } }).aims.look).toEqual({ instance: wall.id, member: "S_display" });
    expect(((h[3]!.before as TreePrior[])[0]!.part as { pose: object }).pose).toEqual({ J_lift: 0.2 });
    expect(((h[4]!.before as TreePrior[])[0]!.part as { pose: object }).pose).toEqual({ J_lift: 0.3 });
  });
  test("a name that is gone without an earlier name is refused, and the scene keeps its build", () => {
    const { catalog } = renamed(false), scene = holding();
    const e = refusal(() => followScene(scene, catalog));
    expect(e.code).toBe("stays");
    expect(e.message).toContain('video-wall@1 has no property "J_mount_height"');
    expect(e.message).toContain('video-wall@1 has no frame "S_screen"');
  });
  // REVIEW-D-COMPLETE I-1 to I-3 and m-2: the history of a part removed before a round
  const bare = (doc: SceneDoc) => { const { version: _, ...rest } = doc; return rest; };
  const wallOf = (r: RoomRecord) => Object.entries(r.doc.parts).find(([, p]) => typeof (p as { is?: unknown }).is === "string" && (p as { is: string }).is.startsWith("video-wall@"))![0];
  test("a part removed before a round has what the scene holds of it renamed too: undo brings it back as if it had followed (I-1)", () => {
    const { catalog } = renamed(), start = recordFrom({ scene: holding() }, library.catalog.editions), wall = wallOf(start);
    const removed = roomCommand(start, library.catalog, { id: "parts.remove", args: { part: wall } }).record;
    const round = currentBuilds(removed, catalog).record;
    expect(round.history.map(e => e.command)).toEqual(["parts.remove", "builds.current"]);
    const back = roomCommand(round, catalog, { id: "undo" }).record, followed = followDoc(start.doc, catalog).doc;
    const parts = back.doc.parts as Record<string, { aims?: { look?: unknown }; pose?: unknown }>, ends = Object.values(back.doc.connections ?? {}).flatMap(c => [c.a, c.b]).filter(e => e.part === wall);
    expect([parts["standing-1"]!.aims!.look, parts[wall]!.pose, ends.map(e => e.port).sort(), back.doc.content!.shows![wall]])
      .toEqual([{ instance: wall, member: "S_display" }, { J_lift: 0.1 }, ["D_power_in", "D_video_in"], { S_display: { source: "page" } }]);
    // the whole scene as the scene followed without the remove: the look, the screen's page, the cables' ends, the lift
    expect(bare(back.doc)).toEqual(bare(followed));
  });
  test("a round moves the lock entries the history added as it does those it dropped: no old build stays named (I-2)", () => {
    const { catalog, old, release } = renamed(), empty = newRoom("00000000-0000-4000-8000-0000000000f2", "E", library.catalog, "empty");
    const added = roomCommand(empty, library.catalog, { id: "parts.add", args: { release: shipped("video-wall").id, part: "wall", x: 4, y: 4 } }).record;
    expect(lockChangeOf(added.history.at(-1)!.lock)!.added.map(p => p.digest)).toEqual([old.digest]);
    const round = currentBuilds(added, catalog).record;
    expect(lockChangeOf(round.history.find(e => e.command === "parts.add")!.lock)!.added).toEqual([{ id: "video-wall@1", digest: release.digest }]);
    expect(storedRecord(round).text).not.toContain(old.digest);
  });
  test("a lock entry the history carries whose release does not open here ends the history there, never moved (I-3)", () => {
    const { catalog, release } = renamed(), others = library.shipped.filter(r => r.id !== "video-wall@1");
    // the same installation, but the old wall's release is not in its store
    const blind: RoomCatalog = { ...catalog, editions: openEditions(join(root, "blind-" + release.digest.slice(0, 8)), [...others, release]).editions };
    let r = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
    const wall = wallOf(r);
    r = roomCommand(r, library.catalog, { id: "pose.set", args: { instance: wall, member: "J_mount_height", value: 0.3, allowAssumed: true } }).record;
    r = roomCommand(r, library.catalog, { id: "parts.remove", args: { part: wall } }).record;
    expect(refusal(() => roomCommand(r, blind, { id: "undo" })).code).toBe("missing_release");
    const round = currentBuilds(r, blind).record;
    expect(round.history.some(e => e.command === "parts.remove" || e.command === "pose.set")).toBe(false);
    expect(refusal(() => roomCommand(round, blind, { id: "undo" })).code).toBe("undo_unavailable");
    expect(round.doc.parts[wall]).toBeUndefined();
  });
  test("an edition renamed: the priors and the carried entries of the history name it by its new id, and undo brings it back (m-2)", () => {
    const { catalog, release } = renamed(), now = { ...release, id: "big-wall@1" }, base = catalog.editions;
    // an installation on which video-wall@1 ships as big-wall@1 (the asset's earlier name): its current release is that
    const editions: RoomEditions = { ...base, current: e => e === "video-wall@1" || e === now.id ? now : base.current(e),
      open: pin => pin.id === now.id && pin.digest === now.digest ? { release: now } : base.open(pin) };
    const moved: RoomCatalog = { ...catalog, editions };
    let r = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
    const wall = wallOf(r);
    r = roomCommand(r, library.catalog, { id: "pose.set", args: { instance: wall, member: "J_mount_height", value: 0.1, allowAssumed: true } }).record;
    r = roomCommand(r, library.catalog, { id: "parts.remove", args: { part: wall } }).record;
    const round = currentBuilds(r, moved).record, priors = round.history.flatMap(e => treePriors(e.before) ?? []).filter(p => idOfKey(p.key) === wall);
    expect(priors.map(p => p.part!.is)).toEqual([now.id, now.id]);
    expect(round.history.flatMap(e => lockChangeOf(e.lock)?.dropped ?? []).map(p => p.id)).toEqual([now.id]);
    const back = roomCommand(round, moved, { id: "undo" }).record;
    expect([(back.doc.parts[wall] as { is: string }).is, back.doc.lock.some(p => p.id === now.id)]).toEqual([now.id, true]);
  });
  // REVIEW-D-COMPLETE-2: a swap gives one part id two editions in the history; a part's id taken while the scene still names it
  const ofPart = (d: SceneDoc, id: string) => ({ is: (d.parts[id] as { is?: string } | undefined)?.is?.split("#")[0],
    look: (d.parts["standing-1"] as { aims?: { look?: unknown } }).aims?.look,
    ends: Object.entries(d.connections ?? {}).flatMap(([w, c]) => [c.a, c.b].filter(e => e.part === id).map(e => w + ":" + e.port)).sort() });
  test("a swap across editions whose follow renames a name held of the part ends the history there; undo up to it is exact (I-A)", () => {
    const { catalog } = renamed(), run = (r: RoomRecord, id: string, args: object) => roomCommand(r, library.catalog, { id, args }).record;
    // S1: the wall (a video wall) swapped to a wall display, the look moved away; S2: a floor display looked at, swapped to a
    // video wall, the look moved away. The round renames the video wall's names: undo past either swap would bring back
    // names of the other edition (S2: the floor display with the video wall's S_display), so the history ends at the swap.
    const s1: RoomRecord[] = [newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo")];
    s1.push(run(s1[0]!, "parts.swap", { part: "wall-display", release: shipped("wall-display").id }));
    s1.push(run(s1[1]!, "person.set", { person: "standing-1", aims: { look: { instance: "display-a", member: "S_screen" } } }));
    const s2: RoomRecord[] = [newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo")];
    s2.push(run(s2[0]!, "person.set", { person: "standing-1", aims: { look: { instance: "display-a", member: "S_screen" } } }));
    s2.push(run(s2[1]!, "parts.swap", { part: "display-a", release: shipped("video-wall").id }));
    s2.push(run(s2[2]!, "person.set", { person: "standing-1", aims: { look: { instance: "wall-display", member: "S_screen" } } }));
    for (const [states, id, cut] of [[s1, "wall-display", 2], [s2, "display-a", 3]] as const) {
      const round = currentBuilds(states.at(-1)!, catalog).record;
      // S1's scene holds no video wall any more: only its history moves (no builds.current entry)
      expect(round.history.map(e => e.command)).toEqual([...states.slice(cut).map(() => "person.set"), ...id === "display-a" ? ["builds.current"] : []]);
      // the undo after the swap is exact: the state before it, followed
      const back = roomCommand(round, catalog, { id: "undo" }).record, followed = followDoc(states.at(-2)!.doc, catalog).doc;
      expect(bare(back.doc)).toEqual(bare(followed));
      // and past the swap there is none
      expect(refusal(() => roomCommand(back, catalog, { id: "undo" })).code).toBe("undo_unavailable");
      if (id === "display-a") expect(ofPart(back.doc, id)).toEqual({ is: "video-wall@1", look: { instance: id, member: "S_display" }, ends: ["W017:D_power_in", "W018:D_video_in"] });
      else expect(ofPart(back.doc, id)).toEqual({ is: "wall-display@1", look: { instance: id, member: "S_screen" }, ends: ["W019:D_port_power", "W020:D_port_video"] });
    }
    // a swap between editions the round does not rename stays undoable: the floor display and the wall display
    const kept = currentBuilds(run(newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo"), "parts.swap", { part: "display-a", release: shipped("wall-display").id }), catalog).record;
    expect(kept.history.map(e => e.command)).toEqual(["parts.swap", "builds.current"]);
    expect(ofPart(roomCommand(kept, catalog, { id: "undo" }).record.doc, "display-a").is).toBe("floor-display@1");
  });
  test("a removed part's id is never taken while the scene still names it: its look and its cables wait (m-a)", () => {
    const { catalog, release } = renamed(), others = library.shipped.filter(r => r.id !== "video-wall@1");
    // the I-3 case: the old wall's release does not open here, so the round ends the history at the wall's removal
    const blind: RoomCatalog = { ...catalog, editions: openEditions(join(root, "ghost-" + release.digest.slice(0, 8)), [...others, release]).editions };
    let r = newRoom("00000000-0000-4000-8000-0000000000f1", "T", library.catalog, "demo");
    r = roomCommand(r, library.catalog, { id: "parts.remove", args: { part: "wall-display" } }).record;
    const round = currentBuilds(r, blind).record;
    expect(round.history).toEqual([]);
    expect(ofPart(round.doc, "wall-display")).toEqual({ is: undefined, look: { instance: "wall-display", member: "S_screen" }, ends: ["W019:D_port_power", "W020:D_port_video"] });
    const e = refusal(() => roomCommand(round, blind, { id: "parts.add", args: { release: shipped("wall-display").id, part: "wall-display", x: 5, y: 5 } }));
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
    for (const [id, args] of [["content.list", {}], ["measure.clearance", { part: ghost }], ["person.report", {}], ["person.measure", { person: "operator-a", to: { instance: "station-a", member: "floor" } }],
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
