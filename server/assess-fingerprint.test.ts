// The viewing check's fingerprint of its inputs (DESIGN-v6 section 10, item 5): every input the fingerprint covered before
// rooms were made of parts still changes it, read from the scene of parts: the room's size, an asset's place and pose, a
// person's state and place, an opening's offset and width, and the lock (an asset on another build of its edition).
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Manifest } from "../shared/manifest.ts";
import { releaseDigest, type Release } from "../shared/components/src/index.ts";
import type { AssetPart, OpeningPart, PersonPart, RoomPart, SceneDoc } from "../shared/scene.ts";
import { createViewingCheck } from "./assess.ts";
import { releaseInventory, servedAt } from "./room-installed.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom, sceneView } from "./room-model.ts";
import { addEmbedded } from "./room-releases.ts";

const root = mkdtempSync(join(tmpdir(), "synergon-fingerprint-"));
let library: Awaited<ReturnType<typeof loadRoomLibrary>>;
beforeAll(async () => { library = await loadRoomLibrary(join(root, "build")); }, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Another build of a current edition (the same files with another description), installed with its release. */
function otherBuild(asset: string, change: (m: Manifest) => void) {
  const now = library.catalog.releases.find(r => r.asset === asset && !r.retained)!;
  const inventory = JSON.parse(library.files.get(servedAt(now, "inventory.json"))!.toString()) as { path: string }[];
  const payload = new Map(inventory.map(f => [f.path, Buffer.from(library.files.get(servedAt(now, f.path))!)])), manifest = JSON.parse(payload.get("manifest.json")!.toString());
  change(manifest); payload.set("manifest.json", Buffer.from(JSON.stringify(manifest)));
  const pin = now.asset + "@" + now.version + "#" + releaseInventory(payload).digest;
  library.install(pin, payload);
  const release = { ...structuredClone(library.catalog.editions.of(now.id)!), build: pin } as Release;
  release.digest = releaseDigest(release);
  expect(addEmbedded(library.catalog.editions, [{ pin, release }]).added).toBe(1);
  return { pin, release };
}

test("the viewing check's fingerprint changes with the room, places, pose, people, openings and the lock", () => {
  const check = createViewingCheck();
  const reply = (doc: SceneDoc) => check(sceneView(doc, library.catalog.editions), library.catalog, { id: "assessment.check", args: { viewer: "operator-a" } });
  const fingerprint = (doc: SceneDoc) => reply(doc).fingerprint;
  const base = newRoom("5c1e0a11-0d00-4000-8000-0000000000f1", "Small", library.catalog, "small").doc;
  // a check that finds something: operator A's screens are checked
  expect(reply(base).findings.length).toBeGreaterThan(0);
  const was = fingerprint(base);
  // the same scene of parts, read again: the same fingerprint
  expect(fingerprint(structuredClone(base))).toBe(was);
  const room = (d: SceneDoc) => d.parts.room as RoomPart, door = (d: SceneDoc) => room(d).parts["wall-0"]!.parts!["door-1"] as OpeningPart;
  const station = (d: SceneDoc) => d.parts["station-a"] as AssetPart, standing = (d: SceneDoc) => d.parts["standing-1"] as PersonPart;
  const rig = otherBuild("rig-b", m => { m.title += " (another build)"; });
  const changes: Record<string, (d: SceneDoc) => void> = {
    "the room's width": d => { room(d).width += 1; },
    "the room's depth": d => { room(d).depth += 0.5; },
    "an asset's place": d => { (d.parts["display-a"] as AssetPart).at.pos[0] += 0.1; },
    "an asset's turn": d => { (d.parts["display-a"] as AssetPart).at.turn! += 5; },
    "an asset's pose": d => { station(d).pose.J_mon_height = -0.05; },
    "a seated person's state": d => { const p = station(d).parts!["operator-a"]!; p.state = { ...p.state, glasses: !p.state.glasses }; },
    "a standing person's state": d => { const p = standing(d); p.state = { ...p.state, headset: !p.state.headset }; },
    "a standing person's place": d => { standing(d).at!.pos[0] += 0.1; },
    "a door's offset": d => { door(d).at.pos[0] += 0.1; },
    "a door's width": d => { door(d).width += 0.1; },
    "the lock: an asset on another build of its edition": d => { d.lock = d.lock.map(p => p.id === rig.release.id ? { id: p.id, digest: rig.release.digest } : p); },
  };
  const seen = new Map<string, string>([[was, "the scene as made"]]);
  for (const [what, change] of Object.entries(changes)) {
    const d = structuredClone(base);
    change(d);
    const now = fingerprint(d);
    // each change gives a fingerprint of its own: not the scene's as made, nor another change's
    expect([what, seen.get(now)]).toEqual([what, undefined]);
    seen.set(now, what);
  }
  // the lock's change is read through the view: station-a stands on the other build
  const relocked = structuredClone(base);
  changes["the lock: an asset on another build of its edition"]!(relocked);
  expect(sceneView(relocked, library.catalog.editions).byId.get("station-a")!.release).toBe(rig.pin);
}, 120_000);
