import { testEditions } from "./test-editions.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_EDITIONS, type RoomCatalog, type RoomRelease } from "../shared/room.ts";
import type { SceneDoc } from "../shared/scene.ts";
import { createRoomApi } from "./room-api.ts";
import { ROOM_HISTORY, sceneView } from "./room-model.ts";

const station: RoomRelease = {
  id: "desk@1#aaa", label: "Fixture station", asset: "desk", version: "1", digest: "aaa",
  modelUrl: "/a", manifestUrl: "/b", anchor: [0, 0, -0.2], kind: "station", roles: ["station"], seat: true, people: true,
  members: [{ id: "D_monitor", label: "Monitor centre" }, { id: "J_slide", label: "Seat slide" }],
  joints: [{ id: "J_slide", label: "Seat slide", type: "prismatic", lower: 0, upper: 1, neutral: 0 }],
  footprint: { min: [-.5, -.25], max: [.5, .25] },
};
const display: RoomRelease = { ...station, id: "display@1#bbb", label: "Display", version: "1", digest: "bbb", kind: "display", asset: "floor-display",
  roles: ["display", "freestanding"], variant: "freestanding", seat: false, people: false, joints: [], members: [{ id: "screen", label: "Monitor centre" }] };
const wide = { ...display, id: "display@2#ccc", version: "2", digest: "ccc", footprint: { min: [-.8, -.25], max: [.8, .25] } } satisfies RoomRelease;
const wall: RoomRelease = { ...display, id: "wall@1#ddd", asset: "wall-display", roles: ["display", "wall-mounted"], variant: "wall" };
const catalog: RoomCatalog = { editions: NO_EDITIONS,
  releases: [station, display, wide, wall],
  point: i => [1, 2, .6 + Number(i.pose.J_slide ?? 0)], eye: () => [0, 0, 1.6],
  defaultPerson: () => ({ style: "clay", sex: "male", tone: "medium", glasses: false, headset: false, preset: null, body: {}, posture: "operating" }),
};
catalog.editions = testEditions(catalog);   // one release per build: a scene can lock what it places
/** The view of a scene as this installation reads it (its assets and people in room coordinates). */
const viewOf = (doc: SceneDoc) => sceneView(doc, catalog.editions);
const dirs: string[] = [], servers: ReturnType<typeof createRoomApi>[] = [];
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "synergon-room-test-")); dirs.push(dir);
  let api = createRoomApi({ dataDir: dir, catalog }); servers.push(api);
  const get = (url: string) => api.fetch(new Request("http://localhost/api/" + url));
  const post = (url: string, data: unknown) => api.fetch(new Request("http://localhost/api/" + url, { method: "POST",
    headers: { "Content-Type": "application/json", "X-Synergon": "1" }, body: JSON.stringify(data) }));
  const create = async () => {
    const response = await post("projects/command", { id: "workspace.create", args: { name: "New layout" } });
    expect(response.status).toBe(200);
    const { scene: id } = await response.json() as { scene: string };
    const path = "scenes/" + id;
    const state = async () => (await get(path + "/state")).json() as Promise<SceneDoc>;
    return {
      id, path, state, view: async () => viewOf(await state()),
      command: async (id: string, args = {}, expectedVersion?: number) =>
        (await post(path + "/command", { id, args, expectedVersion })).json() as Promise<any>,
      mcp: async (method: string, params = {}) => (await post(path + "/mcp", { jsonrpc: "2.0", method, params, id: 1 })).json() as Promise<any>,
    };
  };
  return { get, post, create, dir, restart() {
    api.close(); servers.splice(servers.indexOf(api), 1); api = createRoomApi({ dataDir: dir, catalog }); servers.push(api);
  } };
}
afterEach(() => {
  for (const api of servers.splice(0)) api.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("room workspace", () => {
  test("first-run example, empty creation, exact pins, ordinary names and part-qualified discovery", async () => {
    const app = setup(), ws = await app.create();
    const index = await (await app.get("workspaces")).json() as any;
    expect(index.workspaces.map((w: any) => w.name)).toEqual(["My workspace", "New layout"]);
    const tree = await (await app.get("workspaces/" + index.workspaces[0].id)).json() as any;
    expect(tree.projects.map((p: any) => [p.name, p.scenes.map((s: any) => s.name)])).toEqual([["Examples", ["Control room"]]]);
    const demo = viewOf(await (await app.get("scenes/" + tree.projects[0].scenes[0].id + "/state")).json() as SceneDoc);
    const meta = await (await app.get(ws.path + "/meta")).json() as any;
    expect([meta.workspace.name, meta.project.name, meta.name]).toEqual(["New layout", "My project", "Scene 1"]);
    expect(demo.assets.map(i => i.release)).toEqual([station.id, station.id, display.id, wall.id]);
    expect(demo.people[0]?.seat).toBe("station-a");
    expect((await ws.view()).assets).toEqual([]);
    expect((await ws.command("parts.add", { release: station.asset })).error.code).toBe("missing_release");
    expect((await ws.command("parts.add", { part: "left", release: station.id, pose: { J_missing: .3 } })).error.code).toBe("unknown_member");
    for (const part of ["left", "right"]) expect((await ws.command("parts.add", { part, release: station.id })).ok).toBe(true);
    const ambiguous = await ws.command("parts.move", { part: "station", x: 99 });
    expect(ambiguous.error.candidates.map((i: any) => i.id)).toEqual(["left", "right"]);
    const found = await ws.command("discover", { query: "monitor" });
    expect(found.result.parts.map((i: any) => i.members.map((m: any) => [m.part, m.id])))
      .toEqual([[["left", "D_monitor"]], [["right", "D_monitor"]]]);
    expect((await ws.command("parts.swap", { part: "left", release: "not-installed" })).version).toBe(2);
  });

  test("independent edits commute, no-op/refused edits are atomic and restart retains scoped undo", async () => {
    const app = setup(), ws = await app.create();
    await ws.command("parts.add", { part: "left", release: station.id, x: 0, y: 0, pose: { J_slide: .15 } });
    await ws.command("parts.add", { part: "right", release: station.id, x: 0, y: 0, label: "Right desk" });
    const replies = await Promise.all([
      ws.command("parts.move", { part: "left", x: 1 }, 2),
      ws.command("parts.move", { part: "right", y: 2 }, 2),
    ]);
    expect(replies.every(r => r.ok)).toBe(true);
    expect((await ws.command("parts.move", { part: "left", y: 1 }, 2)).error.code).toBe("stale");
    expect((await ws.command("parts.swap", { part: "left", release: display.id })).error.message).toContain("J_slide");
    expect((await ws.command("parts.move", { part: "right", y: 2 })).recorded).toBeNull();
    expect((await ws.command("room.set", { width: .5 })).error.code).toBe("invalid_args");
    expect((await ws.state()).version).toBe(4);
    app.restart();
    expect((await ws.command("undo", { version: replies[0].recorded })).ok).toBe(true);
    let state = await ws.view();
    expect(state.assets.map(i => [i.x, i.y])).toEqual([[0,0],[0,2]]);
    expect(state.assets[0].pose.J_slide).toBe(.15);
    expect((await ws.command("undo", { version: replies[0].recorded })).ok).toBe(false);
    await ws.command("pose.set", { part: "left", member: "J_slide", value: null });
    const swapped = await ws.command("parts.swap", { part: "left", release: wide.id });
    expect(swapped.result.part.id).toBe("left");
    expect(swapped.result.part.release).toBe(wide.id);
    const old = await ws.command("undo", { version: 1 });
    expect(old.error.code).toBe("undo_unavailable");
    await ws.command("undo", { version: swapped.recorded });
    state = await ws.view(); expect(state.assets[0].release).toBe(station.id);
  });

  test("known independent coordinates, seated eye and aim reference integrity", async () => {
    const ws = await setup().create();
    await ws.command("parts.add", { part: "a", release: station.id, x: 0, y: 0, yaw: 90 });
    await ws.command("parts.add", { part: "b", release: display.id, x: 3, y: 4 });
    const floor = { part: "a", member: "floor" }, screen = { part: "a", member: "D_monitor" };
    expect((await ws.command("measure.distance", { from: floor, to: { part: "b", member: "floor" } })).result.metres).toBe(5);
    const pt = (await ws.command("measure.distance", { from: floor, to: screen })).result.to.point;
    expect(pt[0]).toBeCloseTo(-2); expect(pt[1]).toBeCloseTo(1); expect(pt[2]).toBeCloseTo(.6);
    expect((await ws.command("person.measure", { to: screen })).error.code).toBe("no_person");
    expect((await ws.command("person.add", { person: "p", seat: "b" })).error.code).toBe("incompatible");
    await ws.command("person.add", { person: "p", seat: "a", aims: { look: "D_monitor", left_hand: { mode: "touch", target: "D_monitor" } } });
    const at = (await ws.command("person.measure", { to: screen })).result.metres;
    expect(at).toBeCloseTo(Math.sqrt(6));
    await ws.command("parts.move", { part: "a", x: 7, y: 2, yaw: -155 });
    expect((await ws.command("person.measure", { to: screen })).result.metres).toBeCloseTo(at, 9);
    // a seat goes with the person in it, named in the reply; one undo brings both back
    const removal = await ws.command("parts.remove", { part: "a" });
    expect(removal.result.people).toMatchObject([{ id: "p" }]);
    expect((await ws.view()).people).toEqual([]);
    await ws.command("undo", { version: removal.recorded });
    const before = await ws.state();
    expect(viewOf(before).people.map(p => p.seat)).toEqual(["a"]);
    expect((await ws.command("parts.swap", { part: "a", release: display.id })).error.message).toContain("occupied seat");
    expect((await ws.command("person.set", { person: "p", aims: { look: "unknown" } })).ok).toBe(false);
    expect(await ws.state()).toEqual(before);
    await ws.command("person.set", { person: "p", aims: { look: null } });
    expect((await ws.view()).people[0]?.state.aims).toEqual({ left_hand: { mode: "touch", target: "D_monitor" } });
  });

  test("deterministic retained-history boundary and stale guard after trimming", async () => {
    const ws = await setup().create();
    await ws.command("parts.add", { part: "a", release: station.id });
    for (let i = 1; i <= ROOM_HISTORY + 2; ++i) await ws.command("parts.move", { part: "a", x: 1 + i / 100 });
    expect((await ws.command("undo", { version: 1 })).error.code).toBe("undo_unavailable");
    expect((await ws.command("room.set", { height: 5 }, 0)).error.code).toBe("stale");
    const height = await ws.command("room.set", { height: 5 }, ROOM_HISTORY);
    expect(height.ok).toBe(true);
  });

  test("component edits, resets and undo stay scoped across reloads", async () => {
    const app=setup(), ws=await app.create();
    for (const part of ["left","right"]) await ws.command("parts.add",{part,release:station.id});
    const first=await ws.command("pose.apply",{part:"left",values:{J_slide:0.2}});
    const second=await ws.command("pose.apply",{part:"right",values:{J_slide:0.7}});
    expect(second.version).toBe(first.version+1);
    const rejected=await ws.command("pose.apply",{part:"left",values:{J_slide:0.8,missing:0}});
    expect(rejected.ok).toBe(false);
    const reset=await ws.command("scene.reset",{});
    app.restart();
    expect((await ws.view()).assets.map(i=>i.pose)).toEqual([{},{}]);
    // the reset's history key is "poses" (DESIGN-v6 §10), as before step 5, and it survives a restart
    expect((await ws.command("history.list")).result.entries[0]).toMatchObject({command:"scene.reset",key:"poses"});
    expect((await ws.command("undo",{version:reset.recorded})).ok).toBe(true);
    app.restart();
    expect((await ws.command("history.list")).result.entries[0]).toMatchObject({command:"undo",key:"poses",undoes:reset.recorded});
    expect((await ws.view()).assets.map(i=>i.pose)).toEqual([{J_slide:0.2},{J_slide:0.7}]);
    const single=await ws.command("scene.reset",{part:"left"});
    expect((await ws.command("history.list")).result.entries[0]).toMatchObject({command:"scene.reset",key:"poses"});
    app.restart();
    await ws.command("pose.set",{part:"right",member:"J_slide",value:0.5});
    expect((await ws.command("undo",{version:single.recorded})).ok).toBe(true);
    expect((await ws.view()).assets.map(i=>i.pose)).toEqual([{J_slide:0.2},{J_slide:0.5}]);
  });

  test("SSE snapshots on subscribe/reconnect and an agent can undo a browser edit", async () => {
    const app = setup(), ws = await app.create();
    await ws.command("parts.add", { part: "display", release: display.id, x: 0, y: 0 });
    const reader = (await app.get(ws.path + "/live")).body!.getReader();
    const scene = async (r: typeof reader) => {
      const text = new TextDecoder().decode((await r.read()).value);
      expect(text).toContain("event: snapshot");
      return JSON.parse(text.split("event: snapshot")[1].split("data: ")[1]) as SceneDoc & { undoable: boolean };   // a first chunk also carries the viewer token
    };
    expect((await scene(reader)).version).toBe(1);
    expect((await (await app.get(ws.path+"/meta")).json() as any).liveConnections).toBe(1);
    expect((await ws.command("discover")).result.liveConnections).toBe(1);
    const init = await ws.mcp("initialize", { protocolVersion: "2025-06-18" });
    expect(init.result.protocolVersion).toBe("2025-06-18");
    const list = (await ws.mcp("tools/list")).result.tools;
    expect(list.find((s: any) => s.name === "parts_move").inputSchema.properties.expectedVersion).toBeDefined();
    const move = await ws.command("parts.move", { part: "display", x: 1.5 });
    expect(viewOf(await scene(reader)).assets[0].x).toBe(1.5);
    const result = await ws.mcp("tools/call", { name: "undo", arguments: { version: move.recorded, expectedVersion: move.version } });
    expect(result.result.structuredContent.ok).toBe(true);
    expect(viewOf(await scene(reader)).assets[0].x).toBe(0);
    await reader.cancel();
    expect((await ws.command("discover")).result.liveConnections).toBe(0);
    const again = (await app.get(ws.path + "/live")).body!.getReader();
    expect(await scene(again)).toEqual({ ...await ws.state(), undoable: true });   // the scene, and whether Undo has something to take back
    await again.cancel();
  });

  test("failed dependencies during undo and concurrent same-part writes leave a consistent revision", async () => {
    const ws = await setup().create();
    const added = await ws.command("parts.add", { part: "desk", release: station.id });
    await ws.command("person.add", { person: "p", seat: "desk", aims: { look: "D_monitor" } });
    const occupied = await ws.command("undo", { version: added.recorded });
    expect(occupied.error.code).toBe("occupied");
    expect(occupied.version).toBe(2);
    const unseat = await ws.command("person.remove", { person: "p" });
    await ws.command("parts.remove", { part: "desk" });
    expect((await ws.command("undo", { version: unseat.recorded })).ok).toBe(false);
    expect((await ws.view()).people).toEqual([]);
    await ws.command("undo", { version: 4 });
    const changes = await Promise.all([1, 2].map(x => ws.command("parts.move", { part: "desk", x }, 5)));
    expect(changes.map(r => r.ok).sort()).toEqual([false, true]);
    expect((await ws.state()).version).toBe(6);
  });

  test("reopening a scene whose build is missing opens it read-only, names the release, and does not substitute a newer build (REVIEW-D m4)", async () => {
    const app = setup(), ws = await app.create();
    await ws.command("parts.add", { part: "display", release: display.id });
    const missing = createRoomApi({ dataDir: app.dir, catalog: { ...catalog, releases: [station, wide, wall] } });
    try {
      const res = await missing.fetch(new Request("http://localhost/api/" + ws.path + "/state"));
      expect(res.status).toBe(200);
      // the scene as stored, and where the installation that reopens it reads its asset (`placed`, the server's view)
      expect(((await res.json()) as SceneDoc).parts.display).toMatchObject({ is: "display@1" });
      const placed = (await (await missing.fetch(new Request("http://localhost/api/" + ws.path + "/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify({ id: "state" }) }))).json() as any).result.placed;
      expect(placed.assets[0].release).toBe(display.id);
      const why = ((await (await missing.fetch(new Request("http://localhost/api/" + ws.path + "/meta"))).json()) as { readOnly?: string }).readOnly;
      expect([why, why]).toEqual([expect.stringContaining("This scene opens read-only"), expect.stringContaining("is not installed here")]);
      const edit = (await (await missing.fetch(new Request("http://localhost/api/" + ws.path + "/command", { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1" }, body: JSON.stringify({ id: "parts.move", args: { part: "display", x: 1 } }) }))).json()) as any;
      expect([edit.ok, edit.error?.code]).toEqual([false, "read_only"]);
      expect((await ws.view()).assets[0].release).toBe(display.id);
    } finally { missing.close(); }
  });

  test("the demo is a furnished scene per browser, reset each time it is opened and never listed", async () => {
    const app = setup();
    const call = async (args: object) => (await app.post("projects/command", { id: "demo.open", args })).json() as Promise<any>;
    const first = await call({});
    expect(first.reset).toBe(false);
    const path = "scenes/" + first.scene;
    const fresh = viewOf(await (await app.get(path + "/state")).json() as SceneDoc);
    expect(fresh.assets.length).toBe(4);
    const removed = await (await app.post(path + "/command", { id: "parts.remove", args: { part: fresh.assets.at(-1)!.id } })).json() as any;
    expect(removed.ok).toBe(true);
    const again = await call({ scene: first.scene });
    expect([again.scene, again.reset]).toEqual([first.scene, true]);
    const reset = viewOf(await (await app.get(path + "/state")).json() as SceneDoc);
    expect([reset.assets.length, reset.version]).toEqual([4, 2]);
    expect((await (await app.get(path + "/meta")).json() as any).workspace.name).toBe("Demo");
    const demoWorkspace = (await (await app.get(path + "/meta")).json() as any).workspace.id;
    await call({});
    expect(((await (await app.get("workspaces/" + demoWorkspace)).json()) as any).projects).toEqual([]);
    expect(((await (await app.get("workspaces")).json()) as any).workspaces.map((w: any) => w.name)).not.toContain("Demo");
    const other = await app.create();
    expect((await call({ scene: other.id })).error.code).toBe("not_demo");
  });

  test("lighting is part of the scene: patched, validated, per asset and undoable", async () => {
    const app = setup(), ws = await app.create();
    expect((await ws.state()).lighting).toBeUndefined();
    const set = await ws.command("lighting.set", { ceiling: { countX: 4, colour: "#ff3300" }, screens: { intensity: 2 } });
    expect(set.ok).toBe(true);
    expect(set.result.lighting.ceiling).toMatchObject({ on: true, countX: 4, countY: 2, colour: "#ff3300", cct: 4000 });
    expect(set.result.lighting.screens.intensity).toBe(2);
    expect((await ws.command("lighting.set", { ceiling: { countX: 9 } })).error.code).toBe("invalid_args");
    expect((await ws.command("lighting.set", { ceiling: { height: 3.5 } })).error.code).toBe("invalid_args");
    // lights at given positions: kept, replaced by a grid again with null, refused when outside the room, empty or too many
    const at = await ws.command("lighting.set", { ceiling: { at: [[1, 1], [2.5, 1.5]] } });
    expect(at.result.lighting.ceiling.at).toEqual([[1, 1], [2.5, 1.5]]);
    expect((await ws.command("lighting.set", { ceiling: { at: [[1e3, 1]] } })).error.code).toBe("invalid_args");
    expect((await ws.command("lighting.set", { ceiling: { at: [] } })).error.code).toBe("invalid_args");
    expect((await ws.command("lighting.set", { ceiling: { at: Array.from({ length: 65 }, () => [1, 1]) } })).error.code).toBe("invalid_args");
    expect((await ws.command("lighting.set", { ceiling: { at: [[1, "x"]] } })).error.code).toBe("invalid_args");
    expect((await ws.command("lighting.set", { ceiling: { at: null } })).result.lighting.ceiling.at).toBeNull();
    await ws.command("parts.add", { part: "left", release: station.id });
    const own = await ws.command("lighting.set", { part: "left", lamps: { colour: "#00ff00", intensity: 2 } });
    expect(own.result.lighting.parts.left).toEqual({ colour: "#00ff00", intensity: 2 });
    expect((await ws.command("lighting.set", { part: "left", lamps: { colour: null, intensity: null } })).result.lighting.parts).toBeUndefined();
    expect((await ws.command("lighting.set", { part: "nobody", lamps: { on: false } })).ok).toBe(false);
    expect((await ws.command("undo", { version: set.recorded })).ok).toBe(false); // later lighting edits supersede it
    await ws.command("lighting.set", { ceiling: { height: 2.5 } });
    expect((await ws.command("room.set", { height: 2.4 })).error.code).toBe("invalid_args");
    expect((await ws.command("undo", {})).ok).toBe(true);
    expect((await ws.state()).lighting?.ceiling.height).toBeNull();
    // A simulation's live values: stored and visible, but no revision and no undo entry; at most 10 a second.
    const before = await ws.state();
    const live = await ws.command("lighting.set", { part: "left", lamps: { colour: "#ff0000" }, live: true });
    expect([live.ok, live.recorded, live.version]).toEqual([true, null, before.version]);
    const after = await ws.state();
    expect([after.version, after.lighting?.parts?.left?.colour]).toEqual([before.version, "#ff0000"]);
    const burst = await Promise.all(Array.from({ length: 12 }, (_, n) => ws.command("lighting.set", { ceiling: { intensity: n / 10 }, live: true })));
    expect(burst.filter(r => !r.ok).map(r => r.error.code)).toContain("rate_limited");
  });

  test("unsupported scene format fails without rewriting the file", async () => {
    const app = setup(), ws = await app.create();
    const file = (readdirSync(join(app.dir, "projects"), { recursive: true }) as string[]).find(f => f.endsWith(ws.id + ".json"))!;
    const path = join(app.dir, "projects", file), stored = JSON.parse(readFileSync(path, "utf8"));
    const raw = JSON.stringify({ ...stored, record: { scene: { schema: "other/1" } } });
    writeFileSync(path, raw);
    const response = await app.get(ws.path + "/state");
    expect(response.status).toBe(422);
    expect(((await response.json()) as any).error.code).toBe("unsupported_format");
    expect(readFileSync(path, "utf8")).toBe(raw);
  });

  test("door approach and clipped opening handle jamb overlap, rotation, successive blockers and undo", async () => {
    const ws = await setup().create();
    await ws.command("parts.add", { part: "display", release: display.id, x: 1.6, y: 1 });
    const measure = async () => (await ws.command("measure.clearance", { part: "display" })).result;
    const first = await measure();
    expect(first.metres).toBeCloseTo(.75); expect(first.opening.metres).toBeCloseTo(1.2);
    await ws.command("parts.move", { part: "display", y: .75 });
    expect((await measure()).metres).toBeCloseTo(.5);
    const blocked = await ws.command("parts.move", { part: "display", x: .8, y: 0 });
    const gap = await measure();
    expect(gap.opening.metres).toBeCloseTo(.9); expect(gap.opening.points[0][0]).toBeCloseTo(1.3);
    expect(gap.metres).toBe(0); expect(gap.opening.blockers).toEqual(["display"]);
    expect(gap.opening.edges).toEqual(["display/footprint.max-x", "door-1/east-jamb"]);
    await ws.command("parts.add", { part: "other", release: display.id, x: 2.2, y: 0, yaw: 90 });
    expect((await measure()).opening.metres).toBeCloseTo(.65);
    await ws.command("undo", { version: blocked.recorded });
    expect((await measure()).opening.metres).toBeCloseTo(.95);
    await ws.command("undo", { version: 4 });
    expect((await measure()).opening.metres).toBeCloseTo(1.2);
  });
});

describe("the catalogue", () => {
  test("each build lists the digests of the releases whose build it is, for viewers to resolve a scene's lock", async () => {
    const dir = mkdtempSync(join(tmpdir(), "synergon-room-test-")); dirs.push(dir);
    const api = createRoomApi({ dataDir: dir, catalog: { ...catalog, editions: { ...catalog.editions, digests: b => b === station.id ? ["e".repeat(64)] : [] } } }); servers.push(api);
    const { releases } = await (await api.fetch(new Request("http://localhost/api/catalog"))).json() as { releases: RoomRelease[] };
    expect(releases.map(r => [r.id, r.releases ?? null])).toEqual([[station.id, ["e".repeat(64)]], [display.id, null], [wide.id, null], [wall.id, null]]);
  });
});

describe("link.for: one address for a workspace, project or scene", () => {
  test("each kind resolves to a scene; the newest scene wins; an unknown id is refused; the answer carries the absolute address", async () => {
    const { post, dir } = setup();
    const made = await (await post("projects/command", { id: "workspace.create", args: { name: "Partners" } })).json() as { workspace: string; project: string; scene: string };
    const link = (id: string) => post("projects/command", { id: "link.for", args: { id } });
    const scene = await (await link(made.scene)).json() as any;
    expect(scene).toMatchObject({ kind: "scene", url: "http://localhost/workspaces/" + made.scene, opens: { scene: { id: made.scene }, project: { id: made.project }, workspace: { id: made.workspace, name: "Partners" } } });
    const newer = (await (await post("projects/command", { id: "project.scene", args: { project: made.project, name: "Option B", template: "empty" } })).json() as any).scene as string;
    const find = (d: string): string | undefined => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (e.name === newer + ".json") return p; } };
    const stored = find(dir)!, later = new Date(Date.now() + 60_000);
    expect(stored).toBeTruthy();
    utimesSync(stored, later, later);
    for (const [id, kind] of [[made.project, "project"], [made.workspace, "workspace"]]) {
      const r = await (await link(id)).json() as any;
      expect([r.kind, r.opens.scene.id, r.url]).toEqual([kind, newer, "http://localhost/workspaces/" + id]);
    }
    expect((await link("11111111-1111-4111-8111-111111111111")).status).toBe(404);
  });
});
