// What is being published: build time, source revision and the model's identity. `bun run dist` writes
// this as dist/version.json; the viewer shows `short` in its More menu, the wiki shows it in its footer,
// and `bun run deploy` compares the live file with the one it just built.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./timeline.ts";

export interface Version {
  name: string;
  /** ISO time (UTC, whole seconds) at which the distribution was assembled */
  built: string;
  /** short source revision, or "uncommitted" when the folder is not a git repository */
  revision: string;
  /** true when the working tree had changes that are not in `revision` */
  dirty: boolean;
  model: { asset: string; sha256: string; triangles: number; bytes: number } | null;
  /** what this release can read in stored data that an older release may not (READS) */
  reads: string[];
  /** what this release may write into stored data (WRITES); after a failed deploy the site never goes back to a release that
   *  does not read one of these (a scene saved since could otherwise not be opened) */
  writes: string[];
  /** one line for people: date, revision, start of the model hash */
  short: string;
}

/** Everything in stored data that a release from before it could not read, one short name each: a new field of a scene
 *  (`content`, what the flat screens show, since 2026-11-28; `layers`, the cabling layer, since 2026-11-30), and also a new
 *  format of a file or folder, a new kind of history entry or a new kind of library edition. Such a name says what and which
 *  version, for example `scene-3` or `library-2`. Before 2026-12-02 only scene fields were meant to stand here; today's server
 *  does not start on a library with a kind of edition it does not know (data and release reviews of the campaign).
 *
 *  A new name goes through two releases (decision D-61, the reader ships first):
 *    1. the release that can read it: add the name to READS only. If that release fails its checks the site goes back, because
 *       nothing has been written yet.
 *    2. at least a day later, the release that writes it: add the name to WRITES. From then on the site goes back to release 1
 *       and no further.
 *  Never take a name out while stored data may hold it. Nothing converts stored data in the first ten minutes after a start
 *  (server/housekeeping.ts), so that a failed deploy can go back. */
export const READS = ["content", "layers"];
/** The names of READS that this release may write. */
export const WRITES = ["content", "layers"];

const git = (...args: string[]) => { const r = spawnSync("git", ["-C", ROOT, ...args], { encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : null; };

/** Source revision of the working folder. Without a repository: "uncommitted". */
export function sourceRevision(): { revision: string; dirty: boolean; repository: boolean } {
  if (!existsSync(join(ROOT, ".git"))) return { revision: "uncommitted", dirty: false, repository: false };
  const rev = git("rev-parse", "--short", "HEAD");
  if (!rev) return { revision: "uncommitted", dirty: true, repository: true };   // a repository without a first commit
  return { revision: rev, dirty: (git("status", "--porcelain") ?? "") !== "", repository: true };
}

export function currentVersion(opts: { buildDir?: string; asset?: string; built?: Date; label?: string } = {}): Version {
  const asset = opts.asset ?? "rig-b", dir = opts.buildDir ?? join(ROOT, "assets", asset, "build");
  const { revision, dirty } = sourceRevision();
  let model: Version["model"] = null;
  try { const m = JSON.parse(readFileSync(join(dir, `${asset}.manifest.json`), "utf8")); model = { asset, sha256: m.glb.sha256, triangles: m.totals.triangles, bytes: m.glb.bytes }; } catch { /* no build yet */ }
  const built = (opts.built ?? new Date()).toISOString().replace(/\.\d+Z$/, "Z");
  const rev = revision + (dirty ? "+changes" : "");
  const short = [opts.label ?? `${built.slice(0, 10)} ${built.slice(11, 16)} UTC`, rev, ...(model ? [`model ${model.sha256.slice(0, 8)}`] : [])].join(" · ");
  return { name: "synergon", built, revision, dirty, model, reads: [...READS], writes: [...WRITES], short };
}
