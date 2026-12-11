// A new edition the code has never seen can be placed, seated and assessed (component library, step 3). The editions below
// are made up: real built files under a name no code knows, and nothing else but their roles and what Synergon reads of
// them beside the roles (the table that travels beside the built files, room-roles.json). No
// line of code is added for them. And the furnished rooms, built from the whole library under made-up names, come out the
// same as from the real one, every person's solve to the last digit: nothing in them was ever found by an asset's name.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { viewOf } from "./test-stored.ts";
import { withTestReleases } from "./test-editions.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createViewingCheck } from "./assess.ts";
import { createRoomLibrary, releaseInventory, type Roles } from "./room-installed.ts";
import { assetRoles, editions, loadRoomLibrary } from "./room-library.ts";
import { newRoom, roomCommand, type RoomRecord } from "./room-model.ts";
import { bindScene } from "../shared/assessment.ts";
import type { RoomCatalog, RoomRelease } from "../shared/room.ts";

const dir = mkdtempSync(join(tmpdir(), "unseen-edition-"));
let library: Awaited<ReturnType<typeof loadRoomLibrary>>;
const files = new Map<string, Map<string, Buffer>>();
beforeAll(async () => {
  library = await loadRoomLibrary(join(dir, "build"));
  for (const [path, bytes] of library.onDisk()) {
    const [digest, ...rest] = path.split("/"), name = rest.join("/");
    if (name !== "inventory.json") (files.get(digest!) ?? files.set(digest!, new Map()).get(digest!)!).set(name, bytes);
  }
}, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A real edition's files under another asset name: its description file says the new name, nothing else changes. */
function renamed(release: RoomRelease, asset: string) {
  const payload = new Map(files.get(release.digest)!), manifest = JSON.parse(payload.get("manifest.json")!.toString());
  manifest.asset = asset;
  payload.set("manifest.json", Buffer.from(JSON.stringify(manifest)));
  return { pin: asset + "@" + release.version + "#" + releaseInventory(payload).digest, payload };
}
/** The current edition whose files a made-up one borrows: the first that states these roles. */
const like = (...roles: string[]) => library.catalog.releases.find(r => !r.retained && roles.every(x => r.roles?.includes(x)))!;
/** A library installed by hand, with a release of each build (as a real installation's library brings), so that a scene of
 *  parts can lock what it places. */
function released(catalog: RoomCatalog) { catalog.editions = withTestReleases(catalog.editions, catalog); return catalog; }
function run(record: RoomRecord, catalog: RoomCatalog, id: string, args: object = {}) {
  const r = roomCommand(record, catalog, { id, args, expectedVersion: record.doc.version });
  if (r.record) Object.assign(record, r.record);
  return r.result as any;
}

describe("a made-up station, seat, desk and display, with only roles and files", () => {
  // the roles and the carried facts are new words in made-up tables: what a real installation would read from component.toml
  const roles: Roles = {
    console: { roles: ["station"], carried: { "display-centre": "S_mon_screen", "located-by": { eye: ["seat.cushion_top_z_rear", "seat.eye_cushion_compression"], S_mon_screen: ["stand.monitor_centre"] } } },
    workbench: { roles: ["station"] }, stool: { roles: ["furniture", "seat"] }, bench: { roles: ["desk", "operator"] },
    panel: { roles: ["display", "freestanding"], carried: { "display-centre": "D_screen_center" } },
  };
  let catalog: RoomCatalog;
  beforeAll(() => {
    const lib = createRoomLibrary({ roles });
    for (const [asset, from] of [["console", like("station")], ["stool", like("seat", "furniture")], ["bench", like("desk")], ["panel", like("freestanding")]] as const) {
      const { pin, payload } = renamed(from, asset);
      lib.install(pin, payload);
    }
    // a workbench that says it is a station: a desk's files and the station's person packages, but nothing the rig binding reads
    const { pin, payload } = renamed(like("desk"), "workbench");
    for (const [name, bytes] of files.get(like("station").digest)!) if (name.startsWith("manikin/")) payload.set(name, bytes);
    lib.install(pin.replace(/#.*/, "#" + releaseInventory(payload).digest), payload);
    catalog = released(lib.catalog);
  });

  test("each is what its roles say, and the seats take the solver their roles choose", () => {
    const what = (asset: string) => { const r = catalog.releases.find(x => x.asset === asset)!; return { kind: r.kind, seat: !!r.seat, people: !!r.people, variant: r.variant ?? null }; };
    expect(what("console")).toEqual({ kind: "station", seat: true, people: true, variant: null });
    // a station that misses what its binding reads cannot be sat in (rigMissing); its person packages stay
    expect(what("workbench")).toEqual({ kind: "station", seat: false, people: true, variant: null });
    expect(what("stool")).toEqual({ kind: "furniture", seat: true, people: false, variant: null });
    expect(what("bench")).toEqual({ kind: "desk", seat: false, people: false, variant: null });
    expect(what("panel")).toEqual({ kind: "display", seat: false, people: false, variant: "freestanding" });
  });

  test("placed in an empty room, a person seated on each, the persons reported, the scene assessed", () => {
    const record = newRoom("00000000-0000-4000-8000-0000000000e1", "Unseen", catalog, "empty"), id = (asset: string) => catalog.releases.find(r => r.asset === asset)!.id;
    run(record, catalog, "parts.add", { release: id("console"), part: "console-1", x: 2, y: 3, yaw: 90 });
    run(record, catalog, "parts.add", { release: id("bench"), part: "bench-1", x: 5.5, y: 2.2, yaw: 90 });
    run(record, catalog, "parts.add", { release: id("stool"), part: "stool-1", x: 5.5, y: 1.4, yaw: 90 });
    run(record, catalog, "parts.add", { release: id("panel"), part: "panel-1", x: 4, y: 5.2, yaw: -90 });
    run(record, catalog, "person.add", { seat: "console-1", person: "at-console" });
    run(record, catalog, "person.add", { seat: "stool-1", person: "on-stool", preset: "Median woman", sex: "female" });
    expect(() => run(record, catalog, "person.add", { seat: "bench-1", person: "on-bench" })).toThrow("has no seat for a person");
    run(record, catalog, "parts.add", { release: id("workbench"), part: "workbench-1", x: 2, y: 1.2, yaw: 90 });
    expect(() => run(record, catalog, "person.add", { seat: "workbench-1", person: "at-workbench" })).toThrow("has no seat for a person");
    const { people } = run(record, catalog, "person.report", { numbers: true });
    expect(people.map((p: any) => [p.person, p.where.seated, p.where.as])).toEqual([["at-console", "console-1", "station"], ["on-stool", "stool-1", "task chair"]]);
    for (const p of people) {
      expect(p.eye_in_room_m.every(Number.isFinite)).toBe(true);
      expect(p.eye_in_room_m[2]).toBeGreaterThan(1);
      expect(p.eye_in_room_m[2]).toBeLessThan(1.5);
      expect(Object.keys(p.numbers).length).toBeGreaterThan(2);
    }
    // the stool's person is drawn by the station's person packages, named by the person
    expect(viewOf(record, catalog).people.find(p => p.id === "on-stool")!.sit!.release).toBe(id("console"));
    // the viewing check: both seats, the station's own screen read with the records the asset names, the panel from both
    const reply = createViewingCheck()(viewOf(record, catalog), catalog, { id: "assessment.check", args: {} });
    expect(reply.seats.map(s => [s.seat, s.person])).toEqual([["console-1", "at-console"], ["stool-1", "on-stool"]]);
    const subjects = new Set(reply.findings.map(f => f.key.subject.eye + " -> " + f.key.subject.target));
    expect([...subjects]).toEqual(expect.arrayContaining(["console-1 -> console-1/S_mon_screen", "console-1 -> panel-1/S_screen", "stool-1 -> panel-1/S_screen"]));
    const own = reply.findings.find(f => f.key.subject.target === "console-1/S_mon_screen")!;
    expect(own.rests.basis).toBe("records");
    expect(own.rests.records.map(r => [r.asset, r.key])).toEqual([["console", "stand.monitor_centre"], ["console", "seat.cushion_top_z_rear"], ["console", "seat.eye_cushion_compression"]]);
    // the assessment's bindings: each display at the member its asset names
    expect(bindScene(viewOf(record, catalog), catalog).filter(b => b.measure === "eye-display").map(b => b.roles.displayCentre)).toEqual([
      { part: "console-1", member: "S_mon_screen" }, { part: "panel-1", member: "D_screen_center" }]);
  });
});

test("a station that also states seat is never a furnished room's chair", () => {
  const roles = assetRoles(), lib = createRoomLibrary({ roles: Object.fromEntries(Object.entries(roles).map(([a, f]) => [a, f.roles[0] === "station" ? { ...f, roles: [...f.roles, "seat"] } : f])) });
  for (const r of library.catalog.releases.filter(x => !x.retained)) lib.install(r.id, new Map(files.get(r.digest)!));
  released(lib.catalog);
  const room = newRoom("00000000-0000-4000-8000-0000000000e4", "Room", lib.catalog, "demo"), v = viewOf(room, lib.catalog), release = (id: string) => lib.catalog.releases.find(r => r.id === v.byId.get(id)!.release)!;
  for (const chair of ["chair-a", "chair-b", "chair-s"]) expect([chair, release(chair).kind]).toEqual([chair, "furniture"]);
  expect(run(room, lib.catalog, "person.report", {}).people.length).toBe(7);
});

describe("the whole library under names the code has never seen", () => {
  test("the furnished rooms come out the same: every part, every person, every report number and the viewing check", () => {
    const realRoles = assetRoles(), roles: Roles = {}, pins = new Map<string, string>();
    const lib = createRoomLibrary({ roles });
    library.catalog.releases.filter(r => !r.retained).forEach((release, i) => {
      const asset = "unseen-" + i, { pin, payload } = renamed(release, asset);
      roles[asset] = realRoles[release.asset]!;
      lib.install(pin, payload);
      pins.set(release.id, pin);
    });
    expect(pins.size).toBe(editions.length);
    released(lib.catalog);
    const swap = (text: string) => { for (const [a, b] of pins) text = text.split(a).join(b); return text; };
    for (const template of ["demo", "small"] as const) {
      const real = newRoom("00000000-0000-4000-8000-0000000000e2", "Room", library.catalog, template), unseen = newRoom("00000000-0000-4000-8000-0000000000e2", "Room", lib.catalog, template);
      // the same scene, each release by its made-up pin, and an asset's name where a reply gives it (a record's asset)
      const names = new Map(library.catalog.releases.filter(r => !r.retained).map(r => [r.asset, catalogAsset(lib.catalog, pins.get(r.id)!)]));
      const rename = (text: string) => { for (const [a, to] of names) text = text.split(`"asset":"${a}"`).join(`"asset":"${to}"`); return text; };
      expect(JSON.parse(swap(rename(JSON.stringify(seen(real, library.catalog)))))).toEqual(plain(seen(unseen, lib.catalog)));
      expect(viewOf(real, library.catalog).people.filter(p => p.seat).length).toBe(template === "demo" ? 5 : 2);
      // every person's report, the seated solves included, number for number
      const report = (record: RoomRecord, catalog: RoomCatalog) => run(record, catalog, "person.report", { numbers: true });
      expect(JSON.parse(swap(rename(JSON.stringify(report(real, library.catalog)))))).toEqual(plain(report(unseen, lib.catalog)));
      // the viewing check, its findings and its words
      const check = (record: RoomRecord, catalog: RoomCatalog) => { const { fingerprint, text, releases, ...rest } = createViewingCheck()(viewOf(record, catalog), catalog, { id: "assessment.check", args: {} }) as any; return rest; };
      expect(JSON.parse(swap(rename(JSON.stringify(check(real, library.catalog)))))).toEqual(plain(check(unseen, lib.catalog)));
    }
  }, 120_000);
});
const catalogAsset = (catalog: RoomCatalog, pin: string) => catalog.releases.find(r => r.id === pin)!.asset;
/** As the other side is compared: through JSON, as a reply is sent (an undefined field dropped, -0 written 0). */
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
/** What a scene's view holds, without its lock (edition ids and release digests, which no pin swap maps; the assets' and
 *  people's builds it resolves to are compared) and its tree and index (the same parts again). */
const seen = (record: RoomRecord, catalog: RoomCatalog) => { const { lock: _l, tree: _t, byId: _b, ...v } = viewOf(record, catalog); return v; };
