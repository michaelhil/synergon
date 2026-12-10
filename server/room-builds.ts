// A stored scene follows the current releases of its assets (owner, 2026-12-02: no old builds on the server; component library
// steps 4 and 5: releases, and the lock). A scene of parts locks one release of each edition it uses (its `lock`), and each
// lock entry stands for a build. Following is the one way to newer releases, and it is explicit: every lock entry goes to the
// release its edition ships now, by the shared package's follow (shared/components/src/release.ts), by the rules of
// parts.swap otherwise: the tree, the places, the IDs and the explicit adjustments stay. What the scene holds of an asset (its
// adjustments, the members people look at, point at or touch, the screens that show content, the ports cables end at) passes
// through the new release's earlier names (`was`), each rename counted; an adjustment beyond a new limit is set to it and
// counted. Nothing a person placed may get lost on the way, so a scene follows as a whole or not at all: not when a name it
// holds is gone, not when its person packages lack a posture, a tone or a control it uses. The undo history goes the same
// way: every prior state passes through the same renames. The follow works on the tree (DESIGN-v6 section 7, D2), reading
// places and builds from the view. Pure: the store writes (project-store.ts renew).
//
// One clamp: Synergon's own (fitPose), the rule every edit is held to (limitViolation: a ball joint's angles about its neutral).
// The package's follow is asked for the names, and refuses a value whose new limit is in another unit; the values it would set
// are not used.
import { isDeepStrictEqual } from "node:util";
import { follow, type Pin, type Release } from "../shared/components/src/index.ts";
import { AIM_LIMBS, AIM_TARGETS } from "../shared/person-aims.ts";
import { limitViolation, type JointValue } from "../shared/pose.ts";
import { portOf } from "../shared/room-cabling.ts";
import { contentShapeOk, type SceneContent } from "../shared/room-content.ts";
import { editionOf, SEATED, STANDING, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease } from "../shared/room.ts";
import { isAsset, isPerson, lockOrder, plain, type SceneConnection, type SceneDoc, type ScenePart } from "../shared/scene.ts";
import { view } from "../shared/scene-view.ts";
import { draftView, recordOf, ROOM_HISTORY, RoomError, validateInstance, validatePeople, type RoomRecord } from "./room-model.ts";
import { lockBuild } from "./scene-lock.ts";
import { idOfKey, isCablingPrior, lockChangeOf, spotOf, treePriors, type TreePrior } from "./scene-edit.ts";

type Find = (pin: string) => RoomRelease | undefined;
type Named = "frame" | "port";
/** What a walk over the names a scene holds does with each: the name it is to hold. */
type Rename = (part: string, kind: Named, name: string) => string;
/** What changed name on one placed asset: by kind, old name to new (the names a scene holds besides its adjustments). */
interface Renames { frame: Map<string, string>; port: Map<string, string> }
/** What the package's follow says of the names a scene and its history hold, asked once for each asset (heldFollow,
 *  REVIEW-D-COMPLETE-2 m-c): followDoc and moveHistory take it, and ask the follow only for adjustments. */
interface Held {
  /** By part: the renames of every name the scene and its history hold of it. */
  renames: Map<string, Renames>;
  /** By asset in the scene: of the names the scene holds of it, how many its current release renames, and the ones it lacks
   *  (the scene stays). */
  own: Map<string, { renamed: number; gone: string[] }>;
  /** The newest history entry at which the history ends (-1: none): a swap across editions whose renames touch a name the
   *  scene or the history holds of that part (REVIEW-D-COMPLETE-2 I-A). */
  end: number;
}
const stays = (why: string) => new RoomError("stays", why, "The scene keeps its builds.");
const BALL = ["roll", "pitch", "yaw"] as const;
/** What following counts: values set to a limit, names that changed, placed assets that went to another build. */
export interface Counts { limited: number; renamed: number; moved: number }
const zero = (): Counts => ({ limited: 0, renamed: 0, moved: 0 });

/** A lock entry's release, when it opens here. */
const opened = (catalog: RoomCatalog, pin: Pin): Release | undefined => { const x = catalog.editions.open(pin); return "release" in x ? x.release : undefined; };
/** Where a build goes: the build of the release its edition ships now (through an earlier name of the asset too), with the
 *  release it comes from (the one the scene locks, else the one the build stands for) and the one it goes to. None when its
 *  edition ships no release here, or that release's build is not installed. */
interface Step { now: RoomRelease; from?: Release; to: Release }
function stepOf(build: string, catalog: RoomCatalog, pins: Pin[]): Step | undefined {
  const editions = catalog.editions, to = editions.current(editionOf(build)), now = to && catalog.releases.find(r => r.id === to.build);
  if (!to || !now) return undefined;
  const from = pins.map(p => opened(catalog, p)).find(r => r?.build === build) ?? editions.of(build);
  return { now, ...(from ? { from } : {}), to };
}
/** The renames of a package follow (`renamed`: kind:old to new), by kind. */
function renamesOf(renamed: Record<string, string>): Renames {
  const out: Renames = { frame: new Map(), port: new Map() };
  for (const [key, name] of Object.entries(renamed)) {
    const at = key.indexOf(":"), kind = key.slice(0, at), old = key.slice(at + 1);
    if (kind === "frame" || kind === "port") out[kind].set(old, name);
  }
  return out;
}

/** The scene with every name it holds of its placed assets besides their pose given to `rename`: people's aims at members
 *  (a person at a station: member ids of its seat, in its state; one in a chair or standing: {instance, member}), the screens
 *  that show content (frames), connection ends (ports). Returns a copy with the names `rename` returns. */
function walkNames<T extends Pick<SceneDoc, "parts" | "content" | "connections">>(doc: T, rename: Rename): T {
  const c = structuredClone(doc), at = (part: string, name: string) => rename(part, "frame", name);
  // a target in the room names a part and one of its members: the shape the aims' table gives (AIM_TARGETS)
  const [partField, memberField] = AIM_TARGETS.ref.fields;
  const target = (t: unknown) => { if (plain(t) && typeof t[partField] === "string" && typeof t[memberField] === "string") t[memberField] = at(t[partField], t[memberField]); };
  const walk = (holder: Record<string, ScenePart>, parent?: string) => {
    for (const [id, p] of Object.entries(holder)) {
      if (!plain(p)) continue;
      if (isPerson(p)) person(p, parent);
      if (plain((p as { parts?: unknown }).parts)) walk((p as { parts: Record<string, ScenePart> }).parts, id);
    }
  };
  const person = (p: { state?: unknown; drawn_by?: unknown; aims?: unknown }, parent: string | undefined) => {
    const own = parent !== undefined && p.drawn_by === undefined && plain(p.state) && plain(p.state.aims) ? p.state.aims : undefined;
    if (own) {
      if (typeof own.look === "string") own.look = at(parent!, own.look);
      for (const l of AIM_LIMBS) { const a = own[l]; if (plain(a) && typeof a.target === "string") a.target = at(parent!, a.target); }
    }
    if (plain(p.aims)) {
      target(p.aims.look);
      for (const l of AIM_LIMBS) { const x = p.aims[l]; if (plain(x)) target(x.target); }
    }
  };
  walk(c.parts ?? {});
  if (contentShapeOk(c.content) && c.content!.shows) for (const [part, screens] of Object.entries(c.content!.shows))
    if (screens) c.content!.shows[part] = Object.fromEntries(Object.entries(screens).map(([s, v]) => [at(part, s), v])) as typeof screens;
  for (const w of Object.values(c.connections ?? {})) for (const e of [w?.a, w?.b]) if (plain(e) && typeof e.part === "string" && typeof e.port === "string") {
    const k = e.port.indexOf("#");
    e.port = k < 0 ? rename(e.part, "port", e.port) : rename(e.part, "port", e.port.slice(0, k)) + e.port.slice(k);
  }
  return c;
}
/** A prior part with every name it holds of assets given to `rename`, in its parent (so that a station's person has the member
 *  ids of its seat): a copy. */
function walkPrior(p: TreePrior, part: Record<string, unknown>, rename: Rename): Record<string, unknown> {
  const id = idOfKey(p.key), wrapped = (p.parent !== undefined ? { [p.parent]: { parts: { [id]: part } } } : { [id]: part }) as unknown as Record<string, ScenePart>;
  const out = walkNames({ parts: wrapped }, rename).parts as unknown as Record<string, { parts: Record<string, unknown> }>;
  return (p.parent !== undefined ? out[p.parent]!.parts[id] : out[id]) as Record<string, unknown>;
}
/** A history entry's prior with every name it holds of assets given to `rename`: its parts' (their people's aims), the
 *  content's screens, the cabling's ends. The same object when nothing in it changes. */
function walkEntry(before: unknown, key: string, rename: Rename): unknown {
  const priors = treePriors(before);
  if (priors) {
    const moved = priors.map(p => { if (!p.part) return p; const q = walkPrior(p, p.part, rename); return isDeepStrictEqual(q, p.part) ? p : { ...p, part: q }; });
    return moved.every((p, k) => p === priors[k]) ? before : moved;
  }
  if (key === "content" && before) return walkNames({ parts: {}, content: before as SceneContent }, rename).content;
  if (key === "layer/cabling" && isCablingPrior(before) && before.connections)
    return { ...before, connections: walkNames({ parts: {}, connections: before.connections as Record<string, SceneConnection> }, rename).connections! };
  return before;
}
/** The names held of each placed asset besides its pose, by part, in what each walk passes through. */
function heldNames(...walks: ((rename: Rename) => unknown)[]): Map<string, { kind: Named; name: string }[]> {
  const out = new Map<string, { kind: Named; name: string }[]>();
  const note: Rename = (part, kind, name) => {
    const list = out.get(part) ?? out.set(part, []).get(part)!;
    if (!list.some(x => x.kind === kind && x.name === name)) list.push({ kind, name });
    return name;
  };
  for (const w of walks) w(note);
  return out;
}
/** Names through the renames of each part. */
const renamedBy = (renames: Map<string, Renames>): Rename => (part, kind, name) => renames.get(part)?.[kind].get(name) ?? name;

/** Joint settings on the new build: one it lacks or takes in another form refuses the follow; a value beyond a limit is set to it. */
function fitPose(pose: RoomInstance["pose"], release: RoomRelease, what: string, count: Counts): RoomInstance["pose"] {
  const out: RoomInstance["pose"] = {};
  for (const [id, value] of Object.entries(pose)) {
    const j = release.joints.find(x => x.id === id);
    if (!j) throw stays(what + ": the current build has no " + id);
    if (j.locked && !j.assumed) throw stays(what + ": " + id + " is locked on the current build");
    if (j.type === "ball" ? !Array.isArray(value) || value.length !== 3 : typeof value !== "number") throw stays(what + ": " + id + " has another form on the current build");
    if (limitViolation({ ...j, axis: null }, value) === null) { out[id] = value; continue; }
    const clamp = (v: number, n: number) => Math.min(n + j.upper, Math.max(n + j.lower, v));
    out[id] = (Array.isArray(value) ? value.map((v, k) => clamp(v, (j.neutral as number[])[k]!)) : clamp(value, 0)) as JointValue;
    count.limited++;
  }
  return out;
}

/** One placed asset followed: on its new build, its pose under the new names and limits. `own`: what heldFollow found of the
 *  other names the scene holds of it (how many are renamed, which are gone); the follow is asked here for the adjustments
 *  only. The same object when it stays. Throws `stays` with what is gone. */
function followInstance(i: RoomInstance, catalog: RoomCatalog, pins: Pin[], own: { renamed: number; gone: string[] } | undefined, count: Counts): RoomInstance {
  const step = stepOf(i.release, catalog, pins);
  if (!step) throw stays(i.id + ": " + editionOf(i.release) + " is not shipped any more");
  if (!step.from) throw stays(i.id + ": no release of " + i.release + " is recorded here");
  if (step.now.id === i.release && step.from.digest === step.to.digest) return i;
  const values = Object.fromEntries(Object.entries(i.pose).flatMap(([id, v]) => Array.isArray(v) ? BALL.map((b, k) => [id + "." + b, v[k]!]) : [[id, v]]));
  const f = follow(step.from, step.to, { values }), refused = [...own?.gone ?? [], ...f.refused];
  if (refused.length) throw stays(i.id + ": " + refused.slice(0, 5).join(", "));
  count.renamed += (own?.renamed ?? 0) + f.counts.renamed;
  const now = (n: string) => f.renamed["property:" + n] ?? n, pose: RoomInstance["pose"] = {};
  for (const [id, v] of Object.entries(i.pose)) {
    if (!Array.isArray(v)) { pose[now(id)] = v; continue; }
    const parts = BALL.map(b => now(id + "." + b)), joint = parts[0]!.slice(0, -".roll".length);
    if (!parts.every((p, k) => p === joint + "." + BALL[k])) throw stays(i.id + ": the three angles of " + id + " are not one joint on the current build");
    pose[joint] = v;
  }
  if (step.now.id === i.release && isDeepStrictEqual(pose, i.pose)) return i;
  if (step.now.id !== i.release) count.moved++;
  return { ...i, release: step.now.id, pose: fitPose(pose, step.now, i.id, count) };
}
/** A person on the person packages of the current build. `host`: the release it sits at, for a person at a station. */
function movePerson(p: RoomPerson, host: RoomRelease | undefined, catalog: RoomCatalog, pins: Pin[], count: Counts): RoomPerson {
  const own = p.stand?.release ?? p.sit?.release, now = own === undefined ? host : stepOf(own, catalog, pins)?.now;
  if (own !== undefined && !now) throw stays(p.id + ": " + editionOf(own) + " is not shipped any more");
  const moved: RoomPerson = { ...p, ...(p.stand ? { stand: { ...p.stand, release: now!.id } } : {}), ...(p.sit ? { sit: { ...p.sit, release: now!.id } } : {}) };
  if (!now?.people || !catalog.operatorOptions) return moved;
  const options = catalog.operatorOptions({ release: now.id }, p.state), body = { ...p.state.body };
  if (![STANDING, SEATED, "operating", ...options.postures].includes(p.state.posture)) throw stays(p.id + ": the current person package has no posture " + p.state.posture);
  if (p.state.style === "dressed" && options.tones.length && !options.tones.some(t => t.id === p.state.tone)) throw stays(p.id + ": the current person package has no tone " + p.state.tone);
  for (const [id, value] of Object.entries(body)) {
    const c = options.controls.find(x => x.id === id);
    if (!c) throw stays(p.id + ": the current person package has no body control " + id);
    if (value < c.min || value > c.max) { body[id] = Math.min(c.max, Math.max(c.min, value)); count.limited++; }
  }
  return isDeepStrictEqual(body, p.state.body) ? moved : { ...moved, state: { ...p.state, body } };
}

/** What a scene refers to on the assets it holds (`live`) and does not find: aims, screens that show content, connection
 *  ends. `buildOf`: the build each asset stands on. What it refers to on a removed asset waits until an undo brings it back. */
function unresolved(doc: SceneDoc, buildOf: (part: string) => RoomRelease | undefined, live: ReadonlyMap<string, unknown>): Set<string> {
  const out = new Set<string>();
  walkNames(doc, (part, kind, name) => {
    if (!live.has(part)) return name;
    const r = buildOf(part);
    if (kind === "frame" ? !r?.members.some(m => m.id === name) : !r?.ports?.some(p => p.id === name)) out.add(part + "/" + name);
    return name;
  });
  for (const w of Object.values(doc.connections ?? {})) for (const e of [w.a, w.b]) if (live.has(e.part) && !portOf(buildOf(e.part), e.port)) out.add(e.part + "/" + e.port);
  return out;
}

/** A scene of parts followed to the current releases (the same object when it is on them), and what was counted. Every
 *  lock entry goes to the release its edition ships now; each asset's adjustments and every name the scene holds of it pass
 *  through the renames, each person is held to the current person packages. The tree and its places are kept. `held`: what
 *  the follow says of the names the scene and its history hold (heldFollow; of the scene alone when not given), so that what
 *  the scene holds of a removed asset is renamed too. Returns each lock entry's edition id now (`ids`). Throws `stays` with
 *  the reason when it cannot follow without losing something. */
export function followDoc(doc: SceneDoc, catalog: RoomCatalog, held: Held = heldFollow({ doc, history: [] }, catalog)): { doc: SceneDoc; counts: Counts; ids: Map<string, string> } {
  const count = zero(), find: Find = pin => catalog.releases.find(r => r.id === pin), editions = catalog.editions, pins = doc.lock, buildOf = lockBuild(editions);
  const v = view(doc, buildOf);
  const steps = v.assets.map(a => followInstance(a, catalog, pins, held.own.get(a.id), count)), renames = held.renames;
  // the lock: each entry on the release its edition ships now, kept when its build and its release stay
  const lock = pins.map(p => {
    const build = buildOf(p), step = build && stepOf(build, catalog, pins);
    if (!step) throw stays(p.id + " is not shipped any more");
    return step.to.digest === p.digest ? p : { id: step.to.id, digest: step.to.digest };
  });
  // an edition renamed (an asset's earlier name) is used under its new id
  const ids = new Map(pins.map((p, n) => [p.id, lock[n]!.id]));
  const d = walkNames(doc, renamedBy(renames));
  if (steps.every((s, n) => s === v.assets[n]) && lock.every((p, n) => p === pins[n]) && isDeepStrictEqual(d, doc)) return { doc, counts: count, ids };
  const next = new Map<string, Pin>();
  for (const p of lock) { const other = next.get(p.id); if (other && other.digest !== p.digest) throw stays(p.id + " would stand on two releases at once"); next.set(p.id, p); }
  d.lock = lockOrder([...next.values()]);
  v.assets.forEach((a, n) => {
    const part = spotOf(d, a.id)!.part;
    if (!isAsset(part)) return;
    part.is = ids.get(part.is) ?? part.is;
    if (steps[n] !== a) part.pose = structuredClone(steps[n]!.pose);
  });
  const after = new Map(v.assets.map((a, n) => [a.id, steps[n]!.release]));
  for (const p of v.people) {
    const part = spotOf(d, p.id)!.part;
    if (!isPerson(part)) continue;
    if (part.drawn_by !== undefined) part.drawn_by = ids.get(part.drawn_by) ?? part.drawn_by;
    const moved = movePerson(p, p.seat === undefined ? undefined : find(after.get(p.seat) ?? ""), catalog, pins, count);
    if (moved.state !== p.state) part.state = structuredClone(moved.state);
  }
  // an old build that is lost already (a damaged archive) cannot be asked what it had: the scene only opens by moving on
  if (v.assets.every(a => find(a.release)) && v.people.every(p => [p.stand?.release, p.sit?.release].every(b => b === undefined || find(b)))) {
    const before = unresolved(doc, part => find(v.byId.get(part)?.release ?? ""), v.byId), lost = [...unresolved(d, part => find(after.get(part) ?? ""), v.byId)].filter(x => !before.has(x));
    if (lost.length) throw stays("the current builds have no " + lost.slice(0, 5).join(", "));
  }
  // The rules every edit is held to. The people are not solved here: one solve takes up to a second on a cold server, and the
  // current packages are the ones every other person is drawn from.
  try { const f = draftView(d, editions); for (const i of f.assets) validateInstance(f, catalog, i); validatePeople(f, catalog); }
  catch (e) { throw stays(e instanceof Error ? e.message : String(e)); }
  return { doc: d, counts: count, ids };
}

/** The lock entries a history carries from entry `from` on, newest first: where a prior of an edition the lock no longer holds stood. */
const carried = (record: Pick<RoomRecord, "history">, from: number) => record.history.slice(from).flatMap(e => lockChangeOf(e.lock)?.dropped ?? []);
/** The release a prior of entry `n` stood on, by its `is`: the lock's entry for its edition, else the nearest carried one. */
const priorPin = (record: Pick<RoomRecord, "doc" | "history">, is: string, n: number) => record.doc.lock.find(x => x.id === is) ?? carried(record, n).find(x => x.id === is);

/** What the package's follow does to the names a scene and its history hold of each asset (REVIEW-D-COMPLETE I-1), asked
 *  once for each asset and release (m-c): of one an undo may bring back, and the names only earlier states hold of one in the
 *  scene. Each from the release the asset stands on (in the scene: its lock entry; removed: the one its newest prior stood
 *  on) to the one its edition ships now; none when that is the same release (its names were written against it). A name the
 *  current release lacks is not renamed: it waits once the part is back (DESIGN-v7 m3); of the names the scene holds, those
 *  are gone, and the scene stays (followDoc). A prior whose release does not open here gives none: the history ends there
 *  (moveHistory).
 *
 *  Renames are kept by part id, and a swap gives one id two editions in the history: the swap's undo restores only the part,
 *  never the names that the scene and newer entries hold of it. So a swap across editions (not undone) whose part either
 *  edition's follow renames a held name of ends the history at that entry (REVIEW-D-COMPLETE-2 I-A, the coordinator's
 *  decision; v7 I1 (c): never undo into a state the round could not follow). */
function heldFollow(record: Pick<RoomRecord, "doc" | "history">, catalog: RoomCatalog): Held {
  const editions = catalog.editions, history = record.history, renames = new Map<string, Renames>(), own = new Map<string, { renamed: number; gone: string[] }>();
  const scene = heldNames(r => walkNames(record.doc, r)), held = heldNames(r => walkNames(record.doc, r), ...history.map(e => (r: Rename) => walkEntry(e.before, e.key, r)));
  const asked = new Map<string, Record<string, string>>();
  const ask = (id: string, from: Release, to: Release) => {
    const key = id + " " + from.digest + " " + to.digest;
    if (!asked.has(key)) asked.set(key, from.digest === to.digest ? {} : follow(from, to, { names: held.get(id) ?? [] }).renamed);
    return asked.get(key)!;
  };
  /** The renames of the names held of a part that stood on an edition at entry `n` (its lock entry, else the nearest carried). */
  const by = (id: string, is: string, n: number) => {
    const pin = priorPin(record, is, n), from = pin && opened(catalog, pin), to = pin && editions.current(pin.id);
    return from && to ? ask(id, from, to) : undefined;
  };
  for (const a of view(record.doc, lockBuild(editions)).assets) {
    const s = stepOf(a.release, catalog, record.doc.lock);
    if (!s?.from) continue;
    const renamed = ask(a.id, s.from, s.to), names = scene.get(a.id) ?? [], to = s.to, now = (n: { kind: Named; name: string }) => renamed[n.kind + ":" + n.name];
    renames.set(a.id, renamesOf(renamed));
    own.set(a.id, { renamed: names.filter(n => now(n) !== undefined).length,
      gone: names.filter(n => now(n) === undefined && !Object.hasOwn(to.names[n.kind] ?? {}, n.name)).map(n => to.id + " has no " + n.kind + " \"" + n.name + "\"") });
  }
  // I-A: the newest swap across editions, not undone, whose part either edition renames a held name of
  const undone = new Set(history.flatMap(e => e.undoes === undefined ? [] : [e.undoes]));
  const touches = (r: Record<string, string> | undefined) => !!r && Object.keys(r).some(k => k.startsWith("frame:") || k.startsWith("port:"));
  let end = -1;
  for (let n = history.length - 1; n >= 0 && end < 0; n--) {
    const e = history[n]!;
    if (e.command !== "parts.swap" || undone.has(e.version)) continue;
    for (const p of treePriors(e.before) ?? []) {
      const id = idOfKey(p.key), was = p.part?.is, then = editionAfter(record, id, n);
      if (typeof was === "string" && then !== undefined && then !== was && (touches(by(id, was, n)) || touches(by(id, then, n)))) end = n;
    }
  }
  // a removed part, from the newest prior an undo can still bring back: none of the entries the history ends at (what the
  // scene still names of a part only those held cannot come back, and is left as it is)
  for (let n = history.length - 1; n > end; n--) for (const p of treePriors(history[n]!.before) ?? []) {
    const id = idOfKey(p.key), is = p.part?.is, renamed = typeof is === "string" && !renames.has(id) ? by(id, is, n) : undefined;
    if (renamed) renames.set(id, renamesOf(renamed));
  }
  return { renames, own, end };
}
/** The edition a part had right after entry `n`: the newest state that holds it after it (a later entry's prior, else the scene). */
function editionAfter(record: Pick<RoomRecord, "doc" | "history">, id: string, n: number): string | undefined {
  for (let m = n + 1; m < record.history.length; m++) {
    const p = treePriors(record.history[m]!.before)?.find(q => idOfKey(q.key) === id);
    if (p) return typeof p.part?.is === "string" ? p.part.is : undefined;
  }
  const part = spotOf(record.doc, id)?.part;
  return part && isAsset(part) ? part.is : undefined;
}

/** The undo history on the current builds, so that no undo step can bring an older one back: every stored prior state is moved
 *  like the scene (DESIGN-v6 section 7, D2), on the tree:
 *  - an asset's prior (whether the asset is in the scene now or was removed) goes from the release it stood on (the lock's
 *    entry for its edition, else the one the history carried) to the edition's current one, its adjustments renamed;
 *  - a person's prior has its aims renamed and is held to the current person packages;
 *  - a lock entry an entry added or dropped goes to the edition's current release (REVIEW-D-COMPLETE I-2), and an asset's
 *    or a person's edition renamed is named by its new id (`ids`, m-2);
 *  - every name a prior holds of an asset is renamed, of a removed asset too (`held`: heldFollow);
 *  - the content's screens and the cabling's ends are renamed.
 *  A lock entry of a prior or one an entry dropped whose release does not open here ends the history at that entry: it is
 *  never moved onto the current build (REVIEW-D-COMPLETE I-3, DESIGN-v7 I1 (c)). A prior that cannot follow (a name gone, an adjustment the new build lacks or holds beyond a limit, a person value beyond
 *  the new packages) ends the history at that entry: it and the older ones go, never with a value changed that undo would
 *  then bring back as if it had been set (DESIGN-v7 I1, REVIEW-D m10). So does a swap across editions whose renames touch
 *  what is held of its part (`held.end`, REVIEW-D-COMPLETE-2 I-A). Entries in a shape from before step 5 are kept as they
 *  are: they are never offered. */
function moveHistory(record: RoomRecord, doc: SceneDoc, catalog: RoomCatalog, held: Held, ids: Map<string, string>): RoomRecord["history"] {
  const out: RoomRecord["history"] = [], editions = catalog.editions, buildOf = lockBuild(editions), name = renamedBy(held.renames);
  const nowOf = (pin: Pin): Pin => { const c = editions.current(pin.id); return c ? { id: c.id, digest: c.digest } : pin; };
  const opens = (pin: Pin) => { if (!opened(catalog, pin)) throw stays(pin.id + " " + pin.digest.slice(0, 8) + " does not open here"); };
  const after = view(doc, buildOf);
  const asset = (p: TreePrior, part: { is: string; pose: RoomInstance["pose"] }, n: number) => {
    const id = idOfKey(p.key), pin = priorPin(record, part.is, n);
    // no release recorded: undo refuses it as it is (missing_release); one recorded that does not open here, or whose build
    // is unknown, cannot follow
    if (!pin) return p;
    opens(pin);
    const build = buildOf(pin);
    if (!build) throw stays(id + ": " + pin.id + " is not shipped any more");
    // only its adjustments: what the scene holds of the part was checked by the scene's follow, and a name a restored part's
    // build lacks waits, as after a remove (DESIGN-v7 m3)
    const count = zero(), step = followInstance({ id, label: "", release: build, x: 0, y: 0, yaw: 0, pose: part.pose }, catalog, [pin], undefined, count);
    if (count.limited) throw stays(id + ": an earlier adjustment is beyond a limit of the current build");
    const is = ids.get(part.is) ?? nowOf(pin).id;
    return is === part.is && isDeepStrictEqual(step.pose, part.pose) ? p : { ...p, part: { ...part, is, pose: step.pose } };
  };
  const person = (p: TreePrior, part: Record<string, unknown>) => {
    // held to the current person packages: a value beyond them ends the history
    const drawn = typeof part.drawn_by === "string" ? editions.current(part.drawn_by)?.build : undefined;
    const host = p.parent !== undefined ? after.byId.get(p.parent) : undefined, hostBuild = host && catalog.releases.find(r => r.id === host.release);
    const count = zero(), state = part.state as RoomPerson["state"];
    if (state && (drawn || hostBuild)) movePerson({ id: idOfKey(p.key), label: "", ...(drawn ? (p.parent !== undefined ? { seat: p.parent, sit: { release: drawn } } : { stand: { x: 0, y: 0, heading: 0, release: drawn } }) : { seat: p.parent! }), state } as RoomPerson,
      hostBuild, catalog, [], count);
    if (count.limited) throw stays(idOfKey(p.key) + ": an earlier body value is beyond the current person packages");
    const by = typeof part.drawn_by === "string" ? ids.get(part.drawn_by) ?? editions.current(part.drawn_by)?.id ?? part.drawn_by : undefined;
    return by === part.drawn_by ? p : { ...p, part: { ...part, drawn_by: by } };
  };
  try {
    for (let n = record.history.length - 1; n >= 0; n--) {
      const e = record.history[n]!, priors = treePriors(e.before), lock = lockChangeOf(e.lock);
      if (n === held.end) throw stays(e.command + " " + idOfKey(e.key) + ": the part had another edition before, whose names the round renames");
      for (const pin of lock?.dropped ?? []) opens(pin);
      const moved = priors?.map(p => p.part && typeof p.part.is === "string" && plain(p.part.pose) ? asset(p, p.part as { is: string; pose: RoomInstance["pose"] }, n) : p)
        .map(p => p.part && p.key.startsWith("person/") ? person(p, p.part) : p);
      const before = walkEntry(moved && !moved.every((p, k) => p === priors![k]) ? moved : e.before, e.key, name) as typeof e.before;
      const moves = lock && { added: lock.added.map(nowOf), dropped: lock.dropped.map(nowOf) };
      out.push({ ...e, before, ...(moves && { lock: isDeepStrictEqual(moves, lock) ? lock : moves }) });
    }
  } catch (e) { if (!(e instanceof RoomError)) throw e; }
  return out.reverse();
}

/** A stored record followed to the current releases: the scene as one new revision (an entry that Undo does not offer), its
 *  history moved with it. The same record when nothing of it moved. Throws `stays` when the scene cannot follow. */
export function currentBuilds(record: RoomRecord, catalog: RoomCatalog): { record: RoomRecord; limited: number; counts: Counts } {
  const held = heldFollow(record, catalog), { doc, counts, ids } = followDoc(record.doc, catalog, held), moved = doc !== record.doc;
  let history = moveHistory(record, doc, catalog, held, ids);
  if (!moved && isDeepStrictEqual(history, record.history)) return { record, limited: 0, counts };
  const version = record.doc.version + (moved ? 1 : 0), cut = history.length < record.history.length;
  if (moved) history = [...history, { version, command: "builds.current", key: "builds", before: null }].slice(-ROOM_HISTORY);
  return { record: recordOf({ ...doc, version }, history, catalog.editions, cut ? version - history.length : record.historyStart), limited: counts.limited, counts };
}
