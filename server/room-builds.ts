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
import { AIM_LIMBS } from "../shared/person-aims.ts";
import { limitViolation, type JointValue } from "../shared/pose.ts";
import { portOf } from "../shared/room-cabling.ts";
import { contentShapeOk, type SceneContent } from "../shared/room-content.ts";
import { currentBuild, editionOf, SEATED, STANDING, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease } from "../shared/room.ts";
import { isAsset, isPerson, lockOrder, plain, type SceneConnection, type SceneDoc, type ScenePart } from "../shared/scene.ts";
import { view } from "../shared/scene-view.ts";
import { flatOf, recordOf, ROOM_HISTORY, RoomError, validateInstance, validatePeople, type RoomRecord } from "./room-model.ts";
import { lockBuild } from "./scene-lock.ts";
import { idOfKey, isCablingPrior, lockChangeOf, spotOf, treePriors, type TreePrior } from "./scene-edit.ts";

type Find = (pin: string) => RoomRelease | undefined;
type Named = "frame" | "port";
/** What changed name on one placed asset: by kind, old name to new. */
interface Renames { frame: Map<string, string>; port: Map<string, string>; property: Map<string, string> }
const noRenames = (): Renames => ({ frame: new Map(), port: new Map(), property: new Map() });
const stays = (why: string) => new RoomError("stays", why, "The scene keeps its builds.");
const BALL = ["roll", "pitch", "yaw"] as const;
/** What following counts: values set to a limit, names that changed, placed assets that went to another build. */
export interface Counts { limited: number; renamed: number; moved: number }
const zero = (): Counts => ({ limited: 0, renamed: 0, moved: 0 });

/** Where a build goes: the build of the release its edition ships now (through an earlier name of the asset too), with the
 *  release it comes from (the one the scene locks, else the one the build stands for) and the one it goes to. An edition that
 *  ships no release (an installation without releases) goes to its current build, as before. */
interface Step { now: RoomRelease; from?: Release; to?: Release }
function stepOf(build: string, catalog: RoomCatalog, pins: Pin[]): Step | undefined {
  const editions = catalog.editions, to = editions.current(editionOf(build));
  const now = to ? catalog.releases.find(r => r.id === to.build) : currentBuild(catalog, build);
  if (!now) return undefined;
  const named = pins.map(p => editions.open(p)).map(x => "release" in x ? x.release : undefined).find(r => r?.build === build);
  const from = named ?? editions.of(build);
  return { now, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/** The scene with every name it holds of its placed assets besides their pose given to `rename`: people's aims at members
 *  (a person at a station: member ids of its seat, in its state; one in a chair or standing: {instance, member}), the screens
 *  that show content (frames), connection ends (ports). Returns a copy with the names `rename` returns. */
function walkNames<T extends Pick<SceneDoc, "parts" | "content" | "connections">>(doc: T, rename: (part: string, kind: Named, name: string) => string): T {
  const c = structuredClone(doc), at = (part: string, name: string) => rename(part, "frame", name);
  const target = (t: unknown) => { if (plain(t) && typeof t.instance === "string" && typeof t.member === "string") t.member = at(t.instance, t.member); };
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
      for (const h of ["left_hand", "right_hand"]) { const x = p.aims[h]; if (plain(x)) target(x.target); }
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
const renamedBy = (renames: Map<string, Renames>) => (part: string, kind: Named, name: string) => renames.get(part)?.[kind].get(name) ?? name;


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

/** One placed asset followed: on its new build, its pose under the new names and limits, and the renames of the other names
 *  the scene holds of it (`held`). The same object when it stays. Throws `stays` with what is gone. */
function followInstance(i: RoomInstance, catalog: RoomCatalog, pins: Pin[], held: { kind: Named; name: string }[], count: Counts) {
  const renames = noRenames();
  const step = stepOf(i.release, catalog, pins);
  if (!step) throw stays(i.id + ": " + editionOf(i.release) + " is not shipped any more");
  if (step.now.id === i.release && (!step.to || !step.from || step.from.digest === step.to.digest)) return { instance: i, renames };
  let pose = i.pose;
  if (step.to) {
    // a build from before releases has none to come from: its type is its asset, and the names it had are those the scene holds
    const from = step.from ?? { ...step.to, type: step.now.asset };
    const values = Object.fromEntries(Object.entries(i.pose).flatMap(([id, v]) => Array.isArray(v) ? BALL.map((b, k) => [id + "." + b, v[k]!]) : [[id, v]]));
    const f = follow(from, step.to, { names: held, values });
    if (f.refused.length) throw stays(i.id + ": " + f.refused.slice(0, 5).join(", "));
    count.renamed += f.counts.renamed;
    for (const [key, name] of Object.entries(f.renamed)) {
      const at = key.indexOf(":"), kind = key.slice(0, at), old = key.slice(at + 1);
      if (kind === "frame" || kind === "port" || kind === "property") renames[kind].set(old, name);
    }
    const now = (n: string) => f.renamed["property:" + n] ?? n;
    pose = {};
    for (const [id, v] of Object.entries(i.pose)) {
      if (!Array.isArray(v)) { pose[now(id)] = v; continue; }
      const parts = BALL.map(b => now(id + "." + b)), joint = parts[0]!.slice(0, -".roll".length);
      if (!parts.every((p, k) => p === joint + "." + BALL[k])) throw stays(i.id + ": the three angles of " + id + " are not one joint on the current build");
      if (joint !== id) renames.property.set(id, joint);
      pose[joint] = v;
    }
  }
  if (step.now.id === i.release && isDeepStrictEqual(pose, i.pose)) return { instance: i, renames };
  if (step.now.id !== i.release) count.moved++;
  return { instance: { ...i, release: step.now.id, pose: fitPose(pose, step.now, i.id, count) }, renames };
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

/** What a scene refers to on its assets and does not find: aims, screens that show content, connection ends. `buildOf`: the
 *  build each asset stands on. */
function unresolved(doc: SceneDoc, buildOf: (part: string) => RoomRelease | undefined): Set<string> {
  const out = new Set<string>();
  walkNames(doc, (part, kind, name) => {
    const r = buildOf(part);
    if (kind === "frame" ? !r?.members.some(m => m.id === name) : !r?.ports?.some(p => p.id === name)) out.add(part + "/" + name);
    return name;
  });
  for (const w of Object.values(doc.connections ?? {})) for (const e of [w.a, w.b]) if (!portOf(buildOf(e.part), e.port)) out.add(e.part + "/" + e.port);
  return out;
}

/** A scene of parts followed to the current releases (the same object when it is on them), and what was counted. Every
 *  lock entry goes to the release its edition ships now; each asset's adjustments and every name the scene holds of it pass
 *  through the renames, each person is held to the current person packages. The tree and its places are kept. Throws
 *  `stays` with the reason when it cannot follow without losing something. */
export function followDoc(doc: SceneDoc, catalog: RoomCatalog): { doc: SceneDoc; counts: Counts; renames: Map<string, Renames> } {
  const count = zero(), find: Find = pin => catalog.releases.find(r => r.id === pin), editions = catalog.editions, pins = doc.lock, buildOf = lockBuild(editions);
  const v = view(doc, buildOf), held = heldNames(doc);
  const steps = v.assets.map(a => followInstance(a, catalog, pins, held.get(a.id) ?? [], count));
  const renames = new Map(v.assets.map((a, n) => [a.id, steps[n]!.renames]));
  // the lock: each entry on the release its edition ships now, kept when its build and its release stay
  const lock = pins.map(p => {
    const build = buildOf(p), step = build && stepOf(build, catalog, pins);
    if (!step) throw stays(p.id + " is not shipped any more");
    if (step.to) return step.to.digest === p.digest ? p : { id: step.to.id, digest: step.to.digest };
    if (step.now.id !== build) throw stays(p.id + ": the build it goes to has no release, which a scene of parts cannot lock");
    return p;
  });
  if (steps.every((s, n) => s.instance === v.assets[n]) && lock.every((p, n) => p === pins[n])) return { doc, counts: count, renames };
  // an edition renamed (an asset's earlier name) is used under its new id
  const ids = new Map(pins.map((p, n) => [p.id, lock[n]!.id]));
  const next = new Map<string, Pin>();
  for (const p of lock) { const other = next.get(p.id); if (other && other.digest !== p.digest) throw stays(p.id + " would stand on two releases at once"); next.set(p.id, p); }
  const d = walkNames(doc, renamedBy(renames));
  d.lock = lockOrder([...next.values()]);
  v.assets.forEach((a, n) => {
    const part = spotOf(d, a.id)!.part;
    if (!isAsset(part)) return;
    part.is = ids.get(part.is) ?? part.is;
    if (steps[n]!.instance !== a) part.pose = structuredClone(steps[n]!.instance.pose);
  });
  const after = new Map(v.assets.map((a, n) => [a.id, steps[n]!.instance.release]));
  for (const p of v.people) {
    const part = spotOf(d, p.id)!.part;
    if (!isPerson(part)) continue;
    if (part.drawn_by !== undefined) part.drawn_by = ids.get(part.drawn_by) ?? part.drawn_by;
    const moved = movePerson(p, p.seat === undefined ? undefined : find(after.get(p.seat) ?? ""), catalog, pins, count);
    if (moved.state !== p.state) part.state = structuredClone(moved.state);
  }
  // an old build that is lost already (a damaged archive) cannot be asked what it had: the scene only opens by moving on
  if (v.assets.every(a => find(a.release)) && v.people.every(p => [p.stand?.release, p.sit?.release].every(b => b === undefined || find(b)))) {
    const before = unresolved(doc, part => find(v.byId.get(part)?.release ?? "")), lost = [...unresolved(d, part => find(after.get(part) ?? ""))].filter(x => !before.has(x));
    if (lost.length) throw stays("the current builds have no " + lost.slice(0, 5).join(", "));
  }
  // The rules every edit is held to. The people are not solved here: one solve takes up to a second on a cold server, and the
  // current packages are the ones every other person is drawn from.
  try { const f = flatOf(d, editions); for (const i of f.instances) validateInstance(f, catalog, i); validatePeople(f, catalog); }
  catch (e) { throw stays(e instanceof Error ? e.message : String(e)); }
  return { doc: d, counts: count, renames };
}

/** The undo history on the current builds, so that no undo step can bring an older one back: every stored prior state is moved
 *  like the scene (DESIGN-v6 section 7, D2), on the tree:
 *  - an asset's prior (whether the asset is in the scene now or was removed) goes from the release it stood on (the lock's
 *    entry for its edition, else the one the history carried) to the edition's current one, its adjustments renamed;
 *  - a person's prior has its aims renamed and is held to the current person packages;
 *  - a lock entry an entry dropped goes to the edition's current release;
 *  - the content's screens and the cabling's ends are renamed.
 *  A prior that cannot follow (a name gone, an adjustment the new build lacks or holds beyond a limit, a person value beyond
 *  the new packages) ends the history at that entry: it and the older ones go, never with a value changed that undo would
 *  then bring back as if it had been set (DESIGN-v7 I1, REVIEW-D m10). Entries in a shape from before step 5 are kept as they
 *  are: they are never offered. */
function moveHistory(record: RoomRecord, doc: SceneDoc, catalog: RoomCatalog, live: Map<string, Renames>): RoomRecord["history"] {
  const out: RoomRecord["history"] = [], editions = catalog.editions, buildOf = lockBuild(editions), was = record.doc.lock;
  const renames = new Map(live), name = renamedBy(renames);
  const nowOf = (pin: Pin): Pin => { const c = editions.current(pin.id); return c ? { id: c.id, digest: c.digest } : pin; };
  const after = view(doc, buildOf);
  // the lock entries the history carries, newest first: where a prior of an edition the lock no longer holds stood
  const carried = (from: number) => record.history.slice(from).flatMap(e => lockChangeOf(e.lock)?.dropped ?? []);
  const asset = (p: TreePrior, part: { is: string; pose: RoomInstance["pose"] }, n: number) => {
    const id = idOfKey(p.key), pin = was.find(x => x.id === part.is) ?? carried(n).find(x => x.id === part.is);
    // no release recorded: undo refuses it as it is (missing_release); one recorded whose build is unknown cannot follow
    if (!pin) return p;
    const build = buildOf(pin);
    if (!build) throw stays(id + ": " + pin.id + " is not shipped any more");
    // only its adjustments: what the scene holds of the part was checked by the scene's follow, and a name a restored part's
    // build lacks waits, as after a remove (DESIGN-v7 m3)
    const count = zero(), step = followInstance({ id, label: "", release: build, x: 0, y: 0, yaw: 0, pose: part.pose }, catalog, [pin], [], count);
    if (count.limited) throw stays(id + ": an earlier adjustment is beyond a limit of the current build");
    if (!live.has(id)) renames.set(id, step.renames);
    return isDeepStrictEqual(step.instance.pose, part.pose) ? p : { ...p, part: { ...part, pose: step.instance.pose } };
  };
  const person = (p: TreePrior, part: Record<string, unknown>) => {
    // in its seat, so that a station's person has the member ids of its seat renamed by that seat's renames
    const id = idOfKey(p.key), wrapped = (p.parent !== undefined ? { [p.parent]: { parts: { [id]: part } } } : { [id]: part }) as unknown as Record<string, ScenePart>;
    const out = walkNames({ parts: wrapped }, name).parts as unknown as Record<string, { parts: Record<string, unknown> }>;
    const q = (p.parent !== undefined ? out[p.parent]!.parts[id] : out[id]) as Record<string, unknown>;
    // held to the current person packages: a value beyond them ends the history
    const drawn = typeof part.drawn_by === "string" ? editions.current(part.drawn_by)?.build : undefined;
    const host = p.parent !== undefined ? after.byId.get(p.parent) : undefined, hostBuild = host && catalog.releases.find(r => r.id === host.release);
    const count = zero(), state = part.state as RoomPerson["state"];
    if (state && (drawn || hostBuild)) movePerson({ id: idOfKey(p.key), label: "", ...(drawn ? (p.parent !== undefined ? { seat: p.parent, sit: { release: drawn } } : { stand: { x: 0, y: 0, heading: 0, release: drawn } }) : { seat: p.parent! }), state } as RoomPerson,
      hostBuild, catalog, [], count);
    if (count.limited) throw stays(idOfKey(p.key) + ": an earlier body value is beyond the current person packages");
    return isDeepStrictEqual(q, part) ? p : { ...p, part: q };
  };
  try {
    for (let n = record.history.length - 1; n >= 0; n--) {
      const e = record.history[n]!, priors = treePriors(e.before);
      if (priors) {
        // assets first, so that a person's prior is renamed by the renames of a removed seat too
        const moved = priors.map(p => p.part && typeof p.part.is === "string" && plain(p.part.pose) ? asset(p, p.part as { is: string; pose: RoomInstance["pose"] }, n) : p)
          .map(p => p.part && p.key.startsWith("person/") ? person(p, p.part) : p);
        const lock = lockChangeOf(e.lock), dropped = lock?.dropped.map(nowOf);
        out.push({ ...e, before: moved.every((p, k) => p === priors[k]) ? e.before : moved,
          ...(lock && { lock: { added: lock.added, dropped: isDeepStrictEqual(dropped, lock.dropped) ? lock.dropped : dropped! } }) });
      } else if (e.key === "content" && e.before) {
        out.push({ ...e, before: walkNames({ parts: {}, content: e.before as SceneContent }, name).content as typeof e.before });
      } else if (e.key === "layer/cabling" && isCablingPrior(e.before) && e.before.connections) {
        out.push({ ...e, before: { ...e.before, connections: walkNames({ parts: {}, connections: e.before.connections as Record<string, SceneConnection> }, name).connections! } });
      } else out.push(e);
    }
  } catch (e) { if (!(e instanceof RoomError)) throw e; }
  return out.reverse();
}

/** A stored record followed to the current releases: the scene as one new revision (an entry that Undo does not offer), its
 *  history moved with it. The same record when nothing of it moved. Throws `stays` when the scene cannot follow. */
export function currentBuilds(record: RoomRecord, catalog: RoomCatalog): { record: RoomRecord; limited: number; counts: Counts } {
  const { doc, counts, renames } = followDoc(record.doc, catalog), moved = doc !== record.doc;
  let history = moveHistory(record, doc, catalog, renames);
  if (!moved && isDeepStrictEqual(history, record.history)) return { record, limited: 0, counts };
  const version = record.doc.version + (moved ? 1 : 0), cut = history.length < record.history.length;
  if (moved) history = [...history, { version, command: "builds.current", key: "builds", before: null }].slice(-ROOM_HISTORY);
  return { record: recordOf({ ...doc, version }, history, catalog.editions, cut ? version - history.length : record.historyStart), limited: counts.limited, counts };
}
