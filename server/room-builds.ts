// A stored scene follows the current releases of its assets (owner, 2026-12-02: no old builds on the server; component library
// steps 4 and 5: releases, and the lock). A scene of parts locks one release of each edition it uses (its `lock`), and each
// lock entry stands for a build. Following is the one way to newer releases, and it is explicit: every lock entry goes to the
// release its edition ships now, by the shared package's follow (shared/components/src/release.ts), by the rules of
// parts.swap otherwise: the tree, the places, the IDs and the explicit adjustments stay. What the scene holds of an asset (its
// adjustments, the members people look at, point at or touch, the screens that show content, the ports cables end at) passes
// through the new release's earlier names (`was`), each rename counted; an adjustment beyond a new limit is set to it and
// counted. Nothing a person placed may get lost on the way, so a scene follows as a whole or not at all: not when a name it
// holds is gone, not when its person packages lack a posture, a tone or a control it uses. A round that moves a scene to new
// releases clears its undo history (owner, 2026-12-10): nothing in a history spans a release change, so no prior state is
// ever moved. The follow works on the tree (DESIGN-v6 section 7, D2), reading places and builds from the view. Pure: the
// store writes (project-store.ts renew).
//
// One clamp: Synergon's own (fitPose), the rule every edit is held to (limitViolation: a ball joint's angles about its neutral).
// The package's follow is asked for the names, and refuses a value whose new limit is in another unit; the values it would set
// are not used.
import { isDeepStrictEqual } from "node:util";
import { follow, type Pin, type Release } from "../shared/components/src/index.ts";
import { AIM_LIMBS, AIM_TARGETS } from "../shared/person-aims.ts";
import { limitViolation, type JointValue } from "../shared/pose.ts";
import { portOf } from "../shared/room-cabling.ts";
import { contentShapeOk } from "../shared/room-content.ts";
import { editionOf, SEATED, STANDING, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease } from "../shared/room.ts";
import { isAsset, isPerson, lockOrder, plain, type SceneDoc, type ScenePart } from "../shared/scene.ts";
import { view } from "../shared/scene-view.ts";
import { draftView, HISTORY_CLEARED, recordOf, ROOM_HISTORY, RoomError, validateInstance, validatePeople, type RoomRecord } from "./room-model.ts";
import { lockBuild } from "./scene-lock.ts";
import { spotOf } from "./scene-edit.ts";

type Find = (pin: string) => RoomRelease | undefined;
type Named = "frame" | "port";
/** What a walk over the names a scene holds does with each: the name it is to hold. */
type Rename = (part: string, kind: Named, name: string) => string;
/** What changed name on one placed asset: by kind, old name to new (the names a scene holds besides its adjustments). */
interface Renames { frame: Map<string, string>; port: Map<string, string> }
/** What the package's follow says of the names a scene holds, asked once for each asset (heldFollow, REVIEW-D-COMPLETE-2
 *  m-c): followDoc takes it, and asks the follow only for adjustments. */
interface Held {
  /** By asset: the renames of every name the scene holds of it. */
  renames: Map<string, Renames>;
  /** By asset: of the names the scene holds of it, how many its current release renames, and the ones it lacks (the scene
   *  stays). */
  own: Map<string, { renamed: number; gone: string[] }>;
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
 *  (a person at a station: member ids of its seat, in its state; one in a chair or standing: {part, member}), the screens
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
/** The names a scene holds of each placed asset besides its pose, by part. */
function heldNames(doc: SceneDoc): Map<string, { kind: Named; name: string }[]> {
  const out = new Map<string, { kind: Named; name: string }[]>();
  walkNames(doc, (part, kind, name) => {
    const list = out.get(part) ?? out.set(part, []).get(part)!;
    if (!list.some(x => x.kind === kind && x.name === name)) list.push({ kind, name });
    return name;
  });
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
 *  through the renames, each person is held to the current person packages. The tree and its places are kept. What the scene
 *  names of a part it no longer holds (a waiting cable's end, a look) is left as it is. Returns each lock entry's edition id
 *  now (`ids`). Throws `stays` with the reason when it cannot follow without losing something. */
export function followDoc(doc: SceneDoc, catalog: RoomCatalog): { doc: SceneDoc; counts: Counts; ids: Map<string, string> } {
  const held = heldFollow(doc, catalog);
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

/** What the package's follow does to the names a scene holds of each asset, asked once for each asset and release
 *  (REVIEW-D-COMPLETE-2 m-c): from the release it stands on (its lock entry) to the one its edition ships now; none when that
 *  is the same release (its names were written against it). A name the current release lacks is gone, and the scene stays
 *  (followDoc). */
function heldFollow(doc: SceneDoc, catalog: RoomCatalog): Held {
  const renames = new Map<string, Renames>(), own = new Map<string, { renamed: number; gone: string[] }>(), held = heldNames(doc);
  for (const a of view(doc, lockBuild(catalog.editions)).assets) {
    const s = stepOf(a.release, catalog, doc.lock);
    if (!s?.from) continue;
    const names = held.get(a.id) ?? [], to = s.to, renamed = s.from.digest === to.digest ? {} : follow(s.from, to, { names }).renamed;
    const now = (n: { kind: Named; name: string }) => renamed[n.kind + ":" + n.name];
    renames.set(a.id, renamesOf(renamed));
    own.set(a.id, { renamed: names.filter(n => now(n) !== undefined).length,
      gone: names.filter(n => now(n) === undefined && !Object.hasOwn(to.names[n.kind] ?? {}, n.name)).map(n => to.id + " has no " + n.kind + " \"" + n.name + "\"") });
  }
  return { renames, own };
}

/** A stored record followed to the current releases: the scene as one new revision, with the round's own history entry
 *  (`builds.current`, never offered by Undo). The same record when nothing of it moved. When the round moves a lock entry to
 *  another release, the undo history up to it is cleared (owner, 2026-12-10): the round's entry is then the history's only
 *  one and says why (`cleared`: when, and each edition moved, from and to its release, the digests shortened so that the
 *  text names no release: housekeeping keeps a build while any stored text names its release). Throws `stays` when the scene
 *  cannot follow. `at`: the round's time. */
export function currentBuilds(record: RoomRecord, catalog: RoomCatalog, at = new Date().toISOString()): { record: RoomRecord; limited: number; counts: Counts } {
  const { doc, counts, ids } = followDoc(record.doc, catalog);
  if (doc === record.doc) return { record, limited: 0, counts };
  const version = record.doc.version + 1, short = (digest: string) => digest.slice(0, 12);
  const moved = record.doc.lock.flatMap(p => {
    const q = doc.lock.find(x => x.id === (ids.get(p.id) ?? p.id));
    return q && (q.digest !== p.digest || q.id !== p.id) ? [{ edition: q.id, ...q.id !== p.id && { was: p.id }, from: short(p.digest), to: short(q.digest) }] : [];
  });
  const entry = { version, command: "builds.current", key: "builds", before: null };
  if (!moved.length) return { record: recordOf({ ...doc, version }, [...record.history, entry].slice(-ROOM_HISTORY), catalog.editions, record.historyStart), limited: counts.limited, counts };
  return { record: recordOf({ ...doc, version }, [{ ...entry, cleared: { at, moved, note: HISTORY_CLEARED } }], catalog.editions, version - 1), limited: counts.limited, counts };
}
