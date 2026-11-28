// Compressed answers from the server itself: the web server in front (Caddy) compresses only the static files it
// serves, never the answers it passes on from /api/, so the library's models, shape files and descriptions and the
// catalogue reached browsers uncompressed. zstd where the browser takes it (and this Bun has it), else gzip; an
// answer that would shrink by less than an eighth is sent as it is (the operator's textures are compressed already).

/** The encoding to answer a request with, from its Accept-Encoding (q=0 refuses), or null. */
export function chooseEncoding(accept: string | null): "zstd" | "gzip" | null {
  const offered = new Map<string, number>();
  for (const part of (accept ?? "").toLowerCase().split(",")) {
    const [name, ...params] = part.trim().split(";");
    if (!name) continue;
    const q = params.map(p => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean);
    offered.set(name.trim(), q === undefined ? 1 : Number(q));
  }
  const takes = (n: string) => (offered.get(n) ?? offered.get("*") ?? 0) > 0;
  if (takes("zstd") && typeof Bun.zstdCompressSync === "function") return "zstd";
  if (takes("gzip")) return "gzip";
  return null;
}

const worthIt = (raw: number, packed: number) => packed <= raw * 7 / 8;
export function compress(bytes: Uint8Array<ArrayBuffer>, encoding: "zstd" | "gzip"): Uint8Array<ArrayBuffer> {
  return (encoding === "zstd" ? Bun.zstdCompressSync(bytes, { level: 9 }) : Bun.gzipSync(bytes, { level: 6 })) as Uint8Array<ArrayBuffer>;
}

/** Immutable files, compressed once per file and encoding and kept (null: not worth it, send the file as it is). */
export function fileCache() {
  const kept = new Map<string, Uint8Array<ArrayBuffer> | null>();
  return async function encoded(path: string, encoding: "zstd" | "gzip"): Promise<Uint8Array<ArrayBuffer> | null> {
    const key = encoding + "\0" + path;
    if (kept.has(key)) return kept.get(key)!;
    const raw = new Uint8Array(await Bun.file(path).arrayBuffer()), packed = compress(raw, encoding);
    const result = worthIt(raw.byteLength, packed.byteLength) ? packed : null;
    kept.set(key, result);
    return result;
  };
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
