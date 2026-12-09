// Assembler: declarative spec + resolved parameters + per-group component functions
//   -> node tree (components, joint frames, datums, surfaces) ready for the GLB writer, plus the
//      facts the manifest needs. The frame tree is built from the spec alone, so it exists even
//      when a group's source is absent or not requested.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Vec3, type Quat, type Mat4, identity, matMul, translation, matFromQuat, quatFromRpy, quatMul, rotationRpy, xformDir, xformPoint, norm } from "../shared/math.ts";
import { jointTransform, trsFromPose, type JointValue } from "../shared/pose.ts";
import type { ManifestComponent, ManifestJoint, ManifestDatum, Box, ParamClass } from "../shared/manifest.ts";
import { kit, type Kit, type Lamp, type Part, type Mesh, assertMesh, mergeParts, triangleCount } from "./kit.ts";
import { evalExpr } from "./expr.ts";
import { ParamTable } from "./params.ts";
import { PALETTE, type Material } from "./materials.ts";
import { screenTextures } from "./textures.ts";
import type { OutNode } from "./glb.ts";

// The side marker _L / _R may sit before a trailing index or word (C_pod_button_L_1, J_joy_L_roll).
export const NAME_PATTERN = /^(C|J|D|S)_[a-z0-9]+(_([a-z0-9]+|[LR]))*$/;

export interface NodeSpec { parent?: string; group?: string; label?: string; pos?: (string | number)[]; rpy?: (string | number)[]; joints?: string[]; assembly?: boolean; tags?: string[]; profile?: ProfileSpec; surface?: SurfaceSpec; port?: PortSpec }
/** On a D_ node: a connection point of the product (layer data). `class` is <system>.<connector> (power.c14, data.rj45),
 *  `dir` in | out | both, `wiring` the cables it takes (cord, the default; fixed; both), `count` identical sockets on the datum
 *  (a positive integer, default 1). `load` (W) and `rating` (A) name parameter keys, so their values carry class and evidence. */
export interface PortSpec { class: string; dir: "in" | "out" | "both"; wiring?: "cord" | "fixed" | "both"; count?: number; load?: string; rating?: string }
export const PORT_CLASS = /^[a-z]+\.[a-z0-9-]+$/;
const PORT_FIELDS = ["class", "dir", "wiring", "count", "load", "rating"];
/** Every problem of a port table, as messages (empty when it is valid). */
export function portProblems(port: unknown): string[] {
  if (!port || typeof port !== "object" || Array.isArray(port)) return ["must be a table { class, dir, wiring?, count?, load?, rating? }"];
  const p = port as Record<string, unknown>, errs: string[] = [];
  const unknown = Object.keys(p).filter((k) => !PORT_FIELDS.includes(k));
  if (unknown.length) errs.push(`unknown field(s) ${unknown.join(", ")}`);
  if (typeof p.class !== "string" || !PORT_CLASS.test(p.class)) errs.push(`class '${p.class}' must match ${PORT_CLASS.source} (<system>.<connector>)`);
  if (!["in", "out", "both"].includes(p.dir as string)) errs.push(`dir '${p.dir}' is not one of in | out | both`);
  if (p.wiring !== undefined && !["cord", "fixed", "both"].includes(p.wiring as string)) errs.push(`wiring '${p.wiring}' is not one of cord | fixed | both`);
  if (p.count !== undefined && !(typeof p.count === "number" && Number.isInteger(p.count) && p.count > 0)) errs.push(`count '${p.count}' must be a positive integer`);
  for (const k of ["load", "rating"]) if (p[k] !== undefined && (typeof p[k] !== "string" || !p[k])) errs.push(`${k} must name a parameter key`);
  return errs;
}
/** On a D_ node: how far component `of` stands out along the datum's z (toward whatever the datum faces) at each x, every
 *  `step` metres along the datum's x over the component's whole length, counting only the part between the parameter list
 *  `band` [from, to] along the datum's y: a contact surface's profile [x, height, y from, y to], the y range being where the
 *  component stands within `edge` of that height. */
export interface SurfaceSpec { of: string; step: string; band: string; edge: string }
/** On a D_ node: the radius of component `of` about the datum's z axis, sampled along it (t from the datum's origin) over the
 *  parameter list `span` [from, to] every `step` metres; `hold` names a parameter list [from, to] copied beside it, `bins` a
 *  parameter with the number of directions round the axis in which the radius is written too (`section`). */
export interface ProfileSpec { of: string; span: string; step: string; hold?: string; bins?: string }
export interface JointSpec {
  type: "revolute" | "prismatic" | "ball"; axis?: number[]; pos?: (string | number)[]; rpy?: (string | number)[];
  lower: string | number; upper: string | number; neutral: string | number | (string | number)[];
  kind: "adjustment" | "control"; evidence: "seen" | "inferred" | "assumed"; locked: boolean; signal?: string;
}
/** `layer`: the information layer the product belongs to ("cabling"), copied to the manifest. `materials`: materials of this asset only, added to the shared palette (colour as "#rrggbb"; `screen` names a built-in picture of generator/textures.ts and makes the material a lit screen). `stage`: the fixed frame of the
 *  orthographic views. `budget`: limits for this asset where they differ from the toolkit's defaults. `clearance`: run the clearance sweep at the joint
 *  limits as part of the check, with this smallest gap (tools/clearance.ts). All are optional. */
export interface Spec { asset: string; title: string; frame?: string; layer?: string; groups: string[]; nodes: Record<string, NodeSpec>; joints: Record<string, JointSpec>; motion: Record<string, string[]>; symmetry?: { single?: string[]; free?: string[] };
  materials?: Record<string, { color: string; metallic?: number; roughness?: number; note?: string; texture?: string; tile?: number; gain?: number; emissive?: string; screen?: string }>; stage?: Box; budget?: { triangles?: number; primitives?: number; bytes?: number }; clearance?: { min: number; watch?: [string, string][] } }

/** The shared palette plus the spec's own materials (a spec may not redefine a shared one). */
export function paletteOf(spec: Spec): Record<string, Material> {
  const out: Record<string, Material> = { ...PALETTE };
  for (const [name, m] of Object.entries(spec.materials ?? {})) {
    if (PALETTE[name]) throw new Error(`spec material '${name}' has the name of a shared material`);
    if (!/^#[0-9a-fA-F]{6}$/.test(m.color ?? "")) throw new Error(`spec material '${name}': color must be "#rrggbb"`);
    if (m.emissive !== undefined && !/^#[0-9a-fA-F]{6}$/.test(m.emissive)) throw new Error(`spec material '${name}': emissive must be "#rrggbb"`);
    // `screen`: the material is a lit screen showing a built-in picture (as the shared screen_* materials do), for this asset only
    if (m.screen !== undefined && !Object.hasOwn(screenTextures(), m.screen)) throw new Error(`spec material '${name}': screen '${m.screen}' is not a built-in picture (generator/textures.ts has: ${Object.keys(screenTextures()).join(", ")})`);
    out[name] = { color: [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16) / 255) as [number, number, number],
      ...(m.emissive ? { emissive: [1, 3, 5].map((i) => parseInt(m.emissive!.slice(i, i + 2), 16) / 255) as [number, number, number] } : {}), metallic: m.metallic ?? 0, roughness: m.roughness ?? 0.6, note: m.note ?? "",
      ...(m.texture ? { texture: { file: m.texture, tile: m.tile ?? 0.25, gain: m.gain ?? 1 } } : {}), ...(m.screen ? { emissiveTexture: m.screen } : {}) };
  }
  return out;
}

/** What a component function receives. */
export interface Ctx {
  /** Component id, e.g. "C_pod_shell_L". */
  id: string;
  /** "L", "R" or null, from the id. */
  side: "L" | "R" | null;
  /** +1 for L (and unsided), -1 for R: multiply a left-side Y by this. */
  sy: number;
  /** A numeric parameter in SI units (metres, radians). */
  p: (key: string) => number;
  /** A list parameter (profile, outline, corner points) in SI units. */
  arr: (key: string) => any;
  kit: Kit;
}
export type ComponentFn = (c: Ctx) => Part | Lamp | (Part | Lamp)[];
export interface GroupModule { components: Record<string, ComponentFn>; omitted?: Record<string, string> }

export function loadSpec(dir: string): Spec {
  const spec = Bun.TOML.parse(readFileSync(join(dir, "rig.toml"), "utf8")) as unknown as Spec;
  const errs: string[] = [];
  spec.nodes ??= {}; spec.joints ??= {}; spec.motion ??= {};
  const roots = Object.entries(spec.nodes).filter(([, n]) => !n.parent).map(([id]) => id);
  if (roots.length !== 1) errs.push(`exactly one root node expected, found ${roots.length}: ${roots.join(", ")}`);
  const usedJoints = new Map<string, string>();
  for (const [id, n] of Object.entries(spec.nodes)) {
    if (!NAME_PATTERN.test(id) || id.startsWith("J_")) errs.push(`node '${id}': name must match ${NAME_PATTERN} and start with C_, D_ or S_`);
    if (n.parent && !spec.nodes[n.parent]) errs.push(`node '${id}': parent '${n.parent}' is not a node`);
    if (id.startsWith("C_") && n.parent && !spec.groups.includes(n.group ?? "")) errs.push(`node '${id}': group '${n.group}' is not one of ${spec.groups.join(", ")}`);
    for (const k of ["pos", "rpy"] as const) if (n[k] && n[k]!.length !== 3) errs.push(`node '${id}': ${k} needs 3 entries`);
    for (const j of n.joints ?? []) {
      if (!spec.joints[j]) errs.push(`node '${id}': joint '${j}' is not defined under [joints]`);
      if (usedJoints.has(j)) errs.push(`joint '${j}' is used by both '${usedJoints.get(j)}' and '${id}'`);
      usedJoints.set(j, id);
    }
    for (let p = n.parent, i = 0; p; p = spec.nodes[p]?.parent) if (++i > 100) { errs.push(`node '${id}': parent chain loops`); break; }
    if (n.profile && (!id.startsWith("D_") || !spec.nodes[n.profile.of]?.group || !n.profile.span || !n.profile.step)) errs.push(`node '${id}': a profile belongs on a D_ node and needs 'of' (a component), 'span' and 'step'`);
    if (n.port !== undefined) {
      if (!id.startsWith("D_")) errs.push(`node '${id}': a port belongs on a D_ node`);
      for (const m of portProblems(n.port)) errs.push(`node '${id}': port ${m}`);
    }
    if (n.surface && (!id.startsWith("D_") || !spec.nodes[n.surface.of]?.group || !n.surface.step || !n.surface.band || !n.surface.edge)) errs.push(`node '${id}': a surface belongs on a D_ node and needs 'of' (a component), 'step', 'band' and 'edge'`);
  }
  if (spec.layer !== undefined && (typeof spec.layer !== "string" || !/^[a-z][a-z0-9-]*$/.test(spec.layer))) errs.push(`layer '${spec.layer}' must be a lower-case word`);
  for (const [id, j] of Object.entries(spec.joints)) {
    if (!NAME_PATTERN.test(id) || !id.startsWith("J_")) errs.push(`joint '${id}': name must start with J_ and match ${NAME_PATTERN}`);
    if (!usedJoints.has(id)) errs.push(`joint '${id}' is not used by any node`);
    if (!["revolute", "prismatic", "ball"].includes(j.type)) errs.push(`joint '${id}': type '${j.type}'`);
    if (j.type !== "ball" && (!Array.isArray(j.axis) || j.axis.length !== 3)) errs.push(`joint '${id}': axis needs 3 numbers`);
    if (!["adjustment", "control"].includes(j.kind)) errs.push(`joint '${id}': kind '${j.kind}'`);
    if (!["seen", "inferred", "assumed"].includes(j.evidence)) errs.push(`joint '${id}': evidence '${j.evidence}'`);
    if (typeof j.locked !== "boolean") errs.push(`joint '${id}': locked must be true or false`);
    if (j.kind === "control" && !j.signal) errs.push(`joint '${id}': control joints need a signal name`);
    if (!spec.motion[id]) errs.push(`joint '${id}': no entry in the [motion] table`);
  }
  for (const id of Object.keys(spec.motion)) if (!spec.joints[id]) errs.push(`[motion] lists '${id}', which is not a joint`);
  if (errs.length) throw new Error(`spec invalid (${errs.length}):\n  ` + errs.join("\n  "));
  return spec;
}

export type BuiltComponent = ManifestComponent;
export type BuiltJoint = ManifestJoint;
/** glTF is Y-up: the root node is turned once, by this. x_gltf = x, y_gltf = z, z_gltf = -y. */
export const GLTF_UP: Quat = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];

export interface Assembly {
  root: OutNode;
  components: BuiltComponent[];
  surfaces: BuiltComponent[];
  joints: BuiltJoint[];
  datums: ManifestDatum[];
  omitted: { id: string; reason: string }[];
  missing: string[];
  notBuilt: string[];
  errors: string[];
  bbox: Box;
}

const r6 = (v: number) => { const x = Math.round(v * 1e6) / 1e6; return x === 0 ? 0 : x; };
const r7 = (v: number) => { const x = Math.round(v * 1e7) / 1e7; return x === 0 ? 0 : x; };

export async function assemble(spec: Spec, params: ParamTable, opts: { srcDir: string; only?: string[]; palette?: Record<string, Material> }): Promise<Assembly> {
  const PALETTE = opts.palette ?? paletteOf(spec);
  const errors: string[] = [], omitted: Assembly["omitted"] = [], missing: string[] = [], notBuilt: string[] = [];
  const built = opts.only?.length ? spec.groups.filter((g) => opts.only!.includes(g)) : spec.groups;
  for (const g of opts.only ?? []) if (!spec.groups.includes(g)) throw new Error(`--only: '${g}' is not a group (${spec.groups.join(", ")})`);

  // group modules (only the requested ones are imported, so a half-edited file elsewhere cannot break this build)
  const modules: Record<string, GroupModule> = {};
  for (const g of built) {
    try {
      const mod = await import(pathToFileURL(join(opts.srcDir, g + ".ts")).href);
      if (!mod.components || typeof mod.components !== "object") throw new Error("the module must export `components`");
      modules[g] = mod as GroupModule;
    } catch (e: any) { errors.push(`${g}.ts: cannot load: ${e.message}`); }
  }

  const ev = (e: string | number | undefined, reader: string, what: string) => (e === undefined ? 0 : evalExpr(e, (k) => params.get(k, reader).value, `${reader} ${what}`));
  const ev3 = (e: (string | number)[] | undefined, reader: string, what: string): Vec3 => [ev(e?.[0], reader, what), ev(e?.[1], reader, what), ev(e?.[2], reader, what)];

  // a port's numbers through the parameters (so their use and class are recorded): load in W, rating in A
  const amount = (key: string, unit: string, reader: string, what: string) => {
    const r = params.get(key, reader);
    if (typeof r.value !== "number" || r.unit !== unit || !(r.value >= 0)) throw new Error(`port ${what}: parameter '${key}' must be one non-negative number in ${unit}`);
    return r.value;
  };
  const portOf = (p: PortSpec, reader: string): NonNullable<ManifestDatum["port"]> => ({
    class: p.class, dir: p.dir, wiring: p.wiring ?? "cord", count: p.count ?? 1,
    ...(p.load !== undefined ? { load: amount(p.load, "W", reader, "load") } : {}),
    ...(p.rating !== undefined ? { rating: amount(p.rating, "A", reader, "rating") } : {}),
  });
  const out = new Map<string, OutNode>(), world = new Map<string, Mat4>();
  const components: BuiltComponent[] = [], surfaces: BuiltComponent[] = [], joints: BuiltJoint[] = [], datums: Assembly["datums"] = [];
  const total = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const originOf = (m: Mat4) => [r6(m[3]), r6(m[7]), r6(m[11])];
  // the component that "owns" a node for parameter bookkeeping: a surface counts toward its parent component
  const ownerOf = (id: string) => (id.startsWith("S_") ? spec.nodes[id].parent! : id);

  for (const [id, n] of Object.entries(spec.nodes)) {
    try {
      const reader = ownerOf(id);
      let parentOut = n.parent ? out.get(n.parent) : undefined, parentWorld = n.parent ? world.get(n.parent)! : identity();
      if (n.parent && !parentOut) throw new Error(`parent '${n.parent}' must be listed before '${id}' in the spec`);
      let chainParent = n.parent ?? "";
      for (const jid of n.joints ?? []) {
        const j = spec.joints[jid];
        const pos = ev3(j.pos, reader, `joint ${jid} pos`), rpy = ev3(j.rpy, reader, `joint ${jid} rpy`);
        const lower = ev(j.lower, reader, `joint ${jid} lower`), upper = ev(j.upper, reader, `joint ${jid} upper`);
        const axis = j.type === "ball" ? null : norm(j.axis as Vec3);
        let neutral: JointValue;
        if (j.type === "ball") neutral = (Array.isArray(j.neutral) ? j.neutral : [0, 0, 0]).map((e) => r6(ev(e, reader, `joint ${jid} neutral`)));
        else {
          neutral = r6(ev(j.neutral as string | number, reader, `joint ${jid} neutral`));
          if (neutral < lower - 1e-9 || neutral > upper + 1e-9) throw new Error(`joint ${jid}: neutral ${neutral} is outside [${lower}, ${upper}]`);
        }
        // the one shared definition: node transform = mount · motion(value), stored at value = neutral
        const { t, q } = jointTransform(trsFromPose(pos, rpy), { type: j.type, axis }, neutral);
        if (!(lower <= upper)) throw new Error(`joint ${jid}: lower ${lower} > upper ${upper}`);
        const node: OutNode = {
          name: jid, translation: t, rotation: q, children: [],
          extras: { id: jid, kind: "joint", joint: { type: j.type, axis: axis ? axis.map(r6) : null, lower: r6(lower), upper: r6(upper), neutral, unit: j.type === "prismatic" ? "m" : "rad", kind: j.kind, evidence: j.evidence, locked: j.locked, signal: j.signal ?? null } },
        };
        (parentOut ? parentOut.children : []).push(node);
        parentWorld = matMul(parentWorld, matMul(translation(t), matFromQuat(q)));
        joints.push({ id: jid, node: jid, parent: chainParent, child: id, type: j.type, axis: axis ? axis.map(r6) : null, lower: r6(lower), upper: r6(upper), neutral, unit: j.type === "prismatic" ? "m" : "rad", kind: j.kind, evidence: j.evidence, locked: j.locked, signal: j.signal ?? null, rest: { t: t.map(r6), q: q.map(r7) }, origin: originOf(parentWorld) });
        parentOut = node; chainParent = jid;
      }
      const pos = ev3(n.pos, reader, "pos"), rpy = ev3(n.rpy, reader, "rpy");
      const node: OutNode = { name: id, translation: pos, rotation: quatFromRpy(rpy), children: [], extras: {} };
      const W = matMul(parentWorld, matMul(translation(pos), rotationRpy(rpy)));
      out.set(id, node); world.set(id, W);
      if (parentOut) parentOut.children.push(node);

      if (id.startsWith("D_")) {
        node.extras = { id, kind: "datum", label: n.label ?? id };
        datums.push({ id, parent: n.parent ?? "", label: n.label ?? id, origin: originOf(W), x_axis: xformDir(W, [1, 0, 0]).map(r6), z_axis: xformDir(W, [0, 0, 1]).map(r6), ...(n.port ? { port: portOf(n.port, id) } : {}) });
        continue;
      }
      const isSurface = id.startsWith("S_");
      const group = n.group ?? (isSurface ? spec.nodes[n.parent!].group : undefined) ?? null;
      let parts: Part[] = [];
      if (!n.assembly && group) {
        if (!built.includes(group)) notBuilt.push(id);
        else if (modules[group]) {
          const fn = modules[group].components[id], why = modules[group].omitted?.[id];
          if (fn) {
            const side = /_L(_|$)/.test(id) ? "L" : /_R(_|$)/.test(id) ? "R" : null;
            const ctx: Ctx = { id, side, sy: side === "R" ? -1 : 1, p: (k) => params.num(k, reader), arr: (k) => params.arr(k, reader), kit };
            const res = fn(ctx), items = (Array.isArray(res) ? res : [res]).filter(Boolean) as (Part | Lamp)[];
            const lamps = items.filter((x): x is Lamp => "lamp" in x).map(({ lamp }) => JSON.parse(JSON.stringify(lamp, (_, v) => typeof v === "number" ? r6(v) : v)));
            if (lamps.length) node.lamps = lamps;
            parts = mergeParts(items.filter((x): x is Part => !("lamp" in x)));
            if (!parts.length) throw new Error("the component function returned no parts");
            for (const p of parts) {
              if (!PALETTE[p.material]) throw new Error(`unknown material '${p.material}'. Palette: ${Object.keys(PALETTE).join(", ")}`);
              assertMesh(p.mesh, `[${p.material}]`);
            }
            if (isSurface && parts.some((p) => !p.mesh.uvs)) throw new Error("surface meshes need 0–1 UVs (use kit.sheet or kit.arcSheet)");
            node.parts = parts;
          } else if (why) omitted.push({ id, reason: why });
          else missing.push(id);
        }
      }
      // bookkeeping
      let bbox: BuiltComponent["bbox"] = null, tris = 0;
      if (parts.length) {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (const p of parts) {
          tris += triangleCount(p.mesh);
          for (let i = 0; i < p.mesh.positions.length; i += 3) {
            const w = xformPoint(W, [p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]]);
            for (let k = 0; k < 3; k++) { if (w[k] < min[k]) min[k] = w[k]; if (w[k] > max[k]) max[k] = w[k]; }
          }
        }
        for (let k = 0; k < 3; k++) { total.min[k] = Math.min(total.min[k], min[k]); total.max[k] = Math.max(total.max[k], max[k]); }
        bbox = { min: min.map(r6), max: max.map(r6) };
      }
      const rec: BuiltComponent = {
        id, kind: isSurface ? "surface" : "component", group, parent: n.parent ?? null, label: n.label ?? id, tags: n.tags ?? [], assembly: !!n.assembly,
        class: null, class_counts: {}, params: [], triangles: tris, primitives: parts.length, materials: parts.map((p) => p.material), bbox, origin: originOf(W),
      };
      (isSurface ? surfaces : components).push(rec);
    } catch (e: any) { errors.push(`${id}: ${e.message}`); }
  }

  // radial profiles (after all nodes, so every component's mesh is there): the component's mesh in the datum's frame, cut by
  // planes across the datum's z axis; the profile is the largest distance from the axis on each cut, metres
  for (const [id, n] of Object.entries(spec.nodes)) {
    if (!n.profile && !n.surface) continue;
    try {
      const of = (n.profile ?? n.surface)!.of, rec = datums.find((d) => d.id === id)!, comp = out.get(of), Wd = world.get(id)!, Wc = world.get(of)!;
      if (!comp?.parts?.length) { if (built.includes(spec.nodes[of].group!)) throw new Error(`'${of}' has no mesh`); continue; }
      // datum frame <- component frame: rigid, so the inverse is the transpose of the rotation
      const R = [Wd[0], Wd[1], Wd[2], Wd[4], Wd[5], Wd[6], Wd[8], Wd[9], Wd[10]], T = [Wd[3], Wd[7], Wd[11]];
      const toD = (p: Vec3): Vec3 => { const w = xformPoint(Wc, p), d = [w[0] - T[0], w[1] - T[1], w[2] - T[2]]; return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]]; };
      const tris: Vec3[][] = [];
      for (const part of comp.parts) { const P = part.mesh.positions, I = part.mesh.indices; for (let i = 0; i < I.length; i += 3) tris.push([0, 1, 2].map((k) => toD([P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]]))); }
      /** the points where the triangles' edges cross the plane coordinate[axis] = t, two per crossed triangle */
      const cut = (axis: number, t: number) => { const segs: Vec3[][] = [];
        for (const tr of tris) { const pts: Vec3[] = [];
          for (let e = 0; e < 3; e++) { const a = tr[e], b = tr[(e + 1) % 3]; if ((a[axis] - t) * (b[axis] - t) > 0 || a[axis] === b[axis]) continue; const f = (t - a[axis]) / (b[axis] - a[axis]); pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]); }
          if (pts.length >= 2) segs.push([pts[0], pts[1]]); }
        return segs; };
      if (n.profile) {
        const pr = n.profile, span = params.arr(pr.span, id) as number[], step = params.num(pr.step, id);
        if (!(span.length === 2 && span[0] < span[1] && step > 0)) throw new Error(`profile: ${pr.span} must be [from, to] with from < to and ${pr.step} > 0`);
        const profile: number[][] = [], section: number[][] = [], bins = pr.bins ? params.num(pr.bins, id) : 0;
        if (pr.bins && !(Number.isInteger(bins) && bins >= 8)) throw new Error(`profile: ${pr.bins} must be a whole number, at least 8`);
        for (let k = 0, t = span[0]; t <= span[1] + 1e-9; k++, t = span[0] + k * step) {
          const segs = cut(2, t); let r = 0; for (const sg of segs) for (const q of sg) r = Math.max(r, Math.hypot(q[0], q[1])); profile.push([r6(t), r6(r)]);
          // by direction: where the ray from the axis leaves the outline (0: the axis is outside the component at this height)
          section.push(Array.from({ length: bins }, (_, i) => { const a = 2 * Math.PI * i / bins, c = Math.cos(a), s = Math.sin(a); let out = 0;
            for (const [p, q] of segs) { const sp = c * p[1] - s * p[0], sq = c * q[1] - s * q[0]; if (sp * sq > 0 || sp === sq) continue; const f = sp / (sp - sq); out = Math.max(out, c * (p[0] + (q[0] - p[0]) * f) + s * (p[1] + (q[1] - p[1]) * f)); }
            return r6(out); }));
        }
        rec.profile = profile; if (bins) rec.section = section;
        if (pr.hold) rec.hold = (params.arr(pr.hold, id) as number[]).map(r6);
      }
      if (n.surface) {
        const sf = n.surface, band = params.arr(sf.band, id) as number[], step = params.num(sf.step, id), edge = params.num(sf.edge, id);
        if (!(band.length === 2 && band[0] < band[1] && step > 0)) throw new Error(`surface: ${sf.band} must be [from, to] with from < to and ${sf.step} > 0`);
        let x0 = Infinity, x1 = -Infinity; for (const tr of tris) for (const q of tr) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }
        const surface: number[][] = [];
        for (let k = Math.ceil(x0 / step); k * step <= x1 + 1e-9; k++) {
          const t = k * step, pts: number[][] = [];
          for (const [a, b] of cut(0, t)) {                      // the cut segment clipped to the band along y (its ends, and points every edge between)
            const ys = [a[1], b[1]], lo = Math.max(band[0], Math.min(...ys)), hi = Math.min(band[1], Math.max(...ys)); if (lo > hi) continue;
            const zAt = (y: number) => (b[1] === a[1] ? Math.max(a[2], b[2]) : a[2] + (b[2] - a[2]) * (y - a[1]) / (b[1] - a[1]));
            const n = Math.max(1, Math.ceil((hi - lo) / edge)); for (let i = 0; i <= n; i++) { const y = lo + (hi - lo) * i / n; pts.push([y, zAt(y)]); }
          }
          if (!pts.length) continue;
          const h = Math.max(...pts.map((q) => q[1])), near = pts.filter((q) => q[1] >= h - edge).map((q) => q[0]);
          surface.push([r6(t), r6(h), r6(Math.min(...near)), r6(Math.max(...near))]);
        }
        rec.surface = surface; rec.band = band.map(r6); rec.edge = r6(edge);
      }
    } catch (e: any) { errors.push(`${id}: ${e.message}`); }
  }

  // parameter provenance per component (after all nodes: surfaces add to their parent's readers)
  for (const rec of [...components, ...surfaces]) {
    const keys = [...(params.usage.get(ownerOf(rec.id)) ?? [])].sort();
    rec.params = keys; rec.class_counts = params.classCounts(keys); rec.class = params.weakestClass(keys) as ParamClass | null;
    const node = out.get(rec.id);
    if (node) node.extras = { id: rec.id, kind: rec.kind, group: rec.group, class: rec.class, label: rec.label, ...(rec.assembly ? { assembly: true } : {}), ...(node.lamps ? { lamps: node.lamps } : {}) };
  }
  const rootId = Object.keys(spec.nodes).find((id) => !spec.nodes[id].parent)!;
  const root = out.get(rootId)!;
  root.rotation = quatMul(GLTF_UP, root.rotation);
  return { root, components, surfaces, joints, datums, omitted, missing, notBuilt, errors, bbox: { min: total.min.map(r6), max: total.max.map(r6) } };
}

export type { Mesh, Part };
