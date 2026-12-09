// Only descriptors shipped by dist can admit an edition to this archive. Each published
// public pin survives release pruning; private project packages never enter this directory.
// A damaged or newer edition or receipt is left out and counted (/api/health), it never stops the server: one flipped byte
// in an edition nobody used did (data review S6, 2026-12-02). An edition this release ships is put right from the release.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RoomRelease } from "../shared/room.ts";
import { sync, writeFolder } from "./durable.ts";
import { createRoomLibrary, loadInstalledRoomLibrary, readInstalledRelease, servedAt, type Roles } from "./room-installed.ts";
import { openEditions, releasesFolder } from "./room-releases.ts";
import type { Release } from "../shared/components/src/index.ts";

type Pin = Pick<RoomRelease, "id" | "digest">;
const pinFile = (id: string) => createHash("sha256").update(id).digest("hex") + ".json";
/** The editions of a release, inside the folder the web server never hands out: a file has the one address the server gives it. */
export const releaseLibrary = (release: string) => join(release, "server", "library");
/** A library file as it is served: where it is, and the hash of its content (the same file in another edition has the same). */
export interface LibraryFile { path: string; content: string }

export function openPublicRoomLibrary(release: string, data: string) {
  const shipped: Pin[] = JSON.parse(readFileSync(join(release, "server", "room-catalog.json"), "utf8"));
  // what each asset is, its roles and what this server reads of it beside them: written beside the catalogue by
  // tools/room-dist.ts; an edition of an asset missing from it is not opened
  const roles: Roles = JSON.parse(readFileSync(join(release, "server", "room-roles.json"), "utf8"));
  const archive = join(data, "public-library-v1"), receipts = join(archive, "pins");
  const skipped = { editions: 0, receipts: 0 }; let repaired = 0;
  const skip = (kind: keyof typeof skipped, what: string, e: unknown) => {
    skipped[kind]++; console.error(JSON.stringify({ skipped: kind, what, why: String(e instanceof Error ? e.message : e).slice(0, 300) }));
  };
  mkdirSync(receipts, { recursive: true, mode: 0o700 });
  // What a stopped install or deletion left behind. Nothing else writes here: the data folder has one server (data-lock.ts).
  for (const name of readdirSync(archive)) if (name.startsWith(".install-") || name.startsWith(".gone-")) rmSync(join(archive, name), { recursive: true, force: true });
  // A fault in the release's own files still stops its first start, on purpose: the deploy then goes back to the release before.
  const install = (pin: Pin) => {
    if (!/^[0-9a-f]{64}$/.test(pin.digest) || !pin.id.endsWith("#" + pin.digest)) throw new Error("Malformed public pin");
    const folder = join(archive, pin.digest), receipt = join(receipts, pinFile(pin.id));
    if (existsSync(receipt) && existsSync(folder)) return;
    const verified = loadInstalledRoomLibrary([pin], releaseLibrary(release), { roles });
    if (!verified.catalog.transfer?.describe(pin.id).redistributable) throw new Error("Restricted public edition " + pin.id);
    const stage = mkdtempSync(join(archive, ".install-"));
    try {
      const staged = join(stage, "files");
      // Every byte is on the disk before the folder gets its name: a power cut leaves the whole edition or none of it.
      if (!existsSync(folder)) {
        writeFolder(staged, readInstalledRelease(pin, releaseLibrary(release)));
        renameSync(staged, folder);
      }
      sync(archive);
      const stagedReceipt = join(stage, "pin.json");
      writeFileSync(stagedReceipt, JSON.stringify(pin)); sync(stagedReceipt);
      renameSync(stagedReceipt, receipt); sync(receipts);
    } finally { rmSync(stage, { recursive: true, force: true }); }
  };
  for (const pin of shipped) install(pin);
  // New rooms pick from the current release first. Older rooms continue to resolve by exact pin.
  const pins = new Map(shipped.map(p => [p.id, p]));
  for (const name of readdirSync(receipts)) {
    if (!/^[0-9a-f]{64}\.json$/.test(name)) continue;
    try {
      const pin: Pin = JSON.parse(readFileSync(join(receipts, name), "utf8"));
      if (typeof pin?.id !== "string" || typeof pin.digest !== "string" || pinFile(pin.id) !== name) throw new Error("Invalid public edition receipt");
      pins.set(pin.id, pin);
    } catch (e) {
      // an edition this release ships: its receipt is written again, or a later release without that edition would lose it
      const pin = shipped.find(p => pinFile(p.id) === name);
      if (!pin) { skip("receipts", name, e); continue; }
      rmSync(join(receipts, name), { force: true }); install(pin); repaired++;
    }
  }
  const { catalog, install: add, remove } = createRoomLibrary({ roles, retainPayload: false, at: "/api/library/" });
  const own = new Set(shipped.map(p => p.id));
  for (const pin of pins.values()) {
    try { add(pin.id, readInstalledRelease(pin, archive)); }
    catch (e) {
      const folder = join(archive, pin.digest), aside = folder + ".damaged";
      if (own.has(pin.id)) try {
        rmSync(aside, { recursive: true, force: true }); renameSync(folder, aside);
        install(pin); add(pin.id, readInstalledRelease(pin, archive));
        rmSync(aside, { recursive: true, force: true });
        repaired++; console.error(JSON.stringify({ repaired: pin.id, why: String(e instanceof Error ? e.message : e).slice(0, 300) }));
        continue;
      } catch { if (!existsSync(folder) && existsSync(aside)) renameSync(aside, folder); /* not even the release's own copy: left out */ }
      skip("editions", pin.id, e);
    }
  }
  for (const item of catalog.releases) if (!own.has(item.id)) item.retained = true;
  catalog.shipped = own;
  // the release of each shipped edition (component library step 4), written by tools/room-dist.ts; a release folder from before
  // releases has none, and its scenes are then read by their builds' pins alone
  const frozen = join(release, "server", "room-releases.json");
  let editions: ReturnType<typeof openEditions> | undefined;
  if (existsSync(frozen)) {
    const records: Release[] = JSON.parse(readFileSync(frozen, "utf8"));
    for (const r of records) if (!r?.keys?.some(k => own.has(k))) throw new Error("The release of " + r?.id + " names no edition this release ships");
    catalog.editions = editions = openEditions(releasesFolder(archive), records);
  }
  const files = new Map<string, LibraryFile>();
  const serve = (item: RoomRelease, remove = false) => {
    const folder = join(archive, item.digest), inventory = JSON.parse(readFileSync(join(folder, "inventory.json"), "utf8")) as { path: string; sha256: string }[];
    for (const f of [{ path: "inventory.json", sha256: item.digest }, ...inventory])
      if (remove) files.delete(servedAt(item, f.path)); else files.set(servedAt(item, f.path), { path: join(folder, f.path), content: f.sha256 });
  };
  for (const item of catalog.releases) serve(item);
  catalog.archive = {
    folder: archive,
    old: () => readdirSync(archive).filter(d => /^[0-9a-f]{64}$/.test(d) && !shipped.some(p => p.digest === d)),
    discard(digest) {
      if (shipped.some(p => p.digest === digest)) throw new Error("A shipped edition is never discarded");
      const item = catalog.releases.find(r => r.digest === digest), gone = join(archive, ".gone-" + digest);
      if (item) { serve(item, true); remove(digest); for (const other of catalog.releases) if (other.peopleUrl === item.peopleUrl && other.peopleUrl) serve(other); }
      // the receipt first: a start after a kill in between finds a folder nobody asks for, not a receipt without its folder
      for (const name of readdirSync(receipts)) if (readFileSync(join(receipts, name), "utf8").includes(digest)) rmSync(join(receipts, name), { force: true });
      renameSync(join(archive, digest), gone); rmSync(gone, { recursive: true, force: true });
    },
  };
  return { catalog, files, health: () => ({ editions: catalog.releases.length, kept: catalog.releases.filter(r => r.retained).length, skipped, repaired, ...(editions ? { releases: editions.health() } : {}) }) };
}
