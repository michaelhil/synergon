// The live channel's bytes. Every change sends the whole scene (about 13 KB for the demo), so that a page that missed
// something is right again with the next event; compressed, with the event before as the dictionary, a change is some
// tens to hundreds of bytes (measured 2026-12-02 on real edits, tests in live-stream.test.ts).
//
// gzip, and not zstd: every browser's EventSource takes it (zstd is missing in older ones), and a deflate stream can be
// put together from pieces. That is what makes it cheap on the server: each event is compressed ONCE, whatever the number
// of viewers, as a byte-aligned piece that ends with a sync flush (the browser gets the event at once), and the same piece
// goes to every viewer whose last event was the same one. A compressor per viewer would cost about 0.1 ms per event and
// viewer (150 viewers and 50 edits a second, the load of host check H14, are 75 % of the host's one core) and 0.3 MB
// (gzip) to several MB (zstd) of memory each, against 512 MB for the whole service.
import { constants, crc32, deflateRawSync } from "node:zlib";

const WINDOW = 32 * 1024;   // deflate looks back at most this far
const piece = (bytes: Uint8Array, dictionary?: Uint8Array) => deflateRawSync(bytes, { level: 6, finishFlush: constants.Z_SYNC_FLUSH, ...(dictionary ? { dictionary } : {}) });

/** One server-sent event (its text with the empty line) and its compressed pieces, made when first needed. */
export class LiveEvent {
  readonly bytes: Buffer;
  private alone?: Buffer;
  // Weak: a piece is kept only while the event before it still is (else every event would hold all earlier ones).
  private after = new WeakMap<LiveEvent, Buffer>();
  /** `shared`: the same event goes to every viewer, so it is worth being the next one's dictionary. */
  constructor(text: string, readonly shared = false) { this.bytes = Buffer.from(text); }
  /** The compressed piece for a stream whose last event was `before`. */
  piece(before: LiveEvent | null): Buffer {
    if (!before?.shared) return this.alone ??= piece(this.bytes);
    let made = this.after.get(before);
    if (!made) this.after.set(before, made = piece(this.bytes, before.bytes.subarray(Math.max(0, before.bytes.length - WINDOW))));
    return made;
  }
}

/** What one stream sends: events as they are, or as one gzip file that is flushed after every event. */
export class LiveEncoder {
  private before: LiveEvent | null = null;
  private crc = 0;
  private size = 0;
  private started = false;
  constructor(readonly gzip: boolean) {}
  write(...events: LiveEvent[]): Uint8Array<ArrayBuffer> {
    const out: Uint8Array[] = [];
    if (this.gzip && !this.started) out.push(Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]));
    this.started = true;
    for (const e of events) {
      if (!this.gzip) { out.push(e.bytes); continue; }
      out.push(e.piece(this.before));
      this.before = e; this.crc = crc32(e.bytes, this.crc); this.size += e.bytes.length;
    }
    // one piece is handed on as it is: the same bytes wait in every slow viewer's queue, not a copy for each (150 streams that
    // do not read held 34 MB more with copies, host check H14 on 2026-12-02)
    return (out.length === 1 ? out[0]! : Buffer.concat(out)) as Uint8Array<ArrayBuffer>;
  }
  /** The end of the gzip file (an empty last block, checksum, length): the client sees an end, not a broken transfer. */
  end(): Uint8Array<ArrayBuffer> | null {
    if (!this.gzip || !this.started) return null;
    const tail = Buffer.alloc(10);
    tail[0] = 3; tail.writeUInt32LE(this.crc >>> 0, 2); tail.writeUInt32LE(this.size >>> 0, 6);
    return tail;
  }
}
