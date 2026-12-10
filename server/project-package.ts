// Validate the whole archive before opening its destination folder or publishing files to the library.
import { cablingOf } from "../shared/room-cabling.ts";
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
import { ROOM_SCHEMA, ROOM_PEOPLE_MAX, PERSON_ID, sceneReleases, type RoomCatalog, type RoomLighting, type RoomScene } from "../shared/room.ts";
import { contentShapeOk } from "../shared/room-content.ts";
import { checkFlatScene, validateInstance, validatePeople, validateLighting } from "./room-model.ts";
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
const SCENE_FIELDS = ["schema", "id", "name", "version", "room", "instances", "people"];
/** Optional scene fields this release reads. A field outside both lists comes from a newer release. */
const SCENE_OPTIONAL = ["lighting", "content", "layers"];
/** A scene of the project file, checked. */
export function sceneShape(x: unknown): RoomScene {
  const newer = object(x) ? Object.keys(x).filter((k) => !SCENE_FIELDS.includes(k) && !SCENE_OPTIONAL.includes(k)) : [];
  if (newer.length)
    throw new ProjectError(
      "newer_format",
      "A scene has fields this installation does not know (" + newer.slice(0, 5).map((k) => JSON.stringify(k.slice(0, 40))).join(", ") + "): it was made by a newer Synergon.",
      "Update this installation, then try again.",
    );
  fields(x, [...SCENE_FIELDS, ...SCENE_OPTIONAL], SCENE_FIELDS);
  if (x.schema !== ROOM_SCHEMA) throw invalid("Unsupported scene format.");
  id(x.id);
  name(x.name);
  if (!Number.isSafeInteger(x.version) || (x.version as number) < 0) throw invalid("Invalid source scene revision.");
  fields(x.room, ["width", "height", "depth", "door", "window", "outline"], ["width", "height", "depth", "door", "window"]);
  // id: the opening's id in the scene of parts (TEMPORARY with the flat scene, step 5 pieces D to K)
  fields(x.room.door, ["width", "offset", "wall", "id"], ["width", "offset"]);
  if (x.room.window !== null) fields(x.room.window, ["width", "offset", "wall", "id"], ["width", "offset"]);
  for (const i of array(x.instances, 10000, "instances")) {
    fields(i, ["id", "label", "release", "x", "y", "yaw", "pose"]);
    if (typeof i.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(i.id))
      throw invalid("Invalid scene-local instance ID.");
    name(i.label);
    pin(i.release);
  }
  for (const p of array(x.people, ROOM_PEOPLE_MAX, "people")) {
    fields(p, ["id", "label", "seat", "sit", "stand", "state"], ["id", "label", "state"]);
    if (typeof p.id !== "string" || !PERSON_ID.test(p.id)) throw invalid("Invalid scene-local person ID.");
    name(p.label);
    if ((p.seat === undefined) === (p.stand === undefined)) throw invalid("A person is seated (seat) or standing (stand).");
    if (p.seat !== undefined && typeof p.seat !== "string") throw invalid("Invalid seat of a person.");
    if (p.sit !== undefined && p.seat === undefined) throw invalid("A person on a chair (sit) names its chair (seat).");
    const s = p.state;
    fields(
      s,
      ["style", "sex", "tone", "glasses", "headset", "preset", "body", "posture", "aims"],
      ["style", "sex", "tone", "glasses", "headset", "preset", "body", "posture"],
    );
    if (
      !["clay", "dressed"].includes(String(s.style)) ||
      !["male", "female"].includes(String(s.sex)) ||
      typeof s.glasses !== "boolean" ||
      typeof s.headset !== "boolean" ||
      typeof s.tone !== "string" ||
      typeof s.posture !== "string" ||
      !(s.preset === null || typeof s.preset === "string") ||
      !object(s.body) ||
      Object.values(s.body).some((v) => !Number.isFinite(v))
    )
      throw invalid("Invalid operator configuration.");
    if (s.aims !== undefined) {
      if (p.stand !== undefined) throw invalid("A standing person's aims belong to its stand.");
      fields(s.aims, ["look", "left_hand", "right_hand", "left_foot", "right_foot"], []);
      for (const [key, aim] of Object.entries(s.aims)) {
        if (key === "look") {
          if (typeof aim !== "string") throw invalid("Invalid gaze target.");
          continue;
        }
        const hand = key.endsWith("hand");
        if (!object(aim)) throw invalid("Invalid operator aim.");
        if (aim.mode === (hand ? "rest" : "floor")) fields(aim, ["mode"]);
        else {
          fields(aim, ["mode", "target"]);
          if (!(hand ? ["point", "touch"] : ["on"]).includes(String(aim.mode)) || typeof aim.target !== "string")
            throw invalid("Invalid operator limb target.");
        }
      }
    }
    if (p.sit !== undefined) {
      // a person seated in a plain chair: the release whose person packages draw it, and its aims at the scene
      const sit = p.sit;
      fields(sit, ["release", "aims"], ["release"]);
      pin(sit.release);
      if (s.aims !== undefined) throw invalid("The aims of a person on a chair belong to its sit.");
      if (sit.aims !== undefined) {
        fields(sit.aims, ["look", "left_hand", "right_hand"], []);
        const member = (t: unknown) => {
          fields(t, ["instance", "member"]);
          if (typeof (t as Record<string, unknown>).instance !== "string" || typeof (t as Record<string, unknown>).member !== "string") throw invalid("Invalid target of a person on a chair.");
        };
        const look = (sit.aims as Record<string, unknown>).look;
        if (look !== undefined) { if (object(look) && "person" in look) { fields(look, ["person"]); if (typeof look.person !== "string") throw invalid("Invalid person target."); } else member(look); }
        for (const k of ["left_hand", "right_hand"]) {
          const h = (sit.aims as Record<string, unknown>)[k];
          if (h === undefined) continue;
          if (!object(h)) throw invalid("Invalid hand of a person on a chair.");
          if (h.mode === "armrest" || h.mode === "lap") fields(h, ["mode"]);
          else { fields(h, ["mode", "target"]); if (!["rest", "point", "touch"].includes(String(h.mode))) throw invalid("Invalid hand of a person on a chair."); member(h.target); }
        }
      }
    }
    if (p.stand !== undefined) {
      const st = p.stand;
      fields(st, ["x", "y", "heading", "release", "aims"], ["x", "y", "heading", "release"]);
      if (![st.x, st.y, st.heading].every(Number.isFinite)) throw invalid("Invalid standing spot.");
      pin(st.release);
      if (st.aims !== undefined) {
        fields(st.aims, ["look", "left_hand", "right_hand"], []);
        const target = (t: unknown) => {
          if (object(t) && "person" in t) { fields(t, ["person"]); if (typeof t.person !== "string") throw invalid("Invalid person target."); return; }
          fields(t, ["instance", "member"]);
          if (typeof (t as Record<string, unknown>).instance !== "string" || typeof (t as Record<string, unknown>).member !== "string") throw invalid("Invalid standing target.");
        };
        if (st.aims.look !== undefined) target(st.aims.look);
        for (const k of ["left_hand", "right_hand"]) {
          const h = (st.aims as Record<string, unknown>)[k];
          if (h === undefined) continue;
          if (!object(h)) throw invalid("Invalid standing hand.");
          if (h.mode === "rest") fields(h, ["mode"]);
          else { fields(h, ["mode", "target"]); if (h.mode !== "point") throw invalid("Invalid standing hand."); target(h.target); }
        }
      }
    }
  }
  if (x.lighting !== undefined) {
    if (!object(x.lighting)) throw invalid("Invalid scene lighting.");
    try {
      validateLighting(x.lighting as unknown as RoomLighting, x.room.height as number);
    } catch (e) {
      throw invalid("Invalid scene lighting: " + (e instanceof Error ? e.message : String(e)));
    }
  }
  if (x.content !== undefined && !contentShapeOk(x.content)) throw invalid("Invalid live screen content.");
  if (x.layers !== undefined && (!object(x.layers) || Object.values(x.layers).some(l => !object(l)) || cablingOf({ layers: x.layers as Record<string, unknown> }) === null)) throw invalid("Invalid scene layers.");
  // checks dimensional bounds, finite transforms, poses, occupancy and unique instance IDs (flat until piece K's /2)
  checkFlatScene({ ...(x as unknown as RoomScene), version: 0 });
  return x as unknown as RoomScene;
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
  const scenes = array(x.scenes, 1000, "scenes").map(sceneShape);
  if (!scenes.length) throw invalid("A project must contain a scene.");
  unique(scenes, (s) => s.id, "scene ID");
  const sceneIds = new Set(scenes.map((s) => s.id));
  const versions = array(x.versions, 10000, "versions").map((v) => {
    // a version may carry the releases it named where it came from (a release that does not know them exports the stored file as
    // it is): they are not part of a package, and go
    fields(v, ["id", "name", "scene", "pins"], ["id", "name", "scene"]);
    id(v.id);
    name(v.name);
    if (!sceneIds.has(sceneShape(v.scene).id)) throw invalid("A named version references an unknown scene.");
    delete v.pins;
    return v as unknown as NamedVersion;
  });
  unique(versions, (v) => v.id, "named version ID");
  return x as unknown as ProjectSnapshot;
}
export function projectPins(p: ProjectSnapshot, assessmentPins: string[]) {
  return [
    ...new Set(
      [...p.scenes, ...p.versions.map((v) => v.scene)]
        .flatMap((s) => sceneReleases(s.instances, s.people))
        .concat(assessmentPins),
    ),
  ].sort();
}
export function makePackage(
  p: ProjectSnapshot,
  assessmentPins: string[],
  catalog: RoomCatalog,
  mode: ReleaseMode,
  modes: Record<string, ReleaseMode>,
): ProjectPackage {
  const pins = projectPins(p, assessmentPins);
  if (
    !["embed", "link"].includes(mode) ||
    !object(modes) ||
    Object.entries(modes).some(([k, v]) => !pins.includes(k) || !["embed", "link"].includes(v))
  )
    throw invalid("Specify embed or link for project release pins only.");
  const dependencies = pins.map((pin): ProjectDependency => {
    if (!catalog.releases.some((r) => r.id === pin)) throw unavailable(pin);
    const allowed = catalog.transfer?.describe(pin).redistributable === true;
    const choice = modes[pin] ?? (allowed ? mode : "link");
    if (choice === "link") return { pin, mode: "link" };
    if (!allowed) throw restricted(pin);
    // its release record travels with it, so that the receiving installation can lock and open its scenes on it
    const release = catalog.editions.of(pin);
    return { pin, mode: "embed", files: catalog.transfer!.pack(pin), ...(release && { release }) };
  });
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
export function inspectPackage(raw: unknown) {
  fields(raw, ["format", "project", "dependencies"]);
  if (raw.format !== PROJECT_FORMAT)
    throw new ProjectError(
      "unsupported_format",
      "Expected " + PROJECT_FORMAT + ".",
      "Export with a compatible project format.",
    );
  const project = snapshot(raw.project);
  const dependencies = array(raw.dependencies, 1000, "dependencies").map((d): ProjectDependency => {
    if (!object(d)) throw invalid("Malformed dependency record.");
    const key = pin(d.pin);
    if (d.mode === "link") {
      fields(d, ["mode", "pin"]);
      return { pin: key, mode: "link" };
    }
    fields(d, ["mode", "pin", "files", "release"], ["mode", "pin", "files"]);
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
    if (d.release !== undefined && !object(d.release)) throw invalid("Invalid release record for " + key + ".");
    return { pin: key, mode: "embed", files: d.files as ReleaseFiles, ...(d.release !== undefined && { release: d.release }) };
  });
  unique(dependencies, (d) => d.pin, "release declaration");
  return { project, dependencies };
}
export function resolvePackage(
  project: ProjectSnapshot,
  dependencies: ProjectDependency[],
  assessmentPins: string[],
  catalog: RoomCatalog,
) {
  const required = projectPins(project, assessmentPins);
  const declared = dependencies.map((d) => d.pin).sort();
  if (!isDeepStrictEqual(required, declared))
    throw invalid(
      "Dependencies must match the scenes, versions and assessments. Missing: " +
        required.filter((p) => !declared.includes(p)).join(", ") +
        ". Extra: " +
        declared.filter((p) => !required.includes(p)).join(", "),
    );
  for (const d of dependencies) {
    if (d.mode === "link" && !catalog.releases.some((r) => r.id === d.pin)) throw unavailable(d.pin);
    if (
      d.mode === "embed" &&
      catalog.releases.some((r) => r.id === d.pin) &&
      !catalog.transfer?.describe(d.pin).redistributable
    )
      throw restricted(d.pin);
  }
  const entries = dependencies.filter((d) => d.mode === "embed");
  if (entries.length && !catalog.transfer)
    throw new ProjectError(
      "missing_resolver",
      "No embedded release resolver is available.",
      "Use an installation supporting embedded room releases.",
    );
  try {
    const prepared = entries.length ? catalog.transfer!.prepare(entries) : { catalog, commit: (): { pin: string; why: string }[] => [] };
    for (const scene of [...project.scenes, ...project.versions.map((v) => v.scene)]) {
      for (const item of scene.instances) validateInstance(scene, prepared.catalog, item);
      validatePeople({ room: scene.room, assets: scene.instances, people: scene.people }, prepared.catalog);
      for (const p of scene.people) {
        const host = p.seat !== undefined ? scene.instances.find((i) => i.id === p.seat)! : null;
        const eye = host && p.sit ? prepared.catalog.chairEye?.(host, p.sit.release, p.state, {}) : host ? prepared.catalog.eye?.(host, p.state) : prepared.catalog.standEye?.(p.stand!, p.state, {});
        if (!eye || !eye.every(Number.isFinite)) throw invalid("The saved person " + p.id + " must resolve to a finite eye.");
      }
    }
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
