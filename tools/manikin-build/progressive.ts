// bun tools/manikin-build/progressive.ts [--only operator-m,...]      (also the last step of pack.ts for each package)
//
// The packed person's textures in two parts, so the viewer can draw the operator with a smaller texture set first and
// complete it moments later (asset contract section 14.6, "First and top parts"):
//   1. the GLB's images move out of the GLB into textures/<image name>, byte for byte; the GLB names them by URI (the
//      geometry's bytes are unchanged, only their offsets in the binary chunk). The GLB alone is then 2 MB of meshopt
//      geometry that the server's Zstandard compresses by a third, which it skipped while 4 MB of KTX2 sat inside.
//   2. every KTX2 file of the package (textures/, maps/, tones/, ../shared/maps/) of at least texture.split_min_bytes is
//      cut before its texture.first_drop_levels largest mip levels (shared/ktx2-levels.ts): the file keeps its name and
//      becomes the first part, a valid KTX2 of the smaller levels; <name>.top.bin holds the rest. Joined, the two give
//      the original file byte for byte, which this tool checks for every file.
//   3. the manifest's `progressive` block lists the GLB's image files and, per split file, its top part.
// Runs on a package as pack.ts wrote it (or as committed before this step): a package that already has a `progressive`
// block is left as it is. Writes PROVENANCE.json's files, budget and validator reading again when run on its own.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { createRequire } from "node:module";
import { loadParams } from "../../generator/params.ts";
import { splitKtx2, joinKtx2, splittable, topSize } from "../../shared/ktx2-levels.ts";
import { packageInfo, readGlb, sha256 } from "./package-info.ts";

const ROOT = resolve(import.meta.dir, "../..");
const OUT = join(ROOT, "assets", "manikin");
const P = loadParams(join(OUT, "params"), ["packaging"]);
const num = (k: string) => P.num(k, "pack");

const pad4 = (n: number) => (n + 3) & ~3;
function glbOf(json: any, bin: Uint8Array): Uint8Array {
  let js = new TextEncoder().encode(JSON.stringify(json)); const jp = (4 - (js.byteLength % 4)) % 4;
  if (jp) { const t = new Uint8Array(js.byteLength + jp); t.set(js); t.fill(0x20, js.byteLength); js = t; }
  const bl = pad4(bin.byteLength), total = 12 + 8 + js.byteLength + (bl ? 8 + bl : 0), out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.byteLength, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20);
  if (bl) { const b0 = 20 + js.byteLength; dv.setUint32(b0, bl, true); dv.setUint32(b0 + 4, 0x004e4942, true); out.set(bin, b0 + 8); }
  return out;
}

/** The GLB with its images as files beside it: returns the new GLB and the image files (path relative to the package). */
export function externalImages(glb: Uint8Array): { glb: Uint8Array; files: { path: string; bytes: Uint8Array }[] } {
  const { json, bin } = readGlb(glb);
  if (!(json.images ?? []).length) return { glb, files: [] };
  if (json.images.some((im: any) => im.uri !== undefined)) throw new Error("the GLB already names image files");
  const imageViews = new Set<number>(json.images.map((im: any) => im.bufferView));
  const files: { path: string; bytes: Uint8Array }[] = [], used = new Set<string>();
  json.images = json.images.map((im: any, i: number) => {
    const bv = json.bufferViews[im.bufferView], bytes = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    let name = String(im.name ?? `image${i}`).replace(/[^A-Za-z0-9_.-]/g, "_").replace(/^[^A-Za-z0-9]+/, "");
    if (!/\.ktx2$/i.test(name)) { if (im.mimeType !== "image/ktx2") throw new Error(`image ${i} is ${im.mimeType}, not KTX2`); name += ".ktx2"; }
    if (used.has(name)) name = name.replace(/\.ktx2$/i, `_${i}.ktx2`);
    used.add(name);
    files.push({ path: `textures/${name}`, bytes: bytes.slice() });
    const { bufferView: _bv, ...rest } = im;
    return { ...rest, uri: `textures/${name}` };
  });
  // the binary chunk without the images: every other range in buffer 0 (plain views, and meshopt's compressed data) in its
  // original order, each at a 4-byte boundary
  const ranges: { view: any; ext: boolean; off: number; len: number }[] = [];
  json.bufferViews.forEach((bv: any, i: number) => {
    if (imageViews.has(i)) return;
    const e = bv.extensions?.EXT_meshopt_compression;
    if (e && (e.buffer ?? 0) === 0) ranges.push({ view: bv, ext: true, off: e.byteOffset ?? 0, len: e.byteLength });
    else if (!e && bv.buffer === 0) ranges.push({ view: bv, ext: false, off: bv.byteOffset ?? 0, len: bv.byteLength });
  });
  ranges.sort((a, b) => a.off - b.off);
  let size = 0; for (const r of ranges) size = pad4(size) + r.len;
  const out = new Uint8Array(pad4(size)); let at = 0;
  for (const r of ranges) {
    at = pad4(at); out.set(bin.subarray(r.off, r.off + r.len), at);
    if (r.ext) r.view.extensions.EXT_meshopt_compression.byteOffset = at; else r.view.byteOffset = at;
    at += r.len;
  }
  // renumber the views
  const remap = new Map<number, number>(); const views: any[] = [];
  json.bufferViews.forEach((bv: any, i: number) => { if (!imageViews.has(i)) { remap.set(i, views.length); views.push(bv); } });
  json.bufferViews = views;
  for (const a of json.accessors ?? []) {
    if (a.bufferView !== undefined) a.bufferView = remap.get(a.bufferView);
    if (a.sparse) { a.sparse.indices.bufferView = remap.get(a.sparse.indices.bufferView); a.sparse.values.bufferView = remap.get(a.sparse.values.bufferView); }
  }
  json.buffers[0].byteLength = out.byteLength;
  return { glb: glbOf(json, out), files };
}

/** Every accessor of a GLB decoded (meshopt included), for the check that moving the images changed no geometry. */
async function accessors(path: string): Promise<string> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(path), h = new Bun.CryptoHasher("sha256");
  for (const a of doc.getRoot().listAccessors()) { const arr = a.getArray()!; h.update(a.getName() + a.getType() + a.getComponentType()); h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)); }
  for (const t of doc.getRoot().listTextures()) h.update(t.getImage()!);
  return h.digest("hex");
}

const ktx2Paths = (m: any, images: string[]): string[] => {
  const s = new Set<string>(images);
  for (const mat of Object.values<any>(m.materials ?? {})) { if (mat?.detailNormal) s.add(mat.detailNormal); if (mat?.poseNormal?.posed) s.add(mat.poseNormal.posed); if (mat?.clearcoatMap) s.add(mat.clearcoatMap); }
  for (const t of m.tones?.list ?? []) { for (const f of Object.values<string>(t.textures ?? {})) s.add(f); for (const mat of Object.values<any>(t.materials ?? {})) if (mat?.detailNormal) s.add(mat.detailNormal); }
  return [...s].filter((p) => /\.ktx2$/i.test(p));
};
export const topPath = (p: string) => p.replace(/\.ktx2$/i, ".top.bin");

/** Steps 1 to 3 for one package folder. Returns what it did, for the build log; null if the package had it already. */
export async function progressivePackage(dir: string, name: string): Promise<{ log: string[]; settings: Record<string, number> } | null> {
  const mf = join(dir, `${name}.avatar.json`), m = JSON.parse(readFileSync(mf, "utf8"));
  if (m.progressive) return null;
  const drop = num("texture.first_drop_levels"), minBytes = num("texture.split_min_bytes"), log: string[] = [];
  if (!readGlb(new Uint8Array(readFileSync(join(dir, m.glb)))).json.images?.length && !ktx2Paths(m, []).length) return null;     // no textures (the clay figure)
  // 1. images out of the GLB
  const glbPath = join(dir, m.glb), before = await accessors(glbPath), original = new Uint8Array(readFileSync(glbPath));
  const { glb, files } = externalImages(original);
  for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f.bytes); }
  writeFileSync(glbPath, glb);
  if (await accessors(glbPath) !== before) throw new Error(`${name}: the GLB's accessors or images changed when its images moved out`);
  log.push(`${files.length} images moved out of the GLB into textures/ byte for byte (${original.byteLength} -> ${glb.byteLength} bytes; every accessor and image decodes the same)`);
  // 2. first and top parts
  const images = files.map((f) => f.path), top: Record<string, string> = {};
  let split = 0, kept = 0;
  for (const p of ktx2Paths(m, images)) {
    const file = normalize(join(dir, p)), tp = topPath(p), tfile = normalize(join(dir, tp));
    const bytes = new Uint8Array(readFileSync(file));
    if (existsSync(tfile) && new DataView(bytes.buffer, bytes.byteOffset).getUint32(20, true) < topSize(new Uint8Array(readFileSync(tfile))).width) { top[p] = tp; continue; }   // a shared map the other package split already
    if (bytes.byteLength < minBytes || splittable(bytes, drop) !== true) { kept++; continue; }
    const parts = splitKtx2(bytes, drop), back = joinKtx2(parts.first, parts.top);
    if (back.byteLength !== bytes.byteLength || sha256(back) !== sha256(bytes)) throw new Error(`${p}: first and top parts do not join to the original`);
    writeFileSync(file, parts.first); writeFileSync(tfile, parts.top); top[p] = tp; split++;
  }
  log.push(`${split} KTX2 files split before their ${drop} largest mip level(s) into a first part (a KTX2 of the smaller levels) and a top part (*.top.bin); ${kept} under ${minBytes} bytes kept whole; every pair joins to the original byte for byte`);
  // 3. the manifest
  m.progressive = {
    note: "Textures in two parts (asset contract 14.6): each listed KTX2 file is a complete KTX2 of the smaller mip levels, drawn first; its top part (KTX2TOP1, shared/ktx2-levels.ts) completes it to the original file. images: the GLB's image files, so a loader can ask for them before the GLB has arrived.",
    firstDropLevels: drop, images, top,
  };
  writeFileSync(mf, JSON.stringify(m) + "\n");
  return { log, settings: { "texture.first_drop_levels": drop, "texture.split_min_bytes": minBytes } };
}

/** PROVENANCE.json's files, budget and validator reading after this step (the rest is pack.ts's record, kept). */
export async function refreshProvenance(dir: string, name: string, step: { log: string[]; settings: Record<string, number> }) {
  const pf = join(dir, "PROVENANCE.json"), prov = JSON.parse(readFileSync(pf, "utf8")), info = packageInfo(dir, name);
  const files: Record<string, { bytes: number; sha256: string }> = {};
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f !== "PROVENANCE.json") files[relative(dir, p)] = { bytes: statSync(p).size, sha256: sha256(new Uint8Array(readFileSync(p))) }; } };
  walk(dir);
  for (const f of [...info.core, ...Object.values(info.tones).flat()].filter((x) => x.path.startsWith("../"))) files[f.path] = { bytes: f.bytes, sha256: f.sha256 };
  prov.files = files;
  prov.built.progressive = { command: `bun tools/manikin-build/progressive.ts --only ${name}`, settings: step.settings, log: step.log };
  for (const [k, v] of Object.entries(step.settings)) prov.built.settings[k] = v;
  prov.validator.accepted = await validatorIssues(dir, name);
  prov.budget = { ...prov.budget, transfer_bytes: info.transferBytes, core_bytes: info.coreBytes, core: info.core, tones: Object.fromEntries(Object.entries(info.tones).map(([k, f]) => [k, f.reduce((s, x) => s + x.bytes, 0)])), styles: info.styles, totals: info.totals };
  writeFileSync(pf, JSON.stringify(prov, null, 1) + "\n");
  return info;
}

/** The Khronos validator on the GLB with its image files (errors and warnings, less "cannot read meshopt / KTX2"). */
export async function validatorIssues(dir: string, name: string): Promise<string[]> {
  const v = createRequire(import.meta.url)("gltf-validator"), m = JSON.parse(readFileSync(join(dir, `${name}.avatar.json`), "utf8"));
  const rep = await v.validateBytes(new Uint8Array(readFileSync(join(dir, m.glb))), { maxIssues: 500, externalResourceFunction: (uri: string) => Promise.resolve(new Uint8Array(readFileSync(join(dir, decodeURIComponent(uri))))) });
  return [...new Set<string>(rep.issues.messages.filter((x: any) => x.severity <= 1 && x.code !== "IMAGE_UNRECOGNIZED_FORMAT" && !(x.code === "VALUE_NOT_IN_LIST" && /^\/images\/\d+\/mimeType$/.test(x.pointer ?? ""))).map((x: any) => `${x.code} ${x.pointer ?? ""}`))].sort();
}

if (import.meta.main) {
  const i = process.argv.indexOf("--only"), only = i >= 0 ? process.argv[i + 1].split(",") : readdirSync(OUT).filter((d) => existsSync(join(OUT, d, `${d}.avatar.json`)));
  for (const name of only) {
    const dir = join(OUT, name), step = await progressivePackage(dir, name);
    if (!step) { console.log(`${name}: already in parts`); continue; }
    const info = await refreshProvenance(dir, name, step);
    console.log(`${name}: ${step.log.join("; ")}; ${(info.transferBytes / 1e6).toFixed(2)} MB to download`);
  }
}
