// Local camera and selection never write to the room. A pointer gesture commits one placement through the caller's scene writer.
import { disposeRoomAsset, loadRoomAsset, PlacedAsset, type RoomAsset } from "./room-assets-renderer.ts";
import { lastRefill, pictureCounts } from "./lean-pictures.ts";
import { RoomPlan, type Drawing, type Lighting, type RoomMeasurement, type RoomViewCallbacks } from "./room-plan-renderer.ts";
import type { Change, RoomOrbit } from "./room-orbit-renderer.ts";
import { mountLiveContent } from "./room-frames.ts";
import { LOCAL } from "./local.ts";
import type { RoomAvatar } from "./room-person-renderer.ts";
import type { PeopleMotion } from "./room-people-motion.ts";
import type { PeopleDetail } from "./room-people-detail.ts";
import { personPackageUrl, prefetchPerson } from "./room-person-prefetch.ts";
import type { CameraPreset, OrbitCamera, PlanCamera, RoomViewLink } from "./room-camera-state.ts";
import { withAsset } from "../../shared/scene-view.ts";
import { PERSON_SELECTION, seatedAt, type AssetPlace, type RoomPerson, type RoomPoint, type RoomRelease, type RoomTarget, type StandPoints } from "../../shared/room.ts";
import type { SceneView } from "../../shared/scene-view.ts";
import type { JointValue } from "../../shared/pose.ts";
import { sitAround } from "../../shared/room-sit.ts";
import type { ChairAround } from "./person/chair-binding.ts";
import { CABLING, cablingLegend, type CablingList } from "./room-cabling.ts";
import type { AssessShown } from "./assess-room.ts";
import type { AssessLayer } from "./room-assess-3d.ts";
import type { PadInput } from "./gamepad.ts";
import { DESIGN } from "../../shared/room-design-names.ts";

export type { RoomMeasurement, RoomPlacement, RoomViewCallbacks } from "./room-plan-renderer.ts";
export type RoomViewMode = "plan" | "3d";
export function mountRoomView(host: HTMLElement, callbacks: RoomViewCallbacks, options: { api?: string } = {}) {
  const stage = document.createElement("div"); stage.className="rv-stage rv-no-labels";
  const orbitHost=document.createElement("div"); orbitHost.className="rv-orbit"; orbitHost.hidden=true;
  const status=document.createElement("div"); status.className="rv-status"; status.setAttribute("role","status"); status.hidden=true;
  // The central progress card: what is loading or being prepared. The view stays movable meanwhile; X hides the card
  // until the work in progress is done.
  // Screen readers hear each new step, not every object count (the count is aria-hidden).
  const progressText=document.createElement("span"); progressText.setAttribute("role","status"); progressText.setAttribute("aria-live","polite");
  const progressCount=document.createElement("span"); progressCount.className="rv-progress-count"; progressCount.setAttribute("aria-hidden","true");
  const progressClose=document.createElement("button"); progressClose.type="button"; progressClose.className="rv-progress-close";
  progressClose.setAttribute("aria-label","Hide progress"); progressClose.title="Hide progress";
  progressClose.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const progress=document.createElement("div"); progress.className="rv-progress"; progress.hidden=true;
  progress.append(Object.assign(document.createElement("span"),{className:"rv-spinner"}),progressText,progressCount,progressClose);
  const busy=new Map<string,[string,string]>(); let progressDismissed=false;
  const setBusy=(key:string,message:string|null,count="")=>{
    if (message) busy.set(key,[message,count]); else busy.delete(key);
    if (!busy.size) progressDismissed=false;
    const [text,n]=[...busy.values()].at(-1) ?? ["",""];
    if (progressText.textContent!==text) progressText.textContent=text;
    progressCount.textContent=n; progress.hidden=!text || progressDismissed;
  };
  progressClose.onclick=()=>{progressDismissed=true;progress.hidden=true;};
  host.append(stage);
  const plan=new RoomPlan(stage,callbacks);
  // the cabling layer's legend, over the drawing while the layer is shown (plan and 3D)
  const legend=document.createElement("div"); legend.className="rv-cabling-legend"; legend.hidden=true;
  legend.setAttribute("role","group"); legend.setAttribute("aria-label","Cabling legend");
  stage.append(orbitHost,status,progress,legend);
  const assets=new Map<string,RoomAsset>(), fetching=new Set<string>(), failures=new Map<string,string>();
  const models=new Map<string,PlacedAsset>();
  // live screen content: pages laid over the flat screens (room-frames.ts)
  const live=mountLiveContent({stage,api:options.api,model:id=>models.get(id),mode:()=>mode,lighting:()=>lighting});
  const local=LOCAL;
  if (local) (window as unknown as Record<string,unknown>).__synergonLive=live.debug;
  // checks and review pictures on a local installation: the people as drawn, and a perspective view from anywhere
  if (local) (window as unknown as Record<string,unknown>).__synergonView={
    people:()=>[...figures].map(([id,f])=>({id,shown:up(f),loading:f.loading,eyes:f.avatar?.eyes ?? null,whole:!!f.avatar?.complete,px_m:f.avatar && detail ? Math.round(detail.scale(f.avatar)) : null})),
    /** the person packages held now, each once: how many people each draws, whether its textures are whole; what the graphics
     *  chip holds for the whole view (counts) */
    families:()=>orbit ? {held:personCode?.peopleFamilies(orbit.renderer) ?? [],memory:{...orbit.renderer.info.memory}} : null,
    /** what the page holds only while it is needed: the pictures behind the textures (watched, and let go of after their upload)
     *  and the people's decoder workers */
    memory:()=>({pictures:pictureCounts(),refill:{...lastRefill},decoders:personCode?.decodersState() ?? null}),
    /** a person's drawn skin as check sums per mesh */
    skin:(id:string)=>figures.get(id)?.avatar?.skin() ?? null,
    eye:(from:RoomPoint,to:RoomPoint,fov=40)=>{ if(!orbit) throw new Error("no 3D view"); orbit.eye(from,to); orbit.restoreLook({yaw:0,pitch:0,fov}); eye=true; eyeOf=null; for(const f of figures.values()) if(up(f)) f.avatar?.show(true); },
    leaveEye:()=>leaveEye(),
    /** the room camera as a view link carries it (measurements: start an orbit from a given view) */
    camera:()=>orbit?.cameraState(),
    setCamera:(state:Parameters<NonNullable<typeof orbit>["restoreCamera"]>[0])=>{ leaveEye(); orbit?.restoreCamera(state); },
    /** draw now, as a still or a moving camera does, and read the picture back (RGBA bytes of the drawing buffer) */
    frame:(moving=false)=>{ if(!orbit) return null; orbit.renderNow(moving); const gl=orbit.renderer.getContext(), w=gl.drawingBufferWidth, h=gl.drawingBufferHeight, px=new Uint8Array(w*h*4); gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px); return {w,h,px}; },
    /** the room key's shadow as set up, and what each person's soft-shadow filter was given (checks) */
    keyShadow:()=>{ const k=orbit?.personKey(); return k ? { ...k.shadow, people:[...figures.values()].map(f=>f.avatar?.shadowUniforms()).filter(Boolean) } : null; },
    scene:()=>orbit?.sceneForChecks(),
    room:()=>orbit?.roomState() ?? null,
    /** the cabling layer as drawn: in 3D (meshes by system, path count) and in the plan (lines by system, bands) */
    cabling:()=>({layers:[...layers],data:!!cabling,version:cabling?.version ?? null,orbit:orbit?.cablingState() ?? null,
      plan:{systems:[...plan.svg.querySelectorAll<SVGElement>(".rv-cable[data-system]")].map(e=>e.dataset.system),paths:plan.svg.querySelectorAll(".rv-path").length},
      equipment:{plan:[...plan.svg.querySelectorAll<SVGElement>(".rv-object")].map(e=>e.dataset.instance).filter(id=>releases.find(r=>r.id===scene?.assets.find(i=>i.id===id)?.release)?.layer),
        orbit:[...models.values()].filter(m=>m.release.layer && m.holder.visible).map(m=>m.id)}}),
    redraw:()=>orbit?.invalidate(),
    /** the view's camera as a view link carries it, and how often the 3D view has drawn (game controller check) */
    link:()=>cameraState(),
    counts:()=>orbit?.counts() ?? null,
    /** who moves now and the renders asked for it (room-people-motion.ts); per person the eyes, lids and a chest point as posed */
    motion:()=>motion?.state() ?? null,
    bodies:()=>[...figures].flatMap(([id,f])=>up(f) && f.avatar ? [{id,...f.avatar.pose()}] : []),
    /** the viewing check as drawn in the room: in 3D (the layer's objects, marks and labels) and in the plan */
    assessment:()=>({shown:!!assess,finding:assess?.selection?.index ?? null,orbit:assessLayer?.state() ?? null,
      plan:{eyes:plan.svg.querySelectorAll(".as-plan .as-eye").length,limits:plan.svg.querySelectorAll(".as-plan .as-limit").length}}),
    /** per drawn person: the lowest sole point above its floor (mm) and how many skin points lie inside a part of an asset.
     *  A standing person: inside a part's mesh box in its own frame, grown by `margin` metres. The operators seated in a
     *  station are skipped: they sit on their seat. A person on a plain chair (`seated`: its chair) touches parts on purpose
     *  (its hands on a keyboard, its forearms on a worktop, its body on the cushion), so a box is too coarse: a skin point
     *  counts when it lies inside the part's own closed mesh (rays from it cross the mesh an odd number of times) and deeper
     *  than `hard` metres; `deepest_mm` has the deepest point per part and `deepest_at` where it is and on which of the
     *  person's meshes. The skin is the body as posed, before the drawn flattening on the cushion and the backrest, so the
     *  chair's cushion and backrest report the body's designed sink into them (the seat rule's and the backrest's press). */
    clearance:async(margin=0,hard=0.004)=>{
      const THREE=await import("three"), boxes:{name:string;owner:string;mesh:import("three").Mesh;inv:import("three").Matrix4;box:import("three").Box3}[]=[];
      // every part of every asset; a person seated in an asset is a child of its model and is not one of its parts
      const collect=(id:string,o:any)=>{ if (o.userData?.roomOperator!==undefined || o.userData?.roomPerson!==undefined) return;
        if(o.isMesh && o.visible && o.geometry){ o.geometry.computeBoundingBox(); o.updateWorldMatrix(true,false); boxes.push({name:id+"/"+(o.userData.roomMember ?? o.name),owner:id,mesh:o,inv:o.matrixWorld.clone().invert(),box:o.geometry.boundingBox.clone().expandByScalar(margin)}); }
        for (const c of o.children) collect(id,c); };
      for (const [id,m] of models) collect(id,m.holder);
      const out:Record<string,unknown>[]=[], v=new THREE.Vector3();
      /** how deep a point (in the mesh's own frame) lies inside a closed mesh, metres (0: outside): the crossings of two
       *  rays must both be odd; then the distance to the nearest triangle. Plain loops over the mesh's triangles. */
      const tris=new Map<import("three").Mesh,Float32Array>();
      const trianglesOf=(mesh:import("three").Mesh)=>{
        let t=tris.get(mesh); if (t) return t;
        const P=mesh.geometry.attributes.position, I=mesh.geometry.index, n=I ? I.count : P.count; t=new Float32Array(n*3);
        for (let k=0;k<n;k++) { const i=I ? I.getX(k) : k; t[3*k]=P.getX(i); t[3*k+1]=P.getY(i); t[3*k+2]=P.getZ(i); }
        tris.set(mesh,t); return t;
      };
      const crossings=(t:Float32Array,px:number,py:number,pz:number,dx:number,dy:number,dz:number)=>{
        let n=0;
        for (let k=0;k<t.length;k+=9) {
          const ax=t[k],ay=t[k+1],az=t[k+2], e1x=t[k+3]-ax,e1y=t[k+4]-ay,e1z=t[k+5]-az, e2x=t[k+6]-ax,e2y=t[k+7]-ay,e2z=t[k+8]-az;
          const hx=dy*e2z-dz*e2y, hy=dz*e2x-dx*e2z, hz=dx*e2y-dy*e2x, det=e1x*hx+e1y*hy+e1z*hz;
          if (det>-1e-12 && det<1e-12) continue;
          const inv=1/det, sx=px-ax, sy=py-ay, sz=pz-az, u=inv*(sx*hx+sy*hy+sz*hz); if (u<0 || u>1) continue;
          const qx=sy*e1z-sz*e1y, qy=sz*e1x-sx*e1z, qz=sx*e1y-sy*e1x, w=inv*(dx*qx+dy*qy+dz*qz); if (w<0 || u+w>1) continue;
          if (inv*(e2x*qx+e2y*qy+e2z*qz)>1e-9) n++;
        }
        return n;
      };
      const nearest=(t:Float32Array,px:number,py:number,pz:number)=>{
        let best=Infinity; const A=new THREE.Vector3(), B=new THREE.Vector3(), C=new THREE.Vector3(), Pn=new THREE.Vector3(px,py,pz), Q=new THREE.Vector3(), tri=new THREE.Triangle();
        for (let k=0;k<t.length;k+=9) { tri.set(A.set(t[k],t[k+1],t[k+2]),B.set(t[k+3],t[k+4],t[k+5]),C.set(t[k+6],t[k+7],t[k+8])); tri.closestPointToPoint(Pn,Q); const d=Q.distanceToSquared(Pn); if (d<best) best=d; }
        return Math.sqrt(best);
      };
      const insideMesh=(mesh:import("three").Mesh,local:import("three").Vector3)=>{
        const t=trianglesOf(mesh);
        if (crossings(t,local.x,local.y,local.z,.3123,.8711,.3789)%2===0 || crossings(t,local.x,local.y,local.z,-.5231,.2117,-.8256)%2===0) return 0;
        return nearest(t,local.x,local.y,local.z);
      };
      for (const [id,f] of figures) {
        const p=scene?.people.find(q=>q.id===id); if(!up(f) || !(p?.stand || p?.sit)) continue;
        const probe=f.avatar!.probe()!, inside:Record<string,number>={}, deepest:Record<string,number>={}, where:Record<string,unknown>={}, own=p.sit ? p.seat : undefined;
        const p0=new THREE.Vector3();
        for (const [n,skin] of probe.skin.entries()) for (let k=0;k<skin.length;k+=3*7) for (const b of boxes) {     // every 7th point
          p0.set(skin[k],skin[k+1],skin[k+2]); v.copy(p0).applyMatrix4(b.inv); if (!b.box.containsPoint(v)) continue;
          if (!own) { inside[b.name]=(inside[b.name]??0)+1; continue; }
          const d=insideMesh(b.mesh,v); if (d>hard) { inside[b.name]=(inside[b.name]??0)+1; const mmDeep=Math.round(d*10000)/10; if (mmDeep>(deepest[b.name]??0)) { deepest[b.name]=mmDeep; where[b.name]={mesh:probe.names[n],room:[p0.x,-p0.z,p0.y].map(x=>Math.round(x*1000)/1000)}; } }
        }
        out.push({id,...(p.sit?{seated:p.seat}:{}),sole_mm:Math.round(probe.sole*10000)/10,inside,...(p.sit?{deepest_mm:deepest,deepest_at:where}:{}),eyes:probe.eyes,report:probe.report});
      }
      return out;
    },
  };
  let posePreview:{part:string;values:Record<string,JointValue>}|undefined;
  let poseFrame=0;
  /** The placements with a joint shown as dragged: each, and who sits there, is posed again as saved once it is not any more. */
  const previewed=new Set<string>();
  function applyPose(model:PlacedAsset,asset:AssetPlace) {
    const values=posePreview?.part===asset.id ? posePreview.values : undefined;
    const posed=values ? {...asset,pose:{...asset.pose,...values}} : asset;
    model.apply(posed,mode==="plan");
    return posed;
  }
  function paintPoses(previewOnly=false) {
    if (!scene || disposed) return;
    for (const item of scene.assets) {
      const model=models.get(item.id);
      // a step of a drag moves one placement's joints; the others stand
      if (!model || (previewOnly && posePreview && item.id!==posePreview.part && !previewed.has(item.id))) continue;
      const posed=applyPose(model,item), dragged=posed!==item, was=previewed.has(item.id);
      if (dragged) previewed.add(item.id); else previewed.delete(item.id);
      const seated=seatedAt(scene,item.id), fig=seated && figures.get(seated.id);
      if (seated && fig && (dragged || was) && mode==="3d" && !fig.loading) {
        if (seated.sit) fig.avatar?.previewSit(model,posed,sitAroundOf(seated,posed),dragged); else fig.avatar?.previewPose(model,posed,seated,dragged);
      }
    }
    clearTimeout(restTimer);
    if (posePreview && previewed.size) restTimer=window.setTimeout(poseAtRest,REST_MS);
    if (previewOnly && mode==="3d") { if (posePreview) orbit?.invalidateDrag(); else orbit?.invalidate(); }
    else paint(posePreview ? "drag" : "scene");
  }
  /** The steps of a drag keep the map of how deep the person sinks into the seat, which is right for the cushion and wrong for the
   *  pods beside the legs once the seat slides (trousers with holes, seen 2026-12-02). So a drag that rests poses the person once
   *  more, with the map drawn anew: shortly before the orbit view draws the sharp picture (RoomOrbit.settleMs, 160 ms). */
  const REST_MS=110;
  let restTimer=0;
  function poseAtRest() {
    const item=posePreview && scene?.assets.find(i=>i.id===posePreview!.part), model=item && models.get(item.id);
    const seated=item && scene && seatedAt(scene,item.id), fig=seated && figures.get(seated.id);
    if (!item || !model || !seated || !fig || fig.loading || mode!=="3d" || disposed) return;
    const posed=applyPose(model,item);
    if (seated.sit) fig.avatar?.previewSit(model,posed,sitAroundOf(seated,posed)); else fig.avatar?.previewPose(model,posed,seated);
    orbit?.invalidateLook();
  }
  function schedulePose() {
    if (!poseFrame && !disposed) poseFrame=requestAnimationFrame(()=>{poseFrame=0;paintPoses(true);});
  }
  let scene:SceneView | undefined, releases:RoomRelease[]=[];
  const hiddenParts = new Set<string>();
  let grid=true, labels=false, eye=false, lighting:Lighting="day";
  let colours:"natural"|"parts"|"evidence"="natural";
  /** The information layers shown in this browser (not a scene edit), and the cabling layer's layer.list reply. */
  let layers=new Set<string>(), cabling:CablingList|null=null;
  const showLegend=()=>{ legend.hidden=!layers.has(CABLING) || !!focused; };
  // Design mode (room-design-look.ts, loaded when it is first switched on): the objects' statuses and looks, and the objects the
  // panel's filter outlines. The 3D view draws the looks and outlines once their programs are built (RoomOrbit.warmDesign).
  /** Design mode's shading of the objects by their look; off: the badges alone (a choice of this browser, the panel's). */
  let designShaded=true;
  let designOutline:ReadonlySet<string>=new Set(), designCode:typeof import("./room-design-look.ts")|undefined, designLoading:Promise<void>|undefined, designWarm:RoomOrbit|undefined;
  function syncDesign() {
    if (!layers.has(DESIGN) || disposed) return;
    if (!designCode) {
      designLoading ??= import("./room-design-look.ts").then(m=>{ designCode=m; paint("look"); }).catch(e=>{ designLoading=undefined; report(e); });
      return;
    }
    if (orbit && mode==="3d" && designWarm!==orbit) {
      const o=designWarm=orbit;
      void o.warmDesign(designCode.designMaterials(), designCode.designSilhouettes()).catch(e=>{ if (designWarm===o) designWarm=undefined; report(e); });
    }
  }
  /** Two scenes that differ in their design decisions only (and the version): nothing is drawn anew but the statuses. */
  const designOnly=(a:SceneView,b:SceneView)=>{
    if (JSON.stringify(a.design)===JSON.stringify(b.design)) return false;
    // byId and the tree are derived from the rest, which is compared
    const field=(s:SceneView,k:string)=>JSON.stringify((s as unknown as Record<string,unknown>)[k]);
    for (const k of new Set([...Object.keys(a),...Object.keys(b)])) if (!["version","design","byId","tree"].includes(k) && field(a,k)!==field(b,k)) return false;
    return true;
  };
  // The viewing check in the room (assess-room.ts): what the Assessment tab asks to be drawn, and the 3D layer that
  // draws it (room-assess-3d.ts, loaded when first wanted; asked for again if that failed).
  let assess:AssessShown|null=null, assessLayer:AssessLayer|undefined, assessLoading:Promise<void>|undefined, assessFailed=false;
  function syncAssess() {
    if (disposed) return;
    if (assessLayer) { assessLayer.show(assess); orbit?.invalidateLook(); }
    else if (assess && orbit && mode==="3d") {
      assessLoading ??= import("./room-assess-3d.ts").then(async({AssessLayer})=>{
        if (disposed || !orbit) return;
        const layer=new AssessLayer(orbit.overlayHost);
        await orbit.addLayer(layer);
        if (disposed) { layer.dispose(); return; }
        assessLayer=layer; layer.start(); layer.show(assess); orbit.invalidateLook();
        // (loaded after a failure: the notice of that failure goes)
        if (assessFailed) { assessFailed=false; statusLine(); }
      }).catch(e=>{ assessFailed=true; report(e); }).finally(()=>{ if (!assessLayer) assessLoading=undefined; });
    }
    frameAssess();
  }
  // A selected finding is framed in the view it is shown in, in the part of the drawing its card leaves free. Per view:
  // which finding and which cover were framed last, the camera that frame ends at, and the camera as it stood before
  // the first finding was framed. That last one is data: it is given back by a glide, at once (the 3D view not on
  // screen, or an operator's eye), or into the camera kept for the room while one asset is shown.
  interface Framed<C> { finding:string; cover:string; at:C; before:C }
  let framed3d:Framed<OrbitCamera>|undefined, framedPlan:Framed<PlanCamera>|undefined;
  /** How long the camera glides to a finding and back (milliseconds; none where the person asked for less motion). */
  const GLIDE_MS=420;
  const near=(a:number[],b:number[],by:number)=>a.every((x,k)=>Math.abs(x-b[k]!)<=by);
  /** The same camera, to a couple of millimetres: a person who moved it since is left where they are. */
  const sameOrbit=(a:OrbitCamera,b:OrbitCamera)=>near(a.position,b.position,2e-3) && near(a.target,b.target,2e-3) && Math.abs(a.zoom-b.zoom)<=1e-3*Math.max(1,b.zoom);
  const samePlan=(a:PlanCamera,b:PlanCamera)=>near(a.center,b.center,2e-3) && Math.abs(a.zoom-b.zoom)<=1e-3;
  function frameAssess() {
    const s=assess?.shapes, chosen=assess?.selection;
    if (!assess || !s || !chosen) {
      // nothing selected: a camera that still stands where the last frame put it goes back to where it stood before
      if (framed3d && orbit) {
        const {at,before}=framed3d;
        if (focused) { if (roomReturn?.orbit && sameOrbit(roomReturn.orbit,at)) roomReturn.orbit=before; }
        else if (sameOrbit(orbit.cameraGoal(),at)) orbit.glideTo(before,mode==="3d" && !eye ? GLIDE_MS : 0);
      }
      if (framedPlan) {
        const {at,before}=framedPlan;
        if (focused) { if (roomReturn?.plan && samePlan(roomReturn.plan,at)) roomReturn.plan=before; }
        else if (samePlan(plan.cameraState(),at)) plan.restoreCamera(before);
      }
      framed3d=framedPlan=undefined;
      return;
    }
    if (focused) return;
    // a new finding is framed; the same finding again (its card made smaller or whole) only while the camera still
    // stands where the last frame put it
    const finding=assess.reply.fingerprint+"/"+chosen.index, cover=Math.round(assess.cover.left)+"/"+Math.round(assess.cover.right), [min,max]=s.box;
    if (mode==="3d" && orbit && !eye && (framed3d?.finding!==finding || framed3d.cover!==cover)) {
      const here=orbit.cameraGoal(), moved=framed3d?.finding===finding && !sameOrbit(here,framed3d.at);
      const at=moved ? null : orbit.frameBox(min,max,s.frame,assess.cover,GLIDE_MS);
      if (at) framed3d={finding,cover,at,before:framed3d?.before ?? here}; else if (framed3d) framed3d={...framed3d,finding,cover};
    }
    if (mode==="plan" && (framedPlan?.finding!==finding || framedPlan.cover!==cover)) {
      const here=plan.cameraState(), moved=framedPlan?.finding===finding && !samePlan(here,framedPlan.at);
      if (moved) framedPlan={...framedPlan!,cover};
      else framedPlan={finding,cover,at:plan.frame([min[0],min[1]],[max[0],max[1]],assess.cover),before:framedPlan?.before ?? here};
    }
  }
  const cameraChanged=()=>stage.dispatchEvent(new Event("room-camera-change",{bubbles:true}));
  const leaveEye=()=>{live.viewChanged();eye=false;eyeOf=null;orbit?.leaveEye();for(const f of figures.values())if(up(f))f.avatar?.show(true);cameraChanged();};
  let focused:string|null=null, paintedScope:string|null=null, focusEpoch=0;
  let roomReturn:RoomViewLink|undefined;
  const shownInstances=()=>focused ? scene?.assets.filter(i=>i.id===focused)??[] : scene?.assets??[];
  let selected:string|null=null, member:string|null=null, measurement:RoomMeasurement|null=null, placeAlone=false;
  let mode:RoomViewMode="plan", orbit:RoomOrbit|undefined, disposed=false;
  let orbitLoading:Promise<void>|undefined;
  // One figure per person of the scene (by id): its avatar, the key of what it shows, the key it should show. People are
  // posed one at a time, the first seated person first (cold startup: the first is not slowed by the others).
  // `up`: shown since it came. Somebody is shown only as they stay: posed but not up while what they aim at is still to come.
  interface Figure { avatar?: RoomAvatar; key: string; up: boolean; loading: boolean; epoch: number }
  const up=(f?:Figure)=>!!f?.up && !!f.key;
  const figures=new Map<string,Figure>();
  /** The people's breathing, blinks and eye movement (room-people-motion.ts) and their whole textures on need
   *  (room-people-detail.ts), loaded with the first person. */
  let motion:PeopleMotion|undefined, detail:PeopleDetail|undefined, personCode:typeof import("./room-person-renderer.ts")|undefined;
  const shownPeople=()=>[...figures].flatMap(([id,f])=>up(f) && !f.loading && f.avatar ? [{id,avatar:f.avatar}] : []);
  /** This machine has yet to build the 3D view's programs (RoomOrbit.fresh), once that is known. */
  let fresh:boolean|undefined;
  let peopleEpoch=0, pumping=false, eyeOf:string|null=null, personWaiting=false;
  const notice = (message?:string) => { status.textContent=message ?? ""; status.hidden=!message; };
  const report = (e:unknown) => {
    const message=e instanceof Error ? e.message : String(e);
    notice(message); callbacks.onError?.(message);
  };
  function statusLine() {
    if (!scene) return;
    for (const i of shownInstances()) if (failures.has(i.release)) { notice(failures.get(i.release)); return; }
    const missing=shownInstances().filter(i => !models.has(i.id)).length, total=shownInstances().length;
    setBusy("objects", missing ? "Loading the scene." : null, missing ? (total-missing) + " of " + total : "");
    const due=scene.people.filter(p=>(!focused || p.seat===focused) && placeOf(p).release);
    const what=due.length!==1 ? "Placing people ("+due.filter(p=>up(figures.get(p.id))).length+" of "+due.length+")." : due[0]!.seat!==undefined ? "Seating the operator." : "Placing the person.";
    setBusy("operator", personWaiting && mode === "3d" ? what+" You can already move the view." : null);
    notice();
  }
  function size() {
    const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
    plan.resize(w,h); orbit?.resize(w,h);
  }
  const observer=new ResizeObserver(size); observer.observe(stage);

  /** One drawing a task, however many callers ask for it: setScene, select and setMeasurement follow one another on every
   *  change (3 to 4 drawings each until 2026-12-02). The strongest change asked for decides whether the shadow maps stay. */
  let due:Change|undefined;
  function paint(change:Change="scene") {
    if (!due) queueMicrotask(flush);
    if (!due || change==="scene" || due==="look") due=change;
  }
  /** The drawing that is due, now: before a camera is set over it or something reads what is drawn. */
  function flush() { if (due) paintNow(due); }
  /** `shown`: the scene as drawn, a step of a dragged placement ahead of the scene as saved (previewPlacement). */
  function paintNow(change:Change,shown=scene) {
    due=undefined;
    const scene=shown;
    if (!scene || disposed) return;
    const showMeasurement=!focused || measurement?.parts?.every(id=>id===focused);
    const data:Drawing={scene,releases,models,focused,selected,member,placeAlone,measurement:showMeasurement?measurement:null,hiddenParts,colours,lighting,layers,cabling,
      overlay:assess && !focused ? assess.plan : null, design:layers.has(DESIGN) && designCode ? designCode.designShown(scene,releases,designOutline,selected,designShaded) : null};
    showLegend();
    for(const model of models.values())if(!focused || model.id===focused)model.applyDisplay(hiddenParts,colours);
    if (mode === "plan") plan.update(data);
    if (orbit && (mode==="3d" || focused!==paintedScope)) {orbit.update(data,change);paintedScope=focused;}
    syncDesign();
    if (orbit) { const k=orbit.personKey(); for (const f of figures.values()) f.avatar?.setKey(k.colour,k.intensity,k.dimmed,k.shadow); }
    live.paint();
  }

  /** In 3D, the first person's code and files are asked for at once, beside the scene's models (room-person-prefetch.ts). */
  function warmPerson() {
    if (mode!=="3d" || disposed || !scene) return;
    // the first person to be shown, known before the 3D view's code and the station's model have loaded
    const first=[...scene.people.filter(p=>p.seat!==undefined),...scene.people.filter(p=>p.stand)].find(p=>!focused || p.seat===focused);
    const release=first && placeOf(first).release;
    if (!first || !release) return;
    const want=[{person:first,release}];
    void import("./room-person-renderer.ts").then(m=>{ if (orbit && !disposed) m.warmPersonLoaders(orbit.renderer); }).catch(()=>{});
    // only the first person's files now: the others' (another package, another tone) would share the line with them and
    // delay the first person's picture; they load after it is shown, one at a time (syncPerson)
    prefetchPerson(personPackageUrl(want[0].release,want[0].person),want[0].person.state.tone);
  }
  /** The person's release (whose package draws it) and, seated, its station's model. */
  function placeOf(p:RoomPerson) {
    if (p.stand) return { release: releases.find(r=>r.id===p.stand!.release), host: undefined, model: undefined };
    const host=scene?.assets.find(i=>i.id===p.seat), model=host && models.get(host.id);
    // a person on a chair is drawn from the release its `sit` names; a station's operator from the station's own
    return { release: p.sit ? releases.find(r=>r.id===p.sit!.release) : host && releases.find(r=>r.id===host.release), host, model };
  }
  /** The scene around a person's chair as the chair binding takes it (shared/room-sit.ts), from the models as loaded. */
  function sitAroundOf(p:RoomPerson,chair:AssetPlace):ChairAround {
    if (!scene) return {};
    return sitAround(scene.assets,{
      asset:i=>{ const m=models.get(i.id); return m && {manifest:m.asset.manifest,nodes:m.asset.nodes,anchor:m.release.anchor,roles:m.release.roles}; },
      eyes:id=>{ const f=figures.get(id); return id!==p.id && f?.key ? f.avatar?.eyes ?? undefined : undefined; },
    },chair,p.sit?.aims);
  }
  const rounded=(v:unknown):unknown=>typeof v==="number" ? Math.round(v*1000) : Array.isArray(v) ? v.map(rounded) : v && typeof v==="object" ? Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rounded(x)])) : v;
  /** A target's room point as drawn: an S_ screen's centre, a member's frame origin, another person's eyes (once posed). */
  function targetPoint(t:RoomTarget|undefined): RoomPoint|undefined {
    if (!t) return undefined;
    if ("person" in t) { const f=figures.get(t.person); return f?.key ? f.avatar?.eyes ?? undefined : undefined; }
    const model=models.get(t.part); if (!model) return undefined;
    const screen=model.screenMesh(t.member), node=screen ?? model.objects.get(t.member);
    if (!node) return undefined;
    model.holder.updateWorldMatrix(true,true);
    const v=screen ? (screen.geometry.computeBoundingBox(), screen.geometry.boundingBox!.getCenter(new (screen.position.constructor as any)()).applyMatrix4(screen.matrixWorld)) : node.getWorldPosition(new (node.position.constructor as any)());
    return [v.x,-v.z,v.y];
  }
  function standPoints(p:RoomPerson): StandPoints {
    const a=p.stand?.aims ?? {}, hand=(h:typeof a.left_hand)=>h?.mode==="point" ? targetPoint(h.target) : undefined;
    const look=targetPoint(a.look), left=hand(a.left_hand), right=hand(a.right_hand);
    return {...(look?{look}:{}),...(left?{left}:{}),...(right?{right}:{})};
  }
  const mm=(p?:RoomPoint)=>p?.map(x=>Math.round(x*1000));
  /** Whom or what a person's aims name. */
  const aimed=(p:RoomPerson)=>{ const a=p.stand?.aims ?? p.sit?.aims ?? {}; return [a.look,a.left_hand,a.right_hand].flatMap(h=>!h ? [] : "mode" in h ? ("target" in h && h.target ? [h.target] : []) : [h]); };
  /** An object of the scene whose model is on its way. */
  const coming=(id:string)=>{ const i=scene?.assets.find(i=>i.id===id); return !!i && !models.has(id) && !failures.has(i.release); };
  /** A person aims at somebody who is still to be posed, and does not stand as they will stay. */
  const awaits=(p:RoomPerson)=>aimed(p).some(t=>{
    const q="person" in t ? scene?.people.find(q=>q.id===t.person) : undefined;
    return !!q && q.id!==p.id && !figures.get(q.id)?.key && (!focused || q.seat===focused) && !!placeOf(q).release && (q.seat===undefined || models.has(q.seat) || coming(q.seat));
  });
  /** The people to show now, each with the key of what it should show (empty in plan, or outside the shown asset). */
  function wantedPeople() {
    const out:{person:RoomPerson;key:string;release:RoomRelease;around?:ChairAround}[]=[];
    if (mode!=="3d" || !orbit || !scene) return out;
    const order=[...scene.people.filter(p=>p.seat!==undefined),...scene.people.filter(p=>p.stand)];
    for (const p of order) {
      const {release,host,model}=placeOf(p);
      if (!release) continue;
      if (focused && p.seat!==focused) continue;
      if (p.seat!==undefined && (!host || !model)) continue;
      // a person on a chair waits for the scene's models: the desk its chair stands at decides where its hands rest; one who stands
      // waits for what it looks and points at. Who is there already stays as they are meanwhile.
      if (!focused && (p.sit ? shownInstances().some(i=>coming(i.id)) : p.stand && aimed(p).some(t=>"part" in t && coming(t.part)))) {
        const f=figures.get(p.id);
        if (up(f)) out.push({person:p,release,key:f!.key});
        continue;
      }
      const pts=p.stand ? standPoints(p) : undefined, around=p.sit && host ? sitAroundOf(p,host) : undefined;
      out.push({person:p,release,around,key:JSON.stringify([release.id,p.seat ?? null,host?.pose ?? null,p.stand ?? null,p.state,pts && [mm(pts.look),mm(pts.left),mm(pts.right)],around && rounded(around)])});
    }
    return out;
  }
  /** data-operator-detail on the stage, for scripts and measurements: "full" when everybody shown has the textures its size in
   *  the view needs, "first" while whole ones are on their way for somebody drawn large. */
  function markDetail() {
    const now=detail && stage.dataset.people ? (detail.full ? "full" : "first") : undefined;
    if (stage.dataset.operatorDetail===now) return;
    if (now) stage.dataset.operatorDetail=now; else delete stage.dataset.operatorDetail;
    markLook();
  }
  /** Objects or people to be shown are still to come. */
  const loading=()=>shownInstances().some(i=>!models.has(i.id) && !failures.has(i.release)) || personWaiting || pumping;
  /** data-look on the stage, for scripts, checks and pictures, while the 3D view is shown: "full" once everything the view should show
   *  is drawn with its own look (objects, people, their textures, cables), "first" while the room stands in the first look of a first
   *  visit (first-look.ts) or that fades, "loading" while something else is missing. */
  function markLook() {
    // the progress card leaves the middle once there is something to see behind it (room-view.css)
    stage.toggleAttribute("data-drawn",mode==="3d" && !!orbitHost.dataset.objects);
    if (mode!=="3d" || !orbit || !scene) { delete stage.dataset.look; return; }
    const {full,missing,first}=orbit.look;
    const now=!missing && !loading() && (!detail || detail.full) && (full || stage.dataset.look==="full") ? "full" : first ? "first" : "loading";
    if (stage.dataset.look===now) return;
    stage.dataset.look=now;
    if (now==="full") { orbit.settled(); for (const done of fullWaits.splice(0)) done(true); }
  }
  const fullWaits:((there:boolean)=>void)[]=[];
  /** Settles when the full look is there (at once in the plan): false when another view was chosen first, or the page closes. */
  const fullLook=()=>{ markLook(); return mode!=="3d" || stage.dataset.look==="full" ? Promise.resolve(true) : new Promise<boolean>(done=>fullWaits.push(done)); };
  const otherView=()=>{ for (const done of fullWaits.splice(0)) done(false); };
  function markPeople() {
    const shown=scene?.people.filter(p=>up(figures.get(p.id))) ?? [];
    const first=shown.find(p=>p.seat!==undefined);
    if (first) { stage.dataset.seatedHost=first.seat!; stage.dataset.seatedPerson=first.id; stage.dataset.operatorPosture=first.state.posture; }
    else { delete stage.dataset.seatedHost; delete stage.dataset.seatedPerson; delete stage.dataset.operatorPosture; }
    if (shown.length) stage.dataset.people=shown.map(p=>p.id).join(" "); else delete stage.dataset.people;
    markDetail();
  }
  /** Who is posed as they will stay, and not shown yet, is shown. */
  function appear(list:ReturnType<typeof wantedPeople>) {
    for (const w of list) {
      const id=w.person.id, f=figures.get(id);
      if (!f?.avatar || f.up || f.key!==w.key || awaits(w.person)) continue;
      f.up=true; f.avatar.show(!(eye && eyeOf===id)); markPeople(); orbit?.invalidate();
    }
  }
  /** The view shows the place where a person sits or stands. */
  const inView=(p:RoomPerson)=>{ const at=p.stand ?? scene?.assets.find(i=>i.id===p.seat); return !!at && !!orbit?.sees([at.x,at.y,1.1]); };
  async function syncPerson() {
    // Working the people out resolves every chair's surroundings (1.6 ms in the demo): once a change while nothing is posed
    // meanwhile and nobody left (whose eyes another person may look at), not four times.
    let want:ReturnType<typeof wantedPeople>|undefined=wantedPeople();
    const first=want, wanted=new Set(want.map(w=>w.person.id));
    for (const [id,f] of figures) if (!wanted.has(id)) {
      if (f.key) want=undefined;
      f.epoch=++peopleEpoch; f.key=""; f.up=false;
      if (!scene?.people.some(p=>p.id===id)) { f.avatar?.dispose(); figures.delete(id); } else f.avatar?.hide();
    }
    markPeople();
    personWaiting=first.some(w=>figures.get(w.person.id)?.key!==w.key);
    if (pumping) { statusLine(); return; }
    pumping=true;
    let error:unknown, slow=0, posed=false;
    try {
      for (;;) {
        // A first visit builds every program a person needs, and one who stands needs fewest: there the first one waits for the scene's
        // models (what they look at), which are there before anybody's programs could be.
        if (fresh===undefined && orbit) { fresh=await orbit.fresh; want=undefined; }      // (the scene may have moved on meanwhile)
        if (fresh && ![...figures.values()].some(up) && !disposed && shownInstances().some(i=>coming(i.id))) { want=undefined; await new Promise(done=>setTimeout(done,30)); continue; }
        const now=want??wantedPeople();
        appear(now);
        // who is looked at before who looks at them; then who the view shows, so that a link to a face shows that face first
        const rank=(w:typeof now[number])=>(awaits(w.person) ? 4 : 0)+(inView(w.person) ? 0 : 2)+(fresh && !w.person.stand ? 1 : 0), due=now.filter(w=>figures.get(w.person.id)?.key!==w.key);
        const next=due.reduce<typeof due[number]|undefined>((a,b)=>a && rank(a)<=rank(b) ? a : b,undefined);
        if (!next || disposed || !orbit) break;
        want=undefined; posed=true;
        const id=next.person.id, f=figures.get(id) ?? {key:"",up:false,loading:false,epoch:0};
        figures.set(id,f);
        const epoch=f.epoch=++peopleEpoch, current=()=>!disposed && f.epoch===epoch && figures.get(id)===f;
        f.key=""; f.loading=true; statusLine();
        try {
          const [code,{PeopleMotion},{PeopleDetail}]=await Promise.all([import("./room-person-renderer.ts"),import("./room-people-motion.ts"),import("./room-people-detail.ts")]);
          if (!current() || !orbit) continue;
          const {RoomAvatar,PLACE_WATCHDOG_S}=personCode=code;
          motion??=new PeopleMotion(orbit,shownPeople,()=>!!posePreview);
          detail??=new PeopleDetail(orbit,shownPeople,()=>{ if (disposed) return; markDetail(); orbit?.invalidate(); });
          clearTimeout(slow); slow=window.setTimeout(()=>{ if (current()) report(new Error("A person is taking unusually long to appear. Reloading the page may help.")); },PLACE_WATCHDOG_S*1000);
          const arrives=!f.up;
          const view=orbit;
          f.avatar ??= new RoomAvatar(view.renderer,list=>view.build(list));
          if (next.person.stand) await f.avatar.stand(orbit.people,next.release,next.person,standPoints(next.person),current);
          else if (next.person.sit) { const {host,model}=placeOf(next.person); await f.avatar.sit(model!,host!,next.person,next.release,next.around ?? {},current); }
          else { const {host,model}=placeOf(next.person); await f.avatar.seat(model!,host!,next.person,current); }
          const figure=f.avatar.object();
          // not drawn before everything it is drawn with is there (somebody who was there already keeps standing)
          if (current() && figure) { if (arrives) figure.visible=false; await view.build(f.avatar.passes()); }
          if (current()) await detail.ready(f.avatar);
          if (current()) {
            const k=orbit!.personKey(); f.avatar.setKey(k.colour,k.intensity,k.dimmed,k.shadow);
            f.key=next.key; if (f.up) f.avatar.show(!(eye && eyeOf===id)); appear([next]);
            markPeople(); statusLine();
            if (next.person.seat) orbit?.operatorReady(next.person.seat);
            orbit?.invalidate();
            // the others' packages and tones: only now, so that they did not share the line with the first person's
            for (const w of wantedPeople()) prefetchPerson(personPackageUrl(w.release,w.person),w.person.state.tone);
            // Somebody who has just arrived is drawn before the next is posed. Their package is there already, so that nothing else
            // lets the page draw in between: the first two came up together, 0.2 s after the first was ready (2026-12-02).
            if (arrives) await new Promise<void>(done=>{ const t=setTimeout(done,50); requestAnimationFrame(()=>{ clearTimeout(t); done(); }); });
          }
        } catch (e) { if (current()) { f.key=next.key; f.up=true; error=e; } }
        finally { f.loading=false; clearTimeout(slow); }
      }
    } finally {
      pumping=false; personWaiting=false;
      if (!disposed) {
        appear(want??wantedPeople());
        if ((want??wantedPeople()).some(w=>figures.get(w.person.id)?.key!==w.key)) void syncPerson();
        statusLine(); if (error) report(error); if (posed) orbit?.invalidate();
        // the first full picture stands: what going closer will need may be fetched
        if (!personWaiting && shownInstances().every(i=>models.has(i.id) || failures.has(i.release))) detail?.fetchAhead();
      }
    }
  }

  function assetsChanged(change:Change="scene") {
    if (!scene || disposed) return;
    warmPerson();
    for (const [id,model] of models) {
      if (!scene.assets.some(i=>i.id===id && i.release===model.release.id)) { model.dispose(); models.delete(id); }
    }
    for (const i of scene.assets) {
      let model=models.get(i.id);
      if (!model) {
        const rel=releases.find(r=>r.id===i.release);
        if (!rel) { failures.set(i.release,MISSING + i.release); continue; }
        if (failures.get(rel.id)?.startsWith(MISSING)) failures.delete(rel.id);   // installed since (a new release of the server)
        const source=assets.get(rel.id);
        if (!source) {
          if (!fetching.has(rel.id) && !failures.has(rel.id)) {
            fetching.add(rel.id);
            void loadRoomAsset(rel).then(loaded => { if (disposed) disposeRoomAsset(loaded); else assets.set(rel.id,loaded); })
              .catch(e=>{
                if(disposed)return;
                failures.set(rel.id,String(e instanceof Error ? e.message : e));
                if(shownInstances().some(i=>i.release===rel.id))report(e);
              })
              .finally(()=>{ fetching.delete(rel.id); assetsChanged(); });
          }
          continue;
        }
        model=new PlacedAsset(source,rel,i.id); models.set(i.id,model);
      }
      applyPose(model,i);
    }
    paint(change); void syncPerson();      // (says how far the loading is, too)
  }
  const MISSING="Missing installed release ";

  async function switchView(next:RoomViewMode) {
    if (disposed) return;
    if(next==="plan")leaveEye();
    otherView(); mode=next; live.viewChanged(); plan.cancel(); plan.svg.style.display=mode==="plan" ? "block" : "none";
    stage.dataset.view=mode; orbitHost.hidden=mode!=="3d";
    orbit?.show(mode==="3d");
    if (next==="3d") warmPerson();
    if (next==="3d" && !orbit) {
      orbitLoading ??= (async()=>{
        setBusy("3d","Opening the 3D view.");
        try {
          const {RoomOrbit}=await import("./room-orbit-renderer.ts");
          if (disposed) return;
          orbit=new RoomOrbit(orbitHost,{...callbacks,onBusy:setBusy});
          live.attach(orbit); orbit.onLook=markLook; orbit.loading=loading;
          // before every render (still or moving alike: the people draw one look): the lighting view's garment look and the key's frustum
          orbit.onDraw=()=>{ const k=orbit!.personKey(); for (const f of figures.values()) { f.avatar?.lampLook(k.dimmed); f.avatar?.setKey(k.colour,k.intensity,k.dimmed,k.shadow); } detail?.look(); markDetail(); };
          orbit.show(mode==="3d");orbit.showGrid(grid);orbit.showLabels(labels);size();
        } catch(e) {
          if (!disposed) { mode="plan";stage.dataset.view=mode;orbitHost.hidden=true;plan.svg.style.display="block";report(e); }
        } finally {orbitLoading=undefined;setBusy("3d",null);}
      })();
      await orbitLoading;
    }
    paintPoses(); void syncPerson(); syncAssess();
  }
  function cameraState():RoomViewLink {
    return { mode,selected,member,plan:plan.cameraState(),...(focused?{focused}:{}),...(labels?{labels:true}:{}),...(layers.size?{layers:[...layers]}:{}),
      ...(mode==="3d" && orbit?{orbit:orbit.cameraState(),eye,...(eye?{look:orbit.lookState()}:{})}:{}) };
  }
  async function focusAsset(id:string|null,exitMode?:RoomViewMode) {
    if (!scene || disposed || id===focused)return;
    if (id && !scene.assets.some(i=>i.id===id))throw new Error("This object is no longer in the room.");
    const epoch=++focusEpoch;
    if (id && !focused) {
      roomReturn=cameraState();
      // Plan and orbit keep distinct navigation. Preserve the inactive room orbit too.
      // (a camera still gliding is kept as where its glide ends)
      if (orbit)roomReturn.orbit=orbit.cameraGoal();
    }
    const previous=roomReturn;
    leaveEye();focused=id;
    if (id) {
      if (selected!==id)member=null;
      selected=id;stage.dataset.focusedAsset=id;
      await switchView("3d");
      if(epoch!==focusEpoch || disposed)return;
      if(mode!=="3d") {await focusAsset(null,"plan");return;}
    } else {
      delete stage.dataset.focusedAsset;roomReturn=undefined;
      await switchView(exitMode??previous?.mode??"plan");
      if(epoch!==focusEpoch || disposed)return;
      const item=scene.assets.find(i=>i.id===previous?.selected);
      selected=item?.id??null;
      const validMember=item && (previous?.member==="@operator" ? !!seatedAt(scene,item.id) :
        releases.find(r=>r.id===item.release)?.members.some(m=>m.id===previous?.member));
      member=validMember?previous!.member:null;
      size();flush();
      if(previous?.plan)plan.restoreCamera(previous.plan);
      if(previous?.orbit)orbit?.restoreCamera(previous.orbit);
      paint();
    }
    callbacks.onFocusChange?.(focused,mode,selected,member??undefined);
    stage.dispatchEvent(new CustomEvent("room-focus-change",{bubbles:true,detail:{
      restoreEye:!id && mode==="3d" && previous?.eye,look:previous?.look
    }}));
  }
  const setView=(next:RoomViewMode)=>focused && next==="plan" ? focusAsset(null,"plan") : switchView(next);
  stage.dataset.view=mode;
  return {
    previewPose(part:string,values:Record<string,JointValue>) {posePreview={part,values};schedulePose();},
    clearPosePreview() {if (posePreview) {posePreview=undefined;schedulePose();}},
    /** A step of a dragged placement: only those objects move (one, or the parts of a workstation), and who sits in them.
     *  What depends on where they stand (who looks at them, whose hands lie on them, the cables) is worked out when the edit
     *  is saved; setScene ends the drag either way. */
    previewPlacement(next:AssetPlace|readonly AssetPlace[]) {
      const moved=(Array.isArray(next) ? next : [next]) as readonly AssetPlace[];
      if (!scene || disposed || !moved.length || moved.some(a=>!models.has(a.id))) return;
      let shown=scene;
      for (const a of moved) { applyPose(models.get(a.id)!,a); shown=withAsset(shown,a); }
      paintNow("drag",shown);
    },
    /** `dragged`: a step of a drag that is not saved yet (a body size, the room, the lighting). */
    setScene(next:SceneView,catalog:RoomRelease[],dragged=false) {
      if (disposed) return;
      const looksOnly=!dragged && !!scene && releases===catalog && designOnly(scene,next);
      scene=next; releases=catalog;
      live.setScene(next);
      if (looksOnly) { paint("look"); return; }
      if(focused && !scene.assets.some(i=>i.id===focused))void focusAsset(null);
      if (selected && !scene.assets.some(i=>i.id===selected) && !scene.people.some(p=>PERSON_SELECTION+p.id===selected)) { selected=null; member=null; measurement=null; }
      assetsChanged(dragged ? "drag" : "scene");
    },
    select(id:string|null,memberId?:string) {
      selected=focused??id; member=!focused || focused===id?memberId??null:null; paint("look");
    },
    /** The selected part of a workstation moves alone in the plan (the panel's switch), outlined alone; Alt reverses it. */
    setPlaceAlone(on:boolean) { if (on!==placeAlone) { placeAlone=on; paint("look"); } },
    setView, focusAsset, focusedAsset:()=>focused,
    getView():RoomViewMode { return mode; },
    setMeasurement(value:RoomMeasurement|null) { measurement=value; paint("look"); },
    /** The viewing check in the room: a finding's geometry, the checked eyes of a result, or nothing (null). */
    setAssessment(next:AssessShown|null) { assess=next; paint("look"); flush(); syncAssess(); },
    fit() { flush(); leaveEye(); if (mode==="plan") plan.fit(); else orbit?.fit(); },
    /** One frame of a game controller (gamepad.ts) on the view shown: the plan, the 3D view or an operator's eye. */
    steer(input:PadInput,dt:number) { return mode==="plan" ? plan.steer(input,dt) : !!orbit?.steer(input,dt); },
    preset(preset:CameraPreset) {flush();leaveEye();orbit?.fit(preset);},
    /** The view from a person's eyes; that person (by id) is not drawn meanwhile. */
    eye(from:RoomPoint,to:RoomPoint,person?:string) {
      if(!orbit || mode!=="3d") throw new Error("Open the 3D view to use the operator’s eye.");
      flush();live.viewChanged();orbit.eye(from,to);eye=true;eyeOf=person ?? null;
      for(const [id,f] of figures) if(up(f)) f.avatar?.show(id!==eyeOf);
      cameraChanged();
    },
    leaveEye,
    cameraState,
    restoreLook(state:NonNullable<RoomViewLink["look"]>) {orbit?.restoreLook(state);},
    restoreCamera(state:RoomViewLink){size();flush();if(state.plan)plan.restoreCamera(state.plan);if(state.orbit)orbit?.restoreCamera(state.orbit);},
    releases(){return releases;},
    display(){return {grid,labels,colours,lighting};},
    /** The information layers shown in this browser ("cabling"); their assets are drawn, picked and listed only then. */
    layers():ReadonlySet<string>{return layers;},
    setLayers(next:Iterable<string>){
      const cablingWas=layers.has(CABLING);
      layers=new Set(next); if(!layers.has(CABLING)) cabling=null;
      // design mode on or off changes only how things look: the shadow maps stay
      cablingLegend(legend,cabling); paint(layers.has(CABLING)===cablingWas ? "look" : "scene");
      stage.dispatchEvent(new Event("rv-layers",{bubbles:true}));
    },
    /** Design mode: the objects outlined (the to-do groups whose Show is pressed). */
    setDesignOutline(ids:ReadonlySet<string>){ designOutline=new Set(ids); paint("look"); },
    /** Design mode: objects shaded by their look (true), or their own colours with the badges alone (false). */
    setDesignShaded(on:boolean){ if (designShaded===on) return; designShaded=on; paint("look"); },
    designShaded(){ return designShaded; },
    /** The cabling layer's layer.list reply (drawn while the layer is shown). */
    setCabling(next:CablingList|null){ if(!layers.has(CABLING)) return; cabling=next; cablingLegend(legend,cabling); paint("look"); },
    /** True when a shown asset has lamps (the Settings switch is offered only then). */
    hasLamps(){return [...models.values()].some(m=>m.lamps.length>0);},
    /** How many lamps a placed asset has (0 until its model has loaded). */
    lampCount(part:string){return models.get(part)?.lamps.length ?? 0;},
    setDisplay(next:{grid:boolean;labels:boolean;colours:"natural"|"parts"|"evidence";lighting:Lighting}){
      paint(next.lighting===lighting ? "look" : "scene");
      grid=next.grid;labels=next.labels;colours=next.colours;lighting=next.lighting;
      stage.classList.toggle("rv-no-grid",!grid);stage.classList.toggle("rv-no-labels",!labels);orbit?.showGrid(grid);orbit?.showLabels(labels);
    },
    components(part:string){
      const i=scene?.assets.find(i=>i.id===part),release=releases.find(r=>r.id===i?.release);
      return (release?.members??[]).filter(m=>m.kind==="part" || /^[CS]_/.test(m.id)).map(m=>({id:m.id,label:m.label,visible:!hiddenParts.has(part+"/"+m.id)}));
    },
    setComponentVisible(part:string,member:string,visible:boolean){
      const key=part+"/"+member;if(visible)hiddenParts.delete(key);else hiddenParts.add(key);paint();
    },
    showAllComponents(){
      if(focused) {for(const key of hiddenParts)if(key.startsWith(focused+"/"))hiddenParts.delete(key);}
      else hiddenParts.clear();paint();
    },
    async picture(){flush();if(shownInstances().some(i=>failures.has(i.release)))throw new Error("Resolve the missing asset before saving its picture.");
      if(shownInstances().some(i=>!models.has(i.id)) || personWaiting)throw new Error("The scene is still loading. Try again after its assets appear.");
      if (stage.dataset.look!=="full" && mode==="3d") setBusy("picture","Saving the picture once the view has its full look.");
      const there=await fullLook(); setBusy("picture",null);
      if (!there) throw new Error("The view changed before the picture was saved. Save it again.");
      const withLive=mode==="3d" && live.liveVisible();
      const {roomPicture}=await import("./room-picture.ts");return roomPicture(stage,mode,withLive?{plates:()=>live.plates()}:undefined);},
    /** Live screen content (room-frames.ts): states, Use and the Settings switch for the configurator. */
    content:live.api,
    /** The viewer token from the scene's live stream (for the reports of what this viewer shows). */
    setViewer(token:string){live.setViewer(token);},
    dispose() {
      if (disposed) return;
      disposed=true;otherView();cancelAnimationFrame(poseFrame);clearTimeout(restTimer); peopleEpoch++; observer.disconnect(); plan.cancel(); for (const f of figures.values()) f.avatar?.dispose(); figures.clear(); live.dispose();
      detail?.dispose(); if (orbit) personCode?.closeFamilies(orbit.renderer);
      for (const model of models.values()) model.dispose();
      motion?.dispose(); assessLayer?.dispose(); orbit?.dispose();
      for (const asset of assets.values()) disposeRoomAsset(asset);
      stage.remove(); assets.clear(); models.clear();
    },
  };
}
