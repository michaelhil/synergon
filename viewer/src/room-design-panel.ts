// Design mode's panel (loaded when design mode is first switched on): a legend of the five looks with how many objects have
// each (a row pressed outlines those objects in the views and lists them here), and the checklist of the object picked (the
// room when the floor or a wall is picked): its property groups folding out, each property, each group and the whole object
// with a status toggle and a delegate button. The status is clicked through unchecked, confirmed (green), deficient (red),
// not applicable (grey) and back; Shift-click goes straight back to unchecked. Delegating asks for an owner and a note, and is
// written only with Delegate.
// Every change is one design.set command (shared/room-design.ts; one undoable edit of that object).
import { h } from './dom.ts';
import { action, section } from './room-controls.ts';
import { DESIGN_CYCLE, DESIGN_LIMITS, DESIGN_LOOKS, ROOM_OBJECT, designCounts, designLook, designObjects, designOf, propertyKey, propertyState,
  settled, type DesignLook, type DesignMark, type DesignObject, type DesignState, type PropertyState } from '../../shared/room-design.ts';
import type { RoomRelease, RoomScene } from '../../shared/room.ts';

type Args = Record<string, unknown>;
export interface DesignPanelHost {
  /** The scene as this browser lists it (without the assets of a layer that is off). */
  scene(): RoomScene;
  releases(): readonly RoomRelease[];
  /** The placed asset picked, or null (the room, or the list while legend rows are pressed). */
  selected(): string | null;
  choose(id: string | null): void;
  write(id: string, args: Args): Promise<boolean>;
  /** Outline the objects of these looks. */
  outline(rows: ReadonlySet<DesignLook>): void;
  /** Build the panel again (a fold-out, the legend or the delegate form changed). */
  render(): void;
}
const LOOK_NAMES: Record<DesignLook, string> = {
  confirmed: 'All confirmed', deficient: 'Something deficient', partly: 'Partly confirmed', open: 'Nothing confirmed',
  delegated: 'Delegated, nothing confirmed', 'delegated-partly': 'Delegated, partly confirmed',
};
const SVG = 'http://www.w3.org/2000/svg';
type Glyph = 'open' | 'ok' | 'no' | 'na' | 'half' | 'halfNo' | 'dOff' | 'dOn' | 'dHalf';
function glyph(kind: Glyph) {
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'dm-glyph dm-' + kind);
  const add = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); };
  const person = () => { add('circle', { cx: '14.6', cy: '8.6', r: '2.6', class: 'dm-line' }); add('path', { d: 'M10 17.6c.5-2.7 2.3-4.2 4.6-4.2s4.1 1.5 4.6 4.2M4.6 12.4h4.8m-1.9-1.9 1.9 1.9-1.9 1.9', class: 'dm-line' }); };
  if (kind === 'open') add('circle', { cx: '12', cy: '12', r: '8.5', class: 'dm-ring' });
  if (kind === 'ok') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M7.6 12.3l3 3 5.8-6.3', class: 'dm-tick' }); }
  if (kind === 'no') { add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' }); add('path', { d: 'M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8', class: 'dm-tick' }); }
  if (kind === 'na') add('circle', { cx: '12', cy: '12', r: '9.5', class: 'dm-fill' });
  if (kind === 'half' || kind === 'halfNo') { add('circle', { cx: '12', cy: '12', r: '8.5', class: 'dm-ring' }); add('path', { d: 'M12 3.5a8.5 8.5 0 0 1 0 17z', class: 'dm-fill' }); }
  if (kind === 'dOn') { add('circle', { cx: '12', cy: '12', r: '11', class: 'dm-fill' }); person(); }
  if (kind === 'dHalf') { add('circle', { cx: '12', cy: '12', r: '10', class: 'dm-ring' }); person(); }
  if (kind === 'dOff') person();
  return svg;
}
const day = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
const MARK: Record<DesignMark, { glyph: Glyph; name: string }> = {
  open: { glyph: 'open', name: 'unchecked' }, confirmed: { glyph: 'ok', name: 'confirmed' }, deficient: { glyph: 'no', name: 'deficient' }, na: { glyph: 'na', name: 'not applicable' },
};
/** A property's mark on the status toggle (a delegated one is unchecked there: delegating is the other button). */
const markOf = (s: PropertyState): DesignMark => s.s === 'confirmed' || s.s === 'deficient' || s.s === 'na' ? s.s : 'open';
const next = (m: DesignMark) => DESIGN_CYCLE[(DESIGN_CYCLE.indexOf(m) + 1) % DESIGN_CYCLE.length]!;

export function createDesignPanel(host: DesignPanelHost) {
  const rows = new Set<DesignLook>();
  /** Fold-outs that are open: "<object>" (in the list) and "<object>/<group>". */
  const open = new Set<string>();
  /** A delegation being written: where its form is shown, for which properties; nothing is stored before Delegate. */
  let draft: { at: string; object: string; keys: string[]; owner: string; note: string; edit: boolean } | null = null;
  /** The room's checklist opened from the list (picking the floor shows the list while rows are pressed). */
  let roomShown = false;

  /** The objects and their stored states, worked out again only when the scene's objects, room or layers are others. */
  let last: { from: unknown[]; objects: DesignObject[]; stored: Record<string, Record<string, DesignState>> } | undefined;
  function now() {
    const scene = host.scene(), from = [scene.instances, scene.room, scene.layers, host.releases()];
    if (!last || from.some((x, i) => x !== last!.from[i])) last = { from, objects: designObjects(scene, host.releases()), stored: designOf(scene) };
    return last;
  }
  /** Everything the panel shows, for the panel's cache (room-app.ts keep). The text typed into the delegate form is not in it:
   *  the form shows it either way, and a panel built anew for it would lose the caret while somebody types. */
  function shows() {
    const { objects, stored } = now();
    return [objects, stored, host.selected(), [...rows], [...open], draft && { ...draft, owner: '', note: '' }, roomShown];
  }

  function render(): HTMLElement[] {
    const { objects, stored } = now();
    const looks = new Map(objects.map(o => [o.id, designLook(designCounts(stored[o.id], o.groups))]));
    // a draft whose object is gone is left
    if (draft && !objects.some(o => o.id === draft!.object)) draft = null;
    const legend = section('Design mode', h('p', 'rm-help', 'Each object by how many of its design decisions are taken. Click a row to outline those objects and list them.'),
      ...DESIGN_LOOKS.map(look => {
        const n = [...looks.values()].filter(l => l === look).length;
        const row = h('button', 'rm-button dm-row', h('i', 'dm-swatch dm-sw-' + look), h('span', null, LOOK_NAMES[look]), h('b', null, String(n)));
        row.type = 'button'; row.setAttribute('aria-pressed', String(rows.has(look))); row.dataset.focus = 'dm-row-' + look;
        row.onclick = () => { if (rows.has(look)) rows.delete(look); else rows.add(look); host.outline(rows); if (rows.size && host.selected()) host.choose(null); else host.render(); };
        return row;
      }));
    legend.classList.add('dm-legend');
    const chosen = objects.find(o => o.id === host.selected());
    if (chosen || !rows.size) roomShown = false;
    if (chosen) return [legend, checklist(chosen, stored[chosen.id], !!rows.size)];
    if (rows.size && !roomShown) return [legend, list(objects, stored, looks)];
    const room = objects.find(o => o.id === ROOM_OBJECT)!;
    return [legend, checklist(room, stored[room.id], roomShown)];
  }

  // ---- the states of a set of properties, and its controls
  interface Leaf { key: string; label: string; value: string; state: PropertyState }
  const leaves = (o: DesignObject, stored: Record<string, DesignState> | undefined, only?: string): Leaf[] =>
    o.groups.filter(g => only === undefined || g.id === only).flatMap(g => g.properties.map(p => ({ key: propertyKey(g.id, p.id), label: p.label, value: p.value, state: propertyState(stored, g.id, p) })));
  /** `unconfirmed`: those not settled (neither confirmed nor not applicable). */
  const tally = (list: Leaf[]) => {
    const unconfirmed = list.filter(l => !settled(l.state));
    return { confirmed: list.length - unconfirmed.length, unconfirmed, delegated: unconfirmed.filter(l => l.state.s === 'delegated'), deficient: list.filter(l => l.state.s === 'deficient') };
  };
  /** The delegated ones, when every property not settled is delegated to the same owner with the same note. */
  function sameDelegation(list: Leaf[]) {
    const { unconfirmed, delegated } = tally(list);
    if (!delegated.length || delegated.length !== unconfirmed.length) return null;
    const a = delegated[0]!.state as Extract<DesignState, { s: 'delegated' }>;
    return delegated.every(l => { const s = l.state as typeof a; return s.owner === a.owner && (s.note ?? '') === (a.note ?? ''); }) ? delegated : null;
  }
  /** Send one design.set: every property of the object when `keys` are all of them. */
  function send(o: DesignObject, keys: string[], args: Args) {
    const all = leaves(o, undefined).length === keys.length;
    void host.write('design.set', { object: o.id, ...(all ? {} : { properties: keys }), ...args });
  }
  function controls(o: DesignObject, list: Leaf[], what: string, at: string) {
    const { confirmed, unconfirmed, delegated, deficient } = tally(list), all = !unconfirmed.length, allDelegated = !all && delegated.length === unconfirmed.length;
    // the set's mark: the one all of it has; settled throughout counts as confirmed (not applicable acts like it); else mixed
    const marks = new Set(list.map(l => markOf(l.state))), mark: DesignMark | null = marks.size === 1 ? [...marks][0]! : all ? 'confirmed' : null;
    const to = mark ? next(mark) : 'confirmed';
    const tick = h('button', 'dm-toggle', glyph(mark ? MARK[mark].glyph : deficient.length ? 'halfNo' : confirmed ? 'half' : 'open'));
    tick.type = 'button'; tick.setAttribute('aria-pressed', String(all)); tick.dataset.mark = mark ?? 'mixed';
    tick.setAttribute('aria-label', 'Status of ' + what + ': ' + (mark ? MARK[mark].name : 'mixed') + '. Click: ' + MARK[to].name + (mark === 'open' ? '' : '. Shift-click: unchecked'));
    tick.title = (mark ? MARK[mark].name[0]!.toUpperCase() + MARK[mark].name.slice(1) : 'Mixed') + ': click for ' + MARK[to].name + (mark === 'open' ? '' : ', Shift-click for unchecked');
    tick.dataset.focus = 'dm-ok-' + at;
    // mixed: the ones not settled are confirmed (not applicable stays); Shift: all back to unchecked. A state given again
    // keeps its date (the server).
    tick.onclick = e => {
      if (e.shiftKey) { send(o, list.map(l => l.key), { to: 'open' }); return; }
      send(o, (mark ? list : unconfirmed).map(l => l.key), { to });
    };
    const hand = h('button', 'dm-toggle', glyph(allDelegated ? 'dOn' : delegated.length ? 'dHalf' : 'dOff'));
    hand.type = 'button'; hand.disabled = all; hand.setAttribute('aria-pressed', String(allDelegated)); hand.dataset.focus = 'dm-del-' + at;
    hand.setAttribute('aria-label', (allDelegated ? 'Take back the delegation of ' : 'Delegate ') + what);
    hand.title = all ? 'Everything here is confirmed or not applicable' : allDelegated ? 'Delegated: click to take it back' : 'Delegate to someone, with a note';
    hand.onclick = () => {
      if (allDelegated) { send(o, delegated.map(l => l.key), { to: 'open' }); return; }
      draft = { at, object: o.id, keys: unconfirmed.map(l => l.key), owner: '', note: '', edit: false }; host.render();
    };
    return h('span', 'dm-controls', tick, hand);
  }
  /** The delegate form where it was opened, else the line of a delegation held by all of `list` (with Edit). */
  function delegation(o: DesignObject, list: Leaf[] | null, at: string): HTMLElement | null {
    if (draft?.at === at) {
      const d = draft;
      const owner = h('input'); owner.value = d.owner; owner.maxLength = DESIGN_LIMITS.owner; owner.placeholder = 'Name or role'; owner.autocomplete = 'off'; owner.dataset.focus = 'dm-owner';
      const note = h('textarea'); note.value = d.note; note.maxLength = DESIGN_LIMITS.note; note.placeholder = 'What to decide, by when, what it depends on'; note.rows = 3; note.dataset.focus = 'dm-note';
      const ok = action(d.edit ? 'Save' : 'Delegate', () => {
        if (!d.owner.trim()) return;
        draft = null; send(o, d.keys, { to: 'delegated', owner: d.owner.trim(), ...(d.note.trim() ? { note: d.note.trim() } : {}) }); host.render();
      }, undefined, 'rm-primary');
      ok.disabled = !d.owner.trim();
      owner.oninput = () => { d.owner = owner.value; ok.disabled = !d.owner.trim(); };
      note.oninput = () => { d.note = note.value; };
      owner.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } };
      const cancel = action('Cancel', () => { draft = null; host.render(); });
      queueMicrotask(() => { if (owner.isConnected && !d.owner) owner.focus({ preventScroll: true }); });
      return h('div', 'dm-form',
        h('label', 'rm-field', h('span', 'rm-field-label', 'Owner of the decision'), owner),
        h('label', 'rm-field', h('span', 'rm-field-label', 'Note'), note),
        h('div', 'dm-form-actions', ok, cancel, h('small', null, plural(d.keys.length, 'property', 'properties'))));
    }
    if (!list) return null;
    const a = list[0]!.state as Extract<DesignState, { s: 'delegated' }>;
    const edit = action('Edit', () => { draft = { at, object: o.id, keys: list.map(l => l.key), owner: a.owner, note: a.note ?? '', edit: true }; host.render(); }, undefined, 'rm-text-action');
    return h('div', 'dm-delegated', h('span', null, h('b', null, 'Delegated to ' + a.owner), a.note && h('span', 'dm-note', a.note), h('small', null, day(a.at))), edit);
  }

  // ---- the checklist of one object
  function checklist(o: DesignObject, stored: Record<string, DesignState> | undefined, back: boolean) {
    const all = leaves(o, stored), { delegated, deficient } = tally(all), whole = sameDelegation(all);
    const yes = all.filter(l => l.state.s === 'confirmed').length, na = all.filter(l => l.state.s === 'na').length;
    const head = h('div', 'dm-head',
      h('div', 'dm-title', h('span', 'rm-kicker', o.kind === 'room' ? 'Room' : o.kind), h('h3', null, o.label),
        h('small', null, yes + ' of ' + plural(all.length, 'property', 'properties') + ' confirmed' + (na ? ' · ' + na + ' not applicable' : '')
          + (deficient.length ? ' · ' + deficient.length + ' deficient' : '') + (delegated.length ? ' · ' + delegated.length + ' delegated' : ''))),
      controls(o, all, 'everything of ' + o.label, o.id));
    const box = h('section', 'rm-section dm-checklist', ...(back ? [action('Back to the list', () => { if (roomShown) { roomShown = false; host.render(); } else host.choose(null); }, undefined, 'rm-text-action dm-back')] : []), head,
      delegation(o, whole, o.id), ...groups(o, stored, !!whole));
    return box;
  }
  function groups(o: DesignObject, stored: Record<string, DesignState> | undefined, wholeShown: boolean) {
    return o.groups.map(g => {
      const list = leaves(o, stored, g.id), at = o.id + '/' + g.id, n = tally(list).confirmed, buttons = controls(o, list, g.label + ' of ' + o.label, at);
      const here = wholeShown ? null : sameDelegation(list), changed = list.some(l => l.state.s === 'open' && l.state.was !== undefined) || list.some(l => l.state.s === 'deficient');
      const body = h('div', 'dm-group-body', delegation(o, here, at), ...list.map(l => property(o, l, wholeShown || !!here)));
      const summary = h('summary', null, h('span', 'dm-group-label', g.label), h('small', changed ? 'dm-changed' : null, n + '/' + list.length), buttons);
      const box = h('details', 'dm-group', summary, body);
      box.open = open.has(at) || draft?.at.startsWith(at + '/') || draft?.at === at;
      box.addEventListener('toggle', () => { if (box.open) open.add(at); else open.delete(at); });
      // the controls inside the summary act; they do not fold it
      buttons.addEventListener('click', e => e.preventDefault());
      return box;
    });
  }
  function property(o: DesignObject, l: Leaf, delegationShownAbove: boolean) {
    const at = o.id + '/' + l.key, s = l.state;
    const note = delegation(o, s.s === 'delegated' && !delegationShownAbove ? [l] : null, at)
      ?? (s.s === 'confirmed' ? h('small', 'dm-by', 'Confirmed ' + day(s.at))
        : s.s === 'na' ? h('small', 'dm-by', 'Not applicable ' + day(s.at) + (s.note ? ': ' + s.note : ''))
        : s.s === 'deficient' ? h('small', 'dm-changed', 'Deficient ' + day(s.at) + (s.note ? ': ' + s.note : ''))
        : s.s === 'open' && s.was !== undefined ? h('small', 'dm-changed', 'Changed since it was ' + (s.had === 'deficient' ? 'marked deficient' : 'confirmed') + ' (was ' + s.was + ')') : null);
    return h('div', 'dm-property' + (s.s === 'na' ? ' dm-na-row' : ''),
      h('div', 'dm-property-row', h('span', 'dm-property-label', l.label), h('span', 'dm-value', l.value), controls(o, [l], l.label, at)), note);
  }

  // ---- the objects of the pressed legend rows
  function list(objects: DesignObject[], stored: Record<string, Record<string, DesignState>>, looks: Map<string, DesignLook>) {
    const box = h('section', 'rm-section dm-list');
    for (const look of DESIGN_LOOKS) {
      if (!rows.has(look)) continue;
      const mine = objects.filter(o => looks.get(o.id) === look);
      box.append(h('h3', 'dm-list-head', h('i', 'dm-swatch dm-sw-' + look), LOOK_NAMES[look] + ' (' + mine.length + ')'));
      if (!mine.length) box.append(h('p', 'rm-help', 'None.'));
      for (const o of mine) {
        const all = leaves(o, stored[o.id]), n = tally(all).confirmed;
        const show = action('Show', () => { if (o.id === ROOM_OBJECT) { roomShown = true; host.render(); } else host.choose(o.id); }, undefined, 'rm-text-action');
        const summary = h('summary', null, h('span', 'dm-group-label', o.label), h('small', null, n + '/' + all.length), show);
        show.addEventListener('click', e => e.preventDefault());
        const item = h('details', 'dm-group dm-object', summary, h('div', 'dm-group-body', ...groups(o, stored[o.id], false)));
        item.open = open.has(o.id) || !!draft && draft.object === o.id;
        item.addEventListener('toggle', () => { if (item.open) open.add(o.id); else open.delete(o.id); });
        box.append(item);
      }
    }
    return box;
  }

  return { rows, shows, render };
}
