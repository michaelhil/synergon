import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoomApi } from "./room-api.ts";
import { assetRoles, loadRoomLibrary } from "./room-library.ts";
import { createRoomLibrary, releaseInventory } from "./room-installed.ts";
import { addEmbedded } from "./room-releases.ts";
import type { ProjectPackage, ProjectDetail } from "../shared/project.ts";
import { releaseDigest, type Release } from "../shared/components/src/index.ts";
import type { OpeningPart, SceneDoc, WallPart } from "../shared/scene.ts";

const root = mkdtempSync(join(tmpdir(), "synergon-transfer-")), roles = assetRoles();
let library: Awaited<ReturnType<typeof loadRoomLibrary>>;
let one: string, two: string;
beforeAll(async () => {
  library = await loadRoomLibrary(join(root, "assets"));
  [one, two] = library.catalog.releases.filter((r) => r.asset === "floor-display").map((r) => r.id);
}, 60000);
const applications: ReturnType<typeof createRoomApi>[] = [];
afterAll(() => {
  for (const a of applications) a.close();
  rmSync(root, { recursive: true, force: true });
});
function installation(name: string, lib: ReturnType<typeof createRoomLibrary>, publicMode = false) {
  const dataDir = join(root, name);
  let api = createRoomApi({ dataDir, catalog: lib.catalog, publicMode });
  applications.push(api);
  const post = (path: string, body: unknown) =>
    api.fetch(
      new Request("http://localhost/api/" + path, {
        method: "POST",
        headers: { "x-synergon": "1", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const req = async (path: string, body: unknown) => {
    const res = await post(path, body);
    const r = (await res.json()) as any;
    if (!res.ok || r.ok === false)
      throw Object.assign(new Error(r.error.message), { code: r.error.code, hint: r.error.hint });
    return r;
  };
  return {
    dataDir,
    run: (id: string, args: object = {}) => req("projects/command", { id: id.includes(".") ? id : "project." + id, args }),
    room: async (ws: string, id: string, args: object = {}) =>
      (await req("scenes/" + ws + "/command", { id, args })).result,
    fetch: (req: Request) => api.fetch(req),
    get: async (path: string) => (await api.fetch(new Request("http://localhost/api/" + path))).json() as Promise<any>,
    post,
    restart(lib: ReturnType<typeof createRoomLibrary>) {
      api.close();
      applications.splice(applications.indexOf(api), 1);
      api = createRoomApi({ dataDir, catalog: lib.catalog, publicMode });
      applications.push(api);
    },
  };
}
const floor = (part: string) => ({ part, member: "floor" });
const metric = { from: floor("left"), to: floor("right") };
const disk = (dir: string) => readdirSync(dir, { recursive: true }).map(String).sort();
/** A scene's first door, as its wall holds it. */
const doorIn = (scene: SceneDoc) =>
  Object.values((scene.parts.room as { parts: Record<string, WallPart> }).parts).flatMap((w) => Object.values(w.parts ?? {})).find((o): o is OpeningPart => o.kind === "door")!;
/** The release digest a build's release has here (the one a scene that places it locks). */
const releaseOf = (pin: string) => library.catalog.editions.of(pin)!.digest;

test("project.compare reports room places: a moved workstation as its assets' x, y and yaw, people by seat or stand", async () => {
  const at = installation("compare-places", library);
  const made: ProjectDetail = await at.run("create", { name: "Places", sceneName: "Plan" });
  const ws = made.scenes[0].id;
  const added = await at.room(ws, "workstation.add", { part: "ws", x: 4, y: 3, yaw: 0 });
  const [desk, chair] = added.parts as { id: string; x: number; y: number; yaw: number }[];
  await at.room(ws, "person.add", { person: "sitter", seat: chair.id });
  await at.room(ws, "person.add", { person: "visitor", stand: { x: 1, y: 1, heading: 0 } });
  const v1 = (await at.run("save", { project: made.id, scene: ws, name: "v1" })).versions[0].id;
  // the whole added parts as compare reads them: room places, no at; the standing person's place inside stand
  const fresh = await at.run("create", { name: "Empty", sceneName: "Empty" });
  const e = fresh.scenes[0].id, e1 = (await at.run("save", { project: fresh.id, scene: e, name: "e1" })).versions[0].id;
  await at.room(e, "person.add", { person: "visitor", stand: { x: 1, y: 1, heading: 0 } });
  const e2 = (await at.run("save", { project: fresh.id, scene: e, name: "e2" })).versions.find((v: { id: string }) => v.id !== e1).id;
  const whole = (await at.run("compare", { project: fresh.id, version: e1, other: e2 })).changes.find((c: { path: string }) => c.path === "parts/visitor");
  expect(Object.keys(whole.after).sort()).toEqual(["kind", "label", "stand", "state"]);
  expect(whole.after.stand).toMatchObject({ x: 1, y: 1, heading: 0 });

  await at.room(ws, "parts.move", { part: "ws", x: 5, y: 3, yaw: 90 });
  await at.room(ws, "person.set", { person: "visitor", stand: { x: 2 } });
  const v2 = (await at.run("save", { project: made.id, scene: ws, name: "v2" })).versions.find((v: { id: string }) => v.id !== v1).id;
  const { changes } = await at.run("compare", { project: made.id, version: v1, other: v2 });
  const paths = changes.map((c: { path: string }) => c.path);
  // the workstation itself reports nothing (it has no room place of its own); its desk and chair do, as in state
  expect(paths.filter((p: string) => p.startsWith("parts/ws/") || p === "parts/ws")).toEqual([]);
  expect(paths.some((p: string) => p.includes("/at"))).toBe(false);
  const state = (await at.room(ws, "state")).placed.assets as { id: string; x: number; y: number; yaw: number }[];
  for (const a of [desk, chair]) {
    const now = state.find((x) => x.id === a.id)!;
    for (const k of ["x", "y", "yaw"] as const) if (now[k] !== a[k]) expect(changes).toContainEqual({ path: "parts/" + a.id + "/" + k, before: a[k], after: now[k] });
    expect(paths).toContain("parts/" + a.id + "/yaw");
  }
  // the seated person moved with the chair: still in the same seat, so no change; the standing one by its stand
  expect(paths.filter((p: string) => p.startsWith("parts/sitter"))).toEqual([]);
  expect(changes).toContainEqual({ path: "parts/visitor/stand/x", before: 1, after: 2 });
});

test("moved and renamed two-scene folder, frozen revisions, comparison, offline restore, independent edits, undo, idempotency and copies", async () => {
  const src = installation("original", library),
    receiverLib = createRoomLibrary({ roles }),
    receiver = installation("receiver", receiverLib);
  const record = '# Study\n\nPurpose: independent workstations\n\nArbitrary field = "🟢"\n\nUnstructured notes.\n';
  const project: ProjectDetail = await src.run("create", {
    name: "Study",
    markdown: record,
    folder: "Customer/Phase 1/Study",
    sceneName: "North",
  });
  const projectId = project.id,
    a = project.scenes[0];
  const second: ProjectDetail = await src.run("scene", { project: projectId, name: "South" });
  const b = second.scenes.find((s) => s.id !== a.id)!;
  await src.room(a.id, "parts.add", { part: "left", release: one, x: 0, y: 0 });
  await src.room(a.id, "parts.add", { part: "right", release: one, x: 3, y: 4 });
  await src.room(b.id, "parts.add", { part: "wall", release: two, x: 7 });
  expect((await src.room(a.id, "measure.distance", metric)).metres).toBe(5);
  const saved = await src.run("save", { project: projectId, scene: a.id, name: "Surveyed", expectedVersion: 2 });
  const version = saved.versions[0].id;
  await src.room(a.id, "parts.move", { part: "right", x: 0 });
  const later = await src.run("save", { project: projectId, scene: a.id, name: "Adjusted" });
  const other = later.versions.find((v: any) => v.id !== version).id;
  // a placed part reports the view's room x, y and yaw, never its stored at (DESIGN-v6 §6)
  expect((await src.run("compare", { project: projectId, version, other })).changes).toEqual([
    { path: "parts/right/x", before: 3, after: 0 },
  ]);
  await src.run("move", { project: projectId, folder: "Customer/Revised/Operations" });
  await src.run("rename", { project: projectId, name: "Operations" });
  // The ordinary folder can also be moved outside the application. IDs resolve after discovery.
  const folder = join(src.dataDir, "projects", "Customer", "Revised");
  renameSync(join(folder, "Operations"), join(folder, "Control centre"));
  const opened = await src.run("open", { project: projectId });
  expect(opened.folder).toBe("Customer/Revised/Control centre");
  expect(readFileSync(join(folder, "Control centre", "project.md"), "utf8")).toBe(record);
  const pkg: ProjectPackage = await src.run("export", { project: projectId });
  expect(pkg.dependencies.map((d) => d.mode)).toEqual(["embed", "embed"]);
  expect(JSON.stringify(pkg)).not.toContain(a.id);
  expect(JSON.stringify(pkg.project)).not.toMatch(/"history"|"actor"|"workspace"/);
  // each embedded build brings its release record along, and the receiver opens it at once (before any restart)
  for (const d of pkg.dependencies) if (d.mode === "embed") expect([d.pin, d.digest, (d.release as { build?: string; digest?: string }).build, (d.release as { digest?: string }).digest]).toEqual([d.pin, releaseOf(d.pin), d.pin, releaseOf(d.pin)]);
  const transfer = await receiver.run("import", { package: pkg });
  for (const d of pkg.dependencies) expect(receiverLib.catalog.editions.of(d.pin)?.build).toBe(d.pin);
  const received = transfer.project as ProjectDetail;
  expect(received.id).toBe(projectId);
  expect(received.markdown).toBe(record);
  const destA = received.scenes.find((s) => s.portable === a.portable)!,
    destB = received.scenes.find((s) => s.portable === b.portable)!;
  expect(destA.id).not.toBe(a.id);
  expect(destA.revision).toBe(0);
  expect((await receiver.room(destA.id, "state")).undoable).toEqual([]);
  const beforeB = await receiver.room(destB.id, "state");
  const same = await receiver.run("import", { package: pkg });
  expect(same.status).toBe("unchanged");
  expect((await receiver.run("export", { project: projectId })).project).toEqual(pkg.project);
  await receiver.run("restore", { project: projectId, version, expectedVersion: 0 });
  expect((await receiver.room(destA.id, "measure.distance", metric)).metres).toBe(5);
  await receiver.room(destA.id, "parts.move", { part: "right", x: 0 });
  expect((await receiver.room(destA.id, "measure.distance", metric)).metres).toBe(4);
  await receiver.room(destA.id, "undo");
  expect((await receiver.room(destA.id, "measure.distance", metric)).metres).toBe(5);
  const restarted = createRoomLibrary({ roles });
  receiver.restart(restarted);
  for (const d of pkg.dependencies) expect(restarted.catalog.editions.of(d.pin)?.build).toBe(d.pin);
  expect((await receiver.room(destA.id, "measure.distance", metric)).metres).toBe(5);
  expect(await receiver.room(destB.id, "state")).toEqual(beforeB);
  // the hint names the argument an agent gives (F10 of the step 5 rehearsal)
  await expect(receiver.run("import", { package: pkg })).rejects.toMatchObject({ code: "project_conflict", hint: expect.stringContaining("Import again with separateCopy: true") });
  const copied = await receiver.run("import", { package: pkg, separateCopy: true });
  expect(copied.status).toBe("copied");
  expect((await receiver.run("import", { package: pkg, separateCopy: true })).project.id).toBe(copied.project.id);
  expect(copied.project.id).not.toBe(projectId);
  expect(copied.project.scenes.find((s: any) => s.portable === a.portable).id).not.toBe(destA.id);
  expect((await receiver.room(destA.id, "measure.distance", metric)).metres).toBe(5);
});

test("linked and mixed packages require the exact local pin, including a release used only by a saved version", async () => {
  const app = installation("linked-source", library),
    p = await app.run("create", { name: "Pins" }),
    ws = p.scenes[0].id;
  await app.room(ws, "parts.add", { part: "screen", release: one });
  await app.run("save", { project: p.id, scene: p.scenes[0].id, name: "First edition" });
  await app.room(ws, "parts.swap", { part: "screen", release: two });
  const linked: ProjectPackage = await app.run("export", { project: p.id, defaultMode: "link" });
  expect(linked.dependencies).toEqual([one, two].sort().map((pin) => ({ pin, digest: releaseOf(pin), mode: "link" })));
  const destLib = createRoomLibrary({ roles });
  // the destination has the build and its release, as an installation's library brings them
  destLib.catalog.transfer!.prepare([{ pin: two, files: library.catalog.transfer!.pack(two), release: library.catalog.editions.of(two) }]).commit();
  const dest = installation("linked-target", destLib);
  await expect(dest.run("import", { package: linked })).rejects.toThrow(one);
  // Only the example project that every new installation starts with.
  expect((await dest.run("list")).projects.map((x: any) => x.name)).toEqual(["Examples"]);
  const mixed: ProjectPackage = await app.run("export", {
    project: p.id,
    defaultMode: "link",
    modes: { [one]: "embed" },
  });
  expect(mixed.dependencies.find((d) => d.pin === two)).toEqual({ pin: two, digest: releaseOf(two), mode: "link" });
  expect((await dest.run("import", { package: mixed })).status).toBe("imported");
  const exact = installation("exact-library", library);
  expect((await exact.run("import", { package: linked })).status).toBe("imported");
  expect(disk(join(exact.dataDir, "projects")).some((path) => path.endsWith("embedded.json"))).toBe(false);
});

test("project and workspace handles keep their owner after a folder is replaced during a move", async () => {
  const app = installation("external-move", createRoomLibrary({ roles }));
  const a = await app.run("create", { name: "First", folder: "A", markdown: "First record" });
  const b = await app.run("create", { name: "Second", folder: "B", markdown: "Second record" });
  const folders = join(app.dataDir, "projects");
  renameSync(join(folders, "A"), join(folders, "Moved"));
  renameSync(join(folders, "B"), join(folders, "A"));
  expect((await app.run("open", { scene: a.scenes[0].id })).folder).toBe("Moved");
  await app.run("rename", { project: a.id, name: "Moved first" });
  expect((await app.run("open", { project: b.id })).markdown).toBe("Second record");
  expect((await app.run("open", { project: a.id })).markdown).toBe("First record");
});

test("restoring a named version brings back the whole scene as saved, design decisions included", async () => {
  const app = installation("design-restore", library);
  const project: ProjectDetail = await app.run("create", { name: "Design", sceneName: "North" });
  const scene = project.scenes[0].id;
  await app.room(scene, "parts.add", { part: "left", release: one, x: 1, y: 1 });
  await app.room(scene, "design.set", { object: "left", decisions: ["model"], to: "deficient", by: "Ana" });
  const saved = await app.run("save", { project: project.id, scene, name: "Before" });
  // decisions made after the save: one changed, and one on another object
  await app.room(scene, "design.set", { object: "left", decisions: ["model"], to: "confirmed", by: "Ben" });
  await app.room(scene, "design.set", { object: "room", to: "na", by: "Ben" });
  const { scene: now } = await app.room(scene, "state");
  await app.run("restore", { project: project.id, version: saved.versions[0].id, expectedVersion: now.version });
  const list = await app.room(scene, "design.list", { part: "left" });
  expect(list.objects[0].decisions.find((d: any) => d.id === "model")).toMatchObject({ s: "deficient", by: "Ana" });
  // nothing differs from the saved version, design decisions included
  expect((await app.run("compare", { project: project.id, version: saved.versions[0].id })).changes).toEqual([]);
});

test("after a restore, undo says it has nothing to undo since the restore of that version (F8 of the step 5 rehearsal)", async () => {
  const app = installation("restore-undo", library);
  const project: ProjectDetail = await app.run("create", { name: "Restore", sceneName: "North" });
  const scene = project.scenes[0].id;
  await app.room(scene, "parts.add", { part: "left", release: one, x: 1, y: 1 });
  const saved = await app.run("save", { project: project.id, scene, name: "Option B" });
  await app.room(scene, "parts.move", { part: "left", x: 2 });
  const { scene: now } = await app.room(scene, "state");
  await app.run("restore", { project: project.id, version: saved.versions[0].id, expectedVersion: now.version });
  expect((await app.room(scene, "state")).undoable).toEqual([]);
  await expect(app.room(scene, "undo")).rejects.toMatchObject({ code: "undo_unavailable", message: expect.stringMatching(/^Nothing to undo since the restore of version Option B at \d{4}-\d\d-\d\d \d\d:\d\d UTC\.$/) });
  expect((await app.room(scene, "history.list")).restored).toMatchObject({ name: "Option B", id: saved.versions[0].id });
  // an edit made after it is undone as usual
  await app.room(scene, "parts.move", { part: "left", x: 3 });
  await app.room(scene, "undo");
  expect((await app.room(scene, "state")).placed.assets[0].x).toBe(1);
});

test("an embedded re-import restores a previously linked release for the same workspace across restart", async () => {
  const source = installation("link-recovery-source", library);
  const p = await source.run("create", { name: "Link recovery" });
  await source.room(p.scenes[0].id, "parts.add", { part: "display", release: one });
  await source.room(p.scenes[0].id, "parts.add", { part: "second", release: two });
  const linked = await source.run("export", { project: p.id, modes: { [one]: "link" } });
  const embedded = await source.run("export", { project: p.id, modes: { [two]: "link" } });
  const target = installation("link-recovery-target", library);
  const ws = (await target.run("import", { package: linked })).project.scenes[0].id;
  target.restart(createRoomLibrary({ roles }));
  // the linked build is not here: the scene opens read-only, and refuses edits (REVIEW-D m4)
  // (an entry this installation cannot resolve stands for its release id, shared/scene-view.ts)
  expect((await target.room(ws, "state")).placed.assets.map((i: { release: string }) => i.release)).toEqual([one.slice(0, one.indexOf("#")), two]);
  await expect(target.room(ws, "parts.move", { part: "display", x: 1 })).rejects.toHaveProperty("code", "read_only");
  const same = await target.run("import", { package: embedded });
  expect(same.status).toBe("updated");
  expect(same.project.scenes[0].id).toBe(ws);
  expect((await target.room(ws, "state")).placed.assets[0].release).toBe(one);
  target.restart(createRoomLibrary({ roles }));
  expect((await target.room(ws, "state")).placed.assets.map((i: { release: string }) => i.release)).toEqual([
    one,
    two,
  ]);
  expect((await target.run("import", { package: embedded })).status).toBe("unchanged");
});

test("refused or interrupted transfers leave catalog and existing files intact; restricted releases can travel as links", async () => {
  const src = installation("adversarial-source", library),
    p = await src.run("create", { name: "Checked" });
  await src.room(p.scenes[0].id, "parts.add", { part: "first", release: one });
  await src.room(p.scenes[0].id, "parts.add", { part: "second", release: two });
  const pkg = (await src.run("export", { project: p.id })) as ProjectPackage;
  const targetLib = createRoomLibrary({ roles }),
    target = installation("protected", targetLib);
  const sentinel = await target.run("create", { name: "Untouched", markdown: "Keep this exactly." });
  const before = disk(join(target.dataDir, "projects"));
  const verify = async () => {
    expect(disk(join(target.dataDir, "projects"))).toEqual(before);
    expect((await target.run("open", { project: sentinel.id })).markdown).toBe("Keep this exactly.");
    expect(targetLib.catalog.releases).toHaveLength(0);
  };
  for (const change of [
    (p: any) => (p.dependencies.at(-1).files["model.glb"] = "YQ=="),
    (p: any) => (p.dependencies[0].files["../project.md"] = "WA=="),
    (p: any) => p.dependencies.pop(),
    (p: any) => p.dependencies.push(p.dependencies[0]),
    (p: any) => (p.project.scenes[0].parts.first.pose = { Bad: 1 }),
    (p: any) => (doorIn(p.project.scenes[0]).width = 3333),
    (p: any) => (p.project.scenes[0].lock[0].digest = "0".repeat(64)),
    (p: any) => (p.dependencies[0].release.digest = "0".repeat(64)),
    (p: any) => (p.dependencies[0].release.build = p.dependencies[1].pin),
    (p: any) => (p.dependencies[0].release.label = "Changed since it was released"),
    (p: any) => delete p.dependencies[0].release,
    (p: any) => (p.project.scenes[0].history = []),
    (p: any) => (p.project.scenes[0].id = "../../elsewhere"),
  ]) {
    const bad = structuredClone(pkg);
    change(bad);
    await expect(target.run("import", { package: bad, folder: "New/Nested/Bad" })).rejects.toThrow();
    await verify();
  }
  let sent = false;
  const interrupted = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (!sent) {
        sent = true;
        ctrl.enqueue(new TextEncoder().encode('{"id":"project.import","args":{"package":'));
      } else ctrl.error(new Error("Disconnected"));
    },
  });
  const interruptedResponse = await target.fetch(
    new Request("http://localhost/api/projects/command", {
      method: "POST",
      headers: { "content-type": "application/json", "x-synergon": "1" },
      body: interrupted,
    }),
  );
  expect(((await interruptedResponse.json()) as any).error.code).toBe("interrupted");
  await verify();
  const broken = await target.post("projects/command", {
    id: "project.import",
    args: { package: { project: pkg.project } },
  });
  expect(broken.status).toBe(422);
  await verify();
  const outside = join(root, "outside");
  mkdirSync(outside);
  symlinkSync(outside, join(target.dataDir, "projects", "shortcut"));
  await expect(target.run("import", { package: pkg, folder: "shortcut/write" })).rejects.toThrow();
  expect(readdirSync(outside)).toEqual([]);
  const dep = pkg.dependencies[0];
  if (dep.mode !== "embed") throw Error();
  const raw = new Map(
    Object.entries(dep.files)
      .filter(([k]) => k !== "inventory.json")
      .map(([k, v]) => [k, Buffer.from(v, "base64")]),
  );
  const manifest = JSON.parse(raw.get("manifest.json")!.toString());
  manifest.redistributable = false;
  raw.set("manifest.json", Buffer.from(JSON.stringify(manifest)));
  const { digest, bytes } = releaseInventory(raw),
    restricted = dep.pin.split("#")[0] + "#" + digest;
  raw.set("inventory.json", bytes);
  // the restricted build's release, and the scene locked on it
  const record = { ...structuredClone(dep.release as Release), build: restricted } as Release;
  record.digest = releaseDigest(record);
  const bad = structuredClone(pkg);
  for (const pin of bad.project.scenes[0]!.lock) if (pin.digest === dep.digest) pin.digest = record.digest;
  bad.dependencies[0] = {
    pin: restricted,
    digest: record.digest,
    mode: "embed",
    files: Object.fromEntries([...raw].map(([k, b]) => [k, b.toString("base64")])),
    release: record,
  };
  await expect(target.run("import", { package: bad })).rejects.toThrow(/restricted/);
  expect(targetLib.catalog.releases).toHaveLength(0);
  targetLib.install(restricted, raw);
  // the authorized copy comes with its release, as from an installation's library
  expect(addEmbedded(targetLib.catalog.editions, [{ pin: restricted, release: record }]).added).toBe(1);
  bad.dependencies[0] = { pin: restricted, digest: record.digest, mode: "link" };
  const accepted = await target.run("import", { package: bad });
  expect(accepted.status).toBe("imported");
  await expect(
    target.run("export", { project: accepted.project.id, modes: { [restricted]: "embed" } }),
  ).rejects.toHaveProperty("code", "restricted_release");
});

test("project MCP discovers and edits the same folder, while a public installation never opens the customer directory", async () => {
  const local = installation("mcp", createRoomLibrary({ roles }));
  const mcp = async (method: string, params = {}) =>
    (await local.post("projects/mcp", { jsonrpc: "2.0", method, params, id: 1 })).json() as Promise<any>;
  expect((await mcp("tools/list")).result.tools.map((x: any) => x.name)).toContain("project_restore");
  const built = await mcp("tools/call", { name: "project_create", arguments: { name: "Agent room" } });
  const p = built.result.structuredContent.result;
  expect((await local.run("open", { scene: p.scenes[0].id })).id).toBe(p.id);
  const publicApi = installation("public", createRoomLibrary({ roles }), true);
  // The public sandbox has its own store: the local project is unknown there, file commands are refused, and the
  // workspace list shows only the shared workspace.
  await expect(publicApi.run("open", { scene: p.scenes[0].id })).rejects.toHaveProperty("code", "not_found");
  await expect(publicApi.run("export", { project: p.id })).rejects.toHaveProperty("code", "local_only");
  const made = await publicApi.run("workspace.create", { name: "Visitor" });
  expect((await publicApi.get("workspaces")).workspaces.map((w: any) => w.name)).toEqual(["Shared"]);
  expect((await publicApi.get("workspaces/" + made.workspace)).projects[0].scenes[0].id).toBe(made.scene);
  expect((await publicApi.get("scenes/" + made.scene + "/meta")).workspace.name).toBe("Visitor");
});

test("offline copy replays a saved operator assessment and preserves its independent geometry after those assets leave the scene", async () => {
  const source = installation("assessed-before", library);
  const p = await source.run("create", { name: "Assessed study" });
  const added = await source.run("scene", { project: p.id, name: "Operator layout", template: "demo" });
  const scene = added.scenes.find((s: any) => s.name === "Operator layout");
  await source.room(scene.id, "assessment.configure", {
    profile: "customer-layout",
    jurisdiction: "us-general-industry",
    task: "seated-display-reading",
    exitAccess: "yes",
    customer: { minimum: 1.1, reference: "Field survey 4" },
  });
  const result = await source.room(scene.id, "assessment.run", { saveName: "Before relocation" });
  const before = await source.room(scene.id, "person.measure", {
    person: "operator-a",
    to: { part: "wall-display", member: "D_screen_center" },
  });
  await source.run("save", { project: p.id, scene: scene.id, name: "Seated operator" });
  for (const p of (await source.room(scene.id, "state", {})).placed.people) await source.room(scene.id, "person.remove", { person: p.id });
  for (const part of ["station-a", "station-b", "display-a", "wall-display"])
    await source.room(scene.id, "parts.remove", { part });
  const pkg = await source.run("export", { project: p.id });
  const receiver = installation("assessed-after", createRoomLibrary({ roles }));
  const received = (await receiver.run("import", { package: pkg })).project;
  const ws = received.scenes.find((s: any) => s.portable === scene.portable).id;
  const replay = await receiver.room(ws, "assessment.replay", { id: result.saved.id });
  expect(replay.report).toEqual(result.report);
  await receiver.run("restore", { project: received.id, version: received.versions[0].id, expectedVersion: 0 });
  expect(
    (await receiver.room(ws, "person.measure", { person: "operator-a", to: { part: "wall-display", member: "D_screen_center" } })).metres,
  ).toBeCloseTo(before.metres, 10);
}, 60000);

test("export, then import into a new installation: the demo and the small room come back as they were stored, apart from their ids and revision", async () => {
  const src = installation("round-trip-source", library);
  const p: ProjectDetail = await src.run("create", { name: "Round trip", sceneName: "Control room", template: "demo" });
  const demo = p.scenes[0]!.id;
  const small = (await src.run("scene", { project: p.id, name: "Small room", template: "small" })).scenes.find((s: { name: string }) => s.name === "Small room").id;
  // design and lighting beside what the demo brings: workstations, people, trays and cables
  await src.room(demo, "design.set", { object: "room", decisions: ["floor"], to: "delegated", owner: "Architect" });
  await src.room(demo, "lighting.set", { ceiling: { countX: 4 } });
  const stored = async (app: typeof src, ws: string) => (await app.room(ws, "state")).scene as SceneDoc;
  const before = { demo: await stored(src, demo), small: await stored(src, small) };
  const kinds = (d: SceneDoc) => JSON.stringify(d.parts).match(/"kind":"(workstation|person|tray)"/g)!.map((k) => k.slice(8, -1));
  expect(new Set(kinds(before.demo))).toEqual(new Set(["workstation", "person", "tray"]));
  expect([Object.keys(before.demo.connections ?? {}).length > 0, before.demo.design?.room !== undefined, before.demo.lighting?.ceiling.countX]).toEqual([true, true, 4]);
  expect(kinds(before.small)).toContain("person");
  const pkg: ProjectPackage = await src.run("export", { project: p.id });
  expect(pkg.format).toBe("synergon-project/2");
  const receiver = installation("round-trip-target", createRoomLibrary({ roles }));
  const received: ProjectDetail = (await receiver.run("import", { package: pkg })).project;
  const opened: ProjectDetail = await src.run("open", { project: p.id });
  const portable = (ws: string) => opened.scenes.find((s) => s.id === ws)!.portable;
  const bare = (d: SceneDoc) => ({ ...d, id: "", version: 0 });
  for (const [ws, was] of [[demo, before.demo], [small, before.small]] as const) {
    const here = received.scenes.find((s) => s.portable === portable(ws))!;
    const now = await stored(receiver, here.id);
    expect(now.id).toBe(here.id);
    expect(bare(now)).toEqual(bare(was));
  }
}, 60000);

test("a room with two doors and two windows travels whole: every opening, on its wall, by its id, there and back", async () => {
  const src = installation("openings-source", library);
  const p: ProjectDetail = await src.run("create", { name: "Openings", sceneName: "Small room", template: "small" });
  const pkg: ProjectPackage = await src.run("export", { project: p.id });
  // a second door on the east wall and a second window on the west wall, beside the template's door-1 and window-1
  const walls = (d: SceneDoc) => (d.parts.room as { parts: Record<string, WallPart> }).parts;
  const doc = pkg.project.scenes[0]!;
  (walls(doc)["wall-1"]!.parts ??= {})["door-2"] = { kind: "door", at: { pos: [0.4, 0, 0] }, width: 0.9 };
  (walls(doc)["wall-3"]!.parts ??= {})["window-2"] = { kind: "window", at: { pos: [0.6, 0, 0] }, width: 1.2 };
  const openings = (d: SceneDoc) => Object.entries(walls(d)).flatMap(([w, wall]) => Object.entries(wall.parts ?? {}).map(([id, o]) => w + "/" + id + ":" + o.kind)).sort();
  expect(openings(doc)).toEqual(["wall-0/door-1:door", "wall-1/door-2:door", "wall-2/window-1:window", "wall-3/window-2:window"]);
  const receiver = installation("openings-target", createRoomLibrary({ roles }));
  const received: ProjectDetail = (await receiver.run("import", { package: pkg })).project;
  const stored = (await receiver.room(received.scenes[0]!.id, "state")).scene as SceneDoc;
  const bare = (d: SceneDoc) => ({ ...d, id: "", version: 0 });
  expect(bare(stored)).toEqual(bare(doc));
  // and out again from the receiving side: the same four openings, the same doc
  const again: ProjectPackage = await receiver.run("export", { project: received.id });
  expect(openings(again.project.scenes[0]!)).toEqual(openings(doc));
  expect(bare(again.project.scenes[0]!)).toEqual(bare(doc));
}, 60000);

test("a package of another format is refused: synergon-project/1 as an earlier Synergon's", async () => {
  const src = installation("format-source", library), p = await src.run("create", { name: "Formats" });
  await src.room(p.scenes[0].id, "parts.add", { part: "screen", release: one });
  const pkg = await src.run("export", { project: p.id, defaultMode: "link" });
  const target = installation("format-target", library);
  for (const format of ["synergon-project/1", "synergon-project/3", undefined]) {
    const res = await target.post("projects/command", { id: "project.import", args: { package: { ...pkg, format } } });
    const err = ((await res.json()) as any).error;
    expect([res.status, err.code]).toEqual([422, "unsupported_format"]);
    expect(err.message).toContain("synergon-project/2 only");
    if (format === "synergon-project/1") expect(err.message).toContain("made by an earlier Synergon (synergon-project/1)");
  }
  expect((await target.run("import", { package: pkg })).status).toBe("imported");
});

test("a linked release must be that exact release here; an embedded record must be the release its dependency names", async () => {
  const src = installation("digest-source", library), p = await src.run("create", { name: "Digests" });
  await src.room(p.scenes[0].id, "parts.add", { part: "screen", release: one });
  const linked: ProjectPackage = await src.run("export", { project: p.id, defaultMode: "link" });
  const embedded: ProjectPackage = await src.run("export", { project: p.id });
  const target = installation("digest-target", library);
  // another release of the same build, which this installation does not have: scene and dependency agree, and still it is refused
  const other = "f".repeat(64), elsewhere = structuredClone(linked);
  elsewhere.project.scenes[0]!.lock[0]!.digest = other;
  elsewhere.dependencies[0]!.digest = other;
  await expect(target.run("import", { package: elsewhere })).rejects.toMatchObject({ code: "missing_release", message: expect.stringContaining(one) });
  // a dependency that does not match the scene's lock
  const mismatch = structuredClone(linked);
  mismatch.dependencies[0]!.digest = other;
  await expect(target.run("import", { package: mismatch })).rejects.toHaveProperty("code", "invalid_project");
  // an embedded record whose digest is not the dependency's
  const wrong = structuredClone(embedded), dep = wrong.dependencies[0]!;
  if (dep.mode !== "embed") throw new Error("expected an embedded dependency");
  (dep.release as { digest: string }).digest = other;
  await expect(target.run("import", { package: wrong })).rejects.toMatchObject({ code: "invalid_project", message: expect.stringContaining("is not its release") });
  expect((await target.run("list")).projects.map((x: any) => x.name)).toEqual(["Examples"]);
  expect((await target.run("import", { package: linked })).status).toBe("imported");
});

test("a saved run whose scene had a standing person travels: its releases are dependencies, and it replays on the importing side", async () => {
  const source = installation("run-source", library);
  const p: ProjectDetail = await source.run("create", { name: "Standing run" });
  const ws = p.scenes[0]!.id;
  await source.room(ws, "person.add", { person: "visitor", stand: { x: 3, y: 3, heading: 0 } });
  const drawnBy = (await source.room(ws, "state")).placed.people[0].stand.release as string;
  const saved = await source.room(ws, "assessment.run", { saveName: "Standing" });
  // the person leaves the scene: only the saved run names the release that draws it
  await source.room(ws, "person.remove", { person: "visitor" });
  const pkg: ProjectPackage = await source.run("export", { project: p.id });
  const run = (pkg.project.assessment as { runs: { inputs: { scene: SceneDoc } }[] }).runs[0]!;
  const named = run.inputs.scene.lock.map((pin) => pin.digest);
  expect(named).toContain(releaseOf(drawnBy));
  expect(pkg.project.scenes[0]!.lock.map((pin) => pin.digest)).not.toContain(releaseOf(drawnBy));
  expect(pkg.dependencies.map((d) => [d.pin, d.digest])).toContainEqual([drawnBy, releaseOf(drawnBy)]);
  for (const digest of named) expect(pkg.dependencies.some((d) => d.digest === digest)).toBe(true);
  // without that dependency the package is refused
  const short = structuredClone(pkg);
  short.dependencies = short.dependencies.filter((d) => d.pin !== drawnBy);
  const receiver = installation("run-target", createRoomLibrary({ roles }));
  await expect(receiver.run("import", { package: short })).rejects.toHaveProperty("code", "invalid_project");
  const received: ProjectDetail = (await receiver.run("import", { package: pkg })).project;
  const replay = await receiver.room(received.scenes[0]!.id, "assessment.replay", { id: saved.saved.id });
  expect(replay.report).toEqual(saved.report);
}, 60000);
