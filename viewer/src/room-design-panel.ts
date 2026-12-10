// Design mode in the Layout panel (loaded when design mode is first switched on). While design mode is on, the review takes
// the place of the list of scene objects (room-app.ts puts its parts in place):
//
// - Its head, which stays at the top while the panel scrolls: how many decisions of the objects listed are settled; one
//   switch of how the views show the statuses (each object shaded by its status, or with its own colours and a badge over
//   it); Review settings (your name, kept in this browser and stored with each status you give; every decision as CSV); and
//   the filter: an on-off mark for each status a decision shows (deficient, changed since checked, assigned, unchecked,
//   confirmed, not applicable), and All. From All a mark shows only its decisions, more marks add theirs, and the last one
//   off is All again. A filter outlines in the views the objects it lists; while it is on, the panel shows the review only.
// - The objects the views draw (or the one asset they show), the room first: one fold each, headed by its status mark and
//   its name in bold. Under All they are folded (an index of the scene); under a filter, the objects it lets something
//   through of are listed open, with those decisions. A click on an object's name picks it, as a pick in the views does: the
//   picked object is open with all its decisions, and at its foot Edit folds out its card (room-app.ts). The room is never
//   picked here (nothing picked is the room's panel); its name opens it. The chevron folds and unfolds.
// - An open object's decisions, indented under its name: each with its value and one status control, clicked through
//   unchecked, confirmed (green), deficient (red), not applicable (grey), assigned (amber) and back; Shift-click goes
//   straight back to unchecked. A row given a status here stays listed until the filter changes or its object folds, so
//   that the next row never slides under the pointer. With two or more decisions shown, the first row sets them all at once
//   (mixed: it confirms those not settled), and assigns them all while all of them are assigned. While a decision is
//   assigned, Assign names its owner, a due date and a note; it keeps them through every state, so that they are there
//   again when it is assigned again. A deficient one takes a note saying what is wrong.
//
// Every change is one design.set command (shared/room-design.ts; one undoable edit of that object).
import { h } from './dom.ts';
import { action, icon, iconAction, store, stored } from './room-controls.ts';
import { DESIGN, DESIGN_CYCLE, DESIGN_LIMITS, ROOM_OBJECT, decisionState, designCounts, designObjects, designOf, designStatus, overdue, settled,
  type Decision, type DecisionState, type DesignMark, type DesignObject, type DesignPrev, type DesignState, type DesignStatus } from '../../shared/room-design.ts';
import type { RoomRelease, RoomScene } from '../../shared/room.ts';
import { designSceneOf } from './room-design-look.ts';

type Args = Record<string, unknown>;
export interface DesignPanelHost {
  /** The whole scene (every object, whatever layers are shown). */
  scene(): RoomScene;
  releases(): readonly RoomRelease[];
  /** The object picked now: an instance id, ROOM_OBJECT (nothing, or the room) or null (a person). */
  picked(): string | null;
  /** The one asset the views show (null: the whole scene). */
  focused(): string | null;
  /** Pick an object (ROOM_OBJECT: let go of the one picked). */
  choose(id: string): void;
  write(id: string, args: Args): Promise<boolean>;
  /** Outline these objects in the views. */
  outline(ids: ReadonlySet<string>): void;
  /** Whether the views shade the objects by their look (else the badges alone), and the switch of it. */
  shaded(): boolean;
  shade(on: boolean): void;
  /** The objects the views do not draw now (a layer of theirs is off), and showing them. */
  hidden(): { ids: ReadonlySet<string>; show(): void };
  /** Build the panel again (a fold, a filter or a form changed). */
  render(): void;
}
const SVG = 'http://www.w3.org/2000/svg';
/** What a decision shows, each a filter of its own: its mark in the status cycle, or changed since it was checked. In the
 *  order of an object's status (what is still to do first), then what is settled. */
type Kind = DesignMark | 'changed';
type Glyph = Kind | 'half';
const KIND: Record<Kind, string> = { deficient: 'deficient', changed: 'changed since checked', delegated: 'assigned', open: 'unchecked', confirmed: 'confirmed', na: 'not applicable' };
const KINDS = Object.keys(KIND) as Kind[];
const kindOf = (s: DecisionState): Kind => s.s === 'open' && s.was !== undefined ? 'changed' : s.s;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** A status mark; `share`: for the mixed mark, how much of it is settled (its green slice). */
function glyph(kind: Glyph, share = 0.5) {
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'dm-glyph dm-' + kind);
  const add = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); };
  const disc = () => add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }), mark = (d: string) => add('path', { d, class: 'dm-tick' });
  if (kind === 'open' || kind === 'half') add('circle', { cx: '12', cy: '12', r: '8.5', class: 'dm-ring' });
  if (kind === 'confirmed') { disc(); mark('M7.6 12.3l3 3 5.8-6.3'); }
  if (kind === 'deficient') { disc(); mark('M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8'); }
  if (kind === 'na') { disc(); mark('M8 12h8'); }
  if (kind === 'delegated') { disc(); mark('M12 7.2V12l3.2 2.2'); }
  if (kind === 'changed') { disc(); mark('M12 7v6.2M12 16.6v.4'); }
  // mixed (a set of decisions in different states): a ring with the share settled as a slice from the top, clockwise
  if (kind === 'half' && share > 0) {
    const a = Math.min(share, 0.999) * 2 * Math.PI, x = (12 + 8.5 * Math.sin(a)).toFixed(2), y = (12 - 8.5 * Math.cos(a)).toFixed(2);
    add('path', { d: 'M12 12V3.5A8.5 8.5 0 ' + (a > Math.PI ? 1 : 0) + ' 1 ' + x + ' ' + y + 'z', class: 'dm-fill' });
  }
  return svg;
}
const STATUS_WORDS: Record<DesignStatus, string> = { deficient: 'something deficient', changed: 'changed since checked', open: 'unchecked', waiting: 'something assigned', done: 'all settled' };
/** An object's status as a small mark, the same as its badge in the views: a ring with how many are unchecked, ✕, !, a
 *  clock, ✓; a red ring when something of it is overdue. */
function pill(status: DesignStatus, left: number, late: boolean) {
  const dot = h('i', 'dm-status dm-status-' + status + (late ? ' dm-status-late' : ''), status === 'open' ? String(left) : '');
  dot.title = (status === 'open' ? left + ' ' : '') + STATUS_WORDS[status] + (late ? ', overdue' : '');
  dot.setAttribute('aria-label', dot.title); dot.setAttribute('role', 'img');
  return dot;
}
const today = () => new Date().toISOString().slice(0, 10);
/** A day as words; the year only when it is not this year's. */
const day = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(iso.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
};
const next = (m: DesignMark) => DESIGN_CYCLE[(DESIGN_CYCLE.indexOf(m) + 1) % DESIGN_CYCLE.length]!;
/** Whom a decision is assigned to and by when: only while it is assigned (it keeps them through the other states). */
const dueOf = (s: DecisionState) => s.s === 'delegated' ? s.due : undefined;
const ownerOf = (s: DecisionState) => s.s === 'delegated' ? s.owner : undefined;
const late = (s: DecisionState) => overdue(s, today());
const NAME_KEY = 'synergon.yourName';
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');

/** One decision of one object, as the lists show it. */
interface Item { o: DesignObject; d: Decision; s: DecisionState }
const keyOf = (i: Item) => i.o.id + '/' + i.d.id;

export function createDesignPanel(host: DesignPanelHost) {
  /** The statuses shown (none: all of them). */
  const filter = new Set<Kind>();
  /** Objects folded or unfolded by hand, against what the filter and the pick say; until either changes. */
  const flipped = new Set<string>();
  /** Rows given a status here: listed until the filter changes or their object folds. */
  const held = new Set<string>();
  /** The object picked when the folds were last brought in line with the pick (see chosen); whether its card is folded out. */
  let opened: string | null = null, editing = false;
  /** A form being filled in: assigning a decision (or several of an object's: `decision` null, `ids` which), or the note of a
   *  deficient one; nothing is stored before it is saved. */
  let draft: { object: string; decision: string | null; ids: string[]; kind: 'assign' | 'note'; owner: string; due: string; note: string } | null = null;
  let name = stored(NAME_KEY) ?? '';

  /** The objects and their stored states, worked out again only when the scene's objects, room or layers are others. */
  let last: { from: unknown[]; objects: DesignObject[]; stored: Record<string, Record<string, DesignState>>; items: Item[] } | undefined;
  function now() {
    const scene = host.scene(), from = [scene.instances, scene.room, scene.layers, host.releases()];
    if (!last || from.some((x, i) => x !== last!.from[i])) {
      const objects = designObjects(designSceneOf(scene), host.releases()), stored = designOf(scene.layers?.[DESIGN]);
      last = { from, objects, stored, items: objects.flatMap(o => o.decisions.map(d => ({ o, d, s: decisionState(stored[o.id], d) }))) };
    }
    return last;
  }
  /** The object picked (none for the room or a person). A new pick brings the folds in line: the object picked before goes
   *  back to what the filter says, the new one opens. */
  function chosen() {
    const p = host.picked(), id = p === ROOM_OBJECT ? null : p;
    if (id !== opened) { if (opened) flipped.delete(opened); if (id) flipped.delete(id); opened = id; }
    return id;
  }
  /** Whether an object is open: under a filter, or picked; unless folded or unfolded by hand. */
  const isOpen = (id: string, p: string | null) => flipped.has(id) !== (filter.size > 0 || id === p);
  const matches = (i: Item) => !filter.size || filter.has(kindOf(i.s));
  /** Everything the panel's parts show, for the panel's cache (room-app.ts keep). Text typed into a form or your name is not
   *  in it: the form shows it either way, and a part built anew for it would lose the caret while somebody types. */
  function shows() {
    const { objects, stored } = now(), p = chosen();
    return [objects, stored, [...filter], [...flipped], [...held], p, editing, host.focused(), [...host.hidden().ids],
      draft && { ...draft, owner: '', due: '', note: '' }, host.shaded(), today()];
  }

  // ---- writing
  /** One design.set of some decisions of an object (null: all of them). */
  function send(o: DesignObject, ids: string[] | null, args: Args) {
    void host.write('design.set', { object: o.id, ...(ids ? { decisions: ids } : {}), ...args, ...(name.trim() ? { by: name.trim().slice(0, DESIGN_LIMITS.by) } : {}) });
  }
  /** The status control of one decision. */
  function control(item: Item) {
    const { o, d, s } = item, to = next(s.s), k = kindOf(s);
    const btn = h('button', 'dm-toggle', glyph(k));
    btn.type = 'button'; btn.dataset.mark = k; btn.dataset.focus = 'dm-ok-' + o.id + '/' + d.id;
    const what = d.label + (o.id === ROOM_OBJECT ? ' of the room' : ' of ' + o.label);
    const now = s.s === 'delegated' ? 'assigned' + (s.owner ? ' to ' + s.owner : ', nobody named yet') : k === 'changed' ? 'changed since it was ' + (s.s === 'open' && s.had === 'deficient' ? 'marked deficient' : 'confirmed') : KIND[k];
    const back = k === 'open' ? '' : 'Shift-click: unchecked';
    btn.setAttribute('aria-label', 'Status of ' + what + ': ' + now + '. Click: ' + KIND[to] + (back ? '. ' + back : ''));
    btn.title = cap(now) + '. Click: ' + KIND[to] + (back ? '. ' + back : '');
    btn.onclick = e => {
      held.add(keyOf(item));
      // a click moves the status on: a form of this decision (or of several of the object's) that was open is done with
      if (draft?.object === o.id && (draft.decision === d.id || draft.decision === null)) draft = null;
      if (e.shiftKey) send(o, [d.id], { to: 'open' });
      else {
        send(o, [d.id], { to });
        // a decision found deficient asks what is wrong (optional), unless it has a note already
        if (to === 'deficient' && !s.note) draft = { object: o.id, decision: d.id, ids: [d.id], kind: 'note', owner: '', due: '', note: '' };
      }
      host.render();
    };
    return btn;
  }
  const by = (x: { by?: string; at?: string }) => (x.by ? ' by ' + x.by : '') + (x.at ? ', ' + day(x.at) : '');
  /** Whom an assigned decision waits on, and by when. */
  const assigned = (s: DecisionState) => {
    const owner = ownerOf(s), due = dueOf(s);
    return (owner ? 'Assigned to ' + owner : 'Assigned, nobody named yet') + (due ? (late(s) ? ', overdue since ' : ', due ') + day(due) : '');
  };
  const stateWord = (p: DesignPrev) => KIND[p.s] + (p.s === 'delegated' && p.owner ? ' to ' + p.owner : '');
  const prevText = (p: DesignPrev) => 'Before: ' + stateWord(p) + by(p) + (p.note ? ': ' + p.note : '');
  /** The lines under a decision: what it was, why it is deficient, whom it is assigned to, who settled it; and an owner or a
   *  note it had before, when another was written over it (never lost). */
  function note(s: DecisionState, d: Decision): HTMLElement[] {
    const lines: HTMLElement[] = [], said = s.note ? ': ' + s.note : '';
    if (s.s === 'open' && s.was !== undefined) {
      const when = s.had === 'deficient' ? 'marked deficient' : 'confirmed';
      lines.push(h('small', 'dm-was', (s.was === d.value ? 'Changed since ' + when + by(s) + ' in a way its words do not show (its exact place or build)' : 'Was ' + s.was + ' when ' + when + by(s)) + (s.had === 'deficient' ? said : '')));
    } else if (s.s === 'open' && s.at) lines.push(h('small', 'dm-by', 'Reopened' + by(s) + (s.prev ? ' (it was ' + stateWord(s.prev) + ')' : '')));
    else if (s.s === 'confirmed') lines.push(h('small', 'dm-by', 'Confirmed' + by(s)));
    else if (s.s === 'na') lines.push(h('small', 'dm-by', 'Not applicable' + by(s) + said));
    else if (s.s === 'deficient') lines.push(h('small', 'dm-deficient-note', 'Deficient' + by(s) + said));
    else if (s.s === 'delegated') lines.push(h('small', 'dm-waiting' + (late(s) ? ' dm-late' : ''), assigned(s) + said));
    const prev = s.prev;
    if (prev && (prev.note || prev.s === 'delegated' && prev.owner) && !(s.s === 'open' && s.was === undefined)) lines.push(h('small', 'dm-prev', prevText(prev)));
    return lines;
  }
  /** The names given so far (owners, and who gave states), for the owner field's suggestions. */
  const owners = () => {
    const names = new Map<string, string>();
    for (const s of Object.values(now().stored).flatMap(x => Object.values(x))) for (const n of [s.owner, s.by]) if (n?.trim()) names.set(n.trim().toLowerCase(), n.trim());
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  };
  /** The form open where it was opened: under a decision (`d`), or under the object's first row (`d` null: the decisions it
   *  shows). `had`: what the decisions have now (for several: what they have in common). A field is sent only when it was
   *  changed, so that a form over several decisions never writes over what each has; emptied, it is cleared. */
  function form(o: DesignObject, d: Decision | null, had: { note: string; owner: string; due: string; deficient?: boolean }): HTMLElement | null {
    if (draft?.object !== o.id || draft.decision !== (d?.id ?? null)) return null;
    const f = draft, ids = f.ids, close = () => { draft = null; host.render(); };
    const hold = () => { for (const id of ids) held.add(o.id + '/' + id); };
    const text = h('textarea'); text.value = f.note || had.note; text.maxLength = DESIGN_LIMITS.note; text.rows = 2; text.dataset.focus = 'dm-note';
    text.oninput = () => { f.note = text.value; };
    const changes = (fields: [string, string, string][]) => Object.fromEntries(fields.filter(([, now, was]) => now.trim() !== was).map(([k, now]) => [k, now.trim()]));
    if (f.kind === 'note') {
      text.placeholder = 'What is wrong (optional)';
      const save = action('Save', () => { hold(); draft = null; send(o, ids, { to: 'deficient', ...changes([['note', text.value, had.note]]) }); host.render(); }, undefined, 'rm-primary');
      text.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save.click(); } if (e.key === 'Escape') { e.preventDefault(); close(); } };
      queueMicrotask(() => { if (text.isConnected) text.focus({ preventScroll: true }); });
      return h('div', 'dm-form dm-form-note', text, h('div', 'dm-form-actions', save, action('Skip', close)));
    }
    const owner = h('input'); owner.value = f.owner || had.owner; owner.maxLength = DESIGN_LIMITS.owner; owner.placeholder = 'Name or role'; owner.autocomplete = 'off'; owner.dataset.focus = 'dm-owner';
    const list = h('datalist'); list.id = 'dm-owners'; for (const x of owners()) list.append(new Option(x)); owner.setAttribute('list', list.id);
    const due = h('input'); due.type = 'date'; due.value = f.due || had.due; due.dataset.focus = 'dm-due';
    text.placeholder = had.deficient ? 'What is wrong, what to do' : 'What to decide, what it depends on';
    const fields = (): [string, string, string][] => [['owner', owner.value, had.owner], ['due', due.value, had.due], ['note', text.value, had.note]];
    const ok = action(had.owner ? 'Save' : 'Assign', () => {
      const args = changes(fields());
      if (!Object.keys(args).length) return close();
      hold(); draft = null;
      send(o, ids, { to: 'delegated', ...args }); host.render();
    }, undefined, 'rm-primary');
    const ready = () => { ok.disabled = !Object.keys(changes(fields())).length; };
    ready();
    owner.oninput = () => { f.owner = owner.value; ready(); };
    due.oninput = () => { f.due = due.value; ready(); };
    text.addEventListener('input', ready);
    owner.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } if (e.key === 'Escape') { e.preventDefault(); close(); } };
    queueMicrotask(() => { if (owner.isConnected && !owner.value) owner.focus({ preventScroll: true }); });
    return h('div', 'dm-form', list,
      h('label', 'rm-field', h('span', 'rm-field-label', d ? 'Owner' : 'Owner of all ' + plural(ids.length, 'decision')), owner),
      h('label', 'rm-field dm-due', h('span', 'rm-field-label', 'Due'), due),
      h('label', 'rm-field', h('span', 'rm-field-label', 'Note'), text),
      h('div', 'dm-form-actions', ok, action('Cancel', close)));
  }
  /** A decision's row: status, label and value, the lines under it, Assign. */
  function row(item: Item) {
    const { o, d, s } = item, editing = draft?.object === o.id && draft.decision === d.id;
    const open = (kind: 'assign' | 'note') => () => { draft = { object: o.id, decision: d.id, ids: [d.id], kind, owner: '', due: '', note: '' }; host.render(); };
    const tools: HTMLElement[] = [];
    // Assign only while the decision is assigned (its place in the status cycle)
    if (!editing && s.s === 'delegated') {
      const assign = action(s.owner ? 'Reassign' : 'Assign', open('assign'), undefined, 'rm-text-action dm-assign');
      assign.dataset.focus = 'dm-assign-' + o.id + '/' + d.id; tools.push(assign);
    }
    if (!editing && s.s === 'deficient' && !s.note) { const add = action('Add a note', open('note'), undefined, 'rm-text-action dm-assign'); add.dataset.focus = 'dm-addnote-' + o.id + '/' + d.id; tools.push(add); }
    const had = { note: s.note ?? '', owner: s.owner ?? '', due: s.due ?? '', deficient: s.s === 'deficient' || s.prev?.s === 'deficient' };
    const box = h('div', 'dm-decision' + (s.s === 'na' ? ' dm-na-row' : ''), control(item),
      h('div', 'dm-body', h('div', 'dm-line', h('b', 'dm-label', d.label), ...tools), h('span', 'dm-value', d.value), ...note(s, d), form(o, d, had)));
    box.dataset.key = keyOf(item);
    return box;
  }
  /** The status control of the decisions an open object shows (`mine`: all of them, or those its filter lets through): the
   *  mark they all have, else mixed (a ring, the share settled green). A click moves them all on to the next state; mixed,
   *  it confirms those not settled (all settled, mixed, counts as confirmed). Shift-click: all unchecked. */
  function whole(o: DesignObject, mine: Item[], all: boolean) {
    const marks = new Set(mine.map(i => i.s.s)), mark = marks.size === 1 ? [...marks][0]! : null;
    const unsettled = mine.filter(i => !settled(i.s)), as: DesignMark | null = mark ?? (unsettled.length ? null : 'confirmed');
    const kinds = new Set(mine.map(i => kindOf(i.s))), g: Glyph = kinds.size === 1 ? [...kinds][0]! : as === 'confirmed' ? 'confirmed' : 'half';
    const to = as ? next(as) : 'confirmed', what = (all ? 'every decision of ' : 'the ' + mine.length + ' decisions shown of ') + (o.id === ROOM_OBJECT ? 'the room' : o.label);
    const ids = all ? null : mine.map(i => i.d.id);
    const btn = h('button', 'dm-toggle dm-whole', glyph(g, (mine.length - unsettled.length) / mine.length));
    btn.type = 'button'; btn.dataset.mark = as ?? 'mixed'; btn.dataset.focus = 'dm-whole-' + o.id;
    const now = as ? (mark ? 'all ' + KIND[as] : 'all settled') : 'mixed, ' + unsettled.length + ' not settled';
    const click = as ? 'all ' + KIND[to] : 'confirm the ' + unsettled.length + ' not settled';
    btn.setAttribute('aria-label', 'Status of ' + what + ': ' + now + '. Click: ' + click + '. Shift-click: all unchecked');
    btn.title = cap(what) + ': ' + now + '. Click: ' + click + '. Shift-click: all unchecked';
    btn.onclick = e => {
      for (const i of mine) held.add(keyOf(i));
      if (draft?.object === o.id) draft = null;
      if (e.shiftKey) send(o, ids, { to: 'open' });
      else send(o, as ? ids : unsettled.map(i => i.d.id), { to });
      host.render();
    };
    return { btn, mark };
  }

  // ---- the objects
  /** Fold an object, or unfold it; folded, the rows held in it go. */
  function flip(id: string) {
    if (!flipped.delete(id)) flipped.add(id);
    if (!isOpen(id, opened)) for (const k of held) if (k.startsWith(id + '/')) held.delete(k);
  }
  /** One object: its status mark, its name (a click picks it and opens it; the room's opens it), its chevron (folds and
   *  unfolds); open, the first row for all its decisions shown, their rows, and the picked one's Edit. */
  function object(o: DesignObject, mine: Item[], list: Item[], open: boolean, picked: boolean) {
    const { stored } = now(), c = designCounts(stored[o.id], o.decisions), title = o.id === ROOM_OBJECT ? 'Room' : o.label;
    const pick = h('button', 'dm-object-name', h('span', null, title));
    pick.type = 'button'; pick.dataset.focus = 'dm-object-' + o.id;
    if (picked) pick.setAttribute('aria-current', 'true');
    pick.title = (o.id === ROOM_OBJECT || picked ? 'Show ' : 'Pick ') + title + ' (' + c.settled + ' of ' + c.total + ' settled)';
    pick.onclick = () => {
      if (!open) flip(o.id);
      if (o.id === ROOM_OBJECT || !picked) host.choose(o.id); else host.render();
    };
    const fold = h('button', 'dm-fold', icon('chevron'));
    fold.type = 'button'; fold.dataset.focus = 'dm-fold-' + o.id; fold.setAttribute('aria-expanded', String(open));
    fold.setAttribute('aria-label', (open ? 'Hide' : 'Show') + ' the decisions of ' + title); fold.title = fold.getAttribute('aria-label')!;
    fold.onclick = () => { flip(o.id); host.render(); };
    const head = h('div', 'dm-object-head', pill(designStatus(c), c.total - c.settled, mine.some(i => late(i.s))), pick, fold);
    const box = h('div', 'dm-object' + (picked ? ' dm-picked' : '') + (open ? ' dm-expanded' : ''), head);
    box.dataset.object = o.id;
    if (!open) return box;
    const body = h('div', 'dm-object-body');
    // two or more shown: the first row sets them all, and assigns them all while all of them are assigned
    if (list.length > 1) {
      const all = list.length === mine.length, { btn, mark } = whole(o, list, all), ids = list.map(i => i.d.id);
      const common = (k: 'note' | 'owner' | 'due') => { const v = new Set(list.map(i => i.s[k] ?? '')); return v.size === 1 ? [...v][0]! : ''; };
      const had = { note: common('note'), owner: mark === 'delegated' ? common('owner') : '', due: mark === 'delegated' ? common('due') : '' };
      const tools: HTMLElement[] = [];
      if (mark === 'delegated' && !(draft?.object === o.id && draft.decision === null)) {
        const assign = action(had.owner ? 'Reassign all' : 'Assign all', () => { draft = { object: o.id, decision: null, ids, kind: 'assign', owner: '', due: '', note: '' }; host.render(); }, undefined, 'rm-text-action dm-assign');
        assign.dataset.focus = 'dm-assign-' + o.id; tools.push(assign);
      }
      body.append(h('div', 'dm-decision dm-all', btn, h('div', 'dm-body', h('div', 'dm-line', h('span', 'dm-all-label', all ? 'Set all ' + list.length : 'Set the ' + list.length + ' shown'), ...tools), form(o, null, had))));
    }
    body.append(...list.map(row));
    // the picked object's card (its placement, model and adjustments) folds out after it
    if (picked && !host.focused()) {
      const edit = h('button', 'dm-edit', h('span', null, 'Edit ' + title), icon('chevron'));
      edit.type = 'button'; edit.dataset.focus = 'dm-edit'; edit.setAttribute('aria-expanded', String(editing));
      // folded out, the card is brought into view: Edit just under the review's head, the card under it
      edit.onclick = () => { editing = !editing; host.render(); if (editing) toTop(document.querySelector('.dm-edit'), true); };
      body.append(edit);
    }
    box.append(body);
    return box;
  }

  // ---- the review: its head, the filter, the objects
  /** The filter: All, and an on-off mark for each status, its count and what a click does in its tip (grey: hidden by the
   *  filter; faint: no decision has it). */
  function filters(items: Item[]) {
    const bar = h('div', 'dm-filters'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Show decisions by status');
    const all = h('button', 'dm-chip dm-chip-all', 'All');
    all.type = 'button'; all.dataset.focus = 'dm-filter-all'; all.setAttribute('aria-pressed', String(!filter.size));
    all.dataset.tip = 'Every decision · ' + items.length; all.onclick = () => setFilter(null);
    bar.append(all, h('span', 'dm-chip-gap'));
    const overdue = items.filter(i => late(i.s)).length;
    for (const kind of KINDS) {
      const n = items.filter(i => kindOf(i.s) === kind).length, on = filter.has(kind), lateHere = kind === 'delegated' && overdue > 0;
      const b = h('button', 'dm-chip' + (filter.size && !on ? ' dm-chip-off' : '') + (lateHere ? ' dm-chip-late' : ''), glyph(kind));
      b.type = 'button'; b.dataset.focus = 'dm-filter-' + kind; b.setAttribute('aria-pressed', String(on));
      const what = cap(KIND[kind]) + ' · ' + n + (lateHere ? ', ' + overdue + ' overdue' : '');
      b.setAttribute('aria-label', what);
      // none of this status (and not pressed): nothing to show
      if (!n && !on) { b.setAttribute('aria-disabled', 'true'); b.dataset.tip = what; }
      else { b.dataset.tip = what + (!filter.size ? ' — click: only these' : on ? ' — click: hide them' : ' — click: show them too'); b.onclick = () => setFilter(kind); }
      bar.append(b);
      if (kind === 'open') bar.append(h('span', 'dm-chip-gap'));
    }
    return bar;
  }
  /** All (null) shows everything; from All a status shows only its decisions; after that each status is on or off, and the
   *  last one off is All again. Every object goes back to what the filter says. */
  function setFilter(kind: Kind | null) {
    if (kind === null) filter.clear();
    else if (!filter.size) filter.add(kind);
    else if (!filter.delete(kind)) filter.add(kind);
    flipped.clear(); held.clear();
    host.render();
  }
  /** Review settings, a popover under its gear: your name (stored with each status you give) and the CSV. */
  function settings() {
    const gear = h('button', 'dm-tool dm-gear', icon('settings'));
    gear.type = 'button'; gear.dataset.focus = 'dm-settings'; gear.setAttribute('aria-label', 'Review settings');
    const mark = () => { gear.classList.toggle('dm-gear-due', !name.trim()); gear.title = name.trim() ? 'Review settings' : 'Review settings: your name is not set'; };
    mark();
    const you = h('input', 'dm-you'); you.value = name; you.maxLength = DESIGN_LIMITS.by; you.placeholder = 'Name or initials'; you.autocomplete = 'name'; you.dataset.focus = 'dm-you';
    you.oninput = () => { name = you.value; store(NAME_KEY, name.trim()); mark(); };
    const box = h('div', 'dm-settings',
      h('div', 'dm-settings-head', h('b', null, 'Review settings'), iconAction('Close review settings', () => box.hidePopover(), 'close')),
      h('label', 'rm-field', h('span', 'rm-field-label', 'Your name'), you), h('small', null, 'Saved with each status you give. Kept in this browser.'),
      action('Download all decisions (CSV)', download, undefined, 'rm-text-action dm-csv'));
    box.popover = 'auto'; box.setAttribute('aria-label', 'Review settings'); gear.popoverTargetElement = box;
    you.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); box.hidePopover(); } };
    // the popover sits in the top layer, under the gear and across the panel
    box.addEventListener('toggle', e => {
      const open = (e as ToggleEvent).newState === 'open';
      gear.classList.toggle('dm-on', open);
      if (!open) return;
      const g = gear.getBoundingClientRect(), p = gear.closest('.rm-panel')?.getBoundingClientRect() ?? g;
      Object.assign(box.style, { top: g.bottom + 6 + 'px', left: p.left + 12 + 'px', width: p.width - 24 + 'px' });
      you.focus();
    });
    return [gear, box];
  }
  /** The review's three parts: its head (sticky), the objects up to the one picked, the objects after it (room-app.ts puts the
   *  picked object's card between them). */
  function review(): HTMLElement[] {
    const { objects, items, stored } = now(), p = chosen(), only = host.focused(), hidden = host.hidden();
    // the objects the views draw (or the one asset they show), the room first
    const listed = [...objects.filter(o => o.id === ROOM_OBJECT), ...objects.filter(o => o.id !== ROOM_OBJECT)]
      .filter(o => only ? o.id === only : !hidden.ids.has(o.id));
    const counted = items.filter(i => listed.includes(i.o)), done = counted.filter(i => settled(i.s)).length;
    const look = h('button', 'dm-tool dm-look', icon('palette')), shaded = host.shaded();
    look.type = 'button'; look.dataset.focus = 'dm-look'; look.setAttribute('aria-pressed', String(shaded)); look.setAttribute('aria-label', 'Colour the objects by their status');
    look.title = shaded ? 'Objects coloured by their status (stripes: partly settled). Click: badges only' : 'Badges only. Click: colour the objects by their status';
    look.onclick = () => { host.shade(!shaded); host.render(); };
    const head = h('section', 'rm-section dm-review',
      h('div', 'dm-head', h('h2', 'rm-section-title', 'Review'), h('span', 'dm-summary-text', h('b', null, done + ' of ' + counted.length), ' settled'), look, ...settings()),
      filters(counted));
    const before = h('div', 'dm-objects'), after = h('div', 'dm-objects');
    let into = before;
    const lit = new Set<string>();
    for (const o of listed) {
      const mine = items.filter(i => i.o === o), picked = o.id === p, list = picked ? mine : mine.filter(i => matches(i) || held.has(keyOf(i)));
      if (!list.length && !picked) continue;
      if (filter.size && mine.some(matches)) lit.add(o.id);
      into.append(object(o, mine, list, isOpen(o.id, p), picked));
      if (picked) into = after;
    }
    if (!before.childElementCount) {
      const names = KINDS.filter(k => filter.has(k)).map(k => KIND[k]);
      before.append(h('p', 'dm-empty', 'No decision is ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' or ' + names.at(-1) : names[0] ?? 'listed') + '. ', action('Show all', () => setFilter(null), undefined, 'rm-text-action')));
    }
    // decisions of objects the views do not draw now, and of removed objects
    const unseen = only ? 0 : items.filter(i => hidden.ids.has(i.o.id) && matches(i)).length;
    if (unseen) into.append(h('p', 'dm-aside', plural(unseen, 'more decision') + (unseen === 1 ? ' is' : ' are') + ' on objects of a layer that is off. ', action('Show them', hidden.show, undefined, 'rm-text-action')));
    const scene = host.scene(), removed = Object.keys(stored).filter(id => id !== ROOM_OBJECT && !scene.instances.some(i => i.id === id));
    if (removed.length && !only) {
      const discard = action('Discard', () => { for (const id of removed) void host.write('design.set', { object: id, to: 'open' }); }, undefined, 'rm-text-action');
      discard.dataset.focus = 'dm-discard';
      into.append(h('p', 'dm-aside', 'Decisions of ' + plural(removed.length, 'removed object') + ' are kept for Undo. ', discard));
    }
    outline(lit);
    return [head, before, after];
  }
  let outlinedIds = '';
  function outline(ids: Set<string>) {
    const key = [...ids].join();
    if (key !== outlinedIds) { outlinedIds = key; host.outline(ids); }
  }
  /** Scroll the panel to put an element just below the review's head: `always`, or when it is out of view. */
  function toTop(el: HTMLElement | null, always: boolean) {
    const box = el?.closest<HTMLElement>('.rm-scroll');
    if (!el || !box) return;
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), top = b.top + (box.querySelector('.dm-review')?.getBoundingClientRect().height ?? 0);
    if (always || r.top < top || r.top > b.bottom - 80) box.scrollTop += r.top - top - 4;
  }
  /** Bring the picked object into view when it is not (a pick in the views). */
  const reveal = () => toTop(document.querySelector('.dm-object.dm-picked'), false);

  /** Every decision as CSV: a few lines about the scene, then one row a decision. A cell that a spreadsheet would read as a
   *  formula starts with an apostrophe. */
  function download() {
    const { items } = now(), scene = host.scene(), done = items.filter(i => settled(i.s)).length;
    const cell = (x: string) => { const y = /^[=+\-@\t\r]/.test(x) ? "'" + x : x; return /[",\r\n]/.test(y) ? '"' + y.replaceAll('"', '""') + '"' : y; };
    const lines = [['Scene', scene.name], ['Revision', String(scene.version)], ['Exported', today()], ['Settled', done + ' of ' + items.length], []]
      .map(r => r.map(cell).join(','));
    lines.push(['Object', 'Object id', 'Decision', 'Decision id', 'Value', 'Status', 'Owner', 'Due', 'Overdue', 'Note', 'By', 'Date', 'Was', 'Before'].join(','));
    for (const { o, d, s } of items) {
      const x = s as Partial<{ note: string; by: string; at: string; was: string; prev: DesignPrev }>;
      lines.push([o.label, o.id, d.label, d.id, d.value, KIND[kindOf(s)], ownerOf(s) ?? '', dueOf(s) ?? '', late(s) ? 'yes' : '', x.note ?? '', x.by ?? '', x.at ?? '', x.was ?? '', x.prev ? prevText(x.prev).slice('Before: '.length) : ''].map(cell).join(','));
    }
    const a = h('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    a.download = (scene.name || 'scene').replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' decisions.csv';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  return { shows, review, reveal, chosen, filtered: () => filter.size > 0, editing: () => editing };
}
