// Design mode in the Layout panel (loaded when design mode is first switched on). The panel stays the Layout panel; design
// mode adds three things to it (room-app.ts puts them in place):
//
// - Review, at the top: how many decisions are settled (and how many are overdue), your name (kept in this browser, stored
//   with each status you give), how the views show the statuses, and the to-do list: changed since checked, deficient,
//   assigned, to each owner (earliest due first), unchecked; each row an object's decision with its status control; a click on
//   its name picks the object. A row settled here stays where it is until its group is folded, so that the next row never
//   slides under the pointer. Next to do walks the list. A group's Outline outlines its objects in the views. Download writes
//   every decision as CSV. While an object is picked, the review is one line: back to the list, and Next to do.
// - Decisions, at the top of the picked object's card (the room's when the room is picked), titled with the object's name and
//   one status control for all of them (mixed: it confirms those not settled): each decision with its value and one status
//   control, clicked through unchecked, confirmed (green), deficient (red), not applicable (grey), assigned (amber) and back;
//   Shift-click goes straight back to unchecked. While a decision is assigned, Assign names its owner, a due date and a note
//   (all of the object's at once from its title, while all are assigned); it keeps them through every state, so that they are
//   there again when it is assigned again. A deficient one takes a note saying what is wrong.
// - A status mark on each row of the object list (`pill`).
//
// Every change is one design.set command (shared/room-design.ts; one undoable edit of that object).
import { h } from './dom.ts';
import { action, store, stored } from './room-controls.ts';
import { DESIGN_CYCLE, DESIGN_LIMITS, ROOM_OBJECT, decisionState, designCounts, designObjects, designOf, designStatus, overdue, settled,
  type Decision, type DecisionState, type DesignMark, type DesignObject, type DesignPrev, type DesignState, type DesignStatus } from '../../shared/room-design.ts';
import type { RoomRelease, RoomScene } from '../../shared/room.ts';

type Args = Record<string, unknown>;
export interface DesignPanelHost {
  /** The whole scene (every object, whatever layers are shown). */
  scene(): RoomScene;
  releases(): readonly RoomRelease[];
  /** The object picked now: an instance id, ROOM_OBJECT (nothing, or the room) or null (a person). */
  picked(): string | null;
  /** Pick an object (ROOM_OBJECT: the room). */
  choose(id: string): void;
  write(id: string, args: Args): Promise<boolean>;
  /** Outline these objects in the views. */
  outline(ids: ReadonlySet<string>): void;
  /** Whether the views shade the objects by their look (else the badges alone), and the switch of it. */
  shaded(): boolean;
  shade(on: boolean): void;
  /** The objects the views do not draw now (a layer of theirs is off), and showing them. */
  hidden(): { ids: ReadonlySet<string>; show(): void };
  /** Build the panel again (a fold-out or a form changed). */
  render(): void;
}
const SVG = 'http://www.w3.org/2000/svg';
type Glyph = 'open' | 'ok' | 'no' | 'na' | 'wait' | 'changed' | 'half';
/** A status mark; `share`: for the mixed mark, how much of it is settled (its green slice). */
export function glyph(kind: Glyph, share = 0.5) {
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'dm-glyph dm-' + (kind === 'changed' ? 'chg' : kind));
  const add = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); };
  if (kind === 'open') add('circle', { cx: '12', cy: '12', r: '8.5', class: 'dm-ring' });
  if (kind === 'ok') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M7.6 12.3l3 3 5.8-6.3', class: 'dm-tick' }); }
  if (kind === 'no') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8', class: 'dm-tick' }); }
  if (kind === 'na') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M8 12h8', class: 'dm-tick' }); }
  if (kind === 'wait') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M12 7.2V12l3.2 2.2', class: 'dm-tick' }); }
  if (kind === 'changed') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M12 7v6.2M12 16.6v.4', class: 'dm-tick' }); }
  // mixed (a set of decisions in different states): a ring with the share settled as a slice from the top, clockwise
  if (kind === 'half') {
    add('circle', { cx: '12', cy: '12', r: '8.5', class: 'dm-ring' });
    const a = Math.min(Math.max(share, 0), 0.999) * 2 * Math.PI, x = (12 + 8.5 * Math.sin(a)).toFixed(2), y = (12 - 8.5 * Math.cos(a)).toFixed(2);
    if (share > 0) add('path', { d: 'M12 12V3.5A8.5 8.5 0 ' + (a > Math.PI ? 1 : 0) + ' 1 ' + x + ' ' + y + 'z', class: 'dm-fill' });
  }
  return svg;
}
const STATUS_WORDS: Record<DesignStatus, string> = { deficient: 'something deficient', changed: 'changed since checked', open: 'unchecked', waiting: 'something assigned', done: 'all settled' };
/** An object's status as a small mark (the object list, the to-do groups, the key): a ring with how many are unchecked, ✕,
 *  !, a clock, ✓; a red ring when something of it is overdue. */
export function pill(status: DesignStatus, left: number | '' = '', late = false) {
  const dot = h('i', 'dm-status dm-status-' + status + (late ? ' dm-status-late' : ''), status === 'open' ? String(left) : '');
  dot.title = (status === 'open' && left !== '' ? left + ' ' : '') + STATUS_WORDS[status] + (late ? ', overdue' : '');
  dot.setAttribute('aria-label', dot.title); dot.setAttribute('role', 'img');
  return dot;
}
const day = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
const today = () => new Date().toISOString().slice(0, 10);
const MARK: Record<DesignMark, { glyph: Glyph; name: string }> = {
  open: { glyph: 'open', name: 'unchecked' }, confirmed: { glyph: 'ok', name: 'confirmed' }, deficient: { glyph: 'no', name: 'deficient' }, na: { glyph: 'na', name: 'not applicable' },
  delegated: { glyph: 'wait', name: 'assigned' },
};
/** A decision's mark in the status cycle (a changed one is unchecked there). */
const markOf = (s: DecisionState): DesignMark => s.s;
const next = (m: DesignMark) => DESIGN_CYCLE[(DESIGN_CYCLE.indexOf(m) + 1) % DESIGN_CYCLE.length]!;
const changed = (s: DecisionState) => s.s === 'open' && s.was !== undefined;
/** What the status control shows: the mark, or that it changed since it was checked. */
const shown = (s: DecisionState): Glyph => changed(s) ? 'changed' : MARK[markOf(s)].glyph;
/** Whom a decision is assigned to and by when: only while it is assigned (it keeps them through the other states). */
const dueOf = (s: DecisionState) => s.s === 'delegated' ? s.due : undefined;
const ownerOf = (s: DecisionState) => s.s === 'delegated' ? s.owner : undefined;
const late = (s: DecisionState) => overdue(s, today());
const NAME_KEY = 'synergon.yourName';
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');

/** One decision of one object, as the lists show it. */
interface Item { o: DesignObject; d: Decision; s: DecisionState }
const keyOf = (i: Item) => i.o.id + '/' + i.d.id;
/** The to-do group a decision is in by its state ('' when settled). */
function groupOf(i: Item): string {
  const s = i.s;
  if (changed(s)) return 'changed';
  if (s.s === 'deficient') return 'deficient';
  if (s.s === 'delegated') return 'waiting:' + (s.owner ?? '').trim().toLowerCase();
  return s.s === 'open' ? 'open' : '';
}
interface Group { key: string; title: string; status: DesignStatus; list: Item[]; left: number }

export function createDesignPanel(host: DesignPanelHost) {
  /** The to-do groups whose objects are outlined, and those folded out (by key). */
  const outlined = new Set<string>(), unfolded = new Set<string>(['changed', 'deficient']);
  /** Rows settled or moved here: they stay in the group they were in (row key → group) until it is folded. */
  const stay = new Map<string, string>(), titles = new Map<string, string>();
  /** The decision walked to last (Next to do, or a row's name): highlighted wherever it is shown. */
  let current: string | null = null;
  /** A form being filled in: assigning a decision (or all of an object's, `decision` null), or the note of a deficient one;
   *  nothing is stored before it is saved. */
  let draft: { object: string; decision: string | null; kind: 'assign' | 'note'; group?: string; owner: string; due: string; note: string } | null = null;
  let name = stored(NAME_KEY) ?? '';

  /** The objects and their stored states, worked out again only when the scene's objects, room or layers are others. */
  let last: { from: unknown[]; objects: DesignObject[]; stored: Record<string, Record<string, DesignState>>; items: Item[] } | undefined;
  function now() {
    const scene = host.scene(), from = [scene.instances, scene.room, scene.layers, host.releases()];
    if (!last || from.some((x, i) => x !== last!.from[i])) {
      const objects = designObjects(scene, host.releases()), stored = designOf(scene);
      last = { from, objects, stored, items: objects.flatMap(o => o.decisions.map(d => ({ o, d, s: decisionState(stored[o.id], d) }))) };
    }
    return last;
  }
  /** Everything the panel's parts show, for the panel's cache (room-app.ts keep). Text typed into a form is not in it: the form
   *  shows it either way, and a part built anew for it would lose the caret while somebody types. */
  function shows() {
    const { objects, stored } = now();
    return [objects, stored, [...outlined], [...unfolded], [...stay], current, host.picked(), [...host.hidden().ids],
      draft && { ...draft, owner: '', due: '', note: '' }, host.shaded(), today()];
  }
  const countOf = (o: DesignObject) => o.decisions.length;
  function status(id: string): { status: DesignStatus; left: number; late: boolean } | null {
    const { objects, stored, items } = now(), o = objects.find(x => x.id === id);
    if (!o) return null;
    const c = designCounts(stored[o.id], o.decisions);
    return { status: designStatus(c), left: c.total - c.settled, late: items.some(i => i.o === o && late(i.s)) };
  }

  // ---- writing
  /** One design.set of some decisions of an object (null: all of them). */
  function send(o: DesignObject, ids: string[] | null, args: Args) {
    void host.write('design.set', { object: o.id, ...(ids ? { decisions: ids } : {}), ...args, ...(name.trim() ? { by: name.trim().slice(0, DESIGN_LIMITS.by) } : {}) });
  }
  /** The status control of one decision (`group`: the to-do group its row is in). */
  function control(item: Item, group?: string) {
    const { o, d, s } = item, mark = markOf(s), to = next(mark), g = shown(s);
    const btn = h('button', 'dm-toggle', glyph(g));
    btn.type = 'button'; btn.dataset.mark = g === 'changed' ? 'changed' : mark; btn.dataset.focus = 'dm-ok-' + o.id + '/' + d.id;
    const what = d.label + (o.id === ROOM_OBJECT ? ' of the room' : ' of ' + o.label);
    const now = s.s === 'delegated' ? 'assigned' + (s.owner ? ' to ' + s.owner : ', nobody named yet') : g === 'changed' ? 'changed since it was ' + (s.s === 'open' && s.had === 'deficient' ? 'marked deficient' : 'confirmed') : MARK[mark].name;
    const back = s.s === 'open' && g !== 'changed' ? '' : 'Shift-click: unchecked';
    btn.setAttribute('aria-label', 'Status of ' + what + ': ' + now + '. Click: ' + MARK[to].name + (back ? '. ' + back : ''));
    btn.title = now[0]!.toUpperCase() + now.slice(1) + '. Click: ' + MARK[to].name + (back ? '. ' + back : '');
    btn.onclick = e => {
      if (group) stay.set(keyOf(item), group);
      // a click moves the status on: a form of this decision (or of all of the object's) that was open is done with
      if (draft?.object === o.id && (draft.decision === d.id || draft.decision === null)) draft = null;
      if (e.shiftKey) send(o, [d.id], { to: 'open' });
      else {
        send(o, [d.id], { to });
        // a decision found deficient asks what is wrong (optional), unless it has a note already
        if (to === 'deficient' && !s.note) draft = { object: o.id, decision: d.id, kind: 'note', ...(group ? { group } : {}), owner: '', due: '', note: '' };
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
  const stateWord = (p: DesignPrev) => p.s === 'na' ? 'not applicable' : p.s === 'delegated' ? 'assigned' + (p.owner ? ' to ' + p.owner : '') : p.s === 'open' ? 'unchecked' : p.s;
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
  /** The form open where it was opened: under a decision (`d`), or under the object's title (`d` null: all of its decisions).
   *  `had`: what the decisions have now (for all of them: what they have in common). A field is sent only when it was changed,
   *  so that a form over several decisions never writes over what each has; emptied, it is cleared. */
  function form(o: DesignObject, d: Decision | null, had: { note: string; owner: string; due: string; deficient?: boolean }): HTMLElement | null {
    if (draft?.object !== o.id || draft.decision !== (d?.id ?? null)) return null;
    const f = draft, close = () => { draft = null; host.render(); };
    const keep = () => { if (f.group && d) stay.set(o.id + '/' + d.id, f.group); };
    const ids = d ? [d.id] : null;
    const text = h('textarea'); text.value = f.note || had.note; text.maxLength = DESIGN_LIMITS.note; text.rows = 2; text.dataset.focus = 'dm-note';
    text.oninput = () => { f.note = text.value; };
    const changes = (fields: [string, string, string][]) => Object.fromEntries(fields.filter(([, now, was]) => now.trim() !== was).map(([k, now]) => [k, now.trim()]));
    if (f.kind === 'note') {
      text.placeholder = 'What is wrong (optional)';
      const save = action('Save', () => { keep(); draft = null; send(o, ids, { to: 'deficient', ...changes([['note', text.value, had.note]]) }); host.render(); }, undefined, 'rm-primary');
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
      keep(); draft = null;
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
      h('label', 'rm-field', h('span', 'rm-field-label', d ? 'Owner' : 'Owner of all ' + plural(ids?.length ?? countOf(o), 'decision')), owner),
      h('label', 'rm-field dm-due', h('span', 'rm-field-label', 'Due'), due),
      h('label', 'rm-field', h('span', 'rm-field-label', 'Note'), text),
      h('div', 'dm-form-actions', ok, action('Cancel', close)));
  }
  /** A decision's row: status, label and value, the lines under it, Assign. `group`: the to-do group it is shown in (with the
   *  object's name). */
  function row(item: Item, group?: string) {
    const { o, d, s } = item, editing = draft?.object === o.id && draft.decision === d.id;
    const label = group
      ? (() => { const b = h('button', 'dm-pick', h('b', null, o.label), ' · ' + d.label); b.type = 'button'; b.title = 'Show ' + o.label; b.onclick = () => walk(item); return b; })()
      : h('b', 'dm-label', d.label);
    const open = (kind: 'assign' | 'note') => () => { draft = { object: o.id, decision: d.id, kind, ...(group ? { group } : {}), owner: '', due: '', note: '' }; host.render(); };
    const tools: HTMLElement[] = [];
    // Assign only while the decision is assigned (its place in the status cycle)
    if (!editing && s.s === 'delegated') {
      const assign = action(s.owner ? 'Reassign' : 'Assign', open('assign'), undefined, 'rm-text-action dm-assign');
      assign.dataset.focus = 'dm-assign-' + o.id + '/' + d.id; tools.push(assign);
    }
    if (!editing && s.s === 'deficient' && !s.note) { const add = action('Add a note', open('note'), undefined, 'rm-text-action dm-assign'); add.dataset.focus = 'dm-addnote-' + o.id + '/' + d.id; tools.push(add); }
    const had = { note: s.note ?? '', owner: s.owner ?? '', due: s.due ?? '', deficient: s.s === 'deficient' || s.prev?.s === 'deficient' };
    const box = h('div', 'dm-decision' + (s.s === 'na' ? ' dm-na-row' : '') + (current === keyOf(item) ? ' dm-current' : ''), control(item, group),
      h('div', 'dm-body', h('div', 'dm-line', label, ...tools), h('span', 'dm-value', d.value + (s.s === 'na' ? ' · n/a' : '')), ...note(s, d), form(o, d, had)));
    box.dataset.key = keyOf(item);
    return box;
  }

  // ---- walking the list
  /** The to-do groups, in order: changed, deficient, assigned to each owner (nobody named yet first, then the earliest due), unchecked. */
  function groups(items: Item[]): Group[] {
    const by = new Map<string, Item[]>();
    for (const i of items) {
      const g = stay.get(keyOf(i)) ?? groupOf(i);
      if (!g) continue;
      by.set(g, [...by.get(g) ?? [], i]);
      if (g.startsWith('waiting:') && i.s.s === 'delegated' && !titles.has(g)) titles.set(g, i.s.owner?.trim() ? 'Assigned to ' + i.s.owner.trim() : 'Assigned, nobody named yet');
    }
    const byDue = (a: Item, b: Item) => (dueOf(a.s) ?? '9999').localeCompare(dueOf(b.s) ?? '9999');
    const make = (key: string, title: string, status: DesignStatus): Group => {
      const list = by.get(key) ?? [];
      return { key, title, status, list: status === 'open' || status === 'changed' ? list : [...list].sort(byDue), left: list.filter(i => groupOf(i) === key).length };
    };
    // nobody named yet first, then the earliest due
    const waiting = [...by.keys()].filter(k => k.startsWith('waiting:')).map(k => make(k, titles.get(k) ?? 'Assigned', 'waiting'))
      .sort((a, b) => +(b.key === 'waiting:') - +(a.key === 'waiting:') || (dueOf(a.list[0]!.s) ?? '9999').localeCompare(dueOf(b.list[0]!.s) ?? '9999') || a.title.localeCompare(b.title));
    return [make('changed', 'Changed since checked', 'changed'), make('deficient', 'Deficient', 'deficient'), ...waiting, make('open', 'Unchecked', 'open')].filter(g => g.list.length);
  }
  /** Pick a decision's object and highlight the decision. */
  function walk(item: Item) {
    current = keyOf(item);
    if (host.picked() !== item.o.id) host.choose(item.o.id); else host.render();
    queueMicrotask(() => document.querySelector<HTMLElement>('.dm-decisions .dm-current')?.scrollIntoView({ block: 'nearest' }));
  }
  /** The next decision to do after the one walked to last (or the first of the picked object), round the end. */
  function nextToDo(): Item | undefined {
    const order = groups(now().items).flatMap(g => g.list.filter(i => groupOf(i) === g.key));
    if (!order.length) return undefined;
    const at = order.findIndex(i => keyOf(i) === current);
    if (at >= 0) return order[(at + 1) % order.length];
    // nothing walked to yet: the picked object's first, else the top of the list
    const p = host.picked();
    return (p !== ROOM_OBJECT && order.find(i => i.o.id === p)) || order[0];
  }
  function walker() {
    const n = nextToDo(), go = action('Next to do ›', () => { const x = nextToDo(); if (x) walk(x); }, undefined, 'rm-primary dm-next');
    go.dataset.focus = 'dm-next'; go.disabled = !n;
    if (n) go.title = n.o.label + ' · ' + n.d.label;
    return go;
  }

  // ---- the picked object's decisions (its card)
  function decisions(id: string): HTMLElement[] {
    const { objects, items } = now(), o = objects.find(x => x.id === id);
    if (!o) return [];
    const mine = items.filter(i => i.o === o), done = mine.filter(i => settled(i.s)).length;
    const marks = new Set(mine.map(i => markOf(i.s))), mark = marks.size === 1 ? [...marks][0]! : null;
    // all assigned: Assign for all of them, with what they have in common
    const common = (k: 'note' | 'owner' | 'due') => { const v = new Set(mine.map(i => i.s[k] ?? '')); return v.size === 1 ? [...v][0]! : ''; };
    const had = { note: common('note'), owner: mark === 'delegated' ? common('owner') : '', due: mark === 'delegated' ? common('due') : '' };
    const tools: HTMLElement[] = [];
    if (mark === 'delegated' && !(draft?.object === o.id && draft.decision === null)) {
      const all = action(had.owner ? 'Reassign all' : 'Assign all', () => { draft = { object: o.id, decision: null, kind: 'assign', owner: '', due: '', note: '' }; host.render(); }, undefined, 'rm-text-action dm-assign');
      all.dataset.focus = 'dm-assign-' + o.id; tools.push(all);
    }
    const head = h('div', 'dm-head dm-object-head', whole(o, mine, mark), h('h2', 'rm-section-title dm-object-title', o.id === ROOM_OBJECT ? 'Room' : o.label), h('small', null, done + ' of ' + mine.length + ' settled'));
    return [h('section', 'rm-section dm-decisions', head, tools.length ? h('div', 'dm-object-tools', ...tools) : null, form(o, null, had), ...mine.map(i => row(i)))];
  }
  /** The status control of all of an object's decisions: the mark they all have, else mixed (a ring, the share settled green). A click moves
   *  them all on to the next state; mixed, it confirms those not settled (all settled, mixed, counts as confirmed). Shift-click:
   *  all unchecked. */
  function whole(o: DesignObject, mine: Item[], mark: DesignMark | null) {
    const unsettled = mine.filter(i => !settled(i.s)), as: DesignMark | null = mark ?? (unsettled.length ? null : 'confirmed');
    const glyphs = new Set(mine.map(i => shown(i.s))), g: Glyph = glyphs.size === 1 ? [...glyphs][0]! : as === 'confirmed' ? 'ok' : 'half';
    const to = as ? next(as) : 'confirmed', what = o.id === ROOM_OBJECT ? 'the room' : o.label;
    const btn = h('button', 'dm-toggle dm-whole', glyph(g, (mine.length - unsettled.length) / mine.length));
    btn.type = 'button'; btn.dataset.mark = as ?? 'mixed'; btn.dataset.focus = 'dm-whole-' + o.id;
    const now = as ? (mark ? 'all ' + MARK[as].name : 'all settled') : 'mixed, ' + unsettled.length + ' not settled';
    const click = as ? 'all ' + MARK[to].name : 'confirm the ' + unsettled.length + ' not settled';
    btn.setAttribute('aria-label', 'Status of everything of ' + what + ': ' + now + '. Click: ' + click + '. Shift-click: all unchecked');
    btn.title = 'Everything of ' + what + ': ' + now + '. Click: ' + click + '. Shift-click: all unchecked';
    btn.onclick = e => {
      if (draft?.object === o.id) draft = null;
      if (e.shiftKey) send(o, null, { to: 'open' });
      else send(o, as ? null : unsettled.map(i => i.d.id), { to });
      host.render();
    };
    return btn;
  }

  // ---- the review: summary, your name, the to-do list
  function review(): HTMLElement[] {
    const { items, stored } = now(), p = host.picked();
    const done = items.filter(i => settled(i.s)).length, share = items.length ? Math.round(100 * done / items.length) : 100, overdue = items.filter(i => late(i.s)).length;
    const summary = h('span', 'dm-summary-text', h('b', null, done + ' of ' + items.length), ' settled', overdue ? h('span', 'dm-overdue', ' · ' + overdue + ' overdue') : null);
    const gs = groups(items);
    // a pressed group that is gone (its last decision settled) outlines nothing
    for (const k of outlined) if (!gs.some(g => g.key === k)) outlined.delete(k);
    outline(gs);
    // an object picked: the review is one line, the object's decisions come next
    if (p !== null && p !== ROOM_OBJECT) {
      const back = action('‹ All to-dos', () => host.choose(ROOM_OBJECT), undefined, 'rm-text-action dm-back'); back.dataset.focus = 'dm-back';
      return [h('section', 'rm-section dm-review dm-review-compact', h('div', 'dm-head', h('h2', 'rm-section-title', 'Review'), summary), h('div', 'dm-walk', back, walker()))];
    }
    const you = h('input', 'dm-you' + (name.trim() ? '' : ' dm-you-missing')); you.value = name; you.maxLength = DESIGN_LIMITS.by; you.placeholder = 'Your name: it goes with each status you give'; you.autocomplete = 'name'; you.dataset.focus = 'dm-you';
    you.setAttribute('aria-label', 'Your name, stored with each status you give');
    you.oninput = () => { name = you.value; store(NAME_KEY, name.trim()); you.classList.toggle('dm-you-missing', !name.trim()); };
    const bar = h('div', 'dm-bar'); bar.style.setProperty('--done', share + '%'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', share + '% settled');
    const list = h('div', 'dm-todo');
    for (const g of gs) {
      const box = h('details', 'dm-group dm-g-' + g.key.split(':')[0]);
      box.open = unfolded.has(g.key);
      box.addEventListener('toggle', () => {
        if (box.open) unfolded.add(g.key);
        else { unfolded.delete(g.key); for (const [k, v] of stay) if (v === g.key) stay.delete(k); host.render(); }
      });
      const show = h('button', 'dm-show', 'Outline in the views');
      show.type = 'button'; show.setAttribute('aria-pressed', String(outlined.has(g.key))); show.dataset.focus = 'dm-show-' + g.key;
      show.onclick = () => { if (outlined.has(g.key)) outlined.delete(g.key); else outlined.add(g.key); host.render(); };
      const lateHere = g.list.some(i => late(i.s));
      box.append(h('summary', null, pill(g.status, '', lateHere), h('span', 'dm-group-label', g.title), h('small', null, String(g.left))),
        h('div', 'dm-group-body', h('div', 'dm-group-tools', show), ...g.list.map(i => row(i, g.key))));
      list.append(box);
    }
    if (!list.childElementCount) list.append(h('p', 'rm-help', 'Every decision is settled.'));
    // decisions of objects the views do not draw now, and of removed objects
    const hidden = host.hidden(), unseen = items.filter(i => hidden.ids.has(i.o.id) && !settled(i.s)).length;
    if (unseen) list.append(h('p', 'dm-aside', unseen + (unseen === 1 ? ' of them is' : ' of them are') + ' on objects of a layer that is off. ', action('Show them', hidden.show, undefined, 'rm-text-action')));
    const scene = host.scene(), removed = Object.keys(stored).filter(id => id !== ROOM_OBJECT && !scene.instances.some(i => i.id === id));
    if (removed.length) {
      const discard = action('Discard', () => { for (const id of removed) void host.write('design.set', { object: id, to: 'open' }); }, undefined, 'rm-text-action');
      discard.dataset.focus = 'dm-discard';
      list.append(h('p', 'dm-aside', 'Decisions of ' + removed.length + ' removed object' + (removed.length === 1 ? '' : 's') + ' are kept for Undo. ', discard));
    }
    const csv = action('Download decisions (CSV)', download, undefined, 'rm-text-action dm-csv');
    // how the views show the statuses: the objects shaded (with the badges), or the badges alone; and what the marks mean
    const look = h('div', 'dm-look'), shaded = host.shaded();
    look.setAttribute('role', 'group'); look.setAttribute('aria-label', 'How the views show the statuses');
    for (const [on, text, tip] of [[true, 'Colours', 'Shade each object by its status'], [false, 'Badges only', 'Keep the objects’ own colours; a badge over each']] as const) {
      const b = h('button', 'dm-look-option', text); b.type = 'button'; b.title = tip; b.setAttribute('aria-pressed', String(shaded === on)); b.dataset.focus = 'dm-look-' + (on ? 'colours' : 'badges');
      b.onclick = () => { host.shade(on); host.render(); };
      look.append(b);
    }
    const pair = (status: DesignStatus, text: string, left: number | '' = '') => h('span', 'dm-key-item', pill(status, left), text);
    const key = h('p', 'dm-key', pair('deficient', 'deficient'), pair('changed', 'changed'), pair('waiting', 'assigned'), pair('open', 'unchecked', 3), pair('done', 'settled'),
      shaded ? h('span', 'dm-key-note', 'Objects take the same colours; stripes: partly settled') : null);
    return [h('section', 'rm-section dm-review', h('div', 'dm-head', h('h2', 'rm-section-title', 'Review'), look), key,
      h('div', 'dm-summary', summary, bar), you, h('div', 'dm-walk', walker()), list, csv)];
  }
  let outlinedIds = '';
  function outline(groups: Group[]) {
    const ids = new Set(groups.filter(g => outlined.has(g.key)).flatMap(g => g.list.map(i => i.o.id))), key = [...ids].join();
    if (key !== outlinedIds) { outlinedIds = key; host.outline(ids); }
  }

  /** Every decision as CSV: a few lines about the scene, then one row a decision. A cell that a spreadsheet would read as a
   *  formula starts with an apostrophe. */
  function download() {
    const { items } = now(), scene = host.scene(), done = items.filter(i => settled(i.s)).length;
    const cell = (x: string) => { const y = /^[=+\-@\t\r]/.test(x) ? "'" + x : x; return /[",\r\n]/.test(y) ? '"' + y.replaceAll('"', '""') + '"' : y; };
    const lines = [['Scene', scene.name], ['Revision', String(scene.version)], ['Exported', today()], ['Settled', done + ' of ' + items.length], []]
      .map(r => r.map(cell).join(','));
    lines.push(['Object', 'Object id', 'Decision', 'Decision id', 'Value', 'Status', 'Owner', 'Due', 'Overdue', 'Note', 'By', 'Date', 'Was', 'Before'].join(','));
    for (const { o, d, s } of items) {
      const st = s.s === 'open' ? (s.was !== undefined ? 'changed' : 'unchecked') : s.s === 'na' ? 'not applicable' : s.s === 'delegated' ? 'assigned' : s.s;
      const x = s as Partial<{ note: string; by: string; at: string; was: string; prev: DesignPrev }>;
      lines.push([o.label, o.id, d.label, d.id, d.value, st, ownerOf(s) ?? '', dueOf(s) ?? '', late(s) ? 'yes' : '', x.note ?? '', x.by ?? '', x.at ?? '', x.was ?? '', x.prev ? prevText(x.prev).slice('Before: '.length) : ''].map(cell).join(','));
    }
    const a = h('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    a.download = (scene.name || 'scene').replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' decisions.csv';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  return { shows, status, review, decisions, pill };
}
