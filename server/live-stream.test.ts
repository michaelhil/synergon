// The compressed live channel: one event is compressed once for all viewers, arrives whole and at once, and the pieces make
// one valid gzip file whatever each viewer was sent before.
import { describe, expect, test } from "bun:test";
import { constants, createGunzip, gunzipSync } from "node:zlib";
import { LiveEncoder, LiveEvent } from "./live-stream.ts";

const scene = (n: number, length = 900) => new LiveEvent("id: " + n + "\nevent: snapshot\ndata: " + JSON.stringify({ version: n, x: n / 1000, parts: Array.from({ length }, (_, k) => "part-" + (k * 7919 % 1000)) }) + "\n\n", true);
const text = (...events: LiveEvent[]) => events.map(e => e.bytes.toString()).join("");
/** What a browser has after each chunk: everything up to the last flush. */
async function arriving(chunks: Uint8Array[]) {
  const gz = createGunzip({ finishFlush: constants.Z_SYNC_FLUSH }), out: string[] = []; let got = "";
  gz.on("data", (d: Buffer) => { got += d; });
  for (const c of chunks) { await new Promise<void>(next => gz.write(c, () => next())); await Bun.sleep(1); out.push(got); }
  gz.destroy();
  return out;
}

describe("the live channel's bytes", () => {
  test("every event is whole in the browser as soon as its piece arrives, and the ended stream is a valid gzip file", async () => {
    const out = new LiveEncoder(true), events = Array.from({ length: 12 }, (_, n) => scene(n)), chunks = events.map(e => out.write(e));
    expect(await arriving(chunks)).toEqual(events.map((_, n) => text(...events.slice(0, n + 1))));
    expect(gunzipSync(Buffer.concat([...chunks, out.end()!])).toString()).toBe(text(...events));
  });
  test("a change costs a hundredth of the scene: the event before is the dictionary", () => {
    const out = new LiveEncoder(true), a = scene(1), b = scene(2);
    const first = out.write(a).byteLength, change = out.write(b).byteLength;
    expect(b.bytes.length).toBeGreaterThan(8000);
    expect(first).toBeLessThan(b.bytes.length / 3);
    expect(change).toBeLessThan(200);
  });
  test("viewers that came at different times, with heartbeats between, each decode their own events; the piece is made once", () => {
    const heart = new LiveEvent(": heartbeat\n\n"), viewers = [0, 1, 2].map(() => ({ out: new LiveEncoder(true), got: [] as LiveEvent[], chunks: [] as Uint8Array[] }));
    const put = (v: (typeof viewers)[number], ...events: LiveEvent[]) => { v.chunks.push(v.out.write(...events)); v.got.push(...events); };
    const events = Array.from({ length: 6 }, (_, n) => scene(n)), hello = (n: number) => new LiveEvent("event: viewer\ndata: " + n + "\n\n");
    events.forEach((e, n) => {
      viewers.forEach((v, k) => { if (n === k) put(v, hello(k), e); else if (n > k) put(v, e); });
      if (n === 3) put(viewers[1]!, heart);
    });
    for (const v of viewers) expect(gunzipSync(Buffer.concat([...v.chunks, v.out.end()!])).toString()).toBe(text(...v.got));
    // the very same bytes, not a copy for each, go to viewers whose last event was the same one (compressed or plain)
    const next = scene(6), [a, b, c] = viewers.map(v => v.out.write(next));
    expect(a!.buffer === b!.buffer && b!.buffer === c!.buffer && a!.byteOffset === c!.byteOffset).toBe(true);
    expect(new LiveEncoder(false).write(next).buffer).toBe(new LiveEncoder(false).write(next).buffer);
  });
  test("a scene larger than deflate's window still decodes", () => {
    const out = new LiveEncoder(true), big = [scene(1, 9000), scene(2, 9000), scene(3, 9000)];
    expect(big[0]!.bytes.length).toBeGreaterThan(80_000);
    expect(gunzipSync(Buffer.concat([...big.map(e => out.write(e)), out.end()!])).toString()).toBe(text(...big));
  });
  test("a client that does not take gzip gets the plain text", () => {
    const out = new LiveEncoder(false), e = scene(1);
    expect(Buffer.from(out.write(e, e)).toString()).toBe(text(e, e));
    expect(out.end()).toBeNull();
  });
});
