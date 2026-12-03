// Helpers that are there while something needs them and a while longer. The decoders of the people's files (family.ts) were
// started with the first person and kept for the life of the page: eight workers, each with the memory of its WebAssembly
// program, 55 MB in a phone-sized WebKit with the demo open (measured 2026-12-03), although a scene needs them for the few
// seconds its people load and then only when somebody is added, drawn close for the first time or given another skin tone.

/** `start` before the first use, `stop` once nothing has used them for `keepMs`; the next use starts them again. With a
 *  `keepMs` that is not finite they stay for good, as they did. */
export class OnNeed {
  private users = 0;
  private up = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** How often they were started (checks). */
  starts = 0;
  constructor(private readonly o: { start(): void; stop(): void; keepMs: number }) {}
  /** They are up now. */
  get running() { return this.up; }
  /** They are up while `work` runs, and `keepMs` after the last such work has settled. */
  async use<T>(work: () => Promise<T> | T): Promise<T> {
    this.users++; clearTimeout(this.timer); this.timer = undefined;
    if (!this.up) { this.up = true; this.starts++; this.o.start(); }
    try { return await work(); }
    finally {
      if (!--this.users && Number.isFinite(this.o.keepMs)) this.timer = setTimeout(() => { this.timer = undefined; if (this.users || !this.up) return; this.up = false; this.o.stop(); }, this.o.keepMs);
    }
  }
}
