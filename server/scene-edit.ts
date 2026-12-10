// Editing a scene of parts (synergon-scene/1, component library step 5): where a part is in the tree, its own fields, moving
// it in and out of its parent's parts at an index, and the lock kept to the rule (DESIGN-v6 section 1, rule 4): one entry per
// release id the tree uses, every use locked, every entry used. The commands (server/room-model.ts) and their undo
// (history on the tree, DESIGN-v6 section 7 and DESIGN-v7 B1, I1, I2) are built on these. Pure: nothing here reads the
// library or throws a command's refusal.
import type { Pin } from "../shared/components/src/release.ts";
import { isAsset, isPerson, lockOrder, partKind, plain, ROOM, type PersonPart, type RoomPart, type SceneConnection, type SceneDoc, type ScenePart, type TrayPart } from "../shared/scene.ts";
import type { RoomEditions, RoomPerson } from "../shared/room.ts";
import type { Cabling } from "../shared/room-cabling.ts";

type Table = Record<string, ScenePart>;
/** Where a part is: the table that holds it, its parent (absent: the root) and its index in that table. */
export interface Spot { id: string; part: ScenePart; parent?: string; index: number; holder: Table }
const sub = (p: ScenePart): Table | undefined => { const parts = (p as { parts?: unknown }).parts; return plain(parts) ? parts as Table : undefined; };

/** Where a part is in the tree, or undefined. */
export function spotOf(doc: Pick<SceneDoc, "parts">, id: string): Spot | undefined {
  const walk = (holder: Table, parent?: string): Spot | undefined => {
    let index = 0;
    for (const [k, p] of Object.entries(holder)) {
      if (k === id) return { id, part: p, index, holder, ...(parent !== undefined && { parent }) };
      const inner = plain(p) ? sub(p) : undefined, found = inner && walk(inner, k);
      if (found) return found;
      index++;
    }
    return undefined;
  };
  return walk(doc.parts);
}
/** Every part in the tree by its id folded to lower case (ids are unique ignoring case): its id and the part. */
export function byFoldedId(doc: Pick<SceneDoc, "parts">): Map<string, { id: string; part: ScenePart }> {
  const out = new Map<string, { id: string; part: ScenePart }>(), walk = (holder: Table) => { for (const [k, p] of Object.entries(holder)) { out.set(k.toLowerCase(), { id: k, part: p }); const inner = plain(p) ? sub(p) : undefined; if (inner) walk(inner); } };
  walk(doc.parts);
  return out;
}
/** Every id in the tree, folded to lower case. */
export const foldedIds = (doc: Pick<SceneDoc, "parts">): Set<string> => new Set(byFoldedId(doc).keys());
/** A part's own fields: everything but the parts it holds, as a copy. */
export function own(part: ScenePart): Record<string, unknown> {
  const { parts: _, ...rest } = part as ScenePart & { parts?: unknown };
  return structuredClone(rest);
}
/** The history key of a part: person/<id> for a person, part/<id> for every other part. */
export const keyOf = (id: string, part: ScenePart) => (isPerson(part) ? "person/" : "part/") + id;
export const idOfKey = (key: string) => key.slice(key.indexOf("/") + 1);
/** The parts and people a part holds, deepest last, each with its key, in walk order. */
export function held(part: ScenePart): { id: string; key: string; part: ScenePart }[] {
  const out: { id: string; key: string; part: ScenePart }[] = [];
  const walk = (p: ScenePart) => { for (const [k, q] of Object.entries(sub(p) ?? {})) { out.push({ id: k, key: keyOf(k, q), part: q }); walk(q); } };
  walk(part);
  return out;
}
/** Puts a part into a table at an index (clamped), keeping the order of the others: the table is rebuilt in place, as JSON
 *  keeps keys in insertion order (ids start with a letter). */
export function insertAt(holder: Table, id: string, part: ScenePart, index: number) {
  const entries = Object.entries(holder).filter(([k]) => k !== id);
  for (const [k] of entries) delete holder[k];
  delete holder[id];
  entries.splice(Math.max(0, Math.min(index, entries.length)), 0, [id, part]);
  for (const [k, v] of entries) holder[k] = v;
}
/** The table a part's children go in (made when it has none): the root for no parent. */
export function tableOf(doc: Pick<SceneDoc, "parts">, parent: string | undefined): Table | undefined {
  if (parent === undefined) return doc.parts;
  const s = spotOf(doc, parent);
  if (!s) return undefined;
  const p = s.part as ScenePart & { parts?: Table };
  return p.parts ??= {};
}
/** Takes a part (and all it holds) out of the tree; an emptied table of parts goes too, so that a seat whose person left
 *  stores no empty `parts`. */
export function removePart(doc: Pick<SceneDoc, "parts">, id: string): Spot | undefined {
  const s = spotOf(doc, id);
  if (!s) return undefined;
  delete s.holder[id];
  if (s.parent !== undefined && !Object.keys(s.holder).length) {
    const p = spotOf(doc, s.parent)?.part as (ScenePart & { parts?: Table }) | undefined;
    if (p && p.parts === s.holder) delete p.parts;
  }
  return s;
}

/** A part or a person as it was before an edit, in a history entry: its own fields (without the parts it holds), its parent
 *  (absent: the root) and its index there. `part` null: it was not in the scene. */
export interface TreePrior { key: string; part: Record<string, unknown> | null; parent?: string; index: number }
/** The prior state of a key in a scene: as it is there now. */
export function priorOf(doc: Pick<SceneDoc, "parts">, key: string): TreePrior {
  const s = spotOf(doc, idOfKey(key));
  return s ? { key, part: own(s.part), ...(s.parent !== undefined && { parent: s.parent }), index: s.index } : { key, part: null, index: -1 };
}
/** A history entry's before, read leniently: a list of priors, each with a part/ or person/ key. */
export function treePriors(before: unknown): TreePrior[] | undefined {
  if (!Array.isArray(before) || !before.length) return undefined;
  for (const p of before) if (!plain(p) || typeof p.key !== "string" || !/^(part|person)\//.test(p.key) || !(p.part === null || plain(p.part)) ||
    !Number.isSafeInteger(p.index) || (p.parent !== undefined && typeof p.parent !== "string")) return undefined;
  return before as TreePrior[];
}

/** The release ids the tree uses: each asset's `is` and each person's `drawn_by`, in walk order. */
export function uses(doc: Pick<SceneDoc, "parts">): string[] {
  const out = new Set<string>();
  const walk = (holder: Table) => {
    for (const p of Object.values(holder)) {
      if (!plain(p)) continue;
      if (isAsset(p)) out.add(p.is);
      else if (isPerson(p) && typeof p.drawn_by === "string") out.add(p.drawn_by);
      const inner = sub(p);
      if (inner) walk(inner);
    }
  };
  walk(doc.parts);
  return [...out];
}
/** What a change did to the lock: the entries it added and those it dropped (DESIGN-v7 I1, "Lock entries in history"). */
export interface LockChange { added: Pin[]; dropped: Pin[] }
/** The lock kept to rule 4 after a change of the tree: an entry whose last use went is dropped; a use the lock holds no
 *  entry for takes `pick`'s (a new use's chosen release, or on undo the entry the history carried). Entries already held are
 *  never changed: a new use of a locked edition takes the locked build. `missing`: uses `pick` had no entry for. */
export function relock(doc: SceneDoc, pick: (edition: string) => Pin | undefined): LockChange & { missing: string[] } {
  const used = new Set(uses(doc)), dropped: Pin[] = [], added: Pin[] = [], missing: string[] = [];
  const lock = (Array.isArray(doc.lock) ? doc.lock : []).filter(p => used.has(p.id) || (dropped.push(p), false));
  for (const e of used) if (!lock.some(p => p.id === e)) {
    const pin = pick(e);
    if (pin && pin.id === e) { lock.push({ id: pin.id, digest: pin.digest }); added.push(pin); } else missing.push(e);
  }
  doc.lock = lockOrder(lock);
  return { added, dropped, missing };
}
export const lockChanged = (c: LockChange) => c.added.length > 0 || c.dropped.length > 0;
/** A history entry's lock record, read leniently. */
export function lockChangeOf(raw: unknown): LockChange | undefined {
  const pins = (x: unknown) => Array.isArray(x) && x.every(p => plain(p) && typeof p.id === "string" && typeof p.digest === "string");
  return plain(raw) && pins(raw.added) && pins(raw.dropped) ? raw as unknown as LockChange : undefined;
}

/** The cabling of a scene as a history entry holds it (layer.set's key `layer/cabling`): the room's raised floor, each tray
 *  with its index at the root, and the connections. Trays and connections are written only by layer.set. */
export interface CablingPrior { raised_floor?: { void: number }; trays: { id: string; index: number; part: TrayPart }[]; connections?: Record<string, SceneConnection> }
export function cablingPrior(doc: SceneDoc): CablingPrior {
  const r = doc.parts[ROOM] as RoomPart | undefined, trays: CablingPrior["trays"] = [];
  Object.entries(doc.parts).forEach(([id, p], index) => { if ((p as TrayPart).kind === "tray") trays.push({ id, index, part: structuredClone(p as TrayPart) }); });
  return { ...(r?.raised_floor && { raised_floor: { ...r.raised_floor } }), trays, ...(doc.connections && { connections: structuredClone(doc.connections) }) };
}
/** The cabling of a scene of parts in the tree's words, a copy (the edits' Cabling): the room's raised floor, the trays by id
 *  in root order, the connections. */
export function cablingIn(doc: SceneDoc): Cabling {
  const r = doc.parts[ROOM] as RoomPart | undefined, trays: Cabling["trays"] = {};
  for (const [id, p] of Object.entries(doc.parts)) if ((p as TrayPart).kind === "tray") trays[id] = structuredClone(p as TrayPart);
  return { ...(r?.raised_floor && { raised_floor: { ...r.raised_floor } }), trays, connections: structuredClone(doc.connections ?? {}) };
}
export const isCablingPrior = (x: unknown): x is CablingPrior => plain(x) && Array.isArray(x.trays) &&
  x.trays.every(t => plain(t) && typeof t.id === "string" && Number.isSafeInteger(t.index) && plain(t.part));
/** The one tray-id rule (REVIEW-D-2 m-i): a tray's id is no other kind of part's (ignoring case). The first of `trays` whose
 *  id a part of another kind holds now, or undefined. layer.set refuses such a tray, and undo does not put one back (REVIEW-D
 *  B1). */
export function trayClash(doc: Pick<SceneDoc, "parts">, trays: string[]): { tray: string; id: string; kind: string } | undefined {
  const now = byFoldedId(doc);
  for (const t of trays) {
    const held = now.get(t.toLowerCase());
    if (held && partKind(held.part) !== "tray") return { tray: t, id: held.id, kind: partKind(held.part) };
  }
  return undefined;
}
/** A tray of a prior whose id a part of another kind holds now: such a prior is not put back (trayClash). */
export const cablingClash = (doc: SceneDoc, prior: CablingPrior | null) => trayClash(doc, (prior?.trays ?? []).map(t => t.id));
/** The cabling put back as a prior held it: every tray at its index, the connections and the raised floor. Check
 *  cablingClash first. */
export function restoreCabling(doc: SceneDoc, prior: CablingPrior | null) {
  const r = doc.parts[ROOM] as RoomPart;
  for (const [id, p] of Object.entries(doc.parts)) if ((p as TrayPart).kind === "tray") delete doc.parts[id];
  for (const t of [...prior?.trays ?? []].sort((a, b) => a.index - b.index)) insertAt(doc.parts, t.id, structuredClone(t.part), t.index);
  if (prior?.raised_floor) r.raised_floor = { ...prior.raised_floor }; else delete r.raised_floor;
  if (prior?.connections && Object.keys(prior.connections).length) doc.connections = structuredClone(prior.connections); else delete doc.connections;
}

/** The release a build stands for here, as the pin a new use of it locks. Throws for a build with no release. */
function pinOfBuild(editions: RoomEditions, build: string): Pin {
  const r = editions.of(build);
  if (!r) throw new Error("The build " + build + " has no release: a scene of parts cannot lock it.");
  return { id: r.id, digest: r.digest };
}
/** A person edit written into the tree. The person commands work out a person in the view's shape (shared/scene-view.ts:
 *  in a seat, in a chair with the release that draws it, or standing); this writes it as its part: in its seat, or
 *  standing at the root (`at`, its heading the turn), `drawn_by` the edition of the build that draws it. It keeps its
 *  place when it stays where it was (in the same seat, or standing); a person that stands up goes to the end of the root,
 *  one that sits down into its seat. Returns the pin of the build that draws it, for the lock. */
export function writePerson(doc: SceneDoc, p: RoomPerson, editions: RoomEditions): Pin | undefined {
  const part: PersonPart = { kind: "person", label: p.label, state: structuredClone(p.state) };
  let pin: Pin | undefined;
  const spot = p.sit ?? p.stand;
  if (spot) { pin = pinOfBuild(editions, spot.release); part.drawn_by = pin.id; }
  if (p.stand) part.at = { pos: [p.stand.x, p.stand.y, 0], turn: p.stand.heading };
  if (spot?.aims) part.aims = structuredClone(spot.aims);
  const was = spotOf(doc, p.id), parent = p.seat;
  if (was && was.parent === parent) was.holder[p.id] = part;
  else {
    if (was) removePart(doc, p.id);
    const holder = tableOf(doc, parent);
    if (!holder) throw new Error(p.id + " sits at " + parent + ", which is not in the scene.");
    insertAt(holder, p.id, part, parent === undefined ? Object.keys(holder).length : 0);
  }
  return pin;
}
