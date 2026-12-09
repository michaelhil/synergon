// The asset renderer: renderer, model loading, visibility, joints, cameras, and the programmatic interface (`window.viewer`, driven by
// the render tools and, as the address's parameters, by app.ts, which lists them).
//
// Model frame (manifest, joints, cameras): metres, Z up, X forward, Y to the operator's left.
// three.js world is Y up; the GLB root node carries the conversion (x, y, z) -> (x, z, -y).
//
// Drawing is on demand: a frame is drawn only after `invalidate()` (something changed) or while the
// camera is still gliding. An idle page draws nothing.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { poseFromRest, limitViolation, type JointValue, type Trs } from '../../shared/pose.ts';
import type { Manifest, ManifestComponent, ManifestJoint, PhotoCamera, Box } from '../../shared/manifest.ts';
import { UNITS } from '../../shared/words.ts';

export type Opts = Record<string, unknown>;
interface JointState { def: ManifestJoint; obj: THREE.Object3D; rest: Trs; value: JointValue }
type Change = 'joints' | 'view';

export const Q = new URLSearchParams(location.search);
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const el = (tag: string, cls?: string | null, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fromRoot = (p: string) => (/^([a-z][a-z0-9+.-]*:|\/)/i.test(p) ? p : `/${p}`).replace(/\/+$/, '');
// the asset is named by the page's address; the server that serves the page names its own asset when the address does not (tools/serve.ts)
const ASSET_DIR = fromRoot(Q.get('asset') ?? 'asset'), ASSET = Q.get('name') ?? '';
/** Extension points, so the engine need not know the person module (person/index.ts):
 *  onApply runs when `apply` finishes resetting the page (with the URL options). */
export const hooks = {
  onApply: [] as ((o: Opts) => void)[],
  /** runs at the start of every drawn frame (the person module advances its pose here, person/index.ts) */
  beforeRender: [] as (() => void)[],
  /** the operator's eye when a person sits in the seat (person/index.ts): model frame, or null for the rig's own eye point */
  operatorGaze: [] as (() => number[] | null)[],
  operatorEye: [] as (() => number[] | null)[],
};
const CAMERAS_URL = `/private/evidence/${ASSET}/cameras.json`;   // each asset's solved photo cameras (tools/serve.ts answers for the first asset's, kept at the top of private/evidence/)
export const DEG = Math.PI / 180;
export const m2w = (p: number[]) => new THREE.Vector3(p[0], p[2], -p[1]);          // model frame -> three world
export const w2m = (v: THREE.Vector3): number[] => [v.x, -v.z, v.y];
const STAGE_BOX: Box = { min: [-1.0, -1.0, -0.3], max: [1.0, 1.0, 1.6] }; // fixed framing for orthographic views (model frame)
const CLASS_COLORS: Record<string, string> = { measured: '#2e9e5b', document: '#2f7fd1', photo: '#e0a526', assumed: '#d9603b', invented: '#9a55c4', none: '#8a8f98' };
const CLASS_TEXT: Record<string, string> = { measured: 'measured on the rig', document: 'from a data sheet or drawing', photo: 'estimated from photos', assumed: 'assumed', invented: 'invented (modelling device)' };
const VIEWS: Record<string, { dir?: number[]; up?: number[]; special?: boolean }> = {
  three_quarter: { dir: [-0.74, -0.6, 0.44] },
  front: { dir: [1, 0, 0] },
  rear: { dir: [-1, 0, 0] },
  left: { dir: [0, 1, 0] },
  right: { dir: [0, -1, 0] },
  top: { dir: [0, 0, 1], up: [1, 0, 0] },
  front_quarter: { dir: [0.72, 0.62, 0.4] },
  operator: { special: true },
};

// --------------------------------------------------------------------------------------------- change notices
const listeners: ((c: Change) => void)[] = [];
export const on = (fn: (c: Change) => void) => { listeners.push(fn); };
const emit = (c: Change) => { for (const f of listeners) f(c); };

// --------------------------------------------------------------------------------------------- renderer and scene
let scheduled = false, needsRender = true, drawn = 0, fps = 0, lastDraw = 0, avgDt = 0;                                   // drawing on demand (see the end of the file)
const canvas = $<HTMLCanvasElement>('gl'), frameEl = $('frame');
export const stageEl = $('stage');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
// Lighting. Fully lit white parts should land around 200-225 of 255 (not clipped), white facets turned away from the key light
// clearly darker so the form of the shells reads, and the blacks should keep their differences. One directional key from
// behind the operator's right shoulder, a weak cool fill from the opposite side, and a dimmed studio environment for the
// reflections. `look=previous` in the address restores the earlier, brighter setting (for comparing renders across versions);
// `look=exposure:0.9,env:0.5,key:2,fill:0.3` tries other numbers.
// The tone curve: straight (what the lights give is what is shown) up to 0.6, then a soft shoulder so highlights on the
// gloss white roll off instead of clipping. Unlike the stock "neutral" curve it takes nothing away near black, which is
// what made leather, deck and matte plastic sink into one another.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  const float start = 0.6, desaturation = 0.15;
  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < start ) return color;
  float d = 1.0 - start, newPeak = 1.0 - d * d / ( peak + d - start );
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / ( desaturation * ( peak - newPeak ) + 1.0 );
  return mix( color, vec3( newPeak ), g );
}`);
const TONES = [THREE.NeutralToneMapping, THREE.AgXToneMapping, THREE.ACESFilmicToneMapping, THREE.CustomToneMapping];
const LOOKS: Record<string, { exposure: number; env: number; key: number; fill: number; tone: number; kx: number; ky: number; kz: number }> = {
  now: { exposure: 0.78, env: 0.6, key: 2.0, fill: 0.3, tone: 3, kx: -2.4, ky: -1.8, kz: 3.0 },
  previous: { exposure: 1.0, env: 1.0, key: 2.6, fill: 0.5, tone: 0, kx: -1.6, ky: -2.2, kz: 3.6 },
};
const LOOK = { ...LOOKS.now };
{ const q = Q.get('look'); if (q && LOOKS[q]) Object.assign(LOOK, LOOKS[q]); else if (q) for (const part of q.split(',')) { const [k, v] = part.split(':'); if (k in LOOK && isFinite(Number(v))) (LOOK as Record<string, number>)[k] = Number(v); } }
renderer.toneMapping = TONES[LOOK.tone] ?? THREE.NeutralToneMapping;
renderer.toneMappingExposure = LOOK.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
export const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = LOOK.env;
const key = new THREE.DirectionalLight(0xffffff, LOOK.key);
key.position.copy(m2w([LOOK.kx, LOOK.ky, LOOK.kz]));        // model frame: behind the operator, to the right, above
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: 0.5, far: 9 });
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
scene.add(key, key.target);
/** the key light (its shadow camera sizes the person's own soft-shadow filter, person/shaders.ts) */
export const keyLight = key;
const fill = new THREE.DirectionalLight(0xdfe8ff, LOOK.fill);
fill.position.copy(m2w([2.5, 2.0, 1.6]));
scene.add(fill);
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.ShadowMaterial({ opacity: 0.3 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
scene.add(ground);

const persp = new THREE.PerspectiveCamera(35, 1, 0.05, 60);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 60);
const photoCam = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = persp;
export const currentCamera = () => camera;
const controls = new OrbitControls(persp, canvas);
const LIMITS = { minDistance: 0.25, maxDistance: 9, minPolar: 0, maxPolar: Math.PI * 0.56, rotateSpeed: 1 };
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.minDistance = LIMITS.minDistance; controls.maxDistance = LIMITS.maxDistance; controls.maxPolarAngle = LIMITS.maxPolar;
controls.minZoom = 0.4; controls.maxZoom = 12;
controls.zoomToCursor = true; controls.zoomSpeed = 3;      // toward the pointer, about three times the stock step per wheel notch
controls.addEventListener('start', () => { if (camera.up.y !== 1) camera.up.set(0, 1, 0); });
controls.addEventListener('change', () => {
  const t = controls.target; t.x = THREE.MathUtils.clamp(t.x, -1.5, 1.5); t.y = THREE.MathUtils.clamp(t.y, -0.4, 2); t.z = THREE.MathUtils.clamp(t.z, -1.5, 1.5);
  invalidate();
});

// --------------------------------------------------------------------------------------------- state
export const S = {
  manifest: null as unknown as Manifest, root: null as unknown as THREE.Object3D,
  objects: new Map<string, THREE.Object3D>(), meshes: [] as THREE.Mesh[], items: [] as ManifestComponent[], byId: new Map<string, ManifestComponent>(), children: new Map<string, string[]>(),
  joints: new Map<string, JointState>(), hidden: new Set<string>(), mode: 'normal', wire: false, frames: false,
  cameras: null as Record<string, PhotoCamera> | null, photo: null as (PhotoCamera & { name: string }) | null, overlay: 'none', orthoHalf: 1, view: 'three_quarter' as string | null, aspect: null as number | null, hud: false, legend: false,
  shadowDirty: true, outlineDirty: false, helperList: null as THREE.Object3D[] | null,
  /** the operator's view at another sitting eye height (metres above the seat), or null for the median eye point */
  eyeHeight: null as number | null,
  units: new Map<string, { id: string; name: string; parts: string[] }>(),
  info: { triangles: 0, calls: 0 },
};
// A component node can itself be the mesh and carry child components, so hiding must not use
// Object3D.visible (that would hide the children too): hidden meshes get an invisible material instead.
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const shown = (m: THREE.Mesh) => m.material !== HIDDEN;
const idColor = new Map<string, THREE.Color>();
const matCache = new Map<string, THREE.Material>();
export const status = (msg: string | null, error = false) => { const s = $('status'); s.hidden = !msg; s.textContent = msg ?? ''; s.classList.toggle('error', !!error); };

// --------------------------------------------------------------------------------------------- load
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Manifest and GLB that belong together. Another build may replace the files between the two requests,
 *  so the GLB's checksum is compared with the manifest's and both are fetched again on a mismatch. */
async function fetchAsset(base: string): Promise<{ manifest: Manifest; glb: ArrayBuffer }> {
  let last = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 150 * attempt));
    const mres = await fetch(`${base}.manifest.json`, { cache: 'no-store' });
    if (!mres.ok) throw new Error(`Cannot load ${base}.manifest.json (${mres.status}). Run "bun run build" and open the page through "bun tools/serve.ts".`);
    let manifest: Manifest;
    try { manifest = await mres.json(); } catch { last = 'the description file was incomplete'; continue; }   // caught mid-write
    const gres = await fetch(`${base}.glb?v=${manifest.glb.sha256.slice(0, 12)}`, { cache: 'no-store' });
    if (!gres.ok) { last = `the model file answered ${gres.status}`; continue; }
    const glb = await gres.arrayBuffer();
    if (globalThis.crypto?.subtle) {
      const sum = hex(await crypto.subtle.digest('SHA-256', glb));
      if (sum !== manifest.glb.sha256) { last = 'the model was being rebuilt'; continue; }
    }
    return { manifest, glb };
  }
  throw new Error(`Cannot load the model: ${last}. Reload the page in a moment.`);
}
export async function load() {
  if (!ASSET) throw new Error('Name the asset to show in the address: ?name=<asset>');
  const base = `${ASSET_DIR}/${ASSET}`;
  const { manifest, glb } = await fetchAsset(base);
  S.manifest = manifest;
  const gltf = await new GLTFLoader().parseAsync(glb, `${ASSET_DIR}/`);
  S.root = gltf.scene;
  scene.add(S.root);
  S.root.updateMatrixWorld(true);
  S.root.traverse((o) => { if (o.userData?.id) S.objects.set(o.userData.id, o); });

  // items = everything that can be shown or hidden: components and surfaces
  const all: ManifestComponent[] = [];
  for (const c of manifest.components) { all.push(c); for (const s of manifest.surfaces) if (s.parent === c.id) all.push(s); }
  let colorIndex = 0;
  for (const it of all) {
    S.byId.set(it.id, it);
    const par = it.parent ?? '';
    if (!S.children.has(par)) S.children.set(par, []);
    S.children.get(par)!.push(it.id);
    if (it.triangles > 0) { idColor.set(it.id, new THREE.Color().setHSL((colorIndex * 0.618034) % 1, 0.62, [0.5, 0.62, 0.4][colorIndex % 3])); colorIndex++; }
  }
  S.items = all;
  S.root.traverse((obj) => {
    const o = obj as THREE.Mesh;
    if (!o.isMesh) return;
    let p: THREE.Object3D | null = o;
    while (p && !(p.userData?.kind === 'component' || p.userData?.kind === 'surface')) p = p.parent;
    o.userData.comp = p?.userData.id; o.userData.orig = o.material;
    const surface = p?.userData.kind === 'surface';
    o.castShadow = !surface; o.receiveShadow = !surface;
    S.meshes.push(o);
  });
  for (const j of manifest.joints) {
    const o = S.objects.get(j.id);
    if (o) S.joints.set(j.id, { def: j, obj: o, rest: { t: o.position.toArray(), q: o.quaternion.toArray() as [number, number, number, number] }, value: j.neutral });
  }
  const floor = manifest.datums.find((d) => d.id === 'D_floor');
  ground.position.y = floor ? floor.origin[2] - 0.0005 : manifest.totals.bbox.min[2];
  try { const r = await fetch(CAMERAS_URL, { cache: 'no-store' }); if (r.ok) S.cameras = (await r.json()).cameras ?? null; } catch { /* photo cameras are optional */ }
  for (const u of UNITS) if (u.parts.every(hasMesh)) S.units.set(u.id, u);
  document.title = manifest.title;
}

// --------------------------------------------------------------------------------------------- what an id stands for
const hasMesh = (id: string) => (S.byId.get(id)?.triangles ?? 0) > 0;
/** ids covered by a group or part: itself if it has a mesh, plus (for assemblies and groups) its descendants in the same group */
function covered(id: string): string[] {
  if (S.manifest.groups.includes(id)) return S.items.filter((i) => i.group === id && i.triangles > 0).map((i) => i.id);
  const it = S.byId.get(id);
  if (!it) return [];
  const out: string[] = [];
  const walk = (x: string) => {
    const xi = S.byId.get(x)!;
    if (xi.triangles > 0) out.push(x);
    for (const c of S.children.get(x) ?? []) if (S.byId.get(c)!.group === it.group || S.byId.get(c)!.kind === 'surface') walk(c);
  };
  if (it.assembly) walk(id); else { out.push(id); for (const c of S.children.get(id) ?? []) if (S.byId.get(c)!.kind === 'surface') out.push(c); }
  return out.filter(hasMesh);
}
const memberCache = new Map<string, string[]>();
/** Everything with a shape that an id stands for: a group, an assembly, a unit (joystick, touchscreen) or one part with its screen surface. */
function members(id: string): string[] {
  let m = memberCache.get(id);
  if (!m) { const u = S.units.get(id); m = u ? [...new Set(u.parts.flatMap(covered))] : covered(id); memberCache.set(id, m); }
  return m;
}
const known = (id: string) => S.byId.has(id) || S.manifest.groups.includes(id) || S.units.has(id);
function expand(list: string[]): string[] { return [...new Set(list.flatMap((x) => { const c = members(x); if (!c.length && !known(x)) throw new Error(`unknown component or group '${x}'`); return c; }))]; }

// --------------------------------------------------------------------------------------------- materials, visibility
function variant(mat: THREE.Material, kind: string, make: () => THREE.Material): THREE.Material {
  const k = mat.uuid + kind;
  if (!matCache.has(k)) matCache.set(k, make());
  return matCache.get(k)!;
}
function flat(kind: string, id: string, color: THREE.ColorRepresentation): THREE.Material {
  const k = kind + id;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0 }));
  return matCache.get(k)!;
}
/** Materials follow the colour mode, wireframe and visibility only. */
function applyMaterials() {
  for (const m of S.meshes) {
    const id: string = m.userData.comp, it = S.byId.get(id);
    let mat: THREE.Material = m.userData.orig;
    // 'plain': the model without its optional texture layer (materials the GLB marks optional_texture lose their map and get their flat colour)
    if (S.mode === 'plain' && mat.userData?.optional_texture) { const o = mat as THREE.MeshStandardMaterial; mat = variant(o, 'plain', () => { const c = o.clone(); c.map = null; c.color.multiplyScalar(Number(o.userData.texture_gain ?? 1)); return c; }); }
    if (S.mode === 'ids') mat = flat('id', id, idColor.get(id) ?? new THREE.Color('#888'));
    else if (S.mode === 'class') { const c = it?.class ?? S.byId.get(it?.parent ?? '')?.class ?? 'none'; mat = flat('class', c, CLASS_COLORS[c]); }
    const lit = mat as THREE.MeshStandardMaterial;
    if (S.wire) mat = variant(lit, 'wire', () => { const c = lit.clone(); c.wireframe = true; return c; });
    m.material = S.hidden.has(id) ? HIDDEN : mat;
  }
  S.shadowDirty = true; S.outlineDirty = true;
  refreshLegend(); invalidate();
}
function hide(list: string[]) { for (const id of expand(list)) S.hidden.add(id); applyMaterials(); }
function showOnly(list: string[]) { const keep = new Set(expand(list)); S.hidden = new Set(S.items.filter((i) => i.triangles > 0 && !keep.has(i.id)).map((i) => i.id)); applyMaterials(); }

// --------------------------------------------------------------------------------------------- joints
/** Pose one joint. Values are SI (radians, metres); ball joints take [roll, pitch, yaw]. Uses shared/pose.ts. */
function setJoint(id: string, value: JointValue, opts: { force?: boolean } = {}) {
  const j = S.joints.get(id);
  if (!j) throw new Error(`unknown joint '${id}'`);
  if (j.def.locked && !opts.force) throw new Error(`joint '${id}' is locked (assumed; fixed at neutral)`);
  const bad = limitViolation(j.def, value);
  if (bad) throw new Error(`joint '${id}': ${bad}`);
  const { t, q } = poseFromRest(j.rest, j.def, value);
  j.obj.position.fromArray(t); j.obj.quaternion.fromArray(q); j.value = value;
  S.shadowDirty = true; S.outlineDirty = true; followEye();
  invalidate(); emit('joints');
}
/** The median eye point and the centre of the main screen as they are now, in the model frame. The eye points hang under
 *  the seat frame, so the seat's height, slide, swivel and tilt move them (the backrest's recline does not: they are
 *  placed for the photographed recline); the screen moves with the monitor. Before 2026-11-24 the operator's view used
 *  the eye point as photographed, so a moved seat left the camera where it was. */
function eyeAndScreenNow(): { e: number[]; t: number[] } {
  S.root.updateMatrixWorld(true);
  const at = (id: string) => { const o = S.objects.get(id); return o ? w2m(o.getWorldPosition(new THREE.Vector3())) : null; };
  let e = at('D_eye_median') ?? at('D_eye_provisional') ?? S.manifest.datums.find((d) => d.id === 'D_eye_median')?.origin ?? [-0.6, 0, 1.2];
  // another sitting eye height: the eye points of the three sizes lie on one line (the torso line), so a height between
  // or beyond them is found along it, from the description file's eye heights (seat.eye_height_median, _large)
  const hm = S.manifest.parameters['seat.eye_height_median']?.value, hl = S.manifest.parameters['seat.eye_height_large']?.value, large = at('D_eye_large');
  const personEye = hooks.operatorEye.map((f) => f()).find((x) => x) ?? null;
  if (personEye && S.eyeHeight === null) e = personEye;          // the eye of the person in the seat, as this page draws it
  else if (S.eyeHeight !== null && typeof hm === 'number' && typeof hl === 'number' && hl !== hm && large) {
    const k = (S.eyeHeight - hm) / (hl - hm); e = e.map((x, i) => x + k * (large[i] - x));
  }
  const t = at('S_mon_screen') ?? S.manifest.surfaces.find((s) => s.id === 'S_mon_screen')?.origin ?? [e[0] + 1, 0, e[2]];
  return { e, t };
}
/** where the operator's-view camera last put the eye (three world), so that it can ride with it */
let lastEye: THREE.Vector3 | null = null;
/** In the operator's view the camera rides with the eye point: a seat change moves it, and the line of sight stays (exported for the person module: the eye moves when a person is seated or reshaped). */
export function refollowEye() { followEye(); invalidate(); }
function followEye() {
  if (S.view !== 'operator' || !lastEye || camera !== persp || S.photo) return;
  const now = m2w(eyeAndScreenNow().e), d = now.clone().sub(lastEye);
  const direction = operatorDirection();
  if (!direction && d.lengthSq() < 1e-12) return;
  persp.position.add(d); controls.target.add(d); lastEye = now;
  if (direction) controls.target.copy(now).addScaledVector(m2w(direction).normalize(), LIMITS.minDistance * 1.2);
  controls.update();
}
function resetJoints() {
  for (const j of S.joints.values()) { j.obj.position.fromArray(j.rest.t); j.obj.quaternion.fromArray(j.rest.q); j.value = j.def.neutral; }
  S.shadowDirty = true; S.outlineDirty = true; followEye(); invalidate(); emit('joints');
}
const same = (a: JointValue, b: JointValue) => (Array.isArray(a) ? a.every((x, i) => Math.abs(x - (b as number[])[i]) < 1e-6) : Math.abs(a - (b as number)) < 1e-6);
/** joints that are away from their as-photographed value; assumedInUse: those of them nobody has seen in the photos */
const movedJoints = () => [...S.joints].filter(([, j]) => !same(j.value, j.def.neutral)).map(([id]) => id);
const assumedInUse = () => movedJoints().filter((id) => { const d = S.joints.get(id)!.def; return d.evidence === 'assumed' || d.locked; });

// --------------------------------------------------------------------------------------------- cameras and views
export function frameSize() { return { w: frameEl.clientWidth || 1, h: frameEl.clientHeight || 1 }; }
export function layout() {
  const sw = stageEl.clientWidth, sh = stageEl.clientHeight;
  if (S.aspect) { const w = Math.min(sw, sh * S.aspect); frameEl.style.width = `${Math.round(w)}px`; frameEl.style.height = `${Math.round(w / S.aspect)}px`; }
  else { frameEl.style.width = '100%'; frameEl.style.height = '100%'; }
  const { w, h } = frameSize();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  ortho.left = -S.orthoHalf * (w / h); ortho.right = S.orthoHalf * (w / h); ortho.top = S.orthoHalf; ortho.bottom = -S.orthoHalf; ortho.updateProjectionMatrix();
  const ov = $<HTMLCanvasElement>('overlay'); ov.width = w; ov.height = h;
  S.outlineDirty = true; invalidate();
}
function boxCorners(b: Box) { const c: THREE.Vector3[] = []; for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) c.push(m2w([x, y, z])); return c; }
function useCamera(cam: THREE.PerspectiveCamera | THREE.OrthographicCamera) {
  camera = cam; (controls as { object: THREE.Camera }).object = cam === photoCam ? persp : cam; controls.enabled = cam !== photoCam;
}
function leavePhoto() { if (S.photo) { S.photo = null; S.aspect = null; setOverlay('none'); layout(); } }
function operatorDirection() { return S.eyeHeight === null && hooks.operatorEye.some((f) => f()) ? hooks.operatorGaze.map((f) => f()).find((x) => x) ?? null : null; }

function setView(name: string, opts: { ortho?: boolean; fit?: string[] | null; eye?: number | null } = {}) {
  const v = VIEWS[name];
  if (!v) throw new Error(`unknown view '${name}' (${Object.keys(VIEWS).join(', ')})`);
  leavePhoto(); S.view = name;
  const wantOrtho = opts.ortho ?? (camera === ortho);
  const { w, h } = frameSize();
  if (v.special) { // operator's eye, where the eye point and the screen are now (they move with the seat and the monitor)
    S.eyeHeight = opts.eye ?? null;
    const { e, t } = eyeAndScreenNow();
    lastEye = m2w(e);
    // the camera sits exactly on the eye point; the orbit point lies ahead of it on the line of sight, beyond the orbit control's minimum distance (which would otherwise push the camera back)
    const eyeW = m2w(e), direction = operatorDirection();
    const aim = direction ? m2w(direction).normalize() : m2w([e[0] + (t[0] - e[0]) * 0.2, 0, e[2] + (t[2] - e[2]) * 0.2 - 0.03]).sub(eyeW).normalize();
    useCamera(persp); persp.fov = 78; persp.up.set(0, 1, 0); persp.position.copy(eyeW); controls.target.copy(eyeW).addScaledVector(aim, LIMITS.minDistance * 1.2);
    persp.updateProjectionMatrix(); controls.update(); invalidate(); emit('view'); return;
  }
  let box = wantOrtho ? S.manifest.stage ?? STAGE_BOX : S.manifest.totals.bbox;
  if (opts.fit) {
    const bs = expand(opts.fit).map((id) => S.byId.get(id)!.bbox).filter((b): b is Box => !!b);
    if (bs.length) box = { min: [0, 1, 2].map((k) => Math.min(...bs.map((b) => b.min[k]))), max: [0, 1, 2].map((k) => Math.max(...bs.map((b) => b.max[k]))) };
  }
  const corners = boxCorners(box);
  const target = new THREE.Vector3(); corners.forEach((c) => target.add(c)); target.multiplyScalar(1 / corners.length);
  const dir = m2w(v.dir!).normalize(), up = v.up ? m2w(v.up) : new THREE.Vector3(0, 1, 0);
  const fwd = dir.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, up).normalize(), upv = new THREE.Vector3().crossVectors(right, fwd);
  let hw = 0, hh = 0, radius = 0;
  for (const c of corners) { const d = c.clone().sub(target); hw = Math.max(hw, Math.abs(d.dot(right))); hh = Math.max(hh, Math.abs(d.dot(upv))); radius = Math.max(radius, d.length()); }
  if (wantOrtho) {
    useCamera(ortho); ortho.zoom = 1; ortho.up.copy(up);
    S.orthoHalf = Math.max(hh, hw / (w / h)) * 1.04;
    ortho.position.copy(target).addScaledVector(dir, 12);
    layout();
  } else {
    useCamera(persp); persp.fov = 35; persp.up.copy(up);
    const half = Math.min(persp.fov * DEG, 2 * Math.atan(Math.tan((persp.fov * DEG) / 2) * (w / h))) / 2;
    persp.position.copy(target).addScaledVector(dir, (radius * (opts.fit ? 1.0 : 0.93)) / Math.sin(half));
    persp.updateProjectionMatrix();
  }
  controls.target.copy(target); controls.update(); invalidate(); emit('view');
}
function setExplicitCamera(a: number[]) {
  leavePhoto(); useCamera(persp);
  persp.fov = a[6] ?? 35; persp.up.set(0, 1, 0); persp.position.copy(m2w(a.slice(0, 3))); controls.target.copy(m2w(a.slice(3, 6)));
  persp.updateProjectionMatrix(); controls.update(); S.view = null; invalidate(); emit('view');
}
/** Projection and pose from OpenCV-style intrinsics/extrinsics: x_cam = R · X_model + t, pixels of the upright image. */
function configurePhotoCamera(cam: THREE.PerspectiveCamera, c: PhotoCamera, near = 0.05, far = 60) {
  const { width: W, height: H, fx, fy, cx, cy, R, t } = c;
  const P = new THREE.Matrix4().set(
    (2 * fx) / W, 0, 1 - (2 * cx) / W, 0,
    0, (2 * fy) / H, (2 * cy) / H - 1, 0,
    0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
    0, 0, -1, 0);
  cam.projectionMatrix.copy(P); cam.projectionMatrixInverse.copy(P).invert();
  const C = [0, 1, 2].map((i) => -(R[0][i] * t[0] + R[1][i] * t[1] + R[2][i] * t[2]));   // camera centre in the model frame: -R^T t
  const X = m2w(R[0]), Y = m2w(R[1]).negate(), Z = m2w(R[2]).negate();                     // three camera axes in world
  cam.matrixAutoUpdate = false;
  cam.matrix.makeBasis(X, Y, Z).setPosition(m2w(C));
  cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
  cam.updateMatrixWorld(true);
}
/** Pixel (in the photo's own pixel grid) where a model-frame point lands. Plain arithmetic, no three.js. */
function projectNumeric(c: PhotoCamera, X: number[]) {
  const x = [0, 1, 2].map((i) => c.R[i][0] * X[0] + c.R[i][1] * X[1] + c.R[i][2] * X[2] + c.t[i]);
  return { u: (c.fx * x[0]) / x[2] + c.cx, v: (c.fy * x[1]) / x[2] + c.cy, depth: x[2] };
}
async function setPhotoCamera(name: string, overlay?: string) {
  const c = S.cameras?.[name];
  if (!c) throw new Error(S.cameras ? `no camera '${name}' in ${CAMERAS_URL} (${Object.keys(S.cameras).join(', ')})` : `${CAMERAS_URL} is not available`);
  S.photo = { name, ...c }; S.aspect = c.width / c.height; S.view = null;
  configurePhotoCamera(photoCam, c);
  useCamera(photoCam); layout();
  const img = $<HTMLImageElement>('photo');
  if (c.image && img.dataset.name !== name) {
    img.dataset.name = name;
    img.src = new URL(c.image, location.origin + "/").href; // Camera records name files from the site root.
    try { await img.decode(); } catch { /* shown as missing */ }
  }
  setOverlay(overlay ?? S.overlay);
}
function setOverlay(mode: string) {
  if (!['none', 'photo', 'blend', 'outline'].includes(mode)) throw new Error(`unknown overlay '${mode}'`);
  S.overlay = S.photo ? mode : 'none';
  $('photo').hidden = S.overlay === 'none';
  canvas.style.opacity = S.overlay === 'blend' ? '0.5' : S.overlay === 'outline' ? '0' : '1';
  $('overlay').hidden = S.overlay !== 'outline';
  ground.visible = S.overlay === 'none';
  S.outlineDirty = true; S.shadowDirty = true; invalidate(); emit('view');
}

// --------------------------------------------------------------------------------------------- id buffer, outlines, self-test
const idMats = new Map<number, THREE.Material>();
function renderIds(cam: THREE.Camera, w: number, h: number) {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
  const index = new Map<string, number>(); let n = 0;
  const saved = S.meshes.map((m) => m.material);
  for (const m of S.meshes) {
    const id = m.userData.comp;
    if (!index.has(id)) index.set(id, ++n);
    const i = index.get(id)!;
    if (!idMats.has(i)) { const mat = new THREE.MeshBasicMaterial({ toneMapped: false }); mat.color.setRGB((i & 255) / 255, ((i >> 8) & 255) / 255, 0, THREE.LinearSRGBColorSpace); idMats.set(i, mat); }
    if (shown(m)) m.material = idMats.get(i)!;
  }
  const g = ground.visible; ground.visible = false;
  const helperVis = (S.helperList ?? []).map((x) => x.visible); for (const x of S.helperList ?? []) x.visible = false;
  const others = scene.children.filter((o) => o.userData.notInIds && o.visible); for (const o of others) o.visible = false;   // the person (person/index.ts) has no id colour
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
  const px = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
  renderer.setRenderTarget(null); rt.dispose();
  S.meshes.forEach((m, k) => { m.material = saved[k]; });
  ground.visible = g; (S.helperList ?? []).forEach((x, k) => { x.visible = helperVis[k]; }); for (const o of others) o.visible = true;
  return { px, ids: [...index.keys()] };
}
function drawOutlines() {
  const ov = $<HTMLCanvasElement>('overlay'), w = ov.width, h = ov.height, ctx = ov.getContext('2d')!;
  const { px, ids } = renderIds(camera, w, h);
  const img = ctx.createImageData(w, h), out = img.data;
  const at = (x: number, y: number) => { const o = ((h - 1 - y) * w + x) * 4; return px[o] | (px[o + 1] << 8); };
  const cols = ids.map((id) => { const c = idColor.get(id) ?? new THREE.Color('#fff'); const s = c.clone().convertLinearToSRGB(); return [s.r * 255, s.g * 255, s.b * 255]; });
  const put = (x: number, y: number, c: number[]) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const o = (y * w + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x, y + 1);
    if (a === b && a === c) continue;
    const col = cols[(a || b || c) - 1];
    put(x, y, col); put(x + 1, y, col); put(x, y + 1, col); put(x + 1, y + 1, col);
  }
  ctx.putImageData(img, 0, 0);
  S.outlineDirty = false;
}
/** Known-answer check of the photo-camera path: marker spheres at known model points are rendered with the
 *  configured camera and their pixel centroids compared with plain pinhole arithmetic. */
function selfTest() {
  const look = (eye: number[], tgt: number[]) => { // synthetic OpenCV extrinsics looking from eye to tgt, model frame, Z up
    const z = new THREE.Vector3(...tgt).sub(new THREE.Vector3(...eye)).normalize(), x = new THREE.Vector3().crossVectors(z, new THREE.Vector3(0, 0, 1)).normalize(), y = new THREE.Vector3().crossVectors(z, x);
    const R = [x.toArray(), y.toArray(), z.toArray()];
    return { R, t: R.map((r) => -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2])) };
  };
  const cams: Record<string, PhotoCamera> = { synthetic_portrait: { width: 1500, height: 2000, fx: 1480, fy: 1510, cx: 772, cy: 963, ...look([-1.9, -1.4, 1.7], [0.1, 0.05, 0.6]) }, synthetic_landscape: { width: 2000, height: 1500, fx: 2100, fy: 2100, cx: 1000, cy: 750, ...look([2.4, 1.1, 1.1], [0, 0, 0.5]) } };
  for (const [k, c] of Object.entries(S.cameras ?? {})) cams[k] = c;
  const pts = [[0.75, 0.75, 0], [-0.75, 0.75, 0], [0.75, -0.75, 0], [-0.75, -0.75, 0], [0, 0, 0], [0.5, 0, 1.15], [-0.5, 0.3, 0.6], [0.2, -0.3, 0.48]];
  const sc = new THREE.Scene(), geo = new THREE.SphereGeometry(0.012, 16, 12), cam = new THREE.PerspectiveCamera();
  pts.forEach((p, i) => { const mat = new THREE.MeshBasicMaterial({ toneMapped: false }); mat.color.setRGB((40 + i * 25) / 255, 0, 0, THREE.LinearSRGBColorSpace); const m = new THREE.Mesh(geo, mat); m.position.copy(m2w(p)); sc.add(m); });
  const results: Record<string, unknown>[] = []; let worst = 0;
  for (const [name, c] of Object.entries(cams)) {
    const scale = 1000 / Math.max(c.width, c.height), w = Math.round(c.width * scale), h = Math.round(c.height * scale);
    configurePhotoCamera(cam, c);
    const rt = new THREE.WebGLRenderTarget(w, h);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
    const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); renderer.setRenderTarget(null); rt.dispose();
    const acc = pts.map(() => [0, 0, 0]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (px[o + 3] && px[o] >= 40) { const i = Math.round((px[o] - 40) / 25); if (acc[i]) { acc[i][0] += x + 0.5; acc[i][1] += h - (y + 0.5); acc[i][2]++; } } }
    pts.forEach((p, i) => {
      const e = projectNumeric(c, p), eu = e.u * scale, evv = e.v * scale, inside = e.depth > 0 && eu > 8 && evv > 8 && eu < w - 8 && evv < h - 8;
      if (!inside) { results.push({ camera: name, point: p, skipped: 'outside the image' }); return; }
      if (!acc[i][2]) { results.push({ camera: name, point: p, expected: [eu, evv], error: 'marker not found in the render' }); worst = Infinity; return; }
      const ru = acc[i][0] / acc[i][2], rv = acc[i][1] / acc[i][2], err = Math.hypot(ru - eu, rv - evv);
      worst = Math.max(worst, err);
      results.push({ camera: name, point: p, expected: [+eu.toFixed(2), +evv.toFixed(2)], rendered: [+ru.toFixed(2), +rv.toFixed(2)], error_px: +err.toFixed(3), image: [w, h] });
    });
  }
  invalidate();
  const checked = results.filter((r) => r.error_px !== undefined).length;
  return { pass: worst < 1.0 && checked >= 8, worst_px: worst, checked, tolerance_px: 1.0, cameras: Object.keys(cams), results };
}

// --------------------------------------------------------------------------------------------- overlays: legend, reference frames, triad and scale bar
function refreshLegend() {
  const lg = $('legend'); lg.hidden = !(S.legend && S.mode !== 'normal'); lg.textContent = '';
  if (lg.hidden) return;
  if (S.mode === 'ids') for (const it of S.items) { if (!hasMesh(it.id) || S.hidden.has(it.id)) continue; const s = el('span'); const i = el('i'); i.style.background = '#' + idColor.get(it.id)!.getHexString(); s.append(i, document.createTextNode(it.id)); lg.append(s); }
  else for (const [c, col] of Object.entries(CLASS_COLORS)) { const s = el('span'); const i = el('i'); i.style.background = col; s.append(i, document.createTextNode(c === 'none' ? 'no parameters' : CLASS_TEXT[c])); lg.append(s); }
}
function setMode(mode: string) {
  if (!['normal', 'plain', 'ids', 'class'].includes(mode)) throw new Error(`unknown mode '${mode}'`);
  S.mode = mode;
  applyMaterials();
}
function setFrames(on: boolean) {
  S.frames = on;
  if (on && !S.helperList) {
    S.helperList = [];
    const add = (parent: THREE.Object3D, obj: THREE.Object3D) => { obj.traverse((o) => { const m = (o as THREE.Line).material as THREE.Material | undefined; if (m) { m.depthTest = false; m.transparent = true; } o.renderOrder = 10; }); parent.add(obj); S.helperList!.push(obj); };
    for (const d of S.manifest.datums) { const o = S.objects.get(d.id); if (o) add(o, new THREE.AxesHelper(d.id === 'D_origin' ? 0.3 : 0.1)); }
    for (const [, j] of S.joints) if (j.def.axis) { const a = new THREE.Vector3(...j.def.axis); add(j.obj, new THREE.ArrowHelper(a, a.clone().multiplyScalar(-0.06), 0.12, j.def.locked ? 0x9aa0a8 : 0xffb000, 0.03, 0.015)); }
  }
  for (const h of S.helperList ?? []) h.visible = on;
  invalidate();
}
function drawHud() {
  const hud = $('hud'), { w, h } = frameSize();
  if (!S.hud) { if (hud.childNodes.length) hud.textContent = ''; return; }
  hud.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const q = camera.quaternion.clone().invert();
  const ax = ([['X', [1, 0, 0], '#d33'], ['Y', [0, 1, 0], '#2a2'], ['Z', [0, 0, 1], '#26d']] as [string, number[], string][]).map(([n, v, c]) => ({ n, c, v: m2w(v).applyQuaternion(q) })).sort((a, b) => a.v.z - b.v.z);
  const ox = 46, oy = h - 46, L = 30;
  let svg = `<circle cx="${ox}" cy="${oy}" r="40" fill="rgba(255,255,255,.6)"/>`;
  for (const a of ax) { const x = ox + a.v.x * L, y = oy - a.v.y * L; svg += `<line x1="${ox}" y1="${oy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${a.c}" stroke-width="2.5" stroke-linecap="round"/><text x="${(ox + a.v.x * (L + 7)).toFixed(1)}" y="${(oy - a.v.y * (L + 7) + 4).toFixed(1)}" font-size="11" font-weight="700" text-anchor="middle" fill="${a.c}">${a.n}</text>`; }
  if (camera === ortho) {
    const ppm = (h / (2 * S.orthoHalf)) * ortho.zoom, len = 0.5 * ppm, x0 = 100, y0 = h - 22;
    svg += `<rect x="${x0 - 6}" y="${y0 - 18}" width="${len + 12}" height="26" rx="3" fill="rgba(255,255,255,.6)"/><path d="M${x0} ${y0 - 5}V${y0}H${x0 + len}V${y0 - 5}M${x0 + len / 2} ${y0 - 3}V${y0}" fill="none" stroke="#111" stroke-width="1.5"/><text x="${x0 + len / 2}" y="${y0 - 7}" font-size="11" text-anchor="middle" fill="#111">0.5 m</text>`;
  }
  hud.innerHTML = svg;
}

// --------------------------------------------------------------------------------------------- drawing on demand
/** Ask for one frame. Cheap to call any number of times. */
export function invalidate() { needsRender = true; if (!scheduled) { scheduled = true; requestAnimationFrame(tick); } }
let shadowDrawn = false;
function render() {
  for (const f of hooks.beforeRender) f();
  shadowDrawn = S.shadowDirty;
  if (S.shadowDirty) { renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
  scene.updateMatrixWorld();
  renderer.render(scene, camera);
  S.info = { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  if (S.overlay === 'outline' && S.outlineDirty) drawOutlines();
  drawHud();
  needsRender = false; drawn++;
}
function tick(now: number) {
  scheduled = false;
  const gliding = controls.enabled && controls.update();       // damping keeps the camera moving for a few frames after the pointer stops
  if (needsRender) {
    render();
    const dt = now - lastDraw; lastDraw = now;
    if (dt < 100) { avgDt = avgDt ? avgDt * 0.9 + dt * 0.1 : dt; fps = 1000 / avgDt; } else avgDt = 0;
  }
  if (gliding) invalidate();
}
/** Resolves after the pending frame (if any) has been drawn. A frame that also redrew the shadow map is followed by a plain
 *  one, so that state().render reports what a still view costs (as it did when every frame was drawn). */
const nextFrame = () => new Promise<boolean>((r) => requestAnimationFrame(() => requestAnimationFrame(() => { if (needsRender) render(); if (shadowDrawn) render(); r(true); })));
/** Draw at once: works in a background tab, where no frames run. */
export function drawNow() { controls.update(); render(); if (shadowDrawn) render(); }

// --------------------------------------------------------------------------------------------- API (used by the URL parameters and by the headless driver)
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : String(v).split(',').map((s) => s.trim()).filter(Boolean));
function parsePose(v: unknown): Record<string, number | number[]> {
  if (v && typeof v === 'object') return v as Record<string, number | number[]>;
  const out: Record<string, number | number[]> = {};
  for (const part of list(v)) { const [id, val] = part.split(':'); out[id] = val.includes('/') ? val.split('/').map(Number) : Number(val); }
  return out;
}
/** Reset to defaults, then apply a set of options (same keys as the URL parameters). Resolves when drawn. */
export async function apply(o: Opts = {}) {
  S.hud = o.hud === true || o.hud === '1'; S.legend = o.legend === true || o.legend === '1';
  S.hidden.clear(); S.wire = o.wire === true || o.wire === '1';
  resetJoints();
  layout();
  if (o.cam) await setPhotoCamera(String(o.cam), String(o.overlay ?? 'none'));
  else if (o.camera) setExplicitCamera(list(o.camera).map(Number));
  else setView(String(o.view ?? 'three_quarter'), { ortho: o.proj === 'ortho', fit: o.fit ? list(o.fit) : null, eye: o.eye !== undefined && Number.isFinite(Number(o.eye)) ? Number(o.eye) : null });
  if (o.pose) for (const [id, v] of Object.entries(parsePose(o.pose))) {
    const d = S.joints.get(id)?.def; if (!d) throw new Error(`unknown joint '${id}'`);
    setJoint(id, Array.isArray(v) ? v.map((x) => x * DEG) : d.type === 'prismatic' ? v : v * DEG, { force: true });
  }
  if (o.only) showOnly(list(o.only));
  if (o.hide) hide(list(o.hide));
  setFrames(o.frames === true || o.frames === '1');
  setMode(String(o.mode ?? 'normal'));
  const cap = $('caption'); cap.hidden = !o.caption; cap.textContent = o.caption ? String(o.caption) : '';
  for (const f of hooks.onApply) f(o);
  invalidate();
  await nextFrame();
  return state();
}
function state() {
  return {
    view: S.view, eye: S.view === 'operator' ? S.eyeHeight : null, photo: S.photo?.name ?? null, overlay: S.overlay, mode: S.mode, projection: camera === ortho ? 'ortho' : 'persp',
    hidden: [...S.hidden], joints: Object.fromEntries([...S.joints].map(([id, j]) => [id, j.value])),
    frame: frameSize(), render: { triangles: S.info.triangles, calls: S.info.calls }, fps,
    camera: { position: w2m(camera.position), target: w2m(controls.target) },
    assumed_in_use: assumedInUse(), frames_drawn: drawn,
  };
}
/** Component (or screen surface) under a pixel of the 3D view, and the point hit (model frame). */
const ray = new THREE.Raycaster();
function pickAt(x: number, y: number): { id: string; point: number[]; mesh: THREE.Mesh; world: THREE.Vector3 } | null {
  const { w, h } = frameSize();
  scene.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), camera);
  const hit = ray.intersectObjects(S.meshes.filter(shown), false)[0];
  return hit ? { id: hit.object.userData.comp as string, point: w2m(hit.point), mesh: hit.object as THREE.Mesh, world: hit.point.clone() } : null;
}
export const viewerApi = {
  pickAt: (x: number, y: number) => { const h = pickAt(x, y); return h ? { id: h.id, point: h.point, material: ((h.mesh.userData.orig as THREE.Material | undefined)?.name ?? '') as string } : null; },
  apply, state, selfTest,
  frame: nextFrame,
  cameras: () => Object.keys(S.cameras ?? {}),
  cameraInfo: (name: string) => S.cameras?.[name] ?? null,
  manifest: () => S.manifest,
  worldPosition: (id: string) => { const o = S.objects.get(id); if (!o) throw new Error(`unknown node '${id}'`); scene.updateMatrixWorld(); return w2m(o.getWorldPosition(new THREE.Vector3())); },
  project: (p: number[]) => { const v = m2w(p).project(camera), { w, h } = frameSize(); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; },
  /** frames per second measured over n rendered frames with the current view (every frame is forced to draw) */
  benchmark: async (n = 120) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { invalidate(); await new Promise<number>((r) => requestAnimationFrame(r)); } const dt = performance.now() - t0; return { frames: n, fps: (n * 1000) / dt, ...state().render }; },
  /** filled in by person/index.ts once the person module has loaded (after the page is ready) */
  person: null as Record<string, any> | null,
};
