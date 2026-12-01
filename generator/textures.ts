// Generated screen images (neutral test content, no photo pixels, no text) and a small PNG encoder.
// Only the textures a model's materials name are written into its file.
import { deflateSync } from "node:zlib";

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Encode 8-bit RGB as PNG (no interlace, filter 0). */
export function encodePng(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array(deflateSync(raw, { level: 9 }))), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

class Canvas {
  data: Uint8Array;
  constructor(public w: number, public h: number, bg: number[]) {
    this.data = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) this.data.set(bg, i * 3);
  }
  rect(x0: number, y0: number, x1: number, y1: number, color: (u: number, v: number) => number[]) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(this.w, x1); x++) {
      this.data.set(color((x - x0) / Math.max(1, x1 - x0 - 1), (y - y0) / Math.max(1, y1 - y0 - 1)).map((c) => Math.max(0, Math.min(255, Math.round(c)))), (y * this.w + x) * 3);
    }
  }
}
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** A camera-wall style mosaic: tiles with a soft horizon gradient. Top-left tile carries a thin accent bar. */
function mosaic(w: number, h: number, cols: number[], gap: number): Uint8Array {
  const c = new Canvas(w, h, [10, 12, 16]);
  const rows = cols.length, rowH = Math.floor((h - gap * (rows + 1)) / rows);
  cols.forEach((n, r) => {
    const tileW = Math.floor((w - gap * (n + 1)) / n), y0 = gap + r * (rowH + gap);
    for (let k = 0; k < n; k++) {
      const x0 = gap + k * (tileW + gap), horizon = 0.38 + 0.17 * Math.sin(k * 1.7 + r * 2.3);
      const sky = mix([150, 172, 200], [190, 200, 212], (k % 3) / 2), ground = mix([122, 126, 128], [156, 148, 134], ((k + r) % 3) / 2);
      c.rect(x0, y0, x0 + tileW, y0 + rowH, (u, v) => {
        const tilt = (u - 0.5) * 0.12 * (k % 2 ? 1 : -1);
        return v < horizon + tilt ? mix(sky, mix(sky, [236, 240, 244], 0.7), v / Math.max(0.01, horizon)) : mix(ground, mix(ground, [70, 72, 76], 0.6), (v - horizon) / (1 - horizon));
      });
    }
  });
  c.rect(gap, gap, gap + Math.floor(w / 16), gap + Math.max(2, Math.floor(h / 72)), () => [230, 236, 244]);
  return encodePng(w, h, c.data);
}

/** A control panel: dark background with rows of soft tiles. */
function panel(w: number, h: number): Uint8Array {
  const c = new Canvas(w, h, [14, 17, 24]);
  const g = Math.floor(h / 24);
  c.rect(0, 0, Math.floor(w * 0.16), h, () => [22, 27, 38]);
  for (let r = 0; r < 5; r++) c.rect(g, g * 2 + r * g * 4, Math.floor(w * 0.16) - g, g * 2 + r * g * 4 + g * 2, () => (r === 1 ? [70, 110, 190] : [40, 48, 64]));
  for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
    const x0 = Math.floor(w * 0.2) + k * Math.floor(w * 0.195), y0 = g * 3 + r * Math.floor(h * 0.4);
    c.rect(x0, y0, x0 + Math.floor(w * 0.17), y0 + Math.floor(h * 0.3), (_, v) => mix([44, 54, 74], [30, 37, 52], v));
  }
  c.rect(Math.floor(w * 0.2), h - g * 3, Math.floor(w * 0.96), h - g * 2, () => [70, 110, 190]);
  return encodePng(w, h, c.data);
}

// ---- Abstract process displays for the control-room assets: a plant mimic, trends, a site overview and a control
// panel. Shapes and colours only (no text, no logos), reminiscent of process control screens; deterministic.
const BG = [16, 22, 32], FRAME = [44, 56, 72], PIPE = [112, 132, 154], GRID = [30, 40, 54];
const TEAL = [46, 164, 170], GREEN = [70, 186, 116], AMBER = [232, 172, 52], RED = [214, 78, 66], CYAN = [86, 182, 232], VIOLET = [150, 128, 214];
class Painter extends Canvas {
  px(x: number, y: number, c: number[]) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data.set(c, (y * this.w + x) * 3); }
  box(x: number, y: number, w: number, h: number, c: number[]) { this.rect(Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + h), () => c); }
  outline(x: number, y: number, w: number, h: number, t: number, c: number[]) {
    this.box(x, y, w, t, c); this.box(x, y + h - t, w, t, c); this.box(x, y, t, h, c); this.box(x + w - t, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, t: number, c: number[]) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; this.box(x - t / 2, y - t / 2, t, t, c); }
  }
  disk(cx: number, cy: number, r: number, c: number[]) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) this.px(cx + x, cy + y, c); }
  ring(cx: number, cy: number, r: number, t: number, c: number[]) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.hypot(x, y); if (d <= r && d > r - t) this.px(cx + x, cy + y, c); } }
  /** A smooth wandering curve inside a box: the look of a process trend. */
  trend(x: number, y: number, w: number, h: number, seed: number, c: number[], t = 2) {
    let px = x, py = 0;
    for (let i = 0; i <= w; i += 2) {
      const u = i / w, v = 0.5 + 0.22 * Math.sin(u * 7 + seed) + 0.12 * Math.sin(u * 19 + seed * 2.3) + 0.06 * Math.sin(u * 43 + seed * 5.1);
      const qx = x + i, qy = y + h * (1 - v);
      if (i) this.line(px, py, qx, qy, t, c);
      px = qx; py = qy;
    }
  }
  tank(x: number, y: number, w: number, h: number, level: number, fill: number[]) {
    this.box(x, y + h * (1 - level), w, h * level, mix(BG, fill, 0.75));
    this.outline(x, y, w, h, 3, PIPE);
    this.box(x + w + 6, y, 6, h, GRID); this.box(x + w + 6, y + h * (1 - level), 6, h * level, fill);
  }
  valve(cx: number, cy: number, r: number, open: boolean) {
    const c = open ? GREEN : AMBER;
    for (let i = 0; i <= r; i++) { this.box(cx - r + i, cy - i / 1.6, 1.5, (2 * i) / 1.6, c); this.box(cx + r - i, cy - i / 1.6, 1.5, (2 * i) / 1.6, c); }
  }
  pump(cx: number, cy: number, r: number, running: boolean) { this.disk(cx, cy, r, mix(BG, running ? GREEN : RED, 0.35)); this.ring(cx, cy, r, 3, running ? GREEN : RED); this.line(cx - r * 0.5, cy, cx + r * 0.6, cy, 3, running ? GREEN : RED); }
}
const header = (c: Painter, h: number) => {
  c.box(0, 0, c.w, h, [24, 32, 46]); c.box(0, h, c.w, 1, FRAME);
  [GREEN, GREEN, AMBER, GREEN].forEach((col, i) => c.disk(c.w - 18 - i * 16, h / 2, 4, col));
  for (let i = 0; i < 4; i++) c.box(10 + i * 62, h * 0.32, 48, h * 0.36, i === 1 ? [60, 92, 140] : [38, 50, 68]);
};

/** A plant mimic: tanks, pumps, valves and a heat exchanger joined by pipes, with lamps and a strip of trends. */
function processMimic(w: number, h: number, seed: number): Uint8Array {
  const c = new Painter(w, h, BG), top = Math.round(h * 0.07);
  header(c, top);
  const y0 = top + h * 0.1, th = h * 0.36, tw = w * 0.09;
  const tanks = [[w * 0.05, 0.72, TEAL], [w * 0.2, 0.45, CYAN], [w * 0.35, 0.86, TEAL]] as const;
  const mid = y0 + th + h * 0.08;
  c.line(w * 0.03, mid, w * 0.93, mid, 4, PIPE);
  tanks.forEach(([x, level, col], i) => {
    const l = Math.min(0.95, Math.max(0.15, level + 0.12 * Math.sin(seed + i)));
    c.tank(x, y0, tw, th, l, col);
    c.line(x + tw / 2, y0 + th, x + tw / 2, mid, 4, PIPE);
    c.valve(x + tw / 2, y0 + th + (mid - y0 - th) / 2, 9, (i + seed) % 3 !== 1);
  });
  c.pump(w * 0.55, mid, 16, true); c.pump(w * 0.62, mid, 16, seed % 2 === 0);
  // heat exchanger
  const hx = w * 0.7, hy = y0 + th * 0.2, hw = w * 0.11, hh = th * 0.7;
  c.box(hx, hy, hw, hh, [26, 36, 50]); c.outline(hx, hy, hw, hh, 3, PIPE);
  for (let i = 0; i < 6; i++) c.line(hx + 8 + (i * (hw - 16)) / 6, hy + (i % 2 ? hh - 10 : 10), hx + 8 + ((i + 1) * (hw - 16)) / 6, hy + (i % 2 ? 10 : hh - 10), 2, AMBER);
  c.line(hx + hw / 2, hy + hh, hx + hw / 2, mid, 4, PIPE);
  c.line(hx + hw, hy + hh / 2, w * 0.93, hy + hh / 2, 4, PIPE); c.line(w * 0.93, hy + hh / 2, w * 0.93, mid, 4, PIPE);
  c.valve(w * 0.86, hy + hh / 2, 9, true);
  // flow markers along the main pipe
  for (let x = w * 0.1; x < w * 0.5; x += w * 0.08) c.line(x, mid - 5, x + 8, mid, 2, CYAN), c.line(x, mid + 5, x + 8, mid, 2, CYAN);
  // lamps
  for (let i = 0; i < 6; i++) c.disk(w * 0.05 + i * w * 0.07, mid + h * 0.07, 5, [GREEN, GREEN, AMBER, GREEN, GREEN, (seed + i) % 4 ? GREEN : RED][i]);
  // bottom: trend strip and an alarm list
  const by = h * 0.72, bh = h * 0.24;
  c.box(w * 0.03, by, w * 0.6, bh, [20, 28, 40]); c.outline(w * 0.03, by, w * 0.6, bh, 1, FRAME);
  for (let i = 1; i < 4; i++) c.box(w * 0.03, by + (i * bh) / 4, w * 0.6, 1, GRID);
  c.trend(w * 0.04, by + 6, w * 0.58, bh - 12, seed, CYAN); c.trend(w * 0.04, by + 6, w * 0.58, bh - 12, seed + 2.1, AMBER);
  for (let i = 0; i < 5; i++) {
    const y = by + i * (bh / 5) + 3;
    c.box(w * 0.66, y, w * 0.31, bh / 5 - 6, i === 0 && seed % 2 ? [70, 40, 36] : [28, 36, 50]);
    c.box(w * 0.66, y, 5, bh / 5 - 6, [RED, AMBER, AMBER, GREEN, GREEN][i]);
    c.box(w * 0.68, y + (bh / 5 - 6) * 0.35, w * (0.12 + 0.1 * ((i * 7 + seed) % 3) / 2), (bh / 5 - 6) * 0.3, [70, 84, 104]);
  }
  return encodePng(w, h, c.data);
}

/** Trends and gauges: a chart with three curves and limit lines, a row of tiles and vertical bar gauges. */
function trends(w: number, h: number, seed: number): Uint8Array {
  const c = new Painter(w, h, BG), top = Math.round(h * 0.07);
  header(c, top);
  const ty = top + 10, tile = (w * 0.7 - 30) / 4;
  for (let i = 0; i < 4; i++) {
    const x = 10 + i * (tile + 10);
    c.box(x, ty, tile, h * 0.14, [24, 33, 47]); c.box(x, ty, tile, 3, [CYAN, GREEN, AMBER, VIOLET][i]);
    c.box(x + 10, ty + h * 0.05, tile * (0.35 + 0.15 * Math.sin(seed + i)), h * 0.05, [92, 110, 134]);
  }
  const gx = 10, gy = ty + h * 0.14 + 12, gw = w * 0.7 - 10, gh = h - gy - 12;
  c.box(gx, gy, gw, gh, [20, 28, 40]); c.outline(gx, gy, gw, gh, 1, FRAME);
  for (let i = 1; i < 6; i++) c.box(gx, gy + (i * gh) / 6, gw, 1, GRID);
  for (let i = 1; i < 10; i++) c.box(gx + (i * gw) / 10, gy, 1, gh, GRID);
  for (let x = gx; x < gx + gw; x += 14) c.box(x, gy + gh * 0.18, 7, 2, AMBER), c.box(x, gy + gh * 0.84, 7, 2, AMBER);
  c.trend(gx + 4, gy + gh * 0.1, gw - 8, gh * 0.8, seed, CYAN, 3);
  c.trend(gx + 4, gy + gh * 0.25, gw - 8, gh * 0.6, seed + 1.7, GREEN, 2);
  c.trend(gx + 4, gy + gh * 0.35, gw - 8, gh * 0.5, seed + 4.2, VIOLET, 2);
  // bar gauges
  const bx = w * 0.74, bw = (w * 0.24 - 30) / 4, bh = h - ty - 22;
  for (let i = 0; i < 4; i++) {
    const x = bx + i * (bw + 10), level = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(seed * 1.3 + i * 1.9));
    c.box(x, ty, bw, bh, [24, 33, 47]); c.outline(x, ty, bw, bh, 1, FRAME);
    c.box(x + 4, ty + bh * (1 - level), bw - 8, bh * level - 4, level > 0.8 ? AMBER : [TEAL, CYAN, GREEN, TEAL][i]);
    c.box(x - 3, ty + bh * 0.15, bw + 6, 2, RED);
  }
  return encodePng(w, h, c.data);
}

/** A site overview for a wall display: zones, a network of units joined by lines, and tiles of small trends. */
function siteOverview(w: number, h: number): Uint8Array {
  const c = new Painter(w, h, [14, 20, 30]), top = Math.round(h * 0.06);
  header(c, top);
  const zones = [[0.03, 0.12, 0.3, 0.5], [0.36, 0.12, 0.28, 0.5], [0.67, 0.12, 0.3, 0.5]];
  zones.forEach(([x, y, zw, zh], i) => { c.box(w * x, h * y, w * zw, h * zh, [20, 29, 42]); c.outline(w * x, h * y, w * zw, h * zh, 2, FRAME); c.box(w * x, h * y, w * zw, 4, [CYAN, TEAL, VIOLET][i]); });
  const nodes: [number, number, number[]][] = [];
  zones.forEach(([x, y, zw, zh], z) => { for (let i = 0; i < 5; i++) nodes.push([w * (x + zw * (0.15 + 0.7 * ((i * 37 + z * 11) % 10) / 10)), h * (y + zh * (0.2 + 0.6 * ((i * 53 + z * 29) % 10) / 10)), (i + z) % 7 === 3 ? AMBER : (i * z) % 11 === 5 ? RED : GREEN]); });
  for (let i = 1; i < nodes.length; i++) { const a = nodes[i - 1], b = nodes[(i * 7) % nodes.length]; c.line(a[0], a[1], b[0], a[1], 2, PIPE); c.line(b[0], a[1], b[0], b[1], 2, PIPE); }
  for (const [x, y, col] of nodes) { c.disk(x, y, 11, mix([14, 20, 30], col, 0.3)); c.ring(x, y, 11, 3, col); }
  for (let i = 0; i < 6; i++) {
    const x = w * 0.03 + i * (w * 0.94) / 6, y = h * 0.66, tw2 = (w * 0.94) / 6 - 10, th2 = h * 0.3;
    c.box(x, y, tw2, th2, [20, 28, 40]); c.outline(x, y, tw2, th2, 1, FRAME);
    c.trend(x + 6, y + 10, tw2 - 12, th2 - 20, i * 1.37, [CYAN, GREEN, AMBER, CYAN, VIOLET, GREEN][i]);
  }
  return encodePng(w, h, c.data);
}

/** A plant overview for a 32:9 video wall (design size 2048 x 576; everything scales with the height): annunciator tiles and two
 *  trends on the left, a single-line mimic across the middle (containment with reactor, pressurizer, two steam generators and
 *  coolant pumps; steam to the turbine set, generator, transformer and grid; condenser, cooling water and feedwater back), a row
 *  of safety-function tiles under it, key figures, a trend and bar gauges on the right. Shapes only, no text. */
function wallOverview(w: number, h: number): Uint8Array {
  const c = new Painter(w, h, [11, 16, 24]), s = h / 576, T = (t: number) => Math.max(1, Math.round(t * s));
  const B = (x: number, y: number, bw: number, bh: number, col: number[]) => c.box(x * s, y * s, bw * s, bh * s, col);
  const O = (x: number, y: number, bw: number, bh: number, t: number, col: number[]) => c.outline(x * s, y * s, bw * s, bh * s, T(t), col);
  const L = (x0: number, y0: number, x1: number, y1: number, t: number, col: number[]) => c.line(x0 * s, y0 * s, x1 * s, y1 * s, T(t), col);
  const H = (x0: number, x1: number, y: number, t: number, col: number[]) => B(Math.min(x0, x1) - t / 2, y - t / 2, Math.abs(x1 - x0) + t, t, col);
  const V = (x: number, y0: number, y1: number, t: number, col: number[]) => B(x - t / 2, Math.min(y0, y1) - t / 2, t, Math.abs(y1 - y0) + t, col);
  const D = (x: number, y: number, r: number, col: number[]) => c.disk(Math.round(x * s), Math.round(y * s), Math.round(r * s), col);
  const R = (x: number, y: number, r: number, t: number, col: number[]) => c.ring(Math.round(x * s), Math.round(y * s), Math.round(r * s), T(t), col);
  const PANEL = [17, 24, 35], TILE = [27, 36, 51], INK = [150, 166, 188], DIM = [58, 72, 92], FIELD = [14, 20, 30], BODY = [22, 32, 46], LIGHT = [232, 238, 244];
  const HOT = [204, 122, 86], STEAM = [178, 192, 208], FEED = [86, 170, 214], COOL = [98, 116, 176], AUX = mix(PANEL, GREEN, 0.8), LOW = mix(PANEL, STEAM, 0.65);
  const panel = (x: number, y: number, pw: number, ph: number) => { B(x, y, pw, ph, PANEL); O(x, y, pw, ph, 1, FRAME); };
  /** A figure on the mimic: a small dark field with a bright bar where the number stands. */
  const readout = (x: number, y: number, col = INK, rw = 46) => { B(x, y, rw, 16, BODY); O(x, y, rw, 16, 1, FRAME); B(x + 5, y + 5, rw * 0.55, 6, col); };
  const chart = (x: number, y: number, pw: number, ph: number, curves: [number, number[], number][], limit = true) => {
    panel(x, y, pw, ph);
    for (let i = 1; i < 4; i++) B(x + 1, y + (i * ph) / 4, pw - 2, 1, GRID);
    for (let i = 1; i < 8; i++) B(x + (i * pw) / 8, y + 1, 1, ph - 2, GRID);
    if (limit) for (let dx = 8; dx < pw - 12; dx += 16) B(x + dx, y + ph * 0.2, 8, 2, mix(PANEL, AMBER, 0.7));
    for (const [seed, col, t] of curves) c.trend((x + 8) * s, (y + ph * 0.18) * s, (pw - 16) * s, ph * 0.7 * s, seed, col, T(t));
    curves.forEach(([, col], i) => B(x + 10 + i * 30, y + 8, 20, 4, col));
  };
  /** An upright vessel with domed ends, optionally filled to a level. */
  const vessel = (cx: number, y0: number, vw: number, vh: number, fill: number[], level = 0, liquid = FEED) => {
    const r = vw / 2, top = y0 + r, bottom = y0 + vh - r;
    const shape = (inset: number, col: number[], from: number) => { if (from <= top) D(cx, top, r - inset, col); D(cx, bottom, r - inset, col); B(cx - r + inset, Math.max(from, top), vw - 2 * inset, bottom - Math.max(from, top), col); };
    shape(0, PIPE, top); shape(3, fill, top);
    if (level > 0) shape(3, mix(fill, liquid, 0.4), top + (bottom - top) * (1 - level));
  };
  const arrow = (x: number, y: number, dx: number, col: number[]) => { L(x - 6 * dx, y - 6, x, y, 2, col); L(x - 6 * dx, y + 6, x, y, 2, col); };
  const valve = (x: number, y: number, open = true) => c.valve(x * s, y * s, T(9), open);
  const pump = (x: number, y: number, r = 14, running = true) => c.pump(Math.round(x * s), Math.round(y * s), Math.round(r * s), running);

  // header: tabs, a load bar, state lamps
  B(0, 0, 2048, 30, [21, 29, 42]); B(0, 30, 2048, 1, FRAME);
  for (let i = 0; i < 6; i++) B(16 + i * 84, 9, 68, 12, i === 0 ? [60, 92, 140] : [36, 47, 64]);
  B(884, 11, 280, 8, [34, 44, 60]); B(884, 11, 246, 8, mix(PANEL, GREEN, 0.75));
  [GREEN, GREEN, GREEN, AMBER, GREEN, GREEN].forEach((col, i) => D(2020 - i * 22, 15, 5, col));

  // left: annunciator tiles (quiet, a few lit), two trends
  panel(16, 44, 388, 196);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) {
    const tw = 56.3, th = 30.4, x = 26 + k * (tw + 6), y = 54 + r * (th + 6), id = r * 6 + k;
    const lit = id === 10 ? AMBER : id === 19 ? mix(PANEL, AMBER, 0.55) : id === 2 ? mix(PANEL, RED, 0.8) : id === 5 || id === 23 ? mix(PANEL, CYAN, 0.6) : null;
    B(x, y, tw, th, lit ? mix(PANEL, lit, 0.55) : TILE);
    if (lit) B(x, y, tw, 3, lit);
    B(x + 7, y + th / 2 - 1, tw * (0.4 + 0.12 * ((id * 7) % 4)), 4, lit ? mix(lit, LIGHT, 0.5) : [48, 60, 79]);
  }
  chart(16, 252, 388, 150, [[0.6, CYAN, 3], [2.9, GREEN, 2]]);
  chart(16, 414, 388, 146, [[4.4, VIOLET, 2], [1.5, AMBER, 2]], false);

  // right: four key figures with their recent course, a trend, bar gauges with limits
  for (let i = 0; i < 4; i++) {
    const x = 1644 + (i % 2) * 198, y = 44 + Math.floor(i / 2) * 102, col = [CYAN, GREEN, TEAL, VIOLET][i];
    B(x, y, 190, 94, [20, 28, 41]); O(x, y, 190, 94, 1, FRAME); B(x, y, 190, 3, col);
    B(x + 12, y + 16, 62 + 14 * (i % 3), 16, INK); B(x + 86 + 14 * (i % 3), y + 26, 24, 6, [70, 84, 104]);
    c.trend((x + 10) * s, (y + 46) * s, 170 * s, 40 * s, i * 2.1 + 0.8, col, T(2));
  }
  chart(1644, 252, 388, 150, [[3.3, CYAN, 3], [5.6, TEAL, 2], [0.2, VIOLET, 2]]);
  panel(1644, 414, 388, 146);
  for (let i = 0; i < 8; i++) {
    const x = 1656 + i * 46.4, level = 0.3 + 0.44 * (0.5 + 0.5 * Math.sin(i * 1.9 + 0.7)), bh = 118;
    B(x, 428, 36, bh, [23, 32, 46]); O(x, 428, 36, bh, 1, FRAME);
    B(x + 5, 428 + bh * (1 - level), 26, bh * level - 4, level > 0.72 ? AMBER : [TEAL, CYAN, GREEN, TEAL][i % 4]);
    B(x - 3, 428 + bh * 0.14, 42, 2, RED);
  }

  // middle: the mimic
  B(420, 44, 1208, 516, FIELD); O(420, 44, 1208, 516, 1, FRAME);
  B(440, 62, 508, 426, [16, 23, 34]); O(440, 62, 508, 426, 3, DIM); O(448, 70, 492, 410, 1, [38, 49, 65]);   // containment
  // steam: from both steam generators over the top to the turbine set
  V(530, 84, 108, 5, STEAM); V(858, 84, 108, 5, STEAM); H(530, 1092, 84, 5, STEAM); V(1092, 84, 140, 5, STEAM);
  valve(986, 84); arrow(700, 84, 1, LIGHT); arrow(1064, 84, 1, LIGHT);
  // the bypass from the steam line to the condenser: no flow, its valve shut
  V(1030, 84, 286, 3, DIM); H(1030, 1160, 286, 3, DIM); B(1018, 180, 24, 20, FIELD);
  L(1021, 181, 1039, 199, 2, INK); L(1039, 181, 1021, 199, 2, INK); H(1021, 1039, 181, 2, INK); H(1021, 1039, 199, 2, INK);
  readout(972, 104, INK, 40); readout(966, 182, INK, 40);
  // feedwater: from the condenser through pumps and a heater back to both steam generators
  V(1184, 322, 432, 5, FEED); H(912, 1184, 432, 5, FEED); V(912, 244, 432, 5, FEED); H(896, 912, 244, 5, FEED);
  V(912, 432, 470, 5, FEED); H(476, 912, 470, 5, FEED); V(476, 244, 470, 5, FEED); H(476, 492, 244, 5, FEED);
  B(1040, 416, 44, 32, BODY); O(1040, 416, 44, 32, 3, PIPE); pump(1128, 432); pump(1000, 432); valve(968, 432);
  arrow(1086, 432, -1, LIGHT); arrow(700, 470, -1, LIGHT);
  // primary loops: hot legs out of the vessel, cold legs back through the coolant pumps; pressurizer on the right hot leg
  H(546, 656, 336, 6, HOT); V(546, 316, 336, 6, HOT); H(732, 842, 336, 6, HOT); V(842, 316, 336, 6, HOT); V(780, 204, 336, 4, HOT);
  V(514, 316, 400, 6, TEAL); H(514, 656, 400, 6, TEAL); V(874, 316, 400, 6, TEAL); H(732, 874, 400, 6, TEAL);
  pump(590, 400); pump(798, 400);
  for (const cx of [530, 858]) {   // steam generators: water level, the tube bundle from hot to cold
    vessel(cx, 104, 76, 216, BODY, 0.62);
    const hot = cx < 694 ? 1 : -1;
    for (const d of [10, 20]) { V(cx + hot * d, 196 - d, 306, 3, HOT); V(cx - hot * d, 196 - d, 306, 3, TEAL); H(cx - d, cx + d, 196 - d, 3, mix(HOT, TEAL, 0.5)); }
  }
  vessel(780, 96, 40, 110, BODY, 0.55);   // pressurizer
  vessel(694, 250, 84, 200, mix(BG, TEAL, 0.2));   // reactor vessel: head flange, rods, core
  B(646, 292, 96, 5, PIPE);
  for (let i = 0; i < 5; i++) { B(670 + i * 11, 262, 2, 76, [120, 136, 158]); B(668 + i * 11, 344, 7, 72, mix(BG, AMBER, 0.55 + 0.1 * (i % 3))); }
  O(662, 340, 64, 80, 2, mix(BG, AMBER, 0.5));
  readout(671, 226, AMBER); readout(566, 132); readout(770, 220); readout(826, 226 + 110, FEED, 40); readout(574, 362, INK, 40); readout(770, 362, INK, 40);
  // turbine set on one shaft, generator, transformer, busbar and lines out
  H(1066, 1500, 172, 4, INK);
  const turbine = (x0: number, len: number, a: number, b: number) => {
    for (let i = 0; i < len; i++) { const hh = a + ((b - a) * i) / len; B(x0 + i, 172 - hh, 2, 2 * hh, mix(PANEL, STEAM, 0.22)); }
    L(x0, 172 - a, x0 + len, 172 - b, 3, PIPE); L(x0, 172 + a, x0 + len, 172 + b, 3, PIPE); V(x0, 172 - a, 172 + a, 3, PIPE); V(x0 + len, 172 - b, 172 + b, 3, PIPE);
  };
  turbine(1078, 58, 16, 34); turbine(1164, 86, 20, 50); turbine(1276, 86, 20, 50);
  V(1136, 118, 140, 4, LOW); H(1136, 1290, 118, 4, LOW); V(1178, 118, 152, 4, LOW); V(1290, 118, 152, 4, LOW);
  D(1420, 172, 36, mix(PANEL, GREEN, 0.3)); R(1420, 172, 36, 4, GREEN); c.trend(1398 * s, 158 * s, 44 * s, 28 * s, 1.1, GREEN, T(2));
  H(1456, 1570, 172, 4, GREEN); D(1500, 172, 17, FIELD); D(1524, 172, 17, FIELD); R(1500, 172, 17, 3, GREEN); R(1524, 172, 17, 3, GREEN);
  V(1570, 92, 252, 7, GREEN);
  for (const y of [104, 172, 240]) { H(1570, 1608, y, 4, GREEN); B(1584, y - 7, 14, 14, GREEN); arrow(1612, y, 1, GREEN); }
  B(1468, 165, 14, 14, GREEN);
  // station supply: a transformer off the busbar, an auxiliary bar with feeders, a standby set behind an open breaker
  V(1548, 252, 330, 3, AUX); H(1548, 1570, 252, 3, AUX); D(1548, 290, 12, FIELD); R(1548, 290, 12, 3, AUX);
  H(1440, 1608, 332, 5, AUX);
  for (let i = 0; i < 5; i++) {
    const x = 1456 + i * 34, open = i === 3;
    V(x, 332, 372, 3, open ? DIM : AUX); B(x - 6, 346, 12, 12, open ? FIELD : AUX); if (open) O(x - 6, 346, 12, 12, 2, AMBER);
    D(x, 380, 7, open ? DIM : mix(PANEL, GREEN, 0.5));
  }
  V(1592, 332, 404, 3, DIM); B(1586, 352, 12, 12, FIELD); O(1586, 352, 12, 12, 2, DIM); D(1592, 420, 16, [20, 28, 40]); R(1592, 420, 16, 3, DIM);
  readout(1396, 222, GREEN, 50); readout(1396, 244, INK, 50); readout(1092, 222, INK, 40);
  // condenser under the low-pressure turbines, cooling water in and out
  V(1207, 220, 252, 9, mix(PANEL, STEAM, 0.5)); V(1319, 220, 252, 9, mix(PANEL, STEAM, 0.5));
  V(1330, 322, 470, 5, COOL); V(1300, 322, 448, 5, COOL); H(1330, 1608, 470, 5, COOL); H(1300, 1608, 448, 5, COOL); pump(1410, 470); arrow(1560, 448, 1, LIGHT); arrow(1520, 470, -1, LIGHT);
  B(1160, 252, 204, 70, BODY); O(1160, 252, 204, 70, 3, PIPE);
  for (let i = 0; i < 9; i++) L(1172 + i * 20, i % 2 ? 304 : 264, 1192 + i * 20, i % 2 ? 264 : 304, 2, COOL);
  B(1163, 310, 198, 9, mix(BODY, FEED, 0.5));
  readout(1378, 268, COOL, 40); readout(1378, 290, INK, 40);

  // under the mimic: six safety-function tiles, state bar on the left
  for (let i = 0; i < 6; i++) {
    const tw = 187.6, x = 436 + i * (tw + 10), col = i === 4 ? AMBER : GREEN;
    B(x, 506, tw, 42, [21, 30, 43]); O(x, 506, tw, 42, 1, FRAME); B(x, 506, 6, 42, col);
    B(x + 18, 517, tw * (0.36 + 0.08 * (i % 3)), 6, [86, 102, 124]); B(x + 18, 531, tw * 0.26, 5, [52, 64, 84]); D(x + tw - 18, 527, 6, col);
  }
  return encodePng(w, h, c.data);
}

/** A touch control panel: tabs, a grid of keys with a few lit, and two sliders. */
function controlPanel(w: number, h: number): Uint8Array {
  const c = new Painter(w, h, [18, 22, 30]);
  for (let i = 0; i < 4; i++) c.box(8 + i * (w - 16) / 4, 6, (w - 16) / 4 - 6, h * 0.12, i === 0 ? [54, 96, 150] : [34, 42, 56]);
  const cols = 5, rows = 3, kw = (w * 0.66 - 16) / cols, kh = (h * 0.62) / rows, y0 = h * 0.22;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const lit = (r * cols + k) % 6 === 2, warn = r === 2 && k === 4;
    c.box(8 + k * kw, y0 + r * kh, kw - 6, kh - 6, warn ? [120, 86, 30] : lit ? [36, 110, 92] : [38, 47, 62]);
    c.box(8 + k * kw, y0 + r * kh, kw - 6, 3, warn ? AMBER : lit ? GREEN : [56, 66, 84]);
  }
  for (let i = 0; i < 2; i++) {
    const x = w * 0.72 + i * w * 0.13, sh = h * 0.62, level = i ? 0.35 : 0.7;
    c.box(x, y0, w * 0.06, sh, [30, 38, 52]); c.box(x, y0 + sh * (1 - level), w * 0.06, sh * level, [CYAN, TEAL][i]);
    c.box(x - 4, y0 + sh * (1 - level) - 3, w * 0.06 + 8, 6, [220, 228, 236]);
  }
  return encodePng(w, h, c.data);
}

export interface Texture { name: string; png: Uint8Array; width: number; height: number }
export function screenTextures(): Record<string, Texture> {
  return {
    screen_main: { name: "screen_main", width: 1024, height: 256, png: mosaic(1024, 256, [5, 3], 4) },
    screen_touch: { name: "screen_touch", width: 512, height: 256, png: panel(512, 256) },
    screen_process: { name: "screen_process", width: 768, height: 432, png: processMimic(768, 432, 0) },
    screen_process_b: { name: "screen_process_b", width: 768, height: 432, png: processMimic(768, 432, 3) },
    screen_trend: { name: "screen_trend", width: 768, height: 432, png: trends(768, 432, 0.4) },
    screen_trend_b: { name: "screen_trend_b", width: 768, height: 432, png: trends(768, 432, 2.6) },
    screen_overview: { name: "screen_overview", width: 1024, height: 576, png: siteOverview(1024, 576) },
    screen_console: { name: "screen_console", width: 512, height: 256, png: controlPanel(512, 256) },
    // the video wall's overview (32:9): painted only when a model uses it (it is twice the size of the largest of the others)
    screen_wall: { name: "screen_wall", width: 2048, height: 576, get png() { const png = wallOverview(2048, 576); Object.defineProperty(this, "png", { value: png }); return png; } },
  };
}
