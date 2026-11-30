import { describe, expect, test } from "bun:test";
import type { RoomPoint, RoomPort, RoomRelease, RoomScene } from "./room.ts";
import { CABLING_RULES, cablingErrors, cablingOf, cableNumbers, nextCableId, planConnections, portOf, resolveCabling, type CablingLayer, type CablingWorld } from "./room-cabling.ts";

// A made-up room: a board on the west wall, a floor box, a device beside it, a second device far away.
const port = (id: string, cls: string, dir: RoomPort["dir"], wiring: RoomPort["wiring"], extra: Partial<RoomPort> = {}): RoomPort =>
  ({ id, label: id, class: cls, dir, wiring, count: 1, ...extra });
const release = (id: string, ports: RoomPort[], layer?: string): RoomRelease => ({ id, label: id, kind: layer ? "equipment" : "display", asset: id, version: "1", digest: "x",
  modelUrl: "", manifestUrl: "", anchor: [0, 0, 0], members: [], joints: [], footprint: { min: [0, 0], max: [0, 0] }, ports, ...(layer ? { layer } : {}) });
const BOARD = release("board", [port("D_port_way", "power.terminal", "out", "fixed", { count: 4, rating: 16 })], "cabling");
const BOX = release("box", [port("D_port_feed", "power.terminal", "in", "fixed"), port("D_port_socket", "power.socket", "out", "cord", { count: 2 }),
  port("D_port_data", "data.rj45", "both", "both", { count: 2 })], "cabling");
const RACK = release("rack", [port("D_port_patch", "data.rj45", "both", "both", { count: 4 }), port("D_port_video", "video.hdmi", "out", "cord", { count: 2 })], "cabling");
const DEVICE = release("device", [port("D_port_power", "power.c14", "in", "cord", { load: 300 }), port("D_port_data", "data.rj45", "both", "cord"), port("D_port_video", "video.hdmi", "in", "cord")]);
const releases: Record<string, RoomRelease> = { board: BOARD, box: BOX, rack: RACK, device: DEVICE };
const where: Record<string, RoomPoint> = { board: [0.1, 1, 1.2], box: [4, 2, 0], rack: [0.3, 3, 0.05], dev: [4.5, 2.5, 0.2], far: [7, 5, 0.3] };
const scene = (layer?: CablingLayer, instances = ["board", "box", "rack", "dev", "far"]): Pick<RoomScene, "instances" | "layers"> => ({
  instances: instances.map(id => ({ id, label: id.toUpperCase(), release: id === "dev" || id === "far" ? "device" : id, x: 0, y: 0, yaw: 0, pose: {} })),
  ...(layer ? { layers: { cabling: layer } } : {}),
});
const world = (s: Pick<RoomScene, "instances">): CablingWorld => ({
  release: id => { const i = s.instances.find(x => x.id === id); return i ? releases[i.release] : undefined; },
  point: (id) => where[id]!,
});
const TRAYS: CablingLayer["paths"] = {
  T1: { kind: "tray", points: [[0.3, 2, -0.15], [6, 2, -0.15]], section: [0.2, 0.054], carries: ["data", "video"] },
  T2: { kind: "tray", points: [[0.1, 1.7, -0.15], [6, 1.7, -0.15]], section: [0.2, 0.054], carries: ["power"] },
};

describe("reading and checking a cabling block", () => {
  test("lenient read: none is empty, a malformed block is null and becomes a problem, not an error", () => {
    expect(cablingOf({})).toEqual({});
    expect(cablingOf({ layers: { cabling: { paths: 3 } } })).toBeNull();
    const v = resolveCabling(scene() as never, world(scene()));
    expect(v.cables).toEqual([]);
    const bad = { ...scene(), layers: { cabling: "x" } };
    expect(resolveCabling(bad, world(bad)).problems[0]!.code).toBe("malformed");
  });
  test("strict check: shapes, ids, numbers, cable types, via ids", () => {
    expect(cablingErrors({ floor: { void: 0.3 }, paths: TRAYS, links: { W001: { from: { instance: "board", port: "D_port_way#1" }, to: { instance: "box", port: "D_port_feed" }, cable: "power-fixed", via: ["T2"] } } })).toEqual([]);
    const errs = cablingErrors({ floor: { void: -1 }, extra: 1, paths: { "bad id!": {}, T1: { kind: "Tray", points: [[0, 0]], section: [0, 1], carries: [] } },
      links: { X1: {}, W002: { from: { instance: "a" }, to: { instance: "b", port: "D_x" }, cable: "rope", via: ["T9"] } } });
    for (const part of ["unknown field extra", "floor is {void}", "ids are letters", "kind is", "points are", "section is", "carries", "W and three", "from and to", "cable is one of", "via lists"])
      expect(errs.some(e => e.includes(part))).toBe(true);
  });
  test("ports by name: D_id, or D_id#n for one of several sockets", () => {
    expect(portOf(BOX, "D_port_socket#2")?.n).toBe(2);
    expect(portOf(BOX, "D_port_socket#3")).toBeUndefined();
    expect(portOf(BOX, "D_port_feed#1")).toBeUndefined();
    expect(portOf(BOX, "D_port_feed")?.port.id).toBe("D_port_feed");
  });
});

describe("routes, lengths, fill and problems", () => {
  const links: CablingLayer["links"] = {
    W001: { from: { instance: "board", port: "D_port_way#1" }, to: { instance: "box", port: "D_port_feed" }, cable: "power-fixed" },
    W002: { from: { instance: "box", port: "D_port_socket#1" }, to: { instance: "dev", port: "D_port_power" }, cable: "power-cord" },
    W003: { from: { instance: "rack", port: "D_port_patch#1" }, to: { instance: "box", port: "D_port_data#1" }, cable: "data-fixed" },
  };
  const s = scene({ floor: { void: 0.3 }, paths: TRAYS, links });
  const v = resolveCabling(s, world(s));
  const row = (id: string) => v.cables.find(c => c.id === id)!;
  test("an installed cable drops to the nearest path that carries its system, runs along it and rises", () => {
    expect(row("W001").via).toEqual(["T2"]);
    expect(row("W003").via).toEqual(["T1"]);
    expect(row("W001").under).toBe(true);
    // board (0.1, 1, 1.2) down to -0.15, onto T2 at (0.1, 1.7), along to (4, 1.7), off to the box (4, 2), up to 0
    const r = row("W001").length;
    expect(r.drops).toBeCloseTo(1.35 + 0.15, 2);
    expect(r.run).toBeCloseTo((0.7 + 3.9 + 0.3) * (1 + CABLING_RULES.bends), 1);
    expect(r.total).toBeCloseTo(r.run + r.drops + 2 * CABLING_RULES.slack_outlet, 1);
    // data: the distributor's slack and the outlet's
    expect(row("W003").length.slack).toBeCloseTo(CABLING_RULES.slack_distributor + CABLING_RULES.slack_outlet, 6);
  });
  test("a cord runs under the raised floor (down, across in the void, up) and is ordered in the next stock length", () => {
    const c = row("W002");
    expect(c.install).toBe("cord");
    expect(c.under).toBe(true);
    // box (4, 2, 0) down 0.15, across 0.5 + 0.5, up 0.35 to the device at 0.2
    expect(c.length.total).toBeCloseTo(0.5 + 0.5 + 0.15 + 0.35 + CABLING_RULES.slack_cord, 2);
    expect(c.length.order).toBe(2);
    // without a raised floor it runs along the floor
    const flat = scene({ links: { W002: links!.W002! } }), f = resolveCabling(flat, world(flat)).cables[0]!;
    expect(f.under).toBe(false);
    expect(f.length.total).toBeCloseTo(0.5 + 0.5 + 0.2 + CABLING_RULES.slack_cord, 2);
  });
  test("fill: the installed cables' cross-sections against the path's", () => {
    const t2 = v.paths.find(p => p.id === "T2")!;
    expect(t2.cables).toEqual(["W001"]);
    expect(t2.fill).toBeCloseTo(Math.PI * cableNumbers("power-fixed")!.od ** 2 / 4 / (0.2 * 0.054 * 1e6), 4);
    // 60 cables in a small tray: over the limit
    const many: CablingLayer["links"] = {};
    for (let n = 1; n <= 4; n++) many["W0" + (10 + n)] = { from: { instance: "rack", port: "D_port_patch#" + n }, to: { instance: "box", port: "D_port_data#" + (n % 2 + 1) }, cable: "data-fixed" };
    const tiny = scene({ paths: { T1: { ...TRAYS!.T1!, section: [0.01, 0.01] } }, links: many });
    expect(resolveCabling(tiny, world(tiny)).problems.some(p => p.code === "over_fill" && p.subject === "T1")).toBe(true);
  });
  test("too long: a video cord over its reach, with the extender hint", () => {
    const t = scene({ links: { W001: { from: { instance: "rack", port: "D_port_video#1" }, to: { instance: "far", port: "D_port_video" }, cable: "video-hdmi" } } });
    const p = resolveCabling(t, world(t)).problems.find(x => x.code === "too_long")!;
    expect(p.limit).toBe(5);
    expect(p.hint).toContain("HDBaseT");
  });
  test("unrouted: no path carries the system; a direct run in the void", () => {
    const t = scene({ floor: { void: 0.3 }, links: { W001: links!.W001! } });
    const c = resolveCabling(t, world(t));
    expect(c.problems.map(p => p.code)).toEqual(["unrouted"]);
    expect(c.cables[0]!.route.some(p => p[2] === -0.15)).toBe(true);
  });
  test("wrong path: via a path that does not carry the system", () => {
    const t = scene({ paths: TRAYS, links: { W001: { ...links!.W001!, via: ["T1"] } } });
    expect(resolveCabling(t, world(t)).problems.map(p => p.code)).toEqual(["wrong_path"]);
  });
  test("dangling: a cable waits for an asset that is not in the scene", () => {
    const t = scene({ links }, ["board", "box", "rack"]);
    const c = resolveCabling(t, world(t));
    expect(c.waiting).toEqual(["W002"]);
    expect(c.problems.find(p => p.code === "dangling")!.message).toContain("dev, which is not in the scene");
  });
  test("overload: the load below a breaker way against 80 % of its rating", () => {
    // a 1 A way feeding the box, whose socket feeds a 300 W device: 300 W > 1 × 230 × 0.8
    const weak = { ...BOARD, ports: [{ ...BOARD.ports![0]!, rating: 1 }] };
    const t = scene({ links });
    const w = world(t), r = w.release;
    const v2 = resolveCabling(t, { ...w, release: id => id === "board" ? weak : r(id) });
    const p = v2.problems.find(x => x.code === "overload")!;
    expect(p.measured).toBe(300);
    expect(p.limit).toBe(Math.round(230 * 0.8));
    expect(resolveCabling(t, w).problems.some(x => x.code === "overload")).toBe(false);
  });
});

describe("planning connections", () => {
  test("a device's ports get cords to the nearest free equipment ports; then the floor box's feed and outlet in use get installed cables", () => {
    const s = scene({ paths: TRAYS });
    const first = planConnections(s, world(s), { paths: TRAYS }, "dev");
    expect(Object.values(first.links).map(l => [l.from.instance + "/" + l.from.port, l.to.instance + "/" + l.to.port, l.cable])).toEqual([
      ["box/D_port_socket#1", "dev/D_port_power", "power-cord"],
      ["box/D_port_data#1", "dev/D_port_data", "data-cord"],
      ["rack/D_port_video#1", "dev/D_port_video", "video-hdmi"],
    ]);
    expect(Object.keys(first.links)).toEqual(["W001", "W002", "W003"]);
    const layer: CablingLayer = { paths: TRAYS, links: first.links };
    const second = planConnections(s, world(s), layer, "box");
    expect(Object.values(second.links).map(l => [l.from.instance + "/" + l.from.port, l.to.instance + "/" + l.to.port, l.cable])).toEqual([
      ["board/D_port_way#1", "box/D_port_feed", "power-fixed"],
      ["rack/D_port_patch#1", "box/D_port_data#1", "data-fixed"],
    ]);
    // nothing left to do: planning again adds nothing
    const all: CablingLayer = { paths: TRAYS, links: { ...first.links, ...second.links } };
    expect(planConnections(s, world(s), all, "dev").links).toEqual({});
    expect(planConnections(s, world(s), all, "box").links).toEqual({});
  });
  test("ports that nothing can take are skipped with why; cable numbers never go back", () => {
    const s = scene(undefined, ["dev"]);
    const r = planConnections(s, world(s), {}, "dev");
    expect(r.links).toEqual({});
    expect(r.skipped.map(x => x.port)).toEqual(["D_port_power", "D_port_data", "D_port_video"]);
    expect(nextCableId({ links: { W007: {} as never } }, ["W012"])).toBe("W013");
  });
});
