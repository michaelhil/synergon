import { configureOperator,operatorOptions } from "./room-person-controls.ts";
// Exact-release resolver shared by the local editor, portable projects and the production runtime.
// All geometry, measurements and downloads are derived from the same verified file inventory.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join,posix } from "node:path";
import { verifyReleaseFiles } from "./room-release-files.ts";
import { addEmbedded, memoryEditions, stagedEditions } from "./room-releases.ts";
import type { Manifest } from "../shared/manifest.ts";
import { componentAdjustments } from "../shared/component-adjustments.ts";
import { assetFromFiles, labelOf, type AssetInfo } from "../shared/asset-info.ts";
import { defaultPerson, packageOf, seated, seatedOnChair, standing } from "../shared/person.ts";
import { chairMissing } from "../viewer/src/person/chair-binding.ts";
import { modelAimReport, rigMissing } from "../viewer/src/person/rig-binding.ts";
import { roomToPackage, packageToRoom } from "../viewer/src/person/standing.ts";
import { quatRotate } from "../shared/math.ts";
import { KINDS, roomVector, type RoomCarried, type RoomEditions } from "../shared/room.ts";
import { worldFrames } from "../shared/kinematics.ts";
import { bodyOf, ergonomics, readPackage, type PersonPackage } from "../shared/person-model.ts";
import type { RoomCatalog, RoomInstance, RoomPoint, RoomPort, RoomRelease, StandPoints, StandSpot } from "../shared/room.ts";
import type { PersonState } from "../shared/person-state.ts";
import { LIVE, type SurfaceInfo } from "../shared/room-content.ts";
import { oneLine } from "../shared/room-cabling.ts";

type Payload = Map<string, Buffer>;
type Embedded = { pin: string; files: Record<string,string>; release?: unknown };
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const pinFormat = /^([a-z0-9][a-z0-9._-]{0,95})@([a-zA-Z0-9][a-zA-Z0-9._-]{0,95})#([0-9a-f]{64})$/;
const required = (files: Payload, path: string) => {
  const data = files.get(path);
  if (!data) throw new Error("Release is missing " + path);
  return data;
};
const safePath = (s: string) => s.length <= 320 && s.split("/").every(p => /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(p));
/** The folder of a station's person packages inside its release. */
export const PEOPLE = "manikin/";
/** Where a file of a release is served: person packages under their own digest, everything else under the release's. */
/** A file that a browser loads for a person. Not the number records (manikin/params/): the viewer holds them in its own bundle, and
 *  any change to one of them would give every person file a new address, for every browser to download again. */
const isPeople = (path: string) => path.startsWith(PEOPLE) && !path.startsWith(PEOPLE + "params/");
export const servedAt = (release: Pick<RoomRelease,"modelUrl"|"peopleUrl">, path: string) =>
  release.peopleUrl && isPeople(path) ? release.peopleUrl + path.slice(PEOPLE.length) : release.modelUrl.replace(/model\.glb$/, "") + path;
const relative = (p: number[], a: RoomPoint): RoomPoint => [p[0]-a[0], p[1]-a[1], p[2]-a[2]];
const PORT_DIRS = ["in","out","both"], PORT_WIRING = ["cord","fixed","both"];
const amount = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);
/** What each asset is, keyed by asset (assets/<asset>/component.toml): its roles, the first its kind; and what Synergon reads
 *  of it beside them, its [carried.synergon] table. */
export type Roles = Record<string, { roles: readonly string[]; carried?: RoomCarried }>;
const words = (x: unknown) => Array.isArray(x) && x.every(w => typeof w === "string");
/** An asset's carried table as this installation reads it: its known keys, each of its shape; anything else is refused. */
function carriedOf(asset: string, c: RoomCarried | undefined): RoomCarried | undefined {
  if (c === undefined) return undefined;
  const located = c["located-by"], ok = typeof c === "object" && c !== null && Object.keys(c).every(k => k === "display-centre" || k === "located-by") &&
    (c["display-centre"] === undefined || typeof c["display-centre"] === "string") &&
    (located === undefined || (typeof located === "object" && located !== null && Object.values(located).every(words)));
  if (!ok) throw new Error("What this installation reads of " + asset + " beside its roles is malformed: " + JSON.stringify(c).slice(0, 200));
  return structuredClone(c);
}
const VARIANTS = new Map([["wall-mounted", "wall"], ["freestanding", "freestanding"]]);

/** The release's ports: every manifest datum with a port (generator/assemble.ts writes them), checked, since a transferred
 *  project embeds its manifests; wiring defaults to cord and count to 1. */
function portsOf(manifest: Manifest, pin: string): RoomPort[] {
  return manifest.datums.flatMap(({id,label,port}) => {
    if (port === undefined) return [];
    const {class:kind,dir,wiring = "cord",count = 1,load,rating} = port;
    if (typeof kind !== "string" || !/^[a-z]+\.[a-z0-9-]+$/.test(kind) || !PORT_DIRS.includes(dir) || !PORT_WIRING.includes(wiring) ||
      !Number.isInteger(count) || count < 1 || count > 1000 || !amount(load) || !amount(rating))
      throw new Error("Invalid port " + id + " in " + pin);
    return [{id,label:oneLine(label) || id,class:kind,dir,wiring,count,...(load !== undefined ? {load} : {}),...(rating !== undefined ? {rating} : {})}];
  });
}

/** The S_ screens of a GLB with their node-local extents, from the POSITION accessors' min and max (mandatory in
 *  glTF) over all primitives of the node's own mesh. A screen node without a mesh is not a content target. */
function screenExtents(glb: Buffer) {
  const length = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + length).toString());
  const out: { id: string; min: RoomPoint; max: RoomPoint }[] = [];
  for (const node of gltf.nodes ?? []) {
    if (typeof node.name !== "string" || !node.name.startsWith("S_") || node.mesh === undefined) continue;
    const min: RoomPoint = [Infinity, Infinity, Infinity], max: RoomPoint = [-Infinity, -Infinity, -Infinity];
    for (const p of gltf.meshes?.[node.mesh]?.primitives ?? []) {
      const a = gltf.accessors?.[p.attributes?.POSITION];
      if (!Array.isArray(a?.min) || !Array.isArray(a?.max)) continue;
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], a.min[k]); max[k] = Math.max(max[k], a.max[k]); }
    }
    if ([...min, ...max].every(Number.isFinite)) out.push({ id: node.name, min, max });
  }
  return out;
}

export function releaseInventory(payload: Payload) {
  const entries = [...payload].filter(([p]) => p !== "inventory.json").map(([path,bytes]) => {
    if (!safePath(path)) throw new Error("Invalid release path " + path);
    return { path, sha256: hash(bytes) };
  }).sort((a,b) => a.path < b.path ? -1 : 1);
  const bytes = Buffer.from(JSON.stringify(entries));
  return { bytes, digest:hash(bytes) };
}

function prepareSource(pin:string, payload:Payload, at:string, known:Roles) {
  const identity = pinFormat.exec(pin);
  if (!identity) throw new Error("Invalid release pin " + pin);
  const [, asset, version, digest] = identity, edition = asset + "@" + version, facts = Object.hasOwn(known,asset) ? known[asset] : undefined, roles = facts?.roles ?? [];
  const kind = KINDS.find(k => k === roles[0]);
  if (!kind) throw new Error(roles.length ? edition + " is a " + roles[0] + ", which is not a kind this installation places (" + KINDS.join(", ") + ")"
    : "This installation does not know what " + asset + " is, so it cannot open " + edition);
  const inventory = releaseInventory(payload);
  if (inventory.digest !== digest || (payload.has("inventory.json") && !inventory.bytes.equals(required(payload,"inventory.json"))))
    throw new Error("Release inventory or file digest mismatch for " + pin);
  verifyReleaseFiles(payload);
  const manifest: Manifest & {redistributable?:boolean; rights?:{redistributable?:boolean}} = JSON.parse(required(payload,"manifest.json").toString());
  const glb = required(payload,"model.glb");
  if (manifest.schema !== "synergon-manifest/1" || manifest.asset !== asset || hash(glb) !== manifest.glb.sha256 || manifest.glb.bytes !== glb.length)
    throw new Error("Geometry, manifest or asset identity mismatch for " + pin);
  const packages: Record<string,PersonPackage> = {};
  for (const id of ["operator-m","operator-f","clay-m","clay-f"]) {
    const base = "manikin/" + id + "/", json = payload.get(base + id + ".avatar.json");
    if (!json) continue;
    const avatar = JSON.parse(json.toString());
    const poses = avatar.posesFile ? JSON.parse(required(payload,posix.join(base,avatar.posesFile)).toString()) : undefined;
    packages[id] = readPackage(id, avatar, required(payload,posix.join(base,avatar.glb)), poses);
  }
  // a station seats its person with its own binding and the person packages it carries; only a station's are read
  const station = roles.includes("station"), person = station ? defaultPerson(packages) : null;
  if (station && !person) throw new Error(pin + " is missing its seated operator dependency");
  const people = person ? {packages,defaultPerson:person} : null;
  const carried = carriedOf(asset, facts?.carried);
  const info: AssetInfo = {...assetFromFiles(manifest,glb),releaseDigest:digest,people};
  const anchor = manifest.datums.find(d=>d.id === "D_floor")?.origin as RoomPoint;
  if (!Array.isArray(anchor) || anchor.length !== 3 || !anchor.every(Number.isFinite)) throw new Error(pin + " requires a floor anchor");
  const {min,max} = manifest.totals.bbox;
  if (![min,max].every(p=>p.length === 3 && p.every(Number.isFinite)) || min.some((v,i)=>v>max[i])) throw new Error("Invalid release bounds for " + pin);
  const base = at + digest + "/";
  const adjustments=componentAdjustments(manifest);
  if (manifest.layer !== undefined && (typeof manifest.layer !== "string" || !/^[a-z][a-z0-9-]*$/.test(manifest.layer))) throw new Error("Invalid layer in " + pin);
  const ports = portsOf(manifest,pin), variant = roles.map(r=>VARIANTS.get(r)).find(v=>v);
  // a seat by its roles, sat in only when its build has what its binding reads: a station's own (the rig binding), a plain
  // seat's the chair binding; a release that cannot be sat in says so when a person is seated in it ("has no seat")
  const seat = station ? !rigMissing(manifest).length : roles.includes("seat") && !chairMissing(manifest).length;
  const release: RoomRelease = { id:pin,label:manifest.title,
    kind,roles:[...roles],...(carried ? {carried} : {}),asset,version,digest,
    modelUrl:base+"model.glb",manifestUrl:base+"manifest.json",anchor,frame:manifest.conventions?.frame,seat,...(people ? {people:true} : {}),
    ...(variant ? {variant} : {}),
    members:[...manifest.components,...manifest.surfaces,...manifest.datums,...manifest.joints].map(n=>({
      id:n.id,...(adjustments.has(n.id) ? {controls:adjustments.get(n.id)} : {}),label:people || n.id.startsWith("J_") ? labelOf(info,n.id) : "label" in n ? n.label : n.id,
      kind:n.id.startsWith("D_") ? "datum" : n.id.startsWith("J_") ? "joint" : "part" })),
    joints:manifest.joints.map(({id,type,axis,lower,upper,neutral,locked,evidence,kind})=>({id,label:labelOf(info,id),type,axis,lower,upper,neutral,locked,assumed:evidence==="assumed",...(kind==="control"?{control:true}:{})})),
    footprint:{min:[min[0]-anchor[0],min[1]-anchor[1]],max:[max[0]-anchor[0],max[1]-anchor[1]]},
    ...(manifest.layer ? {layer:manifest.layer} : {}),...(ports.length ? {ports} : {}),
    height:max[2]-anchor[2],
  };
  const screens=screenExtents(glb),surfaceLabels=new Map(manifest.surfaces.map(s=>[s.id,s.label]));
  if (screens.length) release.screens=screens.map(({id,min:lo,max:hi})=>({id,label:(surfaceLabels.get(id) ?? id).replace(/\s*:\s*lit area.*$/i,""),size:[hi[1]-lo[1],hi[2]-lo[2]] as [number,number]}));
  payload.set("inventory.json",inventory.bytes);
  // the person packages have an address of their own: the digest of their files, not the station's
  const peopleFiles=JSON.parse(inventory.bytes.toString()).filter((f:{path:string})=>isPeople(f.path)).map((f:{path:string})=>({...f,path:f.path.slice(PEOPLE.length)}));
  if (people) release.peopleUrl=at+hash(JSON.stringify(peopleFiles))+"/";
  return { release,info,payload,screens,redistributable:manifest.redistributable !== false && manifest.rights?.redistributable !== false };
}
type Source = ReturnType<typeof prepareSource>;

function makeCatalog(sources:Map<string,Source>, editions:RoomEditions): RoomCatalog {
  const resolve = (instance:Pick<RoomInstance,"release">) => {
    const s = sources.get(instance.release);
    if (!s) throw new Error("Install the pinned release " + instance.release);
    return s;
  };
  const stood = (spot:StandSpot,state:PersonState,targets:StandPoints) => {
    const local = (p?:RoomPoint) => p ? roomToPackage(p,spot) : null;
    return standing(resolve({release:spot.release}).info,state,{look:local(targets.look),point:{l:local(targets.left),r:local(targets.right)}});
  };
  return {editions,releases:[...sources.values()].map(s=>s.release), point(instance,member) {
    const {info,release} = resolve(instance), frame = worldFrames(info.nodes,instance.pose)[member];
    if (!frame) throw new Error("Unknown member " + member + " on " + instance.id);
    return relative(frame.t,release.anchor);
  },jointAxesInRoom(instance,joints) {
    const frames=worldFrames(resolve(instance).info.nodes,instance.pose);
    const axes:Record<string,RoomPoint>={};
    for (const joint of joints) {
      const axis=joint.axis, frame=frames[joint.id];
      if (axis?.length===3 && frame)
        axes[joint.id]=roomVector(instance.yaw,quatRotate(frame.q,[axis[0],axis[1],axis[2]]));
    }
    return axes;
  },configureOperator(instance,state,patch) {
    return configureOperator(resolve(instance).info,state,patch);
  },operatorOptions(instance,state) {
    return operatorOptions(resolve(instance).info,state);
  },defaultPerson(instance) {
    const people = resolve(instance).info.people;
    if (!people) throw new Error("This release has no seat");
    return structuredClone(people.defaultPerson);
  },eye(instance,state) {
    const {info,release} = resolve(instance);
    return relative(seated(info,state,instance.pose).eyes.mid,release.anchor);
  },chairEye(chair,releaseId,state,around) {
    const {info,release} = resolve(chair);
    return relative(seatedOnChair(resolve({release:releaseId}).info,info,state,chair.pose,around).eyes.mid,release.anchor);
  },stationReport(instance,state) {
    const {info} = resolve(instance), s = seated(info,state,instance.pose);
    return {numbers:ergonomics(s,info,instance.pose),pose:s.pose,package:packageOf(info.people!,state).id,baked_person:s.body.fitId};
  },chairSeat(chair,releaseId,state,around) {
    const {info} = resolve({release:releaseId}), s = seatedOnChair(info,resolve(chair).info,state,chair.pose,around);
    return {report:s.binding.report,aims:modelAimReport(s.op,s.binding.place),pose:s.pose,package:packageOf(info.people!,state).id,baked_person:s.body.fitId};
  },asset(instance) {
    const s = sources.get(instance.release);
    return s && {manifest:s.info.manifest,nodes:s.info.nodes,anchor:s.release.anchor,roles:s.release.roles};
  },standEye(spot,state,targets) {
    return packageToRoom(stood(spot,state,targets).eyes.mid,spot);
  },standReport(spot,state,targets) {
    const r = stood(spot,state,targets);
    return {above_floor_m:Math.round(r.eyes.mid[1]*1e4)/1e4,report:r.report,pose:"standing: the package's relaxed stand, turned toward its targets",package:packageOf(resolve({release:spot.release}).info.people!,state).id};
  },surfaces(instance) {
    // A screen's sheet lies in its node's y–z plane and faces −x: size is [y, z] of the mesh's local extent, flat when
    // its x extent is under LIVE.flatDepth. facing is in the room frame, centre in the posed asset frame.
    const {info,release,screens} = resolve(instance), frames = worldFrames(info.nodes,instance.pose);
    const labels = new Map(release.members.map(m=>[m.id,m.label]));
    return screens.flatMap(({id,min,max}): SurfaceInfo[] => {
      const frame = frames[id];
      if (!frame) return [];
      const extent = max.map((v,k)=>v-min[k]), middle = max.map((v,k)=>(v+min[k])/2) as RoomPoint;
      const offset = quatRotate(frame.q,middle), facing = roomVector(instance.yaw,quatRotate(frame.q,[-1,0,0]));
      return [{ screen:id, label:(labels.get(id) ?? id).replace(/\s*:\s*lit area$/i,""), size:[extent[1],extent[2]],
        flat:extent[0] < LIVE.flatDepth, facing, centre:relative(frame.t.map((v,k)=>v+offset[k]),release.anchor) }];
    });
  },axes(instance,member) {
    const frame = worldFrames(resolve(instance).info.nodes,instance.pose)[member];
    if (!frame) throw new Error("Unknown member " + member + " on " + instance.id);
    return [[1,0,0],[0,1,0],[0,0,1]].map(v=>roomVector(instance.yaw,quatRotate(frame.q,v as RoomPoint))) as [RoomPoint,RoomPoint,RoomPoint];
  },bodyMeasure(instance,state,measure) {
    const people = resolve(instance).info.people;
    if (!people) return undefined;
    const pkg = packageOf(people,state), value = bodyOf(pkg,state.body).measures[measure];
    return Number.isFinite(value) ? value : undefined;
  },parameter(instance,key) {
    const record = resolve(instance).info.manifest.parameters?.[key];
    if (!record || typeof record.class !== "string") return undefined;
    return { class:record.class, unit:String(record.unit ?? ""), range:typeof record.range === "number" && Number.isFinite(record.range) ? record.range : null };
  }};
}

/** `roles`: what this installation knows of each asset, its roles and what its assessments read of it. */
export function createRoomLibrary(options: {roles:Roles; retainPayload?:boolean; /** the address the files are served under */ at?:string}) {
  const at = options.at ?? "/library/";
  const sources = new Map<string,Source>(), files:Payload = new Map();
  const catalog = makeCatalog(sources, memoryEditions());
  const commit = (source:Source) => {
    const r=source.release;
    if (sources.has(r.id)) return;
    sources.set(r.id,source);catalog.releases.push(r);
    if (options.retainPayload === false) { source.payload.clear(); return; }
    for (const [name,bytes] of source.payload) files.set(servedAt(r,name),bytes);
  };
  const remove = (digest:string) => {
    for (const [pin,s] of sources) if (s.release.digest===digest) {
      sources.delete(pin); catalog.releases.splice(catalog.releases.indexOf(s.release),1);
      for (const name of s.payload.keys()) files.delete(servedAt(s.release,name));
    }
    // another build may have the same person packages, at the same address
    for (const s of sources.values()) for (const [name,bytes] of s.payload) if (name.startsWith(PEOPLE)) files.set(servedAt(s.release,name),bytes);
  };
  const known = (pin:string) => {
    const s=sources.get(pin);
    if (!s) throw new Error("Install the exact release " + pin);
    return s;
  };
  if (options.retainPayload !== false) catalog.transfer = {
    describe(pin) {return {redistributable:known(pin).redistributable};},
    pack(pin) {
      const s=known(pin);
      if (!s.redistributable) throw new Error(pin + " must be linked from an approved installation");
      return Object.fromEntries([...s.payload].map(([p,b])=>[p,b.toString("base64")]));
    },
    prepare(entries:Embedded[]) {
      const union = new Map(sources), staged:Source[]=[];
      for (const {pin,files:encoded} of entries) {
        const payload:Payload = new Map();
        for (const [p,b64] of Object.entries(encoded)) {
          if (!safePath(p) || typeof b64 !== "string") throw new Error("Invalid embedded release file");
          const bytes=Buffer.from(b64,"base64");
          if (bytes.toString("base64") !== b64) throw new Error("Invalid file encoding for " + p);
          payload.set(p,bytes);
        }
        required(payload,"inventory.json");
        const s=prepareSource(pin,payload,at,options.roles);
        if (!s.redistributable) throw new Error(pin+" has restricted embedded files; link the installed release");
        union.set(pin,s);staged.push(s);
      }
      return {catalog:makeCatalog(union,stagedEditions(catalog.editions,entries)),commit() { for (const s of staged) commit(s); return addEmbedded(catalog.editions,entries).skipped; }};
    },
  };
  /** Every file where it lies on a disk: <digest>/<path>, the person packages inside their station's release. */
  function* onDisk():Generator<[string,Buffer]> { for (const s of sources.values()) for (const [name,bytes] of s.payload) yield [s.release.digest+"/"+name,bytes]; }
  return {catalog,files,remove,onDisk,install(pin:string,payload:Payload) {commit(prepareSource(pin,payload,at,options.roles));}};
}

/** The files of one installed edition, checked against its digest (each file's own hash is checked when it is installed). */
export function readInstalledRelease({id,digest}:Pick<RoomRelease,"id"|"digest">, directory:string): Payload {
  if (pinFormat.exec(id)?.[3] !== digest || !digest) throw new Error("Invalid installed release descriptor " + id);
  const root=join(directory,digest), inventory=readFileSync(join(root,"inventory.json"));
  if (hash(inventory)!==digest) throw new Error("Invalid installed inventory " + id);
  const payload:Payload = new Map([["inventory.json",inventory]]);
  for (const f of JSON.parse(inventory.toString())) {
    if (typeof f.path !== "string" || !safePath(f.path)) throw new Error("Invalid installed release filename");
    payload.set(f.path,readFileSync(join(root,f.path)));
  }
  return payload;
}
export function loadInstalledRoomLibrary(descriptors:Pick<RoomRelease,"id"|"digest">[], directory:string, options: {roles:Roles; retainPayload?:boolean}) {
  const library=createRoomLibrary(options);
  for (const pin of descriptors) library.install(pin.id,readInstalledRelease(pin,directory));
  return library;
}
