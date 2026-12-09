// The lifted view against its own build, field by field, for every edition the room library serves: each parameter (value,
// unit, range, class, the file that wins and what it replaces), each joint (type, axis, use, locked, neutral, limits), each
// port (kind, direction, count, frame, the records of its load and rating), each frame against the GLB's node (parent,
// position and turn, to the GLB's own rounding: 1e-6 m and 1e-7) and, placed from the root down, against the manifest's
// position within a micrometre.
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check, body, convert, declOf, find, read, resolve } from "../shared/components/src/index.ts";
import { matFromQuat, matMul, quatMul, translation, type Quat, type Vec3 } from "../shared/math.ts";
import type { Manifest } from "../shared/manifest.ts";
import { editions } from "../server/room-library.ts";
import { GLTF_UP } from "./assemble.ts";
import { build } from "./build.ts";
import { BALL } from "./lift.ts";
import { ROOT } from "../tools/timeline.ts";

interface Node { name: string; translation?: number[]; rotation?: number[]; children?: number[] }
/** The GLB's node tree: each node by name, with its parent's name. */
function nodes(glb: string): Map<string, Node & { parent?: string }> {
  const b = readFileSync(glb), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
  const out = new Map<string, Node & { parent?: string }>(), walk = (i: number, parent?: string) => {
    const n = json.nodes[i] as Node;
    out.set(n.name, { ...n, parent });
    for (const c of n.children ?? []) walk(c, n.name);
  };
  for (const i of json.scenes[json.scene ?? 0].nodes) walk(i);
  return out;
}
const near = (a: number[], b: number[], tol: number) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);

test("every lifted view says what its build says", async () => {
  const out = mkdtempSync(join(tmpdir(), "synergon-lift-")), problems: string[] = [];
  try {
    for (const e of editions as readonly { asset: string; version: string; paramsDir?: string; specDir?: string }[]) {
      const dir = join(ROOT, "assets", e.asset), at = `${e.asset}@${e.version}`, bad = (m: string) => problems.push(`${at} ${m}`);
      const r = await build({ asset: e.asset, paramsDir: e.paramsDir && join(dir, e.paramsDir), specDir: e.specDir && join(dir, e.specDir), outDir: join(out, at), quiet: true });
      expect(r.ok).toBe(true);
      const m = r.manifest as Manifest, lib = read([join(ROOT, "assets"), join(out, at, "lifted")]), b = body(lib, e.asset), c = find(lib, e.asset)!;
      for (const f of check(lib, e.asset).filter((x) => x.level === "error")) bad(`${f.where}: ${f.text}`);

      // parameters: the statement in force is the build's record, from the same file, replacing the same file
      for (const [k, rec] of Object.entries(m.parameters)) {
        const a = resolve(lib, e.asset, k), s = a.stmt;
        if (a.status !== "value" || !s) { bad(`${k}: ${a.status}`); continue; }
        const range = s.range === undefined ? undefined : convert(lib.words, s.range, String(s.unit), rec.unit);
        if (!s.file.endsWith(`/${rec.source}`)) bad(`${k}: in force from ${s.file}, the build took ${rec.source}`);
        if (JSON.stringify(s.value) !== JSON.stringify(rec.given) || s.unit !== rec.given_unit) bad(`${k}: ${JSON.stringify(s.value)} ${s.unit}, the build ${JSON.stringify(rec.given)} ${rec.given_unit}`);
        if (s.class !== rec.class) bad(`${k}: class ${s.class}, the build ${rec.class}`);
        if ((range === undefined) !== (rec.range === undefined) || (typeof range === "number" && Math.abs(range - rec.range!) > 1e-12)) bad(`${k}: range ${range}, the build ${rec.range}`);
        if (s.replaces !== rec.replaces) bad(`${k}: replaces ${s.replaces}, the build ${rec.replaces}`);
      }

      // joints: on their frame, with their position properties at neutral and their limits as allowed
      for (const j of m.joints) {
        const f = b.frames[j.id], jt = f?.joint;
        if (!jt) { bad(`${j.id}: no joint frame`); continue; }
        if (jt.type !== j.type || JSON.stringify(jt.axis ?? null) !== JSON.stringify(j.type === "ball" ? null : j.axis) || jt.use !== j.kind || jt.locked !== j.locked)
          bad(`${j.id}: ${JSON.stringify(jt)}, the build ${JSON.stringify({ type: j.type, axis: j.axis, kind: j.kind, locked: j.locked })}`);
        const n = [j.neutral].flat(), names = j.type === "ball" ? BALL.map((x) => `${j.id}.${x}`) : [j.id];
        if (JSON.stringify(jt.position) !== JSON.stringify(j.type === "ball" ? names : j.id)) bad(`${j.id}: position ${JSON.stringify(jt.position)}`);
        names.forEach((p, i) => {
          const a = resolve(lib, e.asset, p), lim = declOf(lib, c, p)?.allowed, want = j.type === "ball" ? [n[i]! + j.lower, n[i]! + j.upper] : [j.lower, j.upper];
          if (a.status !== "value" || a.unit !== j.unit || !near([a.value as number], [n[i]!], 1e-9)) bad(`${p}: ${a.status} ${a.value} ${a.unit}, the build ${n[i]} ${j.unit}`);
          if (!lim || !near(lim, want, 1e-9)) bad(`${p}: allowed ${lim}, the build ${want}`);
        });
      }

      // ports: one per datum with a port, its numbers from the records the build read
      const ported = m.datums.filter((d) => d.port);
      if (JSON.stringify(Object.keys(b.ports).sort()) !== JSON.stringify(ported.map((d) => d.id).sort())) bad(`ports ${Object.keys(b.ports)}, the build ${ported.map((d) => d.id)}`);
      for (const d of ported) {
        const p = b.ports[d.id], q = d.port!;
        if (!p) continue;
        if (p.kind !== q.class || p.dir !== q.dir || (p.count ?? 1) !== q.count || p.frame !== d.id) bad(`${d.id}: ${JSON.stringify(p)}, the build ${JSON.stringify(q)}`);
        for (const [field, unit] of [["load", "W"], ["rating", "A"]] as const) {
          const name = p.values[field], a = name === undefined ? undefined : resolve(lib, e.asset, name);
          const v = a?.status === "value" ? convert(lib.words, a.value as number, String(a.unit), unit) : undefined;
          if ((name === undefined) !== (q[field] === undefined) || (name !== undefined && !(typeof v === "number" && Math.abs(v - q[field]!) <= 1e-9))) bad(`${d.id} ${field}: ${name} = ${v}, the build ${q[field]}`);
        }
      }

      // frames: the GLB's node tree, node by node; then each placed from the root and set beside the manifest's position
      const tree = nodes(r.glbPath);
      if (JSON.stringify(Object.keys(b.frames).sort()) !== JSON.stringify([...tree.keys()].sort())) bad(`frames ${Object.keys(b.frames).length}, the GLB ${tree.size} nodes`);
      for (const [name, n] of tree) {
        const f = b.frames[name];
        if (!f) continue;
        const rot = n.parent ? f.rot : quatMul(GLTF_UP, f.rot as Quat);
        if (f.parent !== (n.parent ?? "origin")) bad(`${name}: parent ${f.parent}, the GLB ${n.parent}`);
        if (!near(f.pos, n.translation ?? [0, 0, 0], 5.01e-7)) bad(`${name}: pos ${f.pos}, the GLB ${n.translation}`);
        if (!near(rot, n.rotation ?? [0, 0, 0, 1], 5.01e-8)) bad(`${name}: rot ${rot}, the GLB ${n.rotation}`);
      }
      const placed = new Map<string, number[]>(), place = (id: string): number[] => {
        if (id === "origin") return translation([0, 0, 0]);
        if (!placed.has(id)) placed.set(id, matMul(place(b.frames[id]!.parent), matMul(translation(b.frames[id]!.pos as Vec3), matFromQuat(b.frames[id]!.rot as Quat))));
        return placed.get(id)!;
      };
      for (const x of [...m.components, ...m.surfaces, ...m.joints, ...m.datums]) {
        if (!b.frames[x.id]) { bad(`${x.id}: in the manifest, not a frame`); continue; }
        const w = place(x.id);
        if (Math.hypot(w[3]! - x.origin[0]!, w[7]! - x.origin[1]!, w[11]! - x.origin[2]!) > 1e-6) bad(`${x.id}: placed at ${[w[3], w[7], w[11]]}, the manifest ${x.origin}`);
      }
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
  expect(problems).toEqual([]);
}, 120_000);
