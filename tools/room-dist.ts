// Build the public release: the homepage, the room editor, the agent guide, the built-in asset editions and the
// public screening source. The local room service, its data directory and project stores are never opened by this build.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { loadChecks } from "../server/assess.ts";
import { assetRoles, loadRoomLibrary } from "../server/room-library.ts";
import { releaseLibrary } from "../server/room-public-library.ts";
import { frameSrcMeta } from "../server/live-apps.ts";
import { SCENE_FORMAT } from "../shared/scene.ts";
import { room as roomPart } from "../shared/scene.ts";
import { runtimeParams } from "./bundle.ts";
import { demoFiles } from "./demo-files.ts";
import { ROOT } from "./timeline.ts";

/** `revision`: the release the page says it is of, compared with the server's on every open (viewer/release-entry.js). */
export async function buildRoomRelease(out: string, revision?: string) {
  const view = join(ROOT, "viewer");
  const bundle = await Bun.build({
    entrypoints: [join(view, "src", "room-app.ts")], target: "browser", format: "esm", splitting: true, minify: true,
    naming: { entry: "room-entry.[ext]", chunk: "room-[hash].[ext]" }, plugins: [runtimeParams],
  });
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  for (const file of bundle.outputs) writeFileSync(join(out, basename(file.path)), new Uint8Array(await file.arrayBuffer()));
  for (const file of ["release-entry.js", "room.css", "room-view.css"]) copyFileSync(join(view, file), join(out, file));
  // The homepage's own small script and its story pictures.
  const home = await Bun.build({ entrypoints: [join(view, "src", "home.ts")], target: "browser", format: "esm", minify: true, naming: { entry: "home.[ext]" } });
  if (!home.success) throw new Error(home.logs.map(String).join("\n"));
  writeFileSync(join(out, "home.js"), new Uint8Array(await home.outputs[0].arrayBuffer()));
  mkdirSync(join(out, "home"), { recursive: true });
  for (const file of readdirSync(join(view, "home"))) if (/\.(jpg|avif)$/.test(file)) copyFileSync(join(view, "home", file), join(out, "home", file));
  // A tag from the bytes of every page script and stylesheet: a new release gets new addresses, so browsers
  // that cached the previous scripts (they are not marked no-cache) load the new ones.
  const tagged = ["release-entry.js", "room-entry.js", "home.js", "room.css", "room-view.css"].filter(f => existsSync(join(out, f)));
  const tag = createHash("sha256").update(tagged.map(f => readFileSync(join(out, f))).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0))).digest("hex").slice(0, 12);
  const page = readFileSync(join(view, "room.html"), "utf8");
  if (!page.includes('src="/room-entry.js"')) throw new Error("viewer/room.html does not load /room-entry.js");
  if ((page.match(/<head>/g) ?? []).length !== 1) throw new Error("viewer/room.html needs exactly one <head>");
  // Live screen content: frames may load only the apps' origins and the allowed sites (a framed page cannot navigate
  // its frame anywhere else). Caddy serves these files as they are, so the policy is a meta tag.
  // The scripts a scene page runs at once (the room app and what it imports statically) are asked for with the page,
  // not one import level after another; a page that is not a scene page ignores them (they are cached for later).
  // ... and the 3D view's chunk, which a scene page opens at once (found by the canvas label it sets)
  const orbit = bundle.outputs.map(o => basename(o.path)).find(f => f !== "room-entry.js" && readFileSync(join(out, f), "utf8").includes("Orbiting 3D room layout"));
  const preload = [...new Set([...staticChunks(out, "room-entry.js"), ...(orbit ? staticChunks(out, orbit) : [])])].map(f => "/" + f + (f === "room-entry.js" ? "?v=" + tag : "")).join(" ");
  if (!page.includes("\n  <script>/* A scene page")) throw new Error("viewer/room.html lacks the scene page's early script");
  writeFileSync(join(out, "index.html"), page.replace("<head>", "<head>\n" + frameSrcMeta() + (revision ? '\n<meta name="synergon-release" content="' + revision.replace(/[^\w. -]/g, "") + '">' : "")).replace("\n  <script>/* A scene page", '\n  <script data-preload="' + preload + '">/* A scene page')
    .replace('src="/room-entry.js"', 'src="/release-entry.js?v=' + tag + '"'));
  // One guide for both installations; its local-only section says so itself.
  copyFileSync(join(view, "room-guide.txt"), join(out, "llms.txt"));
  const guide = "workstation-screening.md", source = join(ROOT, "wiki", "85-standards", guide);
  // The viewing check's pages go beside it: the server reads its copy (server/standards/checks), the site serves the
  // other. A release is not built from a page that is not a valid check.
  const checks = join(ROOT, "wiki", "85-standards", "checks"), pages = loadChecks(checks).map(c => c.id + ".md");
  for (const folder of ["standards", "server/standards"]) {
    mkdirSync(join(out, folder, "checks"), { recursive: true });
    copyFileSync(source, join(out, folder, guide));
    for (const page of pages) copyFileSync(join(checks, page), join(out, folder, "checks", page));
  }
  const tmp = mkdtempSync(join(tmpdir(), "synergon-room-assets-"));
  try {
    // the library keeps earlier builds in <dirname(buildDir)>/library-archive: inside this release's own temporary folder,
    // so a release ships only its own editions (scenes pinned to earlier ones resolve from the server's own archive);
    // with tmp itself as buildDir that archive was the system temp folder, shared by every checkout on the machine
    const { catalog, files, onDisk, shipped } = await loadRoomLibrary(join(tmp, "build"));
    const pins = catalog.releases.map(({ id, digest }) => ({ id, digest }));
    if (!catalog.releases.some(r => r.kind === "station")) throw new Error("No built-in station edition for the public release");
    for (const { id } of pins) if (!catalog.transfer?.describe(id).redistributable)
      throw new Error("The public release requires a redistributable edition: " + id);
    // The server serves these files under /api/library/ (the operator's packages at an address of their own). They lie in the
    // folder that Caddy never hands out: under /library/ every file had a second address, and one without the server's limits.
    for (const [name, bytes] of onDisk()) {
      const dest = join(releaseLibrary(out), name);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes);
    }
    writeFileSync(join(out, "server", "room-catalog.json"), JSON.stringify(pins));
    // the release of each edition it ships (component library step 4), which the server keeps and verifies the scenes' pins by
    writeFileSync(join(out, "server", "room-releases.json"), JSON.stringify(shipped));
    // what each asset is (its roles, and what the server reads of it beside them), for the public server, which never
    // reads assets/ (server/room-public-library.ts)
    writeFileSync(join(out, "server", "room-roles.json"), JSON.stringify(assetRoles()));
    // what Open demo will load, for the homepage to fetch ahead (viewer/src/home-prefetch.ts)
    const demo = demoFiles(catalog, files).map(url => url.replace(/^\/library\//, "/api/library/"));      // where the public server has them
    if (demo.length < 60) throw new Error("the homepage's list of the demo's files has only " + demo.length + " entries");
    writeFileSync(join(out, "home", "demo-files.json"), JSON.stringify(demo));
    return { format: SCENE_FORMAT, releases: pins };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** A bundle file and every chunk it imports statically, transitively (minified ESM: `import{...}from"./x.js"`). */
export function staticChunks(dir: string, entry: string): Set<string> {
  const seen = new Set<string>(), queue = [entry];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file) || !existsSync(join(dir, file))) continue;
    seen.add(file);
    for (const m of readFileSync(join(dir, file), "utf8").matchAll(/(?:^|[;}\n])\s*import\s*(?:[\w$*{}\s,]+from\s*)?"\.\/([\w.-]+\.js)"/g)) queue.push(m[1]!);
  }
  return seen;
}

/** Exercise writes only on the fresh loopback installation started by tools/dist.ts. */
export async function verifyDisposableRoom(origin: string, room: Awaited<ReturnType<typeof buildRoomRelease>>) {
  if (new URL(origin).hostname !== "127.0.0.1") throw new Error("The writable room smoke test requires a loopback preview");
  const endpoint = origin + "/api/", headers = { "x-synergon": "1", "content-type": "application/json", origin, "x-synergon-probe": "1" };
  async function call(path: string, payload?: unknown) {
    const response = await fetch(endpoint + path, { headers, ...(payload === undefined ? {} : { method: "POST", body: JSON.stringify(payload) }) });
    if (!response.ok) throw new Error("room smoke: " + path + " HTTP " + response.status + " " + (await response.text()).slice(0, 400));
    return response.json();
  }
  const project = (id: string, args = {}) => fetch(endpoint + "projects/command", { method: "POST", headers, body: JSON.stringify({ id, args }) });
  const made = await project("workspace.create", { name: "Release check (temporary)", template: "demo" });
  const created = made.ok ? await made.json() : await made.text();
  if (typeof created?.scene !== "string" || typeof created.workspace !== "string") throw new Error("public workspace.create failed: HTTP " + made.status + " " + JSON.stringify(created).slice(0, 400));
  const { workspace: ws, scene: id } = created;
  const tree = await call("workspaces/" + ws);
  if (!tree.projects?.some((p: { scenes: { id: string }[] }) => p.scenes.some(s => s.id === id))) throw new Error("the new workspace's tree lacks its scene");
  const meta = await call("scenes/" + id + "/meta");
  if (meta.workspace?.id !== ws || typeof meta.project?.id !== "string") throw new Error("scene meta does not name its workspace and project");
  // A visitor's workspace opens only from its own links: no public listing may name it, its projects or its scenes.
  const listed = await call("workspaces");
  if (listed.workspaces.some((w: { id: string }) => w.id === ws)) throw new Error("the public workspace list shows a visitor's workspace");
  for (const [what, answer] of [["GET /api/projects", await fetch(endpoint + "projects", { headers })], ["project.list", await project("project.list")]] as const) {
    const text = await answer.text();
    if (answer.ok && (text.includes(ws) || text.includes(meta.project.id))) throw new Error(what + " lists a visitor's workspace and project on the public server");
  }
  const apply = (command: string, args = {}) => call("scenes/" + id + "/command", { id: command, args });
  // a wider room (the demo's people and assets stay inside it; a narrower one could be refused for leaving them outside)
  const wider = roomPart(await call("scenes/" + id + "/state")).width + 1;
  const moved = await apply("room.set", { width: wider });
  const saved = await call("scenes/" + id + "/state");
  if (!moved.ok || saved.version !== 1 || roomPart(saved).width !== wider) throw new Error("public room edit was not persisted");
  const profile = await apply("assessment.profiles");
  if (!profile.ok || !profile.result.profiles?.length || profile.result.profiles.some((p: {id:string}) => p.id === "customer-layout"))
    throw new Error("public room assessment profile directory failed or exposed customer profile");
  const assessment = await apply("assessment.run");
  if (!assessment.ok) throw new Error("public assessment failed: " + JSON.stringify(assessment.error));
  const customer = await apply("assessment.configure", { profile: "customer-layout" });
  if (customer.ok || customer.error?.code !== "local_only") throw new Error("public server accepted a private customer profile");
  // The viewing check: answered from the model, never an edit, in honest words; and its public cap holds.
  // (First a pause: the public server takes ten writes a second from one network block, and this probe sends more than ten.)
  await Bun.sleep(1100);
  const viewing = await apply("assessment.check", { viewer: "station-b", target: "station-b/S_mon_screen" });
  const told = viewing.ok ? String(viewing.result?.text) : "";
  if (!viewing.ok || viewing.recorded !== null || viewing.version !== saved.version || viewing.result.counts?.findings !== 3 || viewing.result.counts.acceptedChecks !== 0 ||
    !told.startsWith("seat 2 → seat 2/S_mon_screen · ") || !told.includes("draft check, not accepted by a person") || !told.includes("review guidance, not a requirement"))
    throw new Error("public viewing check failed: " + JSON.stringify(viewing.error ?? told).slice(0, 400));
  const judging = (reply: unknown) => JSON.stringify(reply).replaceAll("review guidance, not a requirement", "").replaceAll("nothing verified on site", "")
    .match(/\b(compliant|compliance|complies|pass|passed|passes|fail|failed|meets|satisfies|acceptable|approved|requirement|verified)\b/i);
  const loose = judging(viewing.result);
  if (loose) throw new Error("the public viewing check's reply uses the word " + loose[0]);
  if ((await call("scenes/" + id + "/state")).version !== saved.version) throw new Error("the viewing check changed the scene");
  const display = (await call("catalog")).releases.find((r: { kind: string; retained?: boolean }) => r.kind === "display" && !r.retained);
  // the demo has three targets for a seat (its main display and two displays): two more displays make five
  // (the first of them with an id a visitor might choose: an id is named in the data, never in a sentence)
  const HOSTILE = "compliant-passes-meets-requirement";
  const third = await apply("parts.add", { release: display.id, part: HOSTILE, x: 1, y: 1 });
  const named = await apply("assessment.check", { viewer: "station-b", target: HOSTILE });
  const sentences = named.ok ? [named.result.text, named.result.method, ...named.result.notAssessed.flatMap((n: { what: string; why: string }) => [n.what, n.why])] : [];
  if (!named.ok || !Object.values(named.result.handles ?? {}).includes(HOSTILE) || sentences.some(s => s.includes(HOSTILE)) || judging(sentences))
    throw new Error("the public viewing check names a caller's id in a sentence: " + JSON.stringify(named.error ?? judging(sentences)?.[0] ?? HOSTILE));
  const fourth = await apply("parts.add", { release: display.id, part: "release-check-display-2", x: 1, y: 2 });
  const capped = await apply("assessment.check");
  if (!third.ok || !fourth.ok || capped.ok || capped.error?.code !== "public_limit") throw new Error("the public viewing check did not refuse a fifth target for one seat: " + JSON.stringify(capped.error ?? capped.result?.counts));
  for (const [local, args] of Object.entries({
    "project.record": { project: meta.project.id, markdown: "# Check\n", previous: "" }, "project.save": { project: meta.project.id, scene: id, name: "Check" },
    "project.export": { project: meta.project.id }, "project.import": { package: {} },
  })) {
    const refused = await project(local, args);
    if (refused.status !== 403) throw new Error("public server accepted the local command " + local + " (HTTP " + refused.status + ")");
  }
  const commands = await call("commands");
  if (commands.commands.some((c: {id:string})=> c.id.startsWith("project."))) throw new Error("project commands in the scene command catalogue");
  const { releases } = await call("catalog");
  if (!room.releases.every(pin => releases.some((r: {id:string}) => r.id === pin.id))) throw new Error("public catalog pin mismatch");
  const pinned = releases.find((r: { modelUrl: string }) => r.modelUrl);
  if (!pinned?.modelUrl.startsWith("/api/library/") || !(await fetch(origin + pinned.modelUrl, { headers })).ok) throw new Error("library files are not served under /api/library/");
  if ((await fetch(origin + pinned.modelUrl.replace("/api/", "/"), { headers, redirect: "manual" })).status !== 404) throw new Error("library files have a second address, without the server's limits: /library/");
  const page = await (await fetch(origin + "/", { headers })).text();
  if (page.split("Content-Security-Policy").length !== 2 || !page.includes("<head>\n" + frameSrcMeta()))
    throw new Error("index.html lacks the frame-src meta tag of server/live-apps.json right after <head>, or has another policy");
  const catalogFile = await fetch(origin + "/server/room-catalog.json", { headers, redirect: "manual" });
  if (catalogFile.status !== 404) throw new Error("server catalog file is downloadable");
  for (const file of ["standards/workstation-screening.md", "wiki/85-standards/workstation-screening.html", "standards/checks/nureg0700r4.11.3.1.2-1.md", "wiki/85-standards/checks/nureg0700r4.11.3.1.2-1.html"]) {
    if (!(await fetch(origin + "/" + file)).ok) throw new Error("missing screening source " + file);
  }
  return { workspace: ws, scene: id };
}
