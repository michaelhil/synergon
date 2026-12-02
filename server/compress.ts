// Compressed answers from the server itself: the web server in front (Caddy) compresses only the static files it
// serves, never the answers it passes on from /api/, so the library's models, shape files and descriptions and the
// catalogue reached browsers uncompressed. zstd where the browser takes it (and this Bun has it), else gzip; an
// answer that would shrink by less than an eighth is sent as it is (the operator's textures are compressed already).
import { gzip } from "node:zlib";
import { promisify } from "node:util";
const gzipped = promisify(gzip) as (bytes: Uint8Array, options: { level: number }) => Promise<Uint8Array>;

/** Whether a request takes an encoding, from its Accept-Encoding (q=0 refuses). */
export function takes(accept: string | null): (encoding: string) => boolean {
  const offered = new Map<string, number>();
  for (const part of (accept ?? "").toLowerCase().split(",")) {
    const [name, ...params] = part.trim().split(";");
    if (!name) continue;
    const q = params.map(p => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean);
    offered.set(name.trim(), q === undefined ? 1 : Number(q));
  }
  return n => (offered.get(n) ?? offered.get("*") ?? 0) > 0;
}
/** The encoding to answer a request with, or null. */
export function chooseEncoding(accept: string | null): "zstd" | "gzip" | null {
  const ok = takes(accept);
  if (ok("zstd") && typeof Bun.zstdCompressSync === "function") return "zstd";
  if (ok("gzip")) return "gzip";
  return null;
}

const worthIt = (raw: number, packed: number) => packed <= raw * 7 / 8;
export function compress(bytes: Uint8Array<ArrayBuffer>, encoding: "zstd" | "gzip"): Uint8Array<ArrayBuffer> {
  return (encoding === "zstd" ? Bun.zstdCompressSync(bytes, { level: 9 }) : Bun.gzipSync(bytes, { level: 6 })) as Uint8Array<ArrayBuffer>;
}

/** Immutable files, compressed once per content and encoding, the most recently used kept up to `maxBytes` in all
 *  (null: not worth it, send the file as it is). Keyed by the content's hash, not by the address: an edition that was
 *  rebuilt with a changed manifest repeats almost all its files, and the cache that was keyed by path and never emptied
 *  grew from 204 to 490 MB of server memory with six rig editions and plain GETs (data review S5, 2026-12-02). 48 MB
 *  hold both encodings of everything a release serves (18.7 + 18.9 MB on 2026-12-02), so that a page's load compresses nothing
 *  twice. Compressed beside the event loop, one file after another (four at once kept about 40 MB more in the compressor's
 *  threads), with zstd at level 3: 2 % larger than level 9, in a quarter of the time (the largest file 12 ms). */
export function fileCache(maxBytes = 48 * 1024 * 1024) {
  type Packed = Uint8Array<ArrayBuffer> | null;
  const kept = new Map<string, Packed>(), making = new Map<string, Promise<Packed>>(), waiting: (() => void)[] = [];
  let bytes = 0, running = 0;
  const weight = (p: Packed) => (p?.byteLength ?? 0) + 200;   // an entry's own cost, so that "not worth it" is bounded too
  async function make(path: string, encoding: "zstd" | "gzip"): Promise<Packed> {
    while (running) await new Promise<void>(go => waiting.push(go));
    running++;
    try {
      const raw = new Uint8Array(await Bun.file(path).arrayBuffer());
      const packed = (encoding === "zstd" ? await Bun.zstdCompress(raw, { level: 3 }) : await gzipped(raw, { level: 6 })) as Uint8Array<ArrayBuffer>;
      // a copy of exactly its length: the compressor's buffer may be a larger one
      return worthIt(raw.byteLength, packed.byteLength) ? new Uint8Array(packed) : null;
    } finally { running--; waiting.shift()?.(); }
  }
  async function encoded(path: string, encoding: "zstd" | "gzip", content = path): Promise<Packed> {
    const key = encoding + "\0" + content, have = kept.get(key);
    if (have !== undefined) { kept.delete(key); kept.set(key, have); return have; }   // last used last
    let made = making.get(key);
    if (!made) {
      making.set(key, made = make(path, encoding));
      made.then(packed => {
        if (weight(packed) > maxBytes / 2) return;
        kept.set(key, packed); bytes += weight(packed);
        for (const [old, p] of kept) { if (bytes <= maxBytes) break; kept.delete(old); bytes -= weight(p); }
      }, () => {}).finally(() => making.delete(key));
    }
    return made;
  }
  return Object.assign(encoded, { held: () => ({ bytes, files: kept.size }) });
}

/** A JSON (or other text) answer compressed when the request allows it and it is large enough to gain. */
export async function compressAnswer(request: Request, response: Response, minimum = 1024): Promise<Response> {
  const type = response.headers.get("content-type") ?? "";
  if (request.method !== "GET" || !response.body || response.headers.has("content-encoding") || !/^(application\/json|text\/(?!event-stream))/.test(type)) return response;
  const encoding = chooseEncoding(request.headers.get("accept-encoding"));
  if (!encoding) return response;
  const raw = new Uint8Array(await response.arrayBuffer());
  const headers = new Headers(response.headers);
  headers.append("vary", "Accept-Encoding");
  if (raw.byteLength < minimum) return new Response(raw, { status: response.status, headers });
  const packed = compress(raw, encoding);
  if (!worthIt(raw.byteLength, packed.byteLength)) return new Response(raw, { status: response.status, headers });
  headers.set("content-encoding", encoding); headers.set("content-length", String(packed.byteLength));
  return new Response(packed, { status: response.status, headers });
}
