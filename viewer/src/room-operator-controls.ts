import { seatedAt, type RoomInstance, type RoomPerson, type RoomRelease, type RoomTarget } from "../../shared/room.ts";
import type { SceneView } from "../../shared/scene-view.ts";
import type { OperatorOptions } from "../../shared/room-person.ts";
import type { SliderSpec } from "./room-slider.ts";
import { h } from "./dom.ts";
import { action,field,select } from "./room-controls.ts";

interface Context {
  /** the scene as these controls show it, and the version their edits build on */
  scene:SceneView;base:()=>number;releases:RoomRelease[];apiRoot:string;
  write:(id:string,args:Record<string,unknown>,base?:number)=>Promise<boolean>;
  embedded?:boolean;
  bodySlider:(person:string,spec:SliderSpec)=>HTMLElement;
  /** a slider of a standing person's spot (x, y metres; heading degrees) */
  spotSlider?:(person:string,spec:SliderSpec)=>HTMLElement;
  details:(key:string,label:string,children:Node[],hint?:string)=>HTMLElement;
}
const definitions=new Map<string,Promise<OperatorOptions>>();
function choices(c:Context,who:Record<string,string>,sex:string,style:string) {
  const key=[c.apiRoot,JSON.stringify(who),sex,style].join("/");
  let existing=definitions.get(key);
  if (!existing) {
    existing=fetch(c.apiRoot+"/command",{method:"POST",headers:{"Content-Type":"application/json","X-Synergon":"1"},body:JSON.stringify({id:"person.options",args:{...who,sex,style}})})
      .then(async r=>{ const data=await r.json(); if(!r.ok||!data.ok)throw new Error(data.error?.message??"Cannot load operator controls.");return data.result as OperatorOptions; })
      .catch(e=>{definitions.delete(key);throw e;});
    definitions.set(key,existing);
  }
  return existing;
}
const asChoices=(values:string[])=>values.map(value=>({value,label:value}));
/** The Seated operator section of a station's card: the person seated there, or a button that seats one. */
export function roomOperatorControls(c:Context&{item:RoomInstance;release:RoomRelease}) {
  const {item,scene,write,details}=c,person=seatedAt(scene,item.id);
  if(!person) {
    // a station seats its operator; a plain chair seats a person drawn from an installed station's person package
    const btn=action(c.release.people?"Seat an operator":"Seat a person",()=>void write("person.add",{seat:item.id},c.base()),"person");
    return details(item.id+"/operator",c.release.people?"Seated operator":"Seated person",[btn]);
  }
  const content=personControls({...c,person});
  return c.embedded?h("div","rm-disclosure-body",...content):details(item.id+"/operator",c.release.people?"Seated operator":"Seated person",content,person.label);
}
/** Target choices of a standing person: the scene's screens and the other people. */
function targetChoices(scene:SceneView,releases:RoomRelease[],self:string) {
  const out:{value:string;label:string}[]=[];
  for (const i of scene.assets) {
    const r=releases.find(x=>x.id===i.release);
    for (const m of r?.members ?? []) if (/^S_/.test(m.id)) out.push({value:"i:"+i.id+"/"+m.id,label:i.label+": "+m.label.replace(/\s*:\s*lit area$/i,"")});
  }
  for (const p of scene.people) if (p.id!==self) out.push({value:"p:"+p.id,label:p.label});
  return out;
}
const encode=(t:RoomTarget|undefined)=>!t?"":"person" in t?"p:"+t.person:"i:"+t.instance+"/"+t.member;
const decode=(v:string):RoomTarget|null=>v.startsWith("p:")?{person:v.slice(2)}:v.startsWith("i:")?{instance:v.slice(2,v.indexOf("/")),member:v.slice(v.indexOf("/")+1)}:null;
/** One person's controls: body, look and, by where it is, its seated targets (its station's parts) or its standing spot and
 *  aims (screens of the scene, other people); then Remove. */
export function personControls(c:Context&{person:RoomPerson}):Node[] {
  const {person,scene,write}=c,state=person.state,body=h("div","rm-disclosure-body"),content:Node[]=[body];
  const submit=(patch:Record<string,unknown>)=>write("person.set",{person:person.id,...patch},c.base());
  const choice=(label:string,items:{label:string;value:string}[],value:string,apply:(value:string)=>void)=>{
    const picker=select(label,items,value);picker.onchange=()=>apply(picker.value);return field(label,picker);
  };
  const change=(key:string)=>(v:string)=>void submit({[key]:v});
  const host=person.seat!==undefined ? scene.assets.find(i=>i.id===person.seat) : undefined;
  const release=c.releases.find(r=>r.id===(person.sit ? undefined : host?.release ?? person.stand?.release));
  const setup=async()=>{
    const config=await choices(c,{person:person.id},state.sex,state.style);
    if(person.stand && c.spotSlider) {
      const spot=h("div","rm-slider-list"),{room}=scene,st=person.stand;
      spot.append(c.spotSlider(person.id,{key:"x",label:"East",unit:"m",value:st.x,low:0,high:room.width,min:0,max:room.width,step:.01}),
        c.spotSlider(person.id,{key:"y",label:"North",unit:"m",value:st.y,low:0,high:room.depth,min:0,max:room.depth,step:.01}),
        c.spotSlider(person.id,{key:"heading",label:"Facing",unit:"°",value:st.heading,low:-180,high:180,min:-180,max:180,step:1}));
      body.append(h("p","rm-help","Standing on the floor. Drag the person in the plan to move it."),spot);
    }
    body.append(choice("Body preset",[{value:"",label:"Custom body"},...asChoices(config.presets)],state.preset??"",v=>{if(v)void submit({preset:v});}),
      choice("Sex",asChoices(["female","male"]),state.sex,change("sex")),
      choice("Appearance",[{value:"dressed",label:"Work clothes"},{value:"clay",label:"Clay"}],state.style,change("style")));
    if(state.style==="dressed") {
      body.append(choice("Skin tone",config.tones.map(t=>({value:t.id,label:t.label})),state.tone,change("tone")));
      const wear=h("div","rm-wear-options");
      for(const [key,label] of [["glasses","Safety glasses"],["headset","Headset"]] as const) {
        const check=h("input");check.type="checkbox";check.checked=state[key];check.onchange=()=>void submit({[key]:check.checked});
        wear.append(h("label","rm-field-label",check,label));
      }
      body.append(wear);
    }
    const dimensions=h("div","rm-slider-list"), main=h("div","rm-slider-list");
    for(const ctrl of config.controls) {
      const slider=c.bodySlider(person.id,{key:ctrl.id,label:ctrl.label,unit:ctrl.unit,value:state.body[ctrl.id]??ctrl.default,
        low:ctrl.min,high:ctrl.max,min:ctrl.min,max:ctrl.max,step:ctrl.step});
      (["stature","mass"].includes(ctrl.id)?main:dimensions).append(slider);
    }
    const proportions=c.embedded?h("details","rm-disclosure",h("summary",null,"Body proportions"),dimensions)
      :c.details(person.id+"/proportions","Body proportions",[dimensions]);
    body.append(main,proportions);
    if(person.stand) {
      const targets=targetChoices(scene,c.releases,person.id), aims=person.stand.aims??{};
      const aim=(key:string,v:unknown)=>void submit({aims:{[key]:v}});
      body.append(choice("Looks at",[{value:"",label:"Straight ahead"},...targets],encode(aims.look),v=>aim("look",decode(v))));
      for(const [key,label] of [["right_hand","Right hand"],["left_hand","Left hand"]] as const) {
        const hand=aims[key];
        body.append(choice(label,[{value:"",label:"Relaxed"},...targets.map(t=>({...t,label:"Points at "+t.label}))],hand?.mode==="point"?encode(hand.target):"",
          v=>aim(key,v?{mode:"point",target:decode(v)}:{mode:"rest"})));
      }
      const free=scene.assets.filter(i=>c.releases.find(r=>r.id===i.release)?.seat && !seatedAt(scene,i.id));
      if(free.length) body.append(choice("Sit down at",[{value:"",label:"Stays standing"},...free.map(i=>({value:i.id,label:i.label}))],"",v=>{if(v)void submit({seat:v});}));
      return;
    }
    if(person.sit) {
      // a person on a plain chair: one posture (seated); the gaze and the hands aim at the scene, the feet stay on the floor
      const targets=targetChoices(scene,c.releases,person.id), screens=targets.filter(t=>t.value.startsWith("i:")), aims=person.sit.aims??{};
      const aim=(key:string,v:unknown)=>void submit({aims:{[key]:v}});
      body.append(h("p","rm-help","Seated in "+(host?.label ?? "a chair")+". Seat height, swivel and backrest are the chair's own adjustments."),
        choice("Looks at",[{value:"",label:"The desk's screen, or straight ahead"},...targets],encode(aims.look),v=>aim("look",decode(v))));
      for(const [key,label] of [["right_hand","Right hand"],["left_hand","Left hand"]] as const) {
        const hand=aims[key], value=!hand?"":hand.mode==="armrest"||hand.mode==="lap"?"m:"+hand.mode:hand.mode==="point"?encode(hand.target):"";
        body.append(choice(label,[{value:"",label:"Rests on the desk, else the armrest"},{value:"m:armrest",label:"On the armrest"},{value:"m:lap",label:"In the lap"},
          ...screens.map(t=>({...t,label:"Points at "+t.label}))],value,
          v=>aim(key,!v?null:v.startsWith("m:")?{mode:v.slice(2)}:{mode:"point",target:decode(v)})));
      }
      body.append(action("Stand up beside the chair",()=>void submit({stand:{}}),undefined,"rm-quiet"));
      return;
    }
    body.append(choice("Posture",config.postures.map(value=>({value,label:value==="operating"?"Operating":value==="RELAXED_STAND"?"Relaxed stand":value})),state.posture,change("posture")));
    if(state.posture!=="operating") { body.append(h("p","rm-help","This library posture is shown beside its host. Select Operating to bind the seat, measure the eye and set targets."));return; }
    const targets=(release?.members??[]).filter(m=>/^[CDS]_/.test(m.id)).map(m=>({value:m.id,label:m.label}));
    const aims=state.aims??{};
    const patch=(key:string,v:unknown)=>void submit({aims:{[key]:v}});
    body.append(choice("Gaze",[{value:"",label:"Default gaze"},...targets],aims.look??"",v=>patch("look",v||null)));
    for(const [key,label] of [["left_hand","Left hand"],["right_hand","Right hand"],["left_foot","Left foot"],["right_foot","Right foot"]] as const) {
      const hand=key.endsWith("hand"),aim=aims[key],mode=aim?.mode??"default";
      const modes=hand?[["default","Grip joystick"],["rest","Rest on armrest"],["point","Point at target"],["touch","Touch target"]]:
        [["default","On pedal"],["floor","On floor"],["on","On target"]];
      const m=select(label+" action",modes.map(([value,label])=>({value,label})),mode);
      const t=select(label+" target",targets,aim&&"target" in aim?aim.target:targets[0]?.value);
      const targetField=field(label+" target",t),needsTarget=()=>["point","touch","on"].includes(m.value);
      targetField.hidden=!needsTarget();
      const apply=action("Apply "+label.toLowerCase()+" target",()=>{if(t.value)patch(key,{mode:m.value,target:t.value});});
      apply.hidden=!needsTarget();
      m.onchange=()=>{
        targetField.hidden=apply.hidden=!needsTarget();
        if(!needsTarget())patch(key,m.value==="default"?null:{mode:m.value});
      };
      body.append(field(label+" action",m),targetField,apply);
    }
    body.append(action("Stand up beside the station",()=>void submit({stand:{}}),undefined,"rm-quiet"));
  };
  void setup().catch(e=>body.append(h("p","rm-error",e instanceof Error?e.message:String(e))));
  content.push(action(person.stand||person.sit?"Remove this person":"Unseat operator",()=>void write("person.remove",{person:person.id},c.base()),undefined,"rm-quiet"));
  return content;
}
