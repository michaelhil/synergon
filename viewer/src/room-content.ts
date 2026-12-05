// Live screen content, the part without three.js: which address each screen's frame loads, what state it is in, the
// greeting with the framed page (live-surfaces/1, with pictures since step 2), the loading rule, and the reports a
// viewer sends back. The frame
// layer (room-frames.ts) owns the DOM and the 3D side and drives these pieces.
import {
  appPage, appRunId, frameAddress, LIVE, LIVE_PATTERNS,
  type LiveApp, type SceneContent, type SeenReport, type SeenState, type Show,
} from "../../shared/room-content.ts";
import { runName } from "../../shared/run-name.ts";

/** GET /api/scenes/<id>/content (§3.7). */
export interface ContentListScreen {
  instance: string; screen: string; label: string; size: [number, number]; flat: boolean;
  facing: "up" | "operator"; offered: boolean; why?: string; shows: Show | null;
  seen: { viewer: string; state: SeenState; run?: string; view?: string; at: string }[];
}
export interface ContentListSource { id: string; kind: "app" | "page"; app?: string; item?: string; label: string; run?: string; url?: string; screens: number }
export interface ContentListResult {
  version: number; mode: "public" | "local"; viewers: number; apps: LiveApp[]; publicSites: string[];
  /** public sites whose pages load at once, without the click (absent from an older server) */
  trustedSites?: string[];
  sources: ContentListSource[]; screens: ContentListScreen[];
  waiting: { instance: string; screen: string; source: string }[];
}

/** "instance/S_member": one screen of one placed asset. */
export const screenKey = (instance: string, screen: string) => instance + "/" + screen;

/** One show, resolved to the address its frame loads (or why it may not load here). */
export interface ResolvedShow {
  key: string; instance: string; screen: string; source: string; kind: "app" | "page";
  /** the item's or the site's label */
  label: string; view?: string; viewLabel?: string;
  /** set when the address passed frameAddress */
  href?: string; origin?: string;
  /** set when it did not ("Not allowed here") */
  refused?: string;
  /** the host shown on a "Content from …" plate */
  host?: string;
  /** the app's label, for "Leitbild: <text>" */
  app?: string;
  /** the app-side run id this show should join (§3.6), when the template gives one */
  run?: string;
}

const hostOf = (s: string) => { try { return new URL(s).host; } catch { return undefined; } };

/** A page's name for people: "YouTube video", "Vimeo video", or its host without "www.". */
export function siteLabel(url: string): string {
  let host: string;
  try { host = new URL(url).host; } catch { return url; }
  if (/(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/.test(host)) return "YouTube video";
  if (/(^|\.)vimeo\.com$/.test(host)) return "Vimeo video";
  return host.replace(/^www\./, "");
}

/**
 * An app's own line, only if it reads as a sentence for people: no "error", status codes, paths, addresses, file
 * names or code-like characters. Otherwise undefined (Synergon's own sentence stands alone).
 */
export function readableDetail(text: string | undefined): string | undefined {
  const t = cleanText(text);
  if (!t || t.length < 8 || !/\s/.test(t) || !/^[\p{Lu}\p{N}]/u.test(t)) return undefined;
  if (/error|exception|fail(ed|ure)|undefined|null\b|stack|\b[1-5]\d\d\b|https?:|www\.|\/\S|\S\/|\\|[{}<>[\]=_|#@$%^*~`;]|\w\.\w{2,4}\b|\w::\w|\(\d/i.test(t)) return undefined;
  return t;
}

/** Every show on an offered screen, with its address checked again here (§3.3: the viewer checks before every load). */
export function resolveShows(content: SceneContent | undefined, sceneId: string, list: ContentListResult | null,
  self: string, typed: readonly string[]): ResolvedShow[] {
  if (!content || !list || typeof content.shows !== "object" || typeof content.sources !== "object") return [];
  const offered = new Map(list.screens.map(s => [screenKey(s.instance, s.screen), s]));
  const out: ResolvedShow[] = [];
  for (const [instance, screens] of Object.entries(content.shows)) {
    if (!screens || typeof screens !== "object") continue;
    for (const [screen, show] of Object.entries(screens)) {
      const key = screenKey(instance, screen), place = offered.get(key);
      if (!place?.offered || !show || typeof show.source !== "string") continue;
      const source = content.sources[show.source];
      if (!source || typeof source !== "object") continue;
      const base = { key, instance, screen, source: show.source };
      const policy = { mode: list.mode, self, apps: list.apps, publicSites: list.publicSites };
      if (source.kind === "app") {
        const app = list.apps.find(a => a.id === source.app), item = app?.items.find(i => i.id === source.item);
        const view = typeof show.view === "string" ? show.view : "";
        const viewLabel = item?.views.find(v => v.id === view)?.label ?? view;
        const label = item?.label ?? (typeof source.label === "string" ? source.label : show.source);
        const head = { ...base, kind: "app" as const, label, view, viewLabel, app: app?.label };
        if (!app || !item) { out.push({ ...head, refused: "this app or item is not set up here" }); continue; }
        if (typeof source.run?.key !== "string" || !LIVE_PATTERNS.key.test(source.run.key)) { out.push({ ...head, refused: "no run key" }); continue; }
        const name = runName(sceneId, source.run.key), page = appPage(app, item, view, name);
        if (!page.ok) { out.push({ ...head, refused: page.why }); continue; }
        const address = frameAddress(page.href, { ...policy, app });
        const run = appRunId(item, name) ?? undefined;
        out.push(address.ok ? { ...head, href: address.href, origin: address.origin, host: hostOf(address.href), run }
          : { ...head, refused: address.why, host: hostOf(page.href) });
      } else if (source.kind === "page") {
        const url = typeof source.url === "string" ? source.url : "";
        const label = url ? siteLabel(url) : typeof source.label === "string" ? source.label : show.source;
        const address = frameAddress(url, { ...policy, typed: typed.includes(url) });
        out.push(address.ok ? { ...base, kind: "page", label, href: address.href, origin: address.origin, host: hostOf(address.href) }
          : { ...base, kind: "page", label, refused: address.why, host: hostOf(url) });
      }
    }
  }
  return out;
}

// ---- the state of one screen (§5.7) -----------------------------------------------------------------------------

export interface Timeouts { ready: number; load: number }
export const TIMEOUTS: Timeouts = { ready: LIVE.readyTimeoutMs, load: LIVE.loadTimeoutMs };
/** `?liveTimeouts=fast`, for the browser check on a local installation only. */
export const FAST_TIMEOUTS: Timeouts = { ready: 1_500, load: 1_500 };

/**
 * A framed screen's state: `starting` until the page shows, then `showing`; `waiting`, `ended`, `refused` from a page
 * that reports its state; `not_answering` when an app page has not said `ready` (or a plain page has not loaded) in
 * time. A late `ready` or `load` always recovers. Each method says whether anything changed.
 *
 * A page is judged by its greeting, not by the kind its address was stored as. The stored kind (`app`: an item of an
 * app's list; `page`: a web address) only says what to expect before the page has said anything: an app page must
 * say `ready` in time and cannot be operated until it says so; a web page shows once it has loaded and can be
 * operated. From then on: a page that said `ready` can be operated if and only if it said `operable: true`, and
 * once such a page sends `status`, its state is what it reports (so a view stored as a web address that greets and
 * refuses shows its refusal, not Starting… for ever).
 */
export class ScreenStatus {
  state: SeenState = "starting";
  text?: string;
  run?: string;
  ready = false;
  loaded = false;
  /** when the frame fired `load` (performance.now()), 0 before */
  loadedAt = 0;
  /** The page said `ready {pixels: true}`: it sends pictures, and its screen is drawn by the picture path. */
  pixels = false;
  /** The app has said `live`, `ended` or `refused` (a picture page: sent a picture; a plain page: loaded): from then on
   *  an out-of-sight frame may be told `rate 0` and hidden (an app may report `live` only after it has drawn, which a
   *  paused page never does). False again when the page says `ready` a second time: it started again. */
  settled = false;
  /** How many times the page said `ready` (an app says it once per start of its page). */
  readies = 0;
  operable: boolean;
  private shown = false;
  /** The page has sent `status`: its state is what it reports from then on, not what its `load` suggests. */
  private spoke = false;
  constructor(readonly kind: "app" | "page", private started: number, private t: Timeouts = TIMEOUTS) {
    this.operable = kind === "page";
  }
  private set(state: SeenState, text?: string) {
    if (this.state === state && this.text === text) return false;
    this.state = state; this.text = text; return true;
  }
  /** The frame fired `load`. */
  onLoad(now = performance.now()): boolean {
    this.loaded = true; this.loadedAt = now;
    // a web page that has not reported a state has nothing more to say: loaded, it shows, and may be hidden out of sight
    // (not parked at full size and playing); one that sends pictures settles with its first picture
    if (this.kind === "page" && !this.spoke) { this.shown = true; if (!this.pixels) this.settled = true; return this.set("showing"); }
    return false;
  }
  /** `ready {operable, pixels}` from the page. */
  onReady(operable: boolean, pixels = false): boolean {
    const was = this.operable, wasPixels = this.pixels;
    // a second ready: the page started again (a reload) and is not settled until it says so again (a picture page:
    // its first picture, also when it loaded before it said it sends pictures)
    if (this.readies++ > 0 || (pixels && !wasPixels)) this.settled = false;
    this.ready = true; this.operable = operable; this.pixels = pixels;
    if (this.state === "not_answering") return this.set(this.kind === "page" && this.loaded ? "showing" : "starting") || true;
    return was !== this.operable || wasPixels !== this.pixels;
  }
  /** A picture arrived: a picture page says `live` once it sends frames, so from now on it may be told `rate 0`. */
  onFrame(): boolean {
    if (this.settled) return false;
    this.settled = true; return true;
  }
  /** `status` from a page that greets: an app page, or a web page that has said `ready`. From a page that never
   *  greeted, only the run id is kept. */
  onStatus(state: "starting" | "live" | "waiting" | "ended" | "refused", run?: string, text?: string): boolean {
    const runChanged = run !== undefined && run !== this.run;
    if (run !== undefined) this.run = run;
    if (this.kind === "page" && !this.ready) return runChanged;
    this.ready = true;
    const wasSettled = this.settled;
    // a web page's first report takes back what its load suggested (showing, settled): it speaks for itself now
    if (!this.spoke && this.kind === "page") { this.shown = false; this.settled = false; }
    this.spoke = true;
    if (state === "live" || state === "ended" || state === "refused") this.settled = true;
    let changed: boolean;
    if (state === "live") { this.shown = true; changed = this.set("showing"); }
    else if (state === "waiting") changed = this.set(this.shown ? "waiting" : "starting");
    else if (state === "starting") changed = this.set("starting");
    else changed = this.set(state, text);
    // settled again after a restart is a change, though the state may read the same: its frame is hidden again
    return changed || runChanged || this.settled !== wasSettled;
  }
  /** Timeouts; call now and then. */
  tick(now: number): boolean {
    if (this.state !== "starting") return false;
    if (this.kind === "app" && !this.ready && now - this.started >= this.t.ready) return this.set("not_answering");
    // (a web page that has greeted is answering, though it may still be loading)
    if (this.kind === "page" && !this.loaded && !this.ready && now - this.started >= this.t.load) return this.set("not_answering");
    return false;
  }
  /** The page shows: cut the hole. */
  get hole() { return this.state === "showing" || (this.state === "waiting" && this.shown); }
}

// ---- the greeting (§3.10) ---------------------------------------------------------------------------------------

export const PROTOCOL = "live-surfaces/1";
export type LiveMessage =
  | { type: "ready"; operable: boolean; pixels: boolean }
  | { type: "frame"; bitmap: ImageBitmap; avg?: [number, number, number] }
  | { type: "status"; state: "starting" | "live" | "waiting" | "ended" | "refused"; run?: string; text?: string }
  | { type: "leave" };
const STATUS = ["starting", "live", "waiting", "ended", "refused"] as const;
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** One line of at most 140 characters, without control or bidirectional-override characters. */
export function cleanText(s: unknown): string | undefined {
  if (typeof s !== "string") return undefined;
  const line = s.slice(0, 1000).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  return line ? line.slice(0, 140) : undefined;
}

/** The ImageBitmap a message carries, if any (whoever receives one owns it and must close it). */
export function bitmapOf(data: unknown): ImageBitmap | null {
  return typeof ImageBitmap !== "undefined" && plain(data) && data.bitmap instanceof ImageBitmap ? data.bitmap : null;
}
/** `avg`: three numbers 0–255, clamped; otherwise undefined. */
function readAvg(x: unknown): [number, number, number] | undefined {
  if (!Array.isArray(x) || x.length !== 3 || !x.every(v => typeof v === "number" && Number.isFinite(v))) return undefined;
  return x.map(v => Math.max(0, Math.min(255, v))) as [number, number, number];
}
/** A message from a framed page, or null when it is not one Synergon understands. */
export function readMessage(data: unknown): LiveMessage | null {
  if (!plain(data) || data.protocol !== PROTOCOL) return null;
  if (data.type === "ready") return { type: "ready", operable: data.operable === true, pixels: data.pixels === true };
  if (data.type === "frame") {
    const bitmap = bitmapOf(data);
    if (!bitmap) return null;
    const avg = readAvg(data.avg);
    return { type: "frame", bitmap, ...(avg ? { avg } : {}) };
  }
  if (data.type === "leave") return { type: "leave" };
  if (data.type !== "status" || !STATUS.includes(data.state as never)) return null;
  if (data.run !== undefined && (typeof data.run !== "string" || !LIVE_PATTERNS.run.test(data.run))) return null;
  const text = cleanText(data.text);
  return { type: "status", state: data.state as (typeof STATUS)[number],
    ...(data.run !== undefined ? { run: data.run as string } : {}), ...(text ? { text } : {}) };
}

/** At most `limit` messages a second per frame; the rest are dropped. */
export class MessageGate {
  private times: number[] = [];
  constructor(private limit = 60, private windowMs = 1000) {}
  allow(now: number) {
    while (this.times.length && now - this.times[0]! >= this.windowMs) this.times.shift();
    if (this.times.length >= this.limit) return false;
    this.times.push(now); return true;
  }
}

/** A message event is accepted only from the frame's own window and its expected origin (checked on every message). */
export function acceptMessage(e: { source: unknown; origin: string; data: unknown }, frame: { window: unknown; origin: string },
  gate: MessageGate, now: number): LiveMessage | null {
  if (!frame.window || e.source !== frame.window || e.origin !== frame.origin) return null;
  if (!gate.allow(now)) return null;
  return readMessage(e.data);
}

// ---- this browser's choices (§5.8) -----------------------------------------------------------------------------

const KEYS = { accepted: "synergon.live.accepted", typed: "synergon.live.typed", on: "synergon.live.on", showing: "synergon.live.showing" } as const;
const MAX_REMEMBERED = 200;
function readList(key: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v.filter(s => typeof s === "string") : []; }
  catch { return []; }
}
function addToList(key: string, value: string) {
  try {
    const list = readList(key).filter(s => s !== value);
    list.push(value);
    localStorage.setItem(key, JSON.stringify(list.slice(-MAX_REMEMBERED)));
  } catch { /* without storage the browser asks every time */ }
}
export const liveStorage = {
  /** origins whose pages this browser shows at once (the *Show* button) */
  accepted: () => readList(KEYS.accepted),
  accept: (origin: string) => addToList(KEYS.accepted, origin),
  /** addresses typed in this browser (*Web address…*), stored as the server stores them */
  typed: () => readList(KEYS.typed),
  addTyped: (href: string) => addToList(KEYS.typed, href),
  /** the Settings switch: true, false, or null when never set */
  enabled(): boolean | null {
    try { const v = localStorage.getItem(KEYS.on); return v === "1" ? true : v === "0" ? false : null; } catch { return null; }
  },
  setEnabled(on: boolean) { try { localStorage.setItem(KEYS.on, on ? "1" : "0"); } catch { /* this page only */ } },
};

/** A phone: a touch-only device with a small screen (shorter side under 600 CSS px). Tablets (an iPad's shorter side is
 *  744 px or more) and computers are not. */
export function isPhone(screenSize: { width: number; height: number } = screen) {
  try {
    return matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches &&
      Math.min(screenSize.width, screenSize.height) < 600;
  } catch { return false; }
}

/** Live content starts on in a computer's or tablet's browser and off on a phone, unless this browser's own switch was
 *  set (Settings › Live screen content, remembered in liveStorage). From 2026-12-01 to 2026-12-02 phones started with it
 *  on too: the demo's 16 live pages then took an iPhone's tab past its memory, and Safari reloaded it until it gave up
 *  ("A problem repeatedly occurred"). Measured in WebKit at an iPhone's screen: the demo needs about 0.6 GB for the page
 *  and 0.6 GB for graphics with live content off, and with it on 2.9 GB and 6.5 GB; one Leitbild map alone adds 0.8 and
 *  0.7 GB. An iPhone ends a page at about 1.5 to 2 GB. */
export const liveStartsOn = (stored: boolean | null = liveStorage.enabled(), phone: boolean = isPhone()): boolean => stored ?? !phone;

/**
 * The crash guard. While this tab shows live frames in front, its session storage holds a mark, which the page removes
 * when it unloads, is hidden or drops its frames. A browser that ends a page for using too much memory (Safari on an
 * iPhone or iPad) does not unload it and loads it again in the same tab, where the session storage survives: that page
 * finds the mark and starts with live content off, so the tab does not end again and again.
 */
export const liveGuard = {
  set(showing: boolean) {
    try { if (showing) sessionStorage.setItem(KEYS.showing, "1"); else sessionStorage.removeItem(KEYS.showing); } catch { /* no guard */ }
  },
  /** Did this tab's previous page end while showing live frames, without unloading? Read once at the start; removes the mark. */
  tripped(): boolean {
    try { const v = sessionStorage.getItem(KEYS.showing) === "1"; sessionStorage.removeItem(KEYS.showing); return v; } catch { return false; }
  },
};

// ---- reports (§3.8) ---------------------------------------------------------------------------------------------

export type Reports = Record<string, SeenReport>;
/** The report a viewer sends: only the fields §3.8 allows. */
export function reportBody(viewer: string, screens: Reports) {
  const out: Reports = {};
  for (const [key, r] of Object.entries(screens).slice(0, LIVE.maxShows)) {
    out[key] = { state: r.state, ...(r.run && LIVE_PATTERNS.run.test(r.run) ? { run: r.run } : {}),
      ...(r.view && LIVE_PATTERNS.view.test(r.view) ? { view: r.view } : {}) };
  }
  return { viewer, screens: out };
}

/**
 * When to send: within `gap` of a change but at most once per `gap`, and again every `every` while anything is
 * reported, so the server's reports stay younger than its 60 s limit.
 */
export class ReportSchedule {
  private last = -Infinity;
  private sent = "";
  private current: Reports = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private send: (screens: Reports) => boolean, private gap: number = LIVE.seenEveryMs, private every = 30_000,
    private now = () => Date.now()) {}
  update(screens: Reports) { this.current = screens; this.wake(); }
  /** Send what is due now, and set the timer for the next. */
  wake() {
    clearTimeout(this.timer); this.timer = undefined;
    const key = JSON.stringify(this.current), now = this.now(), changed = key !== this.sent;
    const anything = Object.keys(this.current).length > 0;
    if (!changed && !anything) return;
    const due = changed ? this.last + this.gap : this.last + this.every;
    if (now >= due) {
      if (this.send(this.current)) { this.sent = key; this.last = now; }
      else { this.timer = setTimeout(() => this.wake(), this.gap); return; }
      if (!anything) return;
      this.timer = setTimeout(() => this.wake(), this.every);
    } else this.timer = setTimeout(() => this.wake(), due - now);
  }
  /** Send the current report again as soon as allowed (a new viewer token). */
  resend() { this.sent = "\u0000"; this.wake(); }
  stop() { clearTimeout(this.timer); this.timer = undefined; }
}
