// The seated operator's files, asked for as soon as the scene names its operator, all at once. Without this the person
// package loads one file after another (its description, then its model, then the shape files, the poses and the
// garment textures, each waiting for the one before), after the station's own model has loaded. The answers fill the
// browser's cache (library files are immutable), where the loaders of room-person-renderer.ts find them.
import type { RoomPerson, RoomRelease } from "../../shared/room.ts";

/** The person package for an operator seated at a station: next to the station's model in its library edition. */
export function personPackageUrl(station: RoomRelease, person: RoomPerson, page = location.href): string {
  const state = person.state, name = (state.style === "clay" ? "clay" : "operator") + (state.sex === "female" ? "-f" : "-m");
  return new URL("manikin/" + name + "/" + name + ".avatar.json", new URL(station.modelUrl, page)).href;
}

/** The KTX2 transcoder's address (the operator's textures are KTX2). */
export const TRANSCODER = "/libs/basis/";

const asked = new Set<string>();
const get = (url: string, read = true) => {
  if (asked.has(url)) return null;
  asked.add(url);
  const answer = fetch(url);
  // read to the end, so the cache keeps the whole file; failures are left to the loaders, which report them
  if (read) void answer.then(r => r.arrayBuffer()).catch(() => {});
  return answer;
};
const files = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") { if (/\.(ktx2|png|glb|bin)$/i.test(value)) out.push(value); }
  else if (value && typeof value === "object") for (const v of Object.values(value)) files(v, out);
  return out;
};

/** What a seated or standing dressed person in its default garments loads of its package, by name: first what its first
 *  picture needs, then the top parts of its textures (`later`). `m`: the package's description. */
export function personFiles(m: Record<string, any>, tone?: string): { first: string[]; later: string[] } {
  const wanted: string[] = [m.glb, m.posesFile, ...[m.shape?.bake ?? []].flat().map((b: { file?: string }) => b?.file)];
  wanted.push(...files(m.materials), ...(m.progressive?.images ?? []));
  for (const slot of m.wardrobe?.slots ?? []) {
    const garment = (slot.garments ?? []).find((g: { id: string }) => g.id === slot.default);
    if (garment?.bodyMask) wanted.push(garment.bodyMask);
  }
  const chosen = (m.tones?.list ?? []).find((t: { id: string }) => t.id === (tone || m.tones?.default));
  if (chosen) wanted.push(...files(chosen.textures));
  const tops: Record<string, string> = m.progressive?.top ?? {}, first = [...new Set(wanted.filter(f => typeof f === "string" && f))];
  return { first, later: first.flatMap(f => tops[f] ? [tops[f]!] : []) };
}

/** Ask for the package's description, then for the files a seated, dressed operator in its default garments uses. A package
 *  whose textures come in two parts (manifest `progressive`, asset contract 14.6) has its first parts asked for with the rest
 *  and its top parts only once all of those have arrived, so the operator's first picture does not share the line with them. */
export function prefetchPerson(url: string, tone?: string) {
  const description = get(url, false);
  if (!description) return;
  const first: Promise<unknown>[] = [];
  for (const f of ["basis_transcoder.js", "basis_transcoder.wasm"]) { const r = get(new URL(TRANSCODER + f, location.href).href, false); if (r) first.push(r.then(x => x.arrayBuffer())); }
  void description.then(r => r.ok ? r.json() : null).then((m: Record<string, any> | null) => {
    if (!m) return;
    const at = (path: string) => new URL(path, url).href;
    const wanted = personFiles(m, tone);
    for (const f of wanted.first) { const r = get(at(f), false); if (r) first.push(r.then(x => x.arrayBuffer())); }
    void Promise.allSettled(first).then(() => { for (const f of wanted.later) get(at(f)); });
  }).catch(() => {});
}
