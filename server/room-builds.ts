// A stored scene follows the current releases of its assets (owner, 2026-12-02: no old builds on the server; component library
// step 4: releases). A scene places exact builds (<asset>@1#<build digest>) and names the release each stands for (its pins,
// server/room-releases.ts). Following is the one way to newer releases, and it is explicit: every placed asset goes to the
// release its edition ships now, by the shared package's follow (shared/components/src/release.ts), by the rules of
// instances.swap otherwise: the placement, the ID and the explicit adjustments stay. What the scene holds of the asset (its
// adjustments, the members people look at, point at or touch, the screens that show content, the ports cables end at) passes
// through the new release's earlier names (`was`), each rename counted; an adjustment beyond a new limit is set to it and
// counted. Nothing a person placed may get lost on the way, so a scene follows as a whole or not at all: not when a name it
// holds is gone or retired, not when its person packages lack a posture, a tone or a control it uses. A build from before
// releases (no release names it) follows by what the new release holds. Pure: the store writes (project-store.ts renew).
import { isDeepStrictEqual } from "node:util";
import { follow, type Release } from "../shared/components/src/index.ts";
import { AIM_LIMBS } from "../shared/person-aims.ts";
import { limitViolation, type JointValue } from "../shared/pose.ts";
import { cablingOf, portOf } from "../shared/room-cabling.ts";
import { contentShapeOk } from "../shared/room-content.ts";
import { currentBuild, editionOf, SEATED, STANDING, sceneReleases, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease, type RoomScene, type ScenePin } from "../shared/room.ts";
import { pinsFor } from "./room-releases.ts";
import { ROOM_HISTORY, RoomError, validateInstance, validatePeople, type RoomRecord } from "./room-model.ts";

type Find = (pin: string) => RoomRelease | undefined;
type Named = "frame" | "port";
const stays = (why: string) => new RoomError("stays", why, "The scene keeps its builds.");
const BALL = ["roll", "pitch", "yaw"] as const;
/** What following counts: values set to a limit, names that changed, placed assets that went to another build. */
export interface Counts { limited: number; renamed: number; moved: number }
const zero = (): Counts => ({ limited: 0, renamed: 0, moved: 0 });

/** Where a build goes: the build of the release its edition ships now (through an earlier name of the asset too), with the
 *  release it comes from (the one the scene names, else the one the build stands for) and the one it goes to. An edition that
 *  ships no release (one a package brought, an installation without releases) goes to its current build, as before. */
interface Step { now: RoomRelease; from?: Release; to?: Release }
function stepOf(build: string, catalog: RoomCatalog, pins: ScenePin[]): Step | undefined {
  const editions = catalog.editions, to = editions?.current(editionOf(build));
  const now = to ? catalog.releases.find(r => to.keys.includes(r.id)) : currentBuild(catalog, build);
  if (!now) return undefined;
  const named = pins.map(p => editions?.open(p)).map(x => x && "release" in x ? x.release : undefined).find(r => r?.keys.includes(build));
  const from = named ?? editions?.of(build);
  return { now, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/** The scene with every name it holds of its placed assets besides their pose given to `rename`: people's aims at members,
 *  the screens that show content (frames), cable ends (ports). Returns a copy with the names `rename` returns. */
function walkNames(scene: RoomScene, rename: (instance: string, kind: Named, name: string) => string): RoomScene {
  const c = structuredClone(scene), at = (instance: string, name: string) => rename(instance, "frame", name);
  const target = (t: unknown) => {
    if (t && typeof t === "object" && "instance" in t && "member" in t) { const x = t as { instance: string; member: string }; x.member = at(x.instance, x.member); }
  };
  for (const p of c.people) {
    const own = p.seat !== undefined && !p.sit ? p.state.aims as Record<string, unknown> | undefined : undefined;
    if (own) {
      if (typeof own.look === "string") own.look = at(p.seat!, own.look);
      for (const l of AIM_LIMBS) { const a = own[l] as { target?: unknown } | undefined; if (a && typeof a.target === "string") a.target = at(p.seat!, a.target); }
    }
    const a = (p.stand?.aims ?? p.sit?.aims) as Record<string, unknown> | undefined;
    if (a) {
      target(a.look);
      for (const h of ["left_hand", "right_hand"]) { const x = a[h] as { target?: unknown } | undefined; if (x && typeof x === "object" && "target" in x) target(x.target); }
    }
  }
  if (contentShapeOk(c.content) && c.content!.shows) for (const [instance, screens] of Object.entries(c.content!.shows))
    if (screens) c.content!.shows[instance] = Object.fromEntries(Object.entries(screens).map(([s, v]) => [at(instance, s), v])) as typeof screens;
  for (const l of Object.values(cablingOf(c)?.links ?? {})) for (const e of [l?.from, l?.to]) if (e && typeof e.port === "string") {
    const k = e.port.indexOf("#");
    e.port = k < 0 ? rename(e.instance, "port", e.port) : rename(e.instance, "port", e.port.slice(0, k)) + e.port.slice(k);
  }
  return c;
}
/** The names a scene holds of each placed asset besides its pose, by instance. */
function heldNames(scene: RoomScene): Map<string, { kind: Named; name: string }[]> {
  const out = new Map<string, { kind: Named; name: string }[]>();
  walkNames(scene, (instance, kind, name) => {
    const list = out.get(instance) ?? out.set(instance, []).get(instance)!;
    if (!list.some(x => x.kind === kind && x.name === name)) list.push({ kind, name });
    return name;
  });
  return out;
}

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
function followInstance(i: RoomInstance, catalog: RoomCatalog, pins: ScenePin[], held: { kind: Named; name: string }[], count: Counts) {
  const renames = { frame: new Map<string, string>(), port: new Map<string, string>() };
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
    count.renamed += f.counts.renamed; count.limited += f.counts.clamped;
    for (const [key, name] of Object.entries(f.renamed)) {
      const at = key.indexOf(":"), kind = key.slice(0, at), old = key.slice(at + 1);
      if (kind === "frame" || kind === "port") renames[kind].set(old, name);
    }
    const now = (n: string) => f.renamed["property:" + n] ?? n;
    pose = {};
    for (const [id, v] of Object.entries(i.pose)) {
      if (!Array.isArray(v)) { pose[now(id)] = f.values[now(id)] as number; continue; }
      const parts = BALL.map(b => now(id + "." + b)), joint = parts[0]!.slice(0, -".roll".length);
      if (!parts.every((p, k) => p === joint + "." + BALL[k])) throw stays(i.id + ": the three angles of " + id + " are not one joint on the current build");
      pose[joint] = parts.map(p => f.values[p] as number) as JointValue;
    }
  }
  if (step.now.id === i.release && isDeepStrictEqual(pose, i.pose)) return { instance: i, renames };
  if (step.now.id !== i.release) count.moved++;
  return { instance: { ...i, release: step.now.id, pose: fitPose(pose, step.now, i.id, count) }, renames };
}
/** A person on the person packages of the current build. `host`: the release it sits at, for a person at a station. */
function movePerson(p: RoomPerson, host: RoomRelease | undefined, catalog: RoomCatalog, pins: ScenePin[], count: Counts): RoomPerson {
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

/** What a scene refers to on its assets and does not find: aims, screens that show content, cable ends. */
function unresolved(scene: RoomScene, find: Find): Set<string> {
  const out = new Set<string>(), byId = new Map(scene.instances.map(i => [i.id, i]));
  walkNames(scene, (instance, kind, name) => {
    const i = byId.get(instance), r = i && find(i.release);
    if (kind === "frame" ? !r?.members.some(m => m.id === name) : !r?.ports?.some(p => p.id === name)) out.add(instance + "/" + name);
    return name;
  });
  for (const l of Object.values(cablingOf(scene)?.links ?? {})) for (const e of [l?.from, l?.to]) if (e && !portOf(byId.get(e.instance) && find(byId.get(e.instance)!.release), e.port)) out.add(e.instance + "/" + e.port);
  return out;
}

/** The scene followed to the current releases (the same object when it is on them), the pins it then names (undefined when a
 *  build of it has no release), and what was counted. Throws `stays` with the reason when it cannot follow without losing
 *  something. `pins`: the releases it names now. */
export function followScene(scene: RoomScene, catalog: RoomCatalog, pins: ScenePin[] = []): { scene: RoomScene; pins: ScenePin[] | undefined; counts: Counts } {
  const count = zero(), find: Find = pin => catalog.releases.find(r => r.id === pin), held = heldNames(scene);
  const steps = scene.instances.map(i => followInstance(i, catalog, pins, held.get(i.id) ?? [], count));
  const own = scene.people.map(p => p.stand?.release ?? p.sit?.release).filter((b): b is string => b !== undefined);
  if (steps.every((s, n) => s.instance === scene.instances[n]) && own.every(b => stepOf(b, catalog, pins)?.now.id === b)) return { scene, pins: pinsFor(scene, catalog), counts: count };
  const instances = steps.map(s => s.instance), renames = new Map(scene.instances.map((i, n) => [i.id, steps[n]!.renames]));
  const renamed = walkNames({ ...scene, instances }, (instance, kind, name) => renames.get(instance)?.[kind].get(name) ?? name);
  const host = (p: RoomPerson) => { const i = instances.find(x => x.id === p.seat); return i && find(i.release); };
  const moved: RoomScene = { ...renamed, people: renamed.people.map(p => movePerson(p, host(p), catalog, pins, count)) };
  // an old build that is lost already (a damaged archive) cannot be asked what it had: the scene only opens by moving on
  if (sceneReleases(scene).every(find)) {
    const before = unresolved(scene, find), lost = [...unresolved(moved, find)].filter(x => !before.has(x));
    if (lost.length) throw stays("the current builds have no " + lost.slice(0, 5).join(", "));
  }
  // The rules every edit is held to. The people are not solved here: one solve takes up to a second on a cold server, and the
  // current packages are the ones every other person is drawn from.
  try { for (const i of moved.instances) validateInstance(moved, catalog, i); validatePeople(moved, catalog); } catch (e) { throw stays(e instanceof Error ? e.message : String(e)); }
  return { scene: moved, pins: pinsFor(moved, catalog), counts: count };
}
/** The scene on the current builds, and how many values were set to a limit (without its pins). */
export function moveScene(scene: RoomScene, catalog: RoomCatalog): { scene: RoomScene; limited: number } {
  const { scene: moved, counts } = followScene(scene, catalog);
  return { scene: moved, limited: counts.limited };
}

/** The undo history on the current builds, so that no undo step can bring an older one back: every stored prior state is moved
 *  like the scene. A step that went only from one build of an edition to another changes nothing any more and is no longer
 *  offered (its entry stays under a key no release undoes, because a history has no gaps). At a prior state that cannot be
 *  moved the history ends: that entry and the older ones go. */
function moveHistory(record: RoomRecord, scene: RoomScene, catalog: RoomCatalog, pins: ScenePin[]): RoomRecord["history"] {
  const count = zero(), out: RoomRecord["history"] = [];
  // each asset as it was after the entry being looked at, from the newest entry back
  const after = new Map<string, RoomInstance | null>(record.scene.instances.map(i => ["instance/" + i.id, i]));
  const move = (i: RoomInstance | null | undefined) => i ? followInstance(i, catalog, pins, [], count).instance : null;
  try {
    for (const e of [...record.history].reverse()) {
      if (e.key.startsWith("instance/")) {
        const before = e.before as RoomInstance | null, now = after.get(e.key) ?? null, next = move(before);
        after.set(e.key, before);
        if (before && now && before.release !== now.release && isDeepStrictEqual(next, move(now))) out.push({ version: e.version, command: e.command, key: "same-build/" + e.key, before: null });
        else out.push(next === before ? e : { ...e, before: next });
      } else if (e.key.startsWith("person/") && e.before) {
        const p = e.before as RoomPerson, seat = scene.instances.find(i => i.id === p.seat);
        out.push({ ...e, before: movePerson(p, seat && catalog.releases.find(r => r.id === seat.release), catalog, pins, count) });
      } else if (e.key === "poses") {
        out.push({ ...e, before: (e.before as { instance: string; pose: RoomInstance["pose"] }[]).map(row => {
          const i = scene.instances.find(x => x.id === row.instance), key = "instance/" + row.instance, then = after.get(key), release = i && catalog.releases.find(r => r.id === i.release);
          if (then) after.set(key, { ...then, pose: row.pose });
          return release ? { ...row, pose: fitPose(row.pose, release, row.instance, count) } : row;
        }) });
      } else out.push(e);
    }
  } catch (e) { if (!(e instanceof RoomError)) throw e; }
  return out.reverse();
}

/** A stored record followed to the current releases: the scene as one new revision (an entry that Undo does not offer), its
 *  history moved with it, and the pins it then names. The same record when nothing of it moved. Throws `stays` when the
 *  scene cannot follow. `pins`: the releases the scene names now. */
export function currentBuilds(record: RoomRecord, catalog: RoomCatalog, pins: ScenePin[] = []): { record: RoomRecord; pins: ScenePin[] | undefined; limited: number; counts: Counts } {
  const { scene, pins: next, counts } = followScene(record.scene, catalog, pins), moved = scene !== record.scene;
  let history = moveHistory(record, scene, catalog, pins);
  if (!moved && isDeepStrictEqual(history, record.history)) return { record, pins: next, limited: 0, counts };
  const version = record.scene.version + (moved ? 1 : 0), cut = history.length < record.history.length;
  if (moved) history = [...history, { version, command: "builds.current", key: "builds", before: null }].slice(-ROOM_HISTORY);
  return { record: { ...record, scene: moved ? { ...scene, version } : scene, history, ...(cut ? { historyStart: version - history.length } : {}) }, pins: next, limited: counts.limited, counts };
}
