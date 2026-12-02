// What the demo scene loads of the asset library, for the homepage to fetch while its visitor reads (viewer/src/home-prefetch.ts).
// Worked out from the demo as the server makes it and the packages of its people, when the release is built and when the local
// server starts, so that a new edition or a changed demo needs no list to be kept by hand. tools/room-home-check.ts compares it
// with what a real load asks for.
import { newRoom } from "../server/room-model.ts";
import type { RoomCatalog } from "../shared/room.ts";
import { personFiles, personPackageUrl, TRANSCODER } from "../viewer/src/room-person-prefetch.ts";

/** Addresses in the order to fetch them, smallest first: the models with what the people's first picture needs, then the top
 *  parts of the people's textures, which the scene page fetches itself once its first full picture stands (or as soon as a person
 *  is drawn large: viewer/src/room-people-detail.ts). `files`: the library's files by address. Empty when the library cannot furnish the demo. */
export function demoFiles(catalog: RoomCatalog, files: ReadonlyMap<string, Uint8Array>): string[] {
  let scene;
  try { scene = newRoom("demo-files", "Demo", catalog, "demo").scene; } catch { return []; }
  const first = new Set<string>(), later = new Set<string>(), byId = new Map(catalog.releases.map(r => [r.id, r]));
  for (const i of scene.instances) { const r = byId.get(i.release); if (r) { first.add(r.modelUrl); first.add(r.manifestUrl); } }
  for (const p of scene.people) {
    const release = byId.get(p.sit?.release ?? p.stand?.release ?? scene.instances.find(i => i.id === p.seat)?.release ?? "");
    if (!release) continue;
    const description = personPackageUrl(release, p, "http://demo/"), at = (f: string) => new URL(f, description).pathname, about = at("");
    const bytes = files.get(about); if (!bytes) continue;
    const wanted = personFiles(JSON.parse(new TextDecoder().decode(bytes)), p.state.tone);
    first.add(about); for (const f of wanted.first) first.add(at(f)); for (const f of wanted.later) later.add(at(f));
  }
  const bySize = (s: Set<string>) => [...s].filter(u => files.has(u)).sort((a, b) => files.get(a)!.byteLength - files.get(b)!.byteLength);
  return [TRANSCODER + "basis_transcoder.js", TRANSCODER + "basis_transcoder.wasm", ...bySize(first), ...bySize(later)];
}
