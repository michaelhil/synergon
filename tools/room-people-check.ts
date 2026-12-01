// Several people in the browser (2026-11-29): the furnished demo's four people drawn in 3D (two seated, two standing),
// the standing ones with their soles on the floor, no skin inside any asset's part, the eyes within reach of their target
// and the pointing finger on its line; the plan shows them; a person moved in the plan reaches the scene; a scene of the
// format before several people opens with its one person. The lighting (2026-11-29): a moving camera draws the people exactly as
// a still one does (at the same pixel ratio), in the lighting view and in daylight; the room key's shadow is fitted to the room
// and every person's soft-shadow filter works in its frustum.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-room-people-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
async function wait(page: Page, test: string, ms = 120_000) {
  const t0 = Date.now();
  for (;;) { if (await page.evaluate(test).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error("Failed waiting for " + test + "; " + page.errors.join(" | ")); await Bun.sleep(100); }
}
const post = async (path: string, body: object) => (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as Promise<any>;
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
  // ?movingRatio=1 at device pixel ratio 1: a moving camera draws at the still ratio, so its picture can be compared
  const page = await browser.page(site + "/workspaces/" + scene + "?movingRatio=1");
  await page.viewport(1280, 880);
  await wait(page, "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 4");
  const shown = (await page.evaluate("document.querySelector('.rv-stage').dataset.people")).split(" ").sort();
  assert.deepEqual(shown, ["operator-a", "operator-b", "standing-1", "standing-2"]);
  assert.equal(await page.evaluate("document.querySelector('.rv-stage').dataset.seatedHost"), "station-a");
  const probe = await page.evaluate("window.__synergonView.clearance(0)") as { id: string; sole_mm: number; inside: Record<string, number>; report: any }[];
  assert.equal(probe.length, 2, "two standing people probed");
  for (const p of probe) {
    assert(Math.abs(p.sole_mm) <= 1, `${p.id}: lowest sole ${p.sole_mm} mm from the floor`);
    assert.deepEqual(p.inside, {}, `${p.id}: skin inside an asset's part: ${JSON.stringify(p.inside)}`);
    if (p.report.eye_in_head_deg !== undefined) assert(p.report.eye_in_head_deg <= 15, `${p.id}: eyes ${p.report.eye_in_head_deg} deg off where the head faces`);
    for (const h of Object.values(p.report.point ?? {}) as { tip_error_mm: number; direction_error_deg: number }[])
      assert(h.tip_error_mm < 10 && h.direction_error_deg < 3, `${p.id}: pointing finger ${h.tip_error_mm} mm, ${h.direction_error_deg} deg off its line`);
  }
  // one look, still or moving: the standing pair at working distance drawn as a still and as a moving camera, in both lights
  const same = async () => await page.evaluate(`(() => { const v = window.__synergonView, a = v.frame(false), b = v.frame(true);
    let n = 0, max = 0, lo = 255, hi = 0; for (let i = 0; i < a.px.length; i++) { const d = Math.abs(a.px[i] - b.px[i]); if (d > max) max = d; if (d > 2) n++; if (i % 4 === 1) { lo = Math.min(lo, a.px[i]); hi = Math.max(hi, a.px[i]); } }
    return { n, max, total: a.px.length, range: hi - lo }; })()`) as { n: number; max: number; total: number; range: number };
  await page.evaluate("window.__synergonView.eye([6.95, 0.12, 1.55], [6.25, 1.45, 1.15], 45)");
  for (const light of ["lighting view", "daylight"]) {
    if (light === "daylight") { await page.evaluate("document.querySelector('.rw-lighting').click()"); await wait(page, "!document.querySelector('.rv-stage').classList.contains('rv-dim')", 30_000); }
    await Bun.sleep(1500);
    const d = await same();
    assert(d.range > 100, `${light}: the picture is nearly blank (green from ${255 - d.range} levels)`);
    assert(d.n === 0, `${light}: a moving camera's picture differs from the still one in ${d.n} of ${d.total} values (by up to ${d.max})`);
  }
  await page.evaluate("document.querySelector('.rw-lighting').click()"); await wait(page, "document.querySelector('.rv-stage').classList.contains('rv-dim')", 30_000);
  await page.evaluate("window.__synergonView.leaveEye()");
  // the room key's shadow: fitted to the 8 x 6 m room (it was +-8 m square: 7.8 mm texels), its bias in metres, and the same frustum
  // in every person's filter (it was left at 1 m: a 4 cm bias, discs ten times too wide)
  const key = await page.evaluate("window.__synergonView.keyShadow()") as { half: number; range: number; people: { half: number; range: number }[] };
  assert(key.half * 2 / 2048 <= 0.0055, `the key's shadow texels are ${(key.half * 2 / 2048 * 1000).toFixed(1)} mm`);
  assert.equal(key.people.length, 4);
  for (const p of key.people) assert(Math.abs(p.half - key.half) < 1e-6 && Math.abs(p.range - key.range) < 1e-6, `a person's shadow filter works in ${JSON.stringify(p)}, the key's frustum is ${key.half}, ${key.range}`);
  const shadows = await page.evaluate(`(() => { const out = []; window.__synergonView.scene().traverse(o => { if (o.isLight && o.castShadow) { const c = o.shadow.camera; out.push({ type: o.type, metres: o.isDirectionalLight ? -o.shadow.bias * (c.far - c.near) : null, normal: o.shadow.normalBias }); } }); return out; })()`) as { type: string; metres: number | null; normal: number }[];
  for (const l of shadows) assert(l.normal > 0 && (l.metres === null || (l.metres >= 0.001 && l.metres <= 0.01)), `shadow bias out of range: ${JSON.stringify(l)}`);
  // the plan: a marker per seated person (at its station) and per standing person; dragging one moves it
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.view === 'plan' && document.querySelectorAll('[data-person]').length === 2");
  assert.equal(await page.evaluate("document.querySelectorAll('.rv-operator-marker').length"), 2);
  const before = (await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any).people.find((p: any) => p.id === "standing-2").stand;
  const [x, y] = await page.evaluate("(() => { const b = document.querySelector('[data-person=\"standing-2\"] .rv-person-head').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()") as [number, number];
  const mouse = (type: string, px: number, py: number) => page.call("Input.dispatchMouseEvent", { type, x: px, y: py, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", x - 4 * i, y);
  await mouse("mouseReleased", x - 32, y);
  for (let n = 0; n < 100; n++) { const now = (await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any).people.find((p: any) => p.id === "standing-2").stand; if (now.x < before.x - .05) break; await Bun.sleep(100); if (n === 99) throw new Error("the dragged person did not move"); }
  // the person's own panel opens on it
  await wait(page, "[...document.querySelectorAll('.rm-kicker')].some(k => k.textContent === 'Standing person')", 10_000);
  // a person added and removed by command reaches the open view
  const st = await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any;
  const added = await post("/api/scenes/" + scene + "/command", { id: "person.add", args: { person: "visitor", stand: { x: 1.5, y: 1.5, heading: 90 } }, expectedVersion: st.version });
  assert(added.ok, JSON.stringify(added.error));
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.people?.split(' ').includes('visitor')");
  await post("/api/scenes/" + scene + "/command", { id: "person.remove", args: { person: "visitor" } });
  await wait(page, "!document.querySelector('.rv-stage').dataset.people?.split(' ').includes('visitor')");
  // the viewing check (2026-12-01): the Assessment tab on the demo, the check run, the first finding's card with its figure
  // (an eye mark per checked eye in both views), its sight line in the room, another eye picked, the card closed, and a
  // changed scene: the result is marked as of the scene as it was, nothing of it opens, and checking again clears that
  const press = (text: string) => page.evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)}).click()`);
  await press("Assessment");
  await wait(page, "[...document.querySelectorAll('button')].some(b => b.textContent === 'Run viewing check')", 30_000);
  assert.equal(await page.evaluate("document.querySelector('.as-section h2').textContent"), "Viewing check (model only)");
  assert.equal(await page.evaluate("document.querySelector('.as-group').textContent"), "Screening (needs site evidence)");
  assert(await page.evaluate("document.querySelector('.as-root').compareDocumentPosition(document.querySelector('.as-group')) & Node.DOCUMENT_POSITION_FOLLOWING"), "the viewing check stands above the screening");
  await press("Run viewing check");
  await wait(page, "document.querySelectorAll('.as-finding').length === 14", 30_000);
  assert.match(await page.evaluate("document.querySelector('.as-counts').textContent"), /^In all: 14 findings at 2 seats: 2 outside in the model, /);
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.as-seat h3')].map(h => h.firstChild.textContent)"), ["Station A", "Station B"]);
  assert.equal(await page.evaluate("document.querySelectorAll('.as-far').length"), 2, "one folded line per seat for the far-inside findings");
  assert.equal(await page.evaluate("document.querySelectorAll('.as-not li').length") >= 7, true);
  // the room with a result and no finding selected: the checked eyes of both seats as marks over the 3D picture (five a
  // seat), the two that are outside in a finding in the alert style, nothing drawn in the scene, and the stamp
  const drawn = () => page.evaluate("window.__synergonView.assessment()") as Promise<{ shown: boolean; finding: number | null; orbit: { shown: boolean; finding: number | null; summary: boolean; eyes: number; labels: string[]; objects: string[] } | null; plan: { eyes: number; limits: number } }>;
  await wait(page, "window.__synergonView.assessment().orbit?.summary === true", 30_000);
  assert.deepEqual(await drawn(), { shown: true, finding: null, orbit: { shown: true, finding: null, summary: true, eyes: 10, labels: [], objects: [] }, plan: { eyes: 0, limits: 0 } }, "the quiet summary in the 3D view");
  assert.deepEqual(await page.evaluate("[document.querySelectorAll('svg.as-room .as-eye').length, document.querySelectorAll('svg.as-room .as-eye.as-eye-outside').length, document.querySelector('svg.as-room .as-room-stamp').textContent, !!window.__synergonView.scene().getObjectByName('assessment')]"),
    [10, 2, "Viewing check, model only · draft checks · scene version " + (await (await fetch(site + "/api/scenes/" + scene + "/state")).json() as any).version, true]);
  // three states, as the reply has them, by the figure's own marks: an eye too close to call in a finding is a ring and
  // is named so (it was drawn and named like an eye with no check outside)
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('svg.as-room .as-eye.as-eye-close title')].map(t => t.textContent)"),
    ["women-p5 upright · too close to call in 1 of 7 checks", "women-p5 upright · too close to call in 1 of 7 checks", "placed person 2 · too close to call in 1 of 7 checks"]);
  assert.deepEqual(await page.evaluate("[document.querySelectorAll('svg.as-room .as-eye.as-eye-inside').length, document.querySelectorAll('svg.as-room .as-eye.as-eye-outside .as-eye-ring').length, [...new Set([...document.querySelectorAll('svg.as-room .as-eye.as-eye-inside title')].map(t => t.textContent.split(' · ')[1]))]]"),
    [5, 2, ["no check outside or too close to call"]]);
  // the camera as it stands before any finding is opened: every finding closed leaves it here again (further below)
  const cam = async () => JSON.parse(await page.evaluate("JSON.stringify(window.__synergonView.camera())")) as { position: number[]; target: number[]; zoom: number };
  const off = (a: Awaited<ReturnType<typeof cam>>, b: Awaited<ReturnType<typeof cam>>) => Math.max(...a.position.map((x, k) => Math.abs(x - b.position[k]!)), ...a.target.map((x, k) => Math.abs(x - b.target[k]!)), Math.abs(a.zoom - b.zoom));
  const stands = async (want: Awaited<ReturnType<typeof cam>>, what: string) => { const by = off(await cam(), want); assert(by < 3e-3, `${what}: the camera is ${by.toFixed(3)} off`); };
  const C0 = await cam();
  await page.evaluate("document.querySelector('.as-finding').click()");
  await wait(page, "document.querySelector('.as-card svg.as-figure')", 10_000);
  // the selected finding in the 3D view: the scene holds the assessment group with the zone's surfaces and lines, an eye
  // mark per checked eye over the picture (one of them outside), the labels with the value and the limit
  await wait(page, "window.__synergonView.assessment().orbit?.finding === 0", 10_000);
  const inRoom = await drawn();
  assert.deepEqual([inRoom.orbit!.eyes, inRoom.orbit!.summary, inRoom.orbit!.labels], [5, false, ["0°", "\u221240°", "\u221215°", "\u221225°", "+3.5° · limit \u221240° to 0°", "54 mm beyond the limit"]], "the finding's marks and labels in the 3D view");
  // the whole card (it stands on the right for Station A) leaves the view tools in reach and lies under a notice;
  // a row of its list of eyes, the stated way to pick an eye, is at least 24 px high
  assert.deepEqual(await page.evaluate(`(() => { const card = document.querySelector('.as-card'), tools = document.querySelector('.rw-cameras'), toggle = document.querySelector('.rm-mode-toggle').getBoundingClientRect();
    const hit = document.elementFromPoint(toggle.left + toggle.width / 2, toggle.top + toggle.height / 2);
    return [getComputedStyle(card).zIndex, Number(getComputedStyle(card).zIndex) < Number(getComputedStyle(document.querySelector('.rm-notice')).zIndex), tools.contains(hit), card.getBoundingClientRect().bottom <= tools.getBoundingClientRect().top,
      card.querySelector('svg.as-figure').getAttribute('role'), [...card.querySelectorAll('.as-row-hit')].every(r => r.getBoundingClientRect().height >= 24)]; })()`), ["5", true, true, true, "group", true], "the card and the view tools");
  assert.deepEqual(inRoom.orbit!.objects, ["assessment-zone", "assessment-zone", "assessment-limit", "assessment-edge", "assessment-preferred", "assessment-centre", "assessment-sight", "assessment-thin", "assessment-hidden"], "the finding's geometry in the scene");
  assert.deepEqual(await page.evaluate(`(() => { const group = window.__synergonView.scene().getObjectByName('assessment-drawn'), marks = [...document.querySelectorAll('svg.as-room .as-eye')];
    return [group.visible, group.children.length, marks.length, marks.filter(m => m.classList.contains('as-eye-outside')).length, marks.filter(m => m.getAttribute('aria-pressed') === 'true').map(m => m.dataset.eye), document.querySelectorAll('svg.as-room .as-room-target').length]; })()`),
    [true, 10, 5, 1, ["1"], 1], "the assessment group in the scene and the eye marks over it");
  // a mark chosen in the 3D view picks that eye: the card's figure follows, and the room's own drawing
  await page.evaluate("document.querySelector('svg.as-room .as-eye[data-eye=\"4\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  await wait(page, "document.querySelector('.as-card svg.as-figure').dataset.picked === '4' && document.querySelector('svg.as-room .as-eye[aria-pressed=\"true\"]')?.dataset.eye === '4'", 10_000);
  assert.equal((await drawn()).orbit!.labels.at(-2), "\u22126.8° · limit \u221240° to 0°");
  await page.evaluate("document.querySelector('svg.as-room .as-eye[data-eye=\"1\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  await wait(page, "document.querySelector('.as-card svg.as-figure').dataset.picked === '1'", 10_000);
  // by keyboard: Enter on a mark picks its eye and the focus stays on that mark (it fell to the page)
  const keyDown = (name: "Enter" | "Escape") => page.call("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: name === "Enter" ? 13 : 27 });
  await page.evaluate("document.querySelector('svg.as-room .as-eye[data-eye=\"3\"]').focus()");
  await keyDown("Enter");
  await wait(page, "document.querySelector('.as-card svg.as-figure').dataset.picked === '3'", 10_000);
  assert.deepEqual(await page.evaluate("[document.activeElement?.getAttribute('data-eye'), !!document.activeElement?.closest('svg.as-room'), document.activeElement?.getAttribute('aria-pressed')]"), ["3", true, "true"], "the focus stays on the chosen mark");
  // a repaint of the panel (the tab pressed again) tells the room nothing: the same geometry, the same marks
  await page.evaluate("window.__kept = [window.__synergonView.scene().getObjectByName('assessment-limit').geometry, document.querySelector('svg.as-room .as-eye')]");
  await press("Assessment");
  assert.deepEqual(await page.evaluate("[window.__kept[0] === window.__synergonView.scene().getObjectByName('assessment-limit').geometry, window.__kept[1] === document.querySelector('svg.as-room .as-eye'), document.activeElement?.getAttribute('data-eye')]"), [true, true, "3"], "a repaint of the panel rebuilds nothing in the room");
  // Escape on a mark closes the card and gives the focus to the finding's row; Escape on that row closes it too
  await keyDown("Escape");
  await wait(page, "!document.querySelector('.as-card') && document.activeElement?.dataset.finding === '0'", 10_000);
  await page.evaluate("document.querySelector('.as-finding').click()");
  await wait(page, "document.querySelector('.as-card svg.as-figure')", 10_000);
  await page.evaluate("document.querySelector('.as-finding').focus()");
  await keyDown("Escape");
  await wait(page, "!document.querySelector('.as-card') && document.activeElement?.dataset.finding === '0'", 10_000);
  await page.evaluate("document.querySelector('.as-finding').click()");
  await wait(page, "document.querySelector('.as-card svg.as-figure') && window.__synergonView.assessment().orbit?.finding === 0", 10_000);
  await page.evaluate("document.querySelector('svg.as-room .as-eye[data-eye=\"1\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  await wait(page, "document.querySelector('.as-card svg.as-figure').dataset.picked === '1'", 10_000);
  // the card made small and whole again: the finding stays drawn
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()");
  assert.deepEqual(await page.evaluate("[document.querySelector('.as-card').classList.contains('as-card-small'), getComputedStyle(document.querySelector('.as-card .as-figure-host')).display, document.querySelector('.as-card .as-card-size').getAttribute('aria-pressed')]"), [true, "none", "true"]);
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()");
  assert.equal((await drawn()).orbit!.finding, 0);
  const card = await page.evaluate(`(() => { const c = document.querySelector('.as-card'), f = c.querySelector('svg.as-figure');
    return { title: c.querySelector('h2').textContent, kicker: c.querySelector('.rm-kicker').textContent, text: c.textContent, pressed: document.querySelector('.as-finding').getAttribute('aria-pressed'),
      main: f.querySelectorAll('.as-main .as-eye').length, detail: f.querySelectorAll('.as-detail .as-eye').length, rows: f.querySelectorAll('.as-row').length,
      outside: f.querySelectorAll('.as-main .as-eye-outside').length, picked: f.dataset.picked, plane: f.dataset.plane, page: c.querySelector('.as-links a')?.getAttribute('href') }; })()`);
  assert.equal(card.title, "Vertical viewing angle to a workstation display");
  assert.equal(card.kicker, "Station A → Station A · S_mon_screen");
  assert.deepEqual([card.main, card.detail, card.rows, card.outside, card.picked, card.plane, card.pressed], [5, 5, 5, 1, "1", "side", "true"], "five checked eyes in each view, one outside, the worst picked");
  assert(card.text.includes("draft check, not accepted by a person") && card.text.includes("As set: outside in the model for women-p5 relaxed") && card.text.includes("nothing verified on site"), "the server's lines, the draft phrase and the method");
  assert.equal(card.page, "/wiki/85-standards/checks/nureg0700r4.11.3.1.2-1.html");
  // its sight line in the room: the measurement overlay, seen in the plan (the 3D view draws it as a line without a label)
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.view === 'plan' && document.querySelector('.rv-measure')", 20_000);
  assert.equal(await page.evaluate("document.querySelector('.rv-measure').getAttribute('aria-label')"), "women-p5 relaxed · +3.5°");
  // and the checked eyes in the plan (a vertical angle has no wedge seen from above)
  assert.deepEqual((await drawn()).plan, { eyes: 5, limits: 0 });
  // another eye picked in the list of eyes: the figure and the sight line follow
  await page.evaluate("document.querySelector('.as-card .as-row[data-eye=\"2\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
  await wait(page, "document.querySelector('.as-card svg.as-figure').dataset.picked === '2' && document.querySelector('.rv-measure')?.getAttribute('aria-label') === 'men-p95 upright · \u22129.9°'", 10_000);
  // closed with Escape: the card and the sight line go, the finding is no longer pressed
  await page.evaluate("document.querySelector('.as-card h2').focus()");
  await keyDown("Escape");
  await wait(page, "!document.querySelector('.as-card') && !document.querySelector('.rv-measure') && document.querySelector('.as-finding').getAttribute('aria-pressed') === 'false'", 10_000);
  // nothing selected: the plan shows the checked eyes of both seats; a finding measured in plan draws its wedge there
  assert.deepEqual((await drawn()).plan, { eyes: 10, limits: 0 });
  await page.evaluate("document.querySelectorAll('.as-finding')[1].click()");
  await wait(page, "document.querySelector('.as-card svg.as-figure')?.dataset.plane === 'plan' && document.querySelectorAll('.as-plan .as-limit').length === 2", 10_000);
  assert.deepEqual(await page.evaluate("[document.querySelectorAll('.as-plan .as-eye').length, document.querySelectorAll('.as-plan .as-preferred').length, document.querySelectorAll('.as-plan .as-zone').length, document.querySelectorAll('.as-plan .as-centre').length, [...document.querySelectorAll('.as-plan .as-plan-label')].map(t => t.textContent)]"),
    [5, 2, 1, 1, ["30°", "30°", "20°", "20°", "263 mm to the limit"]], "the wedge, its eyes and its labels in the plan");
  await page.evaluate("document.querySelector('.as-card [title=\"Close finding\"]').click()");
  await wait(page, "!document.querySelector('.as-card') && !document.querySelector('.as-plan .as-limit')", 10_000);
  // back in the 3D view with nothing selected: the finding's geometry is gone from the scene, the summary's marks are back
  await page.evaluate("document.querySelector('.rm-mode-toggle').click()");
  await wait(page, "document.querySelector('.rv-stage').dataset.view === '3d' && window.__synergonView.assessment().orbit?.summary === true", 20_000);
  assert.deepEqual(await page.evaluate("(() => { const a = window.__synergonView.assessment().orbit, group = window.__synergonView.scene().getObjectByName('assessment-drawn'); return [a.finding, a.eyes, a.objects, group.visible, group.children.length, document.querySelectorAll('svg.as-room .as-room-label').length]; })()"),
    [null, 10, [], false, 0, 0], "deselecting removes the finding's geometry");
  // ---- the camera of before a finding (kept as data): every way out of a finding leaves the room camera where it stood
  const openFinding = async (n: number) => { await page.evaluate(`document.querySelectorAll('.as-finding')[${n}].click()`); await wait(page, "document.querySelector('.as-card svg.as-figure')", 10_000); };
  const closeCard = () => page.evaluate("document.querySelector('.as-card [title=\"Close finding\"]')?.click()");
  const setCamera = (c: object) => page.evaluate(`window.__synergonView.setCamera(${JSON.stringify(c)})`);
  await Bun.sleep(600);
  await stands(C0, "after the first finding, closed from the plan");
  // opened and closed; another opened while the camera still glides back, and closed
  await openFinding(0); await Bun.sleep(900);
  const C1 = await cam();
  assert(off(C0, C1) > 0.5, "a finding is framed");
  await closeCard(); await Bun.sleep(150); await openFinding(1); await Bun.sleep(900); await closeCard(); await Bun.sleep(900);
  await stands(C0, "a finding opened while the camera glided back from another");
  for (let k = 0; k < 6; k++) { await openFinding(k % 3); await Bun.sleep(120); await closeCard(); await Bun.sleep(90); }
  await Bun.sleep(900);
  await stands(C0, "six quick open and close cycles");
  // the check run again with a card open: the card stays on the new result, the room is not told "none" in between
  await openFinding(0); await Bun.sleep(900);
  await page.evaluate("window.__told = 0; new MutationObserver(() => { if (document.querySelector('svg.as-room').hasAttribute('hidden') || !document.querySelector('svg.as-room .as-room-target')) window.__told++; }).observe(document.querySelector('svg.as-room'), { attributes: true, childList: true, subtree: true })");
  await press("Run viewing check");
  await wait(page, "!document.querySelector('.as-section').hasAttribute('aria-busy') && document.querySelector('.as-card svg.as-figure')", 30_000);
  await Bun.sleep(700);
  await stands(C1, "the check run again with the card open keeps the finding framed");
  await closeCard(); await Bun.sleep(900);
  await stands(C0, "closed after the check was run again with the card open");
  // Fit while the camera glides to a finding is not undone by the glide; a camera the person moved is left alone when
  // the card is made small and when it is closed
  await openFinding(0); await Bun.sleep(80);
  await page.evaluate("document.querySelector('[title=\"Fit room to view\"]').click()"); await Bun.sleep(900);
  const fitted = await cam();
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()"); await Bun.sleep(700);
  await stands(fitted, "the card made small after the person moved the camera");
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()");
  await closeCard(); await Bun.sleep(900);
  await stands(fitted, "the card closed after the person moved the camera");
  assert(off(fitted, C1) > 0.5, "Fit during the glide is not undone by it");
  await setCamera(C0); await Bun.sleep(200);
  // the card made small frames again while the camera stands where the frame put it, and closing goes back
  await openFinding(0); await Bun.sleep(900);
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()"); await Bun.sleep(900);
  assert(off(await cam(), C1) > 0.05, "the smaller card frames the finding again");
  await page.evaluate("document.querySelector('.as-card .as-card-size').click()"); await Bun.sleep(900);
  await closeCard(); await Bun.sleep(900);
  await stands(C0, "closed after the card was made small and whole");
  // one asset shown while a finding is open: the asset is framed as without a finding, and the room camera is the one of
  // before the finding when the whole scene comes back
  const focus = async (label: string) => { await page.evaluate("document.querySelector('.rm-scope-trigger').click()"); await Bun.sleep(150);
    await page.evaluate(`[...document.querySelectorAll('.rm-scope-option')].find(b => b.getAttribute('aria-label') === ${JSON.stringify("Focus on " + label)}).click()`); await wait(page, "document.querySelector('.rv-stage').dataset.focusedAsset", 20_000); await Bun.sleep(2200); };
  const unfocus = async () => { await page.evaluate("document.querySelector('.rm-scope-back').click()"); await wait(page, "!document.querySelector('.rv-stage').dataset.focusedAsset && document.querySelectorAll('.as-finding').length === 14", 20_000); await Bun.sleep(1200); };
  await focus("Station B");
  const alone = await cam();
  await unfocus();
  await stands(C0, "an asset shown alone and the whole scene again, without a finding");
  await openFinding(0); await Bun.sleep(900);
  await focus("Station B");
  await stands(alone, "an asset shown alone while a finding was open");
  assert.deepEqual(await page.evaluate("[!!document.querySelector('.as-card'), window.__synergonView.assessment().shown]"), [false, false]);
  await unfocus();
  await stands(C0, "the whole scene again after an asset was shown alone with a finding open");
  // an operator's eye entered with a finding open, the card closed there, the eye left
  await openFinding(0); await Bun.sleep(900);
  await page.evaluate("window.__synergonView.eye([6.95, 0.12, 1.55], [6.25, 1.45, 1.15], 45)"); await Bun.sleep(300);
  await closeCard(); await Bun.sleep(300);
  await page.evaluate("window.__synergonView.leaveEye()"); await Bun.sleep(500);
  await stands(C0, "the card closed in an operator's eye");
  // the stamp keeps clear of a card that stands on the left (Station B's first finding)
  await openFinding(7); await Bun.sleep(900);
  assert.deepEqual(await page.evaluate(`(() => { const s = document.querySelector('svg.as-room .as-room-stamp').getBoundingClientRect(), c = document.querySelector('.as-card').getBoundingClientRect(), stage = document.querySelector('.rm-drawing').getBoundingClientRect();
    return [c.left - stage.left < 30, s.width > 100, s.left < c.right && c.left < s.right && s.top < c.bottom && c.top < s.bottom]; })()`), [true, true, false], "the stamp and a card on the left");
  await closeCard(); await Bun.sleep(900);
  await stands(C0, "the last finding closed");
  // the scene changes: the result is of the scene as it was
  await page.evaluate("document.querySelector('.as-finding').click()");
  await wait(page, "document.querySelector('.as-card svg.as-figure')", 10_000);
  const moved = await post("/api/scenes/" + scene + "/command", { id: "person.add", args: { person: "visitor", stand: { x: 1.5, y: 1.5, heading: 90 } } });
  assert(moved.ok, JSON.stringify(moved.error));
  await wait(page, "!document.querySelector('.as-card') && !document.querySelector('.as-stale-note').hidden && [...document.querySelectorAll('.as-finding')].every(b => b.disabled) && !document.querySelector('.rv-measure')", 20_000);
  // nothing of the old result stays in the room: no mark, no geometry, the overlay hidden
  assert.deepEqual(await page.evaluate("(() => { const a = window.__synergonView.assessment(); return [a.shown, a.orbit.shown, a.orbit.eyes, a.orbit.objects, document.querySelector('svg.as-room').hasAttribute('hidden')]; })()"), [false, false, 0, [], true], "a changed scene clears the room's marks");
  assert.match(await page.evaluate("document.querySelector('.as-stale-note').textContent"), /^The scene has changed since this check was made/);
  await press("Check again");
  await wait(page, "document.querySelector('.as-stale-note').hidden && document.querySelectorAll('.as-finding').length === 14 && [...document.querySelectorAll('.as-finding')].every(b => !b.disabled)", 30_000);
  assert.match(await page.evaluate("document.querySelector('.as-print').textContent"), /^Scene version \d+; fingerprint of the inputs [0-9a-f]{12}\.$/);
  // with the tab left nothing of the check is shown, and a repaint of the 3D view reads none of its style tokens
  await press("Layout");
  await wait(page, "window.__synergonView.assessment().shown === false", 10_000);
  await page.evaluate("{ window.__styles = 0; const real = window.getComputedStyle; window.getComputedStyle = (e, ...more) => { if (e?.classList?.contains('rv-orbit')) window.__styles++; return real.call(window, e, ...more); }; }");
  await post("/api/scenes/" + scene + "/command", { id: "person.remove", args: { person: "visitor" } });
  await wait(page, "!document.querySelector('.rv-stage').dataset.people?.split(' ').includes('visitor')");
  await Bun.sleep(300);
  assert.equal(await page.evaluate("window.__styles"), 0, "style tokens read while nothing of the check is shown");
  // a server that does not list the command (an older release after a rollback): no section, the tab as it was
  const older = await browser.page("about:blank");
  await older.call("Page.addScriptToEvaluateOnNewDocument", { source: `{ const real = window.fetch; window.fetch = async (input, init) => { const answer = await real(input, init);
    if (!String(input).endsWith("/api/commands")) return answer;
    const list = await answer.json(); list.commands = list.commands.filter(c => c.id !== "assessment.check");
    return new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } }); }; }` });
  await older.call("Page.navigate", { url: site + "/workspaces/" + scene });
  await wait(older, "[...document.querySelectorAll('.rm-tabs button')].some(b => b.textContent === 'Assessment')");
  await older.evaluate("[...document.querySelectorAll('.rm-tabs button')].find(b => b.textContent === 'Assessment').click()");
  await wait(older, "[...document.querySelectorAll('button')].some(b => b.textContent === 'Run assessment') && document.querySelector('select[aria-label=\"Rule profile\"]')", 30_000);
  await wait(older, "document.querySelector('.as-root').dataset.command === 'absent'", 10_000);
  assert.deepEqual(await older.evaluate("[document.querySelector('.as-root').hidden, document.querySelector('.as-group').hidden, [...document.querySelectorAll('.rm-assessment h2')].filter(h => h.offsetParent).map(h => h.textContent)]"),
    [true, true, ["Assessment settings", "Run assessment"]], "without the command the tab shows the screening alone");
  assert.deepEqual(older.errors.filter((e) => !/favicon|ERR_|net::/i.test(e)), [], "page errors without the command");
  // a server newer than the page: a reply of another schema gives one plain sentence and draws nothing; a finding of the
  // right schema without what the figure reads gives one sentence too, leaves no half-built card and throws nothing
  const newer = await browser.page("about:blank");
  await newer.call("Page.addScriptToEvaluateOnNewDocument", { source: `{ const real = window.fetch; window.fetch = async (input, init) => { const answer = await real(input, init);
    if (!String(input).endsWith("/command") || !String(init?.body).includes("assessment.check") || !window.__mangle) return answer;
    const receipt = await answer.json();
    if (window.__mangle === "schema") receipt.result.schema = "synergon-check/2"; else delete receipt.result.findings[0].figure;
    return new Response(JSON.stringify(receipt), { headers: { "content-type": "application/json" } }); }; }` });
  await newer.call("Page.navigate", { url: site + "/workspaces/" + scene });
  await newer.viewport(1280, 880);
  await wait(newer, "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 4");
  const pressNewer = (text: string) => newer.evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)}).click()`);
  await pressNewer("Assessment");
  await wait(newer, "[...document.querySelectorAll('button')].some(b => b.textContent === 'Run viewing check')", 30_000);
  await newer.evaluate("window.__mangle = 'schema'");
  await pressNewer("Run viewing check");
  await wait(newer, "document.querySelector('.as-section [role=status]').textContent.startsWith('Reload the page')", 30_000);
  assert.deepEqual(await newer.evaluate("[document.querySelector('.as-section [role=status]').textContent, document.querySelectorAll('.as-finding').length, window.__synergonView.assessment().shown]"),
    ["Reload the page: the viewing check on the server is newer than this page.", 0, false]);
  await newer.evaluate("window.__mangle = 'figure'");
  await pressNewer("Run viewing check");
  await wait(newer, "document.querySelectorAll('.as-finding').length === 14", 30_000);
  await newer.evaluate("document.querySelector('.as-finding').click()");
  await Bun.sleep(400);
  assert.deepEqual(await newer.evaluate("[document.querySelector('.as-section [role=status]').textContent, document.querySelectorAll('.as-card').length, document.querySelector('.as-finding').getAttribute('aria-pressed')]"),
    ["This finding cannot be shown: the reply is not of the form this page knows. Reload the page.", 0, "false"]);
  await newer.evaluate("document.querySelectorAll('.as-finding')[1].click()");
  await wait(newer, "document.querySelector('.as-card svg.as-figure') && window.__synergonView.assessment().orbit?.finding === 2 && document.querySelector('.as-section [role=status]').textContent === ''", 20_000);
  // a narrow drawing: the stamp stands clear of the view tools
  await newer.viewport(390, 800); await Bun.sleep(900);
  assert.deepEqual(await newer.evaluate(`(() => { const s = document.querySelector('svg.as-room .as-room-stamp').getBoundingClientRect(), t = document.querySelector('.rw-cameras').getBoundingClientRect();
    return [s.width > 100, s.left < t.right && t.left < s.right && s.top < t.bottom && t.top < s.bottom]; })()`), [true, false], "the stamp and the view tools on a narrow screen");
  // a narrow screen: the card opens in the panel, and its figure keeps its full size there (it was scaled to 0.47)
  await newer.evaluate("document.querySelector('.as-card [title=\"Close finding\"]')?.click()");
  await newer.evaluate("document.querySelector('.rm-reopen')?.click()"); await Bun.sleep(500);
  await newer.evaluate("document.querySelectorAll('.as-finding')[1].click()");
  await wait(newer, "document.querySelector('.as-inline svg.as-figure')", 10_000);
  assert.deepEqual(await newer.evaluate("(() => { const f = document.querySelector('.as-inline svg.as-figure'), host = f.parentElement; return [Math.round(f.getBoundingClientRect().width), host.scrollWidth > host.clientWidth, getComputedStyle(host).overflowX, document.querySelectorAll('.as-card').length]; })()"),
    [560, true, "auto", 0], "the figure in the narrow panel");
  assert.deepEqual(newer.errors.filter((e) => !/favicon|ERR_|net::/i.test(e)), [], "page errors with replies this page cannot read");
  // the 3D layer's script fails to load once (a network blip, a page left open over a release): it is asked for again
  // the next time something is to be shown, and the notice of the failure goes
  const scripts = new Set<string>(), queue = ["/room-entry.js"]; let layerScript = "";
  while (queue.length) { const path = queue.pop()!; if (scripts.has(path)) continue; scripts.add(path); const text = await (await fetch(site + path)).text(); if (text.includes("assessment-hidden")) layerScript = path; for (const m of text.matchAll(/"\.\/(room-[a-z0-9]+\.js)"/g)) queue.push("/" + m[1]); }
  assert(layerScript, "the 3D layer's script among the page's scripts");
  const blip = await browser.page("about:blank");
  await blip.call("Network.enable"); await blip.call("Network.setBlockedURLs", { urls: [site + layerScript] });
  await blip.call("Page.navigate", { url: site + "/workspaces/" + scene });
  await blip.viewport(1280, 880);
  await wait(blip, "document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 4");
  await blip.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Assessment').click()");
  await wait(blip, "[...document.querySelectorAll('button')].some(b => b.textContent === 'Run viewing check')", 30_000);
  await blip.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Run viewing check').click()");
  await wait(blip, "document.querySelectorAll('.as-finding').length === 14 && /dynamically imported module/.test(document.querySelector('.rv-status').textContent)", 30_000);
  assert.equal(await blip.evaluate("window.__synergonView.assessment().orbit"), null);
  await blip.call("Network.setBlockedURLs", { urls: [] });
  await blip.evaluate("document.querySelector('.as-finding').click()");
  await wait(blip, "window.__synergonView.assessment().orbit?.finding === 0 && window.__synergonView.assessment().orbit.eyes === 5 && document.querySelector('.rv-status').hidden", 20_000);
  const errors = page.errors.filter((e) => !/favicon|ERR_|net::/i.test(e));
  assert.deepEqual(errors, [], "page errors");
  console.log("several people: four drawn (two seated, two standing on the floor, no skin in a part, eyes and finger on target), moving = still in both lights, the key's shadow fitted and shared with the people's filter, plan markers, a drag, the panel, add and remove reach the view; the viewing check: run, 14 findings by seat, a card with its figure (five eyes in each view), in the 3D view the summary's ten eye marks, the finding's geometry in the scene with five eye marks, a mark chosen there, the card made small, the wedge in the plan, deselected and a changed scene clear the room, its sight line, another eye picked, closed, a changed scene marked and checked again, no section on a server without the command; the summary's three words, the card under the notices and clear of the view tools, focus kept on a chosen mark, Escape from a mark and a row, the camera back after every way out of a finding (a glide interrupted, the check run again, Fit, a moved camera left alone, one asset shown, an operator's eye), no style read while nothing is shown, a reply of another schema or form told in one sentence, the figure at full size in a narrow panel, the 3D layer's script asked for again after it failed to load");
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
