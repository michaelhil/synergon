// A saved run of today's screening evaluator (synergon-screening/1), kept as bytes, replayed to an equal report.
//
// Why: importing a project and assessment.replay recompute every saved run and refuse on any difference
// (server/assessment.ts verifyRun). A change to a code path the evaluator reads (bindScene, the catalogue's point, the
// seated solve) would make old packages refuse to import, and no other test would notice: the replay test in
// assessment.test.ts saves and replays with the same code. Rule for the builder of anything near the evaluator: this
// test stays green without touching the fixture.
//
// The fixture (server/fixtures/assessment-v1-demo.json) is the attachment `assessment.run {saveName}` wrote on the
// furnished demo scene with the settings and evidence below. Its run stores the scene of parts (synergon-scene/1), whose
// lock names the exact releases it was made on; the report names their builds. Written again by step 5 (rooms made of
// parts, 2026-12-10) when the saved run's stored shape changed, after a probe showed that the new evaluator gives the
// earlier fixture's (2026-12-01) report on the same scene: every finding, the binding pin and the rest bit-equal, only
// the builds and the inputs pin different. Written again by piece E4b (2026-12-10: a stored target and a binding's role
// are {part, member}): the earlier fixture with that one word renamed, every finding the same; only the pins differ. Written
// again by piece F (2026-12-11: one binding per door, door/<its id>, its threshold {part: <door id>, member: "threshold"},
// its jambs named by the door): only those names and the pins differ, every number the same.
// Two cases:
//   - the library built here has those builds (the machine releases are made on): the replay is exact;
//   - always, and the only test where the library has other builds (another processor's arithmetic, or an asset
//     changed since): the same inputs are evaluated on this library's builds of the same asset editions, and every
//     number must agree to a micrometre. An asset that was changed on purpose makes this fail; then, and only then,
//     write the fixture again:
//       SYNERGON_WRITE_FIXTURE=1 bun test server/assessment-golden.test.ts
import { beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AssessmentAttachment, Evidence, Settings } from "../shared/assessment.ts";
import type { RoomCatalog } from "../shared/room.ts";
import type { AssetPart, SceneDoc } from "../shared/scene.ts";
import { assessmentCommand, evaluate, validateAssessmentAttachment, verifyAssessmentReplay } from "./assessment.ts";
import { loadRoomLibrary } from "./room-library.ts";
import { newRoom } from "./room-model.ts";

const FIXTURE = join(import.meta.dir, "fixtures", "assessment-v1-demo.json");
const SCENE = "5c1e0a11-0d00-4000-8000-000000000001";
const SETTINGS: Settings = { profile: "us-workstation", jurisdiction: "us-general-industry", task: "seated-display-reading", exitAccess: "yes", customer: null };
const EVIDENCE: Evidence[] = [
  { binding: "reading/station-a", basis: "independent", radius: 0.03, source: "Fixture: tape survey A" },
  { binding: "reading/station-b", basis: "standard-default", radius: null, source: "Fixture: taken from the criterion" },
  { binding: "reading/display-a", basis: "unbounded", radius: null, source: "Fixture: not surveyed" },
  { binding: "reading/wall-display", basis: "independent", radius: 0.05, source: "Fixture: tape survey B" },
  { binding: "door/door-1", basis: "independent", radius: 0.01, source: "Fixture: door survey" },
];
const OBSERVATION = "Fixture: north window reflected in the wall display at noon.";

let catalog: RoomCatalog;
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "synergon-golden-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  if (process.env.SYNERGON_WRITE_FIXTURE === "1") {
    const { doc: scene } = newRoom(SCENE, "Control room", catalog, "small");
    let attachment: unknown;
    const store = { read: () => attachment, write: (a: AssessmentAttachment) => { attachment = a; } };
    assessmentCommand(scene, catalog, { id: "assessment.configure", args: SETTINGS }, store);
    assessmentCommand(scene, catalog, { id: "assessment.run", args: { saveName: "Golden fixture", evidence: EVIDENCE, observation: OBSERVATION } }, store);
    mkdirSync(dirname(FIXTURE), { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify(attachment, null, 1) + "\n");
  }
  rmSync(dir, { recursive: true, force: true });
}, 120_000);

const read = () => JSON.parse(readFileSync(FIXTURE, "utf8")) as AssessmentAttachment;
const edition = (pin: string) => pin.slice(0, pin.indexOf("#"));
/** A placed asset of a run's scene of parts (the small room's are all at the root). */
const part = (scene: SceneDoc, id: string) => scene.parts[id] as AssetPart;

test("the stored format and its pins are unchanged: the fixture validates as it is", () => {
  expect(existsSync(FIXTURE)).toBe(true);
  const fixture = read();
  expect(fixture.schema).toBe("synergon-assessment/1");
  expect(fixture.runs.length).toBe(1);
  const pins = validateAssessmentAttachment(fixture, [SCENE]);
  expect(pins.map(edition)).toEqual(["distribution-board@1", "equipment-rack@1", "floor-box@1", "floor-display@1", "operator-desk@1", "rig-b@1", "wall-display@2"]);
  const run = fixture.runs[0]!;
  expect(run.report.evaluator).toBe("synergon-screening/1");
  expect(run.inputs.settings).toEqual(SETTINGS);
  expect(run.inputs.evidence).toEqual(EVIDENCE);
  // the fixture covers every status the evaluator gives a measured criterion, and the manual one
  expect([...new Set(run.report.findings.map(f => f.status))].sort()).toEqual(["manual", "open", "outside limit", "within limit"]);
  // one changed number is noticed
  const altered = structuredClone(fixture); part(altered.runs[0]!.inputs.scene, "station-a").at.pos[0] += 0.001;
  expect(() => validateAssessmentAttachment(altered, [SCENE])).toThrow();
});

test("today's evaluator replays the fixture to an equal report (the same builds: exact)", () => {
  const fixture = read(), run = fixture.runs[0]!;
  const pins = run.report.geometryPins;
  if (!pins.every(pin => catalog.releases.some(r => r.id === pin))) {
    console.log("assessment golden: this library has other builds than the fixture's; the exact replay is skipped, the next test compares the numbers");
    return;
  }
  // exactly what project import and assessment.replay do
  expect(() => verifyAssessmentReplay(fixture, catalog)).not.toThrow();
  const store = { read: () => fixture, write: () => { throw new Error("a replay stores nothing"); } };
  const replay = assessmentCommand({ ...run.inputs.scene, version: 99, lock: [], parts: { room: run.inputs.scene.parts.room! } }, catalog, { id: "assessment.replay", args: { id: run.id } }, store) as { report: unknown };
  expect(replay.report).toEqual(run.report);
});

test("the fixture's inputs on this library's builds of the same editions: every number to a micrometre", () => {
  const run = read().runs[0]!;
  const inputs = structuredClone(run.inputs);
  // every lock entry on the current release of its edition here
  inputs.scene.lock = inputs.scene.lock.map(p => { const now = catalog.editions.current(p.id); expect([p.id, !!now]).toEqual([p.id, true]); return { id: p.id, digest: now!.digest }; });
  const report = evaluate(inputs, catalog);
  const { geometryPins: _g1, inputsPin: _i1, findings, ...rest } = report, { geometryPins: _g2, inputsPin: _i2, findings: saved, ...savedRest } = run.report;
  expect(rest).toEqual(savedRest);
  expect(findings.length).toBe(saved.length);
  const near = (a: unknown, b: unknown): boolean => typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-6 :
    Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, k) => near(x, b[k])) :
    a && b && typeof a === "object" && typeof b === "object" ? Object.keys({ ...a, ...b }).every(k => near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) : a === b;
  findings.forEach((f, n) => { if (!near(f, saved[n])) expect(f).toEqual(saved[n]!); });
  // and the comparison itself notices a millimetre
  const moved = structuredClone(inputs); part(moved.scene, "wall-display").at.pos[1] -= 0.001;
  const other = evaluate(moved, catalog).findings;
  expect(other.every((f, n) => near(f, saved[n]))).toBe(false);
});
