// A saved run of today's screening evaluator (synergon-screening/1), kept as bytes, replayed to an equal report.
//
// Why: importing a project and assessment.replay recompute every saved run and refuse on any difference
// (server/assessment.ts verifyRun). A change to a code path the evaluator reads (bindScene, the catalogue's point, the
// seated solve) would make old packages refuse to import, and no other test would notice: the replay test in
// assessment.test.ts saves and replays with the same code. Rule for the builder of anything near the evaluator: this
// test stays green without touching the fixture.
//
// The fixture (server/fixtures/assessment-v1-demo.json) is the attachment `assessment.run {saveName}` wrote on the
// furnished demo scene with the settings and evidence below, made by the release before the viewing check
// (2026-12-01). It names the exact asset builds it was made on (release pins). Two cases:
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
  { binding: "door/threshold", basis: "independent", radius: 0.01, source: "Fixture: door survey" },
];
const OBSERVATION = "Fixture: north window reflected in the wall display at noon.";

let catalog: RoomCatalog;
let dir: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "synergon-golden-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  if (process.env.SYNERGON_WRITE_FIXTURE === "1") {
    const { scene } = newRoom(SCENE, "Control room", catalog, "small");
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
  const altered = structuredClone(fixture); altered.runs[0]!.inputs.scene.instances[0]!.x += 0.001;
  expect(() => validateAssessmentAttachment(altered, [SCENE])).toThrow();
});

test("today's evaluator replays the fixture to an equal report (the same builds: exact)", () => {
  const fixture = read(), run = fixture.runs[0]!;
  const pins = [...new Set(run.inputs.scene.instances.map(i => i.release))];
  if (!pins.every(pin => catalog.releases.some(r => r.id === pin))) {
    console.log("assessment golden: this library has other builds than the fixture's; the exact replay is skipped, the next test compares the numbers");
    return;
  }
  // exactly what project import and assessment.replay do
  expect(() => verifyAssessmentReplay(fixture, catalog)).not.toThrow();
  const store = { read: () => fixture, write: () => { throw new Error("a replay stores nothing"); } };
  const replay = assessmentCommand({ ...run.inputs.scene, version: 99, instances: [], people: [] }, catalog, { id: "assessment.replay", args: { id: run.id } }, store) as { report: unknown };
  expect(replay.report).toEqual(run.report);
});

test("the fixture's inputs on this library's builds of the same editions: every number to a micrometre", () => {
  const run = read().runs[0]!;
  const now = new Map(catalog.releases.filter(r => !r.retained).map(r => [edition(r.id), r.id]));
  const inputs = structuredClone(run.inputs);
  for (const i of inputs.scene.instances) { expect(now.has(edition(i.release))).toBe(true); i.release = now.get(edition(i.release))!; }
  for (const p of inputs.scene.people) if (p.stand) p.stand.release = now.get(edition(p.stand.release)) ?? p.stand.release;
  const report = evaluate(inputs, catalog);
  const { geometryPins: _g1, inputsPin: _i1, findings, ...rest } = report, { geometryPins: _g2, inputsPin: _i2, findings: saved, ...savedRest } = run.report;
  expect(rest).toEqual(savedRest);
  expect(findings.length).toBe(saved.length);
  const near = (a: unknown, b: unknown): boolean => typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-6 :
    Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, k) => near(x, b[k])) :
    a && b && typeof a === "object" && typeof b === "object" ? Object.keys({ ...a, ...b }).every(k => near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) : a === b;
  findings.forEach((f, n) => { if (!near(f, saved[n])) expect(f).toEqual(saved[n]!); });
  // and the comparison itself notices a millimetre
  const moved = structuredClone(inputs); moved.scene.instances.find(i => i.id === "wall-display")!.y -= 0.001;
  const other = evaluate(moved, catalog).findings;
  expect(other.every((f, n) => near(f, saved[n]))).toBe(false);
});
