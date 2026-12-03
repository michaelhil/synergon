// What the people of one package share (operator-m, operator-f, clay-m, clay-f): a page reads, decodes and prepares a package
// once, however many people are drawn from it. Until 2026-12-02 every person did it all again for itself: in the demo with its
// seven people 455 requests for 89 files, and seven copies of the same geometry, skin weights, shape files and textures.
//
//   shared      the parsed model (never drawn itself), everything about its vertices that nobody writes (index, texture
//               coordinates, skin weights, morph targets, crease weights), the shape files, the textures, the body masks
//   a person's  its joints and their inverse bind matrices (the body's shape moves them), its materials, and the positions and
//               normals of the meshes its shape is baked into (avatar.ts applyBakes; the eyelids, eyes.ts)
//
// A family nobody uses any more is kept for [runtime] family_keep seconds, so that moving people about, or taking one away and
// putting it back, loads nothing again; then its buffers and textures go.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { NO_MASK } from "./materials.ts";
import { section } from "./params.ts";
import { joinKtx2 } from "../../../shared/ktx2-levels.ts";
import { OnNeed } from "./on-need.ts";
import { HOLD } from "../hold.ts";
import { LeanPictures, dropImage, dropLevels, type Picture } from "../lean-pictures.ts";

const LOOK = section("look"), STYLE = section("materials").style;
/** `?person_keep=<s>` on a local installation: the check of the memory given back does not wait a minute for it. */
const LOCAL = typeof location !== "undefined" && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const KEEP_MS: number = 1000 * (LOCAL && Number(new URLSearchParams(location.search).get("person_keep")) || section("runtime").family_keep);
/** How long the decoders' workers stay after the last file they decoded; `?decoders_keep=<s>` on a local installation (checks). */
const DECODERS_KEEP_MS: number = HOLD.has("decoders") ? Infinity : 1000 * (LOCAL && Number(new URLSearchParams(location.search).get("decoders_keep")) || section("runtime").decoders_keep);

/** Every file of a person package, and the KTX2 transcoder, is fetched with the release's revision appended (`?v=`): the live site
 *  sends no-cache on pages and data only, so a browser that kept one release's textures or shape files would otherwise pair them
 *  with the next release's GLB. Set from version.json before the first load (index.ts); data: and blob: URLs are left alone. */
let assetRevision = "";
export function setAssetRevision(v: string | null | undefined) { assetRevision = v ? String(v) : ""; }
export const withRevision = (url: string) => (!assetRevision || /^(data|blob):/i.test(url) || /[?&]v=/.test(url) ? url : url + (url.includes("?") ? "&" : "?") + "v=" + encodeURIComponent(assetRevision));
const manager = new THREE.LoadingManager(); manager.setURLModifier(withRevision);

/** The KTX2 file each loaded texture came from, by its image source (GLTFLoader's clones share it): a texture whose file
 *  is a first part (manifest `progressive`) is completed by Avatar.completeTextures. */
const fileOf = new WeakMap<object, string>();
/** Material slots a glTF or tone texture can sit in. */
export const TEXTURE_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap", "clearcoatMap", "clearcoatRoughnessMap", "clearcoatNormalMap", "sheenColorMap", "sheenRoughnessMap", "specularIntensityMap", "specularColorMap", "transmissionMap", "thicknessMap", "anisotropyMap", "iridescenceMap"];
const bare = (url: string) => url.replace(/[?&]v=[^&]*$/, "");
/** Block formats WebGL takes only in whole 4 x 4 blocks at the largest level (BC1-BC3, BC7, RGTC). */
const BLOCK_FORMATS = new Set<number>([THREE.RGB_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT3_Format, THREE.RGBA_S3TC_DXT5_Format,
  THREE.RGBA_BPTC_Format, THREE.RGB_BPTC_SIGNED_Format, THREE.RGB_BPTC_UNSIGNED_Format, THREE.RED_RGTC1_Format, THREE.SIGNED_RED_RGTC1_Format, THREE.RED_GREEN_RGTC2_Format, THREE.SIGNED_RED_GREEN_RGTC2_Format]);
/** A KTX2 loader that transcodes to plain RGBA only (made when first needed). */
let plainLoader: KTX2Loader | null = null;
class PartsLoader extends KTX2Loader {
  load(url: string, onLoad?: (t: THREE.CompressedTexture) => void, onProgress?: (e: ProgressEvent) => void, onError?: (e: unknown) => void) {
    super.load(url, (t: any) => { fileOf.set(t.source, bare(url)); onLoad?.(t); }, onProgress, onError);
  }
  /** Where a browser has neither ETC2 nor ASTC (Firefox on a Mac; desktops on Windows and Linux), Basis is transcoded to
   *  BC1, BC3 or BC7, and WebGL refuses their largest level unless it is whole 4 x 4 blocks: the texture never completes and
   *  samples black. Packages since 2026-11-29 have whole blocks only (tools/manikin-build/pack.ts blockAlign); a scene pinned
   *  to an earlier build still names the two weave maps of 1024 x 1011 and 1024 x 1026 texels, which turned every garment's
   *  normal inside out there. Such a texture is transcoded again to plain RGBA (larger on the GPU, drawn the same). */
  async _createTexture(buffer: ArrayBuffer, config: object = {}): Promise<THREE.CompressedTexture> {
    const dv = new DataView(buffer), w = buffer.byteLength >= 28 ? dv.getUint32(20, true) : 4, h = buffer.byteLength >= 28 ? dv.getUint32(24, true) : 4;
    const copy = w % 4 || h % 4 ? buffer.slice(0) : null;      // the transcoder's worker takes the buffer itself
    // every texture is transcoded here, so the workers are up for it (decoders)
    return decoders.use(async () => {
      const t: THREE.CompressedTexture = await (KTX2Loader.prototype as any)._createTexture.call(this, buffer, config);
      if (!copy || !BLOCK_FORMATS.has(t.format as number)) return t;
      t.dispose();
      if (!plainLoader) {
        plainLoader = new KTX2Loader(manager).setTranscoderPath(this.transcoderPath).setWorkerLimit(1);
        plainLoader.workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false };
      }
      return (plainLoader as any)._createTexture(copy) as Promise<THREE.CompressedTexture>;
    });
  }
}
let ktx2: KTX2Loader | null = null;
// ---- the decoders' workers: up to four meshopt decoders (geometry, shape files) and up to four KTX2 transcoders (and one more where
// textures are transcoded to plain RGBA), each with the memory of its WebAssembly program. Until 2026-12-03 they were started with
// the first person and stayed for the life of the page. They are there while something is decoded and [runtime] decoders_keep
// after; whoever decodes next starts them again, off the main thread (a close view's whole textures, their files in the cache,
// came 0.08 s later in Chrome and 0.2 s in a phone-sized WebKit: runtime-person.toml decoders_keep).
let meshoptUrl = "";
function startDecoders() {
  // geometry is decoded off the main thread (GLTFLoader and readShape use the async decode). The decoder revokes its workers'
  // script URL at once; Firefox fetches a worker's script from the main thread and keeps a revoked URL about 5 s, and a long
  // shader build on Windows outlasted that: every worker failed silently and the people never appeared. So the URL is kept
  // while the workers are, and revoked with them.
  const revoke = URL.revokeObjectURL, create = URL.createObjectURL;
  URL.revokeObjectURL = () => {}; URL.createObjectURL = (o: Blob | MediaSource) => (meshoptUrl = create.call(URL, o));
  try { MeshoptDecoder.useWorkers(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) >> 1))); } finally { URL.revokeObjectURL = revoke; URL.createObjectURL = create; }
  // the KTX2 transcoders: started now, not with the first texture, so that their programs are compiled while the files come
  // (a close view fetches its whole textures first)
  const loader = ktx2;
  void loader?.init().then(() => {
    const pool = (loader as unknown as { workerPool?: { pool?: number; _initWorker?: (id: number) => void } }).workerPool;
    if (decoders.running) for (let i = 0; i < (pool?.pool ?? 0); i++) pool?._initWorker?.(i);
  }).catch(() => {});
}
function stopDecoders() {
  MeshoptDecoder.useWorkers(0);      // each worker ends itself
  if (meshoptUrl) { URL.revokeObjectURL(meshoptUrl); meshoptUrl = ""; }
  for (const l of [ktx2, plainLoader]) {
    const pool = (l as unknown as { workerPool?: { workerStatus: number; queue: unknown[]; dispose(): void } } | null)?.workerPool;
    if (pool && !pool.workerStatus && !pool.queue.length) pool.dispose();
  }
}
/** Everything that decodes a person's file does it inside `decoders.use`: with no workers the meshopt decoder would decode on the main thread. */
export const decoders = new OnNeed({ start: startDecoders, stop: stopDecoders, keepMs: DECODERS_KEEP_MS });
/** The meshopt decoder as GLTFLoader and the shape files use it. */
const MESHOPT: typeof MeshoptDecoder = {
  ...MeshoptDecoder,
  decodeGltfBufferAsync: (count: number, size: number, source: Uint8Array, mode: string, filter?: string): Promise<Uint8Array> => decoders.use(() => (MeshoptDecoder as any).decodeGltfBufferAsync(count, size, source, mode, filter)),
};
/** The loaders, made once per page: three's own decoders (the KTX2 transcoder is served at `transcoder`, the meshopt decoder is in this chunk). */
export function makeLoaders(renderer: THREE.WebGLRenderer, transcoder: string) {
  ktx2 ??= new PartsLoader(manager).setTranscoderPath(transcoder).detectSupport(renderer);
  const gltf = new GLTFLoader(manager); gltf.setMeshoptDecoder(MESHOPT); gltf.setKTX2Loader(ktx2);
  return { gltf, ktx2 };
}

/** Start the KTX2 transcoder's workers before the first texture needs them (each compiles the transcoder's WebAssembly,
 *  some hundred milliseconds), e.g. while the person's files are still downloading. Once per page. */
let warmed = false;
export function warmLoaders(renderer: THREE.WebGLRenderer, transcoder: string) {
  if (warmed) return; warmed = true;
  const { ktx2: loader } = makeLoaders(renderer, transcoder);
  // as a use of the decoders: with nobody to load after all, the workers started here end like any others
  void decoders.use(() => loader.init().then(() => {
    const pool = (loader as unknown as { workerPool?: { pool?: number; _initWorker?: (id: number) => void } }).workerPool;
    for (let i = 0; i < (pool?.pool ?? 0); i++) pool?._initWorker?.(i);
  })).catch(() => {});
}

/** Eight influences per vertex (lab dqs.ts loadSecondInfluences): a package keeps a complete four-influence set in JOINTS_0 /
 *  WEIGHTS_0 and may add the full eight as a separate whole set in _JOINTS8_0/1, _WEIGHTS8_0/1; then the person is skinned with
 *  that set INSTEAD of set 0. Every other skinned mesh gets a zero second weight set (a missing attribute reads 1 in WebGL). */
const zeroWeights = new Map<number, THREE.BufferAttribute>();
const zeros = (c: number) => { let z = zeroWeights.get(c); if (!z) { z = new THREE.BufferAttribute(new Uint8Array(c * 4), 4, true); zeroWeights.set(c, z); } return z; };
export async function eightInfluences(gltf: any, meshes: THREE.SkinnedMesh[]) {
  for (const me of meshes) {
    const g = me.geometry, A = g.attributes as any; if (g.userData.influences) continue;
    let set: Record<string, THREE.BufferAttribute> = { skinIndex: A.skinIndex, skinWeight: A.skinWeight, skinWeight1: zeros(A.position.count) };
    if (A._joints8_0 && A._joints8_1 && A._weights8_0 && A._weights8_1) set = { skinIndex: A._joints8_0, skinWeight: A._weights8_0, skinIndex1: A._joints8_1, skinWeight1: A._weights8_1 };
    else {
      const a = gltf?.parser.associations.get(me), prim = a && gltf.parser.json.meshes[a.meshes]?.primitives[a.primitives ?? 0], j = prim?.attributes.JOINTS_1, w = prim?.attributes.WEIGHTS_1;
      if (j !== undefined && w !== undefined) {
        const w1: THREE.BufferAttribute = await gltf.parser.getDependency("accessor", w), w0 = (A.skinWeight as THREE.BufferAttribute).clone();
        for (let i = 0; i < w0.count; i++) { const s1 = w1.getX(i) + w1.getY(i) + w1.getZ(i) + w1.getW(i), k = Math.max(0, 1 - s1); w0.setXYZW(i, w0.getX(i) * k, w0.getY(i) * k, w0.getZ(i) * k, w0.getW(i) * k); }
        set = { skinIndex: A.skinIndex, skinWeight: w0, skinIndex1: await gltf.parser.getDependency("accessor", j), skinWeight1: w1 };
      }
    }
    // the joint indices as floats: the package stores them as plain bytes, which Direct3D (Windows browsers) cannot feed to the
    // shader's float input, so the browser built a second copy of every person program at its first draw, seconds each
    const asFloat = (a: THREE.BufferAttribute) => { if (!a || a.normalized || a.array instanceof Float32Array) return a;
      const n = a.count, w = a.itemSize, il = (a as any).isInterleavedBufferAttribute;
      if (!il) return new THREE.Float32BufferAttribute(Float32Array.from(a.array as ArrayLike<number>), w);
      const out = new Float32Array(n * w); for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) out[i * w + k] = a.getComponent(i, k);
      return new THREE.Float32BufferAttribute(out, w); };
    for (const k of ["skinIndex", "skinIndex1"]) if (set[k]) set[k] = asFloat(set[k]!);
    // the set in use only: three uploads every attribute a geometry has, read or not
    for (const k of ["_joints8_0", "_joints8_1", "_weights8_0", "_weights8_1", "skinIndex1"]) g.deleteAttribute(k);
    for (const [k, v] of Object.entries(set)) g.setAttribute(k, v);
    g.userData.influences = set.skinIndex1 ? 8 : 4;
  }
}

/** Where a mesh is a crease, 0 to 1 per vertex (designer, REVIEW-11: shading in the person's own creases; [look]): the vertices
 *  welded by position (seams), then how far each one's neighbours stand above its tangent plane, per edge length (a concave fold, an
 *  eye socket, between the fingers: positive), averaged over cavity_smooth passes so it shades a band, times cavity_gain. On the rest
 *  shape once per geometry: a fold is where it is whatever the body's size. */
export function cavityOf(g: THREE.BufferGeometry): Float32Array {
  const P = g.attributes.position, n = P.count, I = g.index, out = new Float32Array(n);
  // weld by position rounded to 0.01 mm: an open-addressing table of the rounded coordinates, each group named after its
  // first vertex (numbered in vertex order, as the map of string keys this replaces numbered them)
  const K = new Int32Array(n * 3), X = new Float64Array(n * 3);
  for (let v = 0; v < n; v++) { const x = P.getX(v), y = P.getY(v), z = P.getZ(v); X[3 * v] = x; X[3 * v + 1] = y; X[3 * v + 2] = z; K[3 * v] = Math.round(x * 1e5); K[3 * v + 1] = Math.round(y * 1e5); K[3 * v + 2] = Math.round(z * 1e5); }
  let size = 1; while (size < 2 * n) size <<= 1;
  const table = new Int32Array(size).fill(-1), mask = size - 1, rep = new Int32Array(n);
  for (let v = 0; v < n; v++) {
    const a = K[3 * v], b = K[3 * v + 1], c = K[3 * v + 2];
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask;
    for (;;) { const u = table[h]; if (u < 0) { table[h] = v; rep[v] = v; break; } if (K[3 * u] === a && K[3 * u + 1] === b && K[3 * u + 2] === c) { rep[v] = u; break; } h = (h + 1) & mask; }
  }
  const wid = new Int32Array(n), first: number[] = [];
  for (let v = 0; v < n; v++) wid[v] = rep[v] === v ? (first.push(v), first.length - 1) : wid[rep[v]];
  const W = first.length, pos = new Float64Array(W * 3);
  for (let i = 0; i < W; i++) { const v = first[i]; pos[3 * i] = X[3 * v]; pos[3 * i + 1] = X[3 * v + 1]; pos[3 * i + 2] = X[3 * v + 2]; }
  const nrm = new Float64Array(W * 3), sum = new Float64Array(W * 3), cnt = new Float64Array(W), el = new Float64Array(W), nt = I ? I.count : n;
  const edges = new Int32Array(nt * 2); let ne = 0;
  const half = (p: number, q: number) => { sum[3 * p] += pos[3 * q]; sum[3 * p + 1] += pos[3 * q + 1]; sum[3 * p + 2] += pos[3 * q + 2]; cnt[p]++; el[p] += Math.hypot(pos[3 * q] - pos[3 * p], pos[3 * q + 1] - pos[3 * p + 1], pos[3 * q + 2] - pos[3 * p + 2]); };
  const edge = (i: number, j: number) => { edges[ne++] = i; edges[ne++] = j; half(i, j); half(j, i); };
  for (let t = 0; t < nt; t += 3) {
    const a = wid[I ? I.getX(t) : t], b = wid[I ? I.getX(t + 1) : t + 1], c = wid[I ? I.getX(t + 2) : t + 2]; if (a === b || b === c || a === c) continue;
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2], vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    nrm[3 * a] += fx; nrm[3 * a + 1] += fy; nrm[3 * a + 2] += fz; nrm[3 * b] += fx; nrm[3 * b + 1] += fy; nrm[3 * b + 2] += fz; nrm[3 * c] += fx; nrm[3 * c + 1] += fy; nrm[3 * c + 2] += fz;
    edge(a, b); edge(b, c); edge(c, a);
  }
  let c = new Float64Array(W);
  for (let i = 0; i < W; i++) { if (!cnt[i]) continue; const L = Math.hypot(nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]) || 1, e = el[i] / cnt[i] || 1;
    c[i] = ((sum[3 * i] / cnt[i] - pos[3 * i]) * nrm[3 * i] + (sum[3 * i + 1] / cnt[i] - pos[3 * i + 1]) * nrm[3 * i + 1] + (sum[3 * i + 2] / cnt[i] - pos[3 * i + 2]) * nrm[3 * i + 2]) / L / e; }
  for (let it = 0; it < LOOK.cavity_smooth; it++) { const acc = new Float64Array(W), k = new Float64Array(W);
    for (let e = 0; e < ne; e += 2) { const i = edges[e], j = edges[e + 1]; acc[i] += c[j]; k[i]++; acc[j] += c[i]; k[j]++; }
    const nx = new Float64Array(W); for (let i = 0; i < W; i++) nx[i] = k[i] ? 0.5 * c[i] + 0.5 * acc[i] / k[i] : c[i]; c = nx; }
  for (let v = 0; v < n; v++) out[v] = Math.min(1, Math.max(0, c[wid[v]] * LOOK.cavity_gain));
  return out;
}
/** Until the meshes carry `_CONTACT`: the masks from skin weights, as the manifest's `contact.masksFromWeights` says. */
export function contactMasks(manifest: any, meshes: THREE.SkinnedMesh[]) {
  const M = manifest.contact?.masksFromWeights; if (!M) return;
  for (const me of meshes) { const g = me.geometry, A = g.attributes as any; if (A._contact) continue;
    const n = A.position.count, out = new Float32Array(n * 4);
    const table = ["x", "y", "z"].map((ch) => me.skeleton.bones.map((b) => M[ch]?.[b.name] ?? 0));
    for (const [ji, wi] of [[A.skinIndex, A.skinWeight], [A.skinIndex1, A.skinWeight1]]) { if (!ji || !wi) continue;
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const w = wi.getComponent(i, k); if (!w) continue; const j = ji.getComponent(i, k); for (let c = 0; c < 3; c++) out[i * 4 + c] += w * table[c][j]; } }
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i]);
    g.setAttribute("_contact", new THREE.BufferAttribute(out, 4)); }
}

/** Each texture of a material (or of a table of its slots) that `swap` names, replaced. */
export function swapSlots(holder: any, swap: ReadonlyMap<THREE.Texture, THREE.Texture>) {
  if (holder) for (const k of TEXTURE_SLOTS) { const n = holder[k] && swap.get(holder[k]); if (n) holder[k] = n; }
}

/** One shape file (FORMAT.md 2d), read: the base positions and the targets' displacements of its source vertices. `work` and
 *  `normals` hold one person's body while it is worked out (avatar.ts applyBakes), never longer. `meshes`: which meshes (their
 *  place in `Family.meshes`) the result is written into, and by which source vertex. */
export interface ShapeFile { vertices: number; names: string[]; scales: number[]; base: Float32Array; deltas: Int16Array; work: Float32Array; normals: Float32Array; meshes: { mesh: number; src: ArrayLike<number> | null }[] }
/** A person drawn from a family. */
export interface Member {
  /** Textures were replaced by others (their first parts by the whole ones): draw from the new ones. */
  exchange(swap: ReadonlyMap<THREE.Texture, THREE.Texture>): void;
}
/** A side texture of the packages (a tone, a weave, the trousers' seated folds) by address, and the families that use it: the
 *  weaves are both operators'. `now`: the texture once it has arrived. */
interface Side { texture: Promise<THREE.Texture>; now: THREE.Texture | null; users: Set<Family> }
interface Page { families: Map<string, Family>; sides: Map<string, Side>; turn: Promise<unknown>; pictures: LeanPictures }
const PAGES = new WeakMap<THREE.WebGLRenderer, Page>();
const pageOf = (r: THREE.WebGLRenderer) => { let p = PAGES.get(r); if (!p) PAGES.set(r, p = { families: new Map(), sides: new Map(), turn: Promise.resolve(), pictures: new LeanPictures(remakePictures) }); return p; };
// ---- the textures' pictures in the page go once the graphics chip has them (lean-pictures.ts): every level of a compressed texture
// (the demo's two packages: 10 MB) and the canvas a body mask was combined in (4 MB each). When the chip needs one again (the graphics
// context was lost; a texture's settings changed), its file is fetched and transcoded again, exactly as it was the first time.
/** How a picture is made again, and the levels (shared by every texture of the picture) its data go back into. */
const REMAKE = new WeakMap<Picture, () => Promise<THREE.Texture>>(), LEVELS = new WeakMap<Picture, { data: unknown; width: number; height: number }[]>();
function lean(pictures: LeanPictures, t: THREE.Texture, make: () => Promise<THREE.Texture>) {
  const source = t.source as Picture, levelled = !!(t as THREE.CompressedTexture).isCompressedTexture;
  if (HOLD.has(levelled ? "levels" : "masks")) return;
  if (levelled) {
    if (!t.mipmaps?.length) return;
    if (!LEVELS.has(source)) LEVELS.set(source, t.mipmaps as { data: unknown; width: number; height: number }[]);
    const levels = LEVELS.get(source)!;
    if (!REMAKE.has(source)) REMAKE.set(source, make);
    pictures.add(t, () => dropLevels(levels));
  } else { if (!REMAKE.has(source)) REMAKE.set(source, make); pictures.add(t, dropImage); }
}
async function remakePictures(sources: Picture[]) {
  await Promise.all(sources.map(async (source) => {
    const make = REMAKE.get(source); if (!make) throw new Error("a person's texture has no file to come back from");
    const fresh = await make(), levels = LEVELS.get(source);
    if (!levels) { source.data = fresh.image; return; }
    const got = fresh.mipmaps as { data: unknown; width: number; height: number }[];
    if (got.length !== levels.length || got.some((l, i) => l.width !== levels[i]!.width || l.height !== levels[i]!.height || !l.data)) throw new Error("a person's texture came back in another size");
    levels.forEach((l, i) => { l.data = got[i]!.data; });
  }));
}
/** A texture file that can be read again: not one inside the model file. */
const again = (url: string | undefined): url is string => !!url && !/^(data|blob):/i.test(url);
/** The next frame (or, in a page that draws none, soon). */
const frame = () => new Promise<void>((done) => { const t = setTimeout(done, 50); requestAnimationFrame(() => { clearTimeout(t); done(); }); });
/** How long one slice of texture uploads may take the main thread (ms): the exchange of a family's textures is spread over frames. */
const UPLOAD_MS = 4;

export class Family {
  manifest: any; readonly base: string;
  /** The parsed model and its skinned meshes: what people are copied from. */
  root!: THREE.Object3D; meshes: THREE.SkinnedMesh[] = []; shapes: ShapeFile[] = [];
  /** Absolute address of each texture's first part -> its top part (the manifest's `progressive.top`; asset contract 14.6). */
  readonly tops = new Map<string, string>();
  /** True once everything drawn is whole (and from then on textures load whole). */
  complete = false;
  private completing: Promise<void> | null = null;
  private readonly members = new Set<Member>();
  /** The model's own textures (its materials'), and the body masks by what they combine. */
  private own: THREE.Texture[] = []; private masks = new Map<string, Promise<THREE.Texture>>();
  /** The meshes whose vertices are written per person, by their place in `meshes`. */
  private written = new Set<number>();
  /** The last person's geometries, kept with the family: three frees a vertex buffer with a geometry that has it. */
  private last: THREE.BufferGeometry[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly ready: Promise<void>;

  /** A person joins the family of a package: the package is loaded by the first one. Leaves by `leave`. */
  static async join(renderer: THREE.WebGLRenderer, transcoder: string, url: string, who: Member): Promise<Family> {
    const page = pageOf(renderer);
    let f = page.families.get(url); if (!f) page.families.set(url, f = new Family(renderer, transcoder, url, page));
    f.members.add(who); clearTimeout(f.timer);
    try { await f.ready; return f; } catch (err) { f.leave(who); throw err; }
  }
  /** The families a renderer has now, for checks: their names, how many people each draws, whether its textures are whole. */
  static list(renderer: THREE.WebGLRenderer) { return [...pageOf(renderer).families.values()].map((f) => ({ name: f.manifest?.name as string | undefined, people: f.members.size, whole: f.complete })); }
  /** The view is closed: what nobody uses goes now. */
  static close(renderer: THREE.WebGLRenderer) {
    const page = PAGES.get(renderer); if (!page) return;
    for (const f of [...page.families.values()]) if (!f.members.size) f.end();
    if (!page.families.size && !page.sides.size) { page.pictures.dispose(); PAGES.delete(renderer); }
  }

  private constructor(private renderer: THREE.WebGLRenderer, private transcoder: string, private url: string, private page: Page) {
    this.base = url.slice(0, url.lastIndexOf("/") + 1);
    this.ready = this.open();
    this.ready.catch(() => { if (page.families.get(url) === this) page.families.delete(url); });      // the next person tries again
  }
  private at(path: string) { return new URL(path, new URL(this.base, location.href)).href; }
  private async bytes(url: string) { const r = await fetch(withRevision(url)); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r.arrayBuffer(); }

  private async open() {
    const r = await fetch(withRevision(this.url)); if (!r.ok) throw new Error(`the person's package answered ${r.status} (${this.url})`);
    const m = this.manifest = await r.json();
    for (const [first, top] of Object.entries<string>(m.progressive?.top ?? {})) this.tops.set(this.at(first), this.at(top));
    this.complete = !this.tops.size;
    // the shape files and the pose list asked for now, beside the GLB, and read when their turn comes
    const early = (file: string) => { const p = this.bytes(this.base + file); p.catch(() => {}); return p; };
    const bakes: any[] = [m.shape?.bake ?? []].flat().filter((b: any) => b?.file), files = bakes.map((b) => early(b.file)), poses = m.posesFile && !m.poses ? early(m.posesFile) : null;
    await MeshoptDecoder.ready;
    // one use of the decoders for the whole model: its buffers and textures come one after the other
    const gltf = await decoders.use(() => makeLoaders(this.renderer, this.transcoder).gltf.loadAsync(this.base + m.glb));
    this.root = gltf.scene; this.root.updateMatrixWorld(true);
    const own = new Set<THREE.Texture>();
    this.root.traverse((o: any) => {
      if (o.isMesh) { o.castShadow = !(o.material?.transparent || o.material?.transmission > 0 || /^(cornea|lens)/i.test(o.material?.name ?? "") || /^(eyeball|eye_wetline|clay_eyeball|lashes)/i.test(o.name ?? ""));      // clear shells and the eyeballs cast no shadow; the alpha-blended lash cards neither (a solid quad in the map)
        o.receiveShadow = true; o.frustumCulled = false;
        for (const k of TEXTURE_SLOTS) if (o.material?.[k]) own.add(o.material[k]); }
      if (o.isSkinnedMesh) this.meshes.push(o);
    });
    this.own = [...own];
    for (const t of this.own) { const file = fileOf.get(t.source); if (again(file)) lean(this.page.pictures, t, () => makeLoaders(this.renderer, this.transcoder).ktx2.loadAsync(file)); }
    await eightInfluences(gltf, this.meshes); contactMasks(m, this.meshes);
    for (const me of this.meshes) if (!me.geometry.attributes._cavity) me.geometry.setAttribute("_cavity", new THREE.BufferAttribute(cavityOf(me.geometry), 1));   // shading in its own creases (shaders.ts)
    for (const [i, b] of bakes.entries()) await this.readShape(b, await files[i]!);
    const lids = this.lids(); this.meshes.forEach((me, i) => { if (lids.has(me.name)) this.written.add(i); });
    if (poses) { const pb = await poses.catch(() => null); if (pb) m.poses = JSON.parse(new TextDecoder().decode(pb)); }
    m.poses ??= [{ name: "Rest", dofs: {} }];
  }
  /** The meshes whose eyelid vertices ride on the eyeballs (eyes.ts). */
  lids(): Set<string> { return new Set((this.manifest.eyes?.lift ?? []).map((l: any) => l.mesh)); }
  // Files: the lab's raw layout (float32 base[N*3], then int16 targets[K][N*3]) or MP's meshopt encoding of the same numbers.
  private async readShape(b: any, buf: ArrayBuffer) {
    const N = b.vertices, K = b.targets.length, lids = this.lids(); let base: Float32Array, deltas: Int16Array;
    if (b.encoding === "meshopt") {
      const D = MESHOPT, src = (v: any) => new Uint8Array(buf, v.byteOffset, v.byteLength);
      const [B, T]: Uint8Array[] = await Promise.all([D.decodeGltfBufferAsync(N, 12, src(b.base), "ATTRIBUTES"), D.decodeGltfBufferAsync(K * N, 8, src(b.deltas), "ATTRIBUTES")]);
      base = new Float32Array(B!.buffer, B!.byteOffset, N * 3).slice(); const t4 = new Int16Array(T!.buffer, T!.byteOffset, K * N * 4);
      deltas = new Int16Array(K * N * 3); for (let i = 0, j = 0; i < K * N; i++, j += 4) { deltas[i * 3] = t4[j]; deltas[i * 3 + 1] = t4[j + 1]; deltas[i * 3 + 2] = t4[j + 2]; }
    } else {
      if (buf.byteLength < N * 12 + K * N * 6) throw new Error(`${b.file}: too short for ${N} vertices and ${K} targets`);
      base = new Float32Array(buf, 0, N * 3).slice(); deltas = new Int16Array(buf.slice(N * 12, N * 12 + K * N * 6));
    }
    if (b.frame === "blender") {            // +x left, -y forward, +z up  ->  +x left, +y up, +z forward
      for (let i = 0; i < N * 3; i += 3) { const y = base[i + 1]; base[i + 1] = base[i + 2]; base[i + 2] = -y; }
      for (let i = 0; i < K * N * 3; i += 3) { const y = deltas[i + 1]; deltas[i + 1] = deltas[i + 2]; deltas[i + 2] = -y === 32768 ? 32767 : -y; }
    }
    const o = b.offset ?? [0, 0, 0]; for (let i = 0; i < N * 3; i += 3) { base[i] += o[0]; base[i + 1] += o[1]; base[i + 2] += o[2]; }
    const meshes = (b.meshes ?? ["body"]).flatMap((n: string) => this.meshes.flatMap((me, mesh) => (named(me, n) ? [mesh] : []))).map((mesh: number) => {
      const me = this.meshes[mesh]!, a = me.geometry.getAttribute("_src"), c = me.geometry.attributes.position.count;
      if (!a && c !== N) throw new Error(`mesh ${me.name}: no _SRC attribute and its vertex count is not ${N}`);
      const src = a ? (a.array as ArrayLike<number>) : null;
      me.geometry.deleteAttribute("_src");      // read here only, not by a shader
      if (lids.has(me.name)) {      // rest positions of the base shape: eyes.ts finds its lid vertices by them
        const rest = me.geometry.userData.bakeBase = new Float32Array(c * 3);
        for (let v = 0; v < c; v++) { const s = (src ? src[v]! : v) * 3; rest[v * 3] = base[s]; rest[v * 3 + 1] = base[s + 1]; rest[v * 3 + 2] = base[s + 2]; }
      }
      this.written.add(mesh);
      return { mesh, src };
    });
    this.shapes.push({ vertices: N, names: b.targets, scales: b.targetScale ?? b.targets.map(() => 1), base, deltas, work: new Float32Array(N * 3), normals: new Float32Array(N * 3), meshes });
  }

  // ---- a person's own
  /** A person's copy of the model: its own joints, skeletons and materials, its own positions and normals where they are written;
   *  everything else is the family's. `meshes` in the family's order. */
  copy(): { root: THREE.Object3D; meshes: THREE.SkinnedMesh[]; skeletons: THREE.Skeleton[] } {
    const root = this.root.clone(), from: THREE.Object3D[] = [], to: THREE.Object3D[] = [], meshes: THREE.SkinnedMesh[] = [];
    this.root.traverse((o) => from.push(o)); root.traverse((o) => to.push(o));
    const twin = new Map(from.map((o, i) => [o, to[i]!])), skeletons = new Map<THREE.Skeleton, THREE.Skeleton>(), materials = new Map<THREE.Material, THREE.Material>();
    for (const o of to as any[]) {
      if (!o.isMesh) continue;
      let m = materials.get(o.material); if (!m) materials.set(o.material, m = (o.material as THREE.Material).clone());
      o.material = m;
      if (!o.isSkinnedMesh) continue;
      // the inverse bind matrices are copied, not shared: the body's shape rewrites them (Avatar.applyShape). Skeleton.clone shares
      // them, and the person placed last decided how everyone's skin hung on its joints (operator B sat too low, 2026-12-02)
      const s = o.skeleton as THREE.Skeleton; let k = skeletons.get(s);
      if (!k) skeletons.set(s, k = new THREE.Skeleton(s.bones.map((b) => twin.get(b) as THREE.Bone), s.boneInverses.map((i) => i.clone())));
      o.skeleton = k;
      if (this.written.has(meshes.length)) o.geometry = ownGeometry(o.geometry);
      meshes.push(o);
    }
    root.updateMatrixWorld(true);
    return { root, meshes, skeletons: [...skeletons.values()] };
  }
  /** A person leaves, with its meshes' geometries. */
  leave(who: Member, geometries: THREE.BufferGeometry[] = []) {
    if (!this.members.delete(who)) return;
    const mine = geometries.filter((g) => g.userData.own);
    if (this.members.size) { for (const g of mine) this.free(g); return; }
    this.last = mine;
    clearTimeout(this.timer); this.timer = setTimeout(() => this.end(), KEEP_MS);
  }
  /** A person's geometry goes: its own buffers only, the others still draw from the family's. */
  private free(g: THREE.BufferGeometry) {
    for (const k of Object.keys(g.attributes)) if (!(g.userData.own as string[]).includes(k)) g.deleteAttribute(k);
    g.setIndex(null); g.dispose();
  }
  private end() {
    clearTimeout(this.timer);
    if (this.members.size || this.page.families.get(this.url) !== this) return;
    this.page.families.delete(this.url);
    for (const g of this.last) g.dispose();
    for (const me of this.meshes) me.geometry.dispose();
    for (const t of this.own) t.dispose();
    for (const p of this.masks.values()) void p.then((t) => t.dispose(), () => {});
    for (const [url, side] of this.page.sides) if (side.users.delete(this) && !side.users.size) { this.page.sides.delete(url); void side.texture.then((t) => t.dispose(), () => {}); }
  }

  // ---- textures
  /** A side file of the package, relative to its manifest: KTX2 through the KTX2 loader, PNG or JPEG through the image loader. */
  load = (path: string): Promise<THREE.Texture> => {
    const url = this.at(path), { sides } = this.page;
    let side = sides.get(url);
    if (!side) {
      const ktx = /\.ktx2(\?|$)/i.test(url), whole = ktx && this.complete && this.tops.has(url);
      const make = (): Promise<THREE.Texture> => (whole ? this.whole(url) : makeLoaders(this.renderer, this.transcoder).ktx2.loadAsync(url));
      const s: Side = side = { users: new Set(), now: null, texture: ktx ? make() : new THREE.TextureLoader(manager).loadAsync(url) };
      sides.set(url, s);
      s.texture.then((t) => { s.now ??= t; if (ktx && sides.get(url) === s) lean(this.page.pictures, t, make); }, () => { if (sides.get(url) === s) sides.delete(url); });
    }
    side.users.add(this);
    const s = side;
    // a family whose textures are whole meets one that another family still draws from its first part
    return !this.complete ? s.texture : s.texture.then(async (t) => { if (!this.partOf(t)) return t; this.complete = false; await this.completeTextures(); return s.texture; });
  };
  /** The body masks of the worn garments combined (lighter wins) into one texture in the body's UV space. */
  mask(paths: string[]): Promise<THREE.Texture> {
    if (!paths.length) return Promise.resolve(NO_MASK);
    const key = paths.join("|"); let p = this.masks.get(key);
    if (!p) { this.masks.set(key, p = this.combineMasks(paths)); p.then((t) => { if (this.masks.get(key) === p) lean(this.page.pictures, t, () => this.combineMasks(paths)); }, () => this.masks.delete(key)); }
    return p;
  }
  private async combineMasks(paths: string[]): Promise<THREE.Texture> {
    // fetched (the prefetch has them in the cache) and decoded off the main thread: as <img> loads they waited up to 0.4 s
    // behind the texture downloads, the browser holding images back while other requests run
    const imgs = await Promise.all(paths.map(async (p) => {
      const r = await fetch(withRevision(this.base + p)); if (!r.ok) throw new Error("mask not found: " + p);
      return createImageBitmap(await r.blob());
    }));
    const n = Math.min(STYLE.mask_size, Math.max(...imgs.map((i) => i.width))), c = document.createElement("canvas"); c.width = c.height = n;
    const x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, n, n); x.globalCompositeOperation = "lighten";
    for (const i of imgs) { x.drawImage(i, 0, 0, n, n); i.close(); }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = STYLE.mask_anisotropy; t.needsUpdate = true;
    return t;
  }
  // Textures come in two parts (asset contract 14.6): drawn first from the smaller levels, completed when a person is drawn large.
  /** The first part a texture was made from; null for a whole one. */
  private partOf(t: THREE.Texture): string | null { const u = fileOf.get(t.source); return u && this.tops.has(u) ? u : null; }
  /** Everything this family draws from a first part now. */
  private parts() { return [...this.own, ...[...this.page.sides.values()].flatMap((s) => (s.users.has(this) && s.now ? [s.now] : []))].filter((t) => this.partOf(t)); }
  /** Addresses of the top parts that would complete it, for the browser's cache to have them in time. */
  topFiles(): string[] { return [...new Set(this.parts().map((t) => withRevision(this.tops.get(this.partOf(t)!)!)))]; }
  /** One KTX2 texture whole: its first and top parts fetched (the first from the cache), joined to the original file, transcoded. */
  private async whole(url: string): Promise<THREE.Texture> {
    const [a, b] = await Promise.all([this.bytes(url), this.bytes(this.tops.get(url)!)]), file = joinKtx2(new Uint8Array(a), new Uint8Array(b));
    return new Promise<THREE.Texture>((res, rej) => makeLoaders(this.renderer, this.transcoder).ktx2.parse(file.buffer as ArrayBuffer, (t: any) => res(t), rej));      // not recorded in fileOf: it is whole
  }
  /** Every texture drawn from a first part replaced by the whole one, with the same settings, for everybody who draws from it.
   *  The whole ones are on the graphics chip before anything changes, so the exchange itself costs a frame nothing. Resolves at
   *  once for a package without parts; safe to call again. */
  completeTextures(): Promise<void> {
    if (this.complete) return Promise.resolve();
    if (!this.completing) {
      // one family after the other: they share side textures
      // the decoders are up while the whole textures are fetched (startDecoders)
      const run = this.completing = this.page.turn.then(() => decoders.use(() => this.exchangeParts())).finally(() => { if (this.completing === run) this.completing = null; });
      this.page.turn = run.catch(() => {});
    }
    return this.completing;
  }
  private async exchangeParts() {
    const whole = new Map<string, THREE.Texture>(), swap = new Map<THREE.Texture, THREE.Texture>();
    // a tone may load while the whole textures arrive: look again until nothing drawn is a first part
    for (;;) {
      await Promise.all([...this.page.sides.values()].map((s) => (s.users.has(this) ? s.texture.catch(() => null) : null)));
      const left = this.parts().filter((t) => !swap.has(t)); if (!left.length) break;
      await Promise.all([...new Set(left.map((t) => this.partOf(t)!))].map(async (u) => { if (!whole.has(u)) whole.set(u, await this.whole(u)); }));
      // every texture of a whole picture is made before the first is given to the chip: the picture's levels go once the chip has it in every form
      const made: THREE.Texture[] = [];
      for (const t of left) {
        const u = this.partOf(t)!, w: any = whole.get(u)!, n: any = t.clone(); n.source = w.source; n.mipmaps = w.mipmaps; n.format = w.format; n.type = w.type; n.needsUpdate = true;
        swap.set(t, n); made.push(n); lean(this.page.pictures, n, () => this.whole(u));
      }
      let t0 = performance.now();
      for (const n of made) {
        this.renderer.initTexture(n);
        if (performance.now() - t0 > UPLOAD_MS) { await frame(); t0 = performance.now(); }
      }
    }
    // a whole picture that was let go of before a later round asked for it again (a tone that arrived meanwhile): there before anything is exchanged
    await this.page.pictures.settled(); for (const n of swap.values()) this.renderer.initTexture(n);
    for (const s of this.page.sides.values()) { const n = s.now && swap.get(s.now); if (n) { s.now = n; s.texture = Promise.resolve(n); } }
    for (const f of this.page.families.values()) {
      f.own = f.own.map((t) => swap.get(t) ?? t);
      for (const me of f.meshes) swapSlots(me.material, swap);
      for (const m of f.members) m.exchange(swap);
    }
    this.complete = true;
    for (const t of swap.keys()) t.dispose();
  }
}
/** A mesh of this name, or one of its parts (a mesh of several materials). */
export const named = (me: THREE.Object3D, n: string) => me.name === n || me.name.replace(/_\d+$/, "") === n;
/** A geometry with positions and normals of its own (`userData.own` names them) and everything else the family's. */
function ownGeometry(s: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), own = ["position", "normal"];
  g.name = s.name; g.index = s.index; g.groups = s.groups; g.morphAttributes = s.morphAttributes; g.morphTargetsRelative = s.morphTargetsRelative;
  g.boundingBox = s.boundingBox?.clone() ?? null; g.boundingSphere = s.boundingSphere?.clone() ?? null; g.userData = { ...s.userData, own };
  for (const [k, a] of Object.entries(s.attributes)) g.setAttribute(k, own.includes(k) ? (a as THREE.BufferAttribute).clone() : a);
  return g;
}
