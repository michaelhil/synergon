// The cabling layer in 3D: the server's cable routes as thin tubes, one merged mesh per system, and the paths (trays,
// trunking) as translucent boxes along their segments. Unlit, so they read alike in daylight and in the lighting view, and
// casting no shadow. While the layer is on the orbit renderer draws the room's floor translucent, so what lies under the
// raised floor shows dimmed through it; assets and people cover cables as they would in the room. The materials are fixed,
// so their shaders are built once, in the background (warm).
import * as THREE from "three";
import type { RoomPoint } from "../../shared/room.ts";
import type { TrayPart } from "../../shared/scene.ts";
import { SIDE_STEP, SYSTEMS, sideways, type CablingList } from "./room-cabling.ts";

/** Visual tube radius and sides, the sideways step between systems sharing a path (metres). */
const RADIUS = .006, SIDES = 6, STEP = .016, FALLBACK = "#7a857d";
/** Room metres to the renderer's frame; a cord lying on the floor is lifted by its radius so that it is not half buried. */
const world = ([x, y, z]: RoomPoint) => new THREE.Vector3(x, z >= -1e-4 && z < RADIUS ? RADIUS : z, -y);

function solid(color: THREE.ColorRepresentation, o: Partial<THREE.MeshBasicMaterialParameters> = {}) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, ...o });
}
/** Tubes along every segment of the routes, as one indexed geometry (no normals: the material is unlit). */
function tubes(routes: RoomPoint[][]): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = [], up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3(), v = new THREE.Vector3(), d = new THREE.Vector3();
  for (const route of routes) for (let i = 1; i < route.length; i++) {
    const a = world(route[i - 1]!), b = world(route[i]!);
    d.subVectors(b, a); const l = d.length();
    if (l < 1e-5) continue;
    d.divideScalar(l);
    u.crossVectors(d, Math.abs(d.y) > .9 ? side : up).normalize(); v.crossVectors(d, u);
    // a little past each end, so that a corner is closed
    a.addScaledVector(d, -RADIUS * .7); b.addScaledVector(d, RADIUS * .7);
    const base = pos.length / 3;
    for (const end of [a, b]) for (let k = 0; k < SIDES; k++) {
      const t = k / SIDES * Math.PI * 2, c = Math.cos(t) * RADIUS, s = Math.sin(t) * RADIUS;
      pos.push(end.x + u.x * c + v.x * s, end.y + u.y * c + v.y * s, end.z + u.z * c + v.z * s);
    }
    for (let k = 0; k < SIDES; k++) {
      const k2 = (k + 1) % SIDES;
      index.push(base + k, base + SIDES + k, base + k2, base + k2, base + SIDES + k, base + SIDES + k2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  return g;
}
/** A box per path segment: as wide (across, level) and as high as the section, centred on the path's line. Its faces and
 *  its edges. */
function boxes(paths: readonly { points: RoomPoint[]; section: [number, number] }[]): { faces: THREE.BufferGeometry; edges: THREE.BufferGeometry } {
  const pos: number[] = [], index: number[] = [], edge: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), across = new THREE.Vector3(), high = new THREE.Vector3();
  const corner = (o: THREE.Vector3, sa: number, sh: number) => o.clone().addScaledVector(across, sa).addScaledVector(high, sh);
  for (const p of paths) for (let i = 1; i < p.points.length; i++) {
    const a = world(p.points[i - 1]!), b = world(p.points[i]!);
    d.subVectors(b, a); if (d.length() < 1e-5) continue;
    d.normalize();
    if (Math.abs(d.y) > .9) { across.set(1, 0, 0); high.crossVectors(across, d).normalize(); }
    else { across.crossVectors(d, up).normalize(); high.crossVectors(across, d).normalize(); }
    const w = p.section[0] / 2, h = p.section[1] / 2, base = pos.length / 3;
    const c = [corner(a, -w, -h), corner(a, w, -h), corner(a, w, h), corner(a, -w, h), corner(b, -w, -h), corner(b, w, -h), corner(b, w, h), corner(b, -w, h)];
    for (const q of c) pos.push(q.x, q.y, q.z);
    for (const [q0, q1, q2, q3] of [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]])
      index.push(base + q0!, base + q1!, base + q2!, base + q0!, base + q2!, base + q3!);
    for (const [e0, e1] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]])
      edge.push(c[e0!]!.x, c[e0!]!.y, c[e0!]!.z, c[e1!]!.x, c[e1!]!.y, c[e1!]!.z);
  }
  const faces = new THREE.BufferGeometry();
  faces.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); faces.setIndex(index);
  const edges = new THREE.BufferGeometry(); edges.setAttribute("position", new THREE.Float32BufferAttribute(edge, 3));
  return { faces, edges };
}

export class CablingMeshes {
  /** In the room's scene; shown by the renderer while the layer is on (and no single asset is focused). */
  readonly group = new THREE.Group();
  /** One degenerate mesh per material: made visible only while its shaders are built (warm), never drawn otherwise. */
  readonly warm = new THREE.Group();
  private readonly drawn = new THREE.Group();
  private readonly cable = new Map<string, THREE.MeshBasicMaterial>();
  private readonly path: { faces: THREE.MeshBasicMaterial; edges: THREE.LineBasicMaterial };
  private data: CablingList | null = null;
  private coloured = false;

  /** `colour(system)`: the CSS colour of a system (room-view.css --rv-cable-*, "" while the style sheet has not applied),
   *  `pathColour()` the trays'. Read again at every drawing: the page's style sheet may arrive after the 3D view starts. */
  constructor(private readonly colour: (system: string) => string, private readonly pathColour: () => string) {
    for (const system of [...SYSTEMS, "other"]) {
      const c = new THREE.Color(colour(system) || FALLBACK);
      this.cable.set(system, solid(c));
    }
    this.path = {
      faces: solid(pathColour() || FALLBACK, { transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide }),
      edges: new THREE.LineBasicMaterial({ color: pathColour() || FALLBACK, transparent: true, opacity: .6, toneMapped: false, fog: false }),
    };
    this.group.name = "cabling";
    this.group.add(this.drawn, this.warm);
    this.warm.visible = false;
    const dot = new THREE.BufferGeometry();
    dot.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 0, -1, 0, 0, -1, 0], 3));
    for (const m of [...this.cable.values(), this.path.faces])
      this.warm.add(Object.assign(new THREE.Mesh(dot, m), { frustumCulled: false }));
    for (const m of [this.path.edges]) this.warm.add(Object.assign(new THREE.LineSegments(dot, m), { frustumCulled: false }));
  }
  /** The drawing for a new layer.list reply (the same reply: nothing to do). */
  build(data: CablingList | null) {
    // the colours, once the style sheet gives them (changing a colour builds no new shader)
    if (!this.coloured) {
      for (const [system, m] of this.cable) { const c = this.colour(system); if (c) m.color.set(c); }
      const c = this.pathColour();
      if (c) { this.path.faces.color.set(c); this.path.edges.color.set(c); this.coloured = true; }
    }
    if (data === this.data) return;
    this.data = data;
    this.clear();
    if (!data) return;
    if (data.trays.length) {
      const { faces, edges } = boxes(data.trays);
      this.drawn.add(new THREE.Mesh(faces, this.path.faces), new THREE.LineSegments(edges, this.path.edges));
    }
    const systems = new Set(data.connections.map(c => c.system));
    for (const system of systems) {
      const m = this.cable.get(system) ?? this.cable.get("other")!;
      const routes = data.connections.filter(c => c.system === system).map(c => sideways(c.route, (SIDE_STEP[system] ?? 0) * STEP));
      const mesh = new THREE.Mesh(tubes(routes), m);
      mesh.name = "cables-" + system;
      this.drawn.add(mesh);
    }
  }
  /** Wall trunking as part of the building's look, shown while the layer is off: plain solid white channels, one mesh per
   *  scene (no labels, nothing pickable). Rebuilt only when the trunking runs change. */
  readonly trunking = new THREE.Group();
  private trunkKey = "";
  private readonly trunkMaterials = { faces: solid("#f4f4f2", { side: THREE.DoubleSide }), edges: new THREE.LineBasicMaterial({ color: "#b9b9b5", toneMapped: false, fog: false }) };
  buildTrunking(trays: Record<string, TrayPart> | undefined) {
    const runs = Object.values(trays ?? {}).filter(t => t.way === "trunking"), key = JSON.stringify(runs.map(t => [t.points, t.section]));
    if (key === this.trunkKey) return;
    this.trunkKey = key;
    for (const o of this.trunking.children) (o as THREE.Mesh).geometry.dispose();
    this.trunking.clear();
    if (!runs.length) return;
    const { faces, edges } = boxes(runs);
    this.trunking.add(new THREE.Mesh(faces, this.trunkMaterials.faces), new THREE.LineSegments(edges, this.trunkMaterials.edges));
  }
  /** How many cable meshes and tray boxes are drawn (checks). */
  counts() { return { meshes: this.drawn.children.filter(o => o.name.startsWith("cables-")).map(o => o.name.slice(7)), trays: this.data?.trays.length ?? 0 }; }
  private clear() {
    const geometries = new Set<THREE.BufferGeometry>();
    for (const o of this.drawn.children) geometries.add((o as THREE.Mesh).geometry);
    for (const g of geometries) g.dispose();
    this.drawn.clear();
  }
  dispose() {
    this.clear(); this.buildTrunking(undefined);
    for (const m of this.cable.values()) m.dispose();
    for (const m of Object.values(this.path)) m.dispose();
    for (const m of Object.values(this.trunkMaterials)) m.dispose();
    (this.warm.children[0] as THREE.Mesh | undefined)?.geometry.dispose();
  }
}
