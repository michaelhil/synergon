// The eyes of the viewing check (shared/assess/people.ts): the population records against the body model's own prior,
// the straight line the percentile eyes rest on, the share by formula, and the catalogue's accessors they are read through.
import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ASSESS } from "../shared/assess/params.ts";
import { eyeAtHeight, eyeSlope, limitingHeight, NAMED_EYES, normalShare, postured, shareBelow, type SolvedBody } from "../shared/assess/people.ts";
import { bodyOf, readPackage } from "../shared/person-model.ts";
import { roomPoint, type RoomCatalog, type RoomInstance, type RoomPoint } from "../shared/room.ts";
import { loadRoomLibrary } from "./room-library.ts";

const ROOT = join(import.meta.dir, "..");
let catalog: RoomCatalog, station: RoomInstance;
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-assess-people-"));
  catalog = (await loadRoomLibrary(join(dir, "build"))).catalog;
  rmSync(dir, { recursive: true, force: true });
  station = { id: "s", label: "S", release: catalog.releases.find(r => r.kind === "station")!.id, x: 2, y: 3, yaw: 90, pose: { J_mon_height: -0.075 } };
}, 120_000);

test("the body model's records equal the package's own prior", () => {
  for (const [sex, id] of [["women", "operator-f"], ["men", "operator-m"]] as const) {
    const dir = join(ROOT, "assets", "manikin", id), avatar = JSON.parse(readFileSync(join(dir, id + ".avatar.json"), "utf8"));
    const pkg = readPackage(id, avatar, readFileSync(join(dir, avatar.glb)));
    const shape = avatar.shape, model = shape.model, measure = shape.measures.find((m: { id: string }) => m.id === "eyeheightsitting");
    // the measure is linear in the controls: its gradient per control, then the prior's covariance (stature and mass
    // are correlated; every other control is one standard deviation of its own)
    const gradient: number[] = model.inputs.map((_: string, i: number) => Object.entries<{ coef: number[] }>(model.targets).reduce((sum, [t, d]) => sum + (measure.perTarget[t] ?? 0) * (d.coef[i] ?? 0) / (model.scale?.[i] ?? 1), 0));
    const prior = Object.values<{ mean: number[]; cov: string }>(shape.prior.bySex)[0]!;
    expect(shape.prior.inputs).toEqual(model.inputs);
    expect(model.inputs.slice(0, 2)).toEqual(["stature", "mass"]);
    const c = /\[\[([\d.]+), ([\d.]+)\], \[([\d.]+), ([\d.]+)\]\]/.exec(prior.cov)!.slice(1).map(Number);
    expect(prior.cov).toStartWith("identity for the SD controls; stature and mass:");
    let variance = gradient[0]! ** 2 * c[0]! + 2 * gradient[0]! * gradient[1]! * c[1]! + gradient[1]! ** 2 * c[3]!;
    for (const g of gradient.slice(2)) variance += g * g;
    const mean = bodyOf(pkg, { stature: prior.mean[0]!, mass: prior.mean[1]! }).measures.eyeheightsitting!;
    expect(Math.abs(mean - ASSESS.body_model[sex].mean)).toBeLessThan(0.051);
    expect(Math.abs(Math.sqrt(variance) - ASSESS.body_model[sex].sd)).toBeLessThan(0.051);
    // the body model reads higher than the survey on this measure: said in the method line, so held here
    expect(ASSESS.body_model[sex].mean - ASSESS.population[sex].mean).toBeGreaterThan(7);
    expect(ASSESS.body_model[sex].mean - ASSESS.population[sex].mean).toBeLessThan(10);
  }
});

test("the survey records are consistent with themselves", () => {
  for (const sex of ["women", "men"] as const) {
    const p = ASSESS.population[sex];
    // a normal distribution with the recorded mean and spread puts about 5 % below the recorded 5th percentile
    expect(Math.abs(shareBelow(sex, p.p5) - 0.05)).toBeLessThan(0.006);
    expect(Math.abs(shareBelow(sex, p.p95) - 0.95)).toBeLessThan(0.006);
    expect(p.p5).toBeLessThan(p.mean); expect(p.p95).toBeGreaterThan(p.mean);
  }
  expect(NAMED_EYES).toEqual([{ id: "women-p5", sex: "women", percentile: 5, mm: 698 }, { id: "men-p95", sex: "men", percentile: 95, mm: 860 }]);
});

test("share by formula", () => {
  expect(normalShare(0)).toBeCloseTo(0.5, 7);
  expect(normalShare(1.6449)).toBeCloseTo(0.95, 4);
  expect(normalShare(-1.96)).toBeCloseTo(0.025, 4);
  expect(normalShare(-8)).toBeLessThan(1e-9); expect(normalShare(8)).toBeGreaterThan(1 - 1e-9);
  // the worked example's limiting bodies (the survey's own counts: 11.9 %, 54.3 %, 5.2 %)
  expect(shareBelow("women", 712)).toBeCloseTo(0.120, 2);
  expect(shareBelow("women", 752)).toBeCloseTo(0.556, 2);
  expect(shareBelow("men", 752)).toBeCloseTo(0.057, 2);
});

test("the limiting sitting eye height: where a value crosses a limit, or none", () => {
  expect(limitingHeight("women", mm => mm - 712)).toBeCloseTo(712, 6);
  expect(limitingHeight("men", mm => 800 - mm)).toBeCloseTo(800, 6);
  expect(limitingHeight("women", mm => mm - 500)).toBeNull();       // more than four standard deviations below the mean
  expect(limitingHeight("women", () => 1)).toBeNull();
  expect(limitingHeight("women", () => NaN)).toBeNull();
});

test("the solved eye's height is a straight line of sitting eye height; the percentile eye rides on it", () => {
  const base = catalog.defaultPerson!(station);
  for (const [sex, presets] of [["female", ["Median woman", "Small woman (stature P5)", "Tall woman (stature P95)"]], ["male", ["Median man", "Tall man (stature P95)", "Small man (stature P5)"]]] as const) {
    const solve = (patch: object): SolvedBody => {
      const state = catalog.configureOperator!(station, { ...base, sex, preset: null }, { sex, ...patch });
      return { mm: catalog.bodyMeasure!(station, state, "eyeheightsitting")!, eye: roomPoint(station, catalog.eye!(station, state)) };
    };
    const [median, near, other] = presets.map(preset => solve({ preset })) as [SolvedBody, SolvedBody, SolvedBody];
    const slope = eyeSlope(median, near);
    expect(slope * 1000).toBeGreaterThan(0.98); expect(slope * 1000).toBeLessThan(1.0);      // a millimetre of eye per millimetre of measure, nearly
    // a third preset, and bodies that differ in trunk length at one stature: all on the line to a tenth of a millimetre
    const more = [other, solve({ body: { r_sittingheight: 1.5 } }), solve({ body: { r_sittingheight: -1.5 } }), solve({ body: { stature: base.body.stature! - 90, r_eyeheightsitting: 1 } })];
    for (const b of more) expect(Math.abs(eyeAtHeight(near, slope, b.mm)[2] - b.eye[2]) * 1000).toBeLessThan(0.1);
    // the eye's fore-and-aft position does not follow this measure, which is why it is not extrapolated
    const along = (b: SolvedBody) => b.eye[1];
    expect(Math.abs((along(median) + (other.mm - median.mm) * (along(near) - along(median)) / (near.mm - median.mm)) - along(other)) * 1000).toBeGreaterThan(5);
    expect(eyeAtHeight(near, slope, near.mm - 20).slice(0, 2)).toEqual(near.eye.slice(0, 2));
    expect(eyeAtHeight(near, slope, near.mm - 20)[2]).toBeCloseTo(near.eye[2] - 20 * slope, 12);
  }
  // the stature presets are not the percentiles of sitting eye height the checks use
  const small = catalog.configureOperator!(station, base, { preset: "P5 woman" }), tall = catalog.configureOperator!(station, base, { preset: "P95 man" });
  expect(catalog.bodyMeasure!(station, small, "eyeheightsitting")! - ASSESS.population.women.p5).toBeGreaterThan(15);
  expect(ASSESS.population.men.p95 - catalog.bodyMeasure!(station, tall, "eyeheightsitting")!).toBeGreaterThan(3);
  expect(() => eyeSlope({ mm: 700, eye: [0, 0, 1] }, { mm: 700.2, eye: [0, 0, 1] })).toThrow();
});

test("relaxed: the same eye, lower by the recorded allowance, nothing else", () => {
  expect(postured([1, 2, 1.3], "upright")).toEqual([1, 2, 1.3]);
  expect(postured([1, 2, 1.3], "as placed")).toEqual([1, 2, 1.3]);
  expect(postured([1, 2, 1.3], "relaxed")).toEqual([1, 2, expect.closeTo(1.3 - ASSESS.posture.relaxed_drop / 1000, 12)]);
});

test("the catalogue's accessors: a body measure, a parameter record with its range, a member's axes", () => {
  const base = catalog.defaultPerson!(station);
  expect(catalog.bodyMeasure!(station, base, "eyeheightsitting")).toBeCloseTo(ASSESS.body_model.men.mean, 1);
  expect(catalog.bodyMeasure!(station, base, "no such measure")).toBeUndefined();
  expect(catalog.parameter!(station, "stand.monitor_centre")).toEqual({ class: "photo", unit: "m", range: 0.04 });
  expect(catalog.parameter!(station, "seat.eye_cushion_compression")).toEqual({ class: "assumed", unit: "m", range: 0.015 });
  expect(catalog.parameter!(station, "monitor.vesa")).toMatchObject({ class: "document", range: null });
  expect(catalog.parameter!(station, "no.such.record")).toBeUndefined();
  // the screen faces against its own x axis; the asset's forward (+x) is north in a station turned 90°
  const dot = (a: RoomPoint, b: RoomPoint) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const s of catalog.surfaces!(station)) {
    const [x, y, z] = catalog.axes!(station, s.screen);
    expect(dot(x, s.facing)).toBeCloseTo(-1, 9);
    expect(dot(x, y)).toBeCloseTo(0, 9); expect(dot(y, z)).toBeCloseTo(0, 9); expect(dot(x, x)).toBeCloseTo(1, 9);
  }
  expect(catalog.axes!(station, "D_origin")[0]).toEqual([expect.closeTo(0, 9), expect.closeTo(1, 9), 0]);
  expect(() => catalog.axes!(station, "S_absent")).toThrow("Unknown member");
});
