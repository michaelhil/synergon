// The scene editor. The same command endpoint and event stream serve the UI and remote clients.
import { API, apiRoot, publicSite, sceneURL } from './room-paths.ts';
import { earlyFetch } from './room-early.ts';
import { h, link } from './dom.ts';
import { action, ALT_KEY, brand, displayNumber, field, icon, iconAction, metresText, section, select, store, stored, wirePanel, type Glyph } from './room-controls.ts';
import { sliderRow, type SliderSpec, type Drag } from "./room-slider.ts";
import { componentCard, componentPanel, floatingCard, placeFloatingCard, replaceComponentCard, type BeginPoseGesture } from './room-component-card.ts';
import {mountRoomWorkspaceTools} from './room-workspace-tools.ts';
import { roomScope } from './room-scope.ts';
import { mountRoomView } from './room-view.ts';
import { moveGroup } from './room-plan-renderer.ts';
import { readRoomViewLink } from './room-camera-state.ts';
import { createConnection } from './live-connection.ts';
import { DEMO_WORKSPACE, firstNote, forgetScene, hierarchy, lastScene, openDemo, rememberScene, rememberWorkspace, type Place } from './hierarchy.ts';
import { cctColour } from '../../shared/light-colour.ts';
import { editionOf, effectiveLighting, hasRole, PERSON_SELECTION, ROOM_PEOPLE_MAX, seatedAt, type AssetPlace, type RoomJoint, type RoomLighting, type RoomPerson, type RoomPoint, type RoomRef, type RoomRelease } from '../../shared/room.ts';
import { catalogBuilds, view as viewOf, type SceneView } from "../../shared/scene-view.ts";
import { room as roomOfDoc, type SceneDoc } from "../../shared/scene.ts";
import { footprint } from '../../shared/room-geometry.ts';
import { clean, generatedNumber, openingLabel, resizeRoom, ROOM_RULES, roomMinimum, ruleThickness, wallEndWords, wallWords, type RoomPatch, type ShapeOpening, type ShapeWall } from '../../shared/room-shape.ts';
import { personControls, roomOperatorControls } from './room-operator-controls.ts';
import { embeddable, frameAddress, type AppSource, type SceneContent } from '../../shared/room-content.ts';
import { liveStorage, screenKey, siteLabel } from './room-content.ts';
import { sourceRunName } from '../../shared/run-name.ts';
import { CABLING, shownRelease } from './room-cabling.ts';
import { DESIGN, ROOM_OBJECT } from '../../shared/room-design-names.ts';
import { inText, kindName, sceneWords } from '../../shared/scene-words.ts';

type PanelTab = 'layout' | 'measure' | 'assessment';
type Args = Record<string, unknown>;
interface Receipt<T> { ok: boolean; version: number; recorded: number | null; result: T }
interface Distance { metres: number; from: RoomRef & { point: RoomPoint }; to: RoomRef & { point: RoomPoint } }
interface Span { metres: number; edges: [string, string] }
/** measure.clearance: the nearest door's (`door`, its id) approach and clear opening. */
interface Clearance extends Span { opening: Span; door?: string; name?: string; wall?: string; doors?: unknown[] }
/** A scene of the live stream: the scene of parts, as stored (the page derives its view). `undoable`: whether something can be undone. */
type Snapshot = SceneDoc & { undoable?: boolean };
/** A release's kind in words (the library, the object list). */
const kindLabel = (r: RoomRelease) => r.kind === 'station' ? 'Operator station' : r.kind === 'desk' ? (hasRole(r, 'operator') ? 'Operator desk' : 'Desk') : r.kind === 'equipment' ? 'Cabling equipment' : r.kind === 'furniture' ? 'Furniture' : 'Display';
/** What a release is called where people read it: a station by its kind's words ("Operator station"), as its own label is
 *  the modeller's name of the thing it was built from; any other release by its label ("Wall display"). */
const displayName = (r: RoomRelease) => r.kind === 'station' ? kindLabel(r) : r.label;
/** A kind in one plain word, where the kind's words would repeat the name ("Operator desk · Operator desk"). */
const KIND_WORD: Record<RoomRelease['kind'], string> = { station: 'Station', desk: 'Desk', display: 'Display', equipment: 'Equipment', furniture: 'Furniture' };
const shortRelease = (release: RoomRelease) => displayName(release) + ' · v' + release.version + (release.retained ? ' (earlier build)' : '');
/** A label's first letter small in running text ("and task chair"), unless the label starts with a capitalised word ("LED …"). */
/** The desk and the seat workstation.add places, found as the server finds them (server/room-model.ts operatorDesk with a
 *  front edge, plainChair): the first current desk with a front edge, an operator's first; the first current plain seat. */
const DESK_EDGE = 'D_desk_front_edge';
function workstationParts(releases: readonly RoomRelease[]) {
  const desks = releases.filter(r => !r.retained && hasRole(r, 'desk') && r.members.some(m => m.id === DESK_EDGE));
  const desk = desks.find(r => hasRole(r, 'operator')) ?? desks[0], seat = releases.find(r => !r.retained && hasRole(r, 'seat') && !hasRole(r, 'station'));
  return desk && seat ? { desk, seat } : null;
}
/** Lengths as the whole page writes them: to the centimetre, with a point (room-controls.ts metresText). */
const metres = metresText;
/** A room yaw as the panel shows it: wrapped to (−180°, 180°]. */
const wrapped = (yaw: number) => { const w = ((yaw % 360) + 360) % 360; return w > 180 ? w - 360 : w; };
/** The library row of a workstation (a desk and its seat, workstation.add). */
const WORKSTATION = '@workstation';
/** Menu labels drop the modeller's ": lit area" suffix. */
const plainLabel = (label: string) => { const l = label.replace(/:\s*lit area$/i, ''); return l === 'Active screen' ? 'Screen' : l; };

class RoomApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
async function request<T>(url: string, body?: Args): Promise<T> {
  const response = await (body ? fetch : earlyFetch)(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Synergon': '1', 'X-Synergon-Client': 'person' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.ok === false || json === null) {
    // the message only: a refusal's hint is for agents ("Use discover or the command's argument schema"), never shown here
    const error = json?.error;
    throw new RoomApiError(error?.message || 'The server could not complete the request.', response.status);
  }
  return json as T;
}
function errorText(error: unknown) { return error instanceof Error ? error.message : String(error); }
/** A page of its own: the start screen, a missing scene or an error. */
function page(title: string, ...content: (Node | string | false)[]) {
  document.title = title.replace(/\.$/, '') + ' · Synergon';
  document.body.replaceChildren(h('main', 'rm-directory', brand(), h('div', 'rm-directory-main rm-start', h('h1', null, title), ...content)));
}
/** "Open demo": this browser's demo scene, reset to the furnished default on the click (never on a GET), and opened. */
function startButton(label: string, ...beside: Node[]) {
  const error = h('p', 'rm-error'); error.hidden = true; error.setAttribute('role', 'alert');
  const start = action(label, () => {
    start.disabled = true; error.hidden = true; start.querySelector('span')!.textContent = 'Opening the demo…';
    void openDemo().then(scene => location.replace(sceneURL(scene))).catch(e => {
      error.textContent = errorText(e); error.hidden = false; start.disabled = false; start.querySelector('span')!.textContent = label;
    });
  }, undefined, 'rm-primary rm-start-button');
  return h('div', 'rm-start-actions', h('div', 'rm-start-row', start, ...beside), error);
}
export async function startRoomApp() {
  document.body.className = 'room-app'; document.documentElement.classList.remove('page');
  const path = location.pathname.replace(/\/+$/, '');
  // One address for a workspace, project or scene: the server says which scene it opens (link.for).
  if (path.startsWith('/open/')) {
    document.body.replaceChildren(h('main', 'rm-loading', brand(), h('p', null, 'Opening the link…')));
    try {
      const { opens } = await request<{ opens: { scene: { id: string } } }>(API + '/projects/command', { id: 'link.for', args: { id: decodeURIComponent(path.slice('/open/'.length)) } });
      location.replace(sceneURL(opens.scene.id));
    } catch (error) {
      if (error instanceof RoomApiError && [400, 404].includes(error.status)) page('This link is not valid.', h('p', 'rm-help rm-start-text', 'It may be mistyped, or what it pointed to was removed.'), link('Homepage', '/', 'rm-link'));
      else page('Link unavailable', h('p', 'rm-error', errorText(error)), action('Try again', () => location.reload()));
    }
    return;
  }
  const id = path.startsWith('/workspaces/') ? decodeURIComponent(path.slice('/workspaces/'.length)) : '';
  document.body.replaceChildren(h('main', 'rm-loading', brand(), h('p', null, 'Opening your scene…')));
  try {
    if (!id) {
      const last = await lastScene();
      if (last) { location.replace(sceneURL(last)); return; }
      page('Start with the demo', h('p', 'rm-help rm-start-text', 'A furnished control room in 3D. Move, adjust and measure anything in it; it resets each time you open it.'),
        startButton('Open demo', link('Homepage', '/', 'rm-link')));
      return;
    }
    const [scene, { releases }, where, isPublic] = await Promise.all([request<SceneDoc>(apiRoot(id) + '/state'), request<{ releases: RoomRelease[] }>(API + '/catalog'),
      request<Omit<Place, 'scene'> & { readOnly?: string }>(apiRoot(id) + '/meta'), publicSite()]);
    // A demo scene is never the "last scene" and never joins the browser's list of workspaces.
    const demo = where.workspace.id === DEMO_WORKSPACE;
    if (!demo) { rememberScene(scene.id); rememberWorkspace(where.workspace.id); }
    editor(scene, releases, { workspace: where.workspace, project: where.project, scene: { id: scene.id, name: scene.name } }, isPublic, demo, where.readOnly);
  } catch (error) {
    if (id && error instanceof RoomApiError && [400, 404].includes(error.status)) {
      forgetScene(id);
      page('This scene no longer exists.', h('p', 'rm-help rm-start-text', 'Its link may be mistyped, or the scene was removed.'), startButton('Open demo', link('Homepage', '/', 'rm-link')));
      return;
    }
    page('Scene unavailable', h('p', 'rm-error', errorText(error)), action('Try again', () => location.reload()));
  }
}

/** A spot for a new standing person: the free floor nearest the room's centre on a 0.25 m grid, at least 0.6 m from every
 *  asset's footprint and every other person. */
function freeSpotIn(scene: SceneView, releases: Map<string, RoomRelease>) {
  const { width, depth } = scene.room, boxes = scene.assets.flatMap(i => { const r = releases.get(i.release); return r ? [footprint(i, r).vertices] : []; });
  const clear = (x: number, y: number) => boxes.every(v => { const xs = v.map(p => p[0]), ys = v.map(p => p[1]);
    return Math.hypot(Math.max(0, Math.min(...xs) - x, x - Math.max(...xs)), Math.max(0, Math.min(...ys) - y, y - Math.max(...ys))) > .6; })
    && scene.people.every(p => !p.stand || Math.hypot(p.stand.x - x, p.stand.y - y) > .6);
  let best = { x: width / 2, y: depth / 2, heading: 90 }, d = Infinity;
  for (let x = .5; x <= width - .5; x += .25) for (let y = .5; y <= depth - .5; y += .25) {
    const e = Math.hypot(x - width / 2, y - depth / 2); if (e < d && clear(x, y)) { d = e; best = { x, y, heading: 90 }; }
  }
  return best;
}
/** `readOnly`: why the scene opens read-only (a release it names does not verify on this installation). The page is then for
 *  viewing only: no edit is sent (the server refuses them too), the panel's controls and undo are off, nothing in the view can be
 *  dragged into a new place or pose (a drag pans the plan); the scene can still be looked at from every side, in plan and 3D, and selected. */
function editor(first: SceneDoc, releases: RoomRelease[], where: Place, isPublic: boolean, demo: boolean, readOnly?: string) {
  /** The scene's view (shared/scene-view.ts), derived from the scene of parts the server sends, each lock entry standing for
   *  the build the served catalogue lists its release under, as the server reads it. Drafts (a slider's step) derive their own. */
  const viewFrom = (d: SceneDoc) => viewOf(d, catalogBuilds(releases));
  let doc = first, scene = viewFrom(first), selected: string | null = null, member = '', tab: PanelTab = 'layout', library = false;
  let mode: 'plan' | '3d' = 'plan', measurementToken = 0, chosenRelease = WORKSTATION, newLabel = '', chosenWall = '';
  /** Which apps, views and screens live content offers (they come after the page). */
  let listShape = '';
  let undoable = scene.version > 0, addId = '';
  /** The workstation picked as a whole by its row in the object list (its desk is the selection), or null. */
  let pickedGroup: string | null = null;
  /** The panel's Placement of a part of a workstation moves that part alone (else the whole workstation, as a drag does). */
  let placeAlone = false;
  /** The scene's version when the panel was last brought up to date: what its controls show, and so what their edits build on
   *  (a part of the panel kept since an earlier version shows the same as one built now). An edit of someone else in between
   *  is then refused by the server, as before. */
  let shownAt = scene.version;
  const api = apiRoot(scene.id), byRelease = new Map(releases.map(r => [r.id, r]));
  const expanded = new Set<string>(), chosenJoints = new Map<string, string>();
  const from: RoomRef = { part: '', member: 'floor' }, to: RoomRef = { part: '', member: 'floor' };
  const current = () => scene.assets.find(i => i.id === selected);
  /** Whether a placed asset is drawn in this browser now (cabling equipment only while the cabling view is on). */
  const shown = (i: AssetPlace) => shownRelease(byRelease.get(i.release), view.layers());
  /** The scene as listed in this browser: without the assets of a layer that is off. */
  const listed = () => scene.assets.some(i => !shown(i)) ? { ...scene, assets: scene.assets.filter(shown) } : scene;
  const pane = h('aside', 'rm-panel'); pane.id = 'room-controls'; pane.setAttribute('aria-label', 'Scene panel');
  // the panel folds away and back by a tab on its edge (and by a click on its edge, wirePanel)
  const hide = iconAction('Collapse panel', () => {}, 'back'), open = iconAction('Open scene panel', () => {}, 'next');
  hide.classList.add('rm-edge-tab', 'rm-hide'); open.classList.add('rm-edge-tab', 'rm-reopen'); open.setAttribute('aria-controls', pane.id);
  const resize = h('div', 'rm-grip');
  // Workspace, project and scene, then the view's scope (whole scene or one asset): one line of menus at the panel's top.
  const selector = hierarchy({ place: 'editor', here: where, renamed: s => { if (s.id === scene.id) { doc = { ...doc, name: s.name }; scene = { ...scene, name: s.name }; document.title = s.name + ' · Synergon'; } } });
  const home=brand();home.classList.add('rm-home-symbol');
  const scroll = h('div', 'rm-scroll'), stage = h('div', 'room-viewport'), live = h('span', 'rm-live', 'Connecting');
  // the drawing has no heading or footer bar (all its height is the view): its scope, help and status live in the panel
  const scope = roomScope(id => { if (matchMedia('(max-width: 700px)').matches) hide.click(); return focusAsset(id); });
  const railTop=h('div','rm-brand-row',home,h('div','rm-place',selector.node,scope.node));
  const viewHelp = h('span', 'rm-view-help');
  const versionText = h('span', 'rm-version');
  const status = h('div', 'rm-panel-status', viewHelp, h('div', 'rm-status', live, versionText));
  const notice = h('div', 'rm-notice'); notice.hidden = true; notice.setAttribute('role', 'status');
  const drawing = h('main', 'rm-drawing', stage, notice);
  drawing.style.isolation='isolate';
  drawing.tabIndex=-1;
  const tabs = h('div', 'rm-tabs');
  const layoutTab = action('Layout', () => changeTab('layout'), 'layers'), measureTab = action('Measure', () => changeTab('measure'), 'measure');
  const assessTab = action('Assessment', () => changeTab('assessment'));
  tabs.append(layoutTab, measureTab, assessTab);
  // Layout only for now (the owner, 2026-12-07): the tabs are hidden, their panels kept
  tabs.hidden = true;
  // One toggle in the view controls: pressed, the drawing is the 3D view; released, the 2D floor plan.
  const modeToggle = h('button', 'rm-mode-toggle', '3D'); modeToggle.type = 'button'; modeToggle.setAttribute('aria-label', '3D view');
  modeToggle.onclick = () => void setMode(mode === '3d' ? 'plan' : '3d');
  const fit = iconAction('Fit room to view', () => view.fit(), 'fit');
  const undo = iconAction('Undo latest change', () => void write('undo', {}), 'undo');
  const toolbar=h('div','rm-workspace-toolbar');
  const nav=h('div','rm-panel-foot',fit,undo);
  pane.append(railTop,tabs,scroll,h('footer','rm-panel-tools',status,nav,toolbar));
  const shell = h('div', 'rm-shell', pane, resize, hide, drawing, open); document.body.replaceChildren(shell);
  wirePanel(shell, pane, resize, open, hide);
  let placementVersion = scene.version;
  let scopeBefore: string|null=null, roomTab: PanelTab | undefined;
  const view = mountRoomView(stage, {
    onFocusChange: (id,nextMode,picked,part) => {
      if(id && !scopeBefore) roomTab=tab;
      scopeBefore=id;
      mode=nextMode;
      for (const [frame,ref] of popouts) frame.hidden=!!id && ref.asset!==id;
      if (tab==='assessment') assessment?.deactivate();
      tab='layout';library=false;
      syncMode();
      choose(picked ?? id,part);
      if (!id && roomTab) {const restore=roomTab;roomTab=undefined;if(restore!==tab) changeTab(restore);}
      workspaceTools.refresh();
    },
    onSelect: (id, part, additional) => { pickComponent(id, part, additional); },
    // view-only: no handle to drag a joint by
    onAdjust: readOnly ? undefined : (id,values,version) => {
      const item=scene.assets.find(i=>i.id===id), release=item && byRelease.get(item.release);
      const assumed=release?.joints.some(j=>j.assumed && j.locked && Object.hasOwn(values,j.id));
      void write('pose.apply',{part:id,values,...(assumed?{allowAssumed:true}:{})},version);
    },
    // view-only: a drag on an asset or a person pans the plan
    onPersonPlace: readOnly ? undefined : (id, spot) => { void write('person.set', { person: id, stand: spot }, placementVersion).then(ok => { if (!ok) view.setScene(scene, releases); }); },
    // a part of a workstation dragged alone (the panel's switch for the picked part, Alt reversing it) moves to its own place
    // in the room, else its workstation moves
    onPlace: readOnly ? undefined : (id, placement, alone) => { void write('parts.move', alone ? { part: id, ...placement } : dragTo(id, placement), placementVersion).then(ok => { if (!ok) view.setScene(scene, releases); }); },
    onError: message => tell(message, true),
  }, { api: apiRoot(first.id) });
  stage.addEventListener('pointerdown', () => { placementVersion = scene.version; }, true);
  /** Where a drag puts a part: a part inside a workstation moves its workstation, so that the part ends where it was
   *  dragged (DESIGN-v6 section 7); the same parts.move in room coordinates. A drag that turns nothing keeps the
   *  workstation's own turn exactly. */
  function dragTo(id: string, p: { x: number; y: number; yaw: number }): Args {
    const a = scene.byId.get(id), top = a && a.path.length > 1 ? a.path[0]! : undefined;
    if (!a || top === undefined) return { part: id, ...p };
    const at = (scene.tree.parts.get(id)!.part as { at: { pos: number[]; turn?: number } }).at, own = scene.tree.parts.get(top)!.pose!.turn;
    const turn = p.yaw === a.yaw ? own : p.yaw - (at.turn ?? 0), r = turn * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { part: top, x: clean(p.x - (c * at.pos[0]! - s * at.pos[1]!)), y: clean(p.y - (s * at.pos[0]! + c * at.pos[1]!)), yaw: turn };
  }
  async function focusAsset(id:string|null) {
    try { await view.focusAsset(id); }
    catch(error) { tell(errorText(error),true); }
  }
  function syncMode() {
    const focused=view.focusedAsset();
    scope.update(listed(),focused);
    const fitLabel=focused?'Fit asset to view':'Fit room to view';
    fit.title=fitLabel;fit.setAttribute('aria-label',fitLabel);
    modeToggle.dataset.mode = mode;
    modeToggle.setAttribute('aria-pressed', String(mode === '3d'));
    modeToggle.title = mode === '3d' ? '3D view (press for the floor plan)' : 'Floor plan (press for the 3D view)';
    viewHelp.textContent = helpText();
  }
  function helpText() {
    if (view.content.using()) return 'Click outside the screen or press Done to leave';
    // a part of a workstation picked in the plan: what a drag moves (as the panel's switch says), and what the key reverses
    const part = mode === 'plan' && !readOnly ? scene.byId.get(selected ?? '') : undefined;
    if (part && part.path.length > 1) return aloneNow() ? 'Drag moves the ' + partWord(part) + ' alone · Hold ' + ALT_KEY + ' to move the workstation'
      : 'Drag moves the workstation · Hold ' + ALT_KEY + ' to move the ' + partWord(part) + ' alone';
    return mode === 'plan' ? 'Drag to place or pan · Scroll to zoom' : 'Drag to orbit · Scroll to zoom';
  }
  /** The picked part of a workstation moves alone, in the panel's Placement and in the plan (its switch; not while the
   *  workstation is picked by its row). */
  function aloneNow() {
    const a = scene.byId.get(selected ?? '');
    return !!a && a.path.length > 1 && placeAlone && pickedGroup !== a.path[0];
  }
  /** What the switch says, everywhere it shows: the panel, the plan's drag and outline, the status line. */
  function syncAlone() { view.setPlaceAlone(aloneNow()); viewHelp.textContent = helpText(); }
  /** A part of a workstation in running text, by its release's kind (shared/scene-words.ts kindName, the rule its name was
   *  given by): "desk", "task chair"; its label while its release is not known. */
  function partWord(a: AssetPlace) {
    const r = byRelease.get(a.release);
    return r ? inText(kindName(r)) : a.label;
  }
  /** The parts of a workstation as alternatives: "the desk or the task chair". */
  function orWords(top: string) {
    const words = [...new Set(scene.assets.filter(a => a.path[0] === top).map(a => 'the ' + partWord(a)))];
    return words.length > 1 ? words.slice(0, -1).join(', ') + ' or ' + words.at(-1) : words.join('');
  }
  /** The parts of a workstation and who sits in them, in words: "desk, task chair and Operator D". */
  function groupWords(top: string) {
    const parts = scene.assets.filter(a => a.path[0] === top), words = [...parts.map(partWord), ...scene.people.filter(p => parts.some(a => a.id === p.seat)).map(p => p.label)];
    return words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words.at(-1) : words.join('');
  }
  const groupLabel = (top: string) => String((scene.tree.parts.get(top)?.part as { label?: string } | undefined)?.label ?? top);
  /** A workstation picked by its row: its desk (else its first part) is the selection, the plan outlines all of it. */
  function pickWorkstation(top: string) {
    const parts = scene.assets.filter(a => a.path[0] === top), desk = parts.find(a => { const r = byRelease.get(a.release); return !!r && hasRole(r, 'desk'); }) ?? parts[0];
    if (desk) choose(desk.id, '', top);
  }
  async function setMode(next: typeof mode) {
    await view.setView(next);
    mode=view.getView();syncMode();
  }
  /** The viewing check's selection: one finding and one of its eyes, or null when none is selected. The one place the
   *  room learns of it. The picked eye's sight line is the room's measurement (the plan draws it); `shown` is what the
   *  room draws of the check besides: the finding's geometry in the 3D view and in the plan (the zone from the target,
   *  the checked eyes, the angle), with no finding selected the checked eyes of the current result, or nothing. */
  function showFinding(selection: import('./assess-view.ts').FindingSelection | null, shown: import('./assess-room.ts').AssessShown | null) {
    view.setMeasurement(selection ? selection.measurement : null);
    view.setAssessment(shown);
  }
  let assessment: ReturnType<typeof import('./assessment-panel.ts').createAssessmentPanel> | undefined;
  let assessmentLoading = false;
  async function loadAssessment() {
    if (assessmentLoading) return;
    assessmentLoading = true;
    try {
      const { createAssessmentPanel } = await import('./assessment-panel.ts');
      assessment = createAssessmentPanel({workspaceId: first.id, apiRoot: api, getScene: () => scene, showMeasurement: value => view.setMeasurement(value), stage: drawing, showFinding});
      if (tab === 'assessment') renderPanel();
    } catch (error) {
      if (tab === 'assessment') scroll.replaceChildren(h('p', 'rm-error', 'Assessment could not open. ' + errorText(error)),
        action('Retry', () => void loadAssessment()));
    } finally { assessmentLoading = false; }
  }
  // Design mode's panel (room-design-panel.ts), loaded when design mode is first switched on.
  let designPanel: ReturnType<typeof import('./room-design-panel.ts').createDesignPanel> | undefined, designLoading = false;
  async function loadDesign() {
    if (designLoading) return;
    designLoading = true;
    try {
      const { createDesignPanel } = await import('./room-design-panel.ts');
      view.setDesignShaded(stored('synergon.designLook') !== 'badges');
      designPanel = createDesignPanel({ scene: () => scene, releases: () => releases, write: (id, args) => write(id, args), outline: ids => view.setDesignOutline(ids), render: renderPanel,
        shaded: () => view.designShaded(), shade: on => { view.setDesignShaded(on); store('synergon.designLook', on ? 'colours' : 'badges'); },
        picked: designPicked, focused: () => view.focusedAsset(),
        // the objects of a layer that is off (cabling equipment): not drawn, so without a badge
        hidden: () => ({ ids: new Set(scene.assets.filter(i => !shown(i)).map(i => i.id)), show: () => workspaceTools.showCabling(true) }),
        choose: id => {
          if (id === ROOM_OBJECT) { choose(null); return; }
          // an object of a layer that is off (cabling equipment): its layer is shown, so that what is picked can be seen
          const release = byRelease.get(scene.assets.find(i => i.id === id)?.release ?? '');
          if (release?.layer === CABLING && !view.layers().has(CABLING)) workspaceTools.showCabling(true);
          choose(id);
        } });
      renderPanel();
    } catch (error) { scroll.replaceChildren(h('p', 'rm-error', 'Design mode could not open. ' + errorText(error)), action('Retry', () => void loadDesign())); }
    finally { designLoading = false; }
  }
  /** The object design mode's panel shows the decisions of: the picked asset (with a part of it, or focused on it), the
   *  room when nothing is picked, none for a person. */
  function designPicked(): string | null {
    const id = docked?.asset ?? (selected?.startsWith(PERSON_SELECTION) ? null : selected ?? view.focusedAsset());
    if (id === null && selected?.startsWith(PERSON_SELECTION)) return null;
    return id && scene.assets.some(i => i.id === id) ? id : ROOM_OBJECT;
  }
  /** Design mode's review, for the panels that show a part or a focused asset: its head and the objects up to the picked one
   *  (before the card), and the objects after it. */
  function designTop(): { top: HTMLElement[]; rest: HTMLElement[] } {
    const design = view.layers().has(DESIGN) ? designPanel : undefined;
    if (!design) return { top: [], rest: [] };
    const review = keep('design-review', design.shows(), design.review);
    return { top: review.slice(0, 2), rest: review.slice(2) };
  }
  function changeTab(next: typeof tab) { if (tab === 'assessment' && next !== tab) assessment?.deactivate(); tab = next; library = false; renderPanel(); }
  let docked: { asset:string; part:string } | null = null;
  const popouts = new Map<HTMLElement,{asset:string;part:string}>();
  const fitPopouts=new ResizeObserver(()=>{for (const frame of popouts.keys()) placeFloatingCard(frame);});
  fitPopouts.observe(drawing);
  let primaryPopup:HTMLElement|undefined;
  let poseGesture:{card:HTMLElement;accept:(next:SceneView)=>void;cancel:()=>void}|undefined;
  function poseGestureFor(item:AssetPlace,part:string,popup?:HTMLElement):BeginPoseGesture {
    return (card,joints,reset)=>{
      poseGesture?.cancel();
      const started=scene.version;
      const signature=(i:AssetPlace)=>JSON.stringify(joints.map(j=>i.pose[j.id] ?? j.neutral));
      const initial=signature(item);
      let committing=false;
      function stop(revert:boolean,refresh=true) {
        if (poseGesture!==active) return;
        poseGesture=undefined;delete card.dataset.poseGesture;view.clearPosePreview();
        if(revert)reset();
        if (refresh && scene.version!==started && card.isConnected) {
          const replacement=cardFor(item.id,part,popup);
          if (replacement) replaceComponentCard(card.parentElement!,replacement);
        }
      }
      const active={card,cancel:()=>stop(true),accept:(next:SceneView)=>{
        const target=next.assets.find(i=>i.id===item.id && i.release===item.release);
        if (target && signature(target)===initial) return;
        // accept() will rebuild this card from the new authoritative snapshot.
        stop(!committing,false);
        if (!committing) tell('This adjustment changed in another edit. The latest values are shown.',true);
      }};
      poseGesture=active;card.dataset.poseGesture='';
      return {
        update(values) {if (poseGesture===active) view.previewPose(item.id,values);},
        commit(values) {
          if (poseGesture!==active) return;
          if (joints.every(j=>JSON.stringify(values[j.id])===JSON.stringify(item.pose[j.id] ?? j.neutral))) {stop(true);return;}
          committing=true;
          const assumed=joints.some(j=>j.locked && j.assumed);
          const entries=Object.entries(values);
          const single=entries.length===1;
          const args=single ? {part:item.id,member:entries[0][0],value:entries[0][1]} : {part:item.id,values};
          void write(single?'pose.set':'pose.apply',{...args,...(assumed?{allowAssumed:true}:{})},scene.version).then(ok=>stop(!ok));
        },
        cancel:active.cancel,
      };
    };
  }
  function raisePopup(frame:HTMLElement) {
    const ref=popouts.get(frame);
    if (!ref) return;
    popouts.delete(frame); popouts.set(frame,ref);
    let order=4;
    for (const card of popouts.keys()) card.style.zIndex=String(order++);
  }
  function clearPopup(frame:HTMLElement) {
    cancelLayoutDrag?.();
    if (poseGesture && frame.contains(poseGesture.card)) poseGesture.cancel();
    const focused=frame.contains(document.activeElement);
    fitPopouts.unobserve(frame);
    popouts.delete(frame); frame.remove(); if (primaryPopup === frame) primaryPopup=undefined;
    if (focused) ([...popouts.keys()].at(-1) ?? drawing).focus({preventScroll:true});
  }
  function dockPopup(frame:HTMLElement) {
    const ref=popouts.get(frame);
    if (!ref) return;
    clearPopup(frame);
    if (pane.inert) open.click();
    choose(ref.asset,ref.part);
    scroll.querySelector<HTMLElement>('.rm-card-head button')?.focus({preventScroll:true});
  }
  // Layout and body drags only preview locally. Save once on release against the starting revision.
  let cancelLayoutDrag:(()=>void)|undefined;
  function sceneSlider(f:SliderSpec, key:string, save:(value:number)=>Promise<boolean>, change:(draft:SceneView,n:number)=>SceneView|void, preview?:(n:number)=>void) {
    /** back to the scene as saved */
    const restore=()=>{view.clearPosePreview();view.setScene(scene,releases);};
    const field=sliderRow(f,save,(read,reset)=>{
      cancelLayoutDrag?.();
      let frame=0;
      const cancel=()=>{
        cancelAnimationFrame(frame);
        if(cancelLayoutDrag!==cancel)return;
        cancelLayoutDrag=undefined;reset();restore();
      };
      cancelLayoutDrag=cancel;
      const gesture:Drag={
        update(){
          if(!frame && cancelLayoutDrag===cancel)frame=requestAnimationFrame(()=>{
            frame=0;if(!field.row.isConnected){cancel();return;}
            if(preview){preview(read());return;}
            const draft=viewFrom(structuredClone(doc));view.setScene(change(draft,read()) ?? draft,releases,true);
          });
        },
        commit(){
          if(cancelLayoutDrag!==cancel)return;
          cancelAnimationFrame(frame);cancelLayoutDrag=undefined;
          const n=read();
          if(n===f.value){reset();restore();return;}
          void save(n).then(ok=>{if(ok)view.clearPosePreview();else if(!cancelLayoutDrag){reset();restore();}});
        },
        cancel
      };
      return gesture;
    },key+"/"+f.key);
    return field.row;
  }
  function bodySlider(person:string,base:()=>number,f:SliderSpec) {
    return sceneSlider(f,person+"/body",n=>write("person.set",{person,body:{[f.key]:n}},base()),
      (draft,n)=>{const p=draft.people.find(q=>q.id===person);if(p)p.state.body[f.key]=n;});
  }
  /** A standing person's spot: east, north (metres) or facing (degrees), previewed while dragged. */
  function spotSlider(person:string,base:()=>number,f:SliderSpec) {
    return sceneSlider(f,person+"/spot",n=>write("person.set",{person,stand:{[f.key]:n}},base()),
      (draft,n)=>{const st=draft.people.find(q=>q.id===person)?.stand;if(st)(st as unknown as Record<string,number>)[f.key]=n;});
  }
  const personContext=(base:()=>number)=>({scene,base,releases,apiRoot:api,write,details,bodySlider:(p:string,f:SliderSpec)=>bodySlider(p,base,f),spotSlider:(p:string,f:SliderSpec)=>spotSlider(p,base,f)});
  /** The standing person the selection names (PERSON_SELECTION + id), if any. */
  const selectedPerson=()=>selected?.startsWith(PERSON_SELECTION) ? scene.people.find(p=>PERSON_SELECTION+p.id===selected) : undefined;
  function personPanel(person:RoomPerson) {
    const panel=section(person.label,...personControls({...personContext(()=>shownAt),person}));
    panel.prepend(h('p','rm-kicker','Standing person'));
    return panel;
  }
  function cardFor(asset:string, part:string, popup?:HTMLElement):HTMLElement|null {
    const item=scene.assets.find(i=>i.id===asset), release=item && byRelease.get(item.release);
    if (!item || !release) return null;
    const base=scene.version;      // (a card is built anew at every change of the scene, except while someone types in it)
    const close=()=>{if (popup) clearPopup(popup);else {docked=null;choose(asset);}};
    const pop=popup ? undefined : ()=>{docked=null;openPopup(asset,part,false);renderPanel();};
    const dock=popup ? ()=>dockPopup(popup) : undefined;
    function addScopeLink(card:HTMLElement) {
      const owner=card.querySelector<HTMLElement>('.rm-kicker');
      if (owner && view.focusedAsset()!==item!.id) {
        const link=h('button','rm-card-scope',item!.label,icon('next'));
        link.type='button';link.title='Focus on '+item!.label;link.setAttribute('aria-label',link.title);
        link.onclick=()=>void focusAsset(asset);owner.replaceChildren(link);
      }
      return card;
    }
    if (part === '@operator' && seatedAt(scene,asset)) {
      const card=componentPanel(seatedAt(scene,asset)!.label,item,part,close,pop,dock);
      const fields=roomOperatorControls({...personContext(()=>base),item,release,embedded:true});
      card.append(fields);return addScopeLink(card);
    }
    if (!release.members.some(m=>m.id===part)) return null;
    return addScopeLink(componentCard({item,release,part,close,pop,dock,beginGesture:poseGestureFor(item,part,popup),
      screen:screenControls(item,part,popup ? ()=>clearPopup(popup) : undefined),
      edit:(joint,value)=>write('pose.set',{part:asset,member:joint.id,value,...(joint.locked && joint.assumed ? {allowAssumed:true} : {})},base),
      apply:values=>write('pose.apply',{part:asset,values,...(release.joints.some(j=>j.assumed && j.locked && Object.hasOwn(values,j.id))?{allowAssumed:true}:{})},base),
      placement:()=>{if (popup) clearPopup(popup); if (shell.classList.contains('rm-panel-closed')) open.click(); choose(asset);},
    }));
  }
  function openPopup(asset:string,part:string,additional:boolean) {
    if (!additional && primaryPopup) clearPopup(primaryPopup);
    const frame=floatingCard(drawing,popouts.size);
    const card=cardFor(asset,part,frame);
    if (!card) {frame.remove();return;}
    frame.replaceChildren(card);popouts.set(frame,{asset,part});
    frame.setAttribute('aria-label',card.getAttribute('aria-label') ?? card.querySelector('h2')?.textContent ?? 'Controls');
    frame.addEventListener('focusin',()=>raisePopup(frame));
    frame.addEventListener('pointerdown',()=>raisePopup(frame));
    fitPopouts.observe(frame);
    frame.focus({preventScroll:true});
    if (!additional) primaryPopup=frame;
  }
  function hasInspector(item:AssetPlace | undefined, part:string | undefined) {
    if (!item || !part) return false;
    if (part === '@operator') return !!seatedAt(scene,item.id);
    return byRelease.get(item.release)?.members.some(m=>m.id===part) ?? false;
  }
  function pickComponent(id:string|null,part?:string,additional=false) {
    if (id?.startsWith(PERSON_SELECTION)) { if (shell.classList.contains('rm-panel-closed')) open.click(); choose(id); return; }
    const item=scene.assets.find(i=>i.id===id);
    if (!item || !part || !hasInspector(item,part)) {choose(id);return;}
    if (additional || shell.classList.contains('rm-panel-closed')) {
      selected=item.id;member=part;view.select(item.id,part);openPopup(item.id,part,additional);return;
    }
    choose(item.id,part);
  }
  function choose(id: string | null, part = '', group: string | null = null) {
    id ??= view.focusedAsset();
    if (id !== selected) placeAlone = false;
    pickedGroup = group;
    // design mode: another object picked shows its decisions, at the top of the panel
    const other = view.layers().has(DESIGN) && id !== selected;
    selected = id; member = part;
    docked = id && part ? {asset:id,part} : null;
    if (docked) { if (tab === 'assessment') assessment?.deactivate(); tab='layout'; scroll.scrollTop=0; }
    if (tab === 'layout') library = false;
    view.select(selected, member || undefined); view.setPlaceAlone(aloneNow()); renderPanel(); viewHelp.textContent = helpText();
    // design mode: the picked object's fold brought into view
    if (other && tab === 'layout') { if (designPanel) designPanel.reveal(); else scroll.scrollTop = 0; }
  }
  /** A refusal or a warning in the words of this page: no agent's hint, and the ids it names (wall-4, door-2, chair-a) as the panel
   *  names those parts ("north wall", "Door 2", "Chair, desk A"); its first letter a capital. */
  function userWords(text: string) { return sceneWords(text, scene); }
  /** The scene version a notice with Undo announced; a later edit hides that notice (its Undo would mislead). */
  let undoNoticeAt: number | null = null;
  /** `undo`: the recorded version of the edit the notice announces; its Undo undoes exactly that edit. */
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function tell(message: string, error = false, undo?: number, extra?: { label: string; run: () => void }) {
    if (error) message = userWords(message);
    notice.classList.toggle('rm-error', error); notice.classList.remove('rm-notice-top'); notice.setAttribute('role', error ? 'alert' : 'status');
    const undoNow = undo !== undefined ? action('Undo', () => { notice.hidden = true; undoNoticeAt = null; void write('undo', { version: undo }); }, undefined, 'rm-text-action') : null;
    const more = extra ? action(extra.label, extra.run, undefined, 'rm-text-action') : null;
    undoNoticeAt = undo !== undefined ? scene.version : null;
    notice.replaceChildren(h('span', null, message), ...(more ? [more] : []), ...(undoNow ? [undoNow] : []), iconAction('Dismiss message', () => { notice.hidden = true; }, 'close'));
    notice.hidden = false;
    // a notice with Undo goes after 12 s, as other notes do (Undo stays in the panel)
    clearTimeout(noticeTimer);
    if (undo !== undefined) { const shown = notice.firstChild; noticeTimer = setTimeout(() => { if (notice.firstChild === shown) { notice.hidden = true; undoNoticeAt = null; } }, 12_000); }
  }
  function command<T>(id: string, args: Args, expectedVersion?: number) {
    return request<Receipt<T>>(api + '/command', { id, args, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
  }
  async function write(id: string, args: Args, base = scene.version) { return !!await send(id, args, base); }
  /** An edit: its receipt, or null after saying why it was refused. */
  async function send(id: string, args: Args, base = scene.version): Promise<Receipt<unknown> | null> {
    if (readOnly) { tell(readOnly, true); return null; }
    try {
      const reply = await command(id, args, base);
      await reached(reply.version);
      // nothing changed (a value held at its limit): the control that asked may still show what it asked for
      if (reply.recorded === null) kept.clear();
      // what the server warns of (a chair moved away from its desk, say): a notice in this page's words, with Undo, as the
      // edit may not be what was meant
      const warnings = (reply.result as { warnings?: unknown } | null)?.warnings;
      if (Array.isArray(warnings) && warnings.length) tell(userWords(warnings.map(String).join(' ')), false, reply.recorded ?? undefined);
      else notice.hidden = true;
      return reply;
    } catch (error) { kept.clear(); tell(errorText(error), true); return null; }
  }
  /** A content command: its receipt, or null after saying why it was refused. */
  async function contentWrite<T>(id: string, args: Args): Promise<Receipt<T> | null> {
    if (readOnly) { tell(readOnly, true); return null; }
    try {
      const reply = await command<T>(id, args, scene.version);
      await reached(reply.version);
      notice.hidden = true;
      return reply;
    } catch (error) { kept.clear(); tell(errorText(error), true); return null; }
  }
  /** The page shows this version: an edit's receipt can overtake the event that carries its scene, which comes a moment later
   *  on a stream that is open; else, or when it does not come, the scene is asked for. */
  const waiting = new Set<() => void>();
  async function reached(version: number) {
    if (version > scene.version && channel.state().connected)
      await new Promise<void>(done => { const go = () => { if (scene.version >= version) end(); }, end = () => { clearTimeout(timer); waiting.delete(go); done(); }, timer = setTimeout(end, 400); waiting.add(go); });
    if (version > scene.version) await receive({ ...await request<SceneDoc>(api + '/state'), undoable: true });   // an edit of this page brought it there
  }
  /** A scene from the server. After a release of the server it can hold an asset this page's catalogue does not know yet. */
  async function receive(next: Snapshot) {
    // a lock entry whose release no build of the catalogue lists, or an asset whose build it does not know
    // the view is built once per snapshot: here for the check, and handed to accept unless the catalogue changed under it
    let built = next.version > scene.version ? viewFrom(next) : undefined;
    if (next.version >= scene.version && (next.lock.some(p => !releases.some(r => r.releases?.includes(p.digest))) || (built ?? viewFrom(next)).assets.some(i => !byRelease.has(i.release)))) {
      const { releases: now } = await request<{ releases: RoomRelease[] }>(API + '/catalog');
      releases.splice(0, releases.length, ...now);
      for (const r of now) byRelease.set(r.id, r);
      kept.clear();
      built = undefined;
    }
    accept(next, built);
  }
  function afterTyping(container:HTMLElement,refresh:()=>void) {
    const row=container.querySelector<HTMLElement>('[data-typing]');
    if(!row){refresh();return;}
    if(row.dataset.refreshPending)return;
    row.dataset.refreshPending="1";
    row.addEventListener("room-edit-end",()=>queueMicrotask(()=>{if(row.isConnected)refresh();}),{once:true});
  }
  function accept({ undoable: can, ...next }: Snapshot, built?: SceneView) {
    if (next.id !== scene.id || next.version < scene.version) return;
    // at the same revision too: the first event of a stream says it for the scene the page opened with
    if (next.version === scene.version) updateUndo(can);
    // A rename and live lighting values (a simulation's) keep the revision: take the name and the lighting only.
    if (next.version === scene.version) {
      if (next.name !== scene.name) { doc = { ...doc, name: next.name }; scene = { ...scene, name: next.name }; selector.scene(next.name); document.title = next.name + ' · Synergon'; }
      if (JSON.stringify(next.lighting) !== JSON.stringify(scene.lighting)) {
        doc = { ...doc, lighting: next.lighting }; scene = { ...scene, lighting: next.lighting }; view.setScene(scene, releases); lightingChanged();
        if (selected === null) afterTyping(scroll, renderPanel);
      }
      return;
    }
    if (JSON.stringify(next.lighting) !== JSON.stringify(scene.lighting)) queueMicrotask(lightingChanged);
    if (undoNoticeAt !== null && next.version > undoNoticeAt) { notice.hidden = true; undoNoticeAt = null; }
    cancelLayoutDrag?.();
    doc = next; scene = built ?? viewFrom(next);
    poseGesture?.accept(scene);
    if (selected && !current() && !selectedPerson()) { selected = null; member = ''; }
    if (member && !hasInspector(current(),member)) member='';
    for (const [frame, ref] of [...popouts]) {
      const card=cardFor(ref.asset,ref.part,frame);
      if (!card) clearPopup(frame);
      else if (!frame.querySelector('[data-typing]')) replaceComponentCard(frame,card);
      else afterTyping(frame,()=>{
        const latest=cardFor(ref.asset,ref.part,frame);
        if(latest)replaceComponentCard(frame,latest);
      });
    }
    if (docked && !hasInspector(scene.assets.find(i=>i.id===docked!.asset),docked.part)) docked=null;
    view.setScene(scene, releases); view.select(selected, member || undefined); afterTyping(scroll,renderPanel); workspaceTools.refresh(); updateUndo(can);
    for (const go of [...waiting]) go();
  }
  /** Undo is offered while something can be undone: every event of the stream says it. */
  function updateUndo(can = undoable) { undoable = can; undo.disabled = !!readOnly || !undoable || !scene.version; }
  // The token of a stream the server ended at its byte budget, given back once: it shows that this page has read everything, so
  // the old stream's place among the visitor's streams is free at once.
  let resume = '';
  // The release this page came from. After a deploy its other files are not on the server any more (only the live release is), so a
  // page that reconnects to another release loads itself again: at once when nobody sees it, else when they say so, because the
  // live screens begin anew with the page.
  let revision: string | undefined;
  function renewed() {
    if (document.hidden) { location.reload(); return; }
    document.addEventListener('visibilitychange', () => { if (document.hidden) location.reload(); }, { once: true });
    tell('Synergon has been updated.', false, undefined, { label: 'Reload this page', run: () => location.reload() });
  }
  const channel = createConnection({
    url: () => { const token = resume; resume = ''; return api + '/live' + (token && '?resume=' + encodeURIComponent(token)); },
    ended: farewell => { if (typeof farewell?.resume === 'string') resume = farewell.resume; },
    event(name, data, resync) {
      live.textContent = 'Live'; live.classList.add('rm-connected');
      if (name === 'snapshot') void receive(data).catch(error => tell('Could not read the latest layout. ' + errorText(error), true));
      // the token this viewer reports what its screens show with (live screen content, GET …/content's `seen`); a new one
      // with every stream
      else if (name === 'viewer' && typeof data?.viewer === 'string') {
        view.setViewer(data.viewer);
        if (data.revision !== revision) { if (resync) renewed(); revision = data.revision; }
      }
      if (resync) drawing.dataset.resyncs = String(Number(drawing.dataset.resyncs ?? 0) + 1);      // checks
    },
    closed: () => { live.textContent = 'Reconnecting'; live.classList.remove('rm-connected'); },
    unreadable: (_name, error) => tell('Could not read the latest layout. ' + errorText(error), true),
  }, { EventSource, window, document, setTimeout: (f, ms) => window.setTimeout(f, ms), clearTimeout: t => window.clearTimeout(t as number), now: () => Date.now() }, ['snapshot', 'viewer']);
  channel.connect();
  window.addEventListener('pagehide', event => { cancelLayoutDrag?.();poseGesture?.cancel(); channel.disconnect(); if (!event.persisted) view.dispose(); });
  // brought back from the browser's page cache: its stream ended when it went there
  window.addEventListener('pageshow', event => { if (event.persisted) channel.connect(); });
  window.addEventListener('keydown', e => {
    if (e.key==='Escape' && !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey && !document.querySelector('dialog[open]')) {
      if (matchMedia('(max-width: 700px)').matches && pane.contains(e.target as Node)) return;
      const focused=(e.target as HTMLElement)?.closest?.<HTMLElement>('.rm-floating-card');
      const frame=focused ?? [...popouts.keys()].filter(el=>!el.hidden).at(-1);
      if (frame) { e.preventDefault();clearPopup(frame);return; }
    }
    if (e.defaultPrevented || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
    // design mode: Escape lets go of a picked object
    if (e.key === 'Escape' && !e.altKey && !e.ctrlKey && !e.metaKey && view.layers().has(DESIGN) && tab === 'layout' && selected !== null && !view.focusedAsset()) { e.preventDefault(); choose(null); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); if (!undo.disabled) undo.click(); }
  });
  /** Sections the person closed that open by themselves otherwise (Screens). */
  const collapsed = new Set<string>();
  function details(key: string, label: string, children: Node[], hint?: string, openFirst = false) {
    const box = h('details', 'rm-disclosure', h('summary', null, h('span', null, label), hint && h('small', null, hint), icon('chevron')), h('div', 'rm-disclosure-body', ...children));
    box.open = openFirst ? !collapsed.has(key) : expanded.has(key);
    box.addEventListener('toggle', () => {
      if (!box.isConnected) return;
      if (box.open) { expanded.add(key); collapsed.delete(key); } else { expanded.delete(key); collapsed.add(key); }
    });
    return box;
  }
  /** A part of the panel is built again only when what it shows changed: `shows` names all of it, so that one left out is a
   *  control that shows an old value (tools/room-edit-path-check.ts compares the kept panel with one built anew). */
  const kept = new Map<string, { shows: string; nodes: HTMLElement[] }>();
  function keep(part: string, shows: unknown, build: () => HTMLElement[]) {
    const now = JSON.stringify(shows), had = kept.get(part);
    if (had?.shows === now) return had.nodes;
    const nodes = build(); kept.set(part, { shows: now, nodes }); return nodes;
  }
  /** Put these in the panel: a node that stays is not touched, so it keeps its focus and the scrolling. */
  function fill(nodes: HTMLElement[]) {
    const stay = new Set<Node>(nodes);
    for (const old of [...scroll.childNodes]) if (!stay.has(old)) old.remove();
    nodes.forEach((n, i) => { if (scroll.childNodes[i] !== n) scroll.insertBefore(n, scroll.childNodes[i] ?? null); });
  }
  /** The version the shown doorway clearance is of. */
  let clearanceAt = -1, clearanceRead = 0;
  function renderPanel() {
    cancelLayoutDrag?.();
    shownAt = scene.version;
    // a part that left the panel is built anew: its status lines ended with it (statusLine)
    for (const [part, { nodes }] of kept) if (!nodes.every(n => n.isConnected)) kept.delete(part);
    const position = scroll.scrollTop, focus = (document.activeElement as HTMLElement | null)?.dataset.focus;
    layoutTab.setAttribute('aria-pressed', String(tab === 'layout')); measureTab.setAttribute('aria-pressed', String(tab === 'measure'));
    assessTab.setAttribute('aria-pressed', String(tab === 'assessment'));
    undo.disabled = !!readOnly || !undoable || !scene.version;
    scope.update(listed(),view.focusedAsset());
    versionText.textContent = 'Revision ' + scene.version; document.title = scene.name + ' · Synergon';
    selector.scene(scene.name);
    view.setMeasurement(null); ++measurementToken;
    if (tab === 'assessment') {
      if (assessment) scroll.replaceChildren(assessment.render());
      else { scroll.replaceChildren(h('p','rm-help','Opening assessment…')); void loadAssessment(); }
    } else if (tab === 'measure') scroll.replaceChildren(measurePanel());
    else if (docked) {
      const card=cardFor(docked.asset,docked.part);
      // design mode: the part's card after the picked object's fold in the review
      if (card) { replaceComponentCard(scroll,card); const d = designTop(); card.classList.toggle('dm-card', d.top.length > 0); scroll.prepend(...d.top); scroll.append(...d.rest); }
      else {docked=null;renderPanel();return;}
    } else if (view.focusedAsset() && current()) {
      const item=current()!, release=byRelease.get(item.release);
      if (release) { const d = designTop(), card = inspect(item,release,true); for (const n of card) n.classList.toggle('dm-card', d.top.length > 0); scroll.replaceChildren(...d.top, ...card, ...d.rest); }
    } else if (library) scroll.replaceChildren(libraryPanel());
    else {
      const places = listed().assets.map(i => [i.id, i.label, i.release, i.path]), crowd = scene.people.map(p => [p.id, p.label, p.seat, !!p.stand]);
      // the workstations the list nests under, with their labels
      const groups = [...new Set(listed().assets.flatMap(i => i.path.length > 1 ? [i.path[0]!] : []))].map(id => [id, (scene.tree.parts.get(id)?.part as { label?: string } | undefined)?.label]);
      // design mode: the review in place of the list of objects, the picked object's card after its fold in the review
      const design = view.layers().has(DESIGN) ? designPanel ?? null : undefined;
      if (design === null) void loadDesign();
      const review = design ? keep('design-review', design.shows(), design.review) : design === null ? [h('p', 'rm-help', 'Opening design mode…')] : [];
      const addObject = (cls: string) => action('Add object', () => { addId = ''; library = true; renderPanel(); }, 'plus', cls);
      const list = design !== undefined ? keep('objects', ['design'], () => [h('div', 'rm-section dm-add', addObject('rm-text-action'))]) : keep('objects', [places, groups, crowd, selected, member, pickedGroup], () => {
        const rows = h('div', 'rm-object-list');
        rows.append(objectRow('room', 'Room envelope', '', selected === null, () => choose(null)));
        // nested as the scene holds them: a workstation's desk and seat under it, a seat's person under the seat; a
        // workstation's own row picks it as a whole (its desk, the plan outlining all of it)
        let group: string | undefined;
        for (const item of listed().assets) {
          const asset = byRelease.get(item.release), top = item.path.length > 1 ? item.path[0] : undefined;
          if (top !== undefined && top !== group) {
            const whole = pickedGroup === top && scene.byId.get(selected ?? '')?.path[0] === top;
            const row = objectRow('workstation', groupLabel(top), 'Workstation: ' + groupWords(top), whole, () => pickWorkstation(top));
            row.classList.add('rm-object-workstation'); rows.append(row);
          }
          group = top;
          const row = objectRow(asset?.kind ?? 'display', item.label, asset ? shortRelease(asset) : '', selected === item.id && pickedGroup !== top, () => choose(item.id));
          if (top !== undefined) row.classList.add('rm-object-nested');
          rows.append(row);
          for (const p of scene.people) if (p.seat === item.id) {
            const seated = objectRow('person', p.label, 'Seated at ' + item.label, selected === item.id && member === '@operator', () => choose(item.id, '@operator'));
            seated.classList.add(top !== undefined ? 'rm-object-nested2' : 'rm-object-nested'); rows.append(seated);
          }
        }
        return [section('Scene objects', rows, addObject('rm-primary rm-wide'))];
      });
      // the people: seated ones open their station's Operator card, standing ones their own panel
      const people = keep('people', [places, crowd, selected, member], () => {
        const rows = h('div', 'rm-object-list');
        for (const p of scene.people) {
          const host = p.seat !== undefined ? scene.assets.find(i => i.id === p.seat) : undefined;
          rows.append(objectRow('person', p.label, host ? 'Seated at ' + host.label : 'Standing', host ? selected === host.id && member === '@operator' : selected === PERSON_SELECTION + p.id,
            () => host ? choose(host.id, '@operator') : choose(PERSON_SELECTION + p.id)));
        }
        const addPerson = action('Add a standing person', () => void write('person.add', { stand: freeSpot() }, scene.version), 'plus', 'rm-wide');
        return [section('People', rows, ...(scene.people.length < ROOM_PEOPLE_MAX && byRelease.size && releases.some(r => r.people) ? [addPerson] : []))];
      });
      const item = current(), release = item && byRelease.get(item.release), standing = selectedPerson();
      // what the targets and seats in a person's controls are chosen from
      const { width, depth, height } = scene.room, around = [scene.assets.map(i => [i.id, i.label, i.release]), crowd, width, depth];
      const last = standing ? keep('chosen', ['person', standing, around], () => [personPanel(standing)])
        : item && release ? keep('chosen', ['object', item, member, placeAlone, pickedGroup, seatedAt(scene, item.id), around, height, chosenJoints.get(item.id), view.lampCount(item.id), scene.lighting, scene.content, listShape],
          () => { clearanceAt = -1; return inspect(item, release); })
        : keep('chosen', ['room', scene.room, scene.lighting], roomProperties);
      const clearance = item && last.map(n => n.querySelector<HTMLElement>('.rm-clearance')).find(Boolean);
      if (clearance && clearanceAt !== scene.version) { clearanceAt = scene.version; readClearance(item, clearance); }
      const simulation = keep('simulation', [scene.id, scene.content, listShape], simulationSection);
      // design mode, always in this order: the review's head and its objects up to the picked one, that object's card while
      // Edit is folded out, the objects after it; then, unless a filter is on, Add object, the people, the simulations and,
      // nothing picked, the room's card, as without design mode; a person picked, their panel last in any case
      const open = !!design?.chosen(), editing = open && design!.editing();
      for (const n of last) n.classList.toggle('dm-card', editing);
      fill(design === undefined ? [...list, ...people, ...simulation, ...last]
        : [...review.slice(0, 2), ...(editing ? last : []), ...review.slice(2),
          ...(design?.filtered() ? (standing ? last : []) : [...list, ...people, ...simulation, ...(open ? [] : last)])]);
    }
    if (poseGesture && (!poseGesture.card.isConnected || poseGesture.card.closest('[hidden],[inert]'))) poseGesture.cancel();
    scroll.scrollTop = position;
    if (focus) {
      // Operator controls are populated after the avatar's cached definitions resolve.
      const restore = () => {
        if (document.activeElement !== document.body) return;
        const target = [...scroll.querySelectorAll<HTMLElement>('[data-focus]')].find(el => el.dataset.focus === focus);
        target?.focus({preventScroll:true});
      };
      restore();
      queueMicrotask(restore);
    }
  }
  // checks on a local installation: the panel built anew, to compare with the kept one
  if (!isPublic) (window as unknown as Record<string, unknown>).__synergonPanel = () => { kept.clear(); renderPanel(); };
  function objectRow(glyph: Glyph, name: string, info: string, active: boolean, run: () => void) {
    const btn = action(name, run, glyph, 'rm-object-row'); btn.setAttribute('aria-pressed', String(active));
    if (info) { btn.title = info; }
    if (active) btn.append(h('i', 'rm-selected-dot')); return btn;
  }
  const freeSpot = () => freeSpotIn(scene, byRelease);
  function libraryPanel() {
    const panel = h('div', 'rm-section');
    panel.append(h('div', 'rm-section-head', h('h2', 'rm-heading', 'Add object'), iconAction('Close object library', () => { library = false; renderPanel(); }, 'close')));
    if (!releases.length) { panel.append(h('p', 'rm-help', 'No installed releases are available.')); return panel; }
    const picker = h('div', 'rm-library-list'), builds = catalogBuilds(releases);
    const pick = (id: string, label: string, glyph: Glyph, small: string) => {
      const row = action(label, () => { chosenRelease = id; renderPanel(); }, glyph, 'rm-library-row');
      row.setAttribute('aria-pressed', String(chosenRelease === id)); row.querySelector('span')!.append(h('small', null, small));
      if (chosenRelease === id) row.append(icon('check')); picker.append(row);
    };
    // the build a new part of an edition takes here: the scene's own when its lock holds the edition (library.for)
    const buildOf = (r: RoomRelease) => { const locked = scene.lock.find(p => p.id === editionOf(r.id)); return (locked && byRelease.get(builds(locked) ?? '')) || r; };
    const offered = releases.filter(r => !r.retained);
    // a desk and its seat as one part (workstation.add), when the library has a desk with a front edge and a plain seat;
    // the row names the two it places
    const parts = workstationParts(releases), desks = !!parts;
    // ("Desk and task chair · v1", in the shape of the other rows): each part by its kind, as workstation.add names the parts
    if (parts) { const dv = buildOf(parts.desk).version, sv = buildOf(parts.seat).version;
      pick(WORKSTATION, 'Workstation', 'workstation', kindName(parts.desk) + ' and ' + inText(kindName(parts.seat)) + ' · v' + dv + (sv === dv ? '' : ' and v' + sv)); }
    for (const r of offered) {
      const build = buildOf(r), name = displayName(r), kind = kindLabel(r);
      // where an asset is offered in more than one version, the newest says so
      const versions = offered.filter(o => o.asset === r.asset);
      const newest = versions.length > 1 && versions.every(o => Number(o.version) <= Number(r.version));
      pick(r.id, name, r.kind, (kind === name ? KIND_WORD[r.kind] : kind) + ' · v' + build.version + (build !== r ? ', as in this scene' : newest ? ' (newest)' : ''));
    }
    if (chosenRelease === WORKSTATION && !desks) chosenRelease = releases.find(r => !r.retained)?.id ?? '';
    const asset = chosenRelease === WORKSTATION ? undefined : byRelease.get(chosenRelease)!;
    const base = !asset ? 'Workstation' : kindName(asset);
    let no = 1; while (scene.assets.some(i => i.label === base + ' ' + no) || [...scene.tree.parts.values()].some(x => (x.part as { label?: string }).label === base + ' ' + no)) no++;
    const automaticName = base + ' ' + no;
    const input = h('input'); input.type = 'text'; input.maxLength = 80; input.value = newLabel; input.placeholder = automaticName;
    input.dataset.focus = 'library-label'; input.addEventListener('input', () => { newLabel = input.value; });
    const submit = h('button', 'rm-button rm-primary rm-wide', icon('plus'), 'Add to room'); submit.type = 'submit';
    const form = h('form', 'rm-library-form', field('Name', input), submit);
    // Without x and y the server puts it on the free floor, or says that there is none.
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (submit.disabled) return; submit.disabled = true;
      // Keep this identity across a retry if the first reply was interrupted.
      addId ||= (asset ? 'item-' : 'workstation-') + crypto.randomUUID();
      const id = addId, before = scene.version, label = newLabel.trim() || automaticName;
      if (scene.tree.parts.has(id) || await (asset ? write('parts.add', { part: id, label, release: asset.id }, before) : write('workstation.add', { part: id, label }, before))) {
        addId = ''; newLabel = ''; library = false;
        // cabling equipment is drawn only in the cabling view: show it, so that what was added can be seen
        if (asset?.layer === CABLING && !view.layers().has(CABLING)) workspaceTools.showCabling(true);
        // a workstation: its desk is picked
        choose(asset ? id : scene.assets.find(i => i.path[0] === id)?.id ?? null);
      }
      submit.disabled = false;
    });
    panel.append(picker, form); return panel;
  }
  function roomProperties() {
    const { room } = scene;
    const dims = h('div','rm-slider-list');
    /** A step of a room slider: the room resized as room.set resizes it (resizeRoom), drawn from a draft of the scene; a size
     *  the server would refuse keeps the room as it is. */
    const resized=(patch:RoomPatch)=>{const d=structuredClone(doc),r=resizeRoom(roomOfDoc(d),patch);if('room' in r)d.parts.room=r.room;return viewFrom(d);};
    for(const key of ['width','depth','height'] as const) {
      // the width and depth stop at the smallest size that keeps every opening on its wall (roomMinimum, as resizeRoom judges it)
      const value=room[key], low=key==='height'?.01:Math.max(roomMinimum(room,key==='width'?0:1),.01);
      dims.append(sceneSlider({key,label:{width:'Width',depth:'Depth',height:'Height'}[key],value,unit:'m',step:.01,
        low,high:Math.max(low+.01,2*value),min:key==='height'?undefined:low},'room',
        n=>write('room.set',{[key]:n},shownAt),(_,n)=>resized({[key]:n})));
    }
    if(room.outline)dims.append(h('p','rm-help',room.outline.length+' walls · width and depth are the outline\u2019s box and scale it'));
    return [section('Room dimensions',dims), wallsSection(resized), lightingProperties()];
  }
  const wallName=(w:ShapeWall)=>wallWords(w,scene.walls).replace(/^./,c=>c.toUpperCase());
  /** What a door or window of this room measures where the scene sets nothing (roomShape's rule): its sill, and its height
   *  over the sill it has. */
  function standardOf(o:ShapeOpening) {
    const h=scene.room.height, R=ROOM_RULES, sill=o.kind==='door'?0:h*R.window_sill_share;
    const head=o.kind==='door'?Math.min(h*R.door_head_share,R.door_head_max):h*R.window_head_share;
    return {sill,height:head-(o.set.sill?o.sill:sill)};
  }
  /** One line under a value: where it comes from ("Standard (0.10 m)"), and the way back to it when it is set. */
  function sourceLine(text:string,back?:[string,RoomPatch]) {
    return h('div','rm-source',text?h('span','rm-help',text):null,back?action(back[0],()=>void write('room.set',back[1] as Args,shownAt),undefined,'rm-text-action'):null);
  }
  /** The thickness of every wall at once, then every wall (folded): its own thickness and, indented under it, its doors and
   *  windows; then a door or window added on a chosen wall (DESIGN-v6 section 7). A value not set reads as the standard it
   *  is, with its number; a value set offers the way back to what it would be. */
  function wallsSection(resized:(patch:RoomPatch)=>SceneView) {
    const {room}=scene, rule=ruleThickness(room), all=room.wall_thickness, body:HTMLElement[]=[];
    const patch=(id:string,n:number|null):RoomPatch=>({walls:{[id]:{thickness:n}}});
    const thickness=(id:string,value:number,label:string)=>sceneSlider({key:'thickness',label,value,unit:'m',step:.01,low:.01,high:Math.max(.5,2*value),min:.01},'room/'+id+'/thickness',
      n=>write('room.set',patch(id,n) as Args,shownAt),(_,n)=>resized(patch(id,n)));
    body.push(thickness('*',all??rule,'Wall thickness'),
      all===undefined?sourceLine('All walls · standard ('+metres(rule)+')'):sourceLine('All walls',['Use the standard ('+metres(rule)+')',patch('*',null)]));
    const doors=scene.openings.filter(o=>o.kind==='door').length;
    for(const wall of scene.walls){
      // in order along the wall, from the end their places are told from
      const on=scene.openings.filter(o=>o.wall.index===wall.index).sort((p,q)=>q.to-p.to);
      const source=wall.by==='rule'?sourceLine('Standard ('+metres(rule)+')'):wall.by==='room'?sourceLine('Same as all walls ('+metres(all!)+')')
        :sourceLine('',all!==undefined?['Use the all-walls thickness ('+metres(all)+')',patch(wall.id,null)]:['Use the standard ('+metres(rule)+')',patch(wall.id,null)]);
      body.push(details('room/'+wall.id,wallName(wall),[thickness(wall.id,wall.thickness,'Thickness'),source,...on.map(o=>openingBlock(o,resized,doors))],
        [...(on.length?[on.map(openingLabel).join(', ')]:[]),metres(wall.thickness)].join(' · ')));
    }
    // a new door or window on the chosen wall: the server places it (the middle of the wall's longest free stretch, clear of
    // corners, other openings and other doors' swings) or says why it cannot; placed, its wall's fold opens on it and a
    // notice says where it went, with Undo
    if(!scene.walls.some(w=>w.id===chosenWall))chosenWall=scene.walls[0]?.id??'';
    const wallPick=select('Wall for a new door or window',scene.walls.map(w=>({value:w.id,label:wallName(w)})),chosenWall);
    wallPick.onchange=()=>{chosenWall=wallPick.value;};
    const add=(kind:'door'|'window')=>action(kind==='door'?'Door':'Window',()=>{
      const wall=scene.walls.find(w=>w.id===wallPick.value);
      if(!wall)return;
      // the next number after every id of its kind in the scene (its parts, its openings, the decisions kept of removed
      // ones): a new opening is the last of its kind, and the others keep their numbers (ShapeOpening.number)
      const ids=[...scene.tree.parts.keys(),...scene.openings.map(o=>o.id),...Object.keys(doc.design??{})].map(k=>k.toLowerCase());
      const id=kind+'-'+(Math.max(0,...ids.map(k=>generatedNumber(k,kind)??0))+1);
      void send('room.set',{openings:{[id]:{kind,wall:wall.id}}},shownAt).then(r=>{ if(r) added(id,r.recorded); });
    },'plus','rm-text-action');
    const door=add('door'),window=add('window');
    door.setAttribute('aria-label','Add a door');window.setAttribute('aria-label','Add a window');
    body.push(h('div','rm-add-opening',h('p','rm-add-caption','Add a door or window'),
      h('div','rm-add-row',h('label','rm-add-on',h('span',null,'On'),wallPick),door,window)));
    const walls=section('Walls, doors and windows',...body);walls.classList.add('rm-walls');
    return walls;
  }
  /** A door or window just added: its wall's fold opened and scrolled to it, briefly marked, and a notice that says where
   *  it went ("Door 2 added to the west wall, 3.75 m from its south end"), with Undo. */
  function added(id:string,recorded:number|null) {
    const o=scene.openings.find(x=>x.id===id);
    if(!o)return;
    const end=wallEndWords(o.wall,scene.walls), wall=wallWords(o.wall,scene.walls);
    tell(openingLabel(o)+' added to '+(wall.startsWith('wall ')?wall:'the '+wall)+', '+metres(Math.max(0,clean(o.wall.length-o.to)))+' from '+(end.startsWith('the ')?end:'its '+end),false,recorded??undefined);
    const block=[...scroll.querySelectorAll<HTMLElement>('.rm-opening')].find(b=>b.dataset.opening===id), fold=block?.closest('details');
    if(!block||!fold)return;
    fold.open=true; expanded.add('room/'+o.wall.id);
    block.scrollIntoView({block:'nearest'}); block.classList.add('rm-just-added');
    setTimeout(()=>block.classList.remove('rm-just-added'),2000);
  }
  /** A door or window, under its wall: its name and Remove on one line, its place from the wall's left end seen from inside
   *  (named by the compass, wallEndWords), width, height and sill, and where its height and sill come from. A room's only
   *  door cannot be removed. */
  function openingBlock(o:ShapeOpening,resized:(patch:RoomPatch)=>SceneView,doors:number) {
    const {room}=scene, wall=o.wall, sliders=h('div','rm-slider-list'), change=(c:Record<string,number|null>|null):RoomPatch=>({openings:{[o.id]:c}});
    const slider=(key:string,label:string,value:number,low:number,high:number,patch:(n:number)=>RoomPatch)=>sceneSlider({key,label,value,unit:'m',step:.01,low,high,min:low,max:high},'room/'+o.id+'/'+key,
      n=>write('room.set',patch(n) as Args,shownAt),(_,n)=>resized(patch(n)));
    // from the left end seen from inside: the wall's length less the opening's far end
    const left=Math.max(0,clean(wall.length-o.to)), end=wallEndWords(wall,scene.walls);
    sliders.append(slider('from','From '+end,left,0,clean(wall.length-o.width),n=>change({offset:clean(wall.length-n-o.width)})),
      slider('width','Width',o.width,.01,clean(wall.length-o.from),n=>change({width:n})),
      slider('height','Height',o.head-o.sill,.01,clean(room.height-o.sill),n=>change({height:n})));
    if(o.kind==='window')sliders.append(slider('sill','Sill',o.sill,0,clean(o.head-.01),n=>change({sill:n})));
    const only=o.kind==='door'&&doors===1;
    const remove=action('Remove',()=>void write('room.set',change(null) as Args,shownAt),'close','rm-text-action rm-opening-remove');
    remove.setAttribute('aria-label','Remove '+openingLabel(o));
    if(only){remove.disabled=true;remove.title='A room needs at least one door';}
    // the standard height (and sill) while not set; the way back to the standard for what is set
    const std=standardOf(o), unset=[...(o.set.height?[]:['height']),...(o.kind==='window'&&!o.set.sill?['sill']:[])], set=[...(o.set.height?['height']:[]),...(o.kind==='window'&&o.set.sill?['sill']:[])];
    const shownStd=(k:string)=>k+' ('+metres(k==='height'?o.head-o.sill:o.sill)+')';
    const text=unset.length?'Standard '+unset.map(shownStd).join(' and '):'';
    const back:[string,RoomPatch]|undefined=set.length?['Use the standard '+set.join(' and ')+(set.length===1?' ('+metres(set[0]==='height'?std.height:std.sill)+')':''),change({...(o.set.height&&{height:null}),...(o.kind==='window'&&o.set.sill&&{sill:null})})]:undefined;
    const block=h('div','rm-opening',h('div','rm-opening-head',h('strong',null,openingLabel(o)),h('small',null,metres(o.width)+' wide'),remove),sliders,sourceLine(text,back));
    block.dataset.opening=o.id;
    if(only)block.append(h('p','rm-help rm-only-door','A room needs at least one door.'));
    return block;
  }
  // ---- lighting: part of the scene (lighting.set), so agents and simulations can drive it too. Editing it switches this
  // viewer's lighting view on, where the daylight is dimmed and the lights show.
  /** The lighting changed (here or elsewhere): if this viewer is in daylight, mark the lamp button. */
  function lightingChanged() { if (view.display().lighting !== 'lamps') drawing.dispatchEvent(new Event('rv-lighting-changed')); }
  function showLighting() {
    if (view.display().lighting === 'lamps') return;
    view.setDisplay({ ...view.display(), lighting: 'lamps' }); drawing.dispatchEvent(new Event('rv-lighting'));
  }
  function lightingWrite(patch: Args) { showLighting(); return write('lighting.set', patch, scene.version); }
  function lightingSlider(key: string, label: string, value: number, unit: string, step: number, low: number, high: number,
    patch: (n: number) => Args, apply: (n: number, l: RoomLighting) => void, scope = 'lighting') {
    return sceneSlider({ key, label, value, unit, step, low, high, min: low, max: high }, scope, n => lightingWrite(patch(n)),
      (draft, n) => { const l = effectiveLighting(draft); apply(n, l); draft.lighting = l; showLighting(); });
  }
  function toggle(label: string, on: boolean, change: (on: boolean) => void) {
    const box = h('input'); box.type = 'checkbox'; box.checked = on; box.onchange = () => change(box.checked);
    return h('label', 'rm-check', box, label);
  }
  /** A colour that follows the colour temperature unless "Own colour" is ticked. The swatch always shows the colour in use. */
  function colourField(label: string, own: string | null, inUse: string, change: (colour: string | null) => void) {
    const input = h('input'); input.type = 'color'; input.value = own ?? inUse; input.disabled = !own; input.setAttribute('aria-label', label);
    input.onchange = () => change(input.value);
    const box = h('input'); box.type = 'checkbox'; box.checked = !!own; box.onchange = () => change(box.checked ? input.value : null);
    return h('div', 'rm-colour-row', h('span', 'rm-adjust-name', label), input, h('label', 'rm-check', box, 'Own colour'));
  }
  /** The colour a colour temperature shows in the lighting view (a third of the black-body tint, as the viewer draws it). */
  const tempColour = (kelvin: number) => '#' + cctColour(kelvin).map(v => Math.round((v + 2 * (1 - v) / 3) * 255).toString(16).padStart(2, '0')).join('');
  function lightingProperties() {
    const l = effectiveLighting(scene), c = l.ceiling, roomHeight = scene.room.height;
    const ceiling = h('div', 'rm-slider-list',
      lightingSlider('countX', 'Lights across', c.countX, '', 1, 1, 8, n => ({ ceiling: { countX: Math.round(n) } }), (n, x) => { x.ceiling.countX = Math.round(n); }),
      lightingSlider('countY', 'Lights along', c.countY, '', 1, 1, 8, n => ({ ceiling: { countY: Math.round(n) } }), (n, x) => { x.ceiling.countY = Math.round(n); }),
      lightingSlider('height', 'Height', c.height ?? roomHeight, 'm', .01, 1.5, roomHeight,
        n => ({ ceiling: { height: n >= roomHeight - .005 ? null : n } }), (n, x) => { x.ceiling.height = n >= roomHeight - .005 ? null : n; }),
      lightingSlider('intensity', 'Brightness', c.intensity, '', .05, 0, 3, n => ({ ceiling: { intensity: n } }), (n, x) => { x.ceiling.intensity = n; }),
      lightingSlider('spread', 'Spread', c.spread, '', .05, 0, 1, n => ({ ceiling: { spread: n } }), (n, x) => { x.ceiling.spread = n; }),
      lightingSlider('cct', 'Colour temperature', c.cct, 'K', 50, 2200, 8000, n => ({ ceiling: { cct: Math.round(n) } }), (n, x) => { x.ceiling.cct = Math.round(n); }));
    const screens = h('div', 'rm-slider-list',
      lightingSlider('screens', 'Brightness', l.screens.intensity, '', .05, 0, 3, n => ({ screens: { intensity: n } }), (n, x) => { x.screens.intensity = n; }));
    const lamps = h('div', 'rm-slider-list',
      lightingSlider('lamps', 'Brightness', l.lamps.intensity, '', .05, 0, 3, n => ({ lamps: { intensity: n } }), (n, x) => { x.lamps.intensity = n; }));
    return section('Lighting',
      h('p', 'rm-help', 'Shown in the lighting view (the lamp button below the drawing). Visual only, not lux.'),
      details('lighting/ceiling', 'Ceiling lights', [toggle('On', c.on, on => void lightingWrite({ ceiling: { on } })), ceiling,
        h('p', 'rm-help', 'Spread: 0 is a narrow downlight, 1 a wide, diffuse light.'),
        colourField('Colour', c.colour, tempColour(c.cct), colour => void lightingWrite({ ceiling: { colour } }))], c.on ? c.countX + ' × ' + c.countY : 'Off'),
      details('lighting/screens', 'Screens', [toggle('Screens glow and give light', l.screens.on, on => void lightingWrite({ screens: { on } })), screens], l.screens.on ? 'On' : 'Off'),
      details('lighting/lamps', 'Asset lamps', [toggle('On', l.lamps.on, on => void lightingWrite({ lamps: { on } })), lamps,
        colourField('Colour', l.lamps.colour, tempColour(4000), colour => void lightingWrite({ lamps: { colour } }))], l.lamps.on ? 'On' : 'Off'));
  }
  /** An asset's own lamps (for example a desk's downlights and light strip): on, brightness and colour of this asset only. */
  function lampControls(item: AssetPlace) {
    const l = effectiveLighting(scene), own = l.parts?.[item.id] ?? {};
    const on = own.on ?? l.lamps.on, level = own.intensity ?? l.lamps.intensity, colour = own.colour !== undefined ? own.colour : l.lamps.colour;
    const list = h('div', 'rm-slider-list', lightingSlider('level', 'Brightness', level, '', .05, 0, 3,
      n => ({ part: item.id, lamps: { intensity: n } }), (n, x) => { x.parts = { ...x.parts, [item.id]: { ...x.parts?.[item.id], intensity: n } }; }, item.id + '/lamps'));
    return details(item.id + '/lamps', 'Lamps', [toggle('On', on, v => void lightingWrite({ part: item.id, lamps: { on: v } })), list,
      colourField('Colour', colour, tempColour(4000), v => void lightingWrite({ part: item.id, lamps: { colour: v } }))], on ? 'On' : 'Off');
  }
  function inspect(item: AssetPlace, release: RoomRelease, isolated=false) {
    const prefix = item.id + '/';
    // a part of a workstation: Placement moves the whole workstation (as a drag in the plan does), or the part alone; the
    // panel says which, and how the plan moves the part alone
    const top = (scene.byId.get(item.id)?.path ?? []).length > 1 ? scene.byId.get(item.id)!.path[0]! : undefined;
    const alone = top === undefined || (placeAlone && pickedGroup !== top);
    const placement=h('div','rm-slider-list');
    for(const key of ['x','y','yaw'] as const){
      const turn=key==='yaw';
      // the turn shown wrapped to (−180°, 180°]; what is stored and read elsewhere is the unwrapped room yaw
      placement.append(sceneSlider({key,label:turn?'Turn':key.toUpperCase(),value:turn?wrapped(item.yaw):item[key],unit:turn?'°':'m',step:turn?1:.01,
        low:turn?-180:0,high:turn?180:scene.room[key==='x'?'width':'depth']},prefix+'placement'+(alone?'':'/group'),
        n=>write('parts.move',alone?{part:item.id,[key]:n}:dragTo(item.id,{x:item.x,y:item.y,yaw:item.yaw,[key]:n}),shownAt),
        (draft,n)=>{draft.assets.find(i=>i.id===item.id)![key]=n;},
        n=>{const now=scene.byId.get(item.id);if(now)view.previewPlacement(alone?{...now,[key]:n}:[...moveGroup(scene.assets,now,{...now,[key]:n}).values()]);}));
    }
    const what: HTMLElement[] = [];
    if (top !== undefined) {
      const word = partWord(item), name = groupLabel(top);
      if (pickedGroup !== top) {
        // which of the two Placement moves: the whole workstation, or this part alone
        const choice = (label: string, on: boolean) => { const b = action(label, () => { placeAlone = on; kept.delete('chosen'); syncAlone(); renderPanel(); }, undefined, 'rm-segment'); b.setAttribute('aria-pressed', String(placeAlone === on)); return b; };
        const moves = h('div', 'rm-segmented', choice('Whole workstation', false), choice(word[0]!.toUpperCase() + word.slice(1) + ' alone', true));
        moves.setAttribute('role', 'group'); moves.setAttribute('aria-label', 'Placement moves');
        what.push(moves);
      }
      // one sentence that follows the switch: what the fields and a drag in the plan move, and what the key reverses
      what.push(h('p', 'rm-help rm-moves', pickedGroup === top ? 'Drag in the plan to move all of ' + name + ' (' + groupWords(top) + '); hold ' + ALT_KEY + ' to move ' + orWords(top) + ' alone.'
        : alone ? 'Drag in the plan to move the ' + word + ' alone; hold ' + ALT_KEY + ' to move the whole workstation.'
        : 'Drag in the plan to move the whole workstation; hold ' + ALT_KEY + ' to move the ' + word + ' alone.'));
    }
    const inspector = section('Placement', ...what, placement);
    const controls = h('div', 'rm-detail-group');
    // live screen content first and open: the asset's screens are what people come here for
    const screens = screensSection(item);
    if (screens && isolated) controls.append(screens);
    const parts = release.members.filter(m => m.kind==='part');
    if (parts.length) {
      const pick = select('Selected component', [{ value: '', label: 'Whole object' }, ...(seatedAt(scene,item.id) ? [{value:'@operator',label:seatedAt(scene,item.id)!.label}] : []), ...parts.map(m => ({ value: m.id, label: plainLabel(m.label) }))], member);
      pick.onchange = () => choose(item.id, pick.value);
      controls.append(details(prefix + 'components', 'Components', [field('Selected component', pick)], String(parts.length)));
    }
    const joints = release.joints.filter(j => !j.locked || j.assumed);
    if (joints.length) {
      const joint = joints.find(j => j.id === chosenJoints.get(item.id)) ?? joints[0];
      const picker = select('Adjustment', joints.map(j => ({ value: j.id, label: j.label || j.id })), joint.id);
      picker.onchange = () => { chosenJoints.set(item.id, picker.value); expanded.add(prefix + 'joints'); renderPanel(); };
      controls.append(details(prefix + 'joints', 'Adjustments', [field('Joint', picker), jointForm(item, joint)], String(joints.length)));
    }
    if (view.lampCount(item.id)) controls.append(lampControls(item));
    if (release.seat) controls.append(roomOperatorControls({...personContext(()=>shownAt),item,release}));
    const versions = select('Installed release', releases.filter(r => !r.retained || r.id === release.id).map(r => ({ value: r.id, label: shortRelease(r) })), release.id);
    const swap = action('Swap release', () => {
      void write('parts.swap', { part: item.id, release: versions.value }, shownAt).then(ok => { if (!ok) { versions.value = item.release; swap.disabled = true; } });
    }); swap.disabled = true; versions.onchange = () => { swap.disabled = versions.value === item.release; };
    const remove = action('Remove object', () => void write('parts.remove', { part: item.id }, shownAt), 'remove', 'rm-danger');
    controls.append(details(prefix + 'release', 'Asset release', [field('Installed release', versions), h('div', 'rm-object-actions', swap, remove)], 'v' + release.version));
    if (isolated) {
      controls.append(details(prefix+'placement','Room placement',[...what, placement]));
      return [section('Asset controls',controls)];
    }
    const clearance = h('div', 'rm-clearance');      // read by renderPanel, at every version: any change of the room can narrow a way
    return [inspector, ...(screens ? [h('div', 'rm-detail-group rm-live-group', screens)] : []), section('Doorway clearance', clearance), controls];
  }
  // ---- live screen content: the object's Screens section, the screen card's Shows and View, the hover hint
  const content = view.content;
  /** Status lines on screen now; each updates itself when a screen's state changes and leaves when it is gone. */
  const liveLines = new Set<() => void>();
  content.onChange(() => {
    const l = content.list();
    const shape = l ? JSON.stringify([l.editable, l.apps.map(a => [a.id, a.items.map(i => [i.id, i.views.length])]), l.screens.map(x => x.part + '/' + x.screen + ':' + x.offered)]) : '';
    if (shape !== listShape) {
      listShape = shape; afterTyping(scroll, renderPanel);
      for (const [frame, ref] of popouts) { const card = cardFor(ref.asset, ref.part, frame); if (card && !frame.querySelector('[data-typing]')) replaceComponentCard(frame, card); }
    }
    for (const line of [...liveLines]) line();
    // in Use: the footer says how to leave, and a notice must not cover the screen
    if (viewHelp.textContent !== helpText()) viewHelp.textContent = helpText();
    if (content.using() && !notice.hidden && !notice.classList.contains('rm-error')) notice.hidden = true;
  });
  const sceneContent = (): SceneContent => scene.content && typeof scene.content === 'object' ? scene.content : { sources: {}, shows: {} };
  /** The address as the server will store it, remembered so that this browser loads it at once. */
  function rememberTyped(raw: string) {
    const l = content.list();
    if (!l) return;
    const a = frameAddress(embeddable(raw.trim()), { mode: l.mode, self: location.origin, apps: l.apps, publicSites: l.publicSites, typed: true });
    if (a.ok) liveStorage.addTyped(a.href);
  }
  function addressField(part: string, screen: string | undefined, current: string) {
    const input = h('input'); input.type = 'url'; input.placeholder = 'https://…'; input.value = current; input.maxLength = 2048;
    input.setAttribute('aria-label', 'Web address'); input.dataset.focus = 'live-url/' + part + '/' + (screen ?? '');
    const go = h('button', 'rm-button rm-primary', 'Load'); go.type = 'submit';
    const form = h('form', 'rm-live-address', input, go);
    form.addEventListener('submit', e => {
      e.preventDefault(); const url = input.value.trim(); if (!url) return;
      rememberTyped(url);
      void contentWrite<{ assigned: { screen: string }[] }>('content.show', { part, ...(screen ? { screen } : {}), url }).then(r => {
        // without a named screen the server picks the largest: say which
        const at = r?.result.assigned[0]?.screen;
        if (r && !screen && at) tell(siteLabel(embeddable(url)) + ' on ' + screenLabel(part, at), false, r.recorded ?? undefined);
      });
    });
    return form;
  }
  type Act = { label: string; run: () => void };
  type Worst = { line: string; act?: Act; also?: Act; detail?: string; live?: boolean };
  const screenLabel = (part: string, screen: string) => plainLabel(content.list()?.screens.find(x => x.part === part && x.screen === screen)?.label ?? screen);
  const sourceLabel = (id: string) => { const src = sceneContent().sources[id]; return src?.kind === 'page' ? siteLabel(src.url) : src?.label ?? id; };
  /** A fresh run for an app source, with a notice whose Undo brings the earlier run back. */
  function restart(source: string) {
    void contentWrite('content.restart', { source }).then(r => {
      if (r) tell('Restarted ' + sourceLabel(source) + '. A fresh run starts within 30 s.', false, r.recorded ?? undefined);
    });
  }
  /** One sentence for a set of screens, with at most one action. */
  function statusOf(keys: string[], card = false): Worst | null {
    if (!keys.length) return null;
    if (!content.enabled()) return { line: content.offWhy() === 'closed'
      ? 'Live screen content was turned off for this browser: the page closed while showing it, as a phone does when its memory runs out (Settings).'
      : 'Live screen content is off for this browser (Settings).' };
    const states = keys.map(k => [k, content.state(k)] as const).filter(([, s]) => s) as [string, NonNullable<ReturnType<typeof content.state>>][];
    if (!states.length) return { line: 'Starting…' };
    const find = (...names: string[]) => states.filter(([, s]) => names.includes(s.state));
    const bad = find('not_allowed');
    if (bad.length) return { line: 'Not allowed here' };
    const ended = find('ended', 'refused');
    if (ended.length) {
      const source = sourceOf(ended[0]![0]);
      const again = source && sceneContent().sources[source]?.kind === 'app' ? { label: 'Restart', run: () => restart(source) } : undefined;
      // Synergon's own sentence; the app's line only as a smaller detail, and only when it reads as one.
      // A refusal may pass (a busy app, a missing tile): Retry reloads those screens; Restart stays on the card.
      const refused = find('refused');
      if (refused.length) return { line: 'This view could not start.', detail: refused[0]![1].text,
        act: { label: 'Retry', run: () => { for (const [k] of refused) content.retry(k); } }, also: card ? again : undefined };
      return { line: 'The scenario has ended.', detail: ended[0]![1].text, act: again };
    }
    const silent = find('not_answering');
    if (silent.length) return { line: 'Not answering', act: { label: 'Retry', run: () => { for (const [k] of silent) content.retry(k); } } };
    const asking = find('awaiting_click');
    if (asking.length) {
      const host = asking[0]![1].host, origin = host ? (() => { try { return new URL(sceneSourceUrl(asking[0]![0]) ?? '').origin; } catch { return ''; } })() : '';
      return { line: 'Content from ' + (host ?? 'another site'), act: origin && content.interactive() ? { label: 'Show', run: () => content.accept(origin) } : undefined };
    }
    // A screen whose page has been reconnecting for a while shows a plate, and is not counted as live.
    const quiet = find('waiting').length, total = states.length;
    if (quiet) return { line: total === 1 ? 'Reconnecting…' : 'Reconnecting on ' + quiet + ' of ' + total + ' screens' };
    const showing = find('showing').length;
    if (showing === total) return { line: total === 1 ? 'Live' : 'Live on ' + total + ' screens', live: true };
    const starting = total - showing;
    return { line: total === 1 ? 'Starting…' : 'Starting… on ' + starting + ' of ' + total + ' screens' };
  }
  const showOf = (key: string) => { const [part, screen] = key.split('/'); return sceneContent().shows[part!]?.[screen!]; };
  const sourceOf = (key: string) => showOf(key)?.source;
  const sceneSourceUrl = (key: string) => { const s = sourceOf(key), src = s ? sceneContent().sources[s] : undefined; return src?.kind === 'page' ? src.url : undefined; };
  function statusLine(keys: () => string[], card = false) {
    const box = h('div', 'rm-live-status'); box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
    const paint = () => {
      if (!box.isConnected && box.dataset.mounted) { liveLines.delete(paint); return; }
      const w = statusOf(keys(), card);
      box.hidden = !w;
      if (!w) { box.replaceChildren(); return; }
      const text = h('span', 'rm-live-line'); text.textContent = w.line;
      box.classList.toggle('rm-live-on', !!w.live);
      const detail = w.detail ? h('small', 'rm-live-detail') : null;
      if (detail) detail.textContent = w.detail!;
      box.replaceChildren(text, ...[w.act, w.also].filter((a): a is Act => !!a).map(a => action(a.label, a.run, undefined, 'rm-text-action')), ...(detail ? [detail] : []));
    };
    liveLines.add(paint); paint(); queueMicrotask(() => { box.dataset.mounted = '1'; });
    return box;
  }
  const appItems = () => (content.list()?.apps ?? []).filter(a => a.items.length);
  function screensSection(item: AssetPlace) {
    const l = content.list();
    const offered = l?.screens.filter(x => x.part === item.id && x.offered) ?? [];
    if (!l || !offered.length) return null;
    const c = sceneContent(), shows = c.shows[item.id] ?? {};
    const shown = offered.filter(x => shows[x.screen]).map(x => screenKey(item.id, x.screen));
    const sources = [...new Set(Object.values(shows).map(s => s.source))].map(id => [id, c.sources[id]] as const).filter(([, s]) => s);
    const app = sources.find(([, s]) => s!.kind === 'app') as readonly [string, AppSource] | undefined;
    const page = sources.find(([, s]) => s!.kind === 'page');
    const pick = h('select'); pick.setAttribute('aria-label', 'Screens'); pick.dataset.focus = 'live-screens/' + item.id;
    pick.add(new Option('Built-in pictures', 'builtin'));
    for (const a of appItems()) {
      const group = h('optgroup'); group.label = a.label;
      for (const i of a.items) group.append(new Option(i.label, 'item:' + a.id + '/' + i.id));
      pick.append(group);
    }
    pick.add(new Option('Web address…', 'url'));
    pick.value = app ? 'item:' + app[1].app + '/' + app[1].item : page ? 'url' : 'builtin';
    const body: Node[] = [field('Shows', pick)];
    const address = addressField(item.id, undefined, page && page[1]!.kind === 'page' ? page[1]!.url : '');
    address.hidden = pick.value !== 'url';
    pick.onchange = () => {
      if (pick.value === 'url') { address.hidden = false; address.querySelector('input')?.focus(); return; }
      address.hidden = true;
      if (pick.value === 'builtin') { void contentWrite('content.clear', { part: item.id }); return; }
      const [appId, itemId] = pick.value.slice(5).split('/');
      spread(item, appId!, itemId!);
    };
    body.push(address);
    // (Built-in pictures in the menu removes the content; no separate Remove, which could read as removing the asset)
    if (app) body.push(h('div', 'rm-live-actions', action('Restart', () => restart(app[0]), undefined, 'rm-text-action')));
    body.push(statusLine(() => offered.filter(x => sceneContent().shows[item.id]?.[x.screen]).map(x => screenKey(item.id, x.screen))));
    void shown;
    return details(item.id + '/screens', 'Screens', body, app ? app[1].label : page ? 'Web address' : 'Built-in', true);
  }
  /** An app item over all of an asset's screens; the notice offers Look (when they face away, it says so) and Undo. */
  function spread(item: AssetPlace, appId: string, itemId: string) {
    const label = content.list()?.apps.find(a => a.id === appId)?.items.find(i => i.id === itemId)?.label ?? itemId;
    void contentWrite<{ assigned: { part: string; screen: string }[] }>('content.show', { part: item.id, item: itemId, app: appId }).then(async r => {
      if (!r || !r.result.assigned.length) return;
      const keys = r.result.assigned.map(a => screenKey(a.part, a.screen)), n = keys.length;
      // the frames are placed at the next renders: look then whether any of these screens can be seen
      for (let i = 0; i < 3; i++) await new Promise(f => requestAnimationFrame(f));
      const seen = keys.some(k => content.inView(k));
      tell(label + ' on ' + (n === 1 ? '1 screen' : n + ' screens') + ' of ' + item.label + (seen ? '' : ' (they face away from this view)'),
        false, r.recorded ?? undefined, view.focusedAsset() === item.id ? undefined : { label: 'Look', run: () => void focusAsset(item.id) });
    });
  }
  /** The Shows, View, status and Use controls of one offered screen (its component card). `leave` closes a floating
   *  card once Use has begun, so the screen is not covered by it. */
  function screenControls(item: AssetPlace, part: string, leave?: () => void): HTMLElement | undefined {
    const l = content.list(), place = l?.screens.find(x => x.part === item.id && x.screen === part);
    if (!l || !place?.offered) return undefined;
    const c = sceneContent(), show = c.shows[item.id]?.[part], key = screenKey(item.id, part);
    const source = show ? c.sources[show.source] : undefined;
    const pick = h('select'); pick.setAttribute('aria-label', 'Shows'); pick.dataset.focus = 'live-shows/' + key;
    pick.add(new Option('Built-in picture', 'builtin'));
    const inScene = Object.entries(c.sources);
    if (inScene.length) {
      const group = h('optgroup'); group.label = 'In this scene';
      for (const [id] of inScene) group.append(new Option(sourceLabel(id), 'source:' + id));
      pick.append(group);
    }
    for (const a of appItems()) {
      const items = a.items.filter(i => !inScene.some(([, s]) => s.kind === 'app' && s.app === a.id && s.item === i.id));
      if (!items.length) continue;
      const group = h('optgroup'); group.label = a.label;
      for (const i of items) group.append(new Option(i.label, 'item:' + a.id + '/' + i.id));
      pick.append(group);
    }
    pick.add(new Option('Web address…', 'url'));
    pick.value = show ? 'source:' + show.source : 'builtin';
    const address = addressField(item.id, part, source?.kind === 'page' ? source.url : '');
    address.hidden = true;
    pick.onchange = () => {
      if (pick.value === 'url') { address.hidden = false; address.querySelector('input')?.focus(); return; }
      address.hidden = true;
      if (pick.value === 'builtin') void contentWrite('content.clear', { part: item.id, screen: part });
      else if (pick.value.startsWith('source:')) void contentWrite('content.show', { part: item.id, screen: part, source: pick.value.slice(7) });
      else { const [appId, itemId] = pick.value.slice(5).split('/'); void contentWrite('content.show', { part: item.id, screen: part, item: itemId, app: appId }); }
    };
    const box = h('div', 'rm-live-screen', field('Shows', pick), address);
    if (source?.kind === 'app' && show) {
      const views = l.apps.find(a => a.id === source.app)?.items.find(i => i.id === source.item)?.views ?? [];
      const viewPick = select('View', views.map(v => ({ value: v.id, label: v.label })), show.view);
      viewPick.dataset.focus = 'live-view/' + key;
      viewPick.onchange = () => void contentWrite('content.show', { part: item.id, screen: part, source: show.source, view: viewPick.value });
      box.append(field('View', viewPick));
    }
    if (show) {
      box.append(statusLine(() => sceneContent().shows[item.id]?.[part] ? [key] : [], true));
      if (content.interactive()) {
        const use = action('Use', () => {
          if (content.using() === key) { content.done(); return; }
          content.use(key);
          if (content.using() === key) leave?.();
        }, 'cursor', 'rm-live-use');
        const sync = () => { if (!use.isConnected && use.dataset.mounted) { liveLines.delete(sync); return; }
          const s = content.state(key), active = content.using() === key;
          use.disabled = !active && !(s?.operable && s.state === 'showing');
          use.setAttribute('aria-pressed', String(active));
          use.querySelector('span')!.textContent = active ? 'Done' : 'Use';
          use.title = active ? 'Leave this screen' : use.disabled ? 'Not showing yet' : 'Operate this screen: click, drag and scroll in it. Done or a click outside leaves.'; };
        liveLines.add(sync); sync(); queueMicrotask(() => { use.dataset.mounted = '1'; });
        box.append(use);
      }
      // starting from one screen: offer the whole asset when the item has more views and the asset more screens
      const others = l.screens.filter(x => x.part === item.id && x.offered);
      const views = source?.kind === 'app' ? l.apps.find(a => a.id === source.app)?.items.find(i => i.id === source.item)?.views.length ?? 0 : 0;
      if (source?.kind === 'app' && others.length > 1 && views > 1 && others.some(x => c.shows[item.id]?.[x.screen]?.source !== show.source))
        box.append(action('Spread over all ' + others.length + ' screens of ' + item.label, () => spread(item, source.app, source.item), undefined, 'rm-text-action rm-live-spread'));
    }
    return box;
  }
  // ---- the scene's simulation: an app's item (scenario) on the scene's screens, a fresh run or one joined
  /** What the Simulation section has chosen (kept across rebuilds of the panel). */
  const simulation = { app: '', item: '', join: false, runs: null as null | 'loading' | 'failed' | AppRun[], code: '' };
  interface AppRun { name: string; item: string; started?: string; clock?: string; state?: string; watchers?: number }
  const shortCode = (name: string) => name.slice(0, 4) + '…' + name.slice(-4);
  const clockText = (iso?: string) => typeof iso === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso) ? iso.slice(11, 16) : '';
  function simulationSection(): HTMLElement[] {
    const l = content.list();
    const apps = (l?.apps ?? []).filter(a => a.items.length);
    if (!l || !apps.length || !l.screens.some(x => x.offered)) return [];
    if (l.editable === false) return [section('Simulation', h('p', 'rm-help', 'Simulations cannot be started in the shared example. Open your own demo to run one.'))];
    const c = sceneContent(), body = h('div', 'rm-sim');
    // what runs now: one block per app source
    for (const [id, src] of Object.entries(c.sources)) {
      if (src.kind !== 'app') continue;
      const app = apps.find(a => a.id === src.app), code = sourceRunName(scene.id, src.run) ?? '';
      const keys = () => Object.entries(sceneContent().shows).flatMap(([i, screens]) => Object.entries(screens).filter(([, v]) => v.source === id).map(([k]) => screenKey(i, k)));
      const codeBox = h('input', 'rm-sim-code'); codeBox.readOnly = true; codeBox.value = code; codeBox.setAttribute('aria-label', 'Run code');
      codeBox.title = 'Another scene joins this run with this code'; codeBox.onfocus = () => codeBox.select();
      const copy = action('Copy', () => { void navigator.clipboard?.writeText(code).then(() => tell('Run code copied.'), () => codeBox.select()); }, undefined, 'rm-text-action');
      body.append(h('div', 'rm-sim-run', h('strong', null, (app?.label ?? src.app) + ' · ' + src.label),
        statusLine(keys),
        ...(code ? [field('Run code', h('div', 'rm-sim-row', codeBox, copy))] : []),
        h('div', 'rm-live-actions', action('Restart', () => restart(id), undefined, 'rm-text-action'),
          action('Stop', () => stopSimulation(src.app, src.label), undefined, 'rm-text-action'))));
    }
    // start or join
    if (!apps.some(a => a.id === simulation.app)) { simulation.app = apps[0]!.id; simulation.item = ''; }
    const app = apps.find(a => a.id === simulation.app)!;
    if (!app.items.some(i => i.id === simulation.item)) simulation.item = app.items[0]!.id;
    const appPick = select('App', apps.map(a => ({ value: a.id, label: a.label })), app.id); appPick.dataset.focus = 'sim-app';
    const itemPick = select('Scenario', app.items.map(i => ({ value: i.id, label: i.label })), simulation.item); itemPick.dataset.focus = 'sim-item';
    const joinBox = h('div', 'rm-sim-join'); joinBox.hidden = !simulation.join;
    const paintJoin = () => {
      const runs = simulation.runs, rows: Node[] = [];
      if (runs === 'loading') rows.push(h('p', 'rm-help', 'Reading the runs of ' + app.label + '…'));
      else if (runs === 'failed') rows.push(h('p', 'rm-help', app.label + ' did not list its runs. Paste a run code instead.'));
      else if (runs && !runs.length) rows.push(h('p', 'rm-help', 'No run of ' + app.label + ' is loaded now.'));
      else if (runs) for (const run of runs) {
        const item = app.items.find(i => i.id === run.item);
        const bits = [shortCode(run.name), item?.label ?? run.item, clockText(run.clock), run.state ?? '', typeof run.watchers === 'number' ? run.watchers + ' watching' : ''].filter(Boolean);
        const row = action(bits.join(' · '), () => startSimulation(app.id, run.item, run.name), undefined, 'rm-sim-pick');
        row.disabled = !item; row.title = item ? 'Join this run' : 'This installation does not offer this scenario';
        rows.push(row);
      }
      const input = h('input'); input.type = 'text'; input.placeholder = 'Run code'; input.value = simulation.code; input.maxLength = 64;
      input.setAttribute('aria-label', 'Run code to join'); input.dataset.focus = 'sim-code';
      input.addEventListener('input', () => { simulation.code = input.value; });
      const go = h('button', 'rm-button', 'Join'); go.type = 'submit';
      const form = h('form', 'rm-live-address', input, go);
      form.addEventListener('submit', e => {
        e.preventDefault();
        const code = input.value.trim().toLowerCase();
        if (!/^[a-z2-7]{26}$/.test(code)) { tell('A run code is 26 letters and digits (a to z, 2 to 7).', true); return; }
        startSimulation(app.id, simulation.item, code);
      });
      joinBox.replaceChildren(...rows, form);
    };
    const listRuns = async () => {
      const path = app.items.find(i => i.id === simulation.item)?.runs ?? app.items.find(i => i.runs)?.runs;
      if (!path) { simulation.runs = []; paintJoin(); return; }
      simulation.runs = 'loading'; paintJoin();
      try {
        const r = await fetch(new URL(path, app.origin).href, { cache: 'no-store', credentials: 'omit' });
        const json = r.ok ? await r.json() as unknown : null;
        simulation.runs = Array.isArray(json) ? json.filter((x): x is AppRun => !!x && typeof x === 'object' && typeof x.name === 'string' && /^[a-z2-7]{26}$/.test(x.name) && typeof x.item === 'string') : 'failed';
      } catch { simulation.runs = 'failed'; }
      if (joinBox.isConnected) paintJoin();
    };
    appPick.onchange = () => { simulation.app = appPick.value; simulation.item = ''; simulation.runs = null; kept.delete('simulation'); renderPanel(); if (simulation.join) void listRuns(); };
    itemPick.onchange = () => { simulation.item = itemPick.value; };
    const start = action('Start new', () => startSimulation(app.id, simulation.item), 'plus', 'rm-primary');
    const join = action('Join…', () => {
      simulation.join = !simulation.join; joinBox.hidden = !simulation.join; join.setAttribute('aria-pressed', String(simulation.join));
      if (simulation.join) void listRuns();
    }, undefined, 'rm-sim-join-toggle');
    join.setAttribute('aria-pressed', String(simulation.join));
    paintJoin();
    if (simulation.join && simulation.runs === null) void listRuns();
    body.append(field('App', appPick), field('Scenario', itemPick), h('div', 'rm-sim-row', start, join), joinBox);
    return [section('Simulation', body)];
  }
  /** Start an item (scenario) on the scene's screens, or join a run; the notice offers Undo. */
  function startSimulation(app: string, item: string, join?: string) {
    const label = content.list()?.apps.find(a => a.id === app)?.items.find(i => i.id === item)?.label ?? item;
    void contentWrite<{ assigned: unknown[] }>('simulation.start', { app, item, ...(join ? { join } : {}) }).then(r => {
      if (!r) return;
      simulation.join = false; simulation.code = '';
      const n = r.result.assigned.length;
      tell((join ? 'Joined ' : 'Started ') + label + (n ? ' on ' + (n === 1 ? '1 screen' : n + ' screens') : ': no free screen shows it'), false, r.recorded ?? undefined);
    });
  }
  function stopSimulation(app: string, label: string) {
    void contentWrite('simulation.stop', { app }).then(r => {
      if (r) tell('Stopped ' + label + '. Its screens show their built-in pictures again.', false, r.recorded ?? undefined);
    });
  }
  // "Double-click to use" next to the pointer over an operable live screen
  const hint = h('div', 'rm-live-hint', 'Double-click to use'); hint.hidden = true; hint.setAttribute('aria-hidden', 'true');
  stage.append(hint);
  let pointer: [number, number] = [0, 0], pressed = false;
  const placeHint = () => {
    const key = content.hovered();
    hint.hidden = !key || pressed || !!content.using();
    if (!hint.hidden) { hint.style.left = pointer[0] + 'px'; hint.style.top = pointer[1] + 'px'; }
  };
  stage.addEventListener('pointermove', e => { const r = stage.getBoundingClientRect(); pointer = [e.clientX - r.left, e.clientY - r.top]; pressed = e.buttons !== 0; placeHint(); });
  stage.addEventListener('pointerleave', () => { hint.hidden = true; });
  content.onChange(placeHint);
  function jointForm(item: AssetPlace, joint: RoomJoint) {
    const value = item.pose[joint.id] ?? joint.neutral, angular = joint.type !== 'prismatic';
    const units = angular ? '°' : 'm', scale = angular ? 180 / Math.PI : 1;
    const axes = joint.type === 'ball' ? ['Roll', 'Pitch', 'Yaw'] : [angular ? 'Angle' : 'Position'];
    const values = Array.isArray(value) ? value : [value];
    const offsets = Array.isArray(joint.neutral) ? joint.neutral : [0];
    const form=h('div','rm-slider-list');
    axes.forEach((label,index)=>{
      const low=(joint.lower+offsets[index])*scale,high=(joint.upper+offsets[index])*scale;
      const next=(n:number)=>Array.isArray(value)?value.map((v,i)=>index===i?n/scale:v):n/scale;
      form.append(sceneSlider({key:String(index),label,unit:units,value:values[index]*scale,low,high,min:low,max:high,
        step:Math.min(angular ? .1 : .001,(high-low)/200||1)},item.id+'/joint/'+joint.id,
        n=>write('pose.set',{part:item.id,member:joint.id,...(joint.locked && joint.assumed?{allowAssumed:true}:{}),value:next(n)},shownAt),
        (draft,n)=>{draft.assets.find(i=>i.id===item.id)!.pose[joint.id]=next(n);},
        n=>view.previewPose(item.id,{[joint.id]:next(n)})));
    });
    const reset = action('Restore neutral position', () => void write('pose.set', { part: item.id, member: joint.id, value: null }), undefined, 'rm-text-action');
    reset.disabled = !(joint.id in item.pose);
    return h('div', 'rm-joint-controls', form, h('p', 'rm-help', (joint.type === 'ball' ? 'From neutral ' : 'Range ') + displayNumber(joint.lower * scale, 2) + ' to ' + displayNumber(joint.upper * scale, 2) + (angular ? '' : ' ') + units), reset);
  }
  function describeEdge(edge: string) {
    const [id, side] = edge.split('/');
    // a door's threshold and jambs, named by the door: "Door west jamb" while the room has one door, else "Door 2 west jamb"
    const door = scene.openings.find(o => o.kind === 'door' && o.id === id);
    if (door) return (scene.openings.filter(o => o.kind === 'door').length === 1 ? 'Door' : openingLabel(door)) + ' ' + (side ?? '').replaceAll('-', ' ');
    const item = scene.assets.find(i => i.id === id);
    return (item?.label ?? id) + ' · ' + (side ?? '').replaceAll('.', ' ').replaceAll('-', ' ');
  }
  function readClearance(item: AssetPlace, target: HTMLElement) {
    const read = ++clearanceRead, version = scene.version;
    target.setAttribute('aria-live', 'polite'); if (!target.firstChild) target.textContent = 'Measuring…';
    void command<Clearance>('measure.clearance', { part: item.id }).then(({ result, version: readVersion }) => {
      if (read !== clearanceRead || version !== readVersion) return;
      const stat = (label: string, value: Span) => {
        const reading = h('strong', null, metres(value.metres)); reading.title = value.metres + ' m';
        return h('div', 'rm-reading', h('span', null, label), reading);
      };
      const edge = (label: string, span: Span) => h('p', 'rm-edges', h('b', null, label), span.edges.map(describeEdge).join(' ↔ '));
      // with more than one door: which door these are of (the nearest, by its approach)
      // with several doors, which one the numbers are for: the server's name and wall ("Door 2", "west wall"), else the scene's
      const doors = scene.openings.filter(o => o.kind === 'door'), door = doors.length > 1 ? doors.find(o => o.id === result.door) : undefined;
      const name = result.name ?? (door && openingLabel(door)), wall = result.wall ?? (door && wallWords(door.wall, scene.walls));
      const nearest = doors.length > 1 && name ? [h('p', 'rm-help rm-nearest-door', 'Nearest door: ' + name + (wall ? ' (' + wall + ')' : ''))] : [];
      target.replaceChildren(...nearest, stat('Door approach', result), stat('Clear opening', result.opening), details('clearance/edges', 'Bounding edges', [edge('Door approach', result), edge('Clear opening', result.opening)]));
    }).catch(error => { if (read === clearanceRead) target.textContent = errorText(error); });
  }
  function measurePanel() {
    const panel = h('div', 'rm-section', h('h2', 'rm-heading', 'Point to point'));
    if (!scene.assets.length) {
      panel.append(h('p', 'rm-help', 'Add an object to measure its points and doorway clearance.'), action('Add object', () => { tab = 'layout'; addId = ''; library = true; renderPanel(); }, 'plus', 'rm-primary'));
      return panel;
    }
    const first = current() ?? scene.assets[0], second = scene.assets.find(i => i.id !== first.id) ?? first;
    const resolve = (ref: RoomRef, fallback: AssetPlace, allowEye: boolean) => {
      const item = scene.assets.find(i => i.id === ref.part) ?? fallback;
      const release = byRelease.get(item.release);
      const points = (release?.members ?? []).filter(m => m.id !== 'floor').map(m => ({ value: m.id, label: m.label }));
      const choices = [{ value: 'floor', label: 'Floor anchor' }, ...points];
      if (allowEye && seatedAt(scene,item.id)) choices.splice(1, 0, { value: '@eye', label: 'Seated eye' });
      ref.part = item.id; if (!choices.some(p => p.value === ref.member)) ref.member = 'floor';
      return choices;
    };
    const endpoint = (ref: RoomRef, label: string, fallback: AssetPlace, eye: boolean) => {
      const choices = resolve(ref, fallback, eye);
      const object = select(label + ' object', scene.assets.map(i => ({ value: i.id, label: i.label })), ref.part);
      const point = select(label + ' point', choices, ref.member);
      object.onchange = () => { ref.part = object.value; ref.member = 'floor'; renderPanel(); };
      point.onchange = () => { ref.member = point.value; renderPanel(); };
      return h('fieldset', 'rm-endpoint', h('legend', null, label), field('Object', object), field('Point', point));
    };
    const a = endpoint(from, 'From', first, true), b = endpoint(to, 'To', second, false);
    const output = h('div', 'rm-distance', h('span', null, 'Spatial distance'), h('output', null, 'Measuring…'));
    panel.append(a, b, output);
    const token = measurementToken, version = scene.version, eye = from.member === '@eye';
    void command<Distance>(eye ? 'person.measure' : 'measure.distance', eye ? { person: seatedAt(scene, from.part)?.id ?? '', to } : { from, to }).then(reply => {
      if (token !== measurementToken || reply.version !== version) return;
      const { result } = reply;
      const value = output.querySelector('output')!; value.textContent = metres(result.metres); value.title = result.metres + ' m';
      view.setMeasurement({ points: [result.from.point, result.to.point], parts:[result.from.part,result.to.part], label: metres(result.metres) });
    }).catch(error => { if (token === measurementToken) output.querySelector('output')!.textContent = errorText(error); });
    return panel;
  }
  // A demo opens in the lighting view, so a visitor sees the room lit by its screens and lamps; the lamp button turns
  // it off as usual. Own scenes open as before, in daylight.
  if (demo) view.setDisplay({ ...view.display(), lighting: 'lamps' });
  // The cabling view switched (room-workspace-tools.ts): an asset it hides is no longer selected or focused.
  drawing.addEventListener('rv-layers', () => {
    const focused = scene.assets.find(i => i.id === view.focusedAsset());
    if (focused && !shown(focused)) void focusAsset(null);
    const chosen = current();
    if (chosen && !shown(chosen)) { for (const [frame, ref] of [...popouts]) if (ref.asset === chosen.id) clearPopup(frame); choose(null); }
    else renderPanel();
  });
  const workspaceTools=mountRoomWorkspaceTools({host:toolbar,cameraHost:drawing,leading:[modeToggle],view,getScene:()=>scene,setMode,select:choose,command,write,notify:tell,apiRoot:api});
  // A link without a view opens the scene in 3D.
  view.setScene(scene,releases); void setMode(readRoomViewLink(location.hash)?.mode ?? '3d').then(()=>workspaceTools.restoreLink()); renderPanel();      // (Undo: the stream's first event)
  // A scene that names a release this installation cannot verify says so, and stays said until it is dismissed. A demo says
  // each time it opens that it resets; a public scene says once that it is the visitor's own and shared by its link.
  const note = readOnly ? '' : demo ? 'This demo resets each time you open it from the homepage. Your changes here are not kept.'
    : isPublic && firstNote() ? 'This is your scene. Changes save automatically. Anyone with the link can open it.' : '';
  if (note) {
    tell(note); notice.classList.add('rm-notice-top');
    setTimeout(() => { if (notice.querySelector('span')?.textContent === note) notice.hidden = true; notice.classList.remove('rm-notice-top'); }, 12000);
  }
  if (readOnly) {
    tell(readOnly, true); notice.classList.add('rm-notice-top');
    scroll.inert = true; undo.disabled = true; shell.classList.add('rm-view-only');
  }
}
