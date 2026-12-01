// The viewing check (scene command assessment.check): reads the scene and answers; stores nothing.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkBlock, validateCheck, type Check } from "../shared/assess/checks.ts";
import { RoomError } from "./room-model.ts";

export const CHECKS_DIR = resolve(import.meta.dir, "../wiki/85-standards/checks");
/** One check page as a Check; throws an Error that says what is wrong with the page. */
export function parseCheckPage(markdown: string, id?: string): Check {
  let raw: unknown;
  try { raw = Bun.TOML.parse(checkBlock(markdown, id)); }
  catch (e) { throw new Error(e instanceof Error && e.message.startsWith("check ") ? e.message : "check " + (id ?? "page") + ": its block is not valid TOML"); }
  return validateCheck(raw, id);
}
/** The built-in checks: every page of the checks folder, in the order of their ids. A page named <id>.md holds check <id>. */
export function loadChecks(dir: string = CHECKS_DIR): Check[] {
  let names: string[];
  try { names = readdirSync(dir).filter(f => f.endsWith(".md")).sort(); }
  catch { throw new RoomError("assessment_unavailable", "The installed check pages could not be read.", "Restore the checks folder bundled with this installation."); }
  if (!names.length) throw new RoomError("assessment_unavailable", "This installation has no check pages.", "Restore the checks folder bundled with this installation.");
  return names.map(name => {
    try { return parseCheckPage(readFileSync(join(dir, name), "utf8"), name.slice(0, -3)); }
    catch (e) { if (e instanceof RoomError) throw e; throw new RoomError("assessment_unavailable", "An installed check page is not a valid check.", "Restore the checks folder bundled with this installation."); }
  });
}
