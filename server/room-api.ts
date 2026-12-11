// The scene API of both installations. Workspace -> Project -> Scene, all in one folder-based store
// (server/project-store.ts). A scene is the live layout: room, placed assets, optional seated operator, undo history.
// An edit and its bounded undo history are written together in one synchronous step.
import { createHash, getRandomValues } from "node:crypto";
import { mkdirSync } from "node:fs";
import { roomCommands } from "../shared/room-commands.ts";
import type { RoomCatalog } from "../shared/room.ts";
import { SCENE_FORMAT } from "../shared/scene.ts";
import { LIMITS } from "./limits.ts";
import { NameError, isId } from "./names.ts";
import { RateWindow } from "./http-guards.ts";
import { RoomError, canUndo, demoParts, roomCommand, sceneView, type ContentCtx, type RoomRecord, type RoomWire, type SeenStore } from "./room-model.ts";
import type { SceneView } from "../shared/scene-view.ts";
import { LIVE, LIVE_PATTERNS, SEEN_STATES, type LiveApps, type SeenReport } from "../shared/room-content.ts";
import { loadLiveApps } from "./live-apps.ts";
import { PROJECT_BODY_BYTES } from "../shared/project.ts";
import { projectCommands } from "../shared/project-commands.ts";
import { ProjectError } from "./project-package.ts";
import { DEFAULT_WORKSPACE, ProjectStore } from "./project-store.ts";
import { projectCommand, projectMcp } from "./project-api.ts";
import { roomMcp } from "./room-mcp.ts";
import { LiveEncoder, LiveEvent } from "./live-stream.ts";
import { takes } from "./compress.ts";
import { lockDataFolder } from "./data-lock.ts";
import { keepHouse, type House } from "./housekeeping.ts";
import { servedReleases } from "./room-releases.ts";

interface RoomApiOptions {
  dataDir: string; catalog: RoomCatalog; publicMode?: boolean; standardsPath?: string;
  /** The folder of check pages the viewing check reads (assessment.check); the wiki's own when absent. */
  checksPath?: string;
  /** Asked by the store before it makes a scene, through whatever door the request came; false refuses it (the public rate limit). */
  allowCreate?: (req: Request) => boolean;
  /** Called when a posted command's body has been read and before it runs: "read" answers and stores nothing, "write" may
   *  store something. An answer refuses it (the public rate limits). */
  admit?: (req: Request, kind: "read" | "write") => { status: number; code: string; message: string } | null;
  /** The public limit on one live stream: the bytes it is given before it is ended, and who is told. `ended`: the server
   *  ended it (its bytes may still wait in the network) and gets back the token to send as the stream's last event;
   *  `left`: its client went away. Without it a stream has no limit. */
  liveLimit?: { bytes: number; ended(req: Request): string; left(req: Request): void };
  /** Whom a request counts against, when the server knows (the public site): the viewing check keeps an allowance for each. */
  visitorOf?: (req: Request) => string | undefined;
  /** The apps and allowed sites of live screen content; the committed server/live-apps.json when absent. */
  apps?: LiveApps;
  /** When the housekeeping begins after the start: on the public site LIMITS.houseAfterMs (shorter in tests). A local
   *  installation has none unless this is given: the owner's rule of 2026-12-02 is about the server, and a person's own projects
   *  and the builds they use are not changed or deleted unasked. `tidy` does one round there. */
  houseAfterMs?: number;
  /** What a new installation's furnished example and its demo.open are: the demo (a control room, the default) or the
   *  small room (on the server of a check written for the small room's layout). */
  example?: "demo" | "small";
  /** The site's release, told to every page that connects: a page that reconnects to another one runs code whose files are gone. */
  revision?: string;
}
/** Commands that answer and store nothing, though they are posted. The assessment commands that may save stay edits. */
const STORES = new Set(["assessment.configure", "assessment.run", "assessment.replay"]), PROJECT_READS = new Set(["project.list", "link.for", "project.open", "project.compare", "project.export"]);
const sceneKind = (id: unknown): "read" | "write" => { const c = roomCommands.find(c => c.id === id); return c && !c.edit && !STORES.has(c.id) ? "read" : "write"; };
/** A link.for answer carries the absolute address, built on the origin the request came to. */
const withOrigin = (result: unknown, origin: string) => result && typeof result === "object" && "path" in result && "kind" in result ? { url: origin + String((result as { path: string }).path), ...result } : result;
const projectKind = (id: unknown): "read" | "write" => PROJECT_READS.has(String(id)) ? "read" : "write";
/** An MCP message by the tool it calls (its name with underscores); every other message (initialize, tools/list, ping) reads. */
const mcpKind = (data: unknown, ids: readonly { id: string }[], kind: (id: unknown) => "read" | "write"): "read" | "write" => {
  if (!obj(data) || data.method !== "tools/call") return "read";
  const name = obj(data.params) ? data.params.name : undefined;
  return kind(ids.find(c => c.id.replaceAll(".", "_") === name)?.id);
};
/** The heartbeat: a comment, so that nothing between server and page takes a quiet stream for a dead one. */
const HEARTBEAT = new LiveEvent(": heartbeat\n\n");
/** The last words of a stream the server closes to restart: a page that uses the browser's own reconnect (EventSource gives
 *  up for good on an error answer) comes back when the new server is up, and is told the usual delay again then. */
const RESTARTING = new LiveEvent(": restarting\nretry: " + LIMITS.restartRetryMs + "\n\n");
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
/** What the resume token of an ended stream looks like as an event ID, beside the scene versions the snapshots carry. */
export const RESUME = "end.";
const fail = (status: number, code: string, message: string, hint = "") => json({ ok: false, error: { code, message, hint } }, status);
const method = () => fail(405, "method", "Method unavailable for this route.");
const obj = (a: unknown): a is Record<string, unknown> => !!a && typeof a === "object" && !Array.isArray(a);
class RequestError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

async function body(req: Request, limit: number = LIMITS.bodyBytes): Promise<unknown> {
  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
    throw new RequestError(415, "content_type", "Send an application/json request body.");
  const reader = req.body?.getReader();
  if (!reader) throw new RequestError(400, "json", "Missing JSON body.");
  let length = 0, timedOut = false;
  const pieces: Uint8Array[] = [];
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, LIMITS.bodyTimeoutMs);
  try {
    for (;;) {
      const chunk = await reader.read().catch(() => {
        throw new RequestError(400, "interrupted", "The transfer was interrupted. Retry with the complete request.");
      });
      const { done, value } = chunk;
      if (timedOut) throw new RequestError(408, "timeout", "The request body took too long.");
      if (done) break;
      length += value.length;
      if (length > limit) { void reader.cancel().catch(() => {}); throw new RequestError(413, "too_large", "The request body exceeds " + limit + " bytes."); }
      pieces.push(value);
    }
    try { return JSON.parse(Buffer.concat(pieces).toString("utf8")); }
    catch { throw new RequestError(400, "json", "Malformed JSON body."); }
  } finally { clearTimeout(timer); reader.releaseLock(); }
}

export function createRoomApi({ dataDir, catalog, publicMode = false, standardsPath, checksPath, allowCreate, admit, liveLimit, visitorOf, apps = loadLiveApps({ public: publicMode }), example = "demo", houseAfterMs = publicMode ? LIMITS.houseAfterMs : undefined, revision }: RoomApiOptions) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const unlock = lockDataFolder(dataDir);   // a second process on the same folder is refused: the two would lose each other's edits
  // Each open scene's viewers, and the event they were last sent (the next one is compressed against it, once for all).
  const listeners = new Map<string, { send: Set<(event: LiveEvent) => void>; last: LiveEvent | null }>();
  // Live screen content: what each open viewer reports per screen, by its stream's private token (memory only).
  const seen = new Map<string, SeenStore>(), lastSeen = new Map<string, number>();
  const viewersOf = (id: string) => listeners.get(id)?.send.size ?? 0;
  /** A change as every viewer gets it: the whole scene of parts (the page derives its view), and `undoable`, whether Undo has
   *  something to take back now. */
  const snapshot = (record: RoomRecord) => new LiveEvent("id: " + record.doc.version + "\nevent: snapshot\ndata: " + JSON.stringify({ ...record.doc, undoable: canUndo(record) }) + "\n\n", true);
  const ends = new Set<() => void>();
  function live(req: Request, record: RoomRecord) {
    const room = record.doc, out = new LiveEncoder(takes(req.headers.get("accept-encoding"))("gzip"));
    let stop: (why: "left" | "slow" | "budget" | "restart") => void;
    const left = () => stop("left");
    // What waits for this viewer's connection. It is handed over one event at a time, when the connection takes more: given
    // to Bun at once, every stalled viewer had its own copy of all of it (150 streams that do not read: 26 MB more), while
    // the events waiting here are the same bytes for everyone.
    const queue: Uint8Array[] = [];
    let waiting = 0, over = false, wake: (() => void) | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start() {
        let group = listeners.get(room.id), given = 0;
        if (!group) listeners.set(room.id, group = { send: new Set(), last: null });
        const viewersHere = group;
        const add = (bytes: Uint8Array) => { queue.push(bytes); waiting += bytes.byteLength; wake?.(); };
        const put = (...events: LiveEvent[]) => {
          if (waiting > LIMITS.streamQueueBytes) { stop("slow"); return; }
          const bytes = out.write(...events);
          add(bytes);
          heartbeat.refresh();
          if (liveLimit && (given += bytes.byteLength) >= liveLimit.bytes) stop("budget");
        };
        // only after a quiet time: under steady changes every event then has the one before as its dictionary
        const heartbeat = setInterval(() => put(HEARTBEAT), LIMITS.heartbeatMs);
        const restart = () => stop("restart");
        // The viewer's private token for its screen reports (POST .../seen), before the first snapshot.
        const token = Buffer.from(getRandomValues(new Uint8Array(12))).toString("hex");
        let viewers = seen.get(room.id);
        if (!viewers) seen.set(room.id, viewers = new Map());
        viewers.set(token, { reports: {}, at: 0, name: "v" + createHash("sha256").update(token).digest("hex").slice(0, 6) });
        let stopped = false;
        stop = why => {
          if (stopped) return;
          stopped = true;
          clearInterval(heartbeat);
          viewersHere.send.delete(put); if (!viewersHere.send.size && listeners.get(room.id) === viewersHere) listeners.delete(room.id);
          viewers.delete(token); lastSeen.delete(token); if (!viewers.size) seen.delete(room.id);
          ends.delete(restart); req.signal.removeEventListener("abort", left);
          if (why === "left") liveLimit?.left(req);
          if (why === "left" || why === "slow") queue.length = 0;
          if (why !== "left") {
            const resume = liveLimit?.ended(req);
            // Whoever can say this token has read all that came before it. It comes back as ?resume= (a page that makes its
            // own new connection) or by itself as the browser's Last-Event-ID header (EventSource's own reconnect).
            if (why === "budget") add(out.write(new LiveEvent("id: " + RESUME + resume + "\nevent: end\ndata: " + JSON.stringify({ resume }) + "\n\n")));
            if (why === "restart") add(out.write(RESTARTING));
            const tail = why === "slow" ? null : out.end();
            if (tail) add(tail);
          }
          over = true; wake?.();
        };
        ends.add(restart); req.signal.addEventListener("abort", left, { once: true });
        if (req.signal.aborted) { left(); return; }
        group.send.add(put);
        // The same scene as the viewers already here have: the same event, so that the next change is compressed once for all.
        let first = snapshot(record);
        if (group.last && group.last.bytes.equals(first.bytes)) first = group.last; else group.last = first;
        // One chunk with the first snapshot, so a reader that takes a chunk per event still finds the snapshot first.
        put(new LiveEvent("retry: " + LIMITS.retryMs + "\nevent: viewer\ndata: " + JSON.stringify({ viewer: token, revision }) + "\n\n"), first);
      },
      async pull(controller) {
        while (!queue.length && !over) await new Promise<void>(go => { wake = go; });
        const next = queue.shift();
        if (next) { waiting -= next.byteLength; controller.enqueue(next); }
        if (over && !queue.length) try { controller.close(); } catch { /* Reader already cancelled. */ }
      },
      cancel() { left(); },
    });
    return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no", vary: "Accept-Encoding",
      ...(out.gzip ? { "content-encoding": "gzip" } : {}) } });
  }
  function publish(record: RoomRecord) {
    const group = listeners.get(record.doc.id);
    if (!group?.send.size) return;
    const e = group.last = snapshot(record);
    for (const send of [...group.send]) send(e);
  }
  const projects = new ProjectStore(dataDir, catalog, publish, publicMode, example);
  if (projects.empty()) {
    // A new installation opens with one furnished example when the library has the parts for it.
    const demo = !!demoParts(catalog);
    void projects.run("project.create", { workspace: DEFAULT_WORKSPACE, name: "Examples", sceneName: "Control room", template: demo ? example : "empty" });
  }
  const missing = () => new RequestError(404, "no_scene", "Unknown scene.");
  /** The scene's builds that are not installed here, its assets' and its people's, each with the part that names it: the
   *  one list both the opening rule below and `blind` go by (REVIEW-D-3 m-3). */
  const absent = (record: RoomRecord) => { const scene = sceneView(record.doc, catalog.editions); return [...scene.assets.map(i => [i.id, i.release] as const),
    ...scene.people.flatMap(p => [p.sit?.release, p.stand?.release].filter((b): b is string => !!b).map(b => [p.id, b] as const))]
    .filter(([, build]) => !catalog.releases.some(r => r.id === build)); };
  const installed = (id: string) => {
    if (!projects.owns(id)) throw missing();
    const stored = projects.open(id);
    // a scene that opens read-only says why (a lock entry with no build here among the reasons: REVIEW-D m4), and is served
    // as far as it can be drawn; an editable one needs every build
    const [lost] = projects.notice(stored) ? [] : absent(stored.record);
    if (lost) throw new RoomError("missing_release", lost[0] + " needs the exact release " + lost[1], "Restore this release to the installation before opening the room.");
    return stored;
  };
  const read = (id: string) => installed(id).record;
  /** A read-only scene some of whose builds are not installed here answers state and history.list only (and the page's
   *  state and meta): every other command and read, the GET routes for content and discover too, reads the builds, and is
   *  refused with the reason the scene is read-only, never with an internal error (REVIEW-D-2 I-B.1, REVIEW-D-3 I-1). */
  const blind = (stored: ReturnType<typeof installed>, command: string) => {
    if (command === "state" || command === "history.list") return;
    const why = projects.notice(stored);
    if (why && absent(stored.record).length)
      throw new RoomError("read_only", why, "Only state and history.list answer until those builds are installed here. Make a copy of the scene on an installation that has them.");
  };
  // Live lighting values (a simulation's): at most 10 a second per scene.
  const liveHits = new Map<string, number[]>();
  const liveAllowed = (id: string) => {
    const now = Date.now(), hits = (liveHits.get(id) ?? []).filter(t => t > now - 1000);
    if (hits.length >= 10) return false;
    hits.push(now); liveHits.set(id, hits); return true;
  };
  // What people reach costs a solve for each of them: on the public site an allowance of its own, counted in people.
  const reportedBy = new RateWindow(LIMITS.reportedPeoplePerMinutePerVisitor, 60_000), reportedAll = new RateWindow(LIMITS.reportedPeoplePerMinuteTotal, 60_000);
  const mayReport = (scene: SceneView, args: unknown, visitor = "") => {
    const named = obj(args) ? args.person : undefined, people = named === undefined ? scene.people.length : Array.isArray(named) ? named.length : 1;
    reportedBy.sweep();
    for (let n = 0; n < people; n++) if (!reportedBy.hit(visitor) || !reportedAll.hit("*"))
      throw new RoomError("rate_limited", "The public site has worked out enough people's reports for this minute.", "Ask again in a minute, name one person, or use a local installation.");
  };
  /** The content context of one request: the settings, public or local, Synergon's own origin, the scene's reports. */
  const contentCtx = (id: string, self: string): ContentCtx => ({ content: { apps, mode: publicMode ? "public" : "local", self },
    seen: seen.get(id) ?? new Map(), publicExample: publicMode && projects.location(id).workspace.id === DEFAULT_WORKSPACE });
  const change = (id: string, wire: RoomWire, self: string, visitor?: string) => {
    const stored = installed(id), current = stored.record;   // read once: the edit below is written against it in the same step
    try {
      // a read-only scene refuses an edit before it runs: what it cannot draw it cannot edit either (REVIEW-D m4)
      const refused = roomCommands.find(c => c.id === wire.id)?.edit ? projects.notice(stored) : undefined;
      if (refused) throw new RoomError("read_only", refused, "Make a copy of the scene on an installation that has those releases.");
      blind(stored, wire.id);
      if (wire.id === "lighting.set" && obj(wire.args) && wire.args.live === true && !liveAllowed(id))
        throw new RoomError("rate_limited", "At most 10 live lighting values a second per scene.", "Send fewer updates, or combine them.");
      if (publicMode && wire.id === "person.report") mayReport(sceneView(current.doc, catalog.editions), wire.args, visitor);
      const { record, result, recorded, live } = roomCommand(current, catalog, wire, viewersOf(id), contentCtx(id, self));
      const changed = recorded !== null || (live && record !== current);
      return { changed: changed ? projects.save(stored, record) : null, receipt: { ok: true, version: record.doc.version, recorded, result } };
    } catch (e) {
      if (!(e instanceof RoomError)) throw e;
      return { changed: null, receipt: { ok: false, version: current.doc.version, error: e.wire() } };
    }
  };
  // The viewing check: its memo and public allowance live as long as this API; made on its first call.
  let viewingCheck: ReturnType<typeof import("./assess.ts").createViewingCheck> | undefined;
  const run = async (id: string, wire: RoomWire, self: string, visitor?: string) => {
    if (wire.id === "assessment.check") {
      // Reads the scene and answers: nothing is stored, no edit is recorded, and the project's saved assessments are not read.
      const { createViewingCheck } = await import("./assess.ts");
      const stored = installed(id), record = stored.record;
      try {
        blind(stored, wire.id);
        viewingCheck ??= createViewingCheck({ checksDir: checksPath, publicMode });
        return { ok: true, version: record.doc.version, recorded: null, result: viewingCheck(sceneView(record.doc, catalog.editions), catalog, wire, visitor) };
      } catch (e) {
        if (!(e instanceof RoomError)) throw e;
        return { ok: false, version: record.doc.version, error: e.wire() };
      }
    }
    if (wire.id.startsWith("assessment.")) {
      const { assessmentCommand } = await import("./assessment.ts");
      // Reading, evaluating and saving form one synchronous step after optional module loading.
      {
        const stored = installed(id), record = stored.record;
        // a scene that opens read-only (a release it names does not verify) has its assessments read, run and replayed, never
        // saved or configured: what would be stored is refused like an edit
        const storage = { read: () => projects.readAssessment(id), write: (attachment: unknown) => {
          const why = projects.readOnly(id);
          if (why) throw new RoomError("read_only", why, "Make a copy of the scene on an installation that has those releases.");
          projects.writeAssessment(id, attachment);
        } };
        try {
          blind(stored, wire.id);
          // a saved run stores the scene of parts as it is, under its portable id (shared/assessment.ts RunInputs)
          const scene = { ...record.doc, id: projects.portableId(id) };
          const result = assessmentCommand(scene,catalog,wire,storage,{ standardsPath,publicMode });
          return {ok:true,version:scene.version,recorded:null,result};
        } catch (e) {
          if (!(e instanceof RoomError)) throw e;
          return { ok:false,version:record.doc.version,error:e.wire() };
        }
      }
    }
    const { changed, receipt } = change(id, wire, self, visitor);
    if (changed) publish(changed);
    return receipt;
  };

  /** POST .../seen: one viewer's whole report, closed states and ids only (§3.8). Never an edit, never stored. */
  function report(id: string, data: unknown): Response {
    if (!projects.owns(id)) throw missing();
    if (!obj(data) || Object.keys(data).some(k => k !== "viewer" && k !== "screens") || typeof data.viewer !== "string" || !obj(data.screens))
      return fail(400, "invalid_report", "Send {viewer, screens: {\"<part>/<S_ id>\": {state, run?, view?}}}.");
    const viewer = seen.get(id)?.get(data.viewer);
    if (!viewer) return fail(404, "no_viewer", "No open live stream has this viewer token.", "Open the scene's live stream and use the token of its viewer event.");
    const entries = Object.entries(data.screens);
    const shows = projects.read(id).doc.content;
    const reports: Record<string, SeenReport> = {};
    for (const [key, value] of entries) {
      const [part, screen, extra] = key.split("/");
      if (extra !== undefined || !LIVE_PATTERNS.part.test(part ?? "") || !LIVE_PATTERNS.screen.test(screen ?? ""))
        return fail(400, "invalid_report", "A report key is <part>/<S_ id>: " + key.slice(0, 100));
      if (!obj(value) || Object.keys(value).some(k => !["state", "run", "view"].includes(k)) || !SEEN_STATES.includes(value.state as never) ||
        (value.run !== undefined && (typeof value.run !== "string" || !LIVE_PATTERNS.run.test(value.run))) ||
        (value.view !== undefined && (typeof value.view !== "string" || !LIVE_PATTERNS.view.test(value.view))))
        return fail(400, "invalid_report", "A screen's report is {state, run?, view?} with state one of " + SEEN_STATES.join(", ") + ".");
      // A screen the scene no longer shows anything on (the report crossed an edit) is dropped, not refused.
      const stored = (shows as { shows?: Record<string, Record<string, unknown>> } | undefined)?.shows?.[part!];
      if (!obj(stored) || !obj(stored[screen!])) continue;
      reports[key] = { state: value.state as SeenReport["state"], ...(value.run !== undefined ? { run: value.run as string } : {}), ...(value.view !== undefined ? { view: value.view as string } : {}) };
    }
    const now = Date.now(), last = lastSeen.get(data.viewer) ?? 0;
    if (now - last < LIVE.seenEveryMs * 0.9) return fail(429, "rate_limited", "At most one report a second per viewer.", "Send the whole report again after a second.");
    lastSeen.set(data.viewer, now);
    viewer.reports = reports; viewer.at = now;
    return json({ ok: true });
  }

  /** The public limits, once it is known whether the command only reads. */
  const check = (req: Request, kind: "read" | "write") => {
    const refused = admit?.(req, kind);
    if (refused) throw new RequestError(refused.status, refused.code, refused.message);
  };
  async function fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), path = url.pathname.replace(/\/$/, "");
    try {
      if (req.headers.has("origin") && req.headers.get("origin") !== url.origin) return fail(403, "origin", "Cross-origin room request refused.");
      if (path === "/api/health") return json({ ok: true, format: SCENE_FORMAT, mode: publicMode ? "public" : "local", public: publicMode, store: health() });
      if (path === "/api/catalog") return req.method === "GET" ? json({ releases: servedReleases(catalog) }) : method();
      if (path === "/api/commands") return req.method === "GET" ? json({ commands: roomCommands }) : method();
      if (req.method === "POST" && !path.endsWith("/mcp") && req.headers.get("x-synergon") !== "1") return fail(403, "header", "Supply the X-Synergon: 1 header.");
      if (path === "/api/projects") return req.method === "GET" ? json({projects:projects.listed()}) : method();
      if (path === "/api/projects/commands") return req.method === "GET" ? json({commands:projectCommands}) : method();
      if (path === "/api/projects/command" || path === "/api/projects/mcp") {
        if (req.method !== "POST") return method();
        const data = await body(req, publicMode ? LIMITS.bodyBytes : PROJECT_BODY_BYTES);
        const mcp = path.endsWith("/mcp"), allow = allowCreate && (() => allowCreate(req));
        check(req, mcp ? mcpKind(data, projectCommands, projectKind) : projectKind(obj(data) ? data.id : undefined));
        return mcp ? await projectMcp(projects, data, allow) : json(withOrigin(await projectCommand(projects, data, allow), url.origin));
      }
      if (path === "/api/workspaces") {
        if (req.method !== "GET") return method();
        // The public sandbox lists only the shared workspace; others open by their own links.
        const all = projects.workspaces();
        return json({ workspaces: publicMode ? all.filter(w => w.id === DEFAULT_WORKSPACE) : all });
      }
      const w = /^\/api\/workspaces\/([^/]+)$/.exec(path);
      if (w) {
        if (req.method !== "GET") return method();
        if (!isId(w[1])) throw missing();
        return json(projects.tree(w[1]));
      }
      const m = /^\/api\/scenes\/([^/]+)(?:\/(state|command|live|mcp|discover|meta|content|seen))?$/.exec(path);
      if (!m || !isId(m[1])) throw missing();
      const [, id, action = "state"] = m;
      if (action === "state" || action === "live" || action === "discover" || action === "meta" || action === "content") {
        if (req.method !== "GET") return method();
        const stored = installed(id), record = stored.record;
        const liveConnections = viewersOf(id);
        if (action === "discover" || action === "content") blind(stored, action === "discover" ? "discover" : "content.list");
        // a scene that names a release this installation cannot verify opens read-only, and its page says why
        if (action === "meta") { const readOnly = projects.readOnly(id); return json({id, name:record.doc.name, version:record.doc.version, liveConnections, ...projects.location(id), ...(readOnly ? { readOnly } : {})}); }
        if (action === "discover") return json(roomCommand(record, catalog, { id: "discover", args: Object.fromEntries(url.searchParams) },liveConnections).result);
        if (action === "content") return json(roomCommand(record, catalog, { id: "content.list", args: Object.fromEntries(url.searchParams) }, liveConnections, contentCtx(id, url.origin)).result);
        // the scene of parts, as stored; the page derives its view (shared/scene-view.ts)
        return action === "live" ? live(req, record) : json(record.doc);
      }
      if (req.method !== "POST") return method();
      if (action === "seen") return report(id, await body(req, LIVE.maxReportBytes));
      const data = await body(req);
      check(req, action === "mcp" ? mcpKind(data, roomCommands, sceneKind) : sceneKind(obj(data) ? data.id : undefined));
      if (action === "mcp") { if (!projects.owns(id)) throw missing(); return await roomMcp(data, wire => run(id, wire, url.origin, visitorOf?.(req))); }
      if (!obj(data) || typeof data.id !== "string" || Object.keys(data).some(k => !["id", "args", "expectedVersion"].includes(k)))
        return fail(400, "invalid_command", "Send {id,args,expectedVersion?}.");
      return json(await run(id, { id: data.id, args: data.args, expectedVersion: data.expectedVersion }, url.origin, visitorOf?.(req)));
    } catch (e) {
      if (e instanceof ProjectError) return fail(e.status,e.code,e.message,e.hint);
      if (e instanceof RequestError) return fail(e.status, e.code, e.message);
      if (e instanceof NameError) return fail(400, "invalid_name", e.message);
      if (e instanceof RoomError) return json({ ok: false, error: e.wire() }, ["unsupported_format", "invalid_scene", "missing_release"].includes(e.code) ? 422 : 400);
      console.error("room:", e);
      return fail(500, "internal", "The room request could not be completed.");
    }
  }
  let closed = false, house: House | undefined, round: Promise<House> | undefined, rounds = 0, checking = false;
  /** One round of housekeeping (server/housekeeping.ts); the next is set when something is left to do. After every round
   *  the stored data's check runs again (when it ran at the start), so that /api/health says what the data is now, and which
   *  round it follows (`selfCheck.round`, `house.round`): after every round, not only
   *  one that wrote, so that a check after the deploy can wait for that number. Rounds repeat only while something is left. */
  const tidy = () => round ??= keepHouse({ dataDir, catalog, store: projects, viewers: viewersOf, stopped: () => closed }).then(done => {
    house = done; round = undefined; rounds++;
    if (checking) void projects.selfCheck(LIMITS.selfCheckPauseMs, () => closed, rounds);
    if (!done.done) later();
    return done;
  });
  const later = () => { if (!closed && houseAfterMs !== undefined) setTimeout(() => { if (!closed) void tidy(); }, houseAfterMs).unref?.(); };
  later();
  // The public health says no count that grows with how much the site holds (how much it is used is nobody's business): of the
  // store, yes or no, also of what could not be read (server/project-store.ts health); its only numbers are the round and those of
  // the builds and releases (house.kept, library). It hides counts, not timing: how long a check or a round takes grows with the
  // store, as the check at the start did before releases.
  // `scenesOpen`: the last round left a move for later because someone had the scene open.
  const health = () => ({ ...projects.health(), ...(house ? { house: { ...(publicMode ? { stay: house.stay > 0, limited: house.limited > 0, kept: house.kept, unread: house.unread, done: house.done, scenesOpen: house.open > 0, ...(house.stopped ? { stopped: house.stopped } : {}) } : { ...house, scenesOpen: house.open > 0 }), round: rounds } } : {}) });
  return { fetch, /** what was left out because it could not be read, as counts */ health, tidy,
    selfCheck: () => { checking = true; return projects.selfCheck(LIMITS.selfCheckPauseMs, () => closed, rounds); },
    close() { closed = true; for (const stop of [...ends]) stop(); unlock(); } };
}
