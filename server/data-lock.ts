// One server per data folder. Two servers on one folder lose edits without a word: both read a scene, both write it, and of
// 300 accepted edits 151 were stored (data review section 4.3, 2026-12-02); two on one port did not even notice each other.
// An exclusive SQLite lock on an empty file does it: the operating system frees it when the process ends, however it
// ends, so a server that was killed never locks its successor out. Nothing is written to the file, and a release before
// this one ignores it.
import { Database } from "bun:sqlite";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** How long a start waits for the server before it to be gone (a restart overlaps by its last moments). */
const WAIT_MS = 5_000;
export class FolderInUse extends Error { override name = "FolderInUse"; }
// the same process may open its folder more than once (tests, a tool beside its own server)
const held = new Map<string, { db: Database; users: number }>();

/** The strict lock of a folder that must already be there (the wipe of an old data folder, server/store-facts.ts): it never
 *  makes the folder, never waits (busy_timeout 0, so the event loop is never held) and throws on any error, a disk that
 *  cannot lock included. Returns what gives it back. */
export function lockExisting(dir: string): () => void {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(dir + " is not a folder");
  const db = new Database(join(dir, "in-use.sqlite"), { create: true });
  try {
    db.run("PRAGMA busy_timeout = 0");
    db.run("PRAGMA locking_mode = EXCLUSIVE");
    db.run("PRAGMA journal_mode = MEMORY");
    db.run("BEGIN EXCLUSIVE");
  } catch (e) { db.close(); throw e; }
  return () => db.close();
}

/** Takes the data folder for this process, or throws FolderInUse. Returns what gives it back (the end of the process does too). */
export function lockDataFolder(dir: string, waitMs = WAIT_MS): () => void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = realpathSync(dir), who = join(key, "in-use.pid");
  let lock = held.get(key);
  if (!lock) {
    let db: Database | undefined;
    try {
      db = new Database(join(key, "in-use.sqlite"), { create: true });
      db.run("PRAGMA busy_timeout = " + waitMs);
      db.run("PRAGMA locking_mode = EXCLUSIVE");
      db.run("PRAGMA journal_mode = MEMORY");
      db.run("BEGIN EXCLUSIVE");
    } catch (e) {
      db?.close();
      if (!/SQLITE_BUSY|locked/.test(String((e as { code?: string }).code) + String(e))) {
        // a disk that cannot lock (some network drives): say so and go on, as before this lock
        console.error("The data folder " + key + " cannot be locked (" + String(e) + "). Start only one server on it.");
        return () => {};
      }
      let pid = ""; try { pid = readFileSync(who, "utf8").trim(); } catch { /* not written yet */ }
      throw new FolderInUse("Another Synergon server" + (/^\d{1,9}$/.test(pid) ? " (process " + pid + ")" : "") + " uses the data folder " + key + ". Stop it first, or start this one with another --data folder.");
    }
    held.set(key, lock = { db, users: 0 });
    try { writeFileSync(who, process.pid + "\n"); } catch { /* only for the message above */ }
  }
  const mine = lock; mine.users++;
  let given = false;
  return () => {
    if (given) return;
    given = true;
    if (--mine.users) return;
    held.delete(key); mine.db.close();
  };
}
