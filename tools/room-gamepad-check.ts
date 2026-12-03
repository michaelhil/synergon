// A game controller on the actual local viewer (viewer/src/gamepad.ts): a simulated Xbox controller in the standard
// layout steers the 3D view, the operator's eye and the floor plan, and its buttons do what the view controls do. The
// browser's own pads are replaced by one the check sets (navigator.getGamepads), as a real controller would report it.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-room-gamepad-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, what = test) {
  for (let n = 0; n < 250; n++) {
    if (await page.evaluate(test)) return;
    await Bun.sleep(80);
  }
  throw new Error("Failed waiting for " + what + "; " + (await page.evaluate("document.body.innerText.slice(-400)")) + "; " + page.errors.join(" | "));
}
// the standard layout: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 LS, 11 RS, 12–15 D-pad up, down, left, right
const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, view: 8, menu: 9, up: 12 };
const PAD = `(()=>{
  const make=(mapping)=>({id:'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',index:0,connected:true,mapping,timestamp:0,
    axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))});
  window.__pads=[make('standard')];
  window.__makePad=make;
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>window.__pads});
  window.__set=(o)=>{const p=window.__pads[0];p.axes=o.axes??[0,0,0,0];
    p.buttons.forEach((b,i)=>{const v=i===6?o.lt??0:i===7?o.rt??0:(o.pressed??[]).includes(i)?1:0;b.value=v;b.pressed=v>.5;b.touched=v>0;});p.timestamp++;};
  window.dispatchEvent(new Event('gamepadconnected'));
})()`;
const set = (p: Page, o: { axes?: number[]; pressed?: number[]; lt?: number; rt?: number }) => p.evaluate(`window.__set(${JSON.stringify(o)})`);
async function hold(p: Page, o: Parameters<typeof set>[1], ms = 450) { await set(p, o); await Bun.sleep(ms); await set(p, {}); await Bun.sleep(80); }
async function press(p: Page, button: number) { await set(p, { pressed: [button] }); await Bun.sleep(90); await set(p, {}); await Bun.sleep(90); }
const link = (p: Page) => p.evaluate("window.__synergonView.link()");
const flash = (p: Page) => p.evaluate("(e=>e&&!e.hidden?e.textContent:'')(document.querySelector('.rw-pad-flash'))");
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
const len = (a: number[]) => Math.hypot(...a);
/** frames asked for (requestAnimationFrame) and 3D renders within `ms` */
const quiet = (p: Page, ms: number) => p.evaluate(`(async()=>{let n=0;const raf=window.requestAnimationFrame;window.requestAnimationFrame=f=>{n++;return raf.call(window,f);};
  const r0=window.__synergonView.counts().renders;await new Promise(r=>setTimeout(r,${ms}));window.requestAnimationFrame=raf;
  return {frames:n,renders:window.__synergonView.counts().renders-r0};})()`);
try {
  const workspaces = ((await (await fetch(site + "/api/workspaces")).json()) as any).workspaces as { id: string }[];
  const tree = (await (await fetch(site + "/api/workspaces/" + workspaces[0].id)).json()) as any;
  const page = await browser.page(site + "/workspaces/" + tree.projects[0].scenes[0].id);
  await page.viewport(1280, 880);
  await wait(page, "document.querySelector('.rw-toolbar') && document.querySelector('.rv-stage')?.dataset.view==='3d' && window.__synergonView?.counts()?.renders>0", "the 3D view");
  // everything loaded and drawn: no frame for a while
  await wait(page, `(async()=>{const a=window.__synergonView.counts().renders;await new Promise(r=>setTimeout(r,700));return window.__synergonView.counts().renders===a && !document.querySelector('.rv-progress:not([hidden])') && document.querySelector('.rv-stage').dataset.look === 'full';})()`, "a still 3D view");

  // connecting: the note in the view; at rest the controller moves nothing and draws nothing
  await page.evaluate(PAD);
  await wait(page, "document.querySelector('.rw-pad-flash')?.textContent.startsWith('Controller connected')", "the connect note");
  const rest = await quiet(page, 600);
  assert.equal(rest.renders, 0, "a controller at rest made the 3D view draw");
  assert(rest.frames >= 10, "the controller is not read every frame while connected (" + rest.frames + " frames)");

  // right stick: the view turns about its centre (the centre stays, the distance stays)
  let a = (await link(page)).orbit;
  await hold(page, { axes: [0, 0, 1, 0] });
  let b = (await link(page)).orbit;
  assert(len(sub(b.target, a.target)) < 1e-6, "turning moved the view centre");
  assert(len(sub(b.position, a.position)) > 0.5, "the right stick did not turn the view");
  assert(Math.abs(len(sub(b.position, b.target)) - len(sub(a.position, a.target))) < 1e-3, "turning changed the distance");
  a = b;
  await hold(page, { axes: [0, 0, 0, 1] });
  b = (await link(page)).orbit;
  assert(b.position[1] - b.target[1] > a.position[1] - a.target[1] + 0.05, "the right stick down did not look down from higher up");

  // left stick: the view centre moves forward over the floor, its height unchanged, the camera with it
  a = b;
  await hold(page, { axes: [0, -1, 0, 0] });
  b = (await link(page)).orbit;
  const moved = sub(b.target, a.target), ahead = sub(a.target, a.position);
  assert(Math.hypot(moved[0], moved[2]) > 0.2, "the left stick did not move the view");
  assert(Math.abs(moved[1]) < 1e-6, "moving over the floor changed the view's height");
  assert(moved[0] * ahead[0] + moved[2] * ahead[2] > 0, "forward on the left stick did not move where the view looks");
  assert(len(sub(sub(b.position, b.target), sub(a.position, a.target))) < 1e-6, "the camera did not move with the view centre");

  // triggers zoom, the D-pad raises the view
  a = b;
  await hold(page, { rt: 1 });
  b = (await link(page)).orbit;
  assert(b.zoom > a.zoom * 1.2, "the right trigger did not zoom in");
  a = b;
  await hold(page, { lt: 1 });
  b = (await link(page)).orbit;
  assert(b.zoom < a.zoom / 1.2, "the left trigger did not zoom out");
  a = b;
  await hold(page, { pressed: [B.up] });
  b = (await link(page)).orbit;
  assert(b.target[1] > a.target[1] + 0.05, "D-pad up did not raise the view");

  // Y fits the room; RB steps to the next named view (Front · south: from +z)
  await press(page, B.y);
  assert.equal(await flash(page), "Whole room");
  assert.equal((await link(page)).orbit.zoom, 1, "Y did not fit the room");
  await press(page, B.rb);
  await wait(page, "document.querySelector('.rw-pad-flash')?.textContent==='Front · south'", "RB to the front view");
  b = (await link(page)).orbit;
  const d = sub(b.position, b.target);
  assert(d[2] / len(d) > 0.99, "RB did not show the front view");
  await press(page, B.lb);
  await wait(page, "document.querySelector('.rw-pad-flash')?.textContent==='Overview'", "LB back to the overview");

  // X: the operator's eye; a stick looks about, the right trigger narrows the view, Y looks ahead, B leaves
  await press(page, B.x);
  await wait(page, "window.__synergonView.link().eye===true && document.querySelector('.rw-pad-flash')?.textContent==='Operator’s eye'", "X to the operator's eye");
  const look0 = (await link(page)).look;
  await hold(page, { axes: [0, 0, 1, -0.6], rt: 1 });
  const look1 = (await link(page)).look;
  assert(look1.yaw > look0.yaw + 0.2, "the right stick did not look right in the operator's eye");
  assert(look1.pitch > look0.pitch + 0.05, "the right stick up did not look up in the operator's eye");
  assert(look1.fov < look0.fov - 5, "the right trigger did not narrow the operator's view");
  await press(page, B.y);
  assert.deepEqual((await link(page)).look, { yaw: 0, pitch: 0, fov: 62 }, "Y did not look straight ahead");
  await press(page, B.b);
  await wait(page, "window.__synergonView.link().eye===false", "B leaving the operator's eye");

  // the View button: the floor plan, where a stick moves the plan and the triggers zoom; and back to 3D
  await press(page, B.view);
  await wait(page, "document.querySelector('.rv-stage').dataset.view==='plan' && document.querySelector('.rm-mode-toggle').getAttribute('aria-pressed')==='false'", "the View button to the plan");
  let p0 = (await link(page)).plan;
  await hold(page, { axes: [1, 0, 0, 0] });
  let p1 = (await link(page)).plan;
  assert(p1.center[0] > p0.center[0] + 0.2 && Math.abs(p1.center[1] - p0.center[1]) < 1e-6, "the left stick did not move the plan east");
  await hold(page, { axes: [0, -1, 0, 0] });
  p0 = p1; p1 = (await link(page)).plan;
  assert(p1.center[1] > p0.center[1] + 0.2, "up on the stick did not move the plan north");
  await hold(page, { rt: 1 });
  p0 = p1; p1 = (await link(page)).plan;
  assert(p1.zoom > p0.zoom * 1.2 && len(sub(p1.center, p0.center)) < 1e-6, "the right trigger did not zoom the plan about its middle");
  await press(page, B.view);
  await wait(page, "document.querySelector('.rv-stage').dataset.view==='3d'", "the View button back to 3D");

  // the Menu button shows the controls, a second press closes them
  await press(page, B.menu);
  await wait(page, "!document.querySelector('.rw-pop').hidden && [...document.querySelectorAll('.rw-pop details')].find(d=>d.querySelector('summary').textContent==='Controls and shortcuts')?.open && document.querySelector('.rw-pop').textContent.includes('Game controller')", "Menu showing the controls");
  await press(page, B.menu);
  await wait(page, "document.querySelector('.rw-pop').hidden", "Menu closing the controls");

  // while a dialog asks a question the controller does nothing
  await page.evaluate("document.querySelector('[aria-label=\"Reset all\"]').click()");
  await wait(page, "document.querySelector('dialog[open]')", "the reset dialog");
  a = (await link(page)).orbit;
  await hold(page, { axes: [1, 1, 1, 1], rt: 1 });
  await press(page, B.y);
  assert.deepEqual((await link(page)).orbit, a, "the controller moved the view behind a dialog");
  await page.evaluate("document.querySelector('dialog[open]').close()");

  // a pad outside the standard layout is named, not misread; with no pad the page asks for no frames
  await page.evaluate("window.__pads=[];window.dispatchEvent(new Event('gamepaddisconnected'))");
  await wait(page, "document.querySelector('.rw-pad-flash')?.textContent==='Controller disconnected'", "the disconnect note");
  a = (await link(page)).orbit;
  await page.evaluate("window.__pads=[window.__makePad('')];window.__pads[0].axes=[1,1,1,1];window.dispatchEvent(new Event('gamepadconnected'))");
  await wait(page, "document.body.textContent.includes('does not report its standard button layout')", "the note on a pad outside the standard layout");
  assert.deepEqual((await link(page)).orbit, a, "a pad outside the standard layout moved the view");
  await page.evaluate("window.__pads=[];window.dispatchEvent(new Event('gamepaddisconnected'))");
  await Bun.sleep(300);
  const gone = await quiet(page, 600);
  assert(gone.frames <= 2, "the page kept reading after the controller was gone (" + gone.frames + " frames)");
  console.log("Passed the game controller: read only while connected and drawing nothing at rest; turn, tilt, move over the floor, zoom and raise in 3D; fit, the named views, the operator's eye (look, narrow, ahead, leave), the floor plan (move, zoom) and back, the controls under Menu; nothing behind a dialog; a pad outside the standard layout named.");
} finally {
  await browser.close();
  service.close();
  rmSync(temp, { recursive: true, force: true });
}
