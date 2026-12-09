// The lifted view against its own build, field by field, for every edition the room library serves:
//   each statement of every parameter file (value, unit, range, class, evidence, replaces, carried tier and basis), and the
//   statement in force (the build's record, from the same file); each joint (type, axis, use, locked, neutral, limits, class
//   as the weakest of the records it reads); each port (kind, direction, count, frame, load and rating, carried wiring); the
//   shape (the GLB's name and checksum); each frame against the GLB's node (parent, label, position and turn, to the GLB's own
//   rounding: 1e-6 m and 1e-7) and, placed from the root down, against the manifest's position within a micrometre.
// A ball joint posed off neutral by the convention written in build.toml lands where Synergon poses it (shared/pose.ts).
// Every edition's page in the wiki is its build's page, and no other edition page is left in the folder.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { check, body, convert, declOf, find, read, resolve, type Body, type Comp, type Library } from "../shared/components/src/index.ts";
import { matFromQuat, matMul, quatConj, quatFromAxisAngle, quatMul, translation, type Quat, type Vec3 } from "../shared/math.ts";
import type { Manifest } from "../shared/manifest.ts";
import { poseFromRest } from "../shared/pose.ts";
import { editions } from "../server/room-library.ts";
import { GLTF_UP, loadSpec, type Spec } from "./assemble.ts";
import { build } from "./build.ts";
import { evalExpr } from "./expr.ts";
import { fenced, libraryPage } from "./lift.ts";
import { CLASSES, loadParams, type ParamTable } from "./params.ts";
import { ROOT } from "../tools/timeline.ts";

/** Written here, not imported from the adapter it checks. */
const BALL = ["roll", "pitch", "yaw"];
interface Node { name: string; translation?: number[]; rotation?: number[]; children?: number[] }
interface Built { at: string; asset: string; version: string; m: Manifest; glb: string; spec: Spec; params: ParamTable; lib: Library; b: Body; c: Comp; page: string }
const near = (a: number[], b: number[], tol: number) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);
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

const out = mkdtempSync(join(tmpdir(), "synergon-lift-")), built: Built[] = [];
beforeAll(async () => {
  for (const e of editions as readonly { asset: string; version: string; paramsDir?: string; specDir?: string }[]) {
    const dir = join(ROOT, "assets", e.asset), at = `${e.asset}@${e.version}`, specDir = join(dir, e.specDir ?? "spec"), paramsDir = join(dir, e.paramsDir ?? "params");
    const r = await build({ asset: e.asset, paramsDir, specDir, outDir: join(out, at), quiet: true });
    if (!r.ok) throw new Error(`${at}: the build failed`);
    const spec = loadSpec(specDir), lib = read([join(ROOT, "assets"), join(out, at, "lifted")]);
    built.push({ at, asset: e.asset, version: e.version, m: r.manifest as Manifest, glb: r.glbPath, spec, params: loadParams(paramsDir, spec.groups), lib, b: body(lib, e.asset), c: find(lib, e.asset)!,
      page: readFileSync(join(out, at, `${e.asset}.page.txt`), "utf8") });
  }
}, 120_000);
afterAll(() => rmSync(out, { recursive: true, force: true }));

test("every lifted view says what its build says", () => {
  const problems: string[] = [];
  for (const { at, asset, m, glb, spec, params, lib, b, c } of built) {
    const bad = (s: string) => problems.push(`${at} ${s}`);
    for (const f of check(lib, asset).filter((x) => x.level === "error")) bad(`${f.where}: ${f.text}`);

    // every statement of every parameter file, as written, with its carried tier and basis
    const lifted = Object.entries(c.props).flatMap(([k, p]) => p.stmts.filter((s) => !s.file.endsWith("/build.toml")).map((s) => [k, s] as const));
    if (lifted.length !== params.statements.length) bad(`${lifted.length} lifted statements, the files hold ${params.statements.length}`);
    for (const st of params.statements) {
      const g = st.given, s = c.props[st.key]?.stmts.find((x) => x.file.endsWith(`/${st.source}`)), more = c.more.find((x) => x.file.endsWith(`/${st.source}`))?.carried?.synergon;
      if (!s) { bad(`${st.key} of ${st.source}: not lifted`); continue; }
      for (const f of ["value", "unit", "range", "class", "evidence"] as const) if (JSON.stringify(s[f]) !== JSON.stringify(g[f])) bad(`${st.key} of ${st.source}: ${f} ${JSON.stringify(s[f])}, the file ${JSON.stringify(g[f])}`);
      if (s.replaces !== st.replaces) bad(`${st.key} of ${st.source}: replaces ${s.replaces}, the load order ${st.replaces}`);
      if (more?.tier?.[st.key] !== g.tier || more?.basis?.[st.key] !== g.basis) bad(`${st.key} of ${st.source}: carried tier ${more?.tier?.[st.key]} and basis ${more?.basis?.[st.key]}, the file ${g.tier} and ${g.basis}`);
    }
    // the statement in force is the build's record, from the same file
    for (const [k, rec] of Object.entries(m.parameters)) {
      const a = resolve(lib, asset, k), s = a.stmt;
      if (a.status !== "value" || !s) { bad(`${k}: ${a.status}`); continue; }
      const range = s.range === undefined ? undefined : convert(lib.words, s.range, String(s.unit), rec.unit);
      if (!s.file.endsWith(`/${rec.source}`)) bad(`${k}: in force from ${s.file}, the build took ${rec.source}`);
      if (JSON.stringify(s.value) !== JSON.stringify(rec.given) || s.unit !== rec.given_unit) bad(`${k}: ${JSON.stringify(s.value)} ${s.unit}, the build ${JSON.stringify(rec.given)} ${rec.given_unit}`);
      if (s.class !== rec.class) bad(`${k}: class ${s.class}, the build ${rec.class}`);
      if ((range === undefined) !== (rec.range === undefined) || (typeof range === "number" && Math.abs(range - rec.range!) > 1e-12)) bad(`${k}: range ${range}, the build ${rec.range}`);
      if (s.replaces !== rec.replaces) bad(`${k}: replaces ${s.replaces}, the build ${rec.replaces}`);
    }

    // joints: on their frame, with their position properties at neutral, their limits as allowed, the class of what they read
    for (const j of m.joints) {
      const f = b.frames[j.id], jt = f?.joint, sj = spec.joints[j.id]!, reads = new Set<string>();
      if (!jt) { bad(`${j.id}: no joint frame`); continue; }
      if (jt.type !== j.type || JSON.stringify(jt.axis ?? null) !== JSON.stringify(j.type === "ball" ? null : j.axis) || jt.use !== j.kind || jt.locked !== j.locked)
        bad(`${j.id}: ${JSON.stringify(jt)}, the build ${JSON.stringify({ type: j.type, axis: j.axis, kind: j.kind, locked: j.locked })}`);
      for (const e of [sj.lower, sj.upper, sj.neutral].flat()) if (e !== undefined) evalExpr(e, (k) => (reads.add(k), params.get(k).value));
      const worst = Math.max(-1, ...[...reads].map((k) => CLASSES.indexOf(params.get(k).class))), cls = worst < 0 ? "assumed" : CLASSES[worst];
      const n = [j.neutral].flat(), names = j.type === "ball" ? BALL.map((x) => `${j.id}.${x}`) : [j.id];
      if (JSON.stringify(jt.position) !== JSON.stringify(j.type === "ball" ? names : j.id)) bad(`${j.id}: position ${JSON.stringify(jt.position)}`);
      names.forEach((p, i) => {
        const a = resolve(lib, asset, p), lim = declOf(lib, c, p)?.allowed, want = j.type === "ball" ? [n[i]! + j.lower, n[i]! + j.upper] : [j.lower, j.upper];
        if (a.status !== "value" || a.unit !== j.unit || !near([a.value as number], [n[i]!], 1e-9)) bad(`${p}: ${a.status} ${a.value} ${a.unit}, the build ${n[i]} ${j.unit}`);
        if (!lim || !near(lim, want, 1e-9)) bad(`${p}: allowed ${lim}, the build ${want}`);
        if (a.stmt?.class !== cls) bad(`${p}: class ${a.stmt?.class}, the weakest of ${[...reads].join(", ") || "nothing read"} is ${cls}`);
        if (!String(a.stmt?.evidence).includes(`[joints.${j.id}]`)) bad(`${p}: evidence ${a.stmt?.evidence}`);
      });
    }

    // ports: one per datum with a port, its numbers from the records the build read, its wiring carried
    const ported = m.datums.filter((d) => d.port);
    if (JSON.stringify(Object.keys(b.ports).sort()) !== JSON.stringify(ported.map((d) => d.id).sort())) bad(`ports ${Object.keys(b.ports)}, the build ${ported.map((d) => d.id)}`);
    for (const d of ported) {
      const p = b.ports[d.id], q = d.port!;
      if (!p) continue;
      if (p.kind !== q.class || p.dir !== q.dir || (p.count ?? 1) !== q.count || p.frame !== d.id) bad(`${d.id}: ${JSON.stringify(p)}, the build ${JSON.stringify(q)}`);
      if (p.carried.find((x) => x.owner === "synergon")?.data.wiring !== q.wiring) bad(`${d.id}: wiring ${JSON.stringify(p.carried)}, the build ${q.wiring}`);
      for (const [field, unit] of [["load", "W"], ["rating", "A"]] as const) {
        const name = p.values[field], a = name === undefined ? undefined : resolve(lib, asset, name);
        const v = a?.status === "value" ? convert(lib.words, a.value as number, String(a.unit), unit) : undefined;
        if ((name === undefined) !== (q[field] === undefined) || (name !== undefined && !(typeof v === "number" && Math.abs(v - q[field]!) <= 1e-9))) bad(`${d.id} ${field}: ${name} = ${v}, the build ${q[field]}`);
      }
    }

    // shape: the GLB by its name and checksum
    const sh = b.shape.model, sum = new Bun.CryptoHasher("sha256").update(readFileSync(glb)).digest("hex");
    if (Object.keys(b.shape).join() !== "model" || sh?.file !== basename(glb) || sh?.checksum !== `sha256:${m.glb.sha256}` || m.glb.sha256 !== sum) bad(`shape ${JSON.stringify(b.shape)}, the GLB ${basename(glb)} sha256:${sum}`);

    // frames: the GLB's node tree, node by node; then each placed from the root and set beside the manifest's position
    const tree = nodes(glb), labels = new Map([...m.components, ...m.surfaces, ...m.datums].map((x) => [x.id, x.label]));
    if (JSON.stringify(Object.keys(b.frames).sort()) !== JSON.stringify([...tree.keys()].sort())) bad(`frames ${Object.keys(b.frames).length}, the GLB ${tree.size} nodes`);
    for (const [name, n] of tree) {
      const f = b.frames[name];
      if (!f) continue;
      const rot = n.parent ? f.rot : quatMul(GLTF_UP, f.rot as Quat);
      if (f.parent !== (n.parent ?? "origin")) bad(`${name}: parent ${f.parent}, the GLB ${n.parent}`);
      if (f.label !== labels.get(name)) bad(`${name}: label ${f.label}, the manifest ${labels.get(name)}`);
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
  expect(problems).toEqual([]);
});

test("a ball joint moved off neutral by the written convention lands where Synergon poses it", () => {
  // build.toml: stored · motion(neutral)⁻¹ · motion(v), motion([roll, pitch, yaw]) = Rz(yaw) · Ry(pitch) · Rx(roll), each a turn
  // about a fixed axis of the mount frame; written out here with axis-angle turns, not with the pose code it is set beside
  const motion = (v: number[]): Quat => quatMul(quatFromAxisAngle([0, 0, 1], v[2]!), quatMul(quatFromAxisAngle([0, 1, 0], v[1]!), quatFromAxisAngle([1, 0, 0], v[0]!)));
  const problems: string[] = [];
  let balls = 0;
  for (const { at, asset, m, lib, b, c } of built) for (const j of m.joints.filter((x) => x.type === "ball")) {
    balls++;
    const names = BALL.map((x) => `${j.id}.${x}`), n = names.map((p) => resolve(lib, asset, p).value as number), lim = names.map((p) => declOf(lib, c, p)!.allowed!);
    const v = lim.map(([lo, hi], i) => lo + (hi - lo) * [0.85, 0.2, 0.7][i]!), f = b.frames[j.id]!;
    const written = quatMul(f.rot as Quat, quatMul(quatConj(motion(n)), motion(v))), pose = poseFromRest({ t: j.rest.t as Vec3, q: j.rest.q as Quat }, j, v);
    const same = near(written, pose.q, 1e-6) || near(written, pose.q.map((x) => -x), 1e-6);
    if (!same || !near(f.pos, pose.t, 1e-6)) problems.push(`${at} ${j.id} at ${v.map((x) => x.toFixed(3))}: written rule ${written.map((x) => x.toFixed(6))}, Synergon ${pose.q.map((x) => x.toFixed(6))}`);
  }
  expect(balls).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test("every edition's page in the wiki is its build's page", () => {
  const stale = built.filter(({ asset, version, page }) => !existsSync(libraryPage(asset, version)) || !readFileSync(libraryPage(asset, version), "utf8").includes(fenced(page)));
  expect(stale.map((x) => `${x.at}: run 'bun run wiki library'`)).toEqual([]);
});

test("no edition page in the wiki is left from an edition the room library no longer serves", () => {
  const folder = dirname(libraryPage("x", "1")), served = new Set(editions.map((e) => basename(libraryPage(e.asset, e.version))));
  const left = readdirSync(folder).filter((f) => /-edition-.+\.md$/.test(f) && !served.has(f));
  expect(left.map((f) => `${f}: no edition in server/room-library.ts; delete it`)).toEqual([]);
});
