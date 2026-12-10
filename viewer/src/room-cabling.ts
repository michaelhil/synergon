// The cabling layer in the viewer: what layer.list returns (the server's routes; nothing is routed here), its floor-plan
// drawing and its legend. Shown only while this browser's Cabling switch is on; the 3D drawing is room-cabling-3d.ts.
import type { CablingView } from "../../shared/room-cabling.ts";
import type { RoomPoint, RoomRelease } from "../../shared/room.ts";

export const CABLING = "cabling";
/** The layer.list reply as the viewer draws it. */
export type CablingList = Pick<CablingView, "raised_floor" | "trays" | "connections" | "problems" | "totals"> & { version: number };
/** The systems in legend order; each has a colour (room-view.css --rv-cable-*) and a line style (solid, dashed, dotted). */
export const SYSTEMS = ["power", "data", "video"] as const;
const NAMES: Record<string, string> = { power: "Power", data: "Data", video: "Video" };
export const systemClass = (system: string) => "rv-cable-" + ((SYSTEMS as readonly string[]).includes(system) ? system : "other");
/** Cabling equipment (floor boxes, the board, the rack) is drawn only while its layer is shown. */
export const shownRelease = (release: RoomRelease | undefined, layers: ReadonlySet<string> | undefined) => !release?.layer || !!layers?.has(release.layer);
/** Cables of one system share a path's centre line; each system is drawn a step to the side so that both show. */
export const SIDE_STEP: Record<string, number> = { power: 0, data: -1, video: 1 };

/** A route moved sideways by `d` metres in plan (vertical legs move with their neighbours), always to the same side of a
 *  line whichever end the cable starts from. Display only: the lengths are the server's. */
export function sideways(route: RoomPoint[], d: number): RoomPoint[] {
  if (!d || route.length < 2) return route;
  const first = route[0]!, last = route[route.length - 1]!;
  const flip = last[0] < first[0] - 1e-6 || (Math.abs(last[0] - first[0]) <= 1e-6 && last[1] < first[1]);
  const pts = flip ? [...route].reverse() : route, n = pts.length, out: RoomPoint[] = [];
  const dir = (i: number): [number, number] | null => {
    const a = pts[i]!, b = pts[i + 1]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    return l > 1e-6 ? [dx / l, dy / l] : null;
  };
  for (let i = 0; i < n; i++) {
    let p: [number, number] | null = null, q: [number, number] | null = null;
    for (let k = i - 1; k >= 0 && !p; k--) p = dir(k);
    for (let k = i; k < n - 1 && !q; k++) q = dir(k);
    const a = p ?? q, b = q ?? p, at = pts[i]!;
    if (!a || !b) { out.push(at); continue; }
    let nx = -(a[1] + b[1]), ny = a[0] + b[0];
    const l = Math.hypot(nx, ny);
    if (l < 1e-6) { nx = -a[1]; ny = a[0]; } else { nx /= l; ny /= l; }
    const miter = Math.max(.5, nx * -a[1] + ny * a[0]);
    out.push([at[0] + nx * d / miter, at[1] + ny * d / miter, at[2]]);
  }
  return flip ? out.reverse() : out;
}

const NS = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, a: Record<string, string | number> = {}, text?: string) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}
const percent = (x: number) => Math.round(x * 100) + " %";

/** The floor-plan drawing: paths as translucent bands as wide as their section with "T1 · 12 %", cables as lines by
 *  system. `P` maps room metres to plan pixels, `s` is pixels per metre. Nothing in it takes the pointer. */
export function planCabling(data: CablingList, P: (x: number, y: number) => [number, number], s: number) {
  const g = svg("g", { class: "rv-cabling", "aria-label": "Cabling" });
  const line = (pts: RoomPoint[]) => pts.map((p, i) => (i ? "L" : "M") + P(p[0], p[1]).map(v => v.toFixed(1)).join(" ")).join("");
  const bands = svg("g"), names = svg("g");
  for (const p of data.trays) {
    const d = line(p.points), over = p.fill > p.limit + 1e-9;
    const band = svg("path", { d, class: "rv-path", "stroke-width": Math.max(3, p.section[0] * s).toFixed(1) });
    band.append(svg("title", {}, p.label + " · " + percent(p.fill) + " full (limit " + percent(p.limit) + ")"));
    bands.append(band, svg("path", { d, class: "rv-path-axis" }));
    // the label beside the longest segment, upright
    let best = 0, at = 1;
    for (let i = 1; i < p.points.length; i++) { const a = p.points[i - 1]!, b = p.points[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; at = i; } }
    const [ax, ay] = P(p.points[at - 1]![0], p.points[at - 1]![1]), [bx, by] = P(p.points[at]![0], p.points[at]![1]);
    let angle = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    if (angle > 90) angle -= 180; else if (angle < -90) angle += 180;
    const offset = Math.max(3, p.section[0] * s) / 2 + 7, rad = (angle - 90) * Math.PI / 180;
    const cx = (ax + bx) / 2 + Math.cos(rad) * offset, cy = (ay + by) / 2 + Math.sin(rad) * offset;
    names.append(svg("text", { x: cx.toFixed(1), y: cy.toFixed(1), transform: `rotate(${angle.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})`,
      class: over ? "rv-path-label rv-path-over" : "rv-path-label", "text-anchor": "middle", "dominant-baseline": "central" },
      p.id + " · " + percent(p.fill) + (over ? " (limit " + percent(p.limit) + ")" : "")));
  }
  // one path per system (its dashes restart at every cable), over a pale halo so that it reads over the furniture
  const halos = svg("g", { class: "rv-cable-halos" }), lines = svg("g");
  for (const system of [...SYSTEMS, ...new Set(data.connections.map(c => c.system).filter(x => !(SYSTEMS as readonly string[]).includes(x)))]) {
    const mine = data.connections.filter(c => c.system === system);
    if (!mine.length) continue;
    const step = (SIDE_STEP[system] ?? 0) * 3 / s;
    const d = mine.map(c => line(sideways(c.route, step))).join("");
    halos.append(svg("path", { d, class: "rv-cable-halo" }));
    lines.append(svg("path", { d, class: "rv-cable " + systemClass(system), "data-system": system }));
  }
  g.append(bands, halos, lines, names);
  return g;
}

/** Cables, metres and problems by system, as the legend shows them. */
export function cablingSums(data: CablingList) {
  const rows = new Map<string, { count: number; metres: number }>();
  for (const c of data.connections) {
    const r = rows.get(c.system) ?? { count: 0, metres: 0 };
    r.count++; r.metres += c.length.order ?? c.length.total; rows.set(c.system, r);
  }
  return rows;
}
/** The legend: line style, system, cables and metres (a cord counted at its order length), and the number of problems. */
export function cablingLegend(host: HTMLElement, data: CablingList | null) {
  const cell = (cls: string, text: string) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
  host.replaceChildren(cell("rv-cabling-title", "Cabling"));
  if (!data) { host.append(cell("rv-cabling-note", "Reading…")); return; }
  const sums = cablingSums(data);
  if (!sums.size) { host.append(cell("rv-cabling-note", data.trays.length ? "No cables yet." : "No cables or trays yet.")); }
  else {
    const grid = document.createElement("div"); grid.className = "rv-cabling-rows";
    grid.append(cell("", ""), cell("", ""), cell("rv-cabling-head", "Cables"), cell("rv-cabling-head", "Metres"));
    const systems = [...SYSTEMS.filter(s => sums.has(s)), ...[...sums.keys()].filter(s => !(SYSTEMS as readonly string[]).includes(s))];
    for (const system of systems) {
      const r = sums.get(system)!, swatch = svg("svg", { viewBox: "0 0 22 8", width: 22, height: 8, "aria-hidden": "true" });
      swatch.append(svg("line", { x1: 1, y1: 4, x2: 21, y2: 4, class: "rv-cable " + systemClass(system) }));
      const name = cell("rv-cabling-name", NAMES[system] ?? system[0]!.toUpperCase() + system.slice(1));
      grid.append(swatch, name, cell("rv-cabling-num", String(r.count)), cell("rv-cabling-num", r.metres.toFixed(1)));
    }
    host.append(grid);
  }
  if (data.problems.length) {
    const p = cell("rv-cabling-problems", data.problems.length === 1 ? "1 problem" : data.problems.length + " problems");
    p.title = data.problems.map(x => x.message + (x.hint ? " " + x.hint : "")).join("\n");
    host.append(p);
  }
}
