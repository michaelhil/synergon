// Live screen content, the frame layer: one cross-origin page per live screen, under the 3D canvas. Two ways to draw
// it: the frame path, for flat screens, lays the page exactly over its screen with its own matrix3d (from the four
// projected corners), seen through a depth-correct hole that the screen cuts once its page shows; the picture path,
// for pages that send pictures (`ready {pixels: true}`), on flat and curved screens, uploads each picture into the
// screen's own material, so it follows the curve, is lit, hidden behind nearer things and in saved pictures, while its
// frame stays parked (full size, transparent, inert) under the canvas. A curved screen never shows a flat frame: a page
// there that sends no pictures gets a plate. Outside *Use* every frame is inert and under the canvas, so the room
// orbits, zooms and selects exactly as before; *Use* raises one frame above the canvas and gives it the pointer and
// keyboard. A hole shows whatever lies under the canvas there, not one page in particular: where screens overlap in the
// picture, the frames must be stacked as the screens stand in the room, the nearest on top (stackFrames, every render).
// The address, state, greeting and report logic is in room-content.ts; this file owns the DOM and the 3D side.
import * as THREE from "three";
import { LIVE, type SeenState } from "../../shared/room-content.ts";
import type { RoomScene } from "../../shared/room.ts";
import {
  acceptMessage, bitmapOf, FAST_TIMEOUTS, readableDetail, liveGuard, liveStartsOn, liveStorage, MessageGate, PROTOCOL, reportBody, ReportSchedule, resolveShows,
  ScreenStatus, TIMEOUTS, type ContentListResult, type Reports, type ResolvedShow,
} from "./room-content.ts";
import type { PlacedAsset, ScreenLook } from "./room-assets-renderer.ts";
import type { RoomOrbit } from "./room-orbit-renderer.ts";
import { earlyFetch } from "./room-early.ts";
import { LOCAL } from "./local.ts";

/** The viewer's constants for live content (the shared ones are `LIVE` in shared/room-content.ts). */
export const FRAMES = {
  /** frames per viewer; the furthest shows beyond this keep a plate */
  maxFrames: LIVE.maxFrames,
  /** a tab hidden this long releases its frames */
  hiddenTabMs: LIVE.hiddenTabMs,
  /** the rate a shown greeting page is told (0 when its screen is out of sight) */
  fps: 30,
  /** frames are not tone-mapped: a constant dim so a page sits beside a built-in picture */
  brightness: 0.9,
  /** a frame larger than this many viewports is hidden (zoomed right into it), except in *Use* */
  oversize: 3,
  /** *Use*: the sheet fills this share of the stage, the view turns within this time, and nothing nearer than this
   *  many metres in front of the sheet is drawn meanwhile */
  useFraction: 0.85, useGlideMs: 380, useClearMetres: 0.35,
  /** status plates: width in px (height at the sheet's aspect), background, text */
  plateWidth: 1024, plateBackground: "#10161d",
  /** how often the content list is read again, and how long after a change of the scene's content */
  listEveryMs: 60_000, listDebounceMs: 300,
  /** reports are repeated this often while anything is reported, and at most this often: the server takes one a
   *  second per viewer (LIVE.seenEveryMs, measured on arrival), so the margin keeps network delay from a refusal */
  reportEveryMs: 30_000, reportGapMs: LIVE.seenEveryMs * 1.5,
  /** the state machine's clock */
  tickMs: 250,
  /** pictures: about this many device px per metre of screen width, at most this wide; the rate of a picture screen
   *  in sight, and of a large one (at least this share of the view's height) in the operator's-eye view */
  pictureDensity: 1600, pictureMaxWidth: 2048, pictureFps: 10, pictureFpsLarge: 30, pictureLargeShare: 1 / 3,
  /** screen light from a picture's mean colour: applied this often, smoothed by this factor per step, and only when it
   *  moved more than this (0–255 per channel, Euclidean) */
  lightTickMs: 500, lightSmoothing: 0.5, lightThreshold: 4,
  /** a plain page on a curved screen that has loaded and not said it sends pictures within this time gets the plate */
  curvedGraceMs: 3_000,
  /** when the camera comes to rest (or the tab is shown again), at most this many paused pages are woken per frame,
   *  the largest on screen first, rather than all at once */
  wakePerFrame: 2,
  /** a viewer nobody has touched this long (no pointer, wheel, key or touch, no camera move, no screen in *Use*)
   *  rests every page as a hidden tab does; the next input wakes them. Leitbild holds a demo Run none of whose pages
   *  is in sight, so an abandoned tab no longer keeps a simulation playing on the shared server (owner, 2026-12-04) */
  idleRestMs: 10 * 60_000,
} as const;
const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";
// (no picture-in-picture entry: YouTube's player asks for it and logs a permissions-policy warning when denied)
const ALLOW = "gamepad 'none'; storage-access 'none'; media-playback-while-not-visible 'none'";

// ---- placement ---------------------------------------------------------------------------------------------------

function solve(A: number[][], b: number[]) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[p]![i]!)) p = r;
    [A[i], A[p]] = [A[p]!, A[i]!]; [b[i], b[p]] = [b[p]!, b[i]!];
    if (Math.abs(A[i]![i]!) < 1e-12) return null;
    for (let r = i + 1; r < n; r++) {
      const f = A[r]![i]! / A[i]![i]!;
      for (let c = i; c < n; c++) A[r]![c]! -= f * A[i]![c]!;
      b[r]! -= f * b[i]!;
    }
  }
  const x = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]!; for (let c = i + 1; c < n; c++) s -= A[i]![c]! * x[c]!; x[i] = s / A[i]![i]!; }
  return x;
}
/** The projective map taking (0,0), (w,0), (w,h), (0,h) to the four points (px), as a CSS matrix3d, or null. */
export function homography(w: number, h: number, to: [number, number][]): string | null {
  const from = [[0, 0], [w, 0], [w, h], [0, h]], A: number[][] = [], b: number[] = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = from[k]!, [X, Y] = to[k]!;
    A.push([x!, y!, 1, 0, 0, 0, -x! * X, -y! * X]); b.push(X);
    A.push([0, 0, 0, x!, y!, 1, -x! * Y, -y! * Y]); b.push(Y);
  }
  const m = solve(A, b);
  if (!m || m.some(v => !Number.isFinite(v))) return null;
  const [a, bb, c, d, e, f, g, hh] = m.map(v => +v!.toPrecision(10));
  return `matrix3d(${a},${d},0,${g},${bb},${e},0,${hh},0,0,1,0,${c},${f},0,1)`;
}
/** Apply a matrix3d string to a point (for tests and checks): where a frame's (u, v) lands, in layer px. */
export function mapPoint(matrix: string, u: number, v: number): [number, number] {
  const m = matrix.slice(9, -1).split(",").map(Number);
  const x = m[0]! * u + m[4]! * v + m[12]!, y = m[1]! * u + m[5]! * v + m[13]!, w = m[3]! * u + m[7]! * v + m[15]!;
  return [x / w, y / w];
}
/** A screen in the picture: its four corners in order, each [x, y] in layer px and its depth (after the projection, where
 *  depth varies linearly over the picture, in perspective and in parallel views alike). Smaller is nearer. */
export type ScreenQuad = [number, number, number][];
const turn = (a: number[], b: number[], x: number, y: number) => (b[0]! - a[0]!) * (y - a[1]!) - (b[1]! - a[1]!) * (x - a[0]!);
/** A point inside the part of the picture that both quads cover, or null when that is less than a square pixel (screens
 *  side by side share an edge). Both quads are convex. */
function commonPoint(a: ScreenQuad, b: ScreenQuad): [number, number] | null {
  const side = Math.sign(turn(b[0]!, b[1]!, b[2]![0], b[2]![1])) || Math.sign(turn(b[0]!, b[2]!, b[3]![0], b[3]![1]));
  let shape: [number, number][] = a.map(p => [p[0], p[1]]);
  for (let k = 0; k < 4 && shape.length; k++) {
    const from = b[k]!, to = b[(k + 1) % 4]!, cut: [number, number][] = [];
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i]!, q = shape[(i + 1) % shape.length]!, dp = side * turn(from, to, p[0], p[1]), dq = side * turn(from, to, q[0], q[1]);
      if (dp >= 0) cut.push(p);
      if (dp * dq < 0) { const t = dp / (dp - dq); cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    shape = cut;
  }
  let area = 0;
  for (let i = 0; i < shape.length; i++) { const p = shape[i]!, q = shape[(i + 1) % shape.length]!; area += (p[0] * q[1] - q[0] * p[1]) / 2; }
  if (!(Math.abs(area) >= 1)) return null;
  return [shape.reduce((n, p) => n + p[0], 0) / shape.length, shape.reduce((n, p) => n + p[1], 0) / shape.length];
}
/** The depth of a screen's plane at a point of the picture. */
function depthAt(q: ScreenQuad, x: number, y: number): number {
  const [o, a, b] = [q[0]!, q[1]!, q[3]!], ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1], det = ax * by - ay * bx;
  const s = ((x - o[0]) * by - (y - o[1]) * bx) / det, t = (ax * (y - o[1]) - ay * (x - o[0])) / det;
  return o[2] + s * (a[2] - o[2]) + t * (b[2] - o[2]);
}
/** Each screen's place in the stack: 0 the one everything else may cover, up to n − 1 for the one on top. Two flat screens
 *  that do not cut through each other have one order wherever they overlap, so it is read at a common point, not from the
 *  distance of their centres (a video wall's centre can be nearer than that of a desk screen that stands in front of its
 *  end). Screens that do not overlap keep the order they came in, so the stack rarely changes while the camera moves. */
export function stackFrames(quads: ScreenQuad[]): number[] {
  const n = quads.length, covers = quads.map(() => new Set<number>());
  const boxes = quads.map(q => { const xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const; });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = boxes[i]!, b = boxes[j]!;
    if (a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3]) continue;
    const at = commonPoint(quads[i]!, quads[j]!);
    if (!at) continue;
    const d = depthAt(quads[i]!, ...at) - depthAt(quads[j]!, ...at);
    if (d < 0) covers[i]!.add(j); else if (d > 0) covers[j]!.add(i);
  }
  const place = new Array<number>(n).fill(-1), depth = (i: number) => quads[i]!.reduce((m, p) => m + p[2], 0);
  for (let level = 0; level < n; level++) {
    const left = quads.map((_, i) => i).filter(i => place[i]! < 0);
    // next from the bottom: the first that covers nothing still waiting (three screens in a ring: the furthest of them)
    const next = left.find(i => ![...covers[i]!].some(j => place[j]! < 0)) ?? left.reduce((a, b) => depth(b) > depth(a) ? b : a);
    place[next] = level;
  }
  return place;
}

/** The sheet's corners in its mesh's frame, top-left first as the operator sees it: the sheet lies in the node's
 *  y–z plane facing −x, so +y is the operator's left and +z up. A curved sheet bends towards the viewer (−x) at its
 *  ends: its corners, and the chord through them, lie at the box's −x side. */
function sheetCorners(box: THREE.Box3, curved = false): THREE.Vector3[] {
  const x = curved ? box.min.x : (box.min.x + box.max.x) / 2;
  return [[box.max.y, box.max.z], [box.min.y, box.max.z], [box.min.y, box.min.z], [box.max.y, box.min.z]]
    .map(([y, z]) => new THREE.Vector3(x, y, z));
}

/** Is anybody watching this viewer? `here`: yes. `resting`: every page is told rate 0 (their own timers and polls rest
 *  too, and Leitbild holds a demo Run none of whose pages is watched). `released`: the frames are removed as well, and
 *  come back through Starting… */
export type Presence = "here" | "resting" | "released";
/** The one rule for it. A hidden tab rests at once and is released after FRAMES.hiddenTabMs. A tab in front rests when
 *  nobody has touched it for FRAMES.idleRestMs (no pointer, wheel, key or touch, no camera move, no screen in *Use*);
 *  it is never released: its frames stay, and the next input wakes them. `hiddenMs`: how long the tab has been hidden;
 *  `idleMs`: how long since somebody was last here. */
export function presenceOf(f: { hidden: boolean; hiddenMs: number; idleMs: number }): Presence {
  if (f.hidden) return f.hiddenMs >= FRAMES.hiddenTabMs ? "released" : "resting";
  return f.idleMs >= FRAMES.idleRestMs ? "resting" : "here";
}

/** Where a frame is. `over`: laid over its screen with its own matrix3d, seen through the screen's hole (in *Use*:
 *  raised above the canvas). `parked`: laid out at full size at the stage origin, fully transparent and inert, under
 *  the opaque canvas, so the page lays out, draws and (picture path) keeps sending pictures. `hidden`: display: none. */
export type FramePlace = "over" | "parked" | "hidden";
/** Everything the mode of one frame depends on (see `frameMode`). */
export interface FrameFacts {
  /** is anybody watching (presenceOf) */
  presence: Presence;
  /** the camera moves, or has come to rest and this page's turn to wake has not come yet */
  paused: boolean;
  /** the frame is in *Use* */
  using: boolean;
  /** the page has settled (ScreenStatus.settled) */
  settled: boolean;
  /** the page sends pictures (picture path) */
  picture: boolean;
  /** its screen is curved */
  curved: boolean;
  /** its screen is in the view (at the last render) */
  inSight: boolean;
  /** a flat frame can be laid over its screen: in the 3D view, in sight, and not larger than FRAMES.oversize viewports
   *  (the one in *Use* may be) */
  fits: boolean;
  /** the picture rate in sight */
  pictureRate: number;
}
export interface FrameMode { place: FramePlace; /** above the canvas, with the pointer and the keyboard (*Use*) */ raised: boolean; rate: number }
/** Drawn into its screen (the picture path), never laid over it: a page that sends pictures, and any page on a curved
 *  screen (a flat frame is not where a curved sheet is), except the one in *Use*, which is raised flat in front of the view. */
export const drawnInside = (f: { picture: boolean; curved: boolean; using: boolean }) => (f.picture || f.curved) && !f.using;
/**
 * The mode of one frame: where its element is and the rate its page is told. The one table; `apply` carries it out.
 *
 * Place. A frame drawn into its screen is parked. Any other is laid over its screen when it fits there. Out of sight,
 * a frame whose app has not yet said live, ended or refused is parked rather than hidden: an app lays out and draws
 * only in a frame that has a size and is in the page (a map in a 0 × 0 frame never becomes ready, and a display never
 * draws), so display: none before that would leave it Starting… or refused for good. That holds again after a second
 * `ready` (the page started again and is not settled). A picture page and any page on a curved screen stay parked
 * (they are drawn into the screen, never over it); only a settled page of a flat screen is hidden.
 *
 * Rate. Nobody watching: 0 for every page, the one in *Use* and one not yet settled too. While the camera moves (and
 * until a page's turn to wake after it), settled pages pause (the screen keeps their last picture), except the one in
 * *Use*. Frame path: full while the frame is over its screen, and also until the app has first said `live` (or ended
 * or refused), so that a page out of sight still starts; 0 only after that. Picture path: 10 a second in sight (30
 * for a large screen in the operator's-eye view, and in *Use*), 10 until the first picture or `live`, then 0 out of sight.
 */
export function frameMode(f: FrameFacts): FrameMode {
  const inside = drawnInside(f);
  const place: FramePlace = !inside && f.fits ? "over" : f.picture || f.curved || !f.settled ? "parked" : "hidden";
  let rate: number;
  if (f.presence !== "here") rate = 0;
  else if (f.paused && f.settled && !f.using) rate = 0;
  else if (f.picture) rate = f.using ? FRAMES.fps : f.inSight ? f.pictureRate : f.settled ? 0 : FRAMES.pictureFps;
  else rate = place === "over" || !f.settled ? FRAMES.fps : 0;
  return { place, raised: f.using, rate };
}
/** The order in which paused pages are woken: the largest on screen first (by the area of their four corners in
 *  layer px), those out of sight last. */
export function wakeOrder(frames: { key: string; corners?: [number, number][] | null }[]): string[] {
  const area = (c?: [number, number][] | null) => {
    if (!c || c.length < 3) return -1;
    let a = 0;
    for (let i = 0; i < c.length; i++) { const p = c[i]!, q = c[(i + 1) % c.length]!; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a) / 2;
  };
  return frames.map(f => ({ key: f.key, a: area(f.corners) })).sort((x, y) => y.a - x.a).map(f => f.key);
}

/** The picture size Synergon asks for: about `density` device px per metre of the sheet's width (along its surface),
 *  at most `maxWidth` wide, at the sheet's aspect. */
export function pictureSize(width: number, height: number, density: number = FRAMES.pictureDensity, maxWidth: number = FRAMES.pictureMaxWidth): [number, number] {
  if (!(width > 0 && height > 0)) return [LIVE.layoutWidth, Math.round(LIVE.layoutWidth * 9 / 16)];
  const w = Math.max(16, Math.min(maxWidth, Math.round(width * density)));
  return [w, Math.max(1, Math.min(maxWidth, Math.round(w * height / width)))];
}
/** At most `fps + 2` pictures in any second (the margin lets in-flight pictures land after a rate change). */
export class PictureBudget {
  private times: number[] = [];
  allow(now: number, fps: number) {
    while (this.times.length && now - this.times[0]! >= 1000) this.times.shift();
    if (this.times.length >= Math.max(0, fps) + 2) return false;
    this.times.push(now); return true;
  }
}
/** A sheet's shape: its local box, width (along its surface: area over height, so a curved sheet's arc) and height. */
interface SheetShape { box: THREE.Box3; size: [number, number]; curved: boolean }
const shapes = new WeakMap<THREE.BufferGeometry, SheetShape>();
function shapeOf(geometry: THREE.BufferGeometry): SheetShape {
  const known = shapes.get(geometry);
  if (known) return known;
  const box = (geometry.boundingBox ?? (geometry.computeBoundingBox(), geometry.boundingBox))!.clone();
  const height = box.max.z - box.min.z, curved = box.max.x - box.min.x >= LIVE.flatDepth;
  let width = box.max.y - box.min.y;
  const pos = geometry.attributes.position, index = geometry.index;
  if (curved && pos && height > 0) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let area = 0;
    const n = index ? index.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(i) : i); b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
      area += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    if (area > 0) width = area / height;
  }
  const shape: SheetShape = { box, size: [width, height], curved };
  shapes.set(geometry, shape);
  return shape;
}

// ---- plates ------------------------------------------------------------------------------------------------------

interface PlateText { title: string; line: string; detail?: string; dim?: boolean }
/** A status plate: neutral light text on a dark plate, large enough to read on a small screen in the overview. */
function drawPlate(canvas: HTMLCanvasElement, t: PlateText) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width, h = canvas.height, m = Math.round(w * 0.07);
  ctx.fillStyle = FRAMES.plateBackground; ctx.fillRect(0, 0, w, h);
  const font = 'system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
  const big = Math.max(16, Math.round(Math.min(h * 0.15, w * 0.068))), small = Math.round(big * 0.74), tiny = Math.round(big * 0.56);
  const fit = (text: string, size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${font}`;
    let s = text;
    while (s.length > 1 && ctx.measureText(s).width > w - 2 * m) s = s.slice(0, -2) + "…";
    return s;
  };
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const lines = 1 + (t.line ? 1 : 0) + (t.detail ? 1 : 0), height = big + (t.line ? small * 1.5 : 0) + (t.detail ? tiny * 1.6 : 0);
  let y = h / 2 - height / 2 + big * 0.8;
  ctx.fillStyle = `rgba(255,255,255,${t.dim ? 0.45 : 0.92})`; ctx.fillText(fit(t.title, big, 620), m, y);
  if (t.line) { y += small * 1.5; ctx.fillStyle = `rgba(255,255,255,${t.dim ? 0.35 : 0.74})`; ctx.fillText(fit(t.line, small, 500), m, y); }
  if (t.detail && lines) { y += tiny * 1.6; ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillText(fit(t.detail, tiny, 450), m, y); }
}

/** Synergon's own sentence for a state (the app's line is only ever a smaller detail). */
export const SENTENCES = {
  starting: "Starting…", startingApp: "Starting… (up to 30 s)", notAnswering: "Not answering", notAllowed: "Not allowed here",
  refused: "This view could not start.", ended: "The scenario has ended.", awaiting: "Select it, then press Show",
  curved: "This page cannot be shown on a curved screen",
} as const;

// ---- the layer -----------------------------------------------------------------------------------------------------

export interface ContentState { state: SeenState; text?: string; host?: string; operable: boolean }
/** What the configurator (room-app.ts) uses. */
export interface ContentApi {
  state(key: string): ContentState | null;
  onChange(cb: () => void): () => void;
  /** the *Show* button: pages from this origin load at once in this browser from now on */
  accept(origin: string): void;
  retry(key: string): void;
  use(key: string): void; done(): void; using(): string | null;
  /** the Settings switch, kept in localStorage "synergon.live.on" */
  enabled(): boolean; setEnabled(on: boolean): void;
  /** "closed" when this page turned the switch off because the tab's previous page ended while showing live frames
   *  (the crash guard, liveGuard); null otherwise, and again once the switch is set */
  offWhy(): "closed" | null;
  /** the operable live screen under the pointer */
  hovered(): string | null;
  /** the screen faces the camera and is in the picture (at the last render) */
  inView(key: string): boolean;
  /** the last GET …/content */
  list(): ContentListResult | null;
  /** read GET …/content again now */
  refresh(): void;
  /** *Show* and *Use* are offered (not while Synergon is itself framed by another page) */
  interactive(): boolean;
}

interface Entry {
  key: string; instance: string; screen: string; show: ResolvedShow;
  /** the frame, while the show loads or shows */
  el?: HTMLIFrameElement; status?: ScreenStatus; gate?: MessageGate; href?: string;
  /** no frame: why */
  idle?: "awaiting_click" | "not_allowed" | "capped" | "off" | "flat_only";
  /** this address, on this curved screen, sends no pictures: it keeps the plate (and no frame) */
  flatOnly?: string;
  /** the picture rate while in sight (10, or 30 for a large screen in the operator's-eye view) */
  pictureRate: number;
  /** the screen light's colour from the picture's mean colour: smoothed, and the one last applied (0–255) */
  light?: number[]; lightApplied?: number[];
  W: number; H: number; oversize: boolean; loads: number;
  /** What `apply` last did to the frame: where it is, its transform and filter, whether it is raised for *Use*, and
   *  the rate its page was last told, by `rate` or `hello` (null: none yet). Nothing else writes these. */
  place: FramePlace; transform: string; filter: string; raised: boolean; rate: number | null;
  /** From the last render: the matrix that lays the frame over its screen, when it fits there (FrameFacts.fits), and
   *  the dim that goes with it. */
  matrix: string | null; dim: string;
  /** the sheet's centre in layer px at the last render, when in view (checks aim with it) */
  point?: [number, number] | null;
  /** its four corners (top-left first, as the operator sees it) in layer px at the last render, when in view */
  corners?: [number, number][] | null;
  /** a picture screen's projected box (layer px, x0 y0 x1 y1) at the last render, when in view */
  bounds?: [number, number, number, number] | null;
  plate?: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; key: string };
}

/** An entry without a frame (and a frame as it is made: display: none, told nothing). */
const NO_FRAME = { el: undefined, status: undefined, gate: undefined, href: undefined, place: "hidden", transform: "", filter: "", raised: false,
  rate: null, matrix: null, dim: "" } as const satisfies Partial<Entry>;

/** The picture path's state of one frame (it moves with the frame when its show moves to another screen). */
interface Picture {
  /** the size agreed in the last hello with pixels (0 before) */
  width: number; height: number;
  texture?: THREE.Texture;
  /** the picture uploaded last (kept open: a restored graphics context uploads it again) and the one waiting */
  bitmap?: ImageBitmap; pending?: ImageBitmap;
  avg?: [number, number, number];
  /** the first picture has been uploaded: the screen draws pictures from now on */
  shown: boolean;
  /** the upload failed (a tainted picture): this frame's pictures are not used */
  failed: boolean;
  budget: PictureBudget; received: number; uploads: number; dropped: number;
}

export interface LiveContentOptions {
  /** the .rv-stage element */
  stage: HTMLElement;
  /** the scene's API root (/api/scenes/<id>); without it nothing is fetched or reported */
  api?: string;
  model(instance: string): PlacedAsset | undefined;
  mode(): "plan" | "3d";
  lighting(): "day" | "lamps";
}

export function mountLiveContent(o: LiveContentOptions) {
  const layer = document.createElement("div"); layer.className = "rv-frames";
  // never scrolled (CSS overflow: clip; this for a browser without it): the frames are placed in its unscrolled space
  layer.addEventListener("scroll", () => { if (layer.scrollLeft || layer.scrollTop) { layer.scrollLeft = 0; layer.scrollTop = 0; } });
  const dim = document.createElement("div"); dim.className = "rv-use-dim"; dim.hidden = true;
  const bar = document.createElement("div"); bar.className = "rv-use-bar"; bar.hidden = true; bar.setAttribute("role", "status");
  const restNote = document.createElement("div"); restNote.className = "rv-rest-note"; restNote.hidden = true; restNote.setAttribute("role", "status");
  restNote.textContent = "Live screens are resting. Move the pointer or tap to wake them.";
  const barText = document.createElement("span"), doneButton = document.createElement("button");
  doneButton.type = "button"; doneButton.className = "rv-use-done"; doneButton.textContent = "Done";
  doneButton.onclick = () => done();
  bar.append(barText, doneButton);
  const timeouts = LOCAL && new URLSearchParams(location.search).get("liveTimeouts") === "fast" ? FAST_TIMEOUTS : TIMEOUTS;
  const framed = (() => { try { return window.top !== window; } catch { return true; } })();
  const entries = new Map<string, Entry>(), listeners = new Set<() => void>();
  let scene: RoomScene | undefined, list: ContentListResult | null = null, orbit: RoomOrbit | undefined;
  let enabled = liveStartsOn(), disposed = false, offWhy: "closed" | null = null;
  // The crash guard: the previous page in this tab ended while showing live frames (a phone's browser ends a page that
  // uses too much memory and loads it again); this browser's switch goes off, and the status lines say why.
  if (liveGuard.tripped() && enabled) { enabled = false; liveStorage.setEnabled(false); offWhy = "closed"; }
  let usingKey: string | null = null, restoreCamera: ((ms?: number) => void) | undefined, hoveredKey: string | null = null;
  let viewer: string | undefined, lastContent = "", lastInstances = "", listTimer: ReturnType<typeof setTimeout> | undefined;
  let listEpoch = 0, hoverFrame = 0, swallow: number | null = null;
  const lastLooks = new Map<string, string>();
  const pictures = new Map<HTMLIFrameElement, Picture>();
  let tickTimer: ReturnType<typeof setTimeout> | undefined, lastTick = -Infinity, ticks = 0, uploadMs = 0, uploadsDone = 0;
  /** the camera is moving (orbit, zoom, a glide): pages are told rate 0 until it is still again */
  let moving = false;
  /** after the camera came to rest: the frames still paused, in the order they are woken (wake), and the next step */
  let waking: string[] = [], wakeFrame = 0;
  /** Is anybody watching (`attend` keeps it): when somebody was last here, and since when the tab has been hidden (a
   *  page that starts in a hidden tab rests, and is released only after it was shown and hidden again) */
  let presence: Presence = document.hidden ? "resting" : "here", lastStir = performance.now(), hiddenSince = Infinity;

  const notify = () => { for (const cb of [...listeners]) { try { cb(); } catch { /* a listener's own problem */ } } };

  // ---- data in
  async function fetchList() {
    if (!o.api || disposed) return;
    const epoch = ++listEpoch;
    try {
      const r = await earlyFetch(o.api + "/content", { cache: "no-store" });
      if (!r.ok) return;
      const json = await r.json() as ContentListResult;
      if (epoch !== listEpoch || disposed || !json || !Array.isArray(json.screens) || !Array.isArray(json.apps)) return;
      list = json; sync(); notify();
    } catch { /* offline: the screens keep what they show */ }
  }
  const listEvery = setInterval(() => void fetchList(), FRAMES.listEveryMs);
  function setScene(next: RoomScene) {
    scene = next;
    const content = JSON.stringify(next.content ?? null), instances = next.instances.map(i => i.id + ":" + i.release).join(",");
    const changed = content !== lastContent || instances !== lastInstances;
    lastContent = content; lastInstances = instances;
    if (changed) { clearTimeout(listTimer); listTimer = setTimeout(() => void fetchList(), list ? FRAMES.listDebounceMs : 0); }
    sync();
  }

  // ---- frames
  function sheet(entry: Entry) {
    const mesh = o.model(entry.instance)?.screenMesh(entry.screen);
    if (!mesh) return null;
    return { mesh, ...shapeOf(mesh.geometry) };
  }
  /** The page sends pictures: its screen is drawn by the picture path (the frame stays parked outside *Use*). */
  const isPicture = (entry: Entry) => !!entry.status?.pixels && !!entry.el && !pictures.get(entry.el)?.failed;
  const curved = (entry: Entry) => !!sheet(entry)?.curved;
  function pictureOf(entry: Entry): Picture | undefined {
    if (!entry.el) return undefined;
    let p = pictures.get(entry.el);
    if (!p) { p = { width: 0, height: 0, shown: false, failed: false, budget: new PictureBudget(), received: 0, uploads: 0, dropped: 0 }; pictures.set(entry.el, p); }
    return p;
  }
  function dropPicture(el: HTMLIFrameElement | undefined) {
    const p = el && pictures.get(el);
    if (!p || !el) return;
    p.bitmap?.close(); p.pending?.close(); p.texture?.dispose();
    pictures.delete(el);
  }
  function makePictureTexture() {
    const t = new THREE.Texture();
    // glTF sheets have v = 0 at the top and the picture's first row is its top: no flip (and ImageBitmaps ignore flipY)
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.name = "live-picture";
    return t;
  }
  function layoutSize(entry: Entry) {
    const s = sheet(entry), aspect = s && s.size[1] > 0 ? s.size[0] / s.size[1] : 16 / 9;
    entry.W = LIVE.layoutWidth; entry.H = Math.max(1, Math.round(LIVE.layoutWidth / aspect));
  }
  function post(entry: Entry, message: Record<string, unknown>) {
    const target = entry.el?.contentWindow, origin = entry.show.origin;
    if (!target || !origin) return;
    try { target.postMessage({ protocol: PROTOCOL, ...message }, origin); } catch { /* the page went */ }
  }
  /** hello: the layout size, or for a page that sends pictures the picture size (device px) with `pixels: true`. */
  function hello(entry: Entry) {
    // hello carries the rate (a page that is to rest starts resting): the mode is brought up to date, and no `rate` follows
    apply(entry, frameMode(facts(entry)), true);
    const fps = entry.rate ?? 0, use = usingKey === entry.key;
    if (entry.status?.pixels) {
      const p = pictureOf(entry)!, s = sheet(entry);
      [p.width, p.height] = s ? pictureSize(s.size[0], s.size[1]) : [entry.W, entry.H];
      post(entry, { type: "hello", width: p.width, height: p.height, fps, use, pixels: true });
    } else post(entry, { type: "hello", width: entry.W, height: entry.H, fps, use });
  }
  function makeFrame(entry: Entry) {
    const show = entry.show, el = document.createElement("iframe");
    el.setAttribute("sandbox", SANDBOX + (show.kind === "app" ? " allow-forms" : ""));
    el.setAttribute("allow", ALLOW);
    el.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    if (show.kind === "page") el.setAttribute("credentialless", "");
    el.setAttribute("inert", ""); el.tabIndex = -1;
    el.title = show.label + (show.viewLabel ? " · " + show.viewLabel : "");
    layoutSize(entry);
    el.style.cssText = `position:absolute;left:0;top:0;border:0;transform-origin:0 0;width:${entry.W}px;height:${entry.H}px;display:none`;
    el.dataset.key = entry.key;
    Object.assign(entry, NO_FRAME);
    entry.status = new ScreenStatus(show.kind, performance.now(), timeouts);
    entry.gate = new MessageGate();
    el.addEventListener("load", () => {
      // the frame may have moved to another screen since (content.move): its current owner hears the load
      const owner = [...entries.values()].find(x => x.el === el);
      if (!owner) return;
      owner.loads++; el.dataset.loads = String(owner.loads);
      hello(owner);
      if (owner.status?.onLoad()) changed(owner);
    });
    entry.el = el; entry.href = show.href;
    // src only from frameAddress (resolveShows checked it again for this load), set before the frame joins the page so
    // that it never loads about:blank first
    el.src = show.href!;
    el.dataset.state = entry.status.state;
    layer.append(el);
  }
  function dropFrame(entry: Entry) {
    if (usingKey === entry.key) done(0);
    dropPicture(entry.el);
    entry.el?.remove();
    Object.assign(entry, NO_FRAME);
  }
  function stateOf(entry: Entry): SeenState {
    if (!enabled) return "off";
    if (entry.idle === "capped") return "starting";
    if (entry.idle === "flat_only") return "flat_only";
    if (entry.idle) return entry.idle;
    return entry.status?.state ?? "starting";
  }
  function plateText(entry: Entry): PlateText {
    const s = entry.show, state = stateOf(entry);
    if (entry.idle === "capped") return { title: s.label, line: "", dim: true };
    if (state === "awaiting_click") return { title: s.label, line: SENTENCES.awaiting };
    if (state === "not_allowed") return { title: s.label, line: SENTENCES.notAllowed };
    if (state === "flat_only") return { title: s.label, line: SENTENCES.curved };
    if (state === "not_answering") return { title: s.label, line: SENTENCES.notAnswering };
    if (state === "refused") return { title: s.label, line: SENTENCES.refused, detail: readableDetail(entry.status?.text) };
    if (state === "ended") return { title: s.label, line: SENTENCES.ended, detail: readableDetail(entry.status?.text) };
    if (entry.oversize) return { title: s.label, line: s.viewLabel ?? "" };
    return { title: s.label, line: s.kind === "app" ? SENTENCES.startingApp : SENTENCES.starting };
  }
  function plateFor(entry: Entry, t: PlateText): ScreenLook {
    const key = JSON.stringify(t), s = sheet(entry);
    if (!entry.plate) {
      const canvas = document.createElement("canvas");
      const aspect = s && s.size[1] > 0 ? s.size[0] / s.size[1] : 16 / 9;
      canvas.width = FRAMES.plateWidth; canvas.height = Math.max(16, Math.round(FRAMES.plateWidth / aspect));
      const texture = new THREE.CanvasTexture(canvas);
      texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
      entry.plate = { canvas, texture, key: "" };
    }
    if (entry.plate.key !== key) { drawPlate(entry.plate.canvas, t); entry.plate.texture.needsUpdate = true; entry.plate.key = key; }
    return { plate: entry.plate.texture };
  }
  /** What the entry's sheet draws now: its picture, a hole (flat screens only), or a plate. */
  function look(entry: Entry): ScreenLook {
    if (!enabled || entry.idle === "off") return "builtin";
    const p = entry.el ? pictures.get(entry.el) : undefined;
    if (p?.shown && p.texture && !p.failed && entry.status?.hole) return { plate: p.texture };
    if (entry.el && entry.status?.hole && !entry.oversize && !isPicture(entry) && !curved(entry)) return "hole";
    return plateFor(entry, plateText(entry));
  }
  const lookKey = (entry: Entry, l: ScreenLook) => typeof l === "string" ? l : l.plate === entry.plate?.texture ? "plate:" + entry.plate.key : "picture:" + l.plate.id;
  function applyLooks() {
    for (const entry of entries.values()) {
      const l = look(entry), key = lookKey(entry, l);
      const model = o.model(entry.instance);
      if (!model) continue;
      model.setScreenLook(entry.screen, l);
      // what a sheet draws changes no shadow (the sheet is the same): the shadow maps stay
      if (lastLooks.get(entry.key) !== key) { lastLooks.set(entry.key, key); orbit?.invalidateLook(); }
    }
  }
  function changed(entry: Entry) {
    // (a parked frame whose page has settled is hidden now; one that started again is parked again)
    if (entry.el) { entry.el.dataset.state = stateOf(entry); refresh(entry); }
    applyLooks(); report(); notify();
  }
  /** A curved screen whose page will send no pictures: it said so (or its pictures failed), or a plain page loaded
   *  and did not offer pictures within the grace time. */
  function flatOnlyNow(entry: Entry, now: number) {
    const st = entry.status;
    if (!entry.el || !st || isPicture(entry) || !curved(entry)) return false;
    if (st.ready) return true;
    return st.kind === "page" && st.loaded && now - st.loadedAt >= FRAMES.curvedGraceMs;
  }
  /** The screen light of a picture screen and the default colour back when it shows no picture. */
  function forgetLight(entry: Entry) {
    if (entry.lightApplied) o.model(entry.instance)?.setScreenLight(entry.screen, null);
    entry.light = undefined; entry.lightApplied = undefined;
  }

  /** Resolve the scene's shows and bring the frames in line, replacing a frame only when its address changed. */
  function sync() {
    if (disposed) return;
    const shows = scene ? resolveShows(scene.content, scene.id, list, location.origin, liveStorage.typed()) : [];
    const wanted = new Map(shows.map(s => [s.key, s]));
    const before = frameSet();
    // the nearest shows get frames (cap); shows of assets out of the view's scope count last
    const camera = orbit?.currentCamera().position;
    const distance = (s: ResolvedShow) => {
      const mesh = o.model(s.instance)?.screenMesh(s.screen);
      if (!mesh) return Infinity;
      let inScope = true;
      for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (!n.visible) inScope = false;
      const p = mesh.getWorldPosition(new THREE.Vector3());
      return (inScope ? 0 : 1e6) + (camera ? p.distanceTo(camera) : 0);
    };
    const framed = new Set(shows.filter(s => s.href).sort((a, b) => distance(a) - distance(b)).slice(0, FRAMES.maxFrames).map(s => s.key));
    // Sites the settings trust load at once, as if accepted in this browser; other sites wait for the one click.
    const accepted = [...liveStorage.accepted(), ...(list?.trustedSites ?? [])], typed = liveStorage.typed();
    // A frame whose show moved to another screen (content.move, a swapped view) goes with it: same page, same element,
    // no reload. Frames are never re-parented, only re-assigned.
    const pool = new Map<string, Entry>();
    const loose = (entry: Entry) => { if (entry.el && entry.href && !pool.has(entry.href)) { pool.set(entry.href, { ...entry }); Object.assign(entry, NO_FRAME); } };
    for (const [key, entry] of entries) {
      const next = wanted.get(key);
      if (entry.el && (!next || next.href !== entry.href)) { if (usingKey === key) done(0); loose(entry); }
    }
    for (const [key, entry] of entries) if (!wanted.has(key)) {
      dropFrame(entry); entry.plate?.texture.dispose(); entries.delete(key); forgetLight(entry);
      o.model(entry.instance)?.setScreenLook(entry.screen, "builtin"); lastLooks.delete(key);
    }
    for (const show of shows) {
      let entry = entries.get(show.key);
      if (!entry) {
        entry = { key: show.key, instance: show.instance, screen: show.screen, show, W: LIVE.layoutWidth, H: 720, oversize: false, loads: 0,
          pictureRate: FRAMES.pictureFps, ...NO_FRAME };
        entries.set(show.key, entry);
      }
      const previous = entry.show; entry.show = show;
      let idle: Entry["idle"];
      if (!enabled || presence === "released") idle = "off";
      else if (!show.href) idle = "not_allowed";
      else if (show.kind === "page" && !accepted.includes(show.origin!) && !typed.includes(show.href)) idle = "awaiting_click";
      else if (entry.flatOnly && entry.flatOnly === show.href) idle = "flat_only";
      else if (!framed.has(show.key)) idle = "capped";
      if (usingKey === show.key && (idle || previous.href !== show.href)) done(0);
      entry.idle = idle;
      const moved = !idle && !entry.el ? pool.get(show.href!) : undefined;
      if (idle) { if (entry.el) dropFrame(entry); }
      else if (moved) {
        pool.delete(show.href!);
        Object.assign(entry, { el: moved.el, status: moved.status, gate: moved.gate, href: moved.href, loads: moved.loads, W: moved.W, H: moved.H,
          place: moved.place, transform: moved.transform, filter: moved.filter, raised: moved.raised, rate: moved.rate, matrix: moved.matrix, dim: moved.dim });
        const s = sheet(entry), H = s && s.size[0] > 0 ? Math.max(1, Math.round(LIVE.layoutWidth * s.size[1] / s.size[0])) : entry.H;
        const p = entry.el && pictures.get(entry.el), size = p && s ? pictureSize(s.size[0], s.size[1]) : null;
        if (H !== entry.H) entry.el!.style.height = H + "px";
        if (H !== entry.H || (entry.status?.pixels && size && (size[0] !== p!.width || size[1] !== p!.height))) { entry.H = H; hello(entry); }
        entry.el!.dataset.key = entry.key; entry.el!.title = show.label + (show.viewLabel ? " · " + show.viewLabel : "");
      }
      else if (!entry.el || entry.href !== show.href) { if (entry.el) dropFrame(entry); makeFrame(entry); }
      else if (entry.el && previous.viewLabel !== show.viewLabel) entry.el.title = show.label + (show.viewLabel ? " · " + show.viewLabel : "");
    }
    for (const left of pool.values()) { dropPicture(left.el); left.el?.remove(); }
    if (o.mode() !== "3d") outOfSight();
    applyLooks(); report(); notify(); markShowing();
    // frames came, went or moved: one render (which keeps the shadow maps) lays them out; a sync that changed nothing (the
    // list is read again every minute) asks for none
    if (frameSet() !== before) orbit?.invalidateLook();
  }
  /** Which screens have an entry, which of them a frame, of which address, and why not: what a sync can change. */
  function frameSet() { return [...entries.values()].map(e => [e.key, e.idle ?? "", e.el ? e.href : ""].join("|")).join("\n"); }
  /** The crash guard's mark: set while this tab shows live frames in front, removed otherwise and when the page unloads. */
  function markShowing() { liveGuard.set(!disposed && enabled && !document.hidden && [...entries.values()].some(e => e.el)); }

  // ---- placement after every render
  const v4 = new THREE.Vector4(), projView = new THREE.Matrix4(), corner = new THREE.Vector3(), normal = new THREE.Vector3();
  const centre = new THREE.Vector3(), toCamera = new THREE.Vector3();
  /** What one frame's mode depends on, now (frameMode). */
  function facts(entry: Entry): FrameFacts {
    return { presence, paused: moving || waking.includes(entry.key), using: usingKey === entry.key, settled: !!entry.status?.settled,
      picture: isPicture(entry), curved: curved(entry), inSight: !!entry.point, fits: !!entry.matrix, pictureRate: entry.pictureRate };
  }
  /**
   * Carry out a frame's mode: the one place that touches a frame's style (but for its size, and its level among the
   * frames in sight, which place() sets for all of them together) and that tells its page a rate. `told`: a hello
   * that carries the rate follows, so no `rate` is posted. A page that has not greeted is told nothing: its hello,
   * the answer to its `ready`, will carry the rate.
   */
  function apply(entry: Entry, mode: FrameMode, told = false) {
    const el = entry.el;
    if (!el) return;
    const style = el.style;
    if (mode.place === "over") {
      if (entry.matrix !== entry.transform) { style.transform = entry.matrix!; entry.transform = entry.matrix!; }
      if (entry.dim !== entry.filter) { style.filter = entry.dim; entry.filter = entry.dim; }
    }
    if (mode.place !== entry.place) {
      if (mode.place === "hidden") { style.display = "none"; style.opacity = ""; }
      else {
        style.display = ""; style.opacity = mode.place === "parked" ? "0" : "";
        if (mode.place === "parked") { style.transform = "translate(0px, 0px)"; entry.transform = ""; }
      }
      entry.place = mode.place;
    }
    if (mode.raised !== entry.raised) {
      // *Use* raises the one frame above the canvas and gives it the pointer and the keyboard; every other is inert, under it
      if (mode.raised) { style.zIndex = "2"; el.removeAttribute("inert"); el.removeAttribute("tabindex"); style.pointerEvents = "auto"; }
      else { el.setAttribute("inert", ""); el.tabIndex = -1; style.zIndex = ""; style.pointerEvents = ""; }
      entry.raised = mode.raised;
    }
    if (mode.rate !== entry.rate) {
      entry.rate = mode.rate;
      if (!told && entry.status?.ready) post(entry, { type: "rate", fps: mode.rate });
    }
  }
  const refresh = (entry: Entry) => apply(entry, frameMode(facts(entry)));
  /** Every frame's mode at once: when the camera starts to move, and when nobody is watching any more. */
  function rateAll() {
    cancelAnimationFrame(wakeFrame); wakeFrame = 0; waking = [];
    for (const entry of entries.values()) refresh(entry);
  }
  /** The camera came to rest, or the tab was shown again: the paused pages are woken a few per frame, the largest on
   *  screen first, not all in one frame (until 2026-12-04 the demo's 13 pages all started drawing at once). */
  function wake() {
    cancelAnimationFrame(wakeFrame);
    waking = wakeOrder([...entries.values()]);
    const step = () => {
      wakeFrame = 0;
      for (let woken = 0; waking.length && woken < FRAMES.wakePerFrame;) {
        const entry = entries.get(waking.shift()!);
        if (!entry) continue;
        const before = entry.rate;
        refresh(entry);
        if (entry.rate !== before && entry.status?.ready) woken++;
      }
      if (waking.length) wakeFrame = requestAnimationFrame(step);
    };
    step();
  }
  /** A frame made before its asset had loaded was laid out (and a picture page asked for pictures) at 16:9: once the
   *  sheet is known, the layout takes the sheet's aspect and a picture page is asked again for the right size. */
  function fitSize(entry: Entry, size: [number, number]) {
    if (!entry.el || !(size[0] > 0 && size[1] > 0)) return;
    const H = Math.max(1, Math.round(LIVE.layoutWidth * size[1] / size[0])), p = pictures.get(entry.el);
    const [pw, ph] = pictureSize(size[0], size[1]);
    const picture = !!entry.status?.pixels && !!p && p.width > 0 && (p.width !== pw || p.height !== ph);
    if (H === entry.H && !picture) return;
    if (H !== entry.H) { entry.H = H; entry.el.style.height = H + "px"; }
    hello(entry);
  }
  /** No frame fits over its screen (the plan view): each is parked or hidden, as frameMode has it. */
  function outOfSight() { for (const e of entries.values()) { e.matrix = null; refresh(e); } }
  function place(camera: THREE.Camera, w: number, h: number) {
    if (o.mode() !== "3d") { outOfSight(); return; }
    camera.updateMatrixWorld();
    projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const lamps = o.lighting() === "lamps", eye = !!orbit?.inEye();
    let looksChanged = false;
    const shown: { el: HTMLIFrameElement; quad: ScreenQuad }[] = [];
    for (const entry of entries.values()) {
      const s = sheet(entry);
      const inside = drawnInside({ picture: isPicture(entry), curved: !!s?.curved, using: usingKey === entry.key });
      let visible = !!s && w > 1 && h > 1;
      if (s) for (let n: THREE.Object3D | null = s.mesh; n && visible; n = n.parent) if (!n.visible) visible = false;
      const points: [number, number][] = [], depths: number[] = [];
      if (visible && s) {
        s.mesh.updateWorldMatrix(true, false);
        normal.set(-1, 0, 0).transformDirection(s.mesh.matrixWorld);
        centre.copy(s.box.getCenter(centre)).applyMatrix4(s.mesh.matrixWorld);
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) camera.getWorldDirection(toCamera).negate();
        else toCamera.copy(camera.position).sub(centre);
        if (normal.dot(toCamera) <= 0) visible = false;
        for (const c of sheetCorners(s.box, s.curved)) {
          if (!visible) break;
          corner.copy(c).applyMatrix4(s.mesh.matrixWorld);
          v4.set(corner.x, corner.y, corner.z, 1).applyMatrix4(projView);
          if (v4.w <= 1e-6) { visible = false; break; }
          points.push([(v4.x / v4.w + 1) / 2 * w, (1 - v4.y / v4.w) / 2 * h]); depths.push(v4.z / v4.w);
        }
        // nearer than the camera draws (*Use* clears what stands before its screen): its page would fill the holes behind it
        if (visible && depths.every(z => z < -1)) visible = false;
      }
      let oversize = false, large = false;
      if (visible) {
        const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) visible = false;
        else if (!inside && usingKey !== entry.key && (x1 - x0 > FRAMES.oversize * w || y1 - y0 > FRAMES.oversize * h)) { visible = false; oversize = true; }
        large = eye && y1 - y0 >= FRAMES.pictureLargeShare * h;
      }
      entry.point = visible ? [points.reduce((a, p) => a + p[0], 0) / 4, points.reduce((a, p) => a + p[1], 0) / 4] : null;
      entry.corners = visible ? points : null;
      // a picture screen's whole box in layer px (a curved sheet's arc can reach past its corners): what a picture redraws
      entry.bounds = null;
      if (visible && s && inside) {
        const b = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
        for (let k = 0; k < 8; k++) {
          corner.set(k & 1 ? s.box.max.x : s.box.min.x, k & 2 ? s.box.max.y : s.box.min.y, k & 4 ? s.box.max.z : s.box.min.z).applyMatrix4(s.mesh.matrixWorld);
          v4.set(corner.x, corner.y, corner.z, 1).applyMatrix4(projView);
          if (v4.w <= 1e-6) { b[0] = -Infinity; break; }
          const x = (v4.x / v4.w + 1) / 2 * w, y = (1 - v4.y / v4.w) / 2 * h;
          b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
        }
        entry.bounds = Number.isFinite(b[0]) ? b : null;
      }
      entry.pictureRate = large ? FRAMES.pictureFpsLarge : FRAMES.pictureFps;
      if (!entry.el) continue;
      if (s) fitSize(entry, s.size);
      if (oversize !== entry.oversize) { entry.oversize = oversize; looksChanged = true; }
      entry.matrix = visible && !inside ? homography(entry.W, entry.H, points) : null;
      if (entry.matrix) {
        const level = lamps ? Math.max(0, o.model(entry.instance)?.screenLevel ?? 1) : 1;
        // Keep this filter. Taking it off gained nothing in Chromium (two investigations, 2026-12-03 and -04), and in
        // Firefox's engine (headless Zen, 2026-12-04) the orbiting demo fell from 54 to 22 frames a second without it:
        // the pages' text was drawn again on every frame (34 ms a frame). See timeline-and-performance.md in the wiki.
        entry.dim = `brightness(${+(FRAMES.brightness * level).toFixed(3)})`;
        if (usingKey !== entry.key) shown.push({ el: entry.el, quad: points.map((p, k) => [p[0], p[1], depths[k]!]) });
      }
      refresh(entry);
    }
    // below the canvas and the parked frames (z-index auto), above the stage's background: −n … −1, the nearest on top
    stackFrames(shown.map(f => f.quad)).forEach((level, i) => {
      const style = shown[i]!.el.style, z = String(level - shown.length);
      if (style.zIndex !== z) style.zIndex = z;
    });
    if (looksChanged) applyLooks();
  }

  // ---- pictures: one content tick uploads every waiting picture and redraws once, only if one of them is in sight
  function onFrame(entry: Entry, bitmap: ImageBitmap, avg: [number, number, number] | undefined): boolean {
    const st = entry.status, p = pictureOf(entry);
    if (!st?.pixels || !p || p.failed || !p.width || bitmap.width !== p.width || bitmap.height !== p.height
      || !p.budget.allow(performance.now(), entry.rate ?? 0)) { if (p) p.dropped++; return false; }
    p.pending?.close(); p.pending = bitmap; p.received++;
    if (avg) p.avg = avg;
    if (st.onFrame()) changed(entry);
    scheduleTick();
    return true;
  }
  function tickHz() {
    let hz: number = FRAMES.pictureFps;
    for (const e of entries.values()) if (isPicture(e) && (e.point || usingKey === e.key)) hz = Math.max(hz, e.rate ?? 0);
    return hz;
  }
  function scheduleTick() {
    if (tickTimer !== undefined || disposed) return;
    tickTimer = setTimeout(contentTick, Math.max(0, lastTick + 1000 / tickHz() - performance.now()));
  }
  function upload(entry: Entry, p: Picture): boolean {
    const bitmap = p.pending!, previous = p.bitmap;
    p.pending = undefined;
    const image = p.texture?.image as ImageBitmap | undefined;
    // a new size needs a new texture (its storage is allocated once)
    if (p.texture && image && (image.width !== bitmap.width || image.height !== bitmap.height)) { p.texture.dispose(); p.texture = undefined; }
    p.texture ??= makePictureTexture();
    p.texture.image = bitmap; p.texture.needsUpdate = true; p.bitmap = bitmap;
    const renderer = orbit?.renderer;
    if (renderer && !renderer.getContext().isContextLost()) {
      // uploaded here, not inside a render: a picture that cannot be used (a tainted canvas) fails this screen alone
      const t0 = performance.now();
      try { renderer.initTexture(p.texture); uploadMs += performance.now() - t0; uploadsDone++; }
      catch {
        p.failed = true; p.bitmap = undefined; bitmap.close(); previous?.close(); p.texture.dispose(); p.texture = undefined;
        if (entry.status) entry.status.pixels = false;
        changed(entry); hello(entry);
        return false;
      }
    }
    if (previous && previous !== bitmap) previous.close();
    p.uploads++;
    return true;
  }
  function contentTick() {
    tickTimer = undefined; lastTick = performance.now(); ticks++;
    let redraw = false, relook = false, whole = false;
    const rect = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number], sheets: THREE.Mesh[] = [];
    for (const entry of entries.values()) {
      const p = entry.el ? pictures.get(entry.el) : undefined;
      if (!p?.pending) continue;
      const before = p.texture;
      if (!upload(entry, p)) { relook = true; continue; }
      if (!p.shown || p.texture !== before) { p.shown = true; relook = true; }
      else if (entry.point && usingKey !== entry.key && entry.status?.hole) {
        redraw = true;
        const mesh = sheet(entry)?.mesh;
        if (mesh) sheets.push(mesh); else whole = true;
        // only the part of the view the picture screens cover is drawn again (their boxes at the last render)
        const b = entry.bounds;
        if (!b) whole = true;
        else { rect[0] = Math.min(rect[0], b[0]); rect[1] = Math.min(rect[1], b[1]); rect[2] = Math.max(rect[2], b[2]); rect[3] = Math.max(rect[3], b[3]); }
      }
    }
    if (relook) applyLooks();
    // nothing but these sheets' pictures changed: the view may draw them alone (picture-render.ts)
    else if (redraw) orbit?.invalidateContent(whole ? undefined : rect, whole ? undefined : sheets);
  }
  /** Screen light from the pictures' mean colours: smoothed, at most twice a second, only when it moved, and a full
   *  redraw only when a screen light is on (the lamps view). No read-back: the colour is the page's own estimate. */
  function lightTick() {
    let redraw = false;
    for (const entry of entries.values()) {
      const model = o.model(entry.instance), p = entry.el ? pictures.get(entry.el) : undefined;
      if (!model) continue;
      const l = look(entry), target = p?.avg && typeof l !== "string" && l.plate === p.texture ? p.avg : null;
      if (!target) { if (entry.lightApplied) redraw = model.setScreenLight(entry.screen, null) || redraw; entry.light = entry.lightApplied = undefined; continue; }
      const k = FRAMES.lightSmoothing;
      entry.light = entry.light ? entry.light.map((v, i) => v + (target[i]! - v) * k) : [...target];
      const moved = !entry.lightApplied || Math.hypot(...entry.light.map((v, i) => v - entry.lightApplied![i]!)) > FRAMES.lightThreshold;
      if (moved) { entry.lightApplied = [...entry.light]; redraw = model.setScreenLight(entry.screen, entry.light as [number, number, number]) || redraw; }
    }
    // a screen light is an area light, which casts no shadow: the shadow maps stay
    if (redraw) orbit?.invalidateLook();
  }
  const lights = setInterval(lightTick, FRAMES.lightTickMs);

  // ---- the greeting
  function onMessage(e: MessageEvent) {
    // a transferred picture is ours: kept for upload, or closed at once
    const bitmap = bitmapOf(e.data);
    let kept = false;
    try {
      for (const entry of entries.values()) {
        if (!entry.el || e.source !== entry.el.contentWindow) continue;
        const m = acceptMessage(e, { window: entry.el.contentWindow, origin: entry.show.origin ?? "" }, entry.gate!, performance.now());
        if (!m || !entry.status) return;
        if (m.type === "ready") {
          const c = entry.status.onReady(m.operable, m.pixels && !pictures.get(entry.el)?.failed);
          // A second ready: the page started again, awake, and is no longer settled; out of sight it is parked again
          // (place() does not run while the view stands still) until it says live, then hidden (changed). hello brings
          // the mode up to date and carries the rate.
          hello(entry);
          if (c) changed(entry);
        }
        else if (m.type === "frame") kept = onFrame(entry, m.bitmap, m.avg);
        else if (m.type === "status") { if (entry.status.onStatus(m.state, m.run, m.text)) changed(entry); }
        else if (m.type === "leave" && usingKey === entry.key) done();
        return;
      }
    } finally { if (bitmap && !kept) bitmap.close(); }
  }
  window.addEventListener("message", onMessage);
  const clock = setInterval(() => {
    const now = performance.now();
    let flatOnly = false;
    for (const entry of entries.values()) {
      if (entry.status?.tick(now)) changed(entry);
      if (flatOnlyNow(entry, now)) { entry.flatOnly = entry.href; flatOnly = true; }
    }
    if (flatOnly) sync();
    attend();
  }, FRAMES.tickMs);

  // ---- Use
  function canUse(key: string) {
    const entry = entries.get(key);
    return !framed && enabled && !!orbit && o.mode() === "3d" && !!entry?.el && !!entry.status?.hole && entry.status.operable && !!sheet(entry)
      && (isPicture(entry) || !curved(entry));
  }
  function use(key: string) {
    if (usingKey === key) return;
    if (usingKey) done(0);
    if (!canUse(key) || !orbit) return;
    const entry = entries.get(key)!, s = sheet(entry)!, el = entry.el!;
    usingKey = key;
    orbit.setUse(true);
    if (!orbit.inEye()) {
      s.mesh.updateWorldMatrix(true, false);
      const c = s.box.getCenter(new THREE.Vector3()).applyMatrix4(s.mesh.matrixWorld);
      const n = new THREE.Vector3(-1, 0, 0).transformDirection(s.mesh.matrixWorld);
      const scale = new THREE.Vector3().setFromMatrixScale(s.mesh.matrixWorld);
      restoreCamera = orbit.faceSheet(c, n, [s.size[0] * scale.y, s.size[1] * scale.z], FRAMES.useFraction, FRAMES.useGlideMs, FRAMES.useClearMetres);
    }
    barText.textContent = "Using " + (entry.show.viewLabel || entry.show.label);
    bar.hidden = false; dim.hidden = false;
    o.stage.dataset.liveUse = key;
    hoveredKey = null; orbit.canvas.style.cursor = "";
    post(entry, { type: "use", active: true });
    // raised (a picture screen's frame is laid flat in front of the view by the next render), then given the keyboard
    refresh(entry);
    el.focus({ preventScroll: true });
    // (the camera and one frame move, no shadow caster: the shadow maps stay; so too when Use ends)
    notify(); orbit.invalidateLook();
  }
  function done(glideMs?: number) {
    const key = usingKey;
    if (!key) return;
    // whoever used the screen is here now (their input went to the page, not to this window): the idle time starts again
    usingKey = null; lastStir = performance.now();
    const entry = entries.get(key), el = entry?.el;
    if (entry && el) {
      post(entry, { type: "use", active: false });
      // inert again, under the canvas; a picture screen's frame is parked, and the screen draws its pictures again
      refresh(entry);
    }
    bar.hidden = true; dim.hidden = true; delete o.stage.dataset.liveUse;
    orbit?.setUse(false);
    orbit?.canvas.focus({ preventScroll: true });
    restoreCamera?.(glideMs); restoreCamera = undefined;
    notify(); orbit?.invalidateLook();
  }
  /** The live, operable screen under a viewport point, if nothing stands in front of it. */
  function screenAt(x: number, y: number): string | null {
    if (!orbit) return null;
    const live = new Map<THREE.Object3D, string>();
    for (const entry of entries.values()) {
      const drawn = entry.place === "over" || (isPicture(entry) && !!entry.el && !!pictures.get(entry.el)?.shown && !!entry.point);
      if (!drawn || !entry.status?.hole || !entry.status.operable) continue;
      const mesh = sheet(entry)?.mesh;
      if (mesh) live.set(mesh, entry.key);
    }
    const first = orbit.pick(x, y, [...live.keys()]);
    if (!first) return null;
    return orbit.pickAny(x, y)?.object === first.object ? live.get(first.object) ?? null : null;
  }
  function setHovered(key: string | null) {
    if (key === hoveredKey) return;
    hoveredKey = key;
    if (orbit) orbit.canvas.style.cursor = key ? "pointer" : "";
    notify();
  }
  function guard(e: Event): boolean {
    const p = e as PointerEvent;
    if (usingKey) {
      // a press on the 3D view outside the screen leaves Use; it neither selects nor orbits, and its release and
      // click are swallowed too. Moves and releases of a press that began in the frame are ignored.
      if (e.type === "pointerdown") { swallow = p.pointerId; done(); }
      return true;
    }
    if (swallow !== null) {
      if (e.type === "pointerdown") swallow = null;
      else if (["pointerup", "click", "dblclick", "contextmenu"].includes(e.type)) { if (e.type === "click") swallow = null; return true; }
    }
    if (e.type === "dblclick" && !framed) {
      const key = screenAt(p.clientX, p.clientY);
      if (key) { use(key); return true; }
    }
    if (e.type === "pointermove" && !p.buttons && p.pointerType !== "touch") {
      const x = p.clientX, y = p.clientY;
      if (!hoverFrame) hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; if (!usingKey) setHovered(framed ? null : screenAt(x, y)); });
    }
    return false;
  }
  const keys = (e: KeyboardEvent) => { if (usingKey && e.key === "Escape") { e.preventDefault(); done(); } };
  window.addEventListener("keydown", keys, true);
  // A page that grabs the keyboard while no screen is in use gives it back to Synergon.
  const focusGuard = () => setTimeout(() => {
    if (!usingKey && document.activeElement instanceof HTMLIFrameElement && layer.contains(document.activeElement)) orbit?.canvas.focus({ preventScroll: true });
  });
  window.addEventListener("blur", focusGuard);
  /**
   * Is anybody watching (presenceOf): the one place `presence` changes, and the one way to rest and to wake. Asked by the
   * state clock, when the tab is hidden or shown, and by the first input after a rest (input only stamps the time
   * otherwise). A hidden tab tells every page rate 0 at once (their own timers and polls rest too) and wakes them
   * when it is shown; hidden for two minutes, it releases its frames, which come back through Starting… when it is
   * shown again. A tab in front that nobody has touched for FRAMES.idleRestMs rests the same way and says so in a
   * note; the next input wakes its pages, a few per frame. A screen in *Use* and a moving camera are somebody here,
   * though what is done in a used page does not reach this window: the time is stamped for as long as they last, so
   * the rest cannot begin under their hands, nor the moment they leave Use. `quiet`: the caller sets the rates itself.
   */
  function attend(quiet = false) {
    const now = performance.now();
    if (usingKey || moving) lastStir = now;
    const next = presenceOf({ hidden: document.hidden, hiddenMs: now - hiddenSince, idleMs: now - lastStir }), was = presence;
    const note = !(next === "resting" && !document.hidden && [...entries.values()].some(e => e.el));
    if (restNote.hidden !== note) restNote.hidden = note;
    if (next === was) return;
    presence = next;
    if (was === "released" || next === "released") sync();
    if (next !== "here") rateAll(); else if (!quiet) wake();
    markShowing();
  }
  const visibility = () => { hiddenSince = document.hidden ? performance.now() : Infinity; attend(); markShowing(); };
  document.addEventListener("visibilitychange", visibility);
  const stir = () => { lastStir = performance.now(); if (presence !== "here") attend(); };
  const STIR_EVENTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"] as const;
  for (const type of STIR_EVENTS) window.addEventListener(type, stir, { capture: true, passive: true });
  // a page that unloads (reload, another address, the tab closed or kept in the back-forward cache) did not end
  const unload = () => liveGuard.set(false);
  window.addEventListener("pagehide", unload); window.addEventListener("pageshow", markShowing);

  // ---- reports
  const schedule = new ReportSchedule(screens => {
    if (!viewer || !o.api) return true;
    void fetch(o.api + "/seen", { method: "POST", headers: { "Content-Type": "application/json", "X-Synergon": "1" },
      body: JSON.stringify(reportBody(viewer, screens)) }).catch(() => {});
    return true;
  }, FRAMES.reportGapMs, FRAMES.reportEveryMs);
  function report() {
    const screens: Reports = {};
    for (const entry of entries.values()) {
      if (entry.idle === "capped") continue;
      const state = stateOf(entry);
      screens[entry.key] = { state, ...(entry.status?.run ? { run: entry.status.run } : {}), ...(entry.show.view ? { view: entry.show.view } : {}) };
    }
    schedule.update(screens);
  }

  // ---- the API for the configurator
  const api: ContentApi = {
    state(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      const state = stateOf(entry), text = readableDetail(entry.status?.text);
      return { state, ...(text ? { text } : {}),
        ...(entry.show.host ? { host: entry.show.host } : {}), operable: !framed && !!entry.status?.operable && !!entry.status.hole };
    },
    onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    accept(origin) { if (framed) return; liveStorage.accept(origin); sync(); },
    retry(key) { const entry = entries.get(key); if (entry) entry.flatOnly = undefined; if (entry?.el) { dropFrame(entry); } sync(); },
    use, done: () => done(), using: () => usingKey,
    enabled: () => enabled,
    setEnabled(on) { enabled = on; offWhy = null; liveStorage.setEnabled(on); if (!on) done(0); sync(); },
    offWhy: () => offWhy,
    hovered: () => hoveredKey,
    inView: key => !!entries.get(key)?.point,
    list: () => list,
    refresh: () => void fetchList(),
    interactive: () => !framed,
  };

  return {
    api,
    setScene,
    /** The 3D view exists: lay the frames under its canvas and follow its renders. */
    attach(next: RoomOrbit) {
      orbit = next;
      const canvas = next.canvas, host = canvas.parentElement!;
      host.insertBefore(layer, canvas);
      canvas.after(dim); host.append(bar, restNote);
      next.afterRender = place;
      next.pointerGuard = guard;
      next.onMotion = on => { moving = on; lastStir = performance.now(); attend(true); if (on) rateAll(); else wake(); };
      next.onContextRestored = () => {
        for (const entry of entries.values()) if (entry.plate) { entry.plate.key = ""; }
        // every picture again from its last bitmap (kept open for this)
        for (const p of pictures.values()) if (p.texture && p.bitmap) p.texture.needsUpdate = true;
        lastLooks.clear(); applyLooks();
      };
      canvas.addEventListener("pointerleave", () => setHovered(null));
      if (LOCAL) {
        const w = window as unknown as Record<string, unknown>;
        w.__synergonLoseContext = () => next.loseContext();
        w.__synergonRenders = () => ({ ...next.counts(), ticks, uploads: uploadsDone, uploadMs });
        // the picture-only render against a whole one, pixel by pixel (picture-render.ts)
        w.__synergonProveAlone = (n: number) => next.proveAlone(n);
        w.__synergonProofs = () => next.proofs.slice();
        w.__synergonLiveAt = (x: number, y: number) => { const any = next.pickAny(x, y); return { screen: screenAt(x, y), any: any ? String(any.object.userData.roomInstance) + "/" + String(any.object.userData.roomMember) + ":" + any.object.name : null }; };
      }
      // frames made before the view existed are laid out by its next render
      sync(); next.invalidateLook();
    },
    /** The view changed between the plan and 3D, the operator's eye or the focus scope. */
    viewChanged() {
      if (usingKey) done(0);
      if (o.mode() !== "3d") outOfSight();
      setHovered(null);
    },
    /** A placed asset loaded or changed its display: draw holes and plates on it again. */
    paint() { applyLooks(); },
    setViewer(token: string) { viewer = token; schedule.resend(); report(); },
    /** Any frame on screen now? (Save picture asks for the tab then; pictures are in the canvas already.) */
    liveVisible: () => [...entries.values()].some(e => e.place === "over" && e.status?.hole),
    /** For a picture without tab capture: every hole becomes a plate "<item> · <view>", drawn at once; call the
     *  returned function after reading the canvas, within the same task. */
    plates(): () => void {
      const swapped: Entry[] = [];
      for (const entry of entries.values()) {
        if (look(entry) !== "hole") continue;
        o.model(entry.instance)?.setScreenLook(entry.screen, plateFor(entry, { title: entry.show.label + (entry.show.viewLabel ? " · " + entry.show.viewLabel : ""), line: "" }));
        swapped.push(entry);
      }
      orbit?.renderNow();
      return () => { for (const entry of swapped) o.model(entry.instance)?.setScreenLook(entry.screen, look(entry)); lastLooks.clear(); applyLooks(); orbit?.invalidateLook(); };
    },
    /** Test hook: per screen, its state and how often its frame loaded. */
    debug: () => Object.fromEntries([...entries.values()].map(e => {
      const p = e.el ? pictures.get(e.el) : undefined, l = look(e);
      return [e.key, { state: stateOf(e), loads: e.loads, framed: !!e.el, displayed: e.place === "over",
        hole: l === "hole", run: e.status?.run ?? null, href: e.href ?? null, point: e.point ?? null, operable: !!e.status?.operable,
        corners: e.corners ?? null, parked: e.place === "parked", rate: e.rate, curved: curved(e), pixels: !!e.status?.pixels,
        picture: !!p && typeof l !== "string" && l.plate === p.texture,
        pictures: p ? { width: p.width, height: p.height, received: p.received, uploads: p.uploads, dropped: p.dropped } : null,
        light: e.lightApplied ?? null }];
    })),
    dispose() {
      disposed = true; done(0);
      clearInterval(listEvery); clearInterval(clock); clearInterval(lights); clearTimeout(tickTimer); clearTimeout(listTimer); cancelAnimationFrame(hoverFrame); cancelAnimationFrame(wakeFrame);
      schedule.stop();
      window.removeEventListener("message", onMessage); window.removeEventListener("keydown", keys, true);
      window.removeEventListener("blur", focusGuard); document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", unload); window.removeEventListener("pageshow", markShowing);
      for (const type of STIR_EVENTS) window.removeEventListener(type, stir, { capture: true });
      for (const entry of entries.values()) { dropFrame(entry); entry.plate?.texture.dispose(); }
      liveGuard.set(false);
      entries.clear(); layer.remove(); dim.remove(); bar.remove(); restNote.remove();
    },
  };
}
export type LiveContent = ReturnType<typeof mountLiveContent>;
