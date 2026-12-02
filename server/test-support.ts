// Shared by the server tests.
export type Ev = { event: string; id?: string; data: any };
/** A live-channel reader: parses the server-sent events of one scene's live stream (`url` is its .../live address). */
export class LiveReader {
  events: Ev[] = []; status = 0; ended = false; error: any = null;
  private ctl = new AbortController();
  ready: Promise<void>;
  constructor(public url: string, headers: Record<string, string> = {}) {
    let opened!: () => void;
    this.ready = new Promise((r) => (opened = r));
    (async () => {
      try {
        const res = await fetch(url, { headers, signal: this.ctl.signal });
        this.status = res.status;
        if (!res.ok) { this.error = await res.json(); opened(); this.ended = true; return; }
        const reader = res.body!.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          for (let i = buf.indexOf("\n\n"); i >= 0; i = buf.indexOf("\n\n")) { this.block(buf.slice(0, i)); buf = buf.slice(i + 2); opened(); }
        }
      } catch { /* aborted or dropped */ }
      this.ended = true; opened();
    })();
  }
  private block(b: string) {
    let event = "message", id: string | undefined;
    const data: string[] = [];
    for (const line of b.split("\n")) {
      if (line.startsWith(":")) continue;
      const k = line.slice(0, line.indexOf(":")), v = line.slice(line.indexOf(":") + 1).replace(/^ /, "");
      if (k === "event") event = v; else if (k === "id") id = v; else if (k === "data") data.push(v);
    }
    if (!data.length) return;
    this.events.push({ event, id, data: JSON.parse(data.join("\n")) });
  }
  of = (event: string) => this.events.filter((e) => e.event === event);
  async waitFor(pred: (e: Ev) => boolean, ms = 3000): Promise<Ev> {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await Bun.sleep(10)) { const e = this.events.find(pred); if (e) return e; }
    throw new Error(`timed out; events so far: ${JSON.stringify(this.events.map((e) => e.event))}`);
  }
  async waitEnded(ms = 3000) { for (const t0 = Date.now(); Date.now() - t0 < ms && !this.ended; await Bun.sleep(10)); return this.ended; }
  close() { this.ctl.abort(); }
}
