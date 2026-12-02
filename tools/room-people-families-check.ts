// What the people of a scene share (2026-12-02, viewer/src/person/family.ts) and the textures they get on need
// (room-people-detail.ts), in headless Chrome on the small room, with people of all three tones, both sexes, several bodies and
// the clay figure:
//   once        each package is asked for and held once, however many people are drawn from it
//   own         a person who changes tone, body, sex or style changes nobody else: not a point of their skin, not a pixel of
//               a close picture of them; and a page in which all that happened draws what a fresh page of the same scene draws
//   on need     in the whole-room view everybody is drawn from the half-size textures and no top part was needed for the first
//               full picture; close up the whole ones take their place, and where the two meet the exchange is not visible
//   given back  a package nobody is drawn from any more leaves the graphics chip, and comes back with the person
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-people-families-"));
const service = await serveRoom({ port: 0, dataDir: temp, example: "small" }), site = service.url.origin;
const browser = await Browser.launch();
const post = async (path: string, body: object) => (await fetch(site + path, { method: "POST", headers: { "content-type": "application/json", "x-synergon": "1", origin: site }, body: JSON.stringify(body) })).json() as Promise<any>;
interface Held { name: string; people: number; whole: boolean }
try {
  const { scene } = await post("/api/projects/command", { id: "demo.open", args: {} });
  const command = async (id: string, args: object) => { const r = await post(`/api/scenes/${scene}/command`, { id, args }); assert(r.ok !== false && !r.error, `${id} ${JSON.stringify(args)}: ${JSON.stringify(r).slice(0, 300)}`); return r; };
  /** The scene in a page of its own; people hold still (the pixels of two moments are compared). */
  const open = async (query = "") => {
    const page = await browser.page("about:blank");
    await page.call("Page.addScriptToEvaluateOnNewDocument", { source: "performance.setResourceTimingBufferSize(3000)" });
    await page.viewport(1280, 880);
    await page.call("Page.navigate", { url: `${site}/workspaces/${scene}?person_idle=0${query}` });
    await settled(page, (await (await fetch(`${site}/api/scenes/${scene}/state`)).json() as any).people.length);
    return page;
  };
  /** Everybody placed, with the textures the view needs, and nothing drawn any more. */
  const settled = async (page: Page, people: number) => {
    await page.waitFor(`(() => { const l = window.__synergonView?.people() ?? [], s = document.querySelector('.rv-stage'), g = document.querySelector('.rv-progress'); return l.length === ${people} && l.every(p => p.shown && !p.loading) && s.dataset.operatorDetail === 'full' && g.hidden; })()`, `${people} people`, 120_000);
    await page.waitFor("(async () => { const n = window.__synergonView.counts().renders; await new Promise(r => setTimeout(r, 500)); return window.__synergonView.counts().renders === n && document.querySelector('.rv-stage').dataset.operatorDetail === 'full'; })()", "a picture at rest", 60_000);
  };
  const held = async (page: Page) => ((await page.evaluate("window.__synergonView.families().held")) as Held[]).map(f => `${f.name} ${f.people}${f.whole ? " whole" : ""}`).sort();
  const memory = (page: Page) => page.evaluate("window.__synergonView.families().memory") as Promise<{ geometries: number; textures: number }>;
  const skins = async (page: Page) => Object.fromEntries(await page.evaluate("window.__synergonView.people().map(p => [p.id, window.__synergonView.skin(p.id)])") as [string, unknown][]);
  const asked = async (page: Page, what: RegExp) => ((await page.evaluate("performance.getEntriesByType('resource').map(e => e.name)")) as string[]).filter(u => what.test(u));
  /** A close picture of a person (from `to`, metres east, north and up of its eyes), kept in the page under a name; the differences to another one. */
  const close = async (page: Page, id: string, name: string, people: number, to = [.75, -.9, .1], below = .25, fov = 45) => {
    await page.evaluate(`(() => { const v = window.__synergonView, e = v.people().find(p => p.id === ${JSON.stringify(id)}).eyes; v.eye([e[0] + ${to[0]}, e[1] + ${to[1]}, e[2] + ${to[2]}], [e[0], e[1], e[2] - ${below}], ${fov}); })()`);
    await settled(page, people);
    await page.evaluate(`(window.__kept ??= {})[${JSON.stringify(name)}] = window.__synergonView.frame().px`);
  };
  const differ = (page: Page, a: string, b: string) => page.evaluate(`(() => { const A = window.__kept[${JSON.stringify(a)}], B = window.__kept[${JSON.stringify(b)}]; let max = 0, n = 0, lo = 255, hi = 0; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); if (d > max) max = d; if (d > 8) n++; if (i % 4 === 1) { lo = Math.min(lo, A[i]); hi = Math.max(hi, A[i]); } } return { max, over8: 100 * n / A.length, range: hi - lo }; })()`) as Promise<{ max: number; over8: number; range: number }>;
  const said: string[] = [];

  // ---- once, and on need: the room as it opens
  const page = await open();
  assert.deepEqual(await held(page), ["operator-f 2", "operator-m 2"], "the packages held by four people, none of them whole");
  const files = new Map<string, number>(); for (const u of await asked(page, /\/api\/library\/[0-9a-f]+\/(operator-[mf]|shared)\//)) files.set(u, (files.get(u) ?? 0) + 1);
  assert(files.size > 50, `${files.size} files of two packages asked for`);
  assert(Math.max(...files.values()) <= 2, "a person's file was asked for more than twice (ahead, and by its loader): " + [...files].filter(([, n]) => n > 2).map(([u, n]) => n + " " + u).slice(0, 3).join(", "));
  // the whole textures' files, fetched ahead once the first full picture stood
  await page.waitFor("performance.getEntriesByType('resource').filter(e => /\\.top\\.bin/.test(e.name)).length >= 30", "the top parts fetched ahead", 60_000);
  const shown = await page.evaluate("Math.min(...performance.getEntriesByType('resource').filter(e => /\\.top\\.bin/.test(e.name)).map(e => e.startTime)) > Math.max(...performance.getEntriesByType('resource').filter(e => /\\/operator-[mf]\\//.test(e.name) && !/\\.top\\.bin/.test(e.name)).map(e => e.responseEnd))");
  assert(shown, "a top part was asked for before everybody's first parts were in");
  assert.deepEqual(await held(page), ["operator-f 2", "operator-m 2"], "fetching ahead made a package whole");
  // Where the half-size textures end: the standing pair just under 500 px a metre (a 1,000 px high view would be 2 m), half-size;
  // then close up, which makes both packages whole; then the same view again
  await page.viewport(1280, 880);
  const edge = async (name: string) => {
    await page.evaluate(`(() => { const v = window.__synergonView, P = v.people().filter(p => /^standing/.test(p.id)).map(p => p.eyes), e = [0, 1, 2].map(k => (P[0][k] + P[1][k]) / 2); let d = 1.6;
      for (let i = 0; i < 40; i++) { v.eye([e[0] + d * .64, e[1] - d * .76, e[2] - .2], [e[0], e[1], e[2] - .35], 45); if (Math.max(...v.people().filter(p => /^standing/.test(p.id)).map(p => p.px_m)) < 495) break; d += .05; } })()`);
    await settled(page, 4);
    await page.evaluate(`(window.__kept ??= {})[${JSON.stringify(name)}] = window.__synergonView.frame().px`);
    return Math.max(...(await page.evaluate("window.__synergonView.people().filter(p => /^standing/.test(p.id)).map(p => p.px_m)") as number[]));
  };
  const at = await edge("half");
  assert(at > 420 && at < 500, `the view just under the limit is at ${at} px/m`);
  assert.deepEqual(await held(page), ["operator-f 2", "operator-m 2"], `at ${at} px/m the half-size textures do`);
  await close(page, "standing-1", "near", 4); await close(page, "standing-2", "near", 4);
  assert.deepEqual(await held(page), ["operator-f 2 whole", "operator-m 2 whole"], "close up both packages are whole");
  assert.equal(await edge("whole"), at);
  const pop = await differ(page, "half", "whole");
  assert(pop.range > 100 && pop.over8 < .01, `the exchange of the textures is visible at ${at} px/m: ${JSON.stringify(pop)}`);
  said.push(`half-size against whole textures at ${at} px/m: ${pop.over8.toFixed(4)} % of the values over 8 levels (largest ${pop.max})`);

  // ---- own: others change tone, body, sex and style; Operator A at its station stays what it is
  const A = "operator-a", before = await skins(page);
  await close(page, A, "a0", 4);
  await command("person.set", { person: "standing-2", tone: "dark" });
  await command("person.set", { person: "operator-b", tone: "medium" });
  await command("person.set", { person: "standing-1", sex: "female", tone: "medium" });
  await command("person.set", { person: "standing-1", sex: "male", tone: "dark", body: undefined });
  const options = await command("person.options", { person: "standing-1" }), preset = (options.presets ?? options.result?.presets ?? options.report?.presets ?? []).at(-1);
  await command("person.add", { person: "clay", stand: { x: 1.5, y: 1.5, heading: 90 }, style: "clay", sex: "female" });
  await settled(page, 5);
  const after = await skins(page);
  assert.deepEqual(after[A], before[A], "Operator A's skin moved while others changed");
  assert.deepEqual(after["standing-2"], before["standing-2"], "a change of tone moved the standing woman's skin");
  await close(page, A, "a1", 5);
  const a = await differ(page, "a0", "a1");
  assert(a.range > 100 && a.over8 < .01, `a close picture of Operator A changed while others changed: ${JSON.stringify(a)}`);
  console.log(JSON.stringify({ preset, pop, a, held: await held(page) }));

  // ---- a fresh page of the same scene draws the same people, to the point and to the pixel
  const fresh = await open("&person_keep=1");
  const second = await skins(fresh), first = await skins(page);
  for (const id of Object.keys(first)) assert.deepEqual(second[id], first[id], `${id}: a fresh page draws another skin than the page in which the people changed`);
  const pictures: [string, number[], number, number][] = [["standing-2", [.5, -.55, .04], .05, 30], ["standing-1", [.75, -.9, .1], .25, 45], ["clay", [.9, .9, .1], .3, 45], ["operator-b", [.75, -.9, .1], .25, 45]];
  let most = 0;
  for (const [id, to, below, fov] of pictures) for (const p of [page, fresh]) await close(p, id, id, 5, to, below, fov);
  for (const [id] of pictures) {
    const px = await page.evaluate(`btoa(Array.from(window.__kept[${JSON.stringify(id)}].filter((_, i) => i % 4 !== 3 && i % 97 === 0), c => String.fromCharCode(c)).join(''))`) as string;
    const d = await fresh.evaluate(`(() => { const A = Uint8Array.from(atob(${JSON.stringify(px)}), c => c.charCodeAt(0)), B = window.__kept[${JSON.stringify(id)}].filter((_, i) => i % 4 !== 3 && i % 97 === 0); let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m; })()`) as number;
    most = Math.max(most, d);
  }
  said.push(`page in use against a fresh one: the same skin points, pictures within ${most} level(s)`);
  assert(most <= 2, `a fresh page draws the people differently: ${most} levels`);

  // ---- given back, and back again
  const full = await memory(fresh), clay = (await skins(fresh)).clay;
  await command("person.remove", { person: "clay" });
  await fresh.waitFor("!window.__synergonView.families().held.some(f => /clay/.test(f.name))", "the clay package given back", 20_000);
  const less = await memory(fresh);
  assert(less.geometries < full.geometries, `geometries on the graphics chip: ${full.geometries} with the clay figure, ${less.geometries} without`);
  await command("person.add", { person: "clay", stand: { x: 1.5, y: 1.5, heading: 90 }, style: "clay", sex: "female" });
  await settled(fresh, 5);
  assert.deepEqual((await skins(fresh)).clay, clay, "the clay figure came back another");
  const women = await memory(fresh);
  for (const person of ["operator-b", "standing-2"]) await command("person.remove", { person });
  await fresh.waitFor("!window.__synergonView.families().held.some(f => f.name === 'operator-f')", "the woman's package given back", 20_000);
  const without = await memory(fresh);
  assert(women.textures - without.textures >= 15 && women.geometries - without.geometries >= 15, `the woman's package left ${JSON.stringify(women)} -> ${JSON.stringify(without)}`);
  said.push(`given back with the last woman: ${women.textures - without.textures} textures, ${women.geometries - without.geometries} geometries`);
  assert.deepEqual([...page.errors, ...fresh.errors].filter(e => !/favicon/i.test(e)).slice(0, 3), [], "the pages logged errors or warnings");
  console.log("people's packages: each held once; " + said.join("; "));
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
