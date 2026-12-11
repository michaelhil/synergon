// Validate the whole archive before opening its destination folder or publishing files to the library. A package
// (synergon-project/2) carries scenes of parts (synergon-scene/1) and one dependency per release they name: each scene and
// named version is read on import as a stored scene is (parseRoom), on the package's own releases staged on top.
import { isDeepStrictEqual } from "node:util";
import {
  PROJECT_FORMAT,
  type NamedVersion,
  type ProjectDependency,
  type ProjectPackage,
  type ProjectSnapshot,
  type ReleaseFiles,
  type ReleaseMode,
} from "../shared/project.ts";
import type { Pin } from "../shared/components/src/release.ts";
import type { RoomCatalog, RoomLighting } from "../shared/room.ts";
import { contentShapeOk } from "../shared/room-content.ts";
import { room, SCENE_FORMAT, type SceneDoc } from "../shared/scene.ts";
import { formProblems } from "../shared/scene-rules.ts";
import { parseRoom, sceneView, validateAsset, validatePeople, validateLighting } from "./room-model.ts";
import { pinNotice } from "./room-releases.ts";
import { cleanName, isId } from "./names.ts";

export class ProjectError extends Error {
  constructor(
    public code: string,
    message: string,
    public hint = "Check the project command arguments and retry.",
    public status = 422,
  ) {
    super(message);
  }
}
export const invalid = (message: string) =>
  new ProjectError("invalid_project", message, "Correct the listed item and retry with a complete project package.");
export const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
export function fields(x: unknown, allowed: string[], required = allowed): asserts x is Record<string, unknown> {
  if (!object(x) || Object.keys(x).some((k) => !allowed.includes(k)) || required.some((k) => !Object.hasOwn(x, k)))
    throw invalid("Expected fields " + allowed.join(", ") + ".");
}
export function id(value: unknown) {
  if (!isId(value)) throw invalid("Expected a version-4 UUID.");
  return value;
}
export function name(value: unknown) {
  const n = cleanName(value);
  if (n !== value) throw invalid("Use a trimmed, visible name.");
  return n;
}
export function markdown(value: unknown) {
  if (typeof value !== "string" || Buffer.byteLength(value) > 1024 * 1024 || value.includes("\0"))
    throw invalid("project.md must be Markdown text of at most 1 MiB.");
  return value;
}
const pinPattern = /^[a-z0-9][a-z0-9_.-]{0,79}@[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}#[a-f0-9]{64}$/;
function pin(value: unknown) {
  if (typeof value !== "string" || !pinPattern.test(value))
    throw invalid("Invalid exact release ID: " + String(value).slice(0, 180));
  return value;
}
function unique<T>(xs: T[], key: (x: T) => string, what: string) {
  if (new Set(xs.map(key)).size !== xs.length) throw invalid("Duplicate " + what + ".");
}
function array(value: unknown, max: number, desc: string): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw invalid("Expected at most " + max + " " + desc + ".");
  return value;
}
const SCENE_FIELDS = ["format", "id", "name", "version", "lock", "parts"];
/** Optional scene fields this release reads. A field outside both lists comes from a newer release. */
const SCENE_OPTIONAL = ["connections", "lighting", "content", "design"];
const DIGEST = /^[0-9a-f]{64}$/;
function digest(value: unknown) {
  if (typeof value !== "string" || !DIGEST.test(value)) throw invalid("Invalid release digest: " + String(value).slice(0, 80));
  return value;
}
/** A scene of parts of the project file, checked without the library: its fields, the form's rules of its tree and lock
 *  (formProblems), its lighting and its screen content. What needs the releases is checked on import (resolvePackage). */
export function packageScene(x: unknown): SceneDoc {
  // a scene of another form (a flat scene of a release before step 5 has no format word) is refused as that
  if (!object(x) || x.format !== SCENE_FORMAT) throw invalid("Unsupported scene format: a package's scenes are " + SCENE_FORMAT + ".");
  const newer = Object.keys(x).filter((k) => !SCENE_FIELDS.includes(k) && !SCENE_OPTIONAL.includes(k));
  if (newer.length)
    throw new ProjectError(
      "newer_format",
      "A scene has fields this installation does not know (" + newer.slice(0, 5).map((k) => JSON.stringify(k.slice(0, 40))).join(", ") + "): it was made by a newer Synergon.",
      "Update this installation, then try again.",
    );
  fields(x, [...SCENE_FIELDS, ...SCENE_OPTIONAL], SCENE_FIELDS);
  id(x.id);
  name(x.name);
  if (!Number.isSafeInteger(x.version) || (x.version as number) < 0) throw invalid("Invalid source scene revision.");
  if (!object(x.parts)) throw invalid("A scene's parts are a table.");
  const doc = x as unknown as SceneDoc, problems = formProblems(doc);
  if (problems.length) throw invalid("The scene " + x.name + " is not a well-formed scene of parts: " + problems.slice(0, 3).join("; ") + ".");
  if (x.lighting !== undefined) {
    if (!object(x.lighting)) throw invalid("Invalid scene lighting.");
    try {
      validateLighting(x.lighting as unknown as RoomLighting, room(doc).height, room(doc));
    } catch (e) {
      throw invalid("Invalid scene lighting: " + (e instanceof Error ? e.message : String(e)));
    }
  }
  if (x.content !== undefined && !contentShapeOk(x.content)) throw invalid("Invalid live screen content.");
  if (x.design !== undefined && !object(x.design)) throw invalid("Invalid design decisions.");
  return doc;
}
function snapshot(x: unknown): ProjectSnapshot {
  fields(
    x,
    ["id", "name", "markdown", "scenes", "versions", "assessment"],
    ["id", "name", "markdown", "scenes", "versions"],
  );
  id(x.id);
  name(x.name);
  markdown(x.markdown);
  const scenes = array(x.scenes, 1000, "scenes").map(packageScene);
  if (!scenes.length) throw invalid("A project must contain a scene.");
  unique(scenes, (s) => s.id, "scene ID");
  const sceneIds = new Set(scenes.map((s) => s.id));
  const versions = array(x.versions, 10000, "versions").map((v) => {
    fields(v, ["id", "name", "scene"]);
    id(v.id);
    name(v.name);
    if (!sceneIds.has(packageScene(v.scene).id)) throw invalid("A named version references an unknown scene.");
    return v as unknown as NamedVersion;
  });
  unique(versions, (v) => v.id, "named version ID");
  return x as unknown as ProjectSnapshot;
}
/** The scenes of parts of a project: its scenes and its named versions'. */
const sceneDocs = (p: ProjectSnapshot) => [...p.scenes, ...p.versions.map((v) => v.scene)];
/** The lock entries of a project's saved runs (an attachment validateAssessmentAttachment has read): each run stores its
 *  scene of parts. */
export function runLocks(assessment: unknown): Pin[] {
  if (assessment === undefined) return [];
  return (assessment as { runs: { inputs: { scene: SceneDoc } }[] }).runs.flatMap((r) => r.inputs.scene.lock);
}
/** Every release a project names: each lock entry of its scenes, named versions and saved runs, once per release digest,
 *  by release id then digest. */
export function projectReleases(p: ProjectSnapshot, runs: readonly Pin[]): Pin[] {
  const all = new Map<string, Pin>();
  for (const pin of [...sceneDocs(p).flatMap((s) => s.lock), ...runs]) if (!all.has(pin.digest)) all.set(pin.digest, { id: pin.id, digest: pin.digest });
  return [...all.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : 0));
}
const short = (d: string) => d.slice(0, 12);
export function makePackage(
  p: ProjectSnapshot,
  runs: readonly Pin[],
  catalog: RoomCatalog,
  mode: ReleaseMode,
  modes: Record<string, ReleaseMode>,
): ProjectPackage {
  // each release by its build: a release that does not open here, or whose build is not installed, cannot travel
  const releases = projectReleases(p, runs).map((pin) => {
    const r = catalog.editions.open(pin), build = "release" in r ? r.release.build : undefined;
    if (!build || !("release" in r) || !catalog.releases.some((x) => x.id === build)) throw unavailable(pin.id + " (release " + short(pin.digest) + ")");
    return { pin: build, digest: pin.digest, release: r.release };
  });
  const builds = new Set(releases.map((r) => r.pin));
  if (
    !["embed", "link"].includes(mode) ||
    !object(modes) ||
    Object.entries(modes).some(([k, v]) => !builds.has(k) || !["embed", "link"].includes(v))
  )
    throw invalid("Specify embed or link for project release pins only.");
  const dependencies = releases.map(({ pin, digest, release }): ProjectDependency => {
    const allowed = catalog.transfer?.describe(pin).redistributable === true;
    const choice = modes[pin] ?? (allowed ? mode : "link");
    if (choice === "link") return { pin, digest, mode: "link" };
    if (!allowed) throw restricted(pin);
    // its release record travels with it, so that the receiving installation opens the scenes' lock entries on it
    return { pin, digest, mode: "embed", files: catalog.transfer!.pack(pin), release };
  });
  dependencies.sort((a, b) => (a.pin < b.pin ? -1 : a.pin > b.pin ? 1 : a.digest < b.digest ? -1 : 1));
  return { format: PROJECT_FORMAT, project: p, dependencies };
}
const unavailable = (pin: string) =>
  new ProjectError(
    "missing_release",
    "Missing exact release " + pin + ".",
    "Install this pin from an approved library or request an embedded transfer.",
  );
const restricted = (pin: string) =>
  new ProjectError(
    "restricted_release",
    "Embedding is restricted for " + pin + ".",
    "Link this pin and supply its authorized copy on the receiving installation.",
  );
/** A package of another format: one of an earlier Synergon (synergon-project/1, flat scenes) has no reader here. */
function unsupported(format: unknown) {
  const earlier = typeof format === "string" && /^synergon-project\/1$/.test(format);
  return new ProjectError(
    "unsupported_format",
    earlier
      ? "This package was made by an earlier Synergon (synergon-project/1). This installation reads " + PROJECT_FORMAT + " only. Export it again from a current installation."
      : "This is not a project package this installation reads (format " + (typeof format === "string" ? JSON.stringify(format.slice(0, 60)) : "missing") + "). This installation reads " + PROJECT_FORMAT + " only.",
    "Export the project again from a current installation.",
  );
}
export function inspectPackage(raw: unknown) {
  if (!object(raw) || raw.format !== PROJECT_FORMAT) throw unsupported(object(raw) ? raw.format : undefined);
  fields(raw, ["format", "project", "dependencies"]);
  const project = snapshot(raw.project);
  const dependencies = array(raw.dependencies, 1000, "dependencies").map((d): ProjectDependency => {
    if (!object(d)) throw invalid("Malformed dependency record.");
    const key = pin(d.pin), release = digest(d.digest);
    if (d.mode === "link") {
      fields(d, ["mode", "pin", "digest"]);
      return { pin: key, digest: release, mode: "link" };
    }
    fields(d, ["mode", "pin", "digest", "files", "release"]);
    if (
      d.mode !== "embed" ||
      !object(d.files) ||
      !Object.keys(d.files).length ||
      Object.entries(d.files).some(
        ([key, v]) =>
          !/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(key) ||
          key.split("/").some((s) => s.startsWith(".")) ||
          typeof v !== "string",
      )
    )
      throw invalid("Invalid embedded file list for " + key + ".");
    // the record is verified when it is staged (addEmbedded); here it must at least be the release the dependency names
    if (!object(d.release) || d.release.digest !== release || d.release.build !== key)
      throw invalid("The release record embedded for " + key + " is not its release " + short(release) + ".");
    return { pin: key, digest: release, mode: "embed", files: d.files as ReleaseFiles, release: d.release };
  });
  unique(dependencies, (d) => d.digest, "release declaration");
  return { project, dependencies };
}
/** A scene or named version of a package on the releases it brings (`catalog`: the installation's with the package's
 *  staged on top): read as a stored scene is (parseRoom: the form, the frames its locked releases offer, the room's shape,
 *  the lighting), every lock entry opening and its build installed (pinNotice), then its assets' poses, its people's seats
 *  and their eyes on its view. */
function checkScene(doc: SceneDoc, catalog: RoomCatalog) {
  const what = "The scene " + JSON.stringify(doc.name) + " (revision " + doc.version + ")";
  try {
    parseRoom(JSON.stringify({ scene: doc, history: [], historyStart: doc.version }), catalog.editions);
  } catch (e) {
    throw invalid(what + " cannot be read: " + (e instanceof Error ? e.message : String(e)));
  }
  const has = (build: string) => catalog.releases.some((r) => r.id === build);
  const failing = doc.lock.filter((pin) => pinNotice([pin], catalog.editions, has));
  if (failing.length)
    throw new ProjectError(
      "invalid_dependency",
      what + " names releases this installation cannot open with the package: " + failing.slice(0, 3).map((p) => p.id + " " + short(p.digest)).join(", ") + ".",
      "Export again with these releases embedded, or install their exact builds here.",
    );
  const v = sceneView(doc, catalog.editions);
  for (const item of v.assets) validateAsset(v, catalog, item);
  validatePeople(v, catalog);
  for (const p of v.people) {
    const host = p.seat !== undefined ? v.byId.get(p.seat)! : null;
    const eye = host && p.sit ? catalog.chairEye?.(host, p.sit.release, p.state, {}) : host ? catalog.eye?.(host, p.state) : catalog.standEye?.(p.stand!, p.state, {});
    if (!eye || !eye.every(Number.isFinite)) throw invalid("The saved person " + p.id + " must resolve to a finite eye.");
  }
}
export function resolvePackage(
  project: ProjectSnapshot,
  dependencies: ProjectDependency[],
  runs: readonly Pin[],
  catalog: RoomCatalog,
) {
  const required = projectReleases(project, runs), named = new Map(required.map((p) => [p.digest, p]));
  const wanted = required.map((p) => p.digest).sort(), declared = dependencies.map((d) => d.digest).sort();
  if (!isDeepStrictEqual(wanted, declared))
    throw invalid(
      "Dependencies must match the releases the scenes, versions and saved assessments name. Missing: " +
        required.filter((p) => !declared.includes(p.digest)).map((p) => p.id + " " + short(p.digest)).join(", ") +
        ". Extra: " +
        dependencies.filter((d) => !wanted.includes(d.digest)).map((d) => d.pin + " " + short(d.digest)).join(", "),
    );
  for (const d of dependencies) {
    // a linked release must be that exact release here, of that build, and the build installed
    if (d.mode === "link") {
      const r = catalog.editions.open(named.get(d.digest)!);
      if (!("release" in r) || r.release.build !== d.pin || !catalog.releases.some((x) => x.id === d.pin)) throw unavailable(d.pin + " (release " + short(d.digest) + ")");
    }
    if (
      d.mode === "embed" &&
      catalog.releases.some((r) => r.id === d.pin) &&
      !catalog.transfer?.describe(d.pin).redistributable
    )
      throw restricted(d.pin);
  }
  const entries = dependencies.flatMap((d) => (d.mode === "embed" ? [{ pin: d.pin, files: d.files, release: d.release }] : []));
  if (entries.length && !catalog.transfer)
    throw new ProjectError(
      "missing_resolver",
      "No embedded release resolver is available.",
      "Use an installation supporting embedded room releases.",
    );
  try {
    const prepared = entries.length ? catalog.transfer!.prepare(entries) : { catalog, commit: (): { pin: string; why: string }[] => [] };
    for (const scene of sceneDocs(project)) checkScene(scene, prepared.catalog);
    return prepared;
  } catch (e) {
    if (e instanceof ProjectError) throw e;
    throw new ProjectError(
      "invalid_dependency",
      e instanceof Error ? e.message : String(e),
      "Verify pinned file digests, redistribution permission, operator state and pose limits, then export again.",
    );
  }
}
