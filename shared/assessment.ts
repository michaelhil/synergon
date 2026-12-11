import { doorClearance, doorJambs } from "./room-geometry.ts";
import { firstSeated, roomPoint, type RoomCatalog, type RoomPoint, type RoomRef, type RoomRelease } from "./room.ts";
import type { SceneDoc } from "./scene.ts";
import { view, type SceneView } from "./scene-view.ts";

export const EVALUATOR = "synergon-screening/1";
export const WIKI = "/wiki/85-standards/workstation-screening.html";
export const profiles = [
  {id:"us-workstation", title:"US workstation", purpose:"Screen a US general-industry workplace with seated display reading and designated exit access.", citation:WIKI},
  {id:"customer-layout", title:"Customer layout", purpose:"Apply an agreed project drawing requirement alongside applicable US checks.", citation:WIKI+"#customer-doorway-requirement"},
] as const;
export interface Settings {
  profile:"us-workstation"|"customer-layout"; jurisdiction:"us-general-industry"|"other"|"unknown";
  task:"seated-display-reading"|"other"|"unknown"; exitAccess:"yes"|"no"|"unknown";
  customer:{minimum:number;reference:string}|null;
}
export const initialSettings:Settings = {profile:"us-workstation",jurisdiction:"unknown",task:"unknown",exitAccess:"unknown",customer:null};
export interface Rule {
  id:string;title:string;edition:string;source:string;clause:string;anchor:string;interpretation:string;
  applies:"us-seated-reading"|"us-exit-access"|"customer-drawing";
  measure:"eye-display"|"door-opening"|"observation";roles:string[];units:"m"|"observation";
  minimum?:number;maximum?:number;limitFrom?:"customer.minimum";
}
export interface Binding {id:string; measure:Rule["measure"]; roles:Record<string,RoomRef>}
export interface Evidence {binding:string;basis:"independent"|"standard-default"|"unbounded";radius:number|null;source:string}
export type Status = "within limit"|"outside limit"|"open"|"excluded"|"manual";
export interface Finding {
  criterion:string; title:string; binding:string; status:Status; reason:string; citation:string;
  source:string; clause:string; edition:string; interpretation:string; roles:Record<string,RoomRef>;
  nominal:number|null; interval:[number,number]|null; limits:{minimum?:number;maximum?:number};
  points:[RoomPoint,RoomPoint]|null; edges:string[]; uncertainty:string; observation?:string;
}
/** What a run is evaluated on. `scene` is the scene of parts as it was (synergon-scene/1, its id the portable one): a saved
 *  run stores it, its pins cover its form, and a replay reads it through its view on the exact releases its lock names
 *  (runView). */
export interface RunInputs {
  scene:SceneDoc; settings:Settings; rules:Rule[];bindings:Binding[];evidence:Evidence[];observation:string;
}
export interface AssessmentReport {
  evaluator:string;sceneId:string;revision:number;profile:string;population:string|null;posture:string|null;
  geometryPins:string[];rulePin:string;bindingPin:string;inputsPin:string;findings:Finding[];unassessed:string[];
}
export interface SavedRun {id:string;name:string;savedAt:string;inputs:RunInputs;report:AssessmentReport;digest:string}
export interface AssessmentAttachment {schema:"synergon-assessment/1";settings:Settings;runs:SavedRun[]}
export interface ProfileInfo {
  profiles:ReadonlyArray<{id:string;title:string;purpose:string;citation:string}>;
  settings:Settings;settingsPin:string;rules:Rule[];saved:Array<{id:string;name:string;revision:number}>;
}

/** The member a reading of a display is bound to: the one its asset names (display-centre in its component.toml's
 *  [carried.synergon], RoomRelease.carried); an asset that names none is not read. */
const displayCentre = (release:RoomRelease) => release.carried?.["display-centre"];
/** A run's scene as the evaluator reads it: its view, each lock entry standing for exactly the build of its release on
 *  this installation, never another (an entry that does not open stands for no build, so its assets name no release here
 *  and the evaluation refuses them: server/assessment.ts). */
export const runView = (scene:SceneDoc,catalog:Pick<RoomCatalog,"editions">):SceneView =>
  view(scene,pin=>{ const r=catalog.editions.open(pin); return "release" in r ? r.release.build : undefined; });
export function bindScene(scene:SceneView,catalog:RoomCatalog):Binding[] {
  // a station's own display is read from its own seated person; any other display from the scene's first seated person
  // (firstSeated: the first seat in the room's order; a person in a task chair is not such a reader: this measurement solves the operating
  // posture of a station's seat)
  const first = firstSeated(scene.people,p=>!p.sit), eye = first ? {part:first.seat!,member:"eye"} : null;
  const bindings:Binding[] = [];
  for (const asset of scene.assets) {
    const release = catalog.releases.find(r=>r.id===asset.release);
    const member = release && displayCentre(release);
    if (!member) continue;
    const roles:Record<string,RoomRef> = {displayCentre:{part:asset.id,member}};
    const own = scene.people.find(p=>p.seat===asset.id);
    if (own) roles.eye={part:asset.id,member:"eye"}; else if (eye) roles.eye=eye;
    bindings.push({id:"reading/"+asset.id,measure:"eye-display",roles});
  }
  if (!bindings.length) bindings.push({id:"reading/unbound",measure:"eye-display",roles:eye?{eye}:{}});
  // one binding per door, in walk order: its threshold (DESIGN-v6 section 5)
  for (const door of scene.openings) if (door.kind==="door") bindings.push({id:"door/"+door.id,measure:"door-opening",roles:{threshold:{part:door.id,member:"threshold"}}});
  bindings.push({id:"observation/glare",measure:"observation",roles:{}});
  return bindings;
}

/** Both bounds are inclusive. An interval straddling a limit stays open. */
export function compareInterval([lo,hi]:[number,number],{minimum=-Infinity,maximum=Infinity}:{minimum?:number;maximum?:number}):Status {
  if (lo>=minimum && hi<=maximum) return "within limit";
  if (hi<minimum || lo>maximum) return "outside limit";
  return "open";
}

function applicability(rule:Rule,settings:Settings):[Status,string]|null {
  if (rule.applies==="customer-drawing") return settings.customer ? null : ["open","Supply the customer's agreed drawing minimum and source reference."];
  const facts = [
    [settings.jurisdiction,"us-general-industry","US general-industry jurisdiction"],
    rule.applies==="us-seated-reading" ? [settings.task,"seated-display-reading","seated display-reading task"] : [settings.exitAccess,"yes","exit-access designation"],
  ];
  const excluded = facts.find(([value,required])=>value!=="unknown" && value!==required);
  if (excluded) return ["excluded","Outside this criterion's scope: "+excluded[2]+"."];
  const unknown = facts.filter(([value])=>value==="unknown").map(([, ,label])=>label);
  return unknown.length ? ["open","Confirm "+unknown.join(" and ")+"."] : null;
}

/** The door a binding's threshold names, if the room has it. */
const doorNamed = (scene:SceneView,ref:RoomRef|undefined) => ref?.member==="threshold" ? scene.openings.find(o=>o.kind==="door" && o.id===ref.part) : undefined;
function measureDoor(scene:SceneView,catalog:RoomCatalog,roles:Binding["roles"]) {
  const first = scene.assets[0], span = doorNamed(scene,roles.threshold);
  if (!span) return "The room has no door "+roles.threshold?.part+" to measure.";
  if (first) {
    const {opening} = doorClearance(span,scene.assets,first,catalog.releases);
    return {nominal:opening.metres,points:opening.points.map(([x,y])=>[x,y,0]) as [RoomPoint,RoomPoint],edges:opening.edges};
  }
  return {nominal:span.width,points:[[...span.a,0],[...span.b,0]] as [RoomPoint,RoomPoint],edges:doorJambs(span)};
}
function measureDisplay(scene:SceneView,catalog:RoomCatalog,roles:Binding["roles"]) {
  const host = roles.eye ? scene.byId.get(roles.eye.part) : undefined, target = roles.displayCentre ? scene.byId.get(roles.displayCentre.part) : undefined;
  const seated = host && scene.people.find(p=>p.seat===host.id);
  if (!host || !seated || roles.eye.member!=="eye" || !catalog.eye) return "Bind the eye of a seated operator.";
  if (seated.state.posture!=="operating") return "The eye solver supports the operating posture for this measurement.";
  const release = catalog.releases.find(r=>r.id===target?.release);
  if (!target || !release || displayCentre(release)!==roles.displayCentre.member || !release.members.some(m=>m.id===roles.displayCentre.member)) return "Bind the active centre of a supported display surface.";
  const eye = roomPoint(host,catalog.eye(host,seated.state)), display = roomPoint(target,catalog.point(target,roles.displayCentre.member));
  if (![...eye,...display].every(Number.isFinite)) return "The geometry solver could not locate both roles.";
  return {nominal:Math.hypot(eye[0]-display[0],eye[1]-display[1],eye[2]-display[2]),points:[eye,display] as [RoomPoint,RoomPoint],edges:[]};
}

/** One criterion on one binding. `scene` is the run's view (runView of inputs.scene), when the caller has it already. */
export function evaluateFinding(rule:Rule,binding:Binding,inputs:RunInputs,catalog:RoomCatalog,scene:SceneView=runView(inputs.scene,catalog)):Finding {
  const {settings}=inputs, local=rule.applies==="customer-drawing", customer=local ? settings.customer : null;
  const limits:Finding["limits"]={};
  if (customer) limits.minimum=customer.minimum;
  else if (rule.minimum!==undefined) limits.minimum=rule.minimum;
  if (rule.maximum!==undefined) limits.maximum=rule.maximum;
  const finding:Finding={criterion:rule.id,title:rule.title,binding:binding.id,status:"open",reason:"",
    citation:WIKI+"#"+rule.anchor,source:rule.source,clause:customer?.reference??rule.clause,edition:rule.edition,interpretation:rule.interpretation,
    roles:binding.roles,nominal:null,interval:null,limits,points:null,edges:[],uncertainty:""};
  const scope=applicability(rule,settings);
  if (scope) { [finding.status,finding.reason]=scope; return finding; }
  if (rule.measure==="observation") {
    finding.status="manual"; finding.reason=rule.interpretation;
    if (inputs.observation) finding.observation=inputs.observation;
    return finding;
  }
  const missing=rule.roles.filter(role=>!Object.hasOwn(binding.roles,role));
  if (missing.length) { finding.reason="Missing role: "+missing.join(", ")+"."; return finding; }
  if (rule.measure==="door-opening" && !doorNamed(scene,binding.roles.threshold)) {
    finding.reason="Bind the threshold of a door of this room."; return finding;
  }
  const geometry=rule.measure==="door-opening" ? measureDoor(scene,catalog,binding.roles) : measureDisplay(scene,catalog,binding.roles);
  if (typeof geometry==="string") { finding.reason=geometry; return finding; }
  Object.assign(finding,geometry);
  // The customer's requirement explicitly describes the mathematical drawing. Public checks require
  // independent bounds on the physical observation, including omitted geometry and model error.
  const evidence=inputs.evidence.find(e=>e.binding===binding.id);
  const radius=local ? 0 : evidence?.basis==="independent" ? evidence.radius : null;
  finding.uncertainty=local ? "Exact in the pinned drawing; projected footprints." :
    evidence ? evidence.source+" ("+evidence.basis+")" : "Total physical measurement error is unbounded.";
  if (radius==null) {
    finding.reason=evidence?.basis==="standard-default" ? "A standard-derived default cannot independently verify the criterion." :
      "Supply an independent bound covering the geometry, pose and site conditions used by this measurement.";
    return finding;
  }
  finding.interval=[Math.max(0,geometry.nominal-radius),geometry.nominal+radius];
  finding.status=compareInterval(finding.interval,limits);
  finding.reason=finding.status==="open" ? "The uncertainty interval crosses a criterion limit." :
    finding.status==="within limit" ? "The entire interval is inside the criterion limits." : "The entire interval lies outside the criterion limits.";
  return finding;
}
