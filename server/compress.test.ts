// The library's compressed-file cache: bounded in bytes, one entry for the same content in any number of editions.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { chooseEncoding, fileCache, takes } from "./compress.ts";

const dir = mkdtempSync(join(tmpdir(), "synergon-compress-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const words = (seed: number, bytes: number) => { let s = ""; for (let k = seed; s.length < bytes; k++) s += (k * 48271 % 2147483647).toString(36) + " the same words again and again "; return s; };
const file = (name: string, text: string) => { const path = join(dir, name); writeFileSync(path, text); return path; };

describe("the library's compressed files", () => {
  test("opening many editions again and again stays under the limit, and the answers stay right", async () => {
    const limit = 400_000, cache = fileCache(limit); let most = 0, asked = 0;
    for (let round = 0; round < 3; round++) for (let edition = 0; edition < 40; edition++) {
      const text = words(edition * 1000, 60_000), path = file("e" + edition, text);
      for (const encoding of ["zstd", "gzip"] as const) {
        const packed = await cache(path, encoding, "content-" + edition);
        expect((encoding === "zstd" ? Buffer.from(Bun.zstdDecompressSync(packed!)) : gunzipSync(packed!)).toString()).toBe(text);
        asked += packed!.byteLength; most = Math.max(most, cache.held().bytes);
      }
    }
    expect(asked).toBeGreaterThan(limit * 3);
    expect(most).toBeLessThanOrEqual(limit);
    expect(cache.held().files).toBeGreaterThan(5);
  });
  test("the same content under many addresses is compressed and kept once", async () => {
    const cache = fileCache(), text = words(7, 50_000), paths = Array.from({ length: 18 }, (_, k) => file("same" + k, text));
    const packed = await Promise.all(paths.map(p => cache(p, "gzip", "one-hash")));
    expect(new Set(packed).size).toBe(1);
    expect(cache.held().files).toBe(1);
  });
  test("a file that would hardly shrink is sent as it is, and remembered as that", async () => {
    const cache = fileCache(), path = join(dir, "noise");
    writeFileSync(path, crypto.getRandomValues(new Uint8Array(20_000)));
    expect(await cache(path, "zstd", "noise")).toBeNull();
    expect(cache.held()).toEqual({ bytes: 200, files: 1 });
  });
  test("a missing file is an error each time, never a remembered one", async () => {
    const cache = fileCache(), path = join(dir, "late");
    expect(cache(path, "gzip", "late")).rejects.toThrow();
    await Bun.sleep(5);
    writeFileSync(path, words(1, 30_000));
    expect((await cache(path, "gzip", "late"))!.byteLength).toBeGreaterThan(100);
  });
  test("what a request takes", () => {
    expect([chooseEncoding("gzip, deflate, br, zstd"), chooseEncoding("gzip, deflate"), chooseEncoding(null), chooseEncoding("zstd;q=0, gzip")]).toEqual(["zstd", "gzip", null, "gzip"]);
    expect([takes("gzip, zstd")("gzip"), takes("*")("gzip"), takes("gzip;q=0, *")("gzip"), takes("")("gzip")]).toEqual([true, true, false, false]);
  });
});
