// The view's scope, the last menu of the panel's top line: what the drawing shows (whole scene or one asset) is also its
// navigation; while it shows one asset, a cross beside it goes back to the whole scene. Changing scope only changes this viewer.
import type { RoomScene } from "../../shared/room.ts";
import { h } from "./dom.ts";
import { action, iconAction, icon } from "./room-controls.ts";

export function roomScope(open:(instance:string | null)=>Promise<void>) {
  const name=h("span",null,"Whole scene");
  const heading=h("h2","rm-view-title",name,icon("chevron"));
  const summary=h("summary","rm-scope-trigger",heading);
  summary.setAttribute("aria-label","View scope");
  summary.title="View the whole scene or show one asset";
  const choices=h("div","rm-scope-menu");
  const selector=h("details","rm-scope-selector",summary,choices);
  const back=iconAction("Return to whole scene",()=>activate(null),"close");
  back.classList.add("rm-scope-back"); back.setAttribute("aria-label","Return to whole scene");
  const path=h("nav","rm-scope-path",selector,back);
  path.setAttribute("aria-label","View navigation");
  const node=h("div","rm-scope-head",path);
  let focus:string|null=null, objects:RoomScene["instances"]=[], menuDirty=true;
  function activate(id:string|null) {
    selector.open=false;
    summary.focus({preventScroll:true});
    void open(id);
  }
  function option(label:string,id:string|null) {
    const button=action(label,()=>activate(id),id===null?"room":"cube","rm-scope-option");
    button.setAttribute("aria-label",id===null?"View whole scene":"Focus on "+label);
    button.setAttribute("aria-pressed",String(id===focus));
    if(id===focus) button.append(icon("check"));
    return button;
  }
  function list() {
    if (!menuDirty) return;
    menuDirty=false;
    choices.replaceChildren(option("Whole scene",null));
    if (objects.length) {
      choices.append(h("div","rm-scope-caption","Show one asset"),...objects.map(item=>option(item.label,item.id)));
    }
  }
  selector.addEventListener("toggle",()=>{if(selector.open) list();});
  document.addEventListener("pointerdown",e=>{if(selector.open && !selector.contains(e.target as Node)) selector.open=false;});
  selector.addEventListener("focusout",e=>{if(e.relatedTarget && !selector.contains(e.relatedTarget as Node)) selector.open=false;});
  selector.addEventListener("keydown",e=>{
    if(e.key==="Escape") {e.preventDefault();e.stopPropagation();selector.open=false;summary.focus();return;}
    if(e.key!=="ArrowDown" && e.key!=="ArrowUp") return;
    e.preventDefault();
    if(!selector.open) {selector.open=true;list();}
    const buttons=[...choices.querySelectorAll("button")], here=buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next=here<0 ? (e.key==="ArrowDown"?0:buttons.length-1) : (here+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
    buttons[next]?.focus();
  });
  return {node, update(scene:RoomScene,id:string|null) {
    const changed=id!==focus || objects.length!==scene.instances.length || objects.some((o,n)=>o.label!==scene.instances[n]?.label || o.id!==scene.instances[n]?.id);
    focus=id;objects=scene.instances;
    const item=objects.find(i=>i.id===id);
    back.hidden=!item;
    name.textContent=item?.label ?? "Whole scene";
    if(changed) menuDirty=true;
    if(selector.open) list();
  }};
}
