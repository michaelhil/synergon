import { randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { PROJECT_FORMAT, type ProjectDependency, type ProjectDetail, type ProjectSnapshot, type ProjectSummary, type NamedVersion, type ReleaseFiles, type ReleaseMode, type SceneLocation, type WorkspaceSummary, type WorkspaceTree } from "../shared/project.ts";
import { sceneReleases, type RoomCatalog } from "../shared/room.ts";
import type { Pin } from "../shared/components/src/release.ts";
import { currentBuilds, followDoc } from "./room-builds.ts";
import { dropEmbedded, pinNotice } from "./room-releases.ts";
import { newRoom, parseRoom, recordOf, restoredRecord, RoomError, sceneView, storedRecord, withDoc, type RoomRecord, type RoomTemplate } from "./room-model.ts";
import { lockBuild } from "./scene-lock.ts";
import { view, type Builds } from "../shared/scene-view.ts";
import type { SceneDoc, ScenePart } from "../shared/scene.ts";
import { isId } from "./names.ts";
import { LIMITS } from "./limits.ts";
import { id, inspectPackage, invalid, makePackage, markdown, name, object, ProjectError, projectReleases, resolvePackage, runLocks } from "./project-package.ts";

/** A scene's file: its record, whose scene of parts names the releases it stands on (its lock; step 4's pins beside the
 *  record went into the lock in step 5, D2). */
export interface StoredScene { portableId: string; sourceRevision: number; record: RoomRecord }
/** What one step of the housekeeping did to a stored scene or named version. `renamed`: names that went to a new name on the
 *  way (a release's earlier names). `why`: of one that stays, why (the notice of a release that does not verify here, or
 *  what of it would be lost). */
export interface Renewal { state: "same" | "moved" | "stays" | "unreadable" | "open"; limited: number; renamed?: number; why?: string }
/** What an address /workspaces/{id} of a workspace, project or scene resolves to (see ProjectStore.link). */
export interface LinkTarget { kind:"workspace"|"project"|"scene"; id:string; name:string; path:string; opens:{scene:{id:string;name:string};project:{id:string;name:string};workspace:{id:string;name:string}} }
interface Location extends ProjectSummary { copiedFrom?:string; dir: string; device: number; inode: number; workspaces: string[] }
/** Projects written before workspaces existed belong to this one. */
export const DEFAULT_WORKSPACE = "00000000-0000-4000-8000-000000000001";
/** Demo scenes live here, one per browser, reset to the furnished default each time they are opened. Never listed. */
export const DEMO_WORKSPACE = "00000000-0000-4000-8000-000000000002";
const DEMO = {id:DEMO_WORKSPACE,name:"Demo"};
/** What an open public sandbox may do: navigate and create, nothing that reads or writes files outside the store. */
const PUBLIC_COMMANDS = new Set(["demo.open","workspace.create","workspace.rename","project.list","link.for","project.open","project.create","project.rename","project.scene","scene.rename"]);
const byName = (a:{name:string},b:{name:string}) => a.name.localeCompare(b.name,"en",{numeric:true});
/** "My project" when there is none yet, then the count plus one ("Project 3" beside two others), skipping names in use. */
function nextName(first:string, stem:string, used:string[]) {
  if (!used.length) return first;
  for (let i=used.length+1;;i++) if (!used.includes(stem+" "+i)) return stem+" "+i;
}
/** An entry of a project's embedded.json: a build a package brought along, its release's digest and record. */
type EmbeddedRelease = { pin: string; digest: string; files: ReleaseFiles; release: unknown };
function sameFolder(p:Location) {
  const stat=lstatSync(p.dir,{throwIfNoEntry:false});
  return stat?.isDirectory() && stat.dev===p.device && stat.ino===p.inode;
}
const reserved = new Set(["project.json","project.md","scenes","versions","dependencies","assessment.json","workspaces.json"]);
const mkdir = (dir:string) => mkdirSync(dir,{mode:0o700});
/** What the store could not read and went on without: the kinds counted in /api/health. */
type Kind = "projects"|"scenes"|"workspaces"|"embedded";
/** Asked before anything is created: the public limits of whoever asks; false refuses. Passed down to the store, because
 *  every door ends here: one visitor made 40 of 40 workspaces through the MCP address, where the limit was read from the
 *  JSON-RPC message's own `id` and never found a command's name (data review S4, 2026-12-02). */
export type Allow = () => boolean;
function load(file:string) {
  if (!lstatSync(file).isFile()) throw invalid("Expected a regular file at " + file);
  return readFileSync(file,"utf8");
}
/** Who looks at everything that is written while builds are being deleted (server/housekeeping.ts). */
const watchers = new Set<(text:string)=>void>();
function atom(file:string, content:string) {
  for(const look of watchers) look(content);
  const tmp = join(dirname(file),".write-" + randomUUID());
  const fd = openSync(tmp,"wx",0o600);
  try {
    try { writeFileSync(fd,content); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp,file);
  } finally { rmSync(tmp,{force:true}); }
}
const write = (file:string,v:unknown) => atom(file,JSON.stringify(v));
function retainEmbedded(dir:string, dependencies:ProjectDependency[]) {
  const embedded=dependencies.flatMap((d):EmbeddedRelease[]=>d.mode==="embed"?[{pin:d.pin,digest:d.digest,files:d.files,release:d.release}]:[]);
  if(!embedded.length) return false;
  const file=join(dir,"dependencies","embedded.json");
  const saved:EmbeddedRelease[]=existsSync(file)?JSON.parse(load(file)):[];
  const releases=new Set(saved.map(d=>d.digest));
  const additional=embedded.filter(d=>!releases.has(d.digest));
  if(!additional.length) return false;
  write(file,[...saved,...additional]);
  return true;
}
function safeFolder(raw: unknown) {
  if (typeof raw!=="string" || raw.length>800 || raw.split("/").length>24 || raw.split("/").some(p=>
    !p || p!==p.trim() || p.startsWith(".") || p.length>120 || /[<>:"\\|?*\p{C}]/u.test(p) || reserved.has(p.toLowerCase()))) throw invalid("Choose visible folder names inside the projects directory, for example Client/Study.");
  return raw;
}
const folderLabel = (n:string) => n.replace(/[<>:"\\/|?*\p{C}]/gu,"-").replace(/^\.+/,"").trim() || "Project";
const fileIds = (dir:string) => {
  if (!lstatSync(dir).isDirectory()) throw invalid("Expected a project data directory.");
  return readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile() && f.name.endsWith(".json") && isId(f.name.slice(0,-5))).map(f=>f.name.slice(0,-5)).sort();
};
/** A scene file's text around the record's own (storedRecord). */
const storedText = ({portableId,sourceRevision}:Omit<StoredScene,"record">, record:string) => JSON.stringify({portableId,sourceRevision}).slice(0,-1)+",\"record\":"+record+"}";
/** A stored scene as a package and compare take it: its scene of parts under its portable id, at its source revision. */
const portable = (s:StoredScene):SceneDoc => ({...s.record.doc,id:s.portableId,version:s.sourceRevision});
const notInDemo = () => new ProjectError("not_here","The demo workspace holds only each browser's own demo scene.","Make a workspace with workspace.create and work there.",403);
const missing = (what:string) => new ProjectError("not_found","Unknown " + what + ".","Open the project and choose one of its current IDs.",404);
const conflict = (message:string,hint:string) => new ProjectError("conflict",message,hint,409);
const safeRevision = (value:unknown) => Number.isSafeInteger(value) && Number(value)>=0;
const snapshotOrder = (p:ProjectSnapshot) => ({...p,scenes:[...p.scenes].sort((a,b)=>a.id.localeCompare(b.id)),versions:[...p.versions].sort((a,b)=>a.id.localeCompare(b.id))});

export class ProjectStore {
  private root:string;
  private index = new Map<string,Location>();
  private owners = new Map<string,Location>();
  private problems = new Map<string,Kind>();
  private logged = new Set<string>();   // each problem is written to the log once, not on every look
  constructor(private dataDir:string, private catalog:RoomCatalog, private publish:(record:RoomRecord)=>void, private publicMode=false,
    /** what demo.open makes: the demo (a control room), or the small room on a server of a check written for it */
    private demoTemplate:"demo"|"small"="demo") {
    this.root=join(dataDir,"projects");
    if (!existsSync(this.root)) mkdir(this.root);
    this.refresh();
    // An embedded copy remains available across restarts, including files required only by saved versions.
    for (const p of this.index.values()) {
      const file=join(p.dir,"dependencies","embedded.json");
      if (!existsSync(file)) continue;
      // Scenes that need an edition of an unreadable list say which one is missing when they are opened.
      try {
        const entries=JSON.parse(load(file));
        if (entries.length) {
          if (!catalog.transfer) throw invalid("The installation cannot resolve embedded releases from " + p.folder);
          for (const s of catalog.transfer.prepare(entries).commit()) this.skip("embedded",p.folder+" "+s.pin,new Error(s.why));
        }
      } catch(e) { this.skip("embedded",p.folder,e); }
    }
  }
  /** One damaged or newer file never stops the rest (data review S6: one empty project.json, or one flipped byte, and the
   *  server did not start). It stays as it is on disk, is left out, and is counted in /api/health. */
  private skip(kind:Kind,what:string,e:unknown) { this.problems.set(kind+" "+what,kind); this.note(kind,what,e); }
  private note(kind:string,what:string,e:unknown) {
    const key=kind+" "+what, why=(e instanceof Error?e.message:String(e)).slice(0,300);
    if(this.logged.has(key+why) || this.logged.size>=1000) return;
    this.logged.add(key+why); console.error(JSON.stringify({skipped:kind,what,why}));
  }
  /** Counts only: no name and no ID leaves the server this way. On the public site not even counts (how much the site is used
   *  is nobody's business): any count of scenes, even of those that could not be read, opened on a missing edition or read-only,
   *  can be as large as the store (a lost build, a release store that fails), so there each says only yes or no. What a
   *  release check needs is that each is no (tools/deploy.ts storedData takes false as 0). A local server gives the numbers. */
  health() {
    const skipped=this.skippedCounts(), c=this.checked;
    const say=(n:number)=>this.publicMode?n>0:n;
    const selfCheck=c&&{...(this.publicMode?{}:{scenes:c.scenes,versions:c.versions}),unreadable:say(c.scenes+c.versions-c.readable),missingEdition:say(c.missingEdition),readOnly:say(c.readOnly),round:c.round,done:c.done};
    const told=Object.fromEntries(Object.entries(skipped).map(([k,n])=>[k,say(n)])) as Record<Kind,number|boolean>;
    return {...(this.publicMode?{}:{projects:this.index.size,scenes:this.sceneCount()}),skipped:told,...(selfCheck?{selfCheck}:{})};
  }
  private checked?:{scenes:number;versions:number;readable:number;missingEdition:number;readOnly:number;round:number;done:boolean};
  /** How many files of each kind could not be read, also where the public health says yes or no. */
  private skippedCounts() { const skipped:Record<Kind,number>={projects:0,scenes:0,workspaces:0,embedded:0}; for(const kind of this.problems.values()) skipped[kind]++; return skipped; }
  /** Opens every stored scene and named version once, one at a time with a pause between, so that /api/health can say how many
   *  this release reads before anyone asks for them. Changes nothing. `round`: the housekeeping round it follows (0: the start;
   *  room-api.ts runs it again after a round that wrote something). A check started later ends this one. */
  async selfCheck(pauseMs:number,stopped:()=>boolean,round=0) {
    const found:NonNullable<typeof this.checked>={scenes:0,versions:0,readable:0,missingEdition:0,readOnly:0,round,done:false}, installed=new Set(this.catalog.releases.map(r=>r.id));
    this.checked=found; this.registry();
    const pause=()=>new Promise<void>(go=>setTimeout(go,pauseMs).unref?.()), over=()=>stopped() || this.checked!==found;
    // readable only once what it names and whether it opens read-only are known: a scene or version on which either fails is not
    // a scene whose lock names a release that does not open here is read-only, never "on a missing edition"
    const look=(doc:SceneDoc)=>{
      const scene=sceneView(doc,this.catalog.editions), readOnly=!!pinNotice(doc.lock,this.catalog.editions,this.has), missing=!readOnly && sceneReleases(scene.assets,scene.people).some(pin=>!installed.has(pin));
      found.readable++;
      if(missing) found.missingEdition++;
      if(readOnly) found.readOnly++;
    };
    for(const [ws,p] of [...this.owners]) {
      await pause();
      if(over()) return;
      if(this.owners.get(ws)!==p) continue;
      const stored=this.readable(p,ws); found.scenes++;
      if(stored) look(stored.record.doc);
    }
    for(const p of [...this.index.values()]) for(const v of existsSync(join(p.dir,"versions"))?fileIds(join(p.dir,"versions")):[]) {
      await pause();
      if(over()) return;
      found.versions++;
      try {
        const raw=JSON.parse(load(join(p.dir,"versions",v+".json"))), record=this.versionRecord(raw);
        look(record.doc);
      } catch { /* counted as unreadable */ }
    }
    found.done=true;
  }
  private refresh() {
    const projects=new Map<string,Location>(), owners=new Map<string,Location>();
    for(const [key,kind] of this.problems) if(kind==="projects") this.problems.delete(key);
    const walk=(dir:string) => {
      let stat, files;
      try {
        stat=lstatSync(dir);
        if (!stat.isDirectory()) throw invalid("Invalid project folder.");
        files=readdirSync(dir,{withFileTypes:true});
      } catch(e) { if(dir===this.root) throw e; this.skip("projects",relative(this.root,dir),e); return; }
      // by name, so that of two folders with the same project the same one is taken every time ("Study" before "Study copy")
      files.sort((a,b)=>a.name<b.name?-1:1);
      if (files.some(f=>f.name==="project.json" && f.isFile())) try {
        const meta=JSON.parse(load(join(dir,"project.json")));
        if (meta.format!==PROJECT_FORMAT) throw invalid("Unsupported project folder format in " + dir);
        const projectId=id(meta.id);
        if (projects.has(projectId)) throw invalid("Duplicate project folder for " + projectId + ". Use import to create a separate copy.");
        const p={...(meta.copiedFrom?{copiedFrom:id(meta.copiedFrom)}:{}),id:projectId,name:name(meta.name),workspace:meta.workspace===undefined?DEFAULT_WORKSPACE:id(meta.workspace),dir,device:stat.dev,inode:stat.ino,folder:relative(this.root,dir).split(sep).join("/"),workspaces:fileIds(join(dir,"scenes"))};
        const twice=p.workspaces.find(ws=>owners.has(ws));
        if(twice) throw invalid("Duplicate local workspace ID " + twice + ".");
        projects.set(p.id,p);
        for(const ws of p.workspaces) owners.set(ws,p);
      } catch(e) { this.skip("projects",relative(this.root,dir)||".",e); }
      for(const f of files) if(f.isDirectory() && !f.name.startsWith(".") && !reserved.has(f.name.toLowerCase())) walk(join(dir,f.name));
    };
    walk(this.root);
    this.index=projects; this.owners=owners;
  }
  private project(key:unknown) {
    const projectId=id(key);
    let p=this.index.get(projectId);
    // In the public sandbox the index is authoritative: an unknown ID never triggers a walk of the store.
    if ((!p && !this.publicMode) || (p && !sameFolder(p))) {this.refresh(); p=this.index.get(projectId);}
    if (!p) throw missing("project");
    return p;
  }
  private owner(ws:string) {
    let p=this.owners.get(ws);
    if (p && !sameFolder(p)) {this.refresh(); p=this.owners.get(ws);}
    return p;
  }
  owns(ws:string) {return !!this.owner(ws);}
  list():ProjectSummary[] {
    if (!this.publicMode) this.refresh();
    return [...this.index.values()].map(({id,name,folder,workspace})=>({id,name,folder,workspace})).sort((a,b)=>a.folder.localeCompare(b.folder));
  }
  /** What a caller may list: everything locally; only the shared workspace's projects in the public sandbox, where
   *  every other workspace opens only from its link. */
  listed():ProjectSummary[] { return this.publicMode ? this.list().filter(p=>p.workspace===DEFAULT_WORKSPACE) : this.list(); }
  /** True when the store holds no project yet (one that cannot be read is still one). */
  empty() { return !this.list().length && ![...this.problems.values()].includes("projects"); }
  private registryFile() { return join(this.root,"workspaces.json"); }
  private registry():WorkspaceSummary[] {
    const file=this.registryFile();
    if (!existsSync(file)) return [];
    this.problems.delete("workspaces workspaces.json");
    const listed:WorkspaceSummary[]=[];
    try {
      const raw=JSON.parse(load(file));
      if (!Array.isArray(raw)) throw invalid("Invalid workspaces.json.");
      for(const w of raw) try { listed.push({id:id(w?.id),name:name(w?.name)}); } catch(e) { this.skip("workspaces","workspaces.json",e); }
    } catch(e) { this.skip("workspaces","workspaces.json",e); }
    return listed;
  }
  /** Rewrites the list of workspace names. A list that could not be read in full is kept beside the new one first. */
  private register(change:(listed:WorkspaceSummary[])=>WorkspaceSummary[]) {
    const file=this.registryFile(), next=change(this.registry());
    if(this.problems.has("workspaces workspaces.json")) {
      renameSync(file,file+".damaged-"+Date.now()); this.problems.delete("workspaces workspaces.json");
      const known=new Set(next.map(w=>w.id));
      for(const p of this.index.values()) if(!known.has(p.workspace) && p.workspace!==DEFAULT_WORKSPACE && p.workspace!==DEMO_WORKSPACE) { known.add(p.workspace); next.push({id:p.workspace,name:"Workspace"}); }
    }
    write(file,next);
  }
  /** Every workspace. The default one appears while it holds a project or when no other exists. */
  workspaces():WorkspaceSummary[] {
    const listed=this.registry(), projects=this.list();
    const all=[...listed];
    // A workspace whose name was lost with workspaces.json still opens from its link: its projects know its ID.
    const known=new Set([...listed.map(w=>w.id),DEFAULT_WORKSPACE,DEMO_WORKSPACE]);
    for(const p of projects) if(!known.has(p.workspace)) { known.add(p.workspace); all.push({id:p.workspace,name:"Workspace"}); }
    if (!all.some(w=>w.id===DEFAULT_WORKSPACE) && (projects.some(p=>p.workspace===DEFAULT_WORKSPACE) || !all.length))
      all.unshift({id:DEFAULT_WORKSPACE,name:this.publicMode?"Shared":"My workspace"});
    return all;
  }
  private workspace(key:unknown) {
    const wsId=id(key), w=wsId===DEMO_WORKSPACE?DEMO:this.workspaces().find(x=>x.id===wsId);
    if (!w) throw missing("workspace");
    return w;
  }
  /** A workspace with its projects and their scenes, for the menus. */
  tree(key:unknown):WorkspaceTree {
    const w=this.workspace(key);
    // Every browser's demo scene sits in the demo workspace: never list them, or visitors could open each other's.
    if (w.id===DEMO_WORKSPACE) return {...w,projects:[]};
    const projects=[...this.index.values()].filter(p=>p.workspace===w.id).map(p=>({id:p.id,name:p.name,
      scenes:this.readableScenes(this.project(p.id)).map(s=>({id:s.record.doc.id,name:s.record.doc.name})).sort(byName)})).sort(byName);
    return {...w,projects};
  }
  /** The workspace and project that hold a scene. */
  location(ws:string):SceneLocation {
    const p=this.owner(ws); if(!p) throw missing("scene");
    const w=p.workspace===DEMO_WORKSPACE?DEMO:this.workspaces().find(x=>x.id===p.workspace) ?? {id:p.workspace,name:"Workspace"};
    return {workspace:w,project:{id:p.id,name:p.name}};
  }
  /** What an address `/workspaces/{id}` opens: a scene opens itself; a project its most recently changed scene; a workspace its most
   *  recently changed project's. "Changed" is the stored scene's file time; ties and unreadable times fall to the first by name. */
  link(key:unknown):LinkTarget {
    const key_=id(key);
    const changed=(p:Location,ws:string)=>{try{return statSync(join(p.dir,"scenes",ws+".json")).mtimeMs;}catch{return 0;}};
    const newest=(p:Location)=>{
      const scenes=this.readableScenes(p).map(s=>({id:s.record.doc.id,name:s.record.doc.name,at:changed(p,s.record.doc.id)}));
      scenes.sort((a,b)=>b.at-a.at||byName(a,b));
      return scenes[0]&&{...scenes[0],project:p};
    };
    const done=(kind:LinkTarget["kind"],name:string,found:ReturnType<typeof newest>|null|undefined):LinkTarget=>{
      if(!found) throw missing("scene");
      const {workspace,project}=this.location(found.id);
      return {kind,id:key_,name,path:"/workspaces/"+key_,opens:{scene:{id:found.id,name:found.name},project,workspace}};
    };
    const owner=this.owner(key_), own=owner&&this.readable(owner,key_);
    if(owner) return done("scene",own?own.record.doc.name:"",own&&{id:key_,name:own.record.doc.name,at:0,project:owner});
    const proj=this.index.get(key_);
    if(proj) return done("project",proj.name,newest(proj));
    const w=this.workspace(key_);
    if(w.id===DEMO_WORKSPACE) throw missing("workspace");
    const best=[...this.index.values()].filter(p=>p.workspace===w.id).map(p=>({p,s:newest(p)})).filter(x=>x.s)
      .sort((a,b)=>b.s!.at-a.s!.at||byName(a.p,b.p))[0];
    return done("workspace",w.name,best?.s);
  }
  private meta(p:Location, change:Partial<Pick<Location,"name"|"workspace">>={}) {
    write(join(p.dir,"project.json"),{format:PROJECT_FORMAT,id:p.id,name:change.name??p.name,workspace:change.workspace??p.workspace,...(p.copiedFrom?{copiedFrom:p.copiedFrom}:{})});
  }
  private sceneCount() { return [...this.index.values()].reduce((n,p)=>n+p.workspaces.length,0); }
  /** Every command that makes a scene comes through here once, after its arguments were read and before anything is written. */
  private roomForCreation(allow?:Allow) {
    if (this.publicMode && this.sceneCount()>=LIMITS.workspacesMax) throw new ProjectError("full","The public sandbox is full.","Try again later or use a local installation.",503);
    if (allow && !allow()) throw new ProjectError("rate_limited","The creation limit has been reached. Try again later.","Use a workspace or scene you already have, or a local installation.",429);
  }
  /** `editions`: where its lock's releases are found (an import compares with the package's own staged on top). */
  private scene(p:Location, ws:string, editions=this.catalog.editions):StoredScene {
    if (!p.workspaces.includes(ws)) throw missing("scene");
    let raw;
    try { raw=JSON.parse(load(join(p.dir,"scenes",ws+".json"))); }
    catch { throw new RoomError("invalid_scene","The stored scene cannot be read.","Recover a complete copy of this scene."); }
    if (!object(raw) || !safeRevision(raw.sourceRevision)) throw invalid("Invalid folder scene revision.");
    if (!object(raw.record)) throw new RoomError("invalid_scene","The stored scene has no record.","Recover a complete copy of this scene.");
    const record=parseRoom(JSON.stringify(raw.record),editions);
    if (record.doc.id!==ws) throw invalid("Workspace ID differs from its scene filename.");
    return {portableId:id(raw.portableId),sourceRevision:Number(raw.sourceRevision),record};
  }
  /** The plain notice that opens a scene read-only, when a release it names does not open and verify here (pinNotice). */
  notice(stored:StoredScene) { return pinNotice(stored.record.doc.lock,this.catalog.editions,this.has); }
  /** Whether a build is installed here. It decides opening and editing only: a round still follows a scene whose locked
   *  build is lost to the edition's current release, by the normal follow (REVIEW-D-2 I-B.2), so that such a scene opens
   *  again by moving on (renewal). */
  private has=(build:string)=>this.catalog.releases.some(r=>r.id===build);
  /** The notice a round goes by: releases that do not open and verify here, a lost build not among them (I-B.2). */
  private renewal(doc:SceneDoc) { return pinNotice(doc.lock,this.catalog.editions); }
  /** Why the scene opens read-only, if it does: for the page that shows it (room-api /meta). */
  readOnly(ws:string) { const p=this.owner(ws), stored=p && this.readable(p,ws); return stored ? this.notice(stored) : undefined; }
  /** The one writer of a scene file: its record (stored as its scene of parts, storedRecord), in one atomic write. Returns
   *  the record as a later read gives it, which is what is published and answered. `editions`: where the scene's lock
   *  entries open (an import's, before they are added to the installation's). */
  private writeScene(file:string, head:{portableId:string;sourceRevision:number}, record:RoomRecord, text?:string, editions=this.catalog.editions):RoomRecord {
    text??=storedRecord(record).text;
    const read=parseRoom(text,editions);
    atom(file,storedText(head,text));
    return read;
  }
  /** The one writer of a named version's file: {id, name, scene} in one atomic write, the scene a scene of parts
   *  (synergon-scene/1) under the scene's portable id at its source revision, checked as it is read. A package carries it
   *  as it is (versions). */
  private writeVersion(file:string, v:{id:string;name:string}, doc:SceneDoc, editions=this.catalog.editions) {
    this.versionRecord({scene:doc},editions);
    write(file,{id:v.id,name:v.name,scene:doc});
  }
  /** A named version's scene as a stored scene's is read (parseRoom: the form, its lock, the room's shape). Throws when it
   *  is not well formed. */
  private versionRecord(raw:unknown, editions=this.catalog.editions):RoomRecord {
    if(!object(raw) || !object(raw.scene)) throw new RoomError("invalid_scene","The named version holds no scene.","Recover a complete copy of this version.");
    const version=(raw.scene as {version?:unknown}).version;
    return parseRoom(JSON.stringify({scene:raw.scene,history:[],historyStart:Number.isSafeInteger(version)?version:0}),editions);
  }
  /** The named versions as they are stored: each with its scene's record. */
  private storedVersions(p:Location) {
    return fileIds(join(p.dir,"versions")).map(v=>{ const raw=JSON.parse(load(join(p.dir,"versions",v+".json"))); return {id:String(raw.id),name:String(raw.name),record:this.versionRecord(raw)}; });
  }
  private scenes(p:Location, editions=this.catalog.editions) {return p.workspaces.map(ws=>this.scene(p,ws,editions));}
  /** The scene, or null and one more in the count when it cannot be read. */
  private readable(p:Location, ws:string):StoredScene|null {
    try { const stored=this.scene(p,ws); this.problems.delete("scenes "+ws); return stored; }
    catch(e) { this.skip("scenes",ws,e); return null; }
  }
  /** For menus and lists: one unreadable scene must not hide its neighbours. A package or a comparison takes `scenes`, which
   *  refuses, so that nothing is left out of a copy in silence. */
  private readableScenes(p:Location) {return p.workspaces.flatMap(ws=>this.readable(p,ws)??[]);}
  /** The named versions as a package carries them: {id, name, scene} with the scene of parts. */
  private versions(p:Location):NamedVersion[] {
    return this.storedVersions(p).map(v=>({id:v.id,name:v.name,scene:v.record.doc}));
  }
  private attachment(p:Location) {
    const path=join(p.dir,"assessment.json");
    return existsSync(path)? JSON.parse(load(path)):undefined;
  }
  readAssessment(ws:string) {const p=this.owner(ws); if (!p) throw missing("scene"); return this.attachment(p);}
  writeAssessment(ws:string,data:unknown) {
    const p=this.owner(ws); if (!p) throw missing("scene");
    const value=JSON.stringify(data);
    if (this.publicMode && Buffer.byteLength(value)>8*1024*1024) throw new RoomError("assessment_limit","Saved assessments for this project are full.","Export saved results and start another project.");
    atom(join(p.dir,"assessment.json"),value);
  }
  portableId(ws:string) {const p=this.owner(ws); return p?this.scene(p,ws).portableId:ws;}
  read(ws:string) {
    const p=this.owner(ws); if(!p) throw missing("scene");
    return this.scene(p,ws).record;
  }
  /** The stored scene, for an edit that `save` then writes: read and parsed once, within one synchronous step. */
  open(ws:string):StoredScene {
    const p=this.owner(ws); if(!p) throw missing("scene");
    return this.scene(p,ws);
  }
  save(stored:StoredScene, changed:RoomRecord):RoomRecord {
    const ws=changed.doc.id, p=this.owner(ws); if(!p) throw missing("scene");
    const refused=this.notice(stored);
    if (refused) throw new RoomError("read_only",refused,"Make a copy of the scene on an installation that has those releases.");
    const {record,text}=storedRecord(changed);
    if (this.publicMode) {
      // The limit is on the scene itself. Its undo history is bounded on its own (storedRecord) and not counted, or a scene
      // would lock after 157 cabling edits. A scene over the limit may still be made smaller.
      // the public limit counts assets (DESIGN-v6 section 7)
      const weight=(s:SceneDoc)=>Buffer.byteLength(JSON.stringify(s)), bytes=weight(record.doc), was=stored.record.doc;
      const assets=(d:SceneDoc)=>sceneView(d,this.catalog.editions).assets.length, now=assets(record.doc);
      if ((now>LIMITS.sceneInstances && now>=assets(was)) || (bytes>LIMITS.sceneBytes && bytes>=weight(was)))
        throw new RoomError("scene_limit","The scene reached the public storage limit.","Remove objects or continue on a local installation.");
    }
    return this.writeScene(join(p.dir,"scenes",ws+".json"),{portableId:stored.portableId,sourceRevision:record.doc.version},record,text);
  }
  edit(ws:string, mutate:(old:RoomRecord)=>RoomRecord) {
    const stored=this.open(ws), record=mutate(stored.record);
    return record===stored.record?record:this.save(stored,record);
  }
  /** Called with everything the store writes, until the returned function is called. */
  watch(look:(text:string)=>void) { watchers.add(look); return ()=>{watchers.delete(look);}; }
  /** Every stored scene and named version, each with the step that brings it to the current builds. `file`: the file a
   *  scene or a named version is stored in, `folder`: the project's folder (its list of embedded editions). */
  renewals():{scene?:string;file?:string;folder?:string;renew:(look?:boolean)=>Renewal}[] {
    return [...this.index.values()].flatMap(p=>[
      ...p.workspaces.map(ws=>({scene:ws,file:join(p.dir,"scenes",ws+".json"),renew:(look?:boolean)=>this.renewScene(ws,look)})),
      ...fileIds(join(p.dir,"versions")).map(v=>({file:join(p.dir,"versions",v+".json"),renew:()=>this.renewVersion(p,v)})),
      {folder:p.dir,renew:()=>this.renewEmbedded(p)}]);
  }
  /** `look`: someone has the scene open. A move then waits ("open": it would have been written). */
  private renewScene(ws:string,look=false):Renewal {
    const p=this.owner(ws), stored=p && this.readable(p,ws);
    if(!p || !stored) return {state:"unreadable",limited:0};
    // a scene whose releases do not verify here is read-only: nothing of it is changed, by an edit or by a round (a lost
    // build is followed: renewal)
    const refused=this.renewal(stored.record.doc);
    if(refused) { this.note("releases",ws,new Error(refused)); return {state:"stays",limited:0,why:refused}; }
    try {
      const {record,limited,counts}=currentBuilds(stored.record,this.catalog);
      if(record===stored.record) return {state:"same",limited:0};
      if(look) return {state:"open",limited:0};
      this.writeScene(join(p.dir,"scenes",ws+".json"),{portableId:stored.portableId,sourceRevision:record.doc.version},record);
      return {state:"moved",limited,renamed:counts.renamed};
    } catch(e) {
      if(!(e instanceof RoomError)) throw e;
      this.note("builds",ws,e);
      // it stays on its builds
      return {state:"stays",limited:0,why:e.message};
    }
  }
  private renewVersion(p:Location, v:string):Renewal {
    const path=join(p.dir,"versions",v+".json");
    if(!existsSync(path)) return {state:"same",limited:0};
    // as the self-check reads it: a version whose scene is not as a stored scene's must be is not read
    let raw, record:RoomRecord;
    try { raw=JSON.parse(load(path)); record=this.versionRecord(raw); } catch { return {state:"unreadable",limited:0}; }
    const version={id:String(raw.id),name:String(raw.name)};
    const refused=this.renewal(record.doc);
    if(refused) { this.note("releases",v,new Error(refused)); return {state:"stays",limited:0,why:refused}; }
    try {
      const {doc,counts}=followDoc(record.doc,this.catalog);
      if(doc===record.doc) return {state:"same",limited:0};
      this.writeVersion(path,version,doc);
      return {state:"moved",limited:counts.limited,renamed:counts.renamed};
    } catch(e) {
      if(!(e instanceof RoomError)) throw e;
      this.note("builds",v,e);
      return {state:"stays",limited:0,why:e.message};
    }
  }
  /** An edition a package brought along goes when nothing of the project names it any more (its files are kept in the project
   *  folder as text, tens of megabytes for a station). */
  private renewEmbedded(p:Location) {
    const path=join(p.dir,"dependencies","embedded.json");
    if(existsSync(path)) {
      const entries:EmbeddedRelease[]=JSON.parse(load(path)), texts=["scenes","versions"].flatMap(sub=>fileIds(join(p.dir,sub)).map(f=>load(join(p.dir,sub,f+".json"))));
      if(existsSync(join(p.dir,"assessment.json"))) texts.push(load(join(p.dir,"assessment.json")));
      // kept while its build pin or its release digest occurs (a scene of parts names a release by its digest, in its lock)
      const needed=entries.filter(e=>texts.some(t=>t.includes(e.pin) || t.includes(e.digest)));
      if(needed.length!==entries.length) {
        for (const e of entries) if (!needed.includes(e)) dropEmbedded(this.catalog.editions,e.pin);
        if(needed.length) write(path,needed); else rmSync(path);
      }
    }
    return {state:"same" as const,limited:0};
  }
  private snapshot(p:Location, editions=this.catalog.editions):ProjectSnapshot {
    const assessment=this.attachment(p);
    return snapshotOrder({id:p.id,name:p.name,markdown:load(join(p.dir,"project.md")),scenes:this.scenes(p,editions).map(portable),versions:this.versions(p),...(assessment===undefined?{}:{assessment})});
  }
  private async assessmentValidator() { return (await import("./assessment.ts")).validateAssessmentAttachment; }
  /** `runs`: the lock entries of the project's saved runs. */
  private async withSnapshot<T>(p:Location, run:(current:ProjectSnapshot,runs:Pin[])=>T):Promise<T> {
    // An await may permit another editor to change the project. Read again inside the synchronous commit interval.
    const validator=await (existsSync(join(p.dir,"assessment.json")) ? this.assessmentValidator():undefined);
    p=this.project(p.id);
    const project=this.snapshot(p);
    if(project.assessment!==undefined && !validator) return this.withSnapshot(p,run);
    if(project.assessment!==undefined) validator!(project.assessment,project.scenes.map(s=>s.id));
    return run(project,runLocks(project.assessment));
  }
  private async detail(p:Location):Promise<ProjectDetail> {
    const build=lockBuild(this.catalog.editions);
    return this.withSnapshot(p,(s,runs)=>({
      id:p.id,name:s.name,folder:this.project(p.id).folder,workspace:p.workspace,markdown:s.markdown,
      scenes:this.readableScenes(this.project(p.id)).map(v=>({id:v.record.doc.id,portable:v.portableId,name:v.record.doc.name,revision:v.record.doc.version})),
      versions:s.versions.map(v=>({id:v.id,name:v.name,scene:v.scene.id,revision:v.scene.version})),
      // the builds the releases it names stand for (as its scenes are drawn: lockBuild)
      dependencies:[...new Set(projectReleases(s,runs).map(pin=>build(pin)??pin.id))].sort().map(pin=>({pin,redistributable:this.catalog.releases.some(r=>r.id===pin) && !!this.catalog.transfer?.describe(pin).redistributable})),
    }));
  }
  private defaultFolder(label:string) {
    const base=folderLabel(label);
    let folder=reserved.has(base.toLowerCase())?base+" project":base;
    const first=folder;
    for(let i=2;existsSync(join(this.root,folder));i++) folder=first+" ("+i+")";
    return folder;
  }
  private atDestination<T>(folder:string, fn:(dest:string)=>T) {
    const parts=safeFolder(folder).split("/"), created:string[]=[];
    let parent=this.root;
    try {
      for(const part of parts.slice(0,-1)) {
        parent=join(parent,part);
        if(!existsSync(parent)) { mkdir(parent); created.push(parent); }
        if(!lstatSync(parent).isDirectory()) throw invalid("A parent folder must be a real directory.");
      }
      const dest=join(parent,parts.at(-1)!);
      if(existsSync(dest)) throw conflict("The destination folder already exists.","Choose a new folder name inside the projects directory.");
      return fn(dest);
    } catch(e) {
      for(const dir of created.reverse()) {try{rmdirSync(dir);}catch{/* Do not remove user files. */}}
      throw e;
    }
  }
  /** Installs a project: a package's scenes of parts, each under a new live id at revision 0 (its portable id and source
   *  revision beside it), and `fresh` records (a new project's, newRoom's) as they are. */
  private install(project:ProjectSnapshot, folder:string, deps:ProjectDependency[], copiedFrom?:string, workspace=DEFAULT_WORKSPACE, editions=this.catalog.editions, fresh:RoomRecord[]=[]) {
    return this.atDestination(folder,dest=>{
      const stage=mkdtempSync(join(this.dataDir,".project-stage-"));
      try {
        for(const sub of ["scenes","versions","dependencies"]) mkdir(join(stage,sub));
        write(join(stage,"project.json"),{format:PROJECT_FORMAT,id:project.id,name:project.name,workspace,...(copiedFrom?{copiedFrom}:{})});
        atom(join(stage,"project.md"),project.markdown);
        for(const scene of project.scenes) {
          const live=randomUUID(), record=recordOf({...scene,id:live,version:0},[],editions);
          this.writeScene(join(stage,"scenes",live+".json"),{portableId:scene.id,sourceRevision:scene.version},record,undefined,editions);
        }
        for(const record of fresh) this.writeScene(join(stage,"scenes",record.doc.id+".json"),{portableId:randomUUID(),sourceRevision:0},record,undefined,editions);
        for(const v of project.versions) this.writeVersion(join(stage,"versions",v.id+".json"),v,v.scene,editions);
        if(project.assessment!==undefined) write(join(stage,"assessment.json"),project.assessment);
        retainEmbedded(stage,deps);
        renameSync(stage,dest);
      } finally {rmSync(stage,{recursive:true,force:true});}
    });
  }
  private template(raw:unknown) {
    if(raw!==undefined && raw!=="demo" && raw!=="small" && raw!=="empty") throw invalid("Choose the template empty, demo or small.");
    return raw==="demo"||raw==="small"?raw:"empty" as const;
  }
  /** A new project with one scene, inside a workspace. Returns the project and its scene. */
  private createProject(workspace:string, title:string|undefined, sceneName:string|undefined, template:RoomTemplate, folder?:unknown, record?:unknown) {
    const used=[...this.index.values()].filter(p=>p.workspace===workspace).map(p=>p.name);
    const projectName=title===undefined?nextName("My project","Project",used):name(title);
    // its scene is newRoom's scene of parts, written as it is (as project.scene writes one), never through the flat form
    const scene=newRoom(randomUUID(),name(sceneName??"Scene 1"),this.catalog,template);
    const p:ProjectSnapshot={id:randomUUID(),name:projectName,markdown:markdown(record??("# "+projectName+"\n")),scenes:[],versions:[]};
    this.install(p,folder===undefined?this.defaultFolder(projectName):safeFolder(folder),[],undefined,workspace,this.catalog.editions,[scene]);
    this.refresh();
    // The live scene ID (the link that opens it) differs from the portable ID that a package carries.
    return {project:p.id,scene:this.project(p.id).workspaces[0]!};
  }
  async run(command:string,a:Record<string,unknown>,allow?:Allow):Promise<unknown> {
    if(this.publicMode && !PUBLIC_COMMANDS.has(command))
      throw new ProjectError("local_only","This command is available on a local installation only.","Run Synergon locally to manage project files, versions and transfers.",403);
    if(command==="project.list") return {projects:this.listed()};
    if(command==="link.for") return this.link(a.id);
    if(command==="project.import") return this.import(a);
    if(command==="demo.open") {
      // With the browser's own demo scene: reset it to the furnished default (a new revision, an empty undo history)
      // and return it. Without one: make a demo scene for this browser. The one write of a read-only scene (owner's decision):
      // opening the demo always resets the visitor's own demo scene to the furnished default on today's releases, read-only or not,
      // because nothing of it is kept (the demo is a fresh start each time).
      if(a.scene!==undefined) {
        const ws=id(a.scene), p=this.owner(ws);
        if(!p || p.workspace!==DEMO_WORKSPACE) throw new ProjectError("not_demo","That scene is not a demo scene.","Call demo.open without a scene for a new demo.",404);
        // a demo scene that cannot be read counts as gone: the browser then gets a new one
        const stored=this.readable(p,ws);
        if(!stored) throw new ProjectError("not_demo","That demo scene cannot be read.","Call demo.open without a scene for a new demo.",404);
        const next=stored.record.doc.version+1, fresh=newRoom(ws,"Control room",this.catalog,this.demoTemplate);
        const record=recordOf({...fresh.doc,id:ws,version:next},[],this.catalog.editions,next);
        this.publish(this.writeScene(join(p.dir,"scenes",ws+".json"),{portableId:stored.portableId,sourceRevision:next},record));
        return {scene:ws,reset:true};
      }
      this.roomForCreation(allow);
      return {scene:this.createProject(DEMO_WORKSPACE,"Demo","Control room",this.demoTemplate).scene,reset:false};
    }
    if(command==="workspace.create") {
      const listed=this.workspaces();
      // In the public sandbox every visitor's first workspace is "My workspace": a count would reveal how many others exist.
      const title=a.name!==undefined?name(a.name):this.publicMode?"My workspace":nextName("My workspace","Workspace",listed.map(w=>w.name));
      const workspace={id:randomUUID(),name:title}, template=this.template(a.template);
      this.roomForCreation(allow);
      this.register(listed=>[...listed,workspace]);
      return {workspace:workspace.id,...this.createProject(workspace.id,undefined,template==="demo"?"Control room":undefined,template)};
    }
    if(command==="workspace.rename") {
      const w=this.workspace(a.workspace), title=name(a.name);
      if(w.id===DEMO_WORKSPACE) throw notInDemo();
      this.register(listed=>listed.some(x=>x.id===w.id)?listed.map(x=>x.id===w.id?{...x,name:title}:x):[...listed,{id:w.id,name:title}]);
      return this.tree(w.id);
    }
    if(command==="project.create") {
      const workspace=this.workspace(a.workspace??DEFAULT_WORKSPACE).id;
      // The demo workspace holds one scene per browser and is never listed: a project put there could not be found again.
      if(workspace===DEMO_WORKSPACE) throw notInDemo();
      if(a.name!==undefined) name(a.name);
      if(a.sceneName!==undefined) name(a.sceneName);
      if(a.folder!==undefined) safeFolder(a.folder);
      this.template(a.template); this.roomForCreation(allow);
      const made=this.createProject(workspace,a.name as string|undefined,a.sceneName as string|undefined,this.template(a.template),a.folder,a.markdown);
      return {...await this.detail(this.project(made.project)),scene:made.scene};
    }
    if(command==="scene.rename") {
      const ws=id(a.scene), title=name(a.name);
      const record=this.edit(ws,old=>withDoc(old,{...old.doc,name:title},this.catalog.editions));
      this.publish(record);
      return {id:ws,name:title};
    }
    const p=command==="project.open" && a.scene!==undefined ? this.owner(id(a.scene)):this.project(a.project);
    if(!p) throw missing("project for scene");
    if(command==="project.open") return this.detail(p);
    if(command==="project.move") {
      const folder=safeFolder(a.folder);
      if(folder===p.folder) return this.detail(p);
      if(folder.startsWith(p.folder+"/")) throw invalid("Cannot move a project inside itself.");
      this.atDestination(folder,dest=>renameSync(p.dir,dest)); this.refresh();
    } else if(command==="project.rename") {
      this.meta(p,{name:name(a.name)}); this.refresh();
    } else if(command==="project.record") {
      if(load(join(p.dir,"project.md"))!==a.previous) throw conflict("The project record changed.","Reopen the project, merge your edits and save again.");
      atom(join(p.dir,"project.md"),markdown(a.markdown));
    } else if(command==="project.scene") {
      if(p.workspace===DEMO_WORKSPACE) throw notInDemo();
      const used=this.readableScenes(p).map(s=>s.record.doc.name), title=a.name===undefined?nextName("Scene 1","Scene",used):name(a.name), template=this.template(a.template);
      this.roomForCreation(allow);
      const record=newRoom(randomUUID(),title,this.catalog,template);
      this.writeScene(join(p.dir,"scenes",record.doc.id+".json"),{portableId:randomUUID(),sourceRevision:0},record); this.refresh();
      return {...await this.detail(this.project(p.id)),scene:record.doc.id};
    } else if(command==="project.save") {
      const key=id(a.scene), stored=this.scenes(p).find(s=>s.portableId===key || s.record.doc.id===key);
      if(!stored) throw missing("scene");
      if(a.expectedVersion!==undefined && a.expectedVersion!==stored.record.doc.version) throw conflict("The scene changed.","Read its revision before saving.");
      // a read-only scene is written by nothing, a named version of it included (it would hold releases this installation cannot open)
      const refused=this.notice(stored);
      if(refused) throw new ProjectError("read_only",refused,"Make a copy of the scene on an installation that has those releases.",409);
      const v={id:randomUUID(),name:name(a.name)}, doc:SceneDoc={...stored.record.doc,id:stored.portableId,version:stored.sourceRevision};
      this.writeVersion(join(p.dir,"versions",v.id+".json"),v,doc);
    } else if(command==="project.restore" || command==="project.compare") {
      const versions=this.versions(p), key=id(a.version), version=versions.find(v=>v.id===key);
      if(!version) throw missing("named version");
      const stored=this.scenes(p).find(s=>s.portableId===version.scene.id);
      if(!stored) throw missing("scene");
      if(command==="project.compare") {
        const other=a.other!==undefined?versions.find(v=>v.id===id(a.other)):undefined;
        if(a.other!==undefined && (!other || other.scene.id!==version.scene.id)) throw invalid("Choose another version of the same scene.");
        return compare(version.scene,other?.scene??portable(stored),lockBuild(this.catalog.editions));
      }
      if(a.expectedVersion!==stored.record.doc.version) throw conflict("The scene changed or its revision was omitted.","Read its current revision before restoring.");
      // a version whose releases do not open here, or a read-only scene, is not restored
      const doc=version.scene, refused=pinNotice(doc.lock,this.catalog.editions,this.has)??this.notice(stored);
      if(refused) throw new ProjectError("read_only",refused,"Restore it on an installation that has those releases.",409);
      const next=stored.record.doc.version+1;
      // the whole scene exactly as saved, design decisions included; its history is the restore's own entry: an undo then
      // says why there is nothing before it
      const record=restoredRecord({...doc,id:stored.record.doc.id,version:next},{id:version.id,name:version.name,at:new Date().toISOString()});
      this.publish(this.writeScene(join(p.dir,"scenes",record.doc.id+".json"),{portableId:stored.portableId,sourceRevision:next},record));
    } else if(command==="project.export") {
      return this.withSnapshot(p,(s,pins)=>makePackage(s,pins,this.catalog,(a.defaultMode??"embed") as ReleaseMode,(a.modes??{}) as Record<string,ReleaseMode>));
    } else throw invalid("Unknown project command.");
    return this.detail(this.project(p.id));
  }
  private async import(a:Record<string,unknown>) {
    const {project,dependencies}=inspectPackage(a.package);
    const assessment=project.assessment!==undefined?await import("./assessment.ts"):undefined;
    if(assessment) assessment.validateAssessmentAttachment(project.assessment,project.scenes.map(s=>s.id));
    const prepared=resolvePackage(project,dependencies,runLocks(project.assessment),this.catalog);
    if(assessment) assessment.verifyAssessmentReplay(project.assessment,prepared.catalog);
    if(a.separateCopy!==undefined && typeof a.separateCopy!=="boolean") throw invalid("separateCopy must be a boolean.");
    const folder=a.folder!==undefined?safeFolder(a.folder):undefined;
    this.refresh();
    const existing=this.index.get(project.id);
    if(existing) {
      const incoming=snapshotOrder(project);
      const match=[existing,...[...this.index.values()].filter(p=>p.copiedFrom===project.id)]
        .find(p=>isDeepStrictEqual(this.snapshot(p,prepared.catalog.editions),{...incoming,id:p.id}));
      if(match) {
        const updated=retainEmbedded(match.dir,dependencies);
        for (const s of prepared.commit()) this.skip("embedded",match.folder+" "+s.pin,new Error(s.why));
        return {status:updated?"updated":"unchanged",project:await this.detail(match)};
      }
      if(!a.separateCopy) throw new ProjectError("project_conflict","A different project with ID "+project.id+" already exists.","Import again with separateCopy: true to keep both projects (in the page: Import as separate copy).",409);
    }
    const result=existing?{...project,id:randomUUID()}:project;
    this.install(result,folder??this.defaultFolder(result.name),dependencies,existing?project.id:undefined,a.workspace===undefined?DEFAULT_WORKSPACE:this.workspace(a.workspace).id,prepared.catalog.editions);
    for (const s of prepared.commit()) this.skip("embedded",result.id+" "+s.pin,new Error(s.why));
    this.refresh();
    return {status:existing?"copied":"imported",project:await this.detail(this.project(result.id))};
  }
}
/** A scene of parts as compare reads it (DESIGN-v6 §6): every part by id at any depth with its own stored fields
 *  without its children and its `at`; an asset with the view's room x, y and yaw (so a moved workstation shows as its
 *  assets' room places, and an agent reads the numbers of `state`); a person as the view gives it (seat with sit, or
 *  stand with its room x, y and heading; the aims inside either), in place of its at, drawn_by and aims; an opening with
 *  its offset along its wall and its two room ends (a, b, DESIGN-v7 m5); and the lock by release id. */
function comparable(doc:SceneDoc,builds:Builds) {
  const parts:Record<string,Record<string,unknown>>={};
  const walk=(of:Record<string,ScenePart>|undefined)=>{ for(const [key,part] of Object.entries(of??{})) { const {parts:children,at:_,...own}=part as ScenePart&{parts?:Record<string,ScenePart>;at?:unknown}; parts[key]=own; walk(children); } };
  walk(doc.parts);
  const v=view(doc,builds);
  for(const a of v.assets) parts[a.id]={...parts[a.id],x:a.x,y:a.y,yaw:a.yaw};
  for(const {id,label:_,state:__,...place} of v.people) { const {drawn_by:_d,aims:_a,...own}=parts[id]!; parts[id]={...own,...place}; }
  for(const o of v.openings) parts[o.id]={...parts[o.id],offset:o.from,a:o.a,b:o.b};
  return {parts,lock:Object.fromEntries(doc.lock.map(p=>[p.id,p.digest]))};
}
/** Two scenes of parts compared: `name`, `lighting/…`, `content/…`, `design/…`, `connections/<id>/…`, `lock/<release id>`
 *  and `parts/<id>/<field>/…` for every part (comparable). */
function compare(left:SceneDoc,right:SceneDoc,builds:Builds) {
  const changes:{path:string;before:unknown;after:unknown}[]=[];
  const walk=(path:string,a:unknown,b:unknown)=>{
    if(isDeepStrictEqual(a,b)) return;
    if(object(a)&&object(b)) for(const key of [...new Set([...Object.keys(a),...Object.keys(b)])].sort()) walk(path+"/"+key,a[key],b[key]);
    else changes.push({path,before:a??null,after:b??null});
  };
  for(const k of ["name","lighting","content","design","connections"] as const) walk(k,left[k],right[k]);
  const l=comparable(left,builds), r=comparable(right,builds);
  walk("lock",l.lock,r.lock);
  walk("parts",l.parts,r.parts);
  return {scene:left.id,fromRevision:left.version,toRevision:right.version,changes};
}
