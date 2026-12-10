// The viewing check (scene command assessment.check): reads the scene and answers; stores nothing, is never an edit.
//
// Without arguments: every occupied seat (a seat is its station's instance id) against its main display, the largest
// by area of its own station's S_ screens that live screen content offers ("own display"; the same rule,
// shared/room-content.ts screenWhy, which leaves out screens facing up; ties go by member id), and every S_ screen of
// every placed release of kind display ("group-view display"), for every built-in check whose target kind matches.
// The station's other screens are checked only when named as target; the reply says which were left out. Checks are the pages of wiki/85-standards/checks (drafts, accepted
// by nobody); eyes are shared/assess/people.ts; measures and words are shared/assess/measures.ts and checks.ts; every
// number of the method is a record of assets/manikin/params/runtime-assess.toml.
//
// Rules this file keeps (the build spec's section 2):
//   - the reply's text, its refusals and hints are made only of numbers, fixed phrases, check-page fields, the
//     catalogue's own screen names and handles made here ("seat 1", "display 2", "placed person 1", "desk 1": by kind,
//     in the scene's order). An id is chosen by a caller and a label is written by a person: an id appears only in
//     the data fields (`key`, `seats`, `releases`, an eye's id, the keys of `labels`, the values of `handles`), a
//     label only in `labels`;
//   - on the public site the caps are enforced before the first solve, by counting what the request plans: the
//     seats whose eyes are not yet solved for this scene. Other checks or another variant of a scene plan nothing;
//   - nothing is written anywhere: a result is remembered in memory only.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { viewingCommands } from "../shared/assessment-commands.ts";
import { checkBlock, chooseVariant, judge, summarise, validateCheck, type Check, type CheckVariant, type ChosenBy, type Judged, type TargetKind } from "../shared/assess/checks.ts";
import { dot, edgeAngles, measure, MEASURE_INFO, sub, wordOf, zone, type Band, type Limits, type Measured, type MeasureKind, type Target, type V3 } from "../shared/assess/measures.ts";
import { ASSESS, roundTo, type Sex } from "../shared/assess/params.ts";
import { sayShown as say, shownValue } from "../shared/assess/say.ts";
import { eyeAtHeight, eyeSlope, limitingHeight, NAMED_EYES, postured, POSTURES, shareBelow, type SolvedBody } from "../shared/assess/people.ts";
import type { Also, CheckInfo, CheckReply, CheckValue, EyeId, EyeRef, Finding, Limiting, LimitingSex, NotAssessed, SeatEyes } from "../shared/assess/reply.ts";
import { check as fits } from "../shared/schema.ts";
import type { PersonState } from "../shared/person-state.ts";
import { screenWhy, type SurfaceInfo } from "../shared/room-content.ts";
import { roomPoint, roomVector, seatedAt, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease } from "../shared/room.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { assessmentPin } from "./assessment.ts";
import { RoomError, type RoomWire } from "./room-model.ts";
import { deskOf, sitAround, type SitSource } from "../shared/room-sit.ts";

export const CHECKS_DIR = resolve(import.meta.dir, "../wiki/85-standards/checks");
/** One check page as a Check; throws an Error that says what is wrong with the page. */
export function parseCheckPage(markdown: string, id?: string): Check {
  let raw: unknown;
  try { raw = Bun.TOML.parse(checkBlock(markdown, id)); }
  catch (e) { throw new Error(e instanceof Error && e.message.startsWith("check ") ? e.message : "check " + (id ?? "page") + ": its block is not valid TOML"); }
  return validateCheck(raw, id);
}
/** The built-in checks: every page of the checks folder, in the order of their ids. A page named <id>.md holds check <id>. */
export function loadChecks(dir: string = CHECKS_DIR): Check[] {
  const unavailable = (what: string) => new RoomError("assessment_unavailable", what, "Restore the checks folder bundled with this installation.");
  let names: string[];
  try { names = readdirSync(dir).filter(f => f.endsWith(".md")).sort(); } catch { throw unavailable("The installed check pages could not be read."); }
  if (!names.length) throw unavailable("This installation has no check pages.");
  return names.map(name => {
    try { return parseCheckPage(readFileSync(join(dir, name), "utf8"), name.slice(0, -3)); }
    catch { throw unavailable("An installed check page is not a valid check."); }
  });
}
/** The check pages of one folder, read and validated once, and again only when a page's file has changed (its name,
 *  time or size: a local installation's pages can be edited while it runs). `fixed`: never looked at again (the public
 *  site's pages are part of its release). A folder that cannot be read is tried again at the next call. */
export function checkPages(dir: string = CHECKS_DIR, fixed = false): () => Check[] {
  let held: { stamp: string; checks: Check[] } | undefined;
  const stampOf = () => { try { return readdirSync(dir).filter(f => f.endsWith(".md")).sort().map(f => { const s = statSync(join(dir, f)); return f + " " + s.mtimeMs + " " + s.size; }).join("\n"); } catch { return ""; } };
  return () => {
    if (held && fixed) return held.checks;
    const stamp = stampOf();
    if (held?.stamp !== stamp) held = { stamp, checks: loadChecks(dir) };
    return held.checks;
  };
}

// ---------------------------------------------------------------------------------------------- fixed words
const SCHEMA = "synergon-check/1" as const;
/** The sitting eye height of the body model's shape measures. */
const EYE_MEASURE = "eyeheightsitting";
/** The two solved bodies of each sex the eye line goes through: the median, and the stature preset on the checked
 *  eye's side, whose eye is then moved to the percentile's height (people.ts). Names of the package's presets. */
const BODIES: Record<Sex, { median: object; near: object }> = {
  women: { median: { preset: "Median woman", sex: "female" }, near: { preset: "P5 woman" } },
  men: { median: { preset: "P50 man" }, near: { preset: "P95 man" } },
};
/** Seated solves one seat can need: two bodies for each named eye (the median and the one on its side) and the person
 *  as placed. The public allowance counts in these; a test holds the number to the named eyes and to what is solved. */
export const SOLVES_PER_SEAT = 5;
/** Which parameter records of an asset locate an end of a sight line: its seated eye, and each of its screens. The asset
 *  says so (located-by in its component.toml's [carried.synergon], RoomRelease.carried); class and range are read from the
 *  release's own records, never typed here. An asset or screen that names none states no range. */
const locatedBy = (release: RoomRelease) => release.carried?.["located-by"];
/** Every asset's table, as the inputs' fingerprint holds it: keyed by asset, each once. */
const locatedTables = (catalog: RoomCatalog) => Object.fromEntries(catalog.releases.flatMap(r => { const t = locatedBy(r); return t ? [[r.asset, t]] : []; }));
const MEASURE_WORDS: Record<MeasureKind, string> = {
  "elevation": "vertical viewing angle", "plan-angle": "horizontal viewing angle",
  "normal-angle": "viewing angle off the display's centre line, seen from above",
  "distance": "viewing distance", "distance-ratio": "viewing distance as a multiple of the display's larger dimension",
};
const SIGNED: MeasureKind[] = ["elevation", "plan-angle"];
const WHY = {
  standing: "the checks of this release are for seated viewers",
  seeOver: "not built in this release: what of a group-view display is hidden behind the viewer's own monitor",
  reach: "not built in this release",
  legibility: "not built in this release: character size, contrast and what the screens show",
  lean: "not modelled: a forward lean brings the eye nearer than the upright and relaxed eyes checked",
  adjust: "not built in this release: every finding is for the seat and the monitor as set",
  desk: "a desk has a seated viewer only when an occupied chair stands at it",
  posture: "its posture is not the operating posture; a seated eye is solved for that posture only",
  noPeople: "this installation has no person packages for the station's release",
  deskOthers: "name one as target to check it as a display",
  noScreen: "the display has no screen surface in its model",
  panels: "not displays read from the seat by default (name one as target to check it as a display)",
  others: "name one as target to check it as a display",
  solve: "the seated eye could not be solved",
};
const R = ASSESS.rounding;
const mm = (metres: number) => roundTo(metres * 1000, R.length);
const point = (p: V3): V3 => [roundTo(p[0], R.coordinate), roundTo(p[1], R.coordinate), roundTo(p[2], R.coordinate)];
/** A band's ends as the check page writes them: -40° to 0°, at least 500 mm, at most 30°. */
function sayBand(unit: Finding["unit"], b: Band): string {
  const end = (x: number) => unit === "deg" ? String(x + 0) + "°" : unit === "m" ? mm(x) + " mm" : String(x) + " ×", tail = unit === "ratio" ? " the display's larger dimension" : "";
  if (b.min !== undefined && b.max !== undefined) return end(b.min) + " to " + end(b.max) + tail;
  return b.min !== undefined ? "at least " + end(b.min) + tail : "at most " + end(b.max!) + tail;
}
/** The names the sentences use for the things of a scene, made here by kind and the scene's order; `used` is the
 *  reply's `handles`: every handle a sentence used, with the id it stands for. */
interface Handles { seat(id: string): string; display(id: string): string; desk(id: string): string; person(id: string): string; used: Record<string, string> }
function handlesOf(scene: SceneView, catalog: RoomCatalog): Handles {
  const used: Record<string, string> = {};
  const numbered = (word: string, ids: string[]) => (id: string) => { const handle = word + " " + (ids.indexOf(id) + 1); used[handle] = id; return handle; };
  const instances = (keep: (r: RoomRelease) => unknown) => scene.assets.filter(i => { const r = releaseOf(catalog, i); return !!r && !!keep(r); }).map(i => i.id);
  return { used, seat: numbered("seat", instances(r => r.seat)), display: numbered("display", instances(r => r.kind === "display")), desk: numbered("desk", instances(r => r.kind === "desk")),
    person: numbered("placed person", scene.people.filter(p => p.seat !== undefined).map(p => p.id)) };
}
const PLACED = "placed:";
const sayEye = (h: Handles, r: EyeRef) => r.posture === "as placed" ? h.person(r.eye.slice(PLACED.length)) : r.eye + " " + r.posture;
/** A screen by its instance's handle and the catalogue's own name of the screen: seat 1/S_mon_screen. */
const sayPair = (h: Handles, p: Pair) => (p.kind !== "own display" ? h.display(p.instance.id) : p.release.seat ? h.seat(p.instance.id) : h.desk(p.instance.id)) + "/" + p.member;
const percent = (share: number) => Math.round(share * 100) + " %";
const plural = (n: number, one: string, many: string) => n + " " + (n === 1 ? one : many);

// ---------------------------------------------------------------------------------------------- the world
/** A seat: a station (its own screens are its own displays), or a plain chair a person can be seated in. A chair's
 *  own displays are the screens of the desk it stands at (`desk`, shared/room-sit.ts deskOf), since they are the own
 *  screens of whoever sits there; `people` is the release whose person packages solve the eyes (the station's own; for a
 *  chair its person's, else the scene's or the library's first). */
interface Seat { instance: RoomInstance; release: RoomRelease; person: RoomPerson | undefined; people: string | undefined; desk?: RoomInstance }
const sitSource = (catalog: RoomCatalog): SitSource => ({ asset: i => catalog.asset?.(i) });
interface Pair { key: string; kind: TargetKind; instance: RoomInstance; release: RoomRelease; member: string; target: Target;
  /** main: the seat's main display, or a placed display: paired by default. other: another offered screen of the
   *  station; panel: an own screen the live-content rule does not offer (it faces up). Both only when named as target. */
  choice: "main" | "other" | "panel" }
interface Eye { ref: EyeRef; at: V3; mm: number | null }
interface SeatSolve { eyes: Eye[]; lines: Partial<Record<Sex, { body: SolvedBody; slope: number }>>;
  /** what could not be solved at this seat, in the sentences' words */
  missing: NotAssessed[] }
type Args = { viewer?: string; target?: string; checks?: string[]; variant?: string | Record<string, string> };

const fold = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ").trim();
/** An exact id, else the items whose label or id reads the same when folded. */
function named<T extends { id: string; label: string }>(items: T[], name: string): T[] {
  const exact = items.find(i => i.id === name);
  if (exact) return [exact];
  const q = fold(name);
  return items.filter(i => fold(i.label) === q || fold(i.id) === q);
}
const releaseOf = (catalog: RoomCatalog, i: RoomInstance) => catalog.releases.find(r => r.id === i.release);
const refuse = (code: string, message: string, hint: string, candidates?: unknown[]) => new RoomError(code, message, hint, candidates);

function seatsOf(scene: SceneView, catalog: RoomCatalog): Seat[] {
  const first = scene.assets.map(i => releaseOf(catalog, i)).find(r => r?.people)?.id ?? catalog.releases.find(r => r.people && !r.retained)?.id;
  return scene.assets.flatMap((instance): Seat[] => {
    const release = releaseOf(catalog, instance), person = seatedAt(scene, instance.id);
    if (!release?.seat) return [];
    if (release.people) return [{ instance, release, person, people: release.id }];
    const desk = catalog.asset ? deskOf(scene.assets, sitSource(catalog), instance) : undefined;
    return [{ instance, release, person, people: person?.sit?.release ?? first, ...(desk ? { desk } : {}) }];
  });
}
function chosenSeats(scene: SceneView, all: Seat[], viewer: string | undefined): Seat[] {
  if (viewer === undefined) return all.filter(s => s.person);
  const stations = named(all.map(s => ({ id: s.instance.id, label: s.instance.label, seat: s })), viewer);
  const people = named(scene.people.filter(p => p.seat !== undefined).map(p => ({ id: p.id, label: p.label, seat: all.find(s => s.instance.id === p.seat) })), viewer);
  const found = [...new Set([...stations, ...people].flatMap(x => x.seat ? [x.seat] : []))];
  if (found.length === 1) return found;
  const ids = (list: Seat[]) => list.map(s => ({ id: s.instance.id }));
  if (found.length > 1) throw refuse("ambiguous", "More than one seat matches the viewer.", "Name the station by its instance id.", ids(found));
  throw refuse("unknown_viewer", "No station with a seat and no seated person matches the viewer.", "Use discover for the scene's instance ids, or state for its people.", ids(all));
}

/** A screen as a target: its point is the posed S_ frame origin, never the middle of its mesh box (on a curved screen
 *  the box's middle is in front of the glass); size, flatness and facing from the catalogue's surfaces. */
export function screenTarget(catalog: RoomCatalog, instance: RoomInstance, surface: SurfaceInfo): Target {
  const at = roomPoint(instance, catalog.point(instance, surface.screen)), axes = catalog.axes?.(instance, surface.screen);
  const normal: V3 = axes ? [-axes[0][0], -axes[0][1], -axes[0][2]] : surface.facing, h = Math.hypot(normal[0], normal[1]);
  // without the member's axes: a sheet with its width horizontal
  const across: V3 | undefined = axes ? axes[1] : h > 1e-9 ? [normal[1] / h, -normal[0] / h, 0] : undefined;
  const up: V3 | undefined = axes ? axes[2] : across ? [across[1] * normal[2] - across[2] * normal[1], across[2] * normal[0] - across[0] * normal[2], across[0] * normal[1] - across[1] * normal[0]] : undefined;
  // a curved screen's side edges come toward the viewer by twice the box middle's offset from the glass
  const bow = surface.flat ? 0 : Math.max(0, 2 * dot(sub(roomPoint(instance, surface.centre), at), normal));
  return { point: at, normal, ...(across ? { across } : {}), ...(up ? { up } : {}), size: surface.size, bow, flat: surface.flat };
}
function pairsOf(scene: SceneView, catalog: RoomCatalog, h: Handles, seat: Seat, missing: NotAssessed[]): Pair[] {
  const screens = (instance: RoomInstance, release: RoomRelease, kind: TargetKind): Pair[] => {
    const area = (s: SurfaceInfo) => s.size[0] * s.size[1];
    const list = (catalog.surfaces?.(instance) ?? []).slice().sort((a, b) => area(b) - area(a) || (a.screen < b.screen ? -1 : 1));
    if (!list.length && kind === "group-view display" && !missing.some(m => m.what === h.display(instance.id))) missing.push({ what: h.display(instance.id), why: WHY.noScreen });
    // the list is by area, largest first, then by member id: the first screen the content rule offers is the main display
    const main = kind === "own display" ? list.find(s => screenWhy(s) === null) : undefined;
    return list.map(s => ({ key: instance.id + "/" + s.screen, kind, instance, release, member: s.screen, target: screenTarget(catalog, instance, s),
      choice: kind !== "own display" || s === main ? "main" : screenWhy(s) === null ? "other" : "panel" }));
  };
  const displays = scene.assets.flatMap(i => { const r = releaseOf(catalog, i); return r?.kind === "display" ? screens(i, r, "group-view display") : []; });
  // a station's own screens; a chair's: the screens of the desk it stands at
  const deskRelease = seat.desk && releaseOf(catalog, seat.desk);
  const own = seat.release.people ? screens(seat.instance, seat.release, "own display") : seat.desk && deskRelease ? screens(seat.desk, deskRelease, "own display") : [];
  return [...own, ...displays];
}
/** The pairs a target argument keeps: an instance, or instance/screen. */
function chosenPairs(scene: SceneView, catalog: RoomCatalog, perSeat: Pair[][], target: string): Pair[][] {
  // the whole of it as an instance (a label may hold a slash); else instance/screen, split at the last slash
  const whole = named(scene.assets, target), slash = whole.length ? -1 : target.lastIndexOf("/");
  const memberName = slash < 0 ? undefined : target.slice(slash + 1), instances = slash < 0 ? whole : named(scene.assets, target.slice(0, slash));
  if (instances.length > 1) throw refuse("ambiguous", "More than one instance matches the target.", "Name the instance by its id.", instances.map(i => ({ id: i.id })));
  if (!instances.length) throw refuse("unknown_target", "No instance matches the target.", "Use discover for the scene's instance ids. A target is an instance, or instance/S_ screen id.");
  const instance = instances[0]!;
  let member: string | undefined;
  if (memberName !== undefined) {
    const release = releaseOf(catalog, instance), screens = (catalog.surfaces?.(instance) ?? []).map(s => ({ id: s.screen, label: release?.members.find(m => m.id === s.screen)?.label ?? s.label }));
    const q = fold(memberName), hits = named(screens, memberName), loose = hits.length ? hits : screens.filter(s => fold(s.label).includes(q) || fold(s.id).includes(q));
    if (loose.length > 1) throw refuse("ambiguous", "More than one screen of that instance matches the target.", "Name the screen by its S_ id.", loose.map(s => ({ id: instance.id + "/" + s.id })));
    if (!loose.length) throw refuse("unknown_target", "No screen of that instance matches the target.", "Use discover with instance for its S_ screen ids.", screens.map(s => ({ id: instance.id + "/" + s.id })));
    member = loose[0]!.id;
  }
  // a screen named itself is checked whatever it is; an instance named alone keeps the default choice of its screens
  const kept = perSeat.map(pairs => pairs.filter(p => p.instance.id === instance.id && (member === undefined ? p.choice === "main" : p.member === member)));
  if (!kept.some(p => p.length)) throw refuse("not_applicable", "No built-in check applies to that target from the chosen seats.", "Targets are the screens of a seat's own station and the screens of placed displays.");
  return kept;
}

/** The checked eyes of one seat: the named eyes upright and relaxed, and the person as placed. */
function solveSeat(scene: SceneView, catalog: RoomCatalog, h: Handles, seat: Seat): SeatSolve {
  const { instance, person } = seat, missing: NotAssessed[] = [], out: SeatSolve = { eyes: [], lines: {}, missing };
  const chair = !seat.release.people, packages = { release: seat.people ?? "" };
  // a station: the operating solve on its own seat; a chair: the chair binding with the scene around it resolved
  // (the person as placed looks where it is told to; the named eyes look level, straight ahead, so that a nod toward a
  // screen below is not counted into the upright and relaxed eyes)
  const around = chair && catalog.asset ? sitAround(scene.assets, sitSource(catalog), instance, person?.sit?.aims) : {};
  const level = chair && catalog.asset ? (() => { const a = sitAround(scene.assets, sitSource(catalog), instance); return a.desk ? { ...a, desk: { ...a.desk, screens: [] } } : a; })() : {};
  const eyeOf = (state: PersonState, placed = false): V3 => roomPoint(instance, chair ? catalog.chairEye!(instance, packages.release, state, placed ? around : level) : catalog.eye!(instance, state));
  if (!seat.people || (chair ? !catalog.chairEye : !catalog.eye) || !catalog.configureOperator || !catalog.defaultPerson || !catalog.bodyMeasure) { missing.push({ what: h.seat(instance.id), why: WHY.noPeople }); return out; }
  try {
    const base = catalog.defaultPerson(packages);
    for (const which of NAMED_EYES) {
      const solved = (patch: object): SolvedBody => {
        const state = catalog.configureOperator!(packages, base, patch), height = catalog.bodyMeasure!(packages, state, EYE_MEASURE);
        if (height === undefined) throw new Error("no sitting eye height");
        return { mm: height, eye: eyeOf(state) };
      };
      const median = solved(BODIES[which.sex].median), near = solved(BODIES[which.sex].near), slope = eyeSlope(median, near);
      out.lines[which.sex] = { body: near, slope };
      const upright = eyeAtHeight(near, slope, which.mm);
      for (const posture of POSTURES) out.eyes.push({ ref: { eye: which.id, posture }, at: postured(upright, posture), mm: which.mm });
    }
  } catch { out.eyes = []; out.lines = {}; missing.push({ what: h.seat(instance.id), why: WHY.solve }); }
  if (person) {
    const id: EyeId = `${PLACED}${person.id}`, who = h.person(person.id);
    if (!chair && person.state.posture !== "operating") missing.push({ what: who, why: WHY.posture });
    else try { out.eyes.push({ ref: { eye: id, posture: "as placed" }, at: eyeOf(person.state, true), mm: catalog.bodyMeasure(seat.people ? { release: seat.people } : instance, person.state, EYE_MEASURE) ?? null }); }
    catch { missing.push({ what: who, why: WHY.solve }); }
  }
  return out;
}

/** What the words of a pair rest on: the records that locate both ends, when the asset states ranges for them. */
function restsOn(catalog: RoomCatalog, seat: Seat, pair: Pair): Finding["rests"] {
  if (pair.instance.id !== seat.instance.id) return { basis: "layout values", records: [], rangeMm: null };
  const table = locatedBy(seat.release), keys = table?.eye && table[pair.member] ? [...table[pair.member]!, ...table.eye] : null;
  const records = (keys ?? []).map(key => {
    const p = catalog.parameter?.(seat.instance, key);
    return p && p.unit === "m" && p.range !== null && p.range > 0 && p.class !== "invented" ? { asset: seat.release.asset, key, class: p.class, rangeMm: p.range * 1000 } : null;
  });
  if (!keys || records.some(r => !r)) return { basis: "no stated range", records: [], rangeMm: null };
  const stated = records as NonNullable<typeof records[number]>[];
  return { basis: "records", records: stated, rangeMm: Math.hypot(...stated.map(r => r.rangeMm)) };
}

// ---------------------------------------------------------------------------------------------- one finding
interface Made { finding: Finding; block: string[]; rank: number; worst: number;
  /** the target as the sentences name it */
  target: string }
function makeFinding(catalog: RoomCatalog, h: Handles, check: Check, chosen: { variant: CheckVariant; chosenBy: ChosenBy }, seat: Seat, solve: SeatSolve, pair: Pair): Made | string {
  const kind = check.measure, info = MEASURE_INFO[kind], unit = unitOf(kind), signed = SIGNED.includes(kind);
  const axis = roomVector(seat.instance.yaw, [1, 0, 0]);
  const measured: Measured[] = [];
  for (const eye of solve.eyes) { const m = measure(kind, { eye: eye.at, target: pair.target, axis }); if (typeof m === "string") return m; measured.push(m); }
  if (!measured.length) return "no eye could be solved at this seat";
  const rests = restsOn(catalog, seat, pair), range = rests.rangeMm === null ? null : rests.rangeMm / 1000;
  const far = range === null ? ASSESS.far_inside.without_range / 1000 : range * ASSESS.far_inside.range_multiple;
  const judged = (limits: Limits) => measured.map(m => judge(kind, limits, m, range));
  const limits = chosen.variant.limits, values = judged(limits), summary = summarise(values, limits, range, far);
  const refs = (index: number[]) => index.map(n => solve.eyes[n]!.ref);

  const also = (eye: Eye, m: Measured): Also | undefined => {
    if (kind === "elevation") return { eyeAboveTargetMm: mm(eye.at[2] - pair.target.point[2]) };
    if (kind === "plan-angle") { const e = edgeAngles({ eye: eye.at, target: pair.target, axis }); return e ? { edgesDeg: [roundTo(e[0], R.angle), roundTo(e[1], R.angle)] } : undefined; }
    if (kind === "normal-angle") { const e = measure("elevation", { eye: eye.at, target: pair.target }); return typeof e === "string" ? undefined : { elevationDeg: roundTo(e.value, R.angle) }; }
    return kind === "distance-ratio" ? { distanceMm: mm(m.value * m.scale) } : undefined;
  };
  const checkValues: CheckValue[] = values.map((j: Judged, n): CheckValue => {
    const eye = solve.eyes[n]!, m = j.measured, extra = also(eye, m);
    return { ...eye.ref, value: shownValue(unit, m.value, limits, j.nominal), word: j.word, nominal: j.nominal, flipMm: j.flip === null ? null : mm(j.flip), flipTo: j.flipTo,
      marginMm: j.margin === null ? null : mm(j.margin), at: point(m.witness[0]), to: point(m.witness[1]), inPlane: [roundTo(m.at[0], R.coordinate), roundTo(m.at[1], R.coordinate)], ...(extra ? { also: extra } : {}) };
  });

  // the sitting eye height at which each limit is crossed, as set, and who is beyond it: for a vertical angle only,
  // which falls as the eye rises, so a limit is crossed once. A distance is shortest where the eye is level with the
  // target and can cross a limit twice; an angle seen from above does not change with eye height. Nothing is said of those.
  const limiting: Limiting[] = [];
  if (kind === "elevation") for (const [end, bound] of [["max", limits.limit.max], ["min", limits.limit.min]] as const) if (bound !== undefined) for (const posture of POSTURES) {
    const per = (sex: Sex): LimitingSex | null => {
      const line = solve.lines[sex];
      if (!line) return null;
      const at = (height: number) => { const m = measure(kind, { eye: postured(eyeAtHeight(line.body, line.slope, height), posture), target: pair.target, axis }); return typeof m === "string" ? NaN : m.value; };
      const height = limitingHeight(sex, h => at(h) - bound);
      if (height === null) return null;
      const below = wordOf(at(height - 1), limits) === "outside", share = shareBelow(sex, height);
      return { mm: roundTo(height, R.length), outside: below ? "below" : "above", share: roundTo(below ? share : 1 - share, R.share) };
    };
    const women = per("women"), men = per("men");
    if (women || men) limiting.push({ posture, end, bound, women, men });
  }

  const others = check.variants.filter(v => v !== chosen.variant).map(v => {
    const s = summarise(judged(v.limits), v.limits, range, far);
    return { name: v.name, limit: v.limits.limit, word: s.word, outside: refs(s.outside), worstMarginMm: s.worstMargin === null ? null : mm(s.worstMargin) };
  });
  const first = measured[0]!, role = pair.kind !== "own display" ? undefined : pair.choice === "main" ? "main display" as const : "named screen" as const;
  const atDesk = pair.kind === "own display" && pair.instance.id !== seat.instance.id;      // a chair's own display: a screen of the desk it stands at
  const direction: V3 | null = kind === "elevation" ? [-first.reference[0], -first.reference[1], 0] : kind === "plan-angle" ? axis : kind === "normal-angle" ? first.reference : null;
  const source = check.edition.replace(/\s*\(\d{4}\)$/, "") + " guideline " + check.clause + " (\"" + check.strength + "\"): review guidance, not a requirement";
  const finding: Finding = {
    key: { check: check.id, subject: { eye: seat.instance.id, target: pair.key } },
    word: summary.word, far: summary.far, outside: refs(summary.outside), tooClose: refs(summary.tooClose),
    preferredBy: summary.preferred ? { met: refs(summary.preferred), tooClose: refs(summary.preferredClose ?? []) } : null,
    variant: { name: chosen.variant.name, chosenBy: chosen.chosenBy, others: others.map(({ name, word, outside, worstMarginMm }) => ({ name, word, outside, worstMarginMm })) },
    measure: kind, unit, limit: limits.limit, ...(limits.preferred ? { preferred: limits.preferred } : {}),
    reference: { from: kind === "normal-angle" ? "target" : "eye", direction: direction ? point(direction) : null },
    target: { kind: pair.kind, point: point(pair.target.point), sizeMm: pair.target.size ? [mm(pair.target.size[0]), mm(pair.target.size[1])] : null, flat: pair.target.flat !== false },
    use: { target: check.target, ...(role ? { role } : {}), ...(check.condition ? { condition: check.condition } : {}), source: "assumed by the assessor" },
    rests: { ...rests, records: rests.records.map(r => ({ ...r, rangeMm: mm(r.rangeMm / 1000) })), rangeMm: rests.rangeMm === null ? null : mm(rests.rangeMm / 1000) },
    limiting, values: checkValues,
    figure: { plane: info.plane, apex: point(first.apex), reference: point(first.reference), zone: zone(kind, limits, first.scale) },
    lines: [0, 0],
  };

  // ---- the finding's lines: handles, the fixed draft phrase, then worst first
  const target = sayPair(h, pair), v = (n: number) => sayEye(h, checkValues[n]!) + " (" + say(unit, checkValues[n]!.value, signed) + ")";
  const list = (index: number[]) => index.map(v).join(", ");
  const all = checkValues.map((_, n) => n), rest = all.filter(n => !summary.outside.includes(n) && !summary.tooClose.includes(n));
  const block: string[] = [];
  block.push(h.seat(seat.instance.id) + " → " + target + " · " + MEASURE_WORDS[kind] + " · draft check, not accepted by a person: " + check.id + " (" + source + "; read in " + check.edition_read + (check.criterion ? "; " + check.criterion : "") + ").");
  const parts: string[] = [];
  if (summary.outside.length) parts.push("outside in the model for " + list(summary.outside));
  if (summary.tooClose.length) parts.push("too close to call in this model for " + list(summary.tooClose));
  if (!parts.length) parts.push("no checked eye outside, in the model: " + list(all));
  else if (rest.length) parts.push("inside the limit for " + list(rest));
  let second = "As set: " + parts.join("; ") + ".";
  if (summary.preferred) {
    const met = summary.preferred, close = summary.preferredClose ?? [];
    second += " Preferred band met by " + (met.length === all.length ? "every checked eye" : met.length ? list(met) : "nobody") + (close.length ? "; too close to call between inside and preferred for " + list(close) : "") + ".";
  }
  block.push(second);
  block.push("Limit: " + sayBand(unit, limits.limit) + (limits.preferred ? "; preferred " + sayBand(unit, limits.preferred) : "") + ". Measured from: " + check.reference + ", to the " + check.target_point + ". Numbers from: " + check.numbers_from + ".");
  const nearest = all.filter(n => checkValues[n]!.flipMm !== null).sort((a, b) => checkValues[a]!.flipMm! - checkValues[b]!.flipMm!)[0];
  const restsText = rests.basis === "records" ? rests.records.map(r => r.asset + " " + r.key + " ±" + mm(r.rangeMm / 1000) + " mm (" + r.class + ")").join(", ") + "; together ±" + mm(rests.rangeMm! / 1000) + " mm, the model range"
    : rests.basis === "layout values" ? "where the seat and the display stand in the room, and the display's size and height, which are layout values in this scene: no model range, so each word stands as computed"
    : "positions for which this asset states no range: no model range, so each word stands as computed";
  block.push((nearest === undefined ? "" : "Nearest change of word: " + sayEye(h, checkValues[nearest]!) + ", " + checkValues[nearest]!.flipMm + " mm (" + info.flip + "). ") + "Rests on: " + restsText + ".");
  for (const end of ["max", "min"] as const) {
    const rows = limiting.filter(l => l.end === end);
    if (!rows.length) continue;
    const one = (l: Limiting) => {
      const side = (l.women ?? l.men)!.outside, same = l.women && l.men && l.women.mm === l.men.mm && l.women.outside === l.men.outside;
      if (same) return l.posture + " " + l.women!.mm + " mm (" + side + " it: " + percent(l.women!.share) + " of the surveyed women, " + percent(l.men!.share) + " of the men)";
      return l.posture + " " + [l.women && l.women.mm + " mm for a woman's eye (" + l.women.outside + " it: " + percent(l.women.share) + " of the surveyed women)", l.men && l.men.mm + " mm for a man's eye (" + l.men.outside + " it: " + percent(l.men.share) + " of the surveyed men)"].filter(Boolean).join(", ");
    };
    // a limit nobody surveyed is near (every share rounds to nothing) stays in the data only
    if (rows.every(l => [l.women, l.men].every(x => !x || x.share < R.share / 2))) continue;
    block.push("Limiting sitting eye height at the " + sayBand(unit, { [end]: rows[0]!.bound }).replace(/^at (least|most) /, "") + " limit: " + rows.map(one).join("; ") + ".");
  }
  if (chosen.chosenBy !== "only variant") {
    const how = chosen.chosenBy === "default rule" ? "chosen by default rule, not by a person" : "chosen by the caller's argument";
    const other = others.map(o => "As \"" + o.name + "\" (" + sayBand(unit, o.limit) + "): " + (o.word === "outside" ? "outside in the model for " + o.outside.length + " of " + all.length + " checked eyes" + (o.worstMarginMm === null ? "" : ", by up to " + Math.abs(o.worstMarginMm) + " mm")
      : o.word === "too close to call" ? "too close to call in this model" : "no checked eye outside, in the model") + ".");
    block.push("Variant \"" + chosen.variant.name + "\" (" + chosen.variant.when + "), " + how + ". " + other.join(" "));
  }
  block.push("Use: " + (role === "main display" ? (atDesk ? "this seat's main display (the largest screen of the desk the chair stands at)" : "this seat's main display (the station's largest screen)") : role ? (atDesk ? "a screen of the desk this seat's chair stands at, named as target and taken as a display read from the seat" : "a screen of this seat's station, named as target and taken as a display read from the seat") : "a group-view display for this seat") + (check.condition ? "; condition \"" + check.condition + "\"" : "") + ": assumed by the assessor.");
  const extras = checkValues.map(c => c.also);
  if (kind === "plan-angle" && extras[0]?.edgesDeg) block.push("Also, without a limit: the screen's side edges are at " + say("deg", extras[0].edgesDeg[0], true) + " and " + say("deg", extras[0].edgesDeg[1], true) + " for " + sayEye(h, checkValues[0]!) + ".");
  if (kind === "normal-angle" && extras.every(e => e?.elevationDeg !== undefined)) {
    const up = extras.map(e => e!.elevationDeg!);
    block.push("Also, without a limit: the display centre is " + say("deg", Math.min(...up)) + " to " + say("deg", Math.max(...up)) + " above the eye's horizontal.");
  }
  if (kind === "distance-ratio" && extras.every(e => e?.distanceMm !== undefined)) block.push("Also: " + Math.min(...extras.map(e => e!.distanceMm!)) + " mm to " + Math.max(...extras.map(e => e!.distanceMm!)) + " mm to the nearest point of the active area; larger dimension " + mm(first.scale) + " mm.");
  const rank = summary.far ? 3 : summary.word === "outside" ? 0 : summary.word === "too close to call" ? 1 : 2;
  // ordered by the margin as shown (whole millimetres), so that two seats alike to the last digit keep the scene's order
  return { finding, block, rank, target, worst: summary.worstMargin === null ? Infinity : mm(summary.worstMargin) };
}

// ---------------------------------------------------------------------------------------------- the reply
type Core = Omit<CheckReply, "labels" | "sceneVersion" | "text"> & { lines: string[] };
function method(): string {
  const w = ASSESS.population.women, m = ASSESS.population.men, b = ASSESS.body_model;
  return "Method: the model as drawn, with each seat and monitor as set; nothing verified on site. Eyes: women-p5 and men-p95 are eyes at the 5th percentile of women's and the 95th percentile of men's sitting eye height ("
    + w.p5 + " mm and " + m.p95 + " mm) in ANSUR II, a 2012 survey of US Army personnel, not your staff. Each is a solved body of the body model fitted to that survey with its eye moved straight up or down to that height (the body model reads "
    + Math.round(b.women.mean - w.mean) + " mm and " + Math.round(b.men.mean - m.mean) + " mm higher than the survey on this measure). A placed person is a person seated in the scene, as placed. Seats, displays, desks and placed people are named by number in the scene's order; handles gives the id of each. Postures: upright is the erect sitting eye height less the seat cushion's allowance, on the reclined backrest (an upper bound on eye height); relaxed is the eye "
    + ASSESS.posture.relaxed_drop + " mm lower (an allowance, not a posture; Synergon's, not the guideline's). Positions taken from photographs or assumed are estimates: each finding names the records it rests on and their ranges. Shares are of the surveyed women and men, by formula from the survey's mean and spread.";
}

const unitOf = (kind: MeasureKind): Finding["unit"] => kind === "distance-ratio" ? "ratio" : MEASURE_INFO[kind].unit;
function checkInfo(c: Check): CheckInfo {
  return { id: c.id, title: c.title, clause: c.clause, edition: c.edition, editionRead: c.edition_read, source: c.source, strength: c.strength, state: "draft", accepted: false,
    numbersFrom: c.numbers_from, ...(c.criterion ? { criterion: c.criterion } : {}), upstream: c.upstream, target: c.target, measure: c.measure, unit: unitOf(c.measure),
    reference: c.reference, targetPoint: c.target_point, postureFrom: c.posture_from, ...(c.condition ? { condition: c.condition } : {}), flipAlong: MEASURE_INFO[c.measure].flip,
    variants: c.variants.map(v => ({ name: v.name, when: v.when, limit: v.limits.limit, ...(v.limits.preferred ? { preferred: v.limits.preferred } : {}) })), page: "85-standards/checks/" + c.id + ".md" };
}

interface Plan { handles: Handles; solve: (seat: Seat) => SeatSolve; seats: Seat[]; pairs: Pair[][]; checks: Check[]; variant: (c: Check) => string | undefined; seatCount: number; missing: NotAssessed[] }
function compute(scene: SceneView, catalog: RoomCatalog, plan: Plan, fingerprint: string): Core {
  const missing = plan.missing, h = plan.handles, made: Made[] = [], seats: SeatEyes[] = [];
  plan.seats.forEach((seat, n) => {
    const solve = plan.solve(seat);
    missing.push(...solve.missing);
    seats.push({ seat: seat.instance.id, person: seat.person?.id ?? null, eyes: solve.eyes.map(e => ({ ...e.ref, at: point(e.at), sittingEyeHeightMm: e.mm === null ? null : roundTo(e.mm, R.length) })) });
    if (!solve.eyes.length) return;
    for (const pair of plan.pairs[n]!) for (const check of plan.checks) {
      if (check.target !== pair.kind) continue;
      const chosen = chooseVariant(check, plan.seatCount, plan.variant(check))!;
      const result = makeFinding(catalog, h, check, chosen, seat, solve, pair);
      if (typeof result === "string") missing.push({ what: h.seat(seat.instance.id) + " → " + sayPair(h, pair) + " · " + check.id, why: "could not be measured: " + result });
      else made.push(result);
    }
  });
  // worst first: outside, too close to call, no checked eye outside, far inside; within a word the smallest margin first
  const order = made.map((m, n) => ({ m, n })).sort((a, b) => a.m.rank - b.m.rank || a.m.worst - b.m.worst || a.n - b.n).map(x => x.m);
  const lines: string[] = [];
  for (const m of order.filter(m => m.rank < 3)) { m.finding.lines = [lines.length, m.block.length]; lines.push(...m.block); }
  for (const seat of plan.seats) {
    const far = order.filter(m => m.rank === 3 && m.finding.key.subject.eye === seat.instance.id);
    if (!far.length) continue;
    for (const m of far) m.finding.lines = [lines.length, 1];
    lines.push(h.seat(seat.instance.id) + ": " + plural(far.length, "draft check, not accepted by a person, far inside its limits", "draft checks, not accepted by a person, far inside their limits") + " (every checked eye further from the nearest limit than " + ASSESS.far_inside.range_multiple + " times the model range, or " + ASSESS.far_inside.without_range + " mm where the model states none): "
      + far.map(m => m.target + " " + m.finding.key.check).join("; ") + "."
      // a condition only a person can answer is said here too, once
      + [...new Set(far.flatMap(m => m.finding.use.condition ? [m.finding.use.condition] : []))].map(c => " Condition \"" + c + "\": assumed by the assessor.").join(""));
  }
  const count = (rank: number) => order.filter(m => m.rank === rank).length;
  const counts = { findings: order.length, outside: count(0), tooClose: count(1), noneOutside: count(2) + count(3), farInside: count(3), seats: plan.seats.length, draftChecks: plan.checks.length, acceptedChecks: 0 as const };
  if (!order.length) lines.push("Nothing checked: " + (plan.seats.length ? "no check could be applied to the chosen seats and targets" : "no seated person in this scene") + ".");
  else lines.push("In all: " + plural(counts.findings, "finding", "findings") + " at " + plural(counts.seats, "seat", "seats") + ": " + counts.outside + " outside in the model, " + counts.tooClose + " too close to call in this model, " + counts.noneOutside + " with no checked eye outside (" + counts.farInside + " of them far inside their limits). "
    + plural(counts.draftChecks, "draft check", "draft checks") + ", none accepted by a person.");
  // what this release does not look at, and what it could not
  // a desk has a seated viewer when an occupied chair stands at it
  const viewed = new Set(seatsOf(scene, catalog).flatMap(s => s.person && s.desk ? [s.desk.id] : []));
  const standing = scene.people.filter(p => p.stand !== undefined).length, desks = scene.assets.filter(i => releaseOf(catalog, i)?.kind === "desk" && !viewed.has(i.id)).map(i => h.desk(i.id));
  const notAssessed: NotAssessed[] = [
    { what: "Standing viewers" + (standing ? " (" + standing + " in this scene)" : ""), why: WHY.standing },
    { what: "See-over", why: WHY.seeOver }, { what: "Reach to controls", why: WHY.reach }, { what: "Legibility", why: WHY.legibility },
    { what: "Forward lean", why: WHY.lean }, { what: "Seat and monitor moved through their ranges", why: WHY.adjust },
    ...(desks.length ? [{ what: "Desks without a seat: " + desks.join(", "), why: WHY.desk }] : []), ...missing,
  ];
  const text = method();
  lines.push(text, "Not assessed: " + notAssessed.map(n => n.what + " (" + n.why + ")").join("; ") + ".");
  const findings = order.map(m => m.finding), used = plan.checks.filter(c => findings.some(f => f.key.check === c.id));
  const releases: Record<string, string> = {};
  for (const i of scene.assets) if (findings.some(f => f.key.subject.eye === i.id || f.key.subject.target.startsWith(i.id + "/"))) releases[i.id] = i.release;
  // the handles the sentences used, and those of every seat and seated person in `seats`, in their own order
  for (const seat of plan.seats) { h.seat(seat.instance.id); if (seat.person) h.person(seat.person.id); }
  const handles = Object.fromEntries(Object.entries(h.used).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
  return { schema: SCHEMA, findings, checks: Object.fromEntries(used.map(c => [c.id, checkInfo(c)])), releases, counts, notAssessed, method: text, seats, fingerprint, handles, lines };
}

/** The scene as far as a result depends on it: no names, no version, nothing of the other layers. */
const content = (scene: SceneView) => ({
  room: scene.room, assets: scene.assets.map(({ id, release, x, y, yaw, pose }) => ({ id, release, x, y, yaw, pose })),
  people: scene.people.map(({ id, seat, sit, stand, state }) => ({ id, seat, ...(sit ? { sit } : {}), stand, state })),
});
/** A name written by a person, as data: control characters, line separators and invisible direction marks removed
 *  (the same set server/names.ts strips from a stored name), cut short. */
const INVISIBLE = [0x2028, 0x2029, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069].map(c => String.fromCodePoint(c)).join("");
const STRIP = new RegExp("[\\p{Cc}" + INVISIBLE + "]", "gu");
function label(text: string): string {
  return Array.from(text.replace(STRIP, " ").trim()).slice(0, ASSESS.caps.label_chars).join("");
}

export interface ViewingCheckOptions { checksDir?: string; publicMode?: boolean; now?: () => number }
/** One installation's viewing check: its memo of results, the solved eyes of each seat of the scenes it has seen and, on
 *  the public site, its allowance of solves a minute: one for all callers together and one for each visitor. `visitor`:
 *  whom a call counts against (server/http-guards.ts visitorKey), when the server knows. */
export function createViewingCheck(options: ViewingCheckOptions = {}) {
  const memo = new Map<string, Core>(), solved = new Map<string, Map<string, SeatSolve>>(), planned: { at: number; solves: number; visitor: string | undefined }[] = [], spec = viewingCommands[0]!;
  const pages = checkPages(options.checksDir, options.publicMode);
  return function viewingCheck(scene: SceneView, catalog: RoomCatalog, wire: RoomWire, visitor?: string): CheckReply {
    const args = (wire.args === undefined ? {} : wire.args) as Args;
    if (fits(spec.inputSchema, args)) throw refuse("invalid_args", "The arguments do not fit assessment.check.", "Send any of viewer and target (a name or id), checks (a list of check ids) and variant (a variant's name, or {check id: variant name}).");
    const checks = pages(), ids = (list: Check[]) => list.map(c => ({ id: c.id }));
    const unknown = (args.checks ?? []).filter(id => !checks.some(c => c.id === id));
    if (unknown.length) throw refuse("unknown_check", "A check id is not one of this installation's checks.", "Use the ids listed in candidates.", ids(checks));
    const selected = args.checks ? checks.filter(c => args.checks!.includes(c.id)) : checks;
    const variants = (list: Check[]) => list.filter(c => c.variants.length > 1).map(c => ({ id: c.id, variants: c.variants.map(v => v.name) }));
    if (typeof args.variant === "string" && !selected.some(c => c.variants.some(v => v.name === args.variant)))
      throw refuse("unknown_variant", "No chosen check has a variant of that name.", "Use a variant name listed in candidates.", variants(selected));
    if (args.variant && typeof args.variant !== "string") for (const [id, name] of Object.entries(args.variant))
      if (!selected.find(c => c.id === id)?.variants.some(v => v.name === name)) throw refuse("unknown_variant", "A variant is named for a check that is not chosen, or that has no variant of that name.", "Use the check ids and variant names listed in candidates.", variants(selected));
    const variant = (c: Check) => typeof args.variant === "string" ? (c.variants.some(v => v.name === args.variant) ? args.variant : undefined) : args.variant?.[c.id];

    const all = seatsOf(scene, catalog), seats = chosenSeats(scene, all, args.viewer), missing: NotAssessed[] = [], handles = handlesOf(scene, catalog);
    const every = seats.map(seat => pairsOf(scene, catalog, handles, seat, missing));
    const pairs = args.target !== undefined ? chosenPairs(scene, catalog, every, args.target) : every.map(list => list.filter(p => p.choice === "main"));
    // own screens the default left out, unless this call names one of them: said once per seat, and once for the panels
    const asked = new Set(pairs.flat().map(p => p.instance.id));
    const left = (n: number, choice: Pair["choice"]) => every[n]!.filter(p => p.choice === choice && !pairs[n]!.includes(p) && (args.target === undefined || asked.has(p.instance.id))).map(p => sayPair(handles, p));
    seats.forEach((seat, n) => { const others = left(n, "other"); if (others.length) missing.push(seat.release.people ? { what: "Other screens of this station: " + others.join(", "), why: WHY.others } : { what: "Other screens of the desk this chair stands at: " + others.join(", "), why: WHY.deskOthers }); });
    const panels = [...new Set(seats.flatMap((_, n) => left(n, "panel")))];
    if (panels.length) missing.push({ what: "Control panels and screens facing up: " + panels.join(", "), why: WHY.panels });
    // the number of seats a shared display is paired with: every occupied seat of the scene, and the ones asked about
    const seatCount = new Set([...all.filter(s => s.person), ...seats].map(s => s.instance.id)).size;
    const caps = ASSESS.caps;
    if (options.publicMode && (seats.length > caps.seats || pairs.some(p => p.length > caps.targets_per_seat)))
      throw refuse("public_limit", "This call would check more than " + caps.seats + " seats, or more than " + caps.targets_per_seat + " targets for one seat.", "Name one viewer and one target, or run it on a local installation.");

    const fingerprint = assessmentPin({ schema: SCHEMA, scene: content(scene), checks: selected, numbers: ASSESS, located: locatedTables(catalog),
      plan: { seats: seats.map(s => s.instance.id), pairs: pairs.map(p => p.map(x => x.key)), variants: selected.map(c => variant(c) ?? null), seatCount } });
    // the solved eyes depend on the scene alone, not on the checks, the variant or the target asked for: they are kept
    // per scene and seat, so only a seat not yet solved for this scene plans solves
    const sceneKey = assessmentPin({ scene: content(scene), numbers: ASSESS });
    let eyes = solved.get(sceneKey);
    if (eyes) { solved.delete(sceneKey); solved.set(sceneKey, eyes); }
    let core = memo.get(fingerprint);
    if (core) { memo.delete(fingerprint); memo.set(fingerprint, core); }
    else {
      const solves = seats.filter(s => !eyes?.has(s.instance.id)).length * SOLVES_PER_SEAT;
      if (options.publicMode && solves) {
        const now = options.now?.() ?? Date.now(), sum = (list: typeof planned) => list.reduce((n, p) => n + p.solves, 0);
        while (planned.length && planned[0]!.at <= now - 60_000) planned.shift();
        if (sum(planned) + solves > caps.solves_per_minute || (visitor !== undefined && sum(planned.filter(p => p.visitor === visitor)) + solves > caps.solves_per_minute_visitor))
          throw refuse("busy", "The viewing check has used its allowance of computing for this minute.", "Ask again in a minute, or name one viewer.");
        planned.push({ at: now, solves, visitor });
      }
      if (!eyes) { solved.set(sceneKey, eyes = new Map()); while (solved.size > caps.memo_entries) solved.delete(solved.keys().next().value!); }
      const held = eyes, solve = (seat: Seat) => held.get(seat.instance.id) ?? held.set(seat.instance.id, solveSeat(scene, catalog, handles, seat)).get(seat.instance.id)!;
      core = compute(scene, catalog, { handles, solve, seats, pairs, checks: selected, variant, seatCount, missing }, fingerprint);
      memo.set(fingerprint, core);
      while (memo.size > caps.memo_entries) memo.delete(memo.keys().next().value!);
    }
    // names written by people: only here, by id
    const labels: Record<string, string> = {};
    for (const i of scene.assets) if (core.seats.some(s => s.seat === i.id) || core.findings.some(f => f.key.subject.target.startsWith(i.id + "/"))) labels[i.id] = label(i.label);
    for (const p of scene.people) if (core.seats.some(s => s.person === p.id)) labels[p.id] = label(p.label);
    const { lines, ...rest } = structuredClone(core);
    return { ...rest, text: [...lines, "Scene version " + scene.version + "; fingerprint of the inputs " + fingerprint.slice(0, 12) + "."].join("\n"), sceneVersion: scene.version, labels };
  };
}
