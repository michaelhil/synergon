// Bundles the asset renderer's page (viewer/src/app.ts, engine.ts, shared/, three from node_modules; tools/serve.ts and tools/render.ts)
// in memory, rebuilt automatically when a source file changed; takes about a tenth of a second. Also the bundler plug-in that brings the
// run-time numbers into every bundle, the product's too (tools/room-dist.ts, tools/room-serve.ts).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import type { BunPlugin } from "bun";
import { validateRuntime, stripRuntime } from "../shared/runtime-params.ts";
import { ROOT } from "./timeline.ts";

/** Viewer source directory, relative to the repository root: "viewer" unless SYNERGON_VIEWER_DIR (or `--viewer <dir>` of serve / render) names another one. */
export const viewerDir = () => join(ROOT, process.env.SYNERGON_VIEWER_DIR || "viewer");
const watch = () => { const VIEWER = viewerDir(); return [join(VIEWER, "src"), join(ROOT, "shared"), join(VIEWER, "index.html"), ...(existsSync(join(ROOT, "assets", "manikin", "params")) ? [join(ROOT, "assets", "manikin", "params")] : [])]; };

function newest(path: string): number {
  const st = statSync(path);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(path).map((f) => newest(join(path, f))));
}
/** Latest modification time of anything the bundle depends on. */
export const viewerSourceTime = () => Math.max(...watch().map(newest));

export interface ViewerBundle { files: Record<string, { body: string; type: string }>; seconds: number; builtFrom: number }

/** The person's run-time numbers (assets/manikin/params/runtime*.toml) enter the bundle as their values only; a file with an
 *  incomplete record stops the bundle (shared/runtime-params.ts). Other TOML files are left to Bun. */
export const runtimeParams: BunPlugin = { name: "runtime-params", setup(b) {
  b.onLoad({ filter: /[\\/]assets[\\/]manikin[\\/]params[\\/]runtime[^\\/]*\.toml$/ }, async (args) => {
    const name = basename(args.path), doc = Bun.TOML.parse(await Bun.file(args.path).text()), errors = validateRuntime(doc, name);
    if (errors.length) throw new Error(`${name}: ${errors.length} incomplete record(s):\n  ${errors.slice(0, 20).join("\n  ")}`);
    return { contents: "export default " + JSON.stringify(stripRuntime(doc)) + ";", loader: "js" };
  });
} };

/** The page: index.html, app.js and its chunks (the person is one of its own, loaded on request). Throws with the bundler's messages. */
export async function bundleViewer(): Promise<ViewerBundle> {
  const t0 = performance.now(), builtFrom = viewerSourceTime(), VIEWER = viewerDir();
  const res = await Bun.build({ entrypoints: [join(VIEWER, "src", "app.ts")], target: "browser", format: "esm", minify: true, sourcemap: "none", splitting: true,
    naming: { entry: "app.[ext]", chunk: "chunk-[hash].[ext]" }, plugins: [runtimeParams] });
  if (!res.success) throw new Error("viewer bundle failed:\n" + res.logs.map((l) => String(l)).join("\n"));
  const files: ViewerBundle["files"] = {
    "index.html": { body: readFileSync(join(VIEWER, "index.html"), "utf8"), type: "text/html; charset=utf-8" },
  };
  for (const o of res.outputs) files[basename(o.path)] = { body: await o.text(), type: "text/javascript; charset=utf-8" };
  if (!files["app.js"]) throw new Error("viewer bundle: no app.js among the outputs");
  return { files, seconds: (performance.now() - t0) / 1000, builtFrom };
}
