// Files that must still be whole after a power cut: their bytes are on the disk before the name that makes them count is.
import { closeSync, fsyncSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Waits until a file's bytes, or a folder's list of names, are on the disk. */
export function sync(path: string) {
  const fd = openSync(path, "r");
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
/** Writes the files of a new folder (names relative to it) and returns when all of them are on the disk. Written first and
 *  synced after: most of the bytes are then already on their way, so that an edition of some hundred files takes little longer. */
export function writeFolder(dir: string, files: Iterable<[string, Uint8Array]>) {
  const written: string[] = [], folders = new Set([dir]);
  mkdirSync(dir, { recursive: true });
  for (const [name, bytes] of files) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    for (let d = dirname(path); d !== dir && !folders.has(d); d = dirname(d)) folders.add(d);
    writeFileSync(path, bytes); written.push(path);
  }
  for (const path of written) sync(path);
  for (const path of folders) sync(path);
}
