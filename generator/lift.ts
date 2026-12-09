// The adapter: at every build, an asset's lifted view for the shared component library (shared/components), and its page.
// Generic for every asset; the build output is the source, nothing here is committed. Beside the GLB it writes
//   lifted/<asset>/<file>.toml  one per parameter file: every record as written, with value, unit, range, class and
//                               evidence; a record that replaces one of an earlier file says so (`replaces`, the load order);
//                               tier and basis, which the library does not read, travel in [carried.synergon]
//   lifted/<asset>/build.toml   from the build: every node as a frame (parent, position and turn as built), each joint's
//                               position as a property (neutral as value, limits as allowed; a ball joint's roll, pitch and yaw
//                               as three), the ports (their load and rating name parameter records), and the GLB's name and
//                               checksum
//   <asset>.page.txt            the package's page: every number, its unit, its limits, how it is known, its file
// `lifted` is a second library root beside assets/: read([assets, lifted]) gives the asset with its roles and its view.
// Each edition's page in the wiki (wiki/80-reference/library/<asset>-edition-<version>.md) is this page, written by
// `bun run wiki library`.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { quatMul, type Quat } from "../shared/math.ts";
import type { Manifest } from "../shared/manifest.ts";
import { digest, read, show } from "../shared/components/src/index.ts";
import { GLTF_UP, type Spec } from "./assemble.ts";
import { evalExpr } from "./expr.ts";
import type { OutNode } from "./glb.ts";
import { CLASSES, type ParamTable } from "./params.ts";
import { ROOT } from "../tools/timeline.ts";

/** TOML for generated files: keys quoted when they need it, tables inline. */
const key = (k: string) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));
const toml = (x: unknown): string => Array.isArray(x) ? `[${x.map(toml).join(", ")}]`
  : x && typeof x === "object" ? `{ ${Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => `${key(k)} = ${toml(v)}`).join(", ")} }` : JSON.stringify(x);
const table = (name: string, fields: Record<string, unknown>) => [`[${name}]`, ...Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${key(k)} = ${toml(v)}`)];
/** Nanometres and ten digits of a turn: well inside the micrometre the frames are checked to (the manifest rounds to 1e-6). */
const r9 = (v: number) => Math.round(v * 1e9) / 1e9 || 0, r10 = (v: number) => Math.round(v * 1e10) / 1e10 || 0;
/** A ball joint's position, [roll, pitch, yaw], as three properties. */
export const BALL = ["roll", "pitch", "yaw"];

export interface LiftInput { asset: string; outDir: string; paramsDir: string; specDir: string; srcDir: string; glbPath: string; spec: Spec; params: ParamTable; root: OutNode; manifest: Manifest }

/** Writes the lifted view and the page; returns the lifted root. */
export function lift(x: LiftInput): string {
  const at = (p: string) => relative(ROOT, p), rootDir = join(x.outDir, "lifted"), dir = join(rootDir, x.asset);
  const head = (from: string) => `# Lifted at build from ${from} by generator/lift.ts. Generated; do not edit.`;
  rmSync(rootDir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  // one file per parameter file, in load order; a key stated by an earlier file is replaced by the later one
  const files = [...new Set(x.params.statements.map((s) => s.source))];
  if (files.includes("build.toml")) throw new Error(`${x.asset}: a parameter file named build.toml would meet the lifted build.toml`);
  for (const file of files) {
    const props: string[] = [], tier: Record<string, unknown> = {}, basis: Record<string, unknown> = {};
    for (const { key: k, given: g, replaces } of x.params.statements.filter((s) => s.source === file)) {
      props.push(`${key(k)} = ${toml({ value: g.value, unit: g.unit, range: g.range, class: g.class, evidence: g.evidence, replaces })}`);
      tier[k] = g.tier;
      if (g.basis !== undefined) basis[k] = g.basis;
    }
    writeFileSync(join(dir, file), [head(at(join(x.paramsDir, file))), "",
      ...table("origin", { made: "generated", evidence: at(join(x.paramsDir, file)) }), "",
      "[properties]", ...props, "",
      ...table("carried.synergon", { tier, ...(Object.keys(basis).length ? { basis } : {}) }), ""].join("\n"));
  }

  // the build: frames from the node tree as built (the root without its glTF turn), joints and ports from the manifest
  const m = x.manifest, labels = new Map([...m.components, ...m.surfaces, ...m.datums].map((c) => [c.id, c.label]));
  const out = [head(`${basename(x.glbPath)} and its manifest`),
    "# Frames are stored as built, at every joint's neutral. A joint moved to a value v sets its frame to",
    "# stored * motion(neutral)^-1 * motion(v) (shared/pose.ts poseFromRest). Prismatic: a slide along axis by v; revolute: a turn",
    "# about axis by v; for these two that is motion(v - neutral). Ball: v = [roll, pitch, yaw], motion(v) = Rz(yaw) * Ry(pitch) *",
    "# Rx(roll), roll about x first, then pitch about y, then yaw about z, the fixed axes of the mount frame; not motion(v - neutral).",
    "# Each joint property's class is the weakest of the parameter records its neutral and limits read (assumed if none).", "",
    `label = ${toml(m.title)}`, "",
    ...table("origin", { made: "generated", evidence: `Built from ${at(x.specDir)} and the parameter records.` }), "", "[properties]"];
  for (const j of m.joints) {
    const s = x.spec.joints[j.id]!, read = new Set<string>();
    for (const e of [s.lower, s.upper, s.neutral].flat()) if (e !== undefined) evalExpr(e, (k) => (read.add(k), x.params.get(k).value));
    const worst = Math.max(-1, ...[...read].map((k) => CLASSES.indexOf(x.params.get(k).class))), cls = worst < 0 ? "assumed" : CLASSES[worst];
    const evidence = `${at(x.specDir)}/rig.toml [joints.${j.id}]: neutral and limits as built${read.size ? ` from ${[...read].join(", ")}` : ""}; the joint is ${j.evidence}${j.signal ? `; signal ${j.signal}` : ""}`;
    const n = [j.neutral].flat(), names = j.type === "ball" ? BALL.map((b) => `${j.id}.${b}`) : [j.id];
    names.forEach((p, i) => out.push(`${key(p)} = ${toml({ value: n[i], unit: j.unit, allowed: j.type === "ball" ? [r10(n[i]! + j.lower), r10(n[i]! + j.upper)] : [j.lower, j.upper], class: cls, evidence })}`));
  }
  const joints = new Map(m.joints.map((j) => [j.id, j])), unturn: Quat = [-GLTF_UP[0], -GLTF_UP[1], -GLTF_UP[2], GLTF_UP[3]];
  const walk = (n: OutNode, parent: string | undefined) => {
    const rot = parent ? n.rotation : quatMul(unturn, n.rotation), j = joints.get(n.name);
    out.push("", ...table(`frames.${key(n.name)}`, {
      parent, pos: n.translation.map(r9), rot: rot.every((v, i) => r10(v) === (i === 3 ? 1 : 0)) ? undefined : rot.map(r10), label: labels.get(n.name),
      joint: j && { type: j.type, axis: j.axis ?? undefined, use: j.kind, locked: j.locked, position: j.type === "ball" ? BALL.map((b) => `${j.id}.${b}`) : j.id },
    }));
    for (const c of n.children) walk(c, n.name);
  };
  walk(x.root, undefined);
  for (const d of m.datums) {
    if (!d.port) continue;
    const { class: kind, dir: way, count, wiring } = d.port, spec = x.spec.nodes[d.id]?.port, values = { load: spec?.load, rating: spec?.rating };
    out.push("", ...table(`ports.${key(d.id)}`, { kind, dir: way, count, frame: d.id, values: Object.values(values).some((v) => v) ? values : undefined }));
    if (wiring !== undefined) out.push(`carried.synergon = ${toml({ wiring })}`);
  }
  out.push("", ...table("shape.model", {
    purpose: "display", how: "generated", file: basename(x.glbPath), checksum: `sha256:${m.glb.sha256}`,
    generator: { name: "synergon generator", recipe: [at(x.specDir), at(x.paramsDir), at(x.srcDir)] },
  }), "");
  writeFileSync(join(dir, "build.toml"), out.join("\n"));

  const lib = read([join(ROOT, "assets"), rootDir]);
  writeFileSync(join(x.outDir, `${x.asset}.page.txt`), show(lib, x.asset, digest(lib, x.asset)));
  return rootDir;
}

/** The first words of the comment that marks a page written by `bun run wiki library`. */
export const GENERATED = "<!-- Generated by `bun run wiki library`";
/** An edition's page in the wiki: wiki/80-reference/library/<asset>-edition-<version>.md holds the build's page as it is, fenced. */
export const libraryPage = (asset: string, version: string) => join(ROOT, "wiki", "80-reference", "library", `${asset}-edition-${version}.md`);
export const fenced = (page: string) => "```text\n" + page + "```\n";
/** The wiki page around an edition's page; `from` names the folders it is built from, `updated` the day the page last changed.
 *  The words above the page say only what this page holds. */
export function libraryMarkdown(e: { asset: string; version: string; title: string; from: string }, page: string, updated: string): string {
  const width = Math.max(...page.split("\n").map((l) => l.length)), name = `${e.title}, edition ${e.version}`;
  const says = [
    `The page below is what the component library's \`show\` writes for \`${e.asset}\`, edition ${e.version} of the room library, built from ${e.from}.`,
    `"Stated in" names the parameter file${page.includes("build.toml") ? " (\`build.toml\` for the joints, whose neutral and limits come from the spec)" : ""}.`,
    ...(page.includes("\n    allowed ") ? ["The line below a row gives its limits as \"allowed\", an angle also in degrees."] : []),
    ...(page.includes(".roll ") ? ["A ball joint has three rows, roll, pitch and yaw, each with its own limits."] : []),
    ...(page.includes("less well known than a value it overrides") ? ["\"Less well known than a value it overrides\" marks a value whose class is weaker than the one it replaces; the replaced value follows."] : []),
    `Its lines are at most ${width} characters wide.`,
    "See [the asset contract](../../40-method/asset-contract.md) and [the programme](../../30-plan/component-library-plan.md).",
  ];
  return ["---", `title: "${name}: its page in the component library"`,
    `tldr: Every value of ${name} as the shared component library reads it from the build's lifted view, with its unit, how it is known, the file that states it and its limits. Generated by \`bun run wiki library\`; a stale page fails the check.`,
    "status: living", `updated: ${updated}`, "tags: [generated, component-library, reference]", "---", "",
    `# ${name}: its page in the component library`, "",
    `${GENERATED} from the build (generator/lift.ts). Do not edit: change the parameters or the spec, and run the command again. -->`, "",
    says.join(" "), "", fenced(page)].join("\n");
}
