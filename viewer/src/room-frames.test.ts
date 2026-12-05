// bun test viewer/src — live screen content in the viewer: frame placement, the address check as the viewer runs it,
// the screen state machine (with a fake clock), the message filter and the report schedule.
import { describe, expect, test } from "bun:test";
import { frameAddress, type AddressPolicy, type LiveApp, type SceneContent } from "../../shared/room-content.ts";
import { runName } from "../../shared/run-name.ts";
import { FRAMES, frameMode, homography, mapPoint, PictureBudget, pictureSize, presenceOf, stackFrames, wakeOrder, type FrameFacts, type ScreenQuad } from "./room-frames.ts";
import {
  acceptMessage, cleanText, isPhone, liveGuard, liveStartsOn, MessageGate, readableDetail, readMessage, reportBody, ReportSchedule, resolveShows, ScreenStatus, siteLabel,
  type ContentListResult,
} from "./room-content.ts";

describe("placement", () => {
  const quads: [number, number][][] = [
    [[10, 20], [330, 20], [330, 200], [10, 200]],                 // square on
    [[100, 40], [420, 90], [410, 260], [95, 300]],                // oblique
    [[300.5, 10.25], [310.75, 30], [305, 80.5], [296, 60]],       // 70° off axis, small
  ];
  for (const [i, to] of quads.entries()) test("the homography maps the frame's four corners (" + i + ")", () => {
    const m = homography(1280, 720, to)!;
    expect(m).toStartWith("matrix3d(");
    const from: [number, number][] = [[0, 0], [1280, 0], [1280, 720], [0, 720]];
    from.forEach(([u, v], k) => {
      const [x, y] = mapPoint(m, u, v);
      expect(Math.abs(x - to[k]![0])).toBeLessThan(1e-3);
      expect(Math.abs(y - to[k]![1])).toBeLessThan(1e-3);
    });
  });
  test("a degenerate quad gives no transform", () => {
    expect(homography(1280, 720, [[5, 5], [5, 5], [5, 5], [5, 5]])).toBeNull();
  });
});

describe("stacking the frames: the nearest screen on top where they overlap", () => {
  /** A screen in a pinhole picture: width and height (m) about a centre (x right, y up, z ahead of the eye), turned by `yaw`. */
  const screen = (x: number, y: number, z: number, w: number, h: number, yaw = 0): ScreenQuad =>
    ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([i, j]) => {
      const X = x + i * w / 2 * Math.cos(yaw), Z = z + i * w / 2 * Math.sin(yaw), Y = y + j * h / 2;
      return [500 + 800 * X / Z, 400 - 800 * Y / Z, 1 - 0.1 / Z];   // depth as a projection gives it: linear in 1 / Z
    });
  const wall = screen(0, 0.5, 6, 7.2, 2), deskL = screen(-0.6, 0, 1.5, 1.1, 0.6, 0.2), deskR = screen(0.6, 0, 1.5, 1.1, 0.6, -0.2);
  test("a desk's screens over the wall display behind them, whatever order they come in", () => {
    for (const order of [[wall, deskL, deskR], [deskL, wall, deskR], [deskL, deskR, wall]]) {
      const level = stackFrames(order), at = (q: ScreenQuad) => level[order.indexOf(q)]!;
      expect([...level].sort()).toEqual([0, 1, 2]);
      expect(at(wall)).toBe(0);
    }
  });
  test("read at the overlap, not at the centres: a wall seen along its length, its centre nearer than the desk screen in front of its far end", () => {
    const along = screen(1.5, 0, 4, 7.2, 2, 1.3), desk = screen(1.55, 0, 5.2, 0.5, 0.5);
    const centre = (q: ScreenQuad) => q.reduce((n, p) => n + p[2], 0) / 4;
    expect(centre(along)).toBeLessThan(centre(desk));
    expect(stackFrames([desk, along])).toEqual([1, 0]);
    expect(stackFrames([along, desk])).toEqual([0, 1]);
  });
  test("screens that do not overlap, or only share an edge, keep their order", () => {
    expect(stackFrames([deskR, deskL])).toEqual([0, 1]);
    const a = screen(-0.5, 0, 2, 1, 0.6), b = screen(0.5, 0, 1.999, 1, 0.6, 0);
    expect(stackFrames([b, a])).toEqual([0, 1]);
  });
  test("a chain of screens, each in front of the next, and nothing at all", () => {
    const row = [1, 2, 3, 4, 5].map(z => screen(0.1 * z, 0, z, 1, 0.6));
    expect(stackFrames([row[3]!, row[0]!, row[4]!, row[2]!, row[1]!])).toEqual([1, 4, 0, 2, 3]);
    expect(stackFrames([])).toEqual([]);
  });
  test("three screens in a ring still get one place each", () => {
    // each bar's near end lies over the next one's far end
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): ScreenQuad => {
      const l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l * 10, ny = (x1 - x0) / l * 10;
      return [[x0 + nx, y0 + ny, z0], [x1 + nx, y1 + ny, z1], [x1 - nx, y1 - ny, z1], [x0 - nx, y0 - ny, z0]];
    };
    const ring = [bar(0, 0, 0.2, 300, 0, 0.8), bar(290, -20, 0.2, 140, 260, 0.8), bar(160, 260, 0.2, 10, -20, 0.8)];
    expect(stackFrames(ring).sort()).toEqual([0, 1, 2]);
  });
});

describe("the address check, as the viewer runs it before every load (§3.3)", () => {
  const self = "https://synergon.mightwork.ai";
  const apps: LiveApp[] = [{ id: "fake", label: "Fake", origin: "http://127.0.0.1:43100", items: [] }];
  const publicSites = ["https://www.youtube-nocookie.com", "https://player.vimeo.com"];
  const pub: AddressPolicy = { mode: "public", self, apps, publicSites };
  const local: AddressPolicy = { mode: "local", self: "http://127.0.0.1:4173", apps, publicSites };
  const refused = ["javascript:alert(1)", "JaVaScRiPt:x", "java\tscript:x", "java\nscript:x", " https://ok",
    "blob:https://synergon.mightwork.ai/x", "data:text/html,x", "about:blank", "about:srcdoc", "//www.youtube-nocookie.com/x",
    "https://user@www.youtube-nocookie.com/", "https://www.youtube-nocookie.com./", "https://www.youtube-nocookie.com:444/",
    "https://www.xn--yutube-nocookie-xyz.com/", "http://127.0.0.1:9/", "https://synergon.mightwork.ai/", "https://x.org/" + "a".repeat(2030)];
  for (const raw of refused) test("public refuses " + JSON.stringify(raw.slice(0, 40)), () => expect(frameAddress(raw, pub).ok).toBe(false));
  test("the default port normalises", () => {
    const a = frameAddress("https://www.youtube-nocookie.com:443/embed/x", pub);
    expect(a.ok && a.origin).toBe("https://www.youtube-nocookie.com");
  });
  test("local: loopback http only when typed or an app", () => {
    expect(frameAddress("http://127.0.0.1:9/", local).ok).toBe(false);
    expect(frameAddress("http://127.0.0.1:9/", { ...local, typed: true }).ok).toBe(true);
    expect(frameAddress("http://127.0.0.1:43100/x", { ...local, app: apps[0] }).ok).toBe(true);
    expect(frameAddress("https://example.org/", local).ok).toBe(true);
    expect(frameAddress("http://127.0.0.1:4173/", { ...local, typed: true }).ok).toBe(false);
  });
});

describe("resolving the scene's shows", () => {
  const app: LiveApp = { id: "fake", label: "Fake", origin: "http://localhost:43100", items: [{ id: "demo", label: "Demo item",
    page: "/app?run={run}&item={item}&view={view}", views: [{ id: "one", label: "One" }, { id: "map", label: "Map" }] }] };
  const screen = (instance: string, s: string, offered = true) => ({ instance, screen: s, label: s, size: [1, .5] as [number, number], flat: true,
    facing: "operator" as const, offered, shows: null, seen: [] });
  const list: ContentListResult = { version: 1, mode: "local", viewers: 1, apps: [app], publicSites: ["https://player.vimeo.com"],
    sources: [], screens: [screen("desk", "S_a"), screen("desk", "S_up", false), screen("wall", "S_screen")], waiting: [] };
  const content: SceneContent = {
    sources: { demo: { kind: "app", app: "fake", item: "demo", label: "Demo item", run: { key: "abcdefghij" } },
      clip: { kind: "page", url: "https://player.vimeo.com/video/1?autoplay=1&muted=1&loop=1", label: "player.vimeo.com" },
      lost: { kind: "app", app: "gone", item: "x", label: "Gone", run: { key: "abcdefghij" } } },
    shows: { desk: { S_a: { source: "demo", view: "map" }, S_up: { source: "demo", view: "one" } }, wall: { S_screen: { source: "clip" } },
      old: { S_screen: { source: "lost", view: "x" } } },
  };
  const sceneId = "00000000-0000-4000-8000-000000000000";
  const shows = resolveShows(content, sceneId, list, "http://127.0.0.1:4173", []);
  test("an app view gets its run's page; a screen not offered is left out", () => {
    const a = shows.find(s => s.key === "desk/S_a")!;
    expect(a.href).toBe("http://localhost:43100/app?run=" + runName(sceneId, "abcdefghij") + "&item=demo&view=map");
    expect(a.origin).toBe("http://localhost:43100");
    expect(a.viewLabel).toBe("Map");
    expect(a.run).toBe(runName(sceneId, "abcdefghij"));
    expect(shows.some(s => s.key === "desk/S_up")).toBe(false);
    expect(shows.some(s => s.instance === "old")).toBe(false);
  });
  test("a page keeps its stored address; an app not set up here is not allowed", () => {
    expect(shows.find(s => s.key === "wall/S_screen")!.href).toBe("https://player.vimeo.com/video/1?autoplay=1&muted=1&loop=1");
    const other = resolveShows({ ...content, shows: { wall: { S_screen: { source: "lost", view: "x" } } } }, sceneId, list, "http://127.0.0.1:4173", []);
    expect(other[0]!.refused).toBeTruthy();
    expect(other[0]!.href).toBeUndefined();
  });
  test("a page from a site not allowed here is refused, never loaded", () => {
    const evil: SceneContent = { sources: { p: { kind: "page", url: "javascript:alert(1)", label: "x" } }, shows: { wall: { S_screen: { source: "p" } } } };
    const r = resolveShows(evil, sceneId, { ...list, mode: "public" }, "https://synergon.mightwork.ai", []);
    expect(r[0]!.href).toBeUndefined();
    expect(r[0]!.refused).toBeTruthy();
  });
  test("no list, no frames", () => expect(resolveShows(content, sceneId, null, "x", [])).toEqual([]));
});

describe("the state of a screen", () => {
  const t = { ready: 30_000, load: 20_000 };
  test("app: starting, then showing on status live; never times out after ready", () => {
    const s = new ScreenStatus("app", 0, t);
    expect(s.state).toBe("starting"); expect(s.operable).toBe(false);
    s.onLoad(); expect(s.state).toBe("starting");
    s.onReady(true); expect(s.operable).toBe(true);
    s.onStatus("starting", "run-ext-x");
    expect(s.tick(60_000)).toBe(false); expect(s.state).toBe("starting");
    s.onStatus("live", "run-ext-x"); expect(s.state).toBe("showing"); expect(s.hole).toBe(true); expect(s.run).toBe("run-ext-x");
    s.onStatus("waiting"); expect(s.state).toBe("waiting"); expect(s.hole).toBe(true);
    s.onStatus("live"); expect(s.state).toBe("showing");
    s.onStatus("ended", undefined, "Run over"); expect(s.state).toBe("ended"); expect(s.text).toBe("Run over"); expect(s.hole).toBe(false);
  });
  test("pictures: ready with pixels marks the page; its first picture settles it (a page too)", () => {
    const s = new ScreenStatus("page", 0, t);
    // (true also because a web page that says it cannot be operated no longer is)
    expect(s.onReady(false, true)).toBe(true); expect(s.pixels).toBe(true); expect(s.settled).toBe(false);
    expect(s.onFrame()).toBe(true); expect(s.settled).toBe(true); expect(s.onFrame()).toBe(false);
    const a = new ScreenStatus("app", 0, t); a.onLoad(1234);
    expect(a.loadedAt).toBe(1234); expect(a.onReady(true)).toBe(true); expect(a.pixels).toBe(false);
  });
  test("app: settled (rate 0 allowed out of sight) only after its first live, ended or refused", () => {
    const s = new ScreenStatus("app", 0, t);
    s.onReady(true); s.onStatus("starting"); s.onStatus("waiting");
    expect(s.settled).toBe(false);
    s.onStatus("live"); expect(s.settled).toBe(true);
    const r = new ScreenStatus("app", 0, t); r.onStatus("refused", undefined, "Busy"); expect(r.settled).toBe(true);
  });
  test("app: a second ready (the page started again) is no longer settled until it says live again, a change", () => {
    const s = new ScreenStatus("app", 0, t);
    s.onReady(true); s.onStatus("live"); expect(s.settled).toBe(true); expect(s.readies).toBe(1);
    s.onReady(true); expect(s.readies).toBe(2); expect(s.settled).toBe(false);
    expect(s.state).toBe("showing");
    // the state reads the same, yet settling again is a change (its frame is hidden again out of sight)
    expect(s.onStatus("live")).toBe(true); expect(s.settled).toBe(true);
    expect(s.onStatus("live")).toBe(false);
  });
  test("page: a plain page is settled once it loaded (hidden out of sight, not parked); one that sends pictures by its first picture", () => {
    const p = new ScreenStatus("page", 0, t);
    expect(p.settled).toBe(false); p.onLoad(); expect(p.settled).toBe(true);
    const q = new ScreenStatus("page", 0, t);
    q.onReady(false, true); q.onLoad(); expect(q.settled).toBe(false);
    q.onFrame(); expect(q.settled).toBe(true);
    // loaded before it said it sends pictures
    const r = new ScreenStatus("page", 0, t);
    r.onLoad(); expect(r.settled).toBe(true); r.onReady(false, true); expect(r.settled).toBe(false);
    r.onFrame(); expect(r.settled).toBe(true);
    // an app is not settled by its load
    const a = new ScreenStatus("app", 0, t); a.onLoad(); expect(a.settled).toBe(false);
  });
  test("app: no ready in 30 s is Not answering; a late ready recovers", () => {
    const s = new ScreenStatus("app", 1000, t);
    expect(s.tick(30_999)).toBe(false);
    expect(s.tick(31_000)).toBe(true); expect(s.state).toBe("not_answering");
    expect(s.onReady(true)).toBe(true); expect(s.state).toBe("starting");
    s.onStatus("live"); expect(s.state).toBe("showing");
  });
  test("app: waiting before it ever showed stays starting; refused carries its sentence", () => {
    const s = new ScreenStatus("app", 0, t);
    s.onStatus("waiting"); expect(s.state).toBe("starting"); expect(s.hole).toBe(false);
    s.onStatus("refused", undefined, "All shared screens are in use."); expect(s.state).toBe("refused");
  });
  test("page: showing on load, Not answering without load in 20 s, a late load recovers; no greeting needed", () => {
    const s = new ScreenStatus("page", 0, t);
    expect(s.operable).toBe(true);
    expect(s.tick(19_999)).toBe(false); expect(s.tick(20_000)).toBe(true); expect(s.state).toBe("not_answering");
    expect(s.onLoad()).toBe(true); expect(s.state).toBe("showing"); expect(s.hole).toBe(true);
    // a status from a page that never said ready is not believed; its run id is kept
    expect(s.onStatus("ended", "run-ext-x")).toBe(true); expect(s.state).toBe("showing"); expect(s.run).toBe("run-ext-x");
    expect(s.operable).toBe(true);
  });
  test("a page is judged by its greeting, not its stored kind: a web address that greets and refuses shows the refusal", () => {
    // the script greets and reports before the frame's load: the load does not turn a refusal into showing
    const s = new ScreenStatus("page", 0, t);
    s.onReady(false, true); s.onStatus("starting");
    expect(s.state).toBe("starting"); expect(s.onLoad()).toBe(false); expect(s.state).toBe("starting"); expect(s.settled).toBe(false);
    expect(s.onStatus("refused", undefined, "Unknown vehicle")).toBe(true);
    expect(s.state).toBe("refused"); expect(s.text).toBe("Unknown vehicle"); expect(s.hole).toBe(false); expect(s.settled).toBe(true);
    // loaded first, greeted afterwards: its first report takes back what the load suggested
    const late = new ScreenStatus("page", 0, t);
    late.onLoad(); expect(late.state).toBe("showing"); expect(late.settled).toBe(true);
    late.onReady(true); expect(late.onStatus("starting")).toBe(true); expect(late.state).toBe("starting"); expect(late.settled).toBe(false);
    late.onStatus("waiting"); expect(late.state).toBe("starting");
    late.onStatus("live"); expect(late.state).toBe("showing"); expect(late.settled).toBe(true); expect(late.hole).toBe(true);
    late.onStatus("ended", undefined, "Over"); expect(late.state).toBe("ended");
    // a greeting web page that reports nothing is a web page still: showing on load
    const quiet = new ScreenStatus("page", 0, t);
    quiet.onReady(true); expect(quiet.onLoad()).toBe(true); expect(quiet.state).toBe("showing"); expect(quiet.settled).toBe(true);
  });
  test("operable is what the page says: a web page that greets with operable false cannot be used; one that says nothing can", () => {
    const s = new ScreenStatus("page", 0, t);
    expect(s.operable).toBe(true);
    expect(s.onReady(false)).toBe(true); expect(s.operable).toBe(false);
    expect(s.onReady(true)).toBe(true); expect(s.operable).toBe(true);
    const a = new ScreenStatus("app", 0, t);
    expect(a.operable).toBe(false); a.onReady(false); expect(a.operable).toBe(false); a.onReady(true); expect(a.operable).toBe(true);
  });
  test("a web page that has greeted is answering while it still loads; a late load after Not answering recovers either way", () => {
    const s = new ScreenStatus("page", 0, t);
    s.onReady(true); s.onStatus("starting");
    expect(s.tick(60_000)).toBe(false); expect(s.state).toBe("starting");
    const n = new ScreenStatus("page", 0, t);
    expect(n.tick(20_000)).toBe(true); expect(n.state).toBe("not_answering");
    expect(n.onReady(true)).toBe(true); expect(n.state).toBe("starting");
    n.onStatus("live"); expect(n.state).toBe("showing"); expect(n.onLoad()).toBe(false); expect(n.state).toBe("showing");
  });
});

describe("is anybody watching", () => {
  const idle = FRAMES.idleRestMs, gone = FRAMES.hiddenTabMs;
  test("a tab in front: here, resting once nobody has touched it for the idle time, never released", () => {
    expect(presenceOf({ hidden: false, hiddenMs: -Infinity, idleMs: 0 })).toBe("here");
    expect(presenceOf({ hidden: false, hiddenMs: -Infinity, idleMs: idle - 1 })).toBe("here");
    expect(presenceOf({ hidden: false, hiddenMs: -Infinity, idleMs: idle })).toBe("resting");
    expect(presenceOf({ hidden: false, hiddenMs: 10 * gone, idleMs: 100 * idle })).toBe("resting");
  });
  test("a hidden tab: resting at once, whoever was just here; released after two minutes", () => {
    expect(presenceOf({ hidden: true, hiddenMs: 0, idleMs: 0 })).toBe("resting");
    expect(presenceOf({ hidden: true, hiddenMs: gone - 1, idleMs: 0 })).toBe("resting");
    expect(presenceOf({ hidden: true, hiddenMs: gone, idleMs: 0 })).toBe("released");
    // a page that started in a hidden tab (hidden since never) rests and is not released
    expect(presenceOf({ hidden: true, hiddenMs: -Infinity, idleMs: 100 * idle })).toBe("resting");
  });
});

describe("the mode of a frame: where it is and the rate its page is told", () => {
  // a settled page on a flat screen, in sight, somebody watching
  const base: FrameFacts = { presence: "here", paused: false, using: false, settled: true, picture: false, curved: false, inSight: true, fits: true, pictureRate: 10 };
  const all: Partial<FrameFacts>[] = [{}, { using: true }, { settled: false }, { fits: false, inSight: false }, { picture: true }, { picture: true, using: true },
    { picture: true, settled: false, inSight: false, fits: false }, { paused: true }, { paused: true, using: true }];
  const mode = (x: Partial<FrameFacts>) => frameMode({ ...base, ...x });
  test("the rate, somebody watching: in sight or not yet settled full, paused while the camera moves except in Use", () => {
    expect(all.map(x => mode(x).rate)).toEqual([FRAMES.fps, FRAMES.fps, FRAMES.fps, 0, 10, FRAMES.fps, 10, 0, FRAMES.fps]);
    expect(mode({ paused: true, settled: false }).rate).toBe(FRAMES.fps);
    // a picture screen: its own rate in sight (30 for a large one in the operator's-eye view), 0 out of sight once settled
    expect(mode({ picture: true, pictureRate: 30 }).rate).toBe(30);
    expect(mode({ picture: true, inSight: false, fits: false }).rate).toBe(0);
  });
  test("the rate, nobody watching (a hidden tab, an idle one, a released one): 0 for every page at once, the one in Use and one not yet settled too", () => {
    for (const presence of ["resting", "released"] as const) for (const x of all) expect(mode({ ...x, presence }).rate).toBe(0);
  });
  test("the place of a page on a flat screen: over its screen when it fits; out of sight parked until it has settled, then hidden", () => {
    expect(mode({}).place).toBe("over");
    expect(mode({ settled: false }).place).toBe("over");
    expect(mode({ fits: false, inSight: false }).place).toBe("hidden");
    // an app that has not said live yet must lay out and draw to get there: display none would leave it Starting… for good
    expect(mode({ fits: false, inSight: false, settled: false }).place).toBe("parked");
    // in sight but larger than three viewports (zoomed right into it): out of the way like one out of sight
    expect(mode({ fits: false, inSight: true }).place).toBe("hidden");
  });
  test("the place of a picture page and of any page on a curved screen: parked always, in sight or not, settled or not; over only in Use", () => {
    for (const kind of [{ picture: true }, { curved: true }, { picture: true, curved: true }]) {
      for (const x of [{}, { settled: false }, { fits: false, inSight: false }, { fits: false, inSight: false, settled: false }, { paused: true }])
        expect(mode({ ...kind, ...x }).place).toBe("parked");
      expect(mode({ ...kind, using: true }).place).toBe("over");
      // in Use but not yet laid in front of the view (the render after Use begins does that): parked, not hidden
      expect(mode({ ...kind, using: true, fits: false }).place).toBe("parked");
    }
  });
  test("the place does not depend on who is watching or on a moving camera: a rest changes rates only", () => {
    for (const x of all) for (const presence of ["here", "resting"] as const) for (const paused of [false, true])
      expect(mode({ ...x, presence, paused }).place).toBe(mode(x).place);
  });
  test("raised above the canvas in Use, and only then", () => {
    expect(all.map(x => mode(x).raised)).toEqual([false, true, false, false, false, true, false, false, true]);
  });
  test("woken after the camera rests: the largest on screen first, those out of sight last", () => {
    const sq = (x: number, s: number): [number, number][] => [[x, 0], [x + s, 0], [x + s, s], [x, s]];
    expect(wakeOrder([{ key: "small", corners: sq(0, 10) }, { key: "away", corners: null }, { key: "large", corners: sq(50, 200) },
      { key: "mid", corners: [[0, 0], [40, 5], [40, 35], [0, 40]] }])).toEqual(["large", "mid", "small", "away"]);
    expect(wakeOrder([])).toEqual([]);
  });
});

describe("messages from a framed page", () => {
  const win = {}, other = {};
  const ok = (data: object) => ({ source: win, origin: "http://localhost:43100", data: { protocol: "live-surfaces/1", ...data } });
  const frame = { window: win, origin: "http://localhost:43100" };
  test("only from the frame's own window and its expected origin", () => {
    expect(acceptMessage(ok({ type: "ready", operable: true }), frame, new MessageGate(), 0)).toEqual({ type: "ready", operable: true, pixels: false });
    expect(acceptMessage({ ...ok({ type: "ready" }), source: other }, frame, new MessageGate(), 0)).toBeNull();
    expect(acceptMessage({ ...ok({ type: "ready" }), origin: "http://localhost:43101" }, frame, new MessageGate(), 0)).toBeNull();
    expect(acceptMessage({ ...ok({ type: "ready" }), origin: "null" }, { window: win, origin: "null" }, new MessageGate(), 0)).toEqual({ type: "ready", operable: false, pixels: false });
    expect(acceptMessage(ok({ type: "ready" }), { window: null, origin: "http://localhost:43100" }, new MessageGate(), 0)).toBeNull();
  });
  test("at most 60 a second per frame", () => {
    const gate = new MessageGate();
    const results = Array.from({ length: 61 }, (_, i) => acceptMessage(ok({ type: "leave" }), frame, gate, i * 10));
    expect(results.filter(Boolean).length).toBe(60);
    expect(results.at(-1)).toBeNull();
    expect(acceptMessage(ok({ type: "leave" }), frame, gate, 1000)).toEqual({ type: "leave" });
  });
  test("pictures: ready says pixels; a frame carries an ImageBitmap and a clamped avg, or is dropped", () => {
    expect(readMessage({ protocol: "live-surfaces/1", type: "ready", v: 1, pixels: true, operable: false })).toEqual({ type: "ready", operable: false, pixels: true });
    expect(readMessage({ protocol: "live-surfaces/1", type: "ready", pixels: "yes" })).toEqual({ type: "ready", operable: false, pixels: false });
    const had = (globalThis as { ImageBitmap?: unknown }).ImageBitmap;
    class FakeBitmap { width = 4; height = 2; close() {} }
    (globalThis as { ImageBitmap?: unknown }).ImageBitmap = FakeBitmap;
    try {
      const bitmap = new FakeBitmap();
      expect(readMessage({ protocol: "live-surfaces/1", type: "frame", bitmap, avg: [300, -2, 40.5] })).toEqual({ type: "frame", bitmap: bitmap as never, avg: [255, 0, 40.5] });
      expect(readMessage({ protocol: "live-surfaces/1", type: "frame", bitmap, avg: [1, 2] })).toEqual({ type: "frame", bitmap: bitmap as never });
      expect(readMessage({ protocol: "live-surfaces/1", type: "frame", bitmap: { width: 4, height: 2 } })).toBeNull();
      expect(readMessage({ protocol: "live-surfaces/1", type: "frame" })).toBeNull();
    } finally { (globalThis as { ImageBitmap?: unknown }).ImageBitmap = had; }
  });
  test("picture size: about 1,600 px per metre, at most 2,048 wide, at the sheet's aspect", () => {
    // the rig's 49-inch curved monitor: 1.197 m along its arc, 0.336 m high
    expect(pictureSize(1.197, 0.336)).toEqual([1915, 538]);
    expect(pictureSize(1.6, 0.9)).toEqual([2048, 1152]);
    expect(pictureSize(0.3, 0.2)).toEqual([480, 320]);
    expect(pictureSize(0, 1)).toEqual([1280, 720]);
  });
  test("pictures: at most fps + 2 in any second", () => {
    const b = new PictureBudget();
    expect(Array.from({ length: 15 }, (_, i) => b.allow(i * 50, 10)).filter(Boolean).length).toBe(12);
    expect(b.allow(1000, 10)).toBe(true);
    const zero = new PictureBudget();
    expect([0, 1, 2].map(t => zero.allow(t, 0))).toEqual([true, true, false]);
  });
  test("unknown shapes, protocols, states and patterns are dropped", () => {
    expect(readMessage({ type: "ready" })).toBeNull();
    expect(readMessage({ protocol: "live-surfaces/2", type: "ready" })).toBeNull();
    expect(readMessage({ protocol: "live-surfaces/1", type: "status", state: "exploded" })).toBeNull();
    expect(readMessage({ protocol: "live-surfaces/1", type: "status", state: "live", run: "../x" })).toBeNull();
    // (a status's view is not read: the screen's view is the scene's)
    expect(readMessage({ protocol: "live-surfaces/1", type: "status", state: "live", view: "a b" })).toEqual({ type: "status", state: "live" });
    expect(readMessage("ready")).toBeNull();
  });
  test("text: one line, at most 140 characters, without control or bidi-override characters", () => {
    const m = readMessage({ protocol: "live-surfaces/1", type: "status", state: "refused", text: "Full\n‮now\u0007 " + "x".repeat(300) });
    expect(m && m.type === "status" && m.text).toBe(("Full now " + "x".repeat(300)).slice(0, 140));
    expect(cleanText("   ")).toBeUndefined();
    expect(cleanText(42)).toBeUndefined();
  });
});

describe("reports", () => {
  test("the body carries only state, run and view", () => {
    const b = reportBody("v1", { "desk/S_a": { state: "showing", run: "run-ext-x", view: "map", extra: 1 } as never, "w/S_b": { state: "off", run: "bad run" } });
    expect(b).toEqual({ viewer: "v1", screens: { "desk/S_a": { state: "showing", run: "run-ext-x", view: "map" }, "w/S_b": { state: "off" } } });
  });
  test("sent at once, then at most once per gap, the latest state winning", async () => {
    let now = 0;
    const sent: string[] = [];
    const s = new ReportSchedule(r => { sent.push(Object.values(r).map(x => x.state).join()); return true; }, 30, 10_000, () => now);
    s.update({ a: { state: "starting" } });
    expect(sent).toEqual(["starting"]);
    now = 5; s.update({ a: { state: "showing" } }); now = 6; s.update({ a: { state: "ended" } });
    expect(sent).toEqual(["starting"]);
    now = 40; await Bun.sleep(45);
    expect(sent).toEqual(["starting", "ended"]);
    s.update({ a: { state: "ended" } });
    expect(sent.length).toBe(2);
    s.stop();
  });
});

describe("words on plates and cards", () => {
  test("an app's line shows only when it reads as a sentence", () => {
    expect(readableDetail("All shared screens are in use. Try again in a minute.")).toBe("All shared screens are in use. Try again in a minute.");
    for (const raw of ["AJAXError: Service Unavailable (503): /map/tiles/current/9/272/150.mvt", "TypeError: x is undefined",
      "Failed to fetch https://leitbild.app/api", "see C:\\logs\\run.txt", "{\"code\":42}", "run_ext not found", "ok", "server down 502"])
      expect(readableDetail(raw)).toBeUndefined();
  });
  test("sites by their names", () => {
    expect(siteLabel("https://www.youtube-nocookie.com/embed/abcdefghijk")).toBe("YouTube video");
    expect(siteLabel("https://player.vimeo.com/video/1")).toBe("Vimeo video");
    expect(siteLabel("https://www.example.org/x")).toBe("example.org");
    expect(siteLabel("http://localhost:4100/page")).toBe("localhost:4100");
  });
});

describe("the live-content switch's start", () => {
  test("phones start with it off; tablets (an iPad) and computers start with it on", () => {
    const g = globalThis as { matchMedia?: unknown }, before = g.matchMedia;
    const touch = (q: string) => ({ matches: q === "(pointer: coarse)" });
    const mouse = (q: string) => ({ matches: q === "(any-pointer: fine)" });
    try {
      g.matchMedia = touch;
      expect(isPhone({ width: 393, height: 852 })).toBe(true);    // an iPhone, upright
      expect(isPhone({ width: 932, height: 430 })).toBe(true);    // a large phone, sideways
      expect(isPhone({ width: 744, height: 1133 })).toBe(false);  // iPad mini
      expect(isPhone({ width: 1024, height: 1366 })).toBe(false); // iPad Pro
      g.matchMedia = mouse;
      expect(isPhone({ width: 393, height: 852 })).toBe(false);
    } finally { g.matchMedia = before; }
  });
  test("never switched: on, except on a phone; a browser whose own switch was set keeps its choice", () => {
    expect(liveStartsOn(null, false)).toBe(true);
    expect(liveStartsOn(null, true)).toBe(false);   // a phone (2026-12-01 to 2026-12-02 on, and an iPhone's tab kept ending)
    expect(liveStartsOn(true, true)).toBe(true);    // ticked on the phone
    expect(liveStartsOn(false, false)).toBe(false); // switched off in Settings
  });
  test("the crash guard: a mark left by a page that did not unload trips once", () => {
    const g = globalThis as { sessionStorage?: unknown }, before = g.sessionStorage, store = new Map<string, string>();
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) };
    try {
      expect(liveGuard.tripped()).toBe(false);   // a fresh tab
      liveGuard.set(true); liveGuard.set(false); // shown, then unloaded (or hidden, or frames dropped)
      expect(liveGuard.tripped()).toBe(false);
      liveGuard.set(true);                       // shown, and the page ended without unloading
      expect(liveGuard.tripped()).toBe(true);
      expect(liveGuard.tripped()).toBe(false);   // read once
      g.sessionStorage = { getItem: () => { throw new Error("no storage"); }, setItem: () => { throw new Error("no storage"); }, removeItem: () => {} };
      liveGuard.set(true);
      expect(liveGuard.tripped()).toBe(false);   // without session storage there is no guard, and no error
    } finally { g.sessionStorage = before; }
  });
});
