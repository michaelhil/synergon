// Read by the bundler, not by the browser: credits.ts and credits-dialog.ts import this file as a macro, so what it returns
// (from assets/manikin/CREDITS.md, the one place the third-party parts are listed) is written into the page's script. A clothing
// source added to that file is credited on the homepage and in the scene page from the next build on; credits.test.ts holds it.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const text = () => readFileSync(join(import.meta.dir, "..", "..", "assets", "manikin", "CREDITS.md"), "utf8");
export interface Credit { part: string; title: string; author: string; licence: string; changes: string }
/** The parts under the Attribution licence (CC BY): they must be credited wherever the dressed people are shown. */
export function attributions(): Credit[] {
  const part = text().split(/^## /m).find(s => s.startsWith("Must be credited"));
  const rows = (part ?? "").split("\n").filter(l => l.startsWith("|")).map(l => l.split("|").slice(1, -1).map(c => c.trim()));
  const [head, , ...list] = rows, at = (row: string[], name: string) => row[head!.indexOf(name)] ?? "";
  const out = list.map(r => ({ part: at(r, "Part"), title: at(r, "Title"), author: at(r, "Author"), licence: at(r, "Licence"), changes: at(r, "Changes") }));
  if (!out.length || out.some(c => !c.part || !c.title || !c.author || c.licence !== "CC-BY-4.0"))
    throw new Error("assets/manikin/CREDITS.md: the table under \"Must be credited\" needs a part, title, author and the licence CC-BY-4.0 in every row");
  return out;
}
/** The whole list as blocks: headings, paragraphs (a quote keeps its text) and tables. */
export interface Block { kind: "h2" | "p" | "table"; text?: string; rows?: string[][] }
export function creditBlocks(): Block[] {
  const plain = (s: string) => s.replace(/\*\*|`/g, "").replace(/<(https?:[^>]+)>/g, "$1").trim(), out: Block[] = [];
  for (const block of text().split(/\n\s*\n/)) {
    const lines = block.trim().split("\n");
    if (lines[0]!.startsWith("# ")) continue;
    if (lines[0]!.startsWith("## ")) out.push({ kind: "h2", text: plain(lines[0]!.slice(3)) });
    else if (lines[0]!.startsWith("|")) out.push({ kind: "table", rows: lines.filter((_, i) => i !== 1).map(l => l.split("|").slice(1, -1).map(plain)) });
    else out.push({ kind: "p", text: plain(lines.map(l => l.replace(/^> ?/, "")).join(" ")) });
  }
  return out;
}
