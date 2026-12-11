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

/** Everything in stored data that the release before could not read, one short name each: a new field of a scene, a new format of a
 *  file or folder, a new kind of history entry or of library edition. Such a name says what and which version, for example `scene-3`
 *  or `library-2`. Only the live release is kept on the server, and the one before it only until the live checks have passed
 *  (tools/deploy.ts), so a name matters for exactly that moment.
 *
 *  A new name goes through two releases (decision D-61, the reader ships first):
 *    1. the release that can read it: add the name to READS only. If that release fails its checks the site goes back, because
 *       nothing has been written yet.
 *    2. at least a day later, the release that writes it: add the name to WRITES. A failed deploy then goes back to release 1
 *       and no further.
 *  Both lists drop the name with the next release after that. (`content` and `layers` went on 2026-12-02: every release that can
 *  still be live reads them.) Nothing converts stored data in the first ten minutes after a start (server/housekeeping.ts), so that a
 *  failed deploy can go back.
 *
 *  Not every new field needs a name. The releases a scene or a named version names (`pins` in its file, component library
 *  step 4) are none: the release before reads such a file as one without them, opens and restores it, and writes a scene back
 *  without them; it is then read by its builds' own pins and named again at the next round. One thing that release cannot do
 *  with them: a package it exports of such a project carries its named versions' `pins`, which its own import refuses (step 4's
 *  release imports it). Export is local only, and the public site has no named version (deployment.md, going back).
 *
 *  One exception without a name (step 5, rooms made of parts; decision D-61's note): a release may keep its store in a folder the
 *  release before never opens. Step 5 keeps it in <data>/scene-1 with <data>/store-facts.json beside it (server/store-facts.ts);
 *  the release before reads and writes only <data>/rooms, which step 5 never writes. So a failed step 5 deploy can always go back
 *  to a store as it was, and READS and WRITES stay empty. The old folder is wiped only by the one flag after the owner has
 *  accepted the release (`bun run deploy --wipe-old-data`). */
export const READS: string[] = [];
/** The names of READS that this release may write. */
export const WRITES: string[] = [];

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
