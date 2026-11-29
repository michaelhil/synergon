// A KTX2 texture in two parts, so that a smaller copy can be drawn first (asset contract section 14.6, "First and top
// parts"). A KTX2 file stores its mip levels from the smallest to the largest, the largest last. `splitKtx2` cuts the
// file before its `drop` largest levels:
//   first  a complete, valid KTX2 file of the remaining levels (half the width and height for drop = 1): the same header,
//          data format, key/value data and supercompression data (less the dropped levels' image descriptors), the
//          same level data, so it transcodes to exactly the smaller levels of the whole texture;
//   top    what the first part leaves out: the original width, height and level entries of the dropped levels, their
//          BasisLZ image descriptors, and their bytes (KTX2TOP1 layout below). Not a KTX2 file on its own.
// `joinKtx2(first, top)` gives back the original file byte for byte (the packer checks this for every file it splits).
// Only supercompressed files (BasisLZ, scheme 1; Zstandard, scheme 2) of one layer, face and depth slice are split: their
// levels need no alignment, so the first part's levels can sit 24 bytes per dropped level nearer the start.
//
// KTX2TOP1 layout (little-endian): "KTX2TOP1" | u32 pixelWidth | u32 pixelHeight | u32 drop | u32 descBytes |
//   drop x level index entry of the original (u64 byteOffset, u64 byteLength, u64 uncompressedByteLength, levels 0..drop-1) |
//   descBytes of BasisLZ image descriptors (levels 0..drop-1) | the dropped levels' bytes as they lie at the end of the file
const MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const TOP = "KTX2TOP1";
const DESC = 20;           // one BasisLZ image descriptor
const ENTRY = 24;          // one level index entry

interface Head { width: number; height: number; depth: number; layers: number; faces: number; levels: number; scheme: number; dfd: number; dfdLen: number; kvd: number; kvdLen: number; sgd: number; sgdLen: number; index: { offset: number; length: number; raw: number }[] }

function head(b: Uint8Array): Head {
  if (b.byteLength < 80 || !MAGIC.every((v, i) => b[i] === v)) throw new Error("not a KTX2 file");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (o: number) => dv.getUint32(o, true), u64 = (o: number) => Number(dv.getBigUint64(o, true));
  const levels = Math.max(1, u32(40)), index = [];
  for (let i = 0; i < levels; i++) index.push({ offset: u64(80 + ENTRY * i), length: u64(88 + ENTRY * i), raw: u64(96 + ENTRY * i) });
  return { width: u32(20), height: u32(24), depth: u32(28), layers: u32(32), faces: u32(36), levels, scheme: u32(44), dfd: u32(48), dfdLen: u32(52), kvd: u32(56), kvdLen: u32(60), sgd: u64(64), sgdLen: u64(72), index };
}

/** Whether `splitKtx2(bytes, drop)` can split this file (and the reason when it cannot). */
export function splittable(bytes: Uint8Array, drop: number): true | string {
  const h = head(bytes);
  if (!(drop >= 1) || h.levels <= drop) return `${h.levels} level(s), ${drop} to drop`;
  if (h.scheme !== 1 && h.scheme !== 2) return `supercompression scheme ${h.scheme} (only BasisLZ and Zstandard levels need no alignment)`;
  if (h.depth > 1 || h.layers > 1 || h.faces !== 1) return "more than one layer, face or depth slice";
  for (let i = 0; i + 1 < h.levels; i++) if (h.index[i + 1].offset + h.index[i + 1].length > h.index[i].offset) return "levels not stored from the smallest to the largest";
  if (h.index[0].offset + h.index[0].length !== bytes.byteLength) return "the largest level does not end the file";
  if (h.scheme === 1 && (h.sgdLen < DESC + DESC * h.levels || h.sgd + h.sgdLen > h.index[h.levels - 1].offset)) return "unexpected supercompression data";
  if (h.dfd !== 80 + ENTRY * h.levels) return "the data format descriptor does not follow the level index";
  return true;
}

/** The first part (a valid KTX2 of the smaller levels) and the top part (KTX2TOP1) of a KTX2 file. */
export function splitKtx2(bytes: Uint8Array, drop: number): { first: Uint8Array; top: Uint8Array } {
  const ok = splittable(bytes, drop); if (ok !== true) throw new Error("cannot split this KTX2 file: " + ok);
  const h = head(bytes), descBytes = h.scheme === 1 ? DESC * drop : 0, shift = ENTRY * drop + descBytes;
  const cut = h.index[drop - 1].offset, regionStart = 80 + ENTRY * h.levels, sgdDescs = h.sgd + DESC;     // the dropped levels' descriptors come first
  const first = new Uint8Array(cut - shift), fv = new DataView(first.buffer);
  first.set(bytes.subarray(0, 80));
  fv.setUint32(20, Math.max(1, h.width >> drop), true); if (h.height) fv.setUint32(24, Math.max(1, h.height >> drop), true);
  fv.setUint32(40, h.levels - drop, true);
  fv.setUint32(48, h.dfd - ENTRY * drop, true);
  if (h.kvdLen) fv.setUint32(56, h.kvd - ENTRY * drop, true);
  if (h.sgdLen) { fv.setBigUint64(64, BigInt(h.sgd - ENTRY * drop), true); fv.setBigUint64(72, BigInt(h.sgdLen - descBytes), true); }
  for (let i = drop; i < h.levels; i++) {
    const o = 80 + ENTRY * (i - drop);
    fv.setBigUint64(o, BigInt(h.index[i].offset - shift), true); fv.setBigUint64(o + 8, BigInt(h.index[i].length), true); fv.setBigUint64(o + 16, BigInt(h.index[i].raw), true);
  }
  let at = 80 + ENTRY * (h.levels - drop);
  const copy = (from: number, to: number) => { first.set(bytes.subarray(from, to), at); at += to - from; };
  if (descBytes) { copy(regionStart, sgdDescs); copy(sgdDescs + descBytes, cut); } else copy(regionStart, cut);
  if (at !== first.byteLength) throw new Error("KTX2 split: size mismatch");
  const tail = bytes.subarray(cut), top = new Uint8Array(8 + 16 + ENTRY * drop + descBytes + tail.byteLength), tv = new DataView(top.buffer);
  for (let i = 0; i < 8; i++) top[i] = TOP.charCodeAt(i);
  tv.setUint32(8, h.width, true); tv.setUint32(12, h.height, true); tv.setUint32(16, drop, true); tv.setUint32(20, descBytes, true);
  top.set(bytes.subarray(80, 80 + ENTRY * drop), 24);
  if (descBytes) top.set(bytes.subarray(sgdDescs, sgdDescs + descBytes), 24 + ENTRY * drop);
  top.set(tail, 24 + ENTRY * drop + descBytes);
  return { first, top };
}

/** Width and height of the whole texture a top part completes. */
export function topSize(top: Uint8Array): { width: number; height: number; drop: number } {
  const tv = new DataView(top.buffer, top.byteOffset, top.byteLength);
  if (top.byteLength < 24 || String.fromCharCode(...top.subarray(0, 8)) !== TOP) throw new Error("not a KTX2 top part");
  return { width: tv.getUint32(8, true), height: tv.getUint32(12, true), drop: tv.getUint32(16, true) };
}

/** The original KTX2 file from its first and top parts. */
export function joinKtx2(first: Uint8Array, top: Uint8Array): Uint8Array {
  const { width, height, drop } = topSize(top), tv = new DataView(top.buffer, top.byteOffset, top.byteLength), descBytes = tv.getUint32(20, true);
  const h = head(first), levels = h.levels + drop, shift = ENTRY * drop + descBytes;
  const tail = top.subarray(24 + ENTRY * drop + descBytes), out = new Uint8Array(first.byteLength + shift + tail.byteLength), ov = new DataView(out.buffer);
  out.set(first.subarray(0, 80));
  ov.setUint32(20, width, true); ov.setUint32(24, height, true); ov.setUint32(40, levels, true);
  ov.setUint32(48, h.dfd + ENTRY * drop, true);
  if (h.kvdLen) ov.setUint32(56, h.kvd + ENTRY * drop, true);
  if (h.sgdLen) { ov.setBigUint64(64, BigInt(h.sgd + ENTRY * drop), true); ov.setBigUint64(72, BigInt(h.sgdLen + descBytes), true); }
  out.set(top.subarray(24, 24 + ENTRY * drop), 80);
  for (let i = 0; i < h.levels; i++) {
    const o = 80 + ENTRY * (i + drop);
    ov.setBigUint64(o, BigInt(h.index[i].offset + shift), true); ov.setBigUint64(o + 8, BigInt(h.index[i].length), true); ov.setBigUint64(o + 16, BigInt(h.index[i].raw), true);
  }
  let at = 80 + ENTRY * levels;
  const regionStart = 80 + ENTRY * h.levels, put = (b: Uint8Array) => { out.set(b, at); at += b.byteLength; };
  if (descBytes) { put(first.subarray(regionStart, h.sgd + DESC)); put(top.subarray(24 + ENTRY * drop, 24 + ENTRY * drop + descBytes)); put(first.subarray(h.sgd + DESC)); }
  else put(first.subarray(regionStart));
  put(tail);
  if (at !== out.byteLength) throw new Error("KTX2 join: size mismatch");
  return out;
}
