// The homepage (campaign release A, 2026-12-02), in headless Chrome: it loads the shown slide's picture and the next one, as AVIF;
// it credits the people's clothes; and it fetches what "Open demo" will load, once the page is idle: exactly the files of one load
// of the demo, each once and not again on the next visit; the demo then takes them from the browser's cache: the models and the
// people's first parts for its first full picture, the top parts of their textures once that stands. Not on a touch screen and not
// when the browser asks to save data.
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser, type Page } from "./render.ts";
import { serveRoom } from "./room-serve.ts";
import { attributions } from "../viewer/src/credits-read.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const temp = mkdtempSync(join(tmpdir(), "synergon-home-"));
const service = await serveRoom({ port: 0, dataDir: temp }), site = service.url.origin;
const browser = await Browser.launch();
interface Entry { path: string; wire: number; body: number }
/** What the page has loaded so far (`wire` 0: from the browser's cache). */
const loaded = async (page: Page) => await page.evaluate(`performance.getEntriesByType('resource').filter(e => e.name.startsWith(location.origin)).map(e => ({ path: new URL(e.name).pathname, wire: e.transferSize, body: e.encodedBodySize }))`) as Entry[];
const open = async (url: string, before = "", mobile = false) => {
  const page = await browser.page("about:blank");
  await page.call("Page.addScriptToEvaluateOnNewDocument", { source: `performance.setResourceTimingBufferSize(3000); ${before}` });
  if (mobile) { await page.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 3, mobile: true }); await page.call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); }
  else await page.viewport(1440, 900);
  await page.call("Page.navigate", { url });
  await page.waitFor("document.readyState === 'complete' && !!document.querySelector('.home-slide.on img')?.naturalWidth", "the homepage's picture", 30_000);
  return page;
};
try {
  // no fetching ahead: a touch screen, a browser that saves data
  for (const [who, before, mobile] of [["a touch screen", "", true], ["a browser that saves data", "Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true, effectiveType: '4g', downlink: 10 }) });", false]] as const) {
    const page = await open(site + "/", before, mobile); await Bun.sleep(5500);
    assert.deepEqual((await loaded(page)).filter(e => /demo-files|\/library\//.test(e.path)), [], who + " fetched the demo ahead");
    await page.close();
  }
  const list = await (await fetch(site + "/home/demo-files.json")).json() as string[];
  assert(list.length > 60 && new Set(list).size === list.length, "the list of the demo's files: " + list.length);

  const page = await open(site + "/"); await Bun.sleep(700);
  const pictures = (await loaded(page)).filter(e => /^\/home\/\d/.test(e.path));
  assert.deepEqual(pictures.map(e => e.path), ["/home/1-photos.avif", "/home/2-model.avif"], "the pictures loaded at first");
  const credit = await page.evaluate("document.querySelector('.home-credits').textContent") as string;
  for (const c of attributions()) assert(credit.includes(c.title) && credit.includes(c.author), "the homepage does not credit " + c.title);
  assert(await page.evaluate("!!document.querySelector('.home-credits a[href=\"https://creativecommons.org/licenses/by/4.0/\"]')"));
  await page.waitFor("!!localStorage.getItem('synergon.demoFiles')", "the demo's files fetched ahead", 60_000);
  const ahead = (await loaded(page)).filter(e => list.includes(e.path));
  assert.deepEqual(ahead.map(e => e.path).sort(), [...list].sort(), "each listed file once, nothing else");

  // the demo: what it asks for is what was fetched
  await page.evaluate("document.getElementById('home-demo').click()");
  await page.waitFor("document.querySelector('.rv-stage')?.dataset.people?.split(' ').length === 7 && document.querySelector('.rv-stage').dataset.operatorDetail === 'full' && document.querySelector('.rv-stage').dataset.look === 'full'", "the demo", 120_000);
  // the whole-room view needs no whole texture; the top parts of the people's textures follow when the page is idle, and are not
  // in the homepage's list (a visitor who only reads does not fetch them)
  await page.waitFor("performance.getEntriesByType('resource').some(e => /\\.top\\.bin$/.test(e.name))", "a top part, fetched when idle", 60_000);
  assert.deepEqual(await page.evaluate("window.__synergonView.families().held.filter(f => f.whole)"), [], "the whole-room view made a person's textures whole");
  await page.waitFor("(async()=>{const n=performance.getEntriesByType('resource').length;await new Promise(r=>setTimeout(r,1500));return performance.getEntriesByType('resource').length===n;})()", "every file of the demo", 60_000);
  const demo = (await loaded(page)).filter(e => e.path.includes("/library/") || e.path.startsWith("/libs/")), asked = new Set(demo.map(e => e.path));
  assert.deepEqual([...asked].filter(p => !list.includes(p) && !p.endsWith(".top.bin")), [], "the demo loads files the list does not have");
  assert.deepEqual(list.filter(p => p.endsWith(".top.bin")), [], "the homepage's list has top parts");
  assert.deepEqual(list.filter(p => !asked.has(p)), [], "the list has files the demo does not load");
  const wire = demo.reduce((n, e) => n + (e.path.includes("/library/") && list.includes(e.path) ? e.wire : 0), 0);
  assert.equal(wire, 0, "library files that the demo fetched again, bytes");

  // the next visit fetches nothing ahead
  const again = await open(site + "/"); await Bun.sleep(5500);
  assert.deepEqual((await loaded(again)).filter(e => e.path.includes("/library/")), [], "a second visit fetched the demo again");
  assert.deepEqual([...page.errors, ...again.errors].filter(e => !/favicon|ERR_|net::/i.test(e)).slice(0, 3), [], "the pages logged errors or warnings");
  console.log(`homepage: 2 of 7 pictures at first (${Math.round(pictures.reduce((n, e) => n + e.body, 0) / 1000)} KB), the clothes credited; ${list.length} files of the demo fetched ahead (${(ahead.reduce((n, e) => n + e.wire, 0) / 1e6).toFixed(1)} MB), exactly those it loads, none of them a second time; nothing on a touch screen, with data saving or on the next visit`);
} finally {
  await browser.close(); service.close(); rmSync(temp, { recursive: true, force: true });
}
process.exit(0);
