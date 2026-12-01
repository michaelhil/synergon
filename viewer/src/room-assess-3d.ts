// The viewing check in the 3D view: the selected finding's geometry drawn in the room itself, from the numbers of
// assess-room.ts (the same zone, eyes and values as the words and the 2D figure).
//
//   in the scene     the zone's one light surface, its limit and preferred lines, the reference axis, the sight line and
//                    the angle's arc: unlit lines of a fixed width in pixels, not tone-mapped, casting no shadow. What
//                    stands behind furniture or a person is drawn again, fainter and in short dashes.
//   over the picture the checked eyes as marks (the 2D figure's own marks: disc, ring, alert disc; bare, diamond,
//                    square), the target's crosshair, the labels and a one-line stamp, as SVG elements placed after
//                    every render. They are always in front, so an eye inside the manikin's head still shows; a mark is
//                    a button: choosing it selects that finding and that eye.
//
// With a result and no finding selected: the checked eyes of every seat as small marks, in the alert hue where an eye
// is outside in a finding. Nothing is drawn of a result that is no longer current (the panel then shows none).
// Colours, weights and dashes are the --as-* tokens (room.css), read from the drawing at every update, so the
// lighting view has its own. Loaded only when the viewing check has something to show.
import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { V3 } from "../../shared/assess/measures.ts";
import { eyeMark, meet, renderMarks, svgNode as svg, targetMark, type Box } from "./assess-figure.ts";
import { stamp, summaryEyes, type AssessShown, type LineStyle, type RoomLabel, type RoomShapes } from "./assess-room.ts";
import type { OrbitLayer } from "./room-orbit-renderer.ts";

const world = ([x, y, z]: V3) => new THREE.Vector3(x, z, -y);
/** How each kind of line is drawn: its colour and weight tokens, its dash token, and whether what is hidden behind the
 *  room's objects is drawn again (fainter, short dashes). */
const STYLES: Record<LineStyle, { colour: string; weight: string; dash?: string; hidden: boolean }> = {
  limit: { colour: "--as-ink", weight: "--as-w-limit", hidden: true },
  edge: { colour: "--as-ink-soft", weight: "--as-w-line", hidden: true },
  preferred: { colour: "--as-preferred", weight: "--as-w-line", dash: "--as-dash-preferred", hidden: true },
  centre: { colour: "--as-ink-soft", weight: "--as-w-line", dash: "--as-dash-centre", hidden: true },
  sight: { colour: "--as-ink", weight: "--as-w-line", hidden: true },
  thin: { colour: "--as-ink-soft", weight: "--as-w-line", hidden: true },
  floor: { colour: "--as-ink-soft", weight: "--as-w-thin", hidden: false },
};
/** Drawing choices in pixels and shares (no limit and no value): the hidden lines' dash and strength, how much stronger
 *  the zone's tint is in the room than on the sheet, the marks' size. */
const LOOK = { sample: .035, weight: 1.35, hiddenDash: [2.5, 3.5], hiddenMix: .5, tintGain: 1.7, veil: .3, floorMix: .4, edgeMix: .28, eye: 3.4, quiet: 2.5, labelGap: 11, labelHeight: 15 };
/** The tokens the materials take (room.css). */
const TOKENS = ["--as-ink", "--as-ink-soft", "--as-preferred", "--as-halo", "--as-w-limit", "--as-w-line", "--as-w-thin", "--as-dash-preferred", "--as-dash-centre", "--as-tint"];
/** The long dash, dot of a reference axis: two pieces of three's fat-line fragment shader, each replaced once. The first
 *  declares the dot's length beside the gap's; the second is the dash test, given a second, short dash in every period
 *  (lengths in pixels: dashScale is pixels per metre). A test holds that three's file has each piece exactly once: were
 *  the test's piece missing the axis would be an even dash, were the declaration's missing the shader would not build. */
export const CENTRE_PATCH: [find: string, put: string][] = [
  ["uniform float gapSize;", "uniform float gapSize;\n\t\t\tuniform float dotSize;"],
  ["if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard;",
    "float asAt = mod( vLineDistance + dashOffset, dashSize + gapSize + dotSize + gapSize ); if ( ( asAt > dashSize && asAt < dashSize + gapSize ) || asAt > dashSize + gapSize + dotSize ) discard;"],
];

function lineMaterial(o: { dashed?: boolean; centre?: boolean; hidden?: boolean }): LineMaterial {
  const m = new LineMaterial({ color: 0x20332c, linewidth: 1, worldUnits: false, dashed: !!o.dashed, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  if (o.hidden) m.depthFunc = THREE.GreaterDepth;
  if (o.centre) {
    m.uniforms.dotSize = { value: 2 };
    m.onBeforeCompile = shader => { for (const [find, put] of CENTRE_PATCH) shader.fragmentShader = shader.fragmentShader.replace(find, put); };
    m.customProgramCacheKey = () => "as-centre-line";
  }
  return m;
}
/** Polylines as one fat-line geometry; each polyline's dashes start at its first point. */
function segments(lines: V3[][]): LineSegmentsGeometry {
  const positions: number[] = [], distances: number[] = [];
  for (const line of lines) {
    let run = 0;
    for (let k = 1; k < line.length; k++) {
      const a = world(line[k - 1]!), b = world(line[k]!), d = a.distanceTo(b);
      if (d < 1e-7) continue;
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z); distances.push(run, run + d); run += d;
    }
  }
  const g = new LineSegmentsGeometry();
  if (!positions.length) { positions.push(0, -1, 0, 0, -1, 0); distances.push(0, 0); }
  g.setPositions(positions);
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(distances), 2, 1);
  g.setAttribute("instanceDistanceStart", new THREE.InterleavedBufferAttribute(buffer, 1, 0));
  g.setAttribute("instanceDistanceEnd", new THREE.InterleavedBufferAttribute(buffer, 1, 1));
  return g;
}
interface Placed { node: SVGGElement; back: SVGCircleElement; at: THREE.Vector3; reach: number }
interface Written { node: SVGTextElement; plate: SVGRectElement | null; leader: SVGLineElement; at: THREE.Vector3; away: THREE.Vector3; role: RoomLabel["role"]; width: number }

export class AssessLayer implements OrbitLayer {
  readonly group = new THREE.Group();
  /** over the picture: marks, labels, the stamp */
  readonly overlay = svg("svg", { class: "as-room", "data-picture": "", role: "group", "aria-label": "Viewing check in the room" });
  private readonly drawn = new THREE.Group();
  private readonly warm = new THREE.Group();
  private readonly lines = new Map<LineStyle, LineMaterial>();
  private readonly hidden = lineMaterial({ dashed: true, hidden: true });
  private readonly tint = new THREE.MeshBasicMaterial({ color: 0x20332c, transparent: true, opacity: .09, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  /** over the whole picture, under the drawing, while a finding is shown: the room a little paler, so the lines carry */
  private readonly veil = new THREE.MeshBasicMaterial({ color: 0xfdfdf9, transparent: true, opacity: LOOK.veil, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  /** the marks' backing discs lie under all the marks, so that eyes that fall on each other on the screen all show */
  private readonly backs = svg("g", { class: "as-room-backs" });
  private readonly marks = svg("g", { class: "as-room-marks" });
  private readonly leaders = svg("g", { class: "as-room-leaders" });
  private readonly texts = svg("g", { class: "as-room-labels" });
  private readonly note = svg("text", { class: "as-room-stamp" });
  /** where the stamp stands: found again when the view's size or what is shown changes (afterRender) */
  private stampAt: [number, number] | null = null;
  private shown: AssessShown | null = null;
  private shapes: RoomShapes | null = null;
  private summary: AssessShown["reply"] | null = null;
  private eyes: Placed[] = [];
  private target: Placed | null = null;
  private labels: Written[] = [];
  /** points along the drawn lines: a label keeps off them where it can */
  private along: THREE.Vector3[] = [];
  private centre = new THREE.Vector3();
  private ready = false;
  private whole = true;
  private styled = "";

  constructor(private readonly host: HTMLElement) {
    for (const [style, s] of Object.entries(STYLES) as [LineStyle, typeof STYLES[LineStyle]][])
      this.lines.set(style, lineMaterial({ dashed: !!s.dash, centre: style === "centre" }));
    this.group.name = "assessment";
    this.drawn.name = "assessment-drawn"; this.drawn.visible = false;
    this.group.add(this.drawn, this.warm);
    // one degenerate object per material: visible only while the shaders are built (the orbit view's addLayer)
    const dot = segments([]);
    for (const m of [...this.lines.values(), this.hidden]) this.warm.add(Object.assign(new LineSegments2(dot, m), { frustumCulled: false }));
    const point = new THREE.BufferGeometry(); point.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 0, -1, 0, 0, -1, 0], 3));
    this.warm.add(Object.assign(new THREE.Mesh(point, this.tint), { frustumCulled: false }), Object.assign(new THREE.Mesh(point, this.veil), { frustumCulled: false }));
    this.overlay.append(this.leaders, this.backs, this.marks, this.texts, this.note);
    this.overlay.setAttribute("hidden", "");
    host.append(this.overlay);
    const choose = (e: Event) => {
      const hit = (e.target as Element | null)?.closest?.("[data-finding]");
      if (!hit || !this.shown) return;
      // Escape on a mark closes the finding's card, as it does from inside the card
      if (e instanceof KeyboardEvent && e.key === "Escape" && this.shapes && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); this.shown.close(); return; }
      if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault(); e.stopPropagation();
      this.shown.pick(Number(hit.getAttribute("data-finding")), Number(hit.getAttribute("data-eye")));
    };
    this.overlay.addEventListener("click", choose); this.overlay.addEventListener("keydown", choose);
  }
  /** The shaders are built (the orbit view's addLayer settled): from now on the drawing shows. */
  start() { this.ready = true; this.warm.visible = false; this.sync(); }

  /** What to show now: a finding, the quiet summary, or nothing. Rebuilt only when it changed. A mark that held the
   *  keyboard's focus holds it again (the same finding's same eye), so that an eye chosen by keyboard can be followed
   *  by the next. */
  show(shown: AssessShown | null) {
    this.shown = shown; this.stampAt = null;
    const shapes = shown?.shapes ?? null, summary = shown && !shapes ? shown.reply : null;
    if (shown) { this.note.textContent = stamp(shown.reply); this.restyle(); }
    if (shapes === this.shapes && summary === this.summary) return;
    const held = this.overlay.contains(document.activeElement) ? document.activeElement!.closest("[data-finding]") : null;
    const again = held && `[data-finding="${Number(held.getAttribute("data-finding"))}"][data-eye="${Number(held.getAttribute("data-eye"))}"]`;
    this.shapes = shapes; this.summary = summary;
    this.clear();
    if (shapes && shown) this.build(shapes, shown.selection?.index ?? 0);
    else if (summary) this.quiet(summary);
    this.sync();
    if (again) this.marks.querySelector<SVGGElement>(again)?.focus({ preventScroll: true });
  }
  private sync() {
    const on = this.ready && this.whole && !!this.shown;
    this.drawn.visible = on && !!this.shapes; this.overlay.toggleAttribute("hidden", !on);
  }
  /** The drawing changed (the lighting view may have been switched): the tokens are read again, while something is shown. */
  update(whole: boolean) { this.whole = whole; if (this.shown) this.restyle(); this.sync(); }

  // ---- the tokens: read from the drawing (they differ in the lighting view), applied to the fixed materials
  private restyle() {
    const style = getComputedStyle(this.host), values = TOKENS.map(n => style.getPropertyValue(n).trim()), key = values.join("|");
    // (no token: the style sheet is not there, and nothing of the page is right; the materials stay as they are)
    if (key === this.styled || values.some(v => !v)) return;
    this.styled = key;
    const t = Object.fromEntries(TOKENS.map((n, k) => [n, values[k]!])) as Record<string, string>;
    const px = (name: string) => parseFloat(t[name]!) || 1, dashes = (name: string) => t[name]!.split(/[\s,]+/).map(Number).filter(Number.isFinite);
    const paper = new THREE.Color(t["--as-halo"]);
    for (const [style, m] of this.lines) {
      const s = STYLES[style];
      // a line in the room is a little heavier than on the sheet: it stands before furniture, not on paper
      m.color.set(t[s.colour]!); m.linewidth = Math.max(1, px(s.weight) * LOOK.weight);
      // where a surface is cut off is no limit: a paler line than any that stands for a number
      if (style === "floor" || style === "edge") m.color.lerp(paper, style === "floor" ? LOOK.floorMix : LOOK.edgeMix);
      if (s.dash) { const d = dashes(s.dash); m.dashSize = d[0] ?? 6; m.gapSize = d[1] ?? 3; if (style === "centre") m.uniforms.dotSize!.value = d[2] ?? 2; }
    }
    this.hidden.color.set(t["--as-ink"]!).lerp(paper, LOOK.hiddenMix); this.hidden.linewidth = 1;
    this.hidden.dashSize = LOOK.hiddenDash[0]!; this.hidden.gapSize = LOOK.hiddenDash[1]!;
    const alpha = /\/\s*([\d.]+)%/.exec(t["--as-tint"]!);
    this.veil.color.set(t["--as-halo"]!);
    this.tint.color.set(t["--as-ink"]!); this.tint.opacity = Math.min(.2, (alpha ? Number(alpha[1]) / 100 : .055) * LOOK.tintGain);
  }

  // ---- a finding
  private build(s: RoomShapes, finding: number) {
    // the veil: one sheet across the view, kept square to the camera and just before it (beforeRender)
    const sheet = new THREE.BufferGeometry(); sheet.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.drawn.add(Object.assign(new THREE.Mesh(sheet, this.veil), { name: "assessment-veil", renderOrder: 890, frustumCulled: false }));
    for (const surface of s.surfaces) {
      const g = new THREE.BufferGeometry(), positions: number[] = [];
      for (let k = 0; k < surface.positions.length; k += 3) positions.push(surface.positions[k]!, surface.positions[k + 2]!, -surface.positions[k + 1]!);
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); g.setIndex(surface.index);
      this.drawn.add(Object.assign(new THREE.Mesh(g, this.tint), { name: "assessment-zone", renderOrder: 900 }));
    }
    const behind: V3[][] = [];
    for (const [style, material] of this.lines) {
      const own = s.lines.filter(l => l.style === style).map(l => l.points);
      if (!own.length) continue;
      this.drawn.add(Object.assign(new LineSegments2(segments(own), material), { name: "assessment-" + style, renderOrder: 910, frustumCulled: false }));
      if (STYLES[style].hidden) behind.push(...own);
    }
    if (behind.length) this.drawn.add(Object.assign(new LineSegments2(segments(behind), this.hidden), { name: "assessment-hidden", renderOrder: 905, frustumCulled: false }));
    this.centre.copy(world(s.box[0])).add(world(s.box[1])).multiplyScalar(.5);
    for (const line of s.lines) if (line.style !== "floor" && line.style !== "edge") for (let k = 1; k < line.points.length; k++) {
      const a = world(line.points[k - 1]!), b = world(line.points[k]!), n = Math.max(1, Math.ceil(a.distanceTo(b) / LOOK.sample));
      for (let i = k === 1 ? 0 : 1; i <= n; i++) this.along.push(a.clone().lerp(b, i / n));
    }
    // the target's crosshair, the eyes, the labels: elements over the picture
    const cross = renderMarks(targetMark([0, 0])) as SVGGElement;
    cross.classList.add("as-room-target");
    this.marks.append(cross); this.target = { node: cross, back: this.backs.appendChild(svg("circle", { class: "as-room-back", r: 7.5 })), at: world(s.target), reach: 10 };
    for (const eye of s.eyes) {
      // (its name for a screen reader is its title element: text, set as text; no id goes into an attribute)
      const mark = renderMarks(eyeMark([0, 0], eye, LOOK.eye, { index: eye.index, title: eye.says })) as SVGGElement, reach = LOOK.eye * (eye.word === "outside" ? 2.2 : 1.25) + LOOK.eye * 1.25;
      mark.prepend(svg("circle", { class: "as-room-hit", r: Math.max(11, reach + 3) }));
      mark.setAttribute("data-finding", String(finding)); mark.setAttribute("role", "button"); mark.setAttribute("tabindex", "0");
      mark.setAttribute("aria-pressed", String(eye.picked));
      if (eye.picked) mark.classList.add("as-room-picked");
      this.eyes.push({ node: mark, back: this.backs.appendChild(svg("circle", { class: "as-room-back", r: reach + 2 })), at: world(eye.room), reach });
    }
    // the picked eye and the eyes outside last: on top where marks lie on each other
    const order = (e: typeof s.eyes[number]) => (e.picked ? 2 : 0) + (e.word === "outside" ? 1 : 0);
    for (const k of s.eyes.map((_, n) => n).sort((a, b) => order(s.eyes[a]!) - order(s.eyes[b]!))) this.marks.append(this.eyes[k]!.node);
    for (const label of s.labels) {
      const node = svg("text", { class: "as-room-label as-room-" + label.role, "text-anchor": "middle" }, label.text), leader = svg("line", { class: "as-room-leader" });
      // the measured value stands on a plate of the paper's colour: it is read first, over whatever lies behind it
      const plate = label.role === "value" ? svg("rect", { class: "as-room-plate", rx: 2.5, height: LOOK.labelHeight + 5 }) : null;
      if (plate) this.texts.append(plate);
      this.texts.append(node); this.leaders.append(leader);
      this.labels.push({ node, plate, leader, at: world(label.at), away: world(label.away), role: label.role, width: label.text.length * (label.role === "value" ? 6.5 : 6.1) + (plate ? 16 : 8) });
    }
  }
  // ---- no finding selected: the checked eyes of every seat, each by the figure's own mark of its worst word (a small
  //      disc, the ring of too close to call, the alert disc of outside), without the posture's frame
  private quiet(reply: AssessShown["reply"]) {
    for (const eye of summaryEyes(reply)) {
      const mark = renderMarks(eyeMark([0, 0], { word: eye.word ?? "inside", posture: "upright" }, LOOK.quiet, { index: eye.index, title: eye.says })) as SVGGElement, r = LOOK.quiet * (eye.word === "outside" ? 2.2 : 1.25);
      mark.prepend(svg("circle", { class: "as-room-hit", r: 9 }));
      mark.classList.add("as-room-quiet");
      mark.setAttribute("data-finding", String(eye.finding)); mark.setAttribute("role", "button"); mark.setAttribute("tabindex", "0");
      this.eyes.push({ node: mark, back: this.backs.appendChild(svg("circle", { class: "as-room-back", r: r + 2 })), at: world(eye.room), reach: r });
      this.marks.append(mark);
    }
  }
  private clear() {
    for (const o of this.drawn.children) (o as THREE.Mesh).geometry.dispose();
    this.drawn.clear();
    this.marks.replaceChildren(); this.backs.replaceChildren(); this.texts.replaceChildren(); this.leaders.replaceChildren();
    this.eyes = []; this.labels = []; this.target = null; this.along = [];
  }

  // ---- with the camera
  beforeRender(camera: THREE.Camera, _width: number, height: number) {
    if (!this.drawn.visible) return;
    // dashes in pixels: pixels per metre at the drawing (the room camera is orthographic: the same everywhere)
    const ortho = camera as THREE.OrthographicCamera, eye = camera as THREE.PerspectiveCamera;
    const perMetre = ortho.isOrthographicCamera ? height * ortho.zoom / (ortho.top - ortho.bottom)
      : height / (2 * Math.max(.2, camera.position.distanceTo(this.centre)) * Math.tan(THREE.MathUtils.degToRad(eye.fov) / 2));
    for (const m of [...this.lines.values(), this.hidden]) if (m.dashed) m.dashScale = perMetre;
    const veil = this.drawn.getObjectByName("assessment-veil");
    if (veil) {
      // across the whole view, a little way in front of the camera
      camera.updateMatrixWorld();
      const reach = ortho.isOrthographicCamera ? Math.max(ortho.right - ortho.left, ortho.top - ortho.bottom) / ortho.zoom : 4, near = (camera as THREE.OrthographicCamera).near;
      veil.position.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(near * 1.5 + .05));
      veil.quaternion.copy(camera.quaternion); veil.scale.setScalar(reach); veil.updateMatrixWorld();
    }
  }
  afterRender(camera: THREE.Camera, width: number, height: number) {
    if (this.overlay.hasAttribute("hidden")) return;
    if (this.overlay.getAttribute("width") !== String(width) || this.overlay.getAttribute("height") !== String(height)) {
      this.overlay.setAttribute("width", String(width)); this.overlay.setAttribute("height", String(height)); this.overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
      this.stampAt = null;
    }
    if (!this.stampAt) {
      // the stamp: at the foot of the drawing, beside a card that stands on the left; over the view tools where they
      // would cover it (a narrow screen)
      const own = this.host.getBoundingClientRect(), tools = this.host.closest(".rm-drawing")?.querySelector(".rw-cameras")?.getBoundingClientRect();
      const x = (this.shown?.cover.left ?? 0) + 14, wide = this.note.getComputedTextLength();
      const under = !!tools && tools.width > 0 && x + wide + 8 > tools.left - own.left && tools.top - own.top < height - 4;
      this.stampAt = [x, under ? tools.top - own.top - 9 : height - 14];
      this.note.setAttribute("x", String(Math.round(this.stampAt[0]))); this.note.setAttribute("y", String(Math.round(this.stampAt[1])));
    }
    const v = new THREE.Vector3(), place = (p: THREE.Vector3): [number, number] | null => {
      v.copy(p).project(camera);
      return v.z < -1 || v.z > 1 ? null : [Math.round((v.x + 1) * width / 2 * 10) / 10, Math.round((1 - v.y) * height / 2 * 10) / 10];
    };
    const taken: Box[] = [];
    for (const mark of [...this.eyes, ...(this.target ? [this.target] : [])]) {
      const p = place(mark.at);
      mark.node.style.display = mark.back.style.display = p ? "" : "none";
      if (!p) continue;
      mark.node.setAttribute("transform", `translate(${p[0]} ${p[1]})`);
      mark.back.setAttribute("transform", `translate(${p[0]} ${p[1]})`);
      taken.push({ x0: p[0] - mark.reach, y0: p[1] - mark.reach, x1: p[0] + mark.reach, y1: p[1] + mark.reach });
    }
    // labels: beside the point they belong to, on the side away from the geometry they describe; a label gives way to
    // the marks and to the labels already written (the value first), and of the places left takes the one that lies on
    // the fewest drawn lines
    const half = LOOK.labelHeight / 2, lines: [number, number][] = [];
    for (const point of this.along) { const p = place(point); if (p) lines.push(p); }
    for (const label of [...this.labels].sort((a, b) => Number(b.role === "value") - Number(a.role === "value"))) {
      const p = place(label.at), q = place(label.away);
      label.node.style.display = label.leader.style.display = p ? "" : "none";
      if (label.plate) label.plate.style.display = p ? "" : "none";
      if (!p) continue;
      let dx = q ? p[0] - q[0] : 0, dy = q ? p[1] - q[1] : -1;
      const n = Math.hypot(dx, dy);
      if (n < 4) { dx = 0; dy = -1; } else { dx /= n; dy /= n; }
      const at = (turn: number, far: number): [number, number] => {
        const c = Math.cos(turn), s = Math.sin(turn), x = dx * c - dy * s, y = dx * s + dy * c;
        // far enough along that direction for the text's own box to clear the point
        const reach = far + Math.min(label.width / 2 / Math.max(.2, Math.abs(x)), half / Math.max(.2, Math.abs(y)));
        return [p[0] + x * reach, p[1] + y * reach];
      };
      const box = ([x, y]: [number, number]): Box => ({ x0: x - label.width / 2, x1: x + label.width / 2, y0: y - half, y1: y + half });
      const inside = (b: Box) => b.x0 >= 4 && b.x1 <= width - 4 && b.y0 >= 4 && b.y1 <= height - 22;
      const tries: [number, number][] = [];
      for (const far of [LOOK.labelGap, LOOK.labelGap * 2.4, LOOK.labelGap * 4, LOOK.labelGap * 6]) for (const turn of [0, .5, -.5, 1, -1, 1.57, -1.57, 2.2, -2.2]) tries.push(at(turn, far));
      const crossed = (b: Box) => { let n = 0; for (const [x, y] of lines) if (x > b.x0 - 4 && x < b.x1 + 4 && y > b.y0 - 5 && y < b.y1 + 5) n++; return n; };
      let spot = tries[0]!, least = Infinity;
      for (const [rank, c] of tries.entries()) {
        const b = box(c), free = inside(b) && !taken.some(o => meet(o, b));
        // a place that meets a mark or another label only if there is no other; then the fewest lines; then the nearest
        // (the value keeps nearer to its arc than a note does to its line)
        const cost = (inside(b) ? 0 : 4000) + (free ? 0 : 1000) + crossed(b) * 3 + rank * (label.plate ? 1.5 : 1);
        if (cost < least) { least = cost; spot = c; }
      }
      taken.push(box(spot));
      label.node.setAttribute("x", String(Math.round(spot[0] * 10) / 10)); label.node.setAttribute("y", String(Math.round((spot[1] + 3.9) * 10) / 10));
      if (label.plate) { label.plate.setAttribute("x", String(Math.round((spot[0] - label.width / 2) * 10) / 10)); label.plate.setAttribute("y", String(Math.round((spot[1] - half - 2.5) * 10) / 10)); label.plate.setAttribute("width", String(label.width)); }
      // a leader where the label had to move well away from its point
      const b = box(spot), ex = Math.max(b.x0, Math.min(b.x1, p[0])), ey = Math.max(b.y0, Math.min(b.y1, p[1])), gap = Math.hypot(ex - p[0], ey - p[1]);
      label.leader.style.display = gap > LOOK.labelGap * 1.6 ? "" : "none";
      label.leader.setAttribute("x1", String(p[0])); label.leader.setAttribute("y1", String(p[1])); label.leader.setAttribute("x2", String(ex)); label.leader.setAttribute("y2", String(ey));
    }
  }
  /** Checks on a local installation: what is drawn now. */
  state() {
    return { shown: !this.overlay.hasAttribute("hidden"), finding: this.shapes ? this.shown?.selection?.index ?? null : null, summary: !!this.summary,
      eyes: this.eyes.length, labels: this.labels.map(l => l.node.textContent), objects: this.drawn.visible ? this.drawn.children.map(o => o.name).filter(n => n !== "assessment-veil") : [] };
  }
  dispose() {
    this.clear(); this.overlay.remove(); this.group.removeFromParent();
    for (const m of [...this.lines.values(), this.hidden, this.tint, this.veil]) m.dispose();
    for (const o of this.warm.children) (o as THREE.Mesh).geometry.dispose();
  }
}
