// A stored scene follows the current build of its assets (owner, 2026-12-02: no old builds on the server). A scene pins exact
// builds (<asset>@1#<digest>); when an asset is built again, every stored scene that pins an older build of the same edition
// (<asset>@1) is moved to the new one, by the rules of instances.swap: the placement, the ID and the explicit adjustments stay.
// Nothing a person placed may get lost on the way, so a scene is moved as a whole or not at all, and not when an adjustment,
// an aim, a screen or a cable of it would find nothing on the new build. Pure: the store writes (project-store.ts renew).
import { isDeepStrictEqual } from "node:util";
import { AIM_LIMBS } from "../shared/person-aims.ts";
import { limitViolation, type JointValue } from "../shared/pose.ts";
import { cablingOf, portOf } from "../shared/room-cabling.ts";
import { contentShapeOk } from "../shared/room-content.ts";
import { currentBuild, editionOf, SEATED, STANDING, sceneReleases, type RoomCatalog, type RoomInstance, type RoomPerson, type RoomRelease, type RoomScene, type RoomTarget } from "../shared/room.ts";
import { ROOM_HISTORY, RoomError, validateInstance, validatePeople, type RoomRecord } from "./room-model.ts";

type Find = (pin: string) => RoomRelease | undefined;
const stays = (why: string) => new RoomError("stays", why, "The scene keeps its builds.");

/** Joint settings on a build: what it lacks or takes in another form refuses the move; a value beyond a limit is set to it. */
function fitPose(pose: RoomInstance["pose"], release: RoomRelease, what: string, count: { limited: number }): RoomInstance["pose"] {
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
function moveInstance(i: RoomInstance, catalog: RoomCatalog, count: { limited: number }): RoomInstance {
  const now = currentBuild(catalog, i.release);
  if (!now) throw stays(i.id + ": " + editionOf(i.release) + " is not shipped any more");
  return now.id === i.release ? i : { ...i, release: now.id, pose: fitPose(i.pose, now, i.id, count) };
}
/** A person on the person packages of the current build. `host`: the release it sits at, for a person at a station. */
function movePerson(p: RoomPerson, host: RoomRelease | undefined, catalog: RoomCatalog, count: { limited: number }): RoomPerson {
  const own = p.stand?.release ?? p.sit?.release, now = own === undefined ? host : currentBuild(catalog, own);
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
  const out = new Set<string>(), release = (id: string) => { const i = scene.instances.find(x => x.id === id); return i && find(i.release); };
  const member = (what: string, instance: string, id: string) => { if (!release(instance)?.members.some(m => m.id === id)) out.add(what + " " + instance + "/" + id); };
  for (const p of scene.people) {
    const own = p.seat !== undefined && !p.sit ? p.state.aims : undefined;
    for (const t of [own?.look, ...AIM_LIMBS.map(l => { const a = own?.[l]; return a && "target" in a ? a.target : undefined; })]) if (t !== undefined) member(p.id, p.seat!, t);
    const a = p.stand?.aims ?? p.sit?.aims, hands = [a?.left_hand, a?.right_hand].map(h => h && "target" in h ? h.target : undefined);
    for (const t of [a?.look, ...hands] as (RoomTarget | undefined)[]) if (t && "instance" in t) member(p.id, t.instance, t.member);
  }
  if (contentShapeOk(scene.content)) for (const [instance, screens] of Object.entries(scene.content?.shows ?? {})) for (const screen of Object.keys(screens ?? {})) member("screen", instance, screen);
  for (const [id, l] of Object.entries(cablingOf(scene)?.links ?? {})) for (const e of [l?.from, l?.to]) if (e && !portOf(release(e.instance), e.port)) out.add(id + " " + e.instance + "/" + e.port);
  return out;
}

/** The scene on the current builds (the same object when it is on them), and how many values were set to a limit. Throws
 *  `stays` with the reason when it cannot be moved without losing something. */
export function moveScene(scene: RoomScene, catalog: RoomCatalog): { scene: RoomScene; limited: number } {
  const pins = sceneReleases(scene);
  if (pins.every(p => currentBuild(catalog, p)?.id === p)) return { scene, limited: 0 };
  const count = { limited: 0 }, find: Find = pin => catalog.releases.find(r => r.id === pin);
  const instances = scene.instances.map(i => moveInstance(i, catalog, count));
  const host = (p: RoomPerson) => { const i = instances.find(x => x.id === p.seat); return i && find(i.release); };
  const moved: RoomScene = { ...scene, instances, people: scene.people.map(p => movePerson(p, host(p), catalog, count)) };
  // an old build that is lost already (a damaged archive) cannot be asked what it had: the scene only opens by moving on
  if (pins.every(find)) {
    const before = unresolved(scene, find), lost = [...unresolved(moved, find)].filter(x => !before.has(x));
    if (lost.length) throw stays("the current builds have no " + lost.slice(0, 5).join(", "));
  }
  // The rules every edit is held to. The people are not solved here: one solve takes up to a second on a cold server, and the
  // current packages are the ones every other person is drawn from.
  try { for (const i of moved.instances) validateInstance(moved, catalog, i); validatePeople(moved, catalog); } catch (e) { throw stays(e instanceof Error ? e.message : String(e)); }
  return { scene: moved, limited: count.limited };
}

/** The undo history on the current builds, so that no undo step can bring an older one back: every stored prior state is moved
 *  like the scene. A step that went only from one build of an edition to another changes nothing any more and is no longer
 *  offered (its entry stays under a key no release undoes, because a history has no gaps). At a prior state that cannot be
 *  moved the history ends: that entry and the older ones go. */
function moveHistory(record: RoomRecord, scene: RoomScene, catalog: RoomCatalog): RoomRecord["history"] {
  const count = { limited: 0 }, out: RoomRecord["history"] = [];
  // each asset as it was after the entry being looked at, from the newest entry back
  const after = new Map<string, RoomInstance | null>(record.scene.instances.map(i => ["instance/" + i.id, i]));
  const move = (i: RoomInstance | null | undefined) => i ? moveInstance(i, catalog, count) : null;
  try {
    for (const e of [...record.history].reverse()) {
      if (e.key.startsWith("instance/")) {
        const before = e.before as RoomInstance | null, now = after.get(e.key) ?? null, next = move(before);
        after.set(e.key, before);
        if (before && now && before.release !== now.release && isDeepStrictEqual(next, move(now))) out.push({ version: e.version, command: e.command, key: "same-build/" + e.key, before: null });
        else out.push(next === before ? e : { ...e, before: next });
      } else if (e.key.startsWith("person/") && e.before) {
        const p = e.before as RoomPerson, seat = scene.instances.find(i => i.id === p.seat);
        out.push({ ...e, before: movePerson(p, seat && catalog.releases.find(r => r.id === seat.release), catalog, count) });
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

/** A stored record on the current builds: the scene as one new revision (an entry that Undo does not offer), its history moved
 *  with it. The same object when nothing of it names an older build. Throws `stays` when the scene cannot be moved. */
export function currentBuilds(record: RoomRecord, catalog: RoomCatalog): { record: RoomRecord; limited: number } {
  const { scene, limited } = moveScene(record.scene, catalog), moved = scene !== record.scene;
  let history = moveHistory(record, scene, catalog);
  if (!moved && isDeepStrictEqual(history, record.history)) return { record, limited: 0 };
  const version = record.scene.version + (moved ? 1 : 0), cut = history.length < record.history.length;
  if (moved) history = [...history, { version, command: "builds.current", key: "builds", before: null }].slice(-ROOM_HISTORY);
  return { record: { ...record, scene: moved ? { ...scene, version } : scene, history, ...(cut ? { historyStart: version - history.length } : {}) }, limited };
}
