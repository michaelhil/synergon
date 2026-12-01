// The section "Viewing check (model only)" of the Assessment tab: one button runs the scene command assessment.check
// and shows the reply: the counts line, the findings by seat (worst first, far-inside ones folded into one line per
// seat), what was not assessed and the method. Selecting a finding opens its card: the server's lines for it, set as
// a hierarchy, and its figure (assess-figure.ts); the finding's geometry is drawn in the room (assess-room.ts: the zone
// from the target, the checked eyes, the picked eye's sight line and angle), where a mark of an eye can be chosen too.
// With a result and no finding open the room shows the checked eyes of every seat.
//
// The sentences are the server's: each is a line of the reply's `text` (or a field of it), shown as given. This page
// adds only short fixed phrases of its own (the stale notice, "N far inside their limits", the buttons, two sentences
// for a reply it cannot read). Names written by people come from `labels` and go in with textContent. Nothing is
// shown as current once the scene has changed. A server that does not list assessment.check (an older release after
// a rollback) gets no section at all; a reply of another schema (a newer server under an old page) is not drawn.
import type { CheckReply, Finding } from "../../shared/assess/reply.ts";
import type { RoomScene } from "../../shared/room.ts";
import { figureMarks, renderMarks, wordMark } from "./assess-figure.ts";
import { sightLine, worstEye } from "./assess-geometry.ts";
import { planAssessment } from "./assess-plan.ts";
import { roomShapes, type AssessShown } from "./assess-room.ts";
import { h, link } from "./dom.ts";
import { floatingCard, placeFloatingCard } from "./room-component-card.ts";
import { action, icon, iconAction, section } from "./room-controls.ts";
import type { RoomMeasurement } from "./room-view.ts";

/** What is selected in the viewing check: one finding and one of its eyes, with everything a drawing of it needs. */
export interface FindingSelection {
  reply: CheckReply; finding: Finding;
  /** the finding's index in `reply.findings`, and the picked eye's in `finding.values` */
  index: number; eye: number;
  /** the picked eye's sight line as the room's measurement: from the eye to the target point, labelled with the value */
  measurement: RoomMeasurement;
}
export interface ViewingOptions {
  /** the scene's API address (…/api/scenes/<id>) and the address of the command list (…/api/commands) */
  apiRoot: string; commandsUrl: string;
  getScene: () => RoomScene;
  /** Called whenever the selection changes: a finding opened, another eye picked, and null when nothing is selected
   *  any more (the card closed, the tab left, the scene changed). The only way the selection leaves this section.
   *  `shown` is what the room draws of the check with it: the finding's geometry, with none selected the checked eyes
   *  of the current result, and null when there is no current result to show (none yet, the scene changed, the tab left). */
  select: (selection: FindingSelection | null, shown: AssessShown | null) => void;
  /** where a finding's card floats: the drawing. On a narrow screen the card opens in the panel. */
  stage: HTMLElement;
  /** whether this server knows the command: the panel shows its own heading for the older screening only then */
  available: (yes: boolean) => void;
}
const COMMAND = "assessment.check", SCHEMA = "synergon-check/1";
const NEWER = "Reload the page: the viewing check on the server is newer than this page.";
const UNREADABLE = "This finding cannot be shown: the reply is not of the form this page knows. Reload the page.";
const note = (text: string, cls = "rm-help") => h("p", cls, text);
/** A line of the reply as paragraphs: one per sentence that opens with a lead-in of its own ("Measured from: …"), the
 *  lead-in with its colon set in bold. Every character and its order are the server's; nothing is added or left out. */
function paragraphs(line: string): HTMLElement[] {
  const parts = line.split(/\. (?=(?:Preferred band met|Measured from:|Numbers from:|Rests on:|As "|Condition "))/);
  return parts.map((piece, n) => {
    const part = n < parts.length - 1 ? piece + "." : piece;
    const colon = part.indexOf(": "), lead = colon > 0 ? part.slice(0, colon) : "";
    if (lead && lead.length <= 60 && /^[A-Z]/.test(lead) && !/["“.]/.test(lead)) return h("p", "as-line", h("b", null, lead + ":"), " " + part.slice(colon + 2));
    return h("p", "as-line", part);
  });
}

export function createViewingCheck(o: ViewingOptions) {
  const node = h("div", "as-root"); node.hidden = true;
  const status = note(""), stale = h("div", "as-stale-note"), results = h("div", "as-results"), inline = h("div", "as-inline");
  status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite"); stale.hidden = true;
  const run = action("Run viewing check", () => void check(), "check", "rm-primary rm-wide");
  const intro = note("Seated viewers against their own screen and the placed displays, in the model as drawn. Draft checks; nothing verified on site.");
  const body = section("Viewing check (model only)", intro, run, status, stale, results, inline);
  body.classList.add("as-section");
  node.append(body);
  let reply: CheckReply | null = null, lines: string[] = [], known: boolean | null = null, busy = false, active = false, staleAt = -1;
  /** the open finding's card; `cover`: how much of the drawing it takes at its left or right edge (measured when it is
   *  opened and when it is made small or whole, not while it is dragged) */
  let open: { index: number; picked: number; card: HTMLElement; frame: HTMLElement | null; figure: HTMLElement; watch?: ResizeObserver; cover: AssessShown["cover"] } | null = null;
  /** the card is shown small (its heading and result only), so that the room has most of the drawing: kept from one
   *  finding to the next */
  let small = false;
  /** how many replies have come, and what the room was last told (see tell) */
  let replies = 0, told = "";

  // ---- is the command there? An older server (after a rollback) does not list it: no section, nothing else changes.
  async function probe() {
    try {
      const list = await (await fetch(o.commandsUrl, { headers: { "X-Synergon-Client": "person" } })).json() as { commands?: { id?: string }[] };
      known = Array.isArray(list.commands) && list.commands.some(c => c?.id === COMMAND);
    } catch { known = null; }
    node.hidden = known !== true; node.dataset.command = known === null ? "unanswered" : known ? "listed" : "absent"; o.available(known === true);
  }
  function gone() { known = false; reply = null; close(); node.hidden = true; o.available(false); }
  /** A reply this page does not know how to read: nothing of it is shown, here or in the room. */
  function unknown(sentence: string) { reply = null; lines = []; shut(false); show(); tell(); status.textContent = sentence; }

  const current = () => !!reply && reply.sceneVersion === o.getScene().version;
  const named = (ref: string) => { const [instance, member] = ref.split("/"); return (reply?.labels[instance!] ?? instance!) + (member ? " · " + member : ""); };

  async function check() {
    if (busy) return;
    busy = true; run.disabled = true; body.setAttribute("aria-busy", "true"); status.textContent = "Checking…";
    let read = false;
    try {
      const response = await fetch(o.apiRoot + "/command", { method: "POST", headers: { "Content-Type": "application/json", "X-Synergon": "1", "X-Synergon-Client": "person" }, body: JSON.stringify({ id: COMMAND, args: {} }) });
      const receipt = await response.json().catch(() => null) as { ok?: boolean; result?: CheckReply; error?: { code?: string; message?: string; hint?: string } } | null;
      if (!receipt?.ok || !receipt.result) {
        const { code = "", message = "", hint = "" } = receipt?.error ?? {};
        // refused as unknown: this server is an older release
        if (/unknown/i.test(code) || /^unknown\b.*\bcommand\b/i.test(message)) { gone(); return; }
        // a public limit (public_limit, busy) or any other refusal: the server's own message and hint
        status.textContent = [message || "The viewing check could not be run.", hint].filter(Boolean).join(" ");
        return;
      }
      if (receipt.result.schema !== SCHEMA) { unknown(NEWER); return; }
      read = true;
      // the finding that is open stays open on the new result, with its eye: the room is told once, of the new result
      const before = reply && open ? reply.findings[open.index]?.key : null, picked = open?.picked;
      reply = receipt.result; replies++; lines = reply.text.split("\n"); shut(false);
      status.textContent = "";
      show();
      const again = before ? reply.findings.findIndex(f => f.key.check === before.check && f.key.subject.eye === before.subject.eye && f.key.subject.target === before.subject.target) : -1;
      if (again >= 0 && current()) select(again, picked); else tell();
      const heading = results.querySelector<HTMLElement>(".as-counts");
      if (heading && active && !node.closest("[inert]")) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    } catch (error) {
      // a reply of the right schema that cannot be read is told as that, not as a script's message
      if (error instanceof TypeError && read) unknown(UNREADABLE); else status.textContent = error instanceof Error ? error.message : String(error);
    } finally { busy = false; run.disabled = false; body.removeAttribute("aria-busy"); }
  }

  // ---- the reply in the panel
  function findingRow(f: Finding, index: number) {
    const row = h("button", "rm-button as-finding", renderMarks(wordMark(f.word)),
      h("span", "as-finding-text", h("span", null, reply!.checks[f.key.check]?.title ?? f.key.check), h("small", null, named(f.key.subject.target) + " · " + f.word)));
    row.type = "button"; row.dataset.finding = String(index); row.setAttribute("aria-pressed", String(open?.index === index));
    row.addEventListener("click", () => { if (open?.index === index) close(); else select(index); });
    return row;
  }
  function show() {
    results.replaceChildren();
    if (!reply) return;
    const r = reply, end = Math.max(0, ...r.findings.map(f => f.lines[0] + f.lines[1]));
    // the counts line: the first line after the findings' own
    results.append(h("p", "as-counts", lines[end] ?? ""));
    const seats = [...new Set([...r.findings.map(f => f.key.subject.eye)])];
    for (const seat of seats) {
      const own = r.findings.map((f, index) => ({ f, index })).filter(x => x.f.key.subject.eye === seat);
      const person = r.seats.find(s => s.seat === seat)?.person;
      const group = h("div", "as-seat", h("h3", null, r.labels[seat] ?? seat, person ? h("small", null, r.labels[person] ?? person) : null));
      const list = h("div", "as-findings");
      for (const { f, index } of own.filter(x => !x.f.far)) list.append(findingRow(f, index));
      group.append(list);
      const far = own.filter(x => x.f.far);
      if (far.length) {
        // one line per seat, as the server's text has it; its checks open from under it
        const fold = h("details", "rm-disclosure as-far", h("summary", null, h("span", null, far.length + " far inside " + (far.length === 1 ? "its" : "their") + " limits"), icon("chevron")),
          h("div", "rm-disclosure-body", note(lines[far[0]!.f.lines[0]] ?? ""), h("div", "as-findings", ...far.map(x => findingRow(x.f, x.index)))));
        group.append(fold);
      }
      results.append(group);
    }
    if (r.notAssessed.length) results.append(h("details", "rm-disclosure as-not", h("summary", null, h("span", null, "Not assessed"), h("small", null, String(r.notAssessed.length)), icon("chevron")),
      h("ul", "as-list", ...r.notAssessed.map(n => h("li", null, h("b", null, n.what), " " + n.why)))));
    results.append(h("details", "rm-disclosure", h("summary", null, h("span", null, "Method"), icon("chevron")), h("div", "rm-disclosure-body", note(r.method))));
    // the reply's last line: the scene version and the fingerprint of the inputs
    results.append(note(lines.at(-1) ?? "", "rm-help as-print"));
    refresh();
  }
  /** A scene that changed since the reply was made: the section says so, and nothing of the old result can be opened.
   *  (The room is told by the caller.) */
  function refresh() {
    const old = !!reply && !current();
    body.classList.toggle("as-stale", old);
    if (old) {
      shut();
      const now = o.getScene().version;
      if (staleAt === -1) stale.replaceChildren(note(""), action("Check again", () => void check(), "check"));
      if (staleAt !== now) stale.querySelector("p")!.textContent = "The scene has changed since this check was made (scene version " + reply!.sceneVersion + "; now " + now + "). These results are of the scene as it was.";
      staleAt = now;
    } else staleAt = -1;
    stale.hidden = !old;
    for (const row of results.querySelectorAll<HTMLButtonElement>(".as-finding")) row.disabled = old;
  }

  // ---- what the room draws of the check
  /** How much of the drawing the open card covers at its left or its right edge, in pixels. */
  function cover(frame: HTMLElement | null): AssessShown["cover"] {
    if (!frame) return { left: 0, right: 0 };
    const card = frame.getBoundingClientRect(), within = o.stage.getBoundingClientRect();
    return card.left + card.width / 2 > within.left + within.width / 2 ? { left: 0, right: Math.max(0, Math.round(within.right - card.left)) } : { left: Math.max(0, Math.round(card.right - within.left)), right: 0 };
  }
  /** Tell the room what it shows of the check now, worked out from the state here: the open finding with its picked
   *  eye (its geometry, and its sight line as the room's measurement); with none open the checked eyes of the current
   *  result; nothing when there is no current result (none yet, the scene has changed since, the tab is not shown).
   *  The one place the room is told, and only when what it shows changes: a repaint of the panel tells nothing, and
   *  from one finding straight to the next, or on a new result for the open finding, it never hears "none" between. */
  function tell() {
    const r = active && reply && current() ? reply : null;
    const key = r ? replies + "|" + (open ? [open.index, open.picked, open.cover.left, open.cover.right].join("/") : "") : "";
    if (key === told) return;
    told = key;
    if (!r) { o.select(null, null); return; }
    const f = open ? r.findings[open.index]! : null, eye = open?.picked ?? 0;
    const shown: AssessShown = { reply: r, selection: open ? { index: open.index, eye } : null, shapes: f ? roomShapes(f, eye, r) : null, cover: open?.cover ?? { left: 0, right: 0 },
      plan: (at, size) => planAssessment(shown, at, size), pick: fromRoom, close: () => { const index = open?.index; close(false); results.querySelector<HTMLElement>(`.as-finding[data-finding="${index}"]`)?.focus({ preventScroll: true }); } };
    if (!f) { o.select(null, shown); return; }
    const line = sightLine(f, eye, r);
    // the 3D view draws the sight line itself, with the finding's geometry; the plan shows it as its measured line
    o.select({ reply: r, finding: f, index: open!.index, eye, measurement: { points: line.room, instances: [f.key.subject.eye, f.key.subject.target.split("/")[0]!], label: line.label, planOnly: true } }, shown);
  }
  /** A mark was chosen in the room: that finding opens (or stays open) with that eye picked. The keyboard's focus stays
   *  on the mark. */
  function fromRoom(index: number, eye: number) {
    if (!active || !reply || !current() || !reply.findings[index]?.values[eye]) return;
    if (open?.index === index) { open.picked = eye; drawFigure(); tell(); }
    else select(index, eye, true);
  }

  // ---- a finding's card
  function drawFigure() {
    if (!open || !reply) return;
    const svg = renderMarks(figureMarks(reply, reply.findings[open.index]!, open.picked));
    open.figure.replaceChildren(svg);
  }
  function pick(event: Event) {
    if (!open || !reply) return;
    if (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ") return;
    const hit = (event.target as Element | null)?.closest?.("[data-eye]"), n = Number(hit?.getAttribute("data-eye"));
    if (!hit || !Number.isInteger(n) || !reply.findings[open.index]!.values[n]) return;
    event.preventDefault();
    const keyboard = event instanceof KeyboardEvent;
    open.picked = n; drawFigure(); tell();
    if (keyboard) open.figure.querySelector<SVGElement>(`.as-row[data-eye="${n}"]`)?.focus();
  }
  function cardFor(f: Finding): { card: HTMLElement; figure: HTMLElement } {
    const r = reply!, info = r.checks[f.key.check], own = lines.slice(f.lines[0], f.lines[0] + f.lines[1]);
    const card = h("section", "rm-component-card as-card-body");
    const title = info?.title ?? f.key.check;
    card.setAttribute("aria-label", "Finding: " + title);
    const heading = h("h2", null, title); heading.tabIndex = -1;
    const size = iconAction("", () => resize(!small), "collapse"); size.classList.add("as-card-size");
    card.append(h("header", "rm-card-head", h("div", null, h("div", "rm-kicker", named(f.key.subject.eye) + " → " + named(f.key.subject.target)), heading), h("div", "as-card-tools", size, iconAction("Close finding", () => close(), "close"))));
    const figure = h("div", "as-figure-host");
    figure.addEventListener("click", pick); figure.addEventListener("keydown", pick);
    // a finding with a block of its own: the result first (worst first), then the figure, then the rest of its lines;
    // a far-inside finding has the one line it shares with the others of its seat
    const first = f.far ? undefined : own[0], second = f.far ? own[0] : own[1], rest = f.far ? [] : own.slice(2);
    if (second) card.append(h("div", "as-result", renderMarks(wordMark(f.word)), h("div", null, ...paragraphs(second))));
    card.append(figure);
    for (const line of rest) card.append(h("div", "as-block", ...paragraphs(line)));
    // the check: its ids and the fixed draft phrase (the block's first line), its page and its source
    const identity = h("div", "as-block as-identity");
    if (first) identity.append(note(first, "as-line"));
    const links = h("p", "as-links");
    if (info && /^[\w.\-/]+\.md$/.test(info.page)) links.append(link("Check page (draft)", "/wiki/" + info.page.replace(/\.md$/, ".html"), "rm-link"));
    if (info && /^https:\/\/[^\s"'<>]+$/.test(info.source)) { const a = link("Source", info.source, "rm-link"); a.rel = "noopener noreferrer"; a.target = "_blank"; links.append(a); }
    if (links.childNodes.length) identity.append(links);
    card.append(identity, h("div", "as-block as-method", note(r.method, "as-line")));
    return { card, figure };
  }
  /** The card opens on the side of the drawing the seat is not on, so that the sight line in the room stays in view:
   *  true for the right-hand side. The seat's place is read from its name tag in the 3D view, or from the scene. */
  function awayFrom(seat: string): boolean {
    const stage = o.stage, tag = [...stage.querySelectorAll<HTMLElement>(".rv-orbit-tag")].find(t => t.dataset.instance === seat);
    const box = tag?.getBoundingClientRect(), within = stage.getBoundingClientRect();
    if (box && box.width > 0) return box.left + box.width / 2 - within.left < within.width / 2;
    const scene = o.getScene(), item = scene.instances.find(i => i.id === seat);
    return item ? item.x < scene.room.width / 2 : true;
  }
  /** The card small (heading and result; the room has the rest of the drawing) or whole (with the figure and every
   *  line). It stays at the edge of the drawing it stands at; the room frames the finding in the part left free. */
  function resize(to: boolean) { small = to; sized(); if (open) open.cover = cover(open.frame); tell(); }
  function sized() {
    if (!open) return;
    const frame = open.frame, stage = o.stage, right = !!frame && frame.offsetLeft + frame.offsetWidth / 2 > stage.clientWidth / 2;
    (frame ?? open.card).classList.toggle("as-card-small", small);
    const button = open.card.querySelector<HTMLButtonElement>(".as-card-size"), label = small ? "Whole card, with the figure" : "Smaller card: more of the room";
    if (button) { button.title = label; button.setAttribute("aria-label", label); button.setAttribute("aria-pressed", String(small)); button.replaceChildren(icon(small ? "expand" : "collapse")); }
    if (frame) placeFloatingCard(frame, right ? stage.clientWidth - frame.offsetWidth - 14 : 14);
  }
  /** Open a finding's card. `fromRoom`: chosen by a mark in the room, where the keyboard's focus then stays. */
  function select(index: number, eye?: number, fromRoom = false) {
    if (!reply || !current() || !reply.findings[index]) return;
    shut(false); status.textContent = "";
    try {
      const f = reply.findings[index]!, { card, figure } = cardFor(f);
      const floats = !matchMedia("(max-width: 700px)").matches;
      let frame: HTMLElement | null = null, watch: ResizeObserver | undefined;
      if (floats) {
        const stage = o.stage;
        frame = floatingCard(stage, 0); frame.classList.add("as-card"); frame.setAttribute("aria-label", card.getAttribute("aria-label") ?? "Finding");
        frame.append(card);
        const held = frame;
        // Escape closes this card here (the page's own Escape handling would only remove the frame)
        frame.addEventListener("keydown", e => { if (e.key === "Escape" && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); close(); } });
        watch = new ResizeObserver(() => placeFloatingCard(held)); watch.observe(stage);
      } else { inline.replaceChildren(card); }
      open = { index, picked: eye !== undefined && f.values[eye] ? eye : worstEye(f), card, frame, figure, watch, cover: { left: 0, right: 0 } };
      drawFigure();
      if (frame) placeFloatingCard(frame, awayFrom(f.key.subject.eye) ? o.stage.clientWidth - frame.offsetWidth - 14 : 14, 14);
      sized();
      open.cover = cover(frame);
      for (const row of results.querySelectorAll<HTMLElement>(".as-finding")) row.setAttribute("aria-pressed", String(row.dataset.finding === String(index)));
      tell();
      if (!fromRoom) card.querySelector<HTMLElement>("h2")?.focus({ preventScroll: floats });
      if (!floats) card.scrollIntoView({ block: "nearest" });
    } catch (error) {
      // a finding without what the figure and the room read (a reply of another form): nothing is left half-built
      if (!(error instanceof TypeError)) throw error;
      shut(false); told = "\u0000"; tell(); status.textContent = UNREADABLE;
    }
  }
  /** Take the card away. The room is told by the caller (tell), so that it hears of what comes next and not of "none"
   *  in between. */
  function shut(returnFocus = true) {
    if (!open) return;
    const { index, frame, watch, card } = open, focused = (frame ?? card).contains(document.activeElement);
    open = null; watch?.disconnect(); frame?.remove(); inline.replaceChildren();
    for (const row of results.querySelectorAll<HTMLElement>(".as-finding")) row.setAttribute("aria-pressed", "false");
    if (returnFocus && focused) results.querySelector<HTMLElement>(`.as-finding[data-finding="${index}"]`)?.focus({ preventScroll: true });
  }
  function close(returnFocus = true) { shut(returnFocus); tell(); }
  // Escape on the open finding's row in the list closes its card, as it does from inside the card and from a mark
  results.addEventListener("keydown", e => {
    const row = (e.target as Element | null)?.closest?.<HTMLElement>(".as-finding");
    if (e.key !== "Escape" || e.altKey || e.ctrlKey || e.metaKey || !open || row?.dataset.finding !== String(open.index)) return;
    e.preventDefault(); e.stopPropagation(); close(false); row.focus({ preventScroll: true });
  });

  void probe();
  return {
    node,
    /** the tab is shown (again): the scene may have moved on since the reply */
    render() { active = true; if (known === null) void probe(); refresh(); tell(); },
    /** whether a finding's card is open (its sight line is the measurement shown in the room) */
    holds: () => !!open,
    deactivate() { active = false; close(false); },
  };
}
