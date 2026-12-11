// The local Synergon installation: homepage, scene editor, project pages and the scene API (Workspace -> Project ->
// Scene) over one folder-based store under --data.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { createRoomLibrary } from "../server/room-installed.ts";
import { PROJECT_BODY_BYTES } from "../shared/project.ts";
import { assetRoles, loadRoomLibrary } from "../server/room-library.ts";
import { createRoomApi } from "../server/room-api.ts";
import { loadLiveApps } from "../server/live-apps.ts";
import type { LayoutShow, LiveApp } from "../shared/room-content.ts";
import { LOCAL_HOSTS } from "../server/http-guards.ts";
import { runtimeParams } from "./bundle.ts";
import { chooseEncoding, compress, compressAnswer } from "../server/compress.ts";
import { demoFiles } from "./demo-files.ts";
import { ROOT } from "./timeline.ts";
import { STORE } from "../server/store-facts.ts";

/** Pages of the local installation may frame any https page and loopback http (live screen content, §3.12). */
export const LOCAL_FRAME_POLICY = "frame-src https: http://127.0.0.1:* http://localhost:*";

/** `apps` replaces the apps of live screen content (tests; otherwise server/live-apps.json or SYNERGON_APPS), `layout`
 *  the screens simulation.start fills first. */
export async function serveRoom({ port, dataDir, emptyLibrary = false, apps, layout, example }: { port: number; dataDir: string; emptyLibrary?: boolean; apps?: LiveApp[]; layout?: LayoutShow[]; example?: "demo" | "small" }) {
  mkdirSync(dataDir, { recursive: true });
  const viewRoot = join(ROOT, "viewer");
  const [library, bundle] = await Promise.all([
    emptyLibrary ? createRoomLibrary({ roles: assetRoles() }) : loadRoomLibrary(join(dataDir, "build")),
    Bun.build({ entrypoints: [join(viewRoot, "src", "room-entry.ts")], target: "browser", format: "esm", splitting: true, minify: true,
      naming: { entry: "room-entry.[ext]", chunk: "room-[hash].[ext]" }, plugins: [runtimeParams] }),
  ]);
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  let wikiDirectory: string | undefined, demoList: string[] | undefined;
  const api = createRoomApi({ dataDir, catalog: library.catalog, apps: loadLiveApps({ apps, demo: layout }), example });
  const scripts = new Map(bundle.outputs.map(o => ["/" + basename(o.path), o]));
  const html = Bun.file(join(viewRoot, "room.html"));
  const staticFiles = new Map([
    ["/room.css", join(viewRoot, "room.css")], ["/room-view.css", join(viewRoot, "room-view.css")],
    ["/llms.txt", join(viewRoot, "room-guide.txt")],
    ...readdirSync(join(viewRoot, "home")).filter(f => /\.(jpg|avif)$/.test(f)).map(f => ["/home/" + f, join(viewRoot, "home", f)] as [string, string]),
    ["/standards/workstation-screening.md", join(ROOT, "wiki", "85-standards", "workstation-screening.md")],
    // the viewing check's pages, where the public release serves them
    ...readdirSync(join(ROOT, "wiki", "85-standards", "checks")).filter(f => f.endsWith(".md")).map(f => ["/standards/checks/" + f, join(ROOT, "wiki", "85-standards", "checks", f)] as [string, string]),
    ...["basis_transcoder.wasm","basis_transcoder.js"].map(f => ["/libs/basis/" + f, join(ROOT, "node_modules", "three", "examples", "jsm", "libs", "basis", f)] as [string,string]),
  ]);
  const encoded = new Map<string, Uint8Array<ArrayBuffer> | null>();
  const mime: Record<string,string> = { ".glb": "model/gltf-binary", ".json": "application/json", ".ktx2": "image/ktx2", ".png": "image/png", ".jpg":"image/jpeg" };
  // reusePort false: Bun's default let a second server start on the same port on macOS, and the two then answered in turn
  // from different data folders (B4); now the second one fails with EADDRINUSE. A restart on the port still works at once.
  const server = Bun.serve({ port, reusePort: false, development: false, maxRequestBodySize: PROJECT_BODY_BYTES, hostname: "127.0.0.1", idleTimeout: 0,
    async fetch(request) {
      const { pathname, origin } = new URL(request.url);
      if (!LOCAL_HOSTS.test(request.headers.get("host") ?? "") || (request.headers.has("origin") && request.headers.get("origin") !== origin)) return new Response("Local access only", { status: 403 });
      if (pathname.startsWith("/api/") || pathname === "/mcp") return pathname.endsWith("/live") ? api.fetch(request) : compressAnswer(request, await api.fetch(request));
      if (!["GET","HEAD"].includes(request.method)) return new Response(null, { status: 405 });
      if (pathname === "/" || /^\/(?:workspaces|projects|open)(?:\/[^/]+)?\/?$/.test(pathname)) {
        return new Response(html, { headers: { "Link": '</llms.txt>; rel="help", </api/commands>; rel="service-desc"', "Cache-Control": "no-cache", "Content-Security-Policy": LOCAL_FRAME_POLICY } });
      }
      if (pathname.startsWith("/wiki/")) {
        let relative = decodeURIComponent(pathname.slice(6));
        if (relative === "" || relative.endsWith("/")) relative += "index.html";
        if (!relative.split("/").every(p => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(p))) return new Response("Invalid page", {status:400});
        if (!wikiDirectory) {
          const {buildWiki} = await import("./wiki.ts");
          if (!wikiDirectory) {
            const root = join(ROOT,"work"); mkdirSync(root,{recursive:true});
            const folder = mkdtempSync(join(root,"room-wiki-"));
            try { buildWiki({out:folder}); wikiDirectory = folder; }
            catch (error) { rmSync(folder,{recursive:true,force:true}); throw error; }
          }
        }
        const page = Bun.file(join(wikiDirectory,relative));
        return await page.exists() ? new Response(page) : new Response("Page not found", {status:404});
      }
      if (pathname === "/home/demo-files.json") return Response.json(demoList ??= demoFiles(library.catalog, library.files), { headers: { "Cache-Control": "no-cache" } });
      const script = scripts.get(pathname), path = staticFiles.get(pathname);
      // compressed as the public site sends them (Caddy for the scripts and styles, the server for the library)
      const encoding = chooseEncoding(request.headers.get("accept-encoding"));
      const packed = async (key: string, raw: () => Promise<Uint8Array<ArrayBuffer>>) => {
        if (!encoding) return null;
        const k = encoding + "\0" + key;
        if (!encoded.has(k)) { const r = await raw(), p = compress(r, encoding); encoded.set(k, p.byteLength <= r.byteLength * 7 / 8 ? p : null); }
        return encoded.get(k)!;
      };
      const zipped = (p: Uint8Array<ArrayBuffer> | null): Record<string, string> => p ? { "Content-Encoding": encoding!, "Vary": "Accept-Encoding" } : { "Vary": "Accept-Encoding" };
      if (script) { const p = await packed(pathname, async () => new Uint8Array(await script.arrayBuffer())); return new Response(p ?? script, { headers: { "Content-Type":"text/javascript", "Cache-Control":"no-cache", ...zipped(p) } }); }
      if (path) { const p = await packed(pathname, async () => new Uint8Array(await Bun.file(path).arrayBuffer())); return new Response(p ?? Bun.file(path), { headers: { "Content-Type": Bun.file(path).type, "Last-Modified": new Date(Bun.file(path).lastModified).toUTCString(), ...zipped(p) } }); }   // a validator, as Caddy sends: the browser may keep the file (the KTX2 transcoder was fetched twice per load)
      const bytes = library.files.get(pathname);
      if (bytes) { const p = await packed(pathname, async () => new Uint8Array(bytes)); return new Response(p ?? new Uint8Array(bytes), { headers: { "Content-Type": mime[extname(pathname)] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "public,max-age=31536000,immutable", ...zipped(p) } }); }
      return new Response("Not found", { status: 404 });
    },
  });
  return { url: server.url, close() { api.close(); server.stop(true); if (wikiDirectory) rmSync(wikiDirectory,{recursive:true,force:true}); } };
}

if (import.meta.main) {
  const flag = (key: string) => { const index = process.argv.indexOf(key); return index >= 0 ? process.argv[index+1] : undefined; };
  // the store is <data>/scene-1, as on the public site (server/store-facts.ts); the store of the releases before step 5,
  // work/room-layout, is never opened or deleted here: the owner deletes it by hand when he wants
  const data = resolve(flag("--data") ?? join(ROOT, "work", "synergon-data")), dataDir = join(data, STORE), old = join(ROOT, "work", "room-layout");
  const service = await serveRoom({ port: Number(flag("--port") ?? 4173), dataDir, emptyLibrary: process.argv.includes("--empty-library") });
  console.log("Room editor", service.url.href, "· data", dataDir);
  if (existsSync(old)) console.log("The store of the releases before rooms were made of parts is still at " + old + ". Nothing reads it; delete it by hand when you want.");
  for (const signal of ["SIGINT","SIGTERM"]) process.once(signal, () => { service.close(); process.exit(0); });
}
