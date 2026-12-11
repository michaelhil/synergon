// The public Synergon server: the scene API (Workspace -> Project -> Scene) behind the loopback proxy, with the
// sandbox's rate, size and stream limits. It reads only the library packaged with its release and writes its own
// store under <data>/scene-1 (server/store-facts.ts: the data folders, their facts and the one wipe of the old store
// <data>/rooms, which this release never opens). Caddy maps /api/* to this process unchanged.
//
//   bun server/server.js --mode deployed|local [--port 4191] [--host 127.0.0.1] --data <dir> [--release <dir>]
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statfsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { SCENE_FORMAT } from "../shared/scene.ts";
import { LIMITS } from "./limits.ts";
import { createRoomApi, RESUME } from "./room-api.ts";
import { FolderInUse, lockDataFolder } from "./data-lock.ts";
import { noteCreation, oldDataWords, removeHidden, STORE, storeProblemOf, wipeOld, type WipeResult } from "./store-facts.ts";
import { openPublicRoomLibrary } from "./room-public-library.ts";
import { blockKey, LOCAL_HOSTS, RateWindow, visitorKey } from "./http-guards.ts";
import { loadLiveApps } from "./live-apps.ts";
import { LIVE } from "../shared/room-content.ts";
import { chooseEncoding, compressAnswer, fileCache } from "./compress.ts";

const fail = (status: number, code: string, message: string) =>
  Response.json({ ok: false, error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

const args = process.argv.slice(2), opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const mode = opt("--mode") ?? "local";
if (mode !== "local" && mode !== "deployed") { console.error(`--mode is local or deployed, not ${mode}`); process.exit(2); }
const release = realpathSync(dirname(dirname(resolve(process.argv[1]))));   // the folder above server/ (real path)
const byLayout = basename(dirname(release)) === "releases" ? join(dirname(dirname(release)), "current") : null;
const releaseDir = opt("--release") ? resolve(opt("--release")!) : byLayout && existsSync(byLayout) ? byLayout : release;
if (mode === "deployed" && realpathSync(releaseDir) !== release) { console.log(JSON.stringify({ release_changed: { from: release, to: realpathSync(releaseDir) } })); process.exit(0); }
let revision = opt("--revision") ?? "working copy", wipeAsked = false;
if (existsSync(join(release, "version.json"))) try {
  const v = JSON.parse(readFileSync(join(release, "version.json"), "utf8"));
  if (!opt("--revision")) revision = v.revision ?? revision;
  // the one flag of the wipe: "wipe": ["rooms"] in this release's own version.json (tools/dist.ts --wipe rooms), nothing else
  wipeAsked = Array.isArray(v.wipe) && v.wipe.includes("rooms");
} catch { /* keep the default */ }
const dataDir = opt("--data") ? resolve(opt("--data")!) : null;
if (!dataDir) { console.error("--data <dir> is required"); process.exit(2); }

// the store's creation is recorded before its folder is made (never for a folder that is there): a failed write stops the start
try { noteCreation(dataDir, basename(release)); } catch (e) { console.error("The facts of the data folder " + dataDir + " cannot be written: " + String(e instanceof Error ? e.message : e)); process.exit(3); }
const roomData = join(dataDir, STORE);
try { lockDataFolder(roomData); } catch (e) { if (!(e instanceof FolderInUse)) throw e; console.error(e.message); process.exit(3); }
const { catalog, files, health: libraryHealth } = openPublicRoomLibrary(release, roomData);
const reads = new RateWindow(LIMITS.queriesPerMinutePerVisitor, 60_000);
const writes = new RateWindow(LIMITS.editsPerMinutePerVisitor, 60_000);
const blockWrites = new RateWindow(LIMITS.editsPerSecondPerBlock, 1_000);
const allWrites = new RateWindow(LIMITS.editsPerSecondTotal, 1_000);
const creates = new RateWindow(LIMITS.workspacesPerHourPerVisitor, 3_600_000);
const blockCreates = new RateWindow(LIMITS.workspacesPerHourPerBlock, 3_600_000);
const allCreates = new RateWindow(LIMITS.workspacesPerDayTotal, 86_400_000);
// Viewer reports of live screen content (POST .../seen) have their own budget: they are never edits.
const reports = new RateWindow(LIVE.seenPublicPerMinute, 60_000);
// Commands that only read are posted too (assessment.check, measures, content.list, discover, state). They have a budget of
// their own: charged as edits they left 60, 30, 15 edits a minute to an address with 0, 1, 3 open viewers, since an open
// page asks `state` after every change (campaign B3, 2026-12-02). What is posted is known only once its body is read, so
// the door counts posts of any kind first.
const posts = new RateWindow(LIMITS.postsPerSecondPerBlock, 1_000), allPosts = new RateWindow(LIMITS.postsPerSecondTotal, 1_000);
const postReads = new RateWindow(LIMITS.postReadsPerMinutePerVisitor, 60_000), allPostReads = new RateWindow(LIMITS.postReadsPerSecondTotal, 1_000);
const library = new RateWindow(LIMITS.libraryFilesPerMinutePerVisitor, 60_000), blockLibrary = new RateWindow(LIMITS.libraryFilesPerMinutePerBlock, 60_000);
const windows = [reads, writes, blockWrites, allWrites, creates, blockCreates, allCreates, reports, posts, allPosts, postReads, allPostReads, library, blockLibrary];
// The visitor of each request in flight, for the creation limit that the scene API asks about.
const visitors = new WeakMap<Request, { visitor: string; block: string }>();
// The live streams that count in the limits. One the server ended keeps its place until its connection is surely gone (at
// most LIMITS.streamDrainMs), because bytes given to a client that does not read stay in the kernel's memory (host check
// H14), and Bun says nothing about a connection after its answer ended. A client that did read everything knows the token
// of the stream's last event; whoever returns it frees the place at once.
interface Place { visitor: string; block: string; token?: string }
const streams = new Set<Place>(), placeOf = new WeakMap<Request, Place>(), resumes = new Map<string, Place>();
const free = (p: Place | undefined) => { if (!p) return; streams.delete(p); if (p.token) resumes.delete(p.token); };
const api = createRoomApi({
  dataDir: roomData, catalog, publicMode: true, revision, apps: loadLiveApps({ public: true }), standardsPath: join(release, "server", "standards", "workstation-screening.md"),
  checksPath: join(release, "server", "standards", "checks"),
  allowCreate: req => {
    const who = visitors.get(req);
    return !!who && creates.hit(who.visitor) && blockCreates.hit(who.block) && allCreates.hit("*");
  },
  visitorOf: req => visitors.get(req)?.visitor,
  ...(opt("--house-after") ? { houseAfterMs: Number(opt("--house-after")) } : {}),   // tests
  admit: (req, kind) => {
    const { visitor, block } = visitors.get(req)!;
    if (kind === "read") return postReads.hit(visitor) && allPostReads.hit("*") ? null : { status: 429, code: "rate_limited", message: "Too many reads. Try again in a minute." };
    if (!writes.hit(visitor) || !blockWrites.hit(block) || !allWrites.hit("*")) return { status: 429, code: "rate_limited", message: "Too many writes. Try again later." };
    const disk = statfsSync(roomData);
    return disk.bavail * disk.bsize < LIMITS.diskMinFreeBytes || disk.bavail / disk.blocks < LIMITS.diskMinFreeFraction
      ? { status: 507, code: "disk_low", message: "The service has insufficient free disk space." } : null;
  },
  liveLimit: {
    bytes: LIMITS.streamBytesMax,
    left: req => free(placeOf.get(req)),
    ended: req => {
      const place = placeOf.get(req), token = randomBytes(12).toString("hex");
      if (place) { place.token = token; resumes.set(token, place); setTimeout(() => free(place), LIMITS.streamDrainMs).unref(); }
      return token;
    },
  },
});
const sweep = setInterval(() => windows.forEach(w => w.sweep()), 60_000);
const encodedFile = fileCache();

async function handle(req: Request, ip: string): Promise<Response> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
  if (mode === "local" && !LOCAL_HOSTS.test(req.headers.get("host") ?? "")) return fail(403, "host", "Use the loopback address of the preview.");
  // Caddy terminates TLS, preserves Host and sets the original scheme. The service binds loopback.
  if (req.headers.get("x-forwarded-proto") === "https") url.protocol = "https:";
  if (req.headers.has("origin") && req.headers.get("origin") !== url.origin) return fail(403, "origin", "Cross-origin request refused.");
  if (url.pathname.startsWith("/api/library/")) {
    if (!["GET", "HEAD"].includes(req.method)) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    const asker = visitorKey(ip, req.headers.get("x-forwarded-for"));
    if (!library.hit(asker) || !blockLibrary.hit(blockKey(asker)))
      return new Response("Too many library files. Try again in a minute.", { status: 429, headers: { "retry-after": "30", "cache-control": "no-store" } });
    const asset = files.get(url.pathname);
    if (!asset) return new Response("Unknown library file", { status: 404 });
    const file = Bun.file(asset.path), encoding = chooseEncoding(req.headers.get("accept-encoding"));
    const packed = encoding ? await encodedFile(asset.path, encoding, asset.content) : null;
    return new Response(req.method === "HEAD" ? null : packed ?? file, { headers: {
      "content-type": file.type || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable",
      "content-length": String(packed ? packed.byteLength : file.size), vary: "Accept-Encoding", ...(packed ? { "content-encoding": encoding! } : {}),
    } });
  }
  const path = url.pathname.replace(/\/$/, "");
  const visitor = visitorKey(ip, req.headers.get("x-forwarded-for")), block = blockKey(visitor);
  if (req.method === "GET" || req.method === "HEAD") {
    if (!reads.hit(visitor)) return fail(429, "rate_limited", "Too many reads. Try again in a minute.");
    if (path === "/api/health") return Response.json({ ok: true, revision, mode, public: true, format: SCENE_FORMAT, ...oldDataWords(dataDir!, wipeRefused), library: libraryHealth(), store: api.health() }, { headers: { "cache-control": "no-store" } });
  } else if (req.method === "POST" && path.endsWith("/seen")) {
    if (!reports.hit(visitor)) return fail(429, "rate_limited", "Too many viewer reports. Try again in a minute.");
  } else if (!reads.hit(visitor) || !posts.hit(block) || !allPosts.hit("*")) return fail(429, "rate_limited", "Too many requests. Try again in a minute.");
  const inner = new Request(url, req);
  visitors.set(inner, { visitor, block });
  if (req.method !== "GET" || !path.endsWith("/live")) return compressAnswer(req, await api.fetch(inner));
  const last = req.headers.get("last-event-id") ?? "";
  free(resumes.get(url.searchParams.get("resume") ?? (last.startsWith(RESUME) ? last.slice(RESUME.length) : "")));
  if (streams.size >= LIMITS.streamsTotal) return fail(503, "too_many_streams", "The live connection limit has been reached.");
  const places = [...streams];
  if (places.filter(p => p.visitor === visitor).length >= LIMITS.streamsPerVisitor || places.filter(p => p.block === block).length >= LIMITS.streamsPerBlock)
    return fail(429, "too_many_streams", "Close another viewer before opening a live connection.");
  const place: Place = { visitor, block };
  streams.add(place); placeOf.set(inner, place);
  try {
    const response = await api.fetch(inner);
    if (!response.ok || response.headers.get("content-type") !== "text/event-stream") free(place);
    return response;
  } catch (error) { free(place); throw error; }
}

const server = Bun.serve({
  // reusePort false: with it, two servers share a port without a word and the newer one takes every request (campaign B4)
  port: Number(opt("--port") ?? 4173), hostname: opt("--host") ?? "127.0.0.1", development: false, reusePort: false,
  idleTimeout: LIMITS.idleTimeoutS, maxRequestBodySize: LIMITS.bodyBytes,
  async fetch(req, s) {
    try { return await handle(req, s.requestIP(req)?.address ?? ""); }
    catch (e) { console.error(e); return fail(500, "internal", "The request could not be completed."); }
  },
});
console.log(JSON.stringify({ listening: server.port }));
// Deployed: exit when `current` no longer points at this release; systemd starts the new one.
const watch = mode === "deployed" ? setInterval(() => {
  let now: string;
  try { now = realpathSync(releaseDir); } catch { return; }
  if (now === release) return;
  console.log(JSON.stringify({ release_changed: { from: release, to: now } }));
  stop();
}, LIMITS.releaseWatchMs) : null;
// The old store: after the server listens and its first self-check is done (nothing waits for it). A hidden folder of a wipe is
// removed by any release (step 9); `rooms` itself only on this release's flag, in deployed mode, never in local mode.
let wipeRefused = false;
const oldData = (r: WipeResult) => { if ("refused" in r) { wipeRefused = !r.interrupted; console.log(JSON.stringify({ oldData: r.interrupted ? "interrupted" : "refused", why: r.refused })); } else if (r.done !== "nothing") console.log(JSON.stringify({ oldData: r.done })); };
void api.selfCheck().then(async () => {
  if (closing) return;
  try {
    if (wipeAsked && mode === "local") { wipeRefused = true; console.log(JSON.stringify({ oldData: "refused", why: "the wipe is refused in local mode" })); }
    const r = wipeOld({ data: dataDir!, release, current: byLayout, storeProblem: () => storeProblemOf(api.health(), libraryHealth()) }, wipeAsked && mode === "deployed");
    oldData(r);
    if (!("refused" in r) && r.done === "renamed") oldData(await removeHidden(dataDir!));
  } catch (e) { wipeRefused = true; console.error(JSON.stringify({ oldData: "refused", why: String(e instanceof Error ? e.message : e).slice(0, 300) })); }
});
let closing = false;
function stop() {
  closing = true;
  if (watch) clearInterval(watch);
  clearInterval(sweep);
  void server.stop();   // no new connections; the open streams get their last words, then everything ends
  api.close();
  setTimeout(() => { void server.stop(true); process.exit(0); }, LIMITS.stopMs);
}
process.on("SIGTERM", stop); process.on("SIGINT", stop);
