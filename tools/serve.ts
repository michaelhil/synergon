// bun tools/serve.ts [--port 4173] [--build <name>] [--asset <id>] [--viewer <dir>]
// The asset renderer's static server (tools/render.ts, tools/person-packet.ts; by hand: look at a built asset while modelling it).
// The product is served by tools/room-serve.ts (`bun run serve`). The served files:
//   /            the bundled page (viewer/index.html, app.js and its chunks), rebuilt in memory whenever a file under viewer/ or
//                shared/ has changed; no manual bundling step
//   /asset/      assets/rig-b/build/   (or work/<build folder>/build/); /asset/manikin/ is assets/manikin/ (the person's packages)
//   /libs/basis/ three's KTX2 transcoder (basis_transcoder.js, .wasm) from node_modules
//   /version.json  what dist/version.json would say for the working copy
// plus /private/ (photo cameras, photos), /work/ (renders) and /_tools/ (the sheet page).
//
// With `photos: <dir>` (render --photos, render --set wiki) the photo layer comes from the masked,
// publishable copies in that folder (photo-<n>.jpg for camera IMG_<n>): the camera file is answered with
// the image path replaced and the pixel coordinates scaled to the masked image's size, and every request
// for a file under private/ other than the camera file is refused, so no unmasked pixel can reach a render.
import { join, normalize, extname } from "node:path";
import { existsSync, statSync, readFileSync } from "node:fs";
import { ROOT } from "./timeline.ts";
import { bundleViewer, viewerSourceTime, type ViewerBundle } from "./bundle.ts";
import { currentVersion } from "./version.ts";
import { LOCAL_HOSTS } from "../server/http-guards.ts";

const CAMERAS = "/private/evidence/cameras.json";
/** The asset served when none is named. Its solved cameras are CAMERAS, at the top of private/evidence/ (from before each asset
 *  had a folder of its own there); the page asks every asset's at /private/evidence/<asset>/cameras.json. */
const DEFAULT_ASSET = "rig-b";

/** Width and height of a JPEG or PNG file, read from its header. */
export function imageSize(file: string): { width: number; height: number } {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1], len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error(`cannot read the size of ${file}`);
}

/** The solved photo cameras, re-pointed at the masked copies in `dir` and scaled to their pixel size. Cameras without a masked copy are left out. */
export function maskedCameras(dir: string): { json: any; used: string[]; skipped: string[] } {
  const src = JSON.parse(readFileSync(join(ROOT, "private", "evidence", "cameras.json"), "utf8")), cameras: Record<string, any> = {}, used: string[] = [], skipped: string[] = [];
  for (const [name, c] of Object.entries<any>(src.cameras ?? {})) {
    const n = /(\d+)/.exec(name)?.[1], file = join(dir, `photo-${n}.jpg`);
    if (!n || !existsSync(file)) { skipped.push(name); continue; }
    const { width, height } = imageSize(file), sx = width / c.width, sy = height / c.height;
    if (Math.abs(sx - sy) / sx > 0.005) throw new Error(`${file} is ${width} × ${height}, the camera ${name} was solved on ${c.width} × ${c.height}: the masked copy does not have the same framing`);
    cameras[name] = { ...c, image: `_photos/photo-${n}.jpg`, width, height, fx: c.fx * sx, fy: c.fy * sy, cx: c.cx * sx, cy: c.cy * sy, masked: true };
    used.push(name);
  }
  return { json: { ...src, cameras }, used, skipped };
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".bin": "application/octet-stream", ".webp": "image/webp" };

/** The default person's package (the dressed operator), in version.json for `?person=1`. */
const PERSON = "asset/manikin/operator-m/operator-m.avatar.json";

export function buildDir(buildFolder?: string, asset = "rig-b") { return buildFolder ? join(ROOT, "work", buildFolder, "build") : join(ROOT, "assets", asset, "build"); }

/** The page and one built asset on one port. */
export async function startServer(opts: { port?: number; buildFolder?: string; asset?: string; photos?: string; requests?: string[] } = {}) {
  let bundle: ViewerBundle = await bundleViewer();
  const mounts: [string, string][] = [
    ["/asset/manikin/", join(ROOT, "assets", "manikin")],          // the person's packages (MP), as dist/asset/manikin/
    ["/libs/basis/", join(ROOT, "node_modules", "three", "examples", "jsm", "libs", "basis")],   // three's KTX2 transcoder, as dist/libs/basis/
    ["/asset/", buildDir(opts.buildFolder, opts.asset)],
    ...(opts.photos ? [["/_photos/", opts.photos] as [string, string]] : [["/private/", join(ROOT, "private")] as [string, string]]),
    ["/work/", join(ROOT, "work")],
    ["/_tools/", join(ROOT, "tools", "pages")],
  ];
  const masked = opts.photos && existsSync(join(ROOT, "private", "evidence", "cameras.json")) ? JSON.stringify(maskedCameras(opts.photos).json) : null;
  const server = Bun.serve({
    port: opts.port ?? 4173,
    reusePort: false,                          // a second server on the port fails loudly (B4, tools/room-serve.ts)
    hostname: "127.0.0.1",
    idleTimeout: 40,                           // a person package on a busy Mac takes longer than Bun's 10 s
    async fetch(req) {
      // only pages of this machine, for every path: a web page that rebinds its name to 127.0.0.1 must not
      // get the unmasked photos under /private/ nor /work/ (R3b F12)
      if (!LOCAL_HOSTS.test(req.headers.get("host") ?? "")) return new Response("this server answers only to 127.0.0.1 and localhost", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
      const url = new URL(req.url);
      let path = decodeURIComponent(url.pathname);
      opts.requests?.push(path);
      // the page is told which asset it shows: an address without one gets this server's
      if ((path === "/" || path === "/index.html") && !url.searchParams.has("name")) {
        url.searchParams.set("name", opts.asset ?? DEFAULT_ASSET);
        return Response.redirect(url.pathname + url.search, 302);
      }
      if (path === `/private/evidence/${DEFAULT_ASSET}/cameras.json` && !existsSync(join(ROOT, path))) path = CAMERAS;
      if (path.endsWith("/")) path += "index.html";
      if (path === "/version.json") return Response.json({ ...currentVersion({ buildDir: buildDir(opts.buildFolder, opts.asset), asset: opts.asset, label: "working copy" }), person: { package: PERSON } }, { headers: { "cache-control": "no-store" } });
      if (opts.photos && path === CAMERAS) return masked ? new Response(masked, { headers: { "content-type": "application/json", "cache-control": "no-store" } }) : new Response("not found", { status: 404 });
      // On a machine without the private camera file (a CI runner, a fresh clone) answer with an empty set
      // instead of a 404, which the viewer would log as a console error and the check would count.
      if (/^\/private\/evidence\/[a-z0-9-]+\/cameras\.json$/.test(path) && !existsSync(join(ROOT, path))) return Response.json({ cameras: {}, note: "no camera file for this asset on this machine" }, { headers: { "cache-control": "no-store" } });
      if (path === CAMERAS && !existsSync(join(ROOT, "private", "evidence", "cameras.json"))) return Response.json({ cameras: {}, note: "no private camera file on this machine" }, { headers: { "cache-control": "no-store" } });
      if (path === "/index.html" && viewerSourceTime() > bundle.builtFrom) {
        try { bundle = await bundleViewer(); console.log(`viewer rebundled in ${bundle.seconds.toFixed(2)} s`); }
        catch (e: any) { return new Response(String(e.message), { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } }); }
      }
      const own = bundle.files[path.slice(1)];
      if (own) return new Response(own.body, { headers: { "content-type": own.type, "cache-control": "no-store" } });
      for (const [prefix, dir] of mounts) {
        if (!path.startsWith(prefix)) continue;
        const file = normalize(join(dir, path.slice(prefix.length)));
        if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) break;
        return new Response(Bun.file(file), { headers: { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" } });
      }
      return new Response("not found", { status: 404 });
    },
  });
  return { port: server.port as number, url: `http://127.0.0.1:${server.port}`, stop(force = true) { server.stop(force); } };
}

if (import.meta.main) {
  const args = process.argv.slice(2), opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (opt("--viewer")) process.env.SYNERGON_VIEWER_DIR = opt("--viewer");   // viewer source directory (default "viewer")
  const buildFolder = opt("--build") ?? process.env.SYNERGON_BUILD_DIR, asset = opt("--asset") ?? "rig-b";
  const server = await startServer({ port: Number(opt("--port") ?? 4173), buildFolder, asset });
  console.log(`asset renderer: ${server.url}/${asset === "rig-b" ? "" : `?name=${asset}`}   (asset from ${buildDir(buildFolder, asset)})`);
}
