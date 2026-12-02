// bun test viewer/src — the clothing's credit (CC BY) is in the scripts of the homepage and of the scene page, with every part
// that assets/manikin/CREDITS.md and the packages' own records put under an attribution licence.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { runtimeParams } from "../../tools/bundle.ts";
import { attributions, creditBlocks } from "./credits-read.ts";

const root = join(import.meta.dir, "..", ".."), LICENCE = "https://creativecommons.org/licenses/by/4.0/";
const sources = ["operator-m", "operator-f"].flatMap(p => (JSON.parse(readFileSync(join(root, "assets", "manikin", p, "PROVENANCE.json"), "utf8")).sources ?? []) as { title: string; author: string; licence?: string }[])
  .filter(s => /CC-BY/i.test(s.licence ?? ""));

test("CREDITS.md names every attribution-licensed source of the dressed people", () => {
  expect(sources.length).toBeGreaterThan(1);
  for (const s of sources) expect(attributions().map(c => c.title + " by " + c.author)).toContain(s.title + " by " + s.author);
  expect(creditBlocks().filter(b => b.kind === "table").length).toBe(2);
  expect(JSON.stringify(creditBlocks())).toContain("obtained from mocap.cs.cmu.edu");
});
for (const [page, entry] of [["the homepage", "home.ts"], ["the scene page", "room-app.ts"]] as const) test(page + " carries the credit", async () => {
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, entry)], target: "browser", format: "esm", splitting: entry === "room-app.ts", minify: true, plugins: [runtimeParams] });
  expect(built.success).toBe(true);
  // what the page runs at once: the entry and the chunks it imports (Settings are there; the dialog behind a click has its own copy)
  const files = new Map(await Promise.all(built.outputs.map(async o => [basename(o.path), await o.text()] as const))), seen = new Set<string>(), queue = [basename(built.outputs[0]!.path)];
  while (queue.length) { const f = queue.pop()!; if (seen.has(f)) continue; seen.add(f); for (const m of files.get(f)!.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) queue.push(m[1]!); }
  const text = [...seen].map(f => files.get(f)).join("\n");
  for (const want of [...attributions().flatMap(c => [c.title, c.author]), LICENCE]) expect([want, text.includes(want)]).toEqual([want, true]);
  expect(text.includes("readFileSync")).toBe(false);      // the macro ran in the bundler
});
