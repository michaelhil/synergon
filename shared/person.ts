// The people of a scene on the server: which package draws a person, the body of a preset or of given control values, the postures
// by name, and the three solves (seated at a station, in a task chair, standing), each the same the page draws and kept in memory.
import type { AssetInfo } from "./asset-info.ts";
import { Refusal } from "./schema.ts";
import { PRESETS, POSTURE_WORDS, OPERATING, RELAXED_STAND, type PersonState } from "./person-state.ts";
import { bodyOf, controlValues, seat, seatOnChair, QUERIES, type People, type PersonPackage, type Seated, type SeatedOnChair } from "./person-model.ts";
import type { ChairAround } from "../viewer/src/person/chair-binding.ts";
import type { JointValue } from "./pose.ts";
import { Stander, type StandResult, type StandTargets } from "../viewer/src/person/standing.ts";

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// ------------------------------------------------------------------------------------------- packages
/** The package that draws a person: the dressed operator or the clay figure, of the person's sex (clay falls back to the
 *  dressed package's body: the same shape space and skeleton). */
export function packageOf(people: People, p: Pick<PersonState, "style" | "sex">): PersonPackage {
  const s = p.sex === "female" ? "f" : "m", want = `${p.style === "clay" ? "clay" : "operator"}-${s}`;
  const pkg = people.packages[want] ?? people.packages[`operator-${s}`];
  if (!pkg) throw new Refusal("no_person", `the server has no person package for a ${p.sex === "female" ? "woman" : "man"}`, "the release carries assets/manikin/operator-m and operator-f; ask the owner");
  return pkg;
}
/** stature and mass always, every other control only when it is not at its default */
export function compactBody(pkg: PersonPackage, given: Record<string, number>): Record<string, number> {
  const full = controlValues(pkg, given), out: Record<string, number> = {};
  for (const c of pkg.manifest.shape.controls) { const v = Math.round(full[c.id] * 1e4) / 1e4; if (c.id === "stature" || c.id === "mass" || Math.abs(v - (c.default ?? 0)) > 1e-9) out[c.id] = v; }
  return out;
}
const presetOf = (pkg: PersonPackage, name: string) => (pkg.manifest.shape.presets ?? []).find((p: any) => p.name === name);
/** The default person: the dressed operator, P50 man (the package's "Median man" exactly), light tone, glasses and headset on, operating. */
export function defaultPerson(packages: Record<string, PersonPackage>): PersonState | null {
  const pkg = packages["operator-m"]; if (!pkg) return null;
  const pr = presetOf(pkg, PRESETS["P50 man"].preset);
  return { style: "dressed", sex: "male", tone: pkg.manifest.tones?.default ?? "light", glasses: true, headset: true, preset: pr ? "P50 man" : null, body: compactBody(pkg, pr?.values ?? {}), posture: OPERATING };
}
function needPeople(asset: AssetInfo): People {
  if (!asset.people) throw new Refusal("no_person", "this release has no person packages, so there is no person to measure", "Choose a station with people.");
  return asset.people;
}

// ------------------------------------------------------------------------------------------- the seated solve, cached
const solves = new Map<string, Seated>();
/** The seated person for a state at a pose (SI joint values): the server's solve, the same as the page's still. */
export function seated(asset: AssetInfo, p: PersonState, pose: Record<string, JointValue>): Seated {
  const people = needPeople(asset), pkg = packageOf(people, p), values = controlValues(pkg, p.body);
  const aims = p.posture === OPERATING ? p.aims : undefined;
  const key = JSON.stringify([asset.releaseDigest ?? asset.sha256, pkg.id, values, aims, Object.keys(pose).sort().map((k) => [k, pose[k]])]);
  let s = solves.get(key);
  if (s) { solves.delete(key); solves.set(key, s); return s; }
  s = seat(pkg, bodyOf(pkg, values), { manifest: asset.manifest, nodes: asset.nodes }, pose, aims);
  solves.set(key, s);
  while (solves.size > QUERIES.solve.cache_entries) solves.delete(solves.keys().next().value!);
  return s;
}
const sits = new Map<string, SeatedOnChair>();
/** A person seated in a plain chair (`chair`: the chair's release; `asset`: the release whose person packages measure the
 *  person) at the chair's pose, with the scene around it resolved (shared/room-sit.ts): the server's solve, the same the page
 *  draws. Cached like `seated`. */
export function seatedOnChair(asset: AssetInfo, chair: AssetInfo, p: PersonState, pose: Record<string, JointValue>, around: ChairAround = {}): SeatedOnChair {
  const people = needPeople(asset), pkg = packageOf(people, p), values = controlValues(pkg, p.body);
  const key = JSON.stringify([asset.releaseDigest ?? asset.sha256, chair.releaseDigest ?? chair.sha256, pkg.id, values, around, Object.keys(pose).sort().map((k) => [k, pose[k]])]);
  let s = sits.get(key);
  if (s) { sits.delete(key); sits.set(key, s); return s; }
  s = seatOnChair(pkg, bodyOf(pkg, values), { manifest: chair.manifest, nodes: chair.nodes }, pose, around);
  sits.set(key, s);
  while (sits.size > QUERIES.solve.cache_entries) sits.delete(sits.keys().next().value!);
  return s;
}
const stands = new Map<string, StandResult>();
/** A standing person of a state (its body) toward targets in its package frame (standing.ts): the server's solve, the same dof
 *  pose the page draws. Cached like `seated`. */
export function standing(asset: AssetInfo, p: PersonState, targets: StandTargets = {}): StandResult {
  const people = needPeople(asset), pkg = packageOf(people, p), values = controlValues(pkg, p.body);
  const key = JSON.stringify([asset.releaseDigest ?? asset.sha256, pkg.id, values, targets]);
  let s = stands.get(key);
  if (s) { stands.delete(key); stands.set(key, s); return s; }
  const body = bodyOf(pkg, values);
  s = new Stander(body.rest, pkg.manifest, body.measures).solve(targets);
  stands.set(key, s);
  while (stands.size > QUERIES.solve.cache_entries) stands.delete(stands.keys().next().value!);
  return s;
}
// ------------------------------------------------------------------------------------------- building a new state
type SetArgs = { preset?: string; sex?: "female" | "male"; style?: "dressed" | "clay"; tone?: string; glasses?: boolean; headset?: boolean; body?: Record<string, number> };
/** The person after a change of its look and body. A preset sets the sex too; a sex changed alone gives that sex's median body. */
export function applySet(people: People, cur: PersonState, a: SetArgs): PersonState {
  const p: PersonState = structuredClone(cur);
  if (a.style) p.style = a.style;
  if (a.tone) p.tone = a.tone;
  if (a.glasses !== undefined) p.glasses = a.glasses;
  if (a.headset !== undefined) p.headset = a.headset;
  if (a.preset !== undefined) {
    const named = PRESETS[a.preset] ?? Object.entries(PRESETS).find(([k]) => norm(k) === norm(a.preset!))?.[1];
    let sex = named?.sex ?? a.sex ?? p.sex, pkg = packageOf(people, { ...p, sex }), pr = presetOf(pkg, named?.preset ?? a.preset);
    if (!pr && !named && !a.sex) { const other = sex === "male" ? "female" : "male", pk2 = packageOf(people, { ...p, sex: other }), pr2 = presetOf(pk2, a.preset); if (pr2) { sex = other; pkg = pk2; pr = pr2; } }
    if (!pr) throw new Refusal("unknown_preset", `${JSON.stringify(a.preset)} is not a preset`, `"P5 woman", "P50 man", "P95 man", or one of the package's: ${(pkg.manifest.shape.presets ?? []).map((x: any) => `"${x.name}"`).slice(0, 14).join(", ")}`);
    if (named && a.sex && a.sex !== named.sex) throw new Refusal("invalid_args", `${a.preset} is a ${named.sex === "female" ? "woman" : "man"}; sex ${a.sex} contradicts it`, "leave sex out with a percentile preset");
    p.sex = sex; p.body = compactBody(pkg, pr.values); p.preset = named ? Object.keys(PRESETS).find((k) => PRESETS[k] === named)! : pr.name;
  } else if (a.sex && a.sex !== p.sex) {
    p.sex = a.sex; p.preset = null; p.body = compactBody(packageOf(people, p), {});
  }
  if (a.body) {
    const pkg = packageOf(people, p), C = pkg.manifest.shape.controls;
    for (const [k, v] of Object.entries(a.body)) {
      const c = C.find((x: any) => x.id === k);
      if (!c) throw new Refusal("unknown_control", `${k} is not a body control of this person`, `controls: stature (mm), mass (kg), ${C.filter((x: any) => x.id.startsWith("r_")).slice(0, 8).map((x: any) => x.id).join(", ")}, … (SD); person.set {"body": {"stature": 1700}}`);
      if (v < c.min || v > c.max) throw new Refusal("out_of_range", `${k} ${v} ${c.unit ?? ""} is outside its range, ${c.min} … ${c.max} ${c.unit ?? ""} (${p.sex === "female" ? "women" : "men"} of this package)`.replace(/ +\(/, " ("), "choose a value inside the range; stature is in millimetres (170 cm = 1700)");
    }
    p.body = compactBody(pkg, { ...controlValues(pkg, p.body), ...a.body }); p.preset = null;
  }
  return p;
}
/** "operating", "RELAXED_STAND" or the name of a pose of the package's library */
export function resolvePosture(people: People, p: PersonState, text: string): string {
  const w = norm(text);
  if (Object.hasOwn(POSTURE_WORDS, w)) return POSTURE_WORDS[w];
  if (text === RELAXED_STAND || text === OPERATING) return text;
  const poses: any[] = packageOf(people, p).manifest.poses ?? [];
  const hit = poses.find((x) => x.id === text || x.name === text) ?? poses.find((x) => norm(x.id ?? "") === w || norm(x.name ?? "") === w);
  if (!hit) throw new Refusal("unknown_posture", `${JSON.stringify(text)} is not a posture of this person`, `operating, relaxed stand, or a pose of the library: ${poses.filter((x) => /^[WE]\d/.test(x.id ?? "")).slice(0, 10).map((x) => x.id).join(", ")}, … (by id or name)`);
  return hit.name;
}
