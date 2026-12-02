// The homepage fetches what "Open demo" will load while its visitor reads: on a line of 20 Mbit/s most of the wait for the demo
// is its download (measured 2026-12-02: ready 2.9 s after the click instead of 8.3 s). Only library files, which never change
// under their address, so the browser's cache answers the scene page; tools/demo-files.ts lists them, smallest first, each once:
// never more than one load of the demo, and once per browser and release.
//   start    two seconds after the page has loaded, a few at a time at low priority; more at a time once the visitor points at
//            "Open demo" or reaches it with the keyboard
//   never    when the browser asks to save data, on a touch screen, on a slow line (as the browser says, or as the first files
//            show), or while the page is not in front
import { store, stored } from "./room-controls.ts";

const LIST = "/home/demo-files.json", DONE = "synergon.demoFiles";
/** When to start by itself, how many files at a time, and the slowest line worth it (bytes a millisecond: 2 Mbit/s), judged
 *  once this much has come. */
export const PREFETCH = { waitMs: 2000, calm: 2, eager: 6, slowest: 250, judgedAt: 400_000 };

export interface Line { saveData?: boolean; effectiveType?: string; downlink?: number }
/** Whether this browser may fetch ahead at all. */
export function mayPrefetch(line: Line | undefined, coarse: boolean, reducedData: boolean) {
  return !coarse && !reducedData && !line?.saveData && !/2g|3g/.test(line?.effectiveType ?? "") && (line?.downlink ?? 10) >= 2;
}
/** Fetch these in order, at most `width()` at a time, while `go()`; done when the list is empty. Too slow a line ends it. */
export function fetchAhead(list: string[], width: () => number, go: () => boolean, get: (url: string) => Promise<number>, now = () => performance.now()) {
  let next = 0, active = 0, bytes = 0, ended = false, t0 = 0, finish!: (all: boolean) => void;
  const done = new Promise<boolean>(r => finish = r), end = (all: boolean) => { if (!ended) { ended = true; finish(all); } };
  function more() {
    t0 ||= now();
    while (!ended && go() && active < width() && next < list.length) {
      active++;
      void get(list[next++]!).then(n => { active--; bytes += n; if (bytes > PREFETCH.judgedAt && bytes / (now() - t0) < PREFETCH.slowest) end(false); more(); }, () => end(false));
    }
    if (!active && next >= list.length) end(true);
  }
  return { more, stop: () => end(false), done };
}

/** Wire it to the "Open demo" link. */
export function prefetchDemo(link: HTMLElement) {
  const line = (navigator as { connection?: Line }).connection, media = (q: string) => matchMedia(q).matches;
  if (!mayPrefetch(line, media("(pointer: coarse)"), media("(prefers-reduced-data: reduce)"))) return;
  let eager = false, job: ReturnType<typeof fetchAhead> | undefined, asked = false;
  async function start() {
    if (asked) { job?.more(); return; }
    asked = true;
    const list = await (await fetch(LIST, { cache: "no-cache" })).json() as string[], mark = list.length + " " + list.at(-1);
    if (!list.length || stored(DONE) === mark) return;
    job = fetchAhead(list, () => eager ? PREFETCH.eager : PREFETCH.calm, () => !document.hidden,
      async url => { const r = await fetch(url, { priority: "low" } as RequestInit); if (!r.ok) throw new Error(url); return (await r.arrayBuffer()).byteLength; });
    job.more();
    if (await job.done) store(DONE, mark);
  }
  const begin = () => void start().catch(() => {});      // the scene page fetches what is missing
  const hurry = () => { eager = true; begin(); };
  for (const event of ["pointerenter", "focus"]) link.addEventListener(event, hurry);
  // the click opens the demo: no new file is begun, the scene page asks in its own order
  link.addEventListener("click", () => job?.stop());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) job?.more(); });
  const idle = () => setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(begin, { timeout: 3000 }) : begin()), PREFETCH.waitMs);
  if (document.readyState === "complete") idle(); else addEventListener("load", idle, { once: true });
}
