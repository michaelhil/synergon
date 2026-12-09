// The asset renderer's page (tools/render.ts, tools/person-packet.ts, `bun tools/serve.ts`): one built asset, alone, on a plain
// stage, with the script interface `window.viewer` (engine.ts) that the render sets and checks drive. It is a tool and not in
// the release; the product is the scene viewer (room-entry.ts).
//
// The options are the address's parameters, or what `viewer.apply({...})` is given (lists are comma-separated; ids may be
// component ids, group names, or the units joystick_L, joystick_R, touchscreen):
//   view=three_quarter|front|rear|left|right|top|front_quarter|operator    proj=ortho|persp
//   camera=px,py,pz,tx,ty,tz[,fovDeg]      explicit camera in the model frame
//   cam=IMG_2530                           photo-matched camera from private/evidence/cameras.json (if present)
//   overlay=none|photo|blend|outline       how the photo is shown with cam=
//   only=a,b   hide=a,b                    visibility          fit=a,b   frame the view on these instead of the whole asset
//   pose=J_x:val,...                       degrees for revolute, metres for prismatic, roll/pitch/yaw degrees for ball (J_b:0/25/0)
//   mode=normal|plain|ids|class   wire=1   frames=1   legend=1   hud=1   caption=text
//   asset=<dir>  name=<asset name>         where the GLB and manifest are (default dir /asset, and the asset tools/serve.ts serves; a relative dir counts from the site root)
//   person=1 (or a manifest's address)     loads the person into the station (person/index.ts); ui=0 keeps it still
import { Q, apply, invalidate, layout, load, stageEl, status, viewerApi } from './engine.ts';

declare global { interface Window { viewer: typeof viewerApi; viewerReady?: boolean; viewerError?: string } }

try {
  await load();
  new ResizeObserver(() => layout()).observe(stageEl);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) invalidate(); });
  await apply(Object.fromEntries(Q));
  status(null);
  window.viewer = viewerApi; window.viewerReady = true;
  if (!['0', null].includes(Q.get('person'))) void import('./person/index.ts').then((m) => m.initPerson()).catch((e) => console.error(e));   // its own chunk, only when asked for
} catch (e) {
  console.error(e);
  window.viewerError = e instanceof Error ? e.message : String(e);
  status(window.viewerError, true);
}
