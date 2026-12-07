---
title: The screen protocol
tldr: The whole contract between Synergon and a page it frames on a screen (`live-surfaces/1`) - six messages, one address template, a runs list, one list, one framing header, the frame's attributes, the timings and the behaviour rules - written once, here. Changes are additive only. An app tests its page against the reference host page `tools/live-host.html`; Synergon probes the apps with `bun run live-apps check`.
status: living
updated: 2026-12-05
tags: [implementation, live-content, contract, apps, security]
---

# The screen protocol (`live-surfaces/1`)

## TL;DR

- **This page is the contract.** Synergon owns it; an app's repository links here and keeps no table of its own. What the feature does for people and agents is on [live screen content](live-screen-content.md).
- **Small:** a page says `ready`, Synergon says `hello`, the page reports `status`; Synergon tells it a `rate` and when it is in `use`; the page may ask to `leave`. (Pictures, `ready {pixels}` and `frame`, were retired on 2026-12-05: every screen, curved ones included, shows the real page.) Synergon never calls an app's server, and an app never needs to know Synergon's internals.
- **Additive only.** Either side ignores messages and fields it does not know. There is no version handshake and no compatibility layer; a change that cannot be made by adding is a new protocol name.
- **`rate 0` means "do nothing visible"**, for whatever reason. A page judged by what it says, not by how the scene stores it.
- **Two tools keep both sides honest:** the [reference host page](#the-reference-host-page) (an app's own browser check runs against a copy of it) and the [contract probe](#the-contract-probe) (run before a Synergon deploy).

## What an app offers

1. **A list** at a path of the app, open to any origin: `{format: "live-surfaces/1", label?, items: [{id, label, page, runs?, views: [{id, label}]}]}`. `page` is a template relative to the app's origin with `{run}`, `{item}` and `{view}` (the page accepts the last two URL-encoded). Views come most important first. Ids and labels are the app's curated, neutral words, never internal ids. Synergon's server does not fetch it: `bun run live-apps refresh <app>` copies it into `server/live-apps.json` as a reviewed commit, so a changed template, item or view reaches Synergon only through that command.
2. **A page per view** at the template. Its GET has no side effects (link previews and crawlers start nothing). Its own script joins the run the address names and, if that run is missing, makes it through the app's own same-origin call. **The app alone owns a run's life**: Synergon only names it; there is no "end run" message, and how long an unwatched run is kept is the app's business.
3. **The greeting** below.
4. **A framing header** on exactly those pages: `Content-Security-Policy: frame-ancestors 'self' https://synergon.mightwork.ai http://127.0.0.1:* http://localhost:*` (the public site and local installations), and `frame-ancestors 'self'` everywhere else.
5. **Optionally, its open runs** at the item's `runs` path (relative to the origin, open to any origin, read by the viewer's browser for *Simulation › Join…*, never by Synergon's server): a JSON array of `{name, item, started?, clock?, state?, watchers?}`, `name` the run's 26-character name, `started` and `clock` ISO times (the clock is the simulated time), `state` a short word such as `running`, `watchers` how many screens watch it. Items without it are joined by a pasted run code.

**The run's name** is the first 26 characters of base32(SHA-256("live-surfaces/1\n" + scene id + "\n" + key)), lower case, the key being 10 random base32 characters stored in the scene (`shared/run-name.ts`). An app accepts exactly `[a-z2-7]{26}` in `{run}`. It is one-way: it never reveals the scene's link. A scene that **joins** a run stores that name itself (`run: {name}`), so the same name arrives from several scenes; the app treats them as one run.

A page that is not in any app's list (a **plain page**: any allowed https address) need not greet at all. If it does, the same contract applies to it.

## Messages

Every message is a plain object with `protocol: "live-surfaces/1"` and a `type`, sent with `postMessage`. The page posts only to its parent's exact origin, which it takes from `location.ancestorOrigins[0]` where the browser has it and otherwise from `document.referrer`, and only if that origin is on its own list (the one its framing header names); it reads only messages from that window and origin. Synergon reads only messages from the frame's own window and the page's exact origin, at most 60 a second per frame.

| Direction | Message | When | What the reader does |
|---|---|---|---|
| page → Synergon | `ready {operable}` | once per start of the page's script, so again after a reload | Answers with `hello`. `operable: false`: *Use* is not offered. A missing field counts as `false`; `pixels` is ignored since 2026-12-05. A **second** `ready` means the page started again: the screen is unsettled until it says `live` again |
| Synergon → page | `hello {width, height, fps, use}` | the answer to every `ready`; also on every load of the frame (possibly before `ready`) and when the size changes. The last one counts | Takes `fps` as its rate, exactly as a `rate` message, and `use` as its state, and sends its `status` again. `width` × `height` is the layout size in CSS px. |
| page → Synergon | `status {state, run?, view?, text?}` | on every change, and again after every `hello` | `state`: `starting`, `live` (the view is drawn), `waiting` (reconnecting), `ended`, `refused`. Synergon draws every state but `live` as a plate; a `waiting` after `live` only once it has lasted 2 s (`LIVE.quietMs`), so a short hiccup changes nothing; from then on the plate says *Reconnecting…* and the screen no longer counts as live. `text` (one line, at most 140 characters, written for an operator) is shown under *refused* and *ended* if it reads as a sentence. `run` (`[A-Za-z0-9_-]{1,64}`) appears in agents' reports; a `run` or `view` (`[A-Za-z0-9._:-]{1,64}`) outside its pattern drops the whole message |
| Synergon → page | `rate {fps}` | after `ready`, whenever the rate changes | `0`: [rest](#rest-rate-0). Any other value: run, at most that many updates a second (30) |
| Synergon → page | `use {active}` | a person starts or stops operating the screen | Shows its own controls only while active. Outside *Use* the frame is inert: no pointer, no keyboard |
| page → Synergon | `leave {}` | an Esc that nothing in the page used, while in *Use* | Ends *Use* |

`ready` may carry `v: 1` (today's apps send it); nobody reads it.

**A page is treated by what it says, not by its stored kind.** Any page that says `ready` has its `status` honoured (plates, the refusal sentence) and its `operable` respected, whether the scene holds it as an app view or as a plain page. A page that never greets is showing once it has loaded, and can be operated.

## The frame

Read from `viewer/src/room-frames.ts` (`SANDBOX`, `ALLOW`, `makeFrame`); the reference host page uses the same values.

| Attribute | Value |
|---|---|
| `sandbox` | `allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox`, plus `allow-forms` for an app's page |
| `allow` | `gamepad 'none'; storage-access 'none'; media-playback-while-not-visible 'none'`. Autoplay is not delegated |
| `referrerpolicy` | `strict-origin-when-cross-origin` (so the page can find its parent's origin) |
| `credentialless` | on plain pages only (Chrome and Edge); never on an app's page |
| `inert`, `tabindex="-1"` | always, except on the frame in *Use* |
| Size | laid out 1,280 CSS px wide at the screen's aspect (a full-HD panel at 150 % scaling), then placed over the screen. Never lay out by device pixel ratio |

The attributes follow the stored kind, because they are set before the page can greet. An app may rely on `allow-same-origin` without `credentialless`: its frames of one run share storage, locks and broadcast channels (Leitbild shares one connection that way). Synergon's own `frame-src` lists the apps' origins and the allowed sites ([security rules](live-screen-content.md#security-rules)).

## Timings

All are Synergon's (`LIVE` in `shared/room-content.ts`, `FRAMES` in `viewer/src/room-frames.ts`).

| Rule | Value |
|---|---|
| An app's page says `ready` | within 30 s of the frame's start, else the screen says *Not answering* |
| A plain page loads | within 20 s, else *Not answering* |
| The camera moves | after 250 ms of continuous movement every settled page but the one in *Use* is told `rate 0`; when the camera rests they are woken two per animation frame, the largest on screen first |
| A screen goes out of sight | `rate 0`, but only once the page is settled (it said `live`, `ended` or `refused`, or is a plain page that has loaded): a page out of sight still starts |
| The tab is hidden | `rate 0` to every page at once, the one in *Use* too; after 2 minutes the frames are removed, and come back through *Starting…* |
| Nobody touches the viewer | after 10 minutes `rate 0` to every page; the next input wakes them |
| Messages accepted | 60 a second per frame |
| Live frames per viewer | 16; the furthest screens beyond that keep a plate |

There is no heartbeat.

## Rest: `rate 0`

`rate 0` means **do nothing visible**: no drawing, no animation, no polling, in every document of the page, nested ones included. It is sent for four reasons (out of sight, the camera is moving, the tab is hidden, nobody has touched the viewer for 10 minutes) and does not say which. In particular it does not mean "nobody is watching": every page hears it during a camera move.

- A page **may** keep its connection and its state while resting.
- An app **may** hold a run's simulation while all of that run's pages rest. If it does, it must **resume at once** when the first of them is told a rate again: a camera move longer than the app's hold time holds the simulation until the camera stops, and that is accepted.
- **No flash after a rest.** Woken, a page shows its current state straight away. It must never show a "frozen", "stale" or "connection lost" notice because it rested: a rest is not a fault. Synergon shows its own note while every screen rests for nobody; apps show nothing for a rest or a hold.

## Rules, each found by a breakage

None of these changed a message's shape; each was a screen that stayed awake, stayed on *Starting…* or flashed a notice.

1. **`ready` once per start.** Not on a reconnect, not on a new view inside the same page; always after a reload. Synergon resets the screen on a repeated `ready` (the page that reloaded for its own update is awake and has not drawn yet).
2. **`hello` carries the rate.** A page that starts in a hidden tab or after the idle time hears `fps: 0` in its `hello` and no `rate` message after it. A page that ignores `hello`'s `fps` stays awake when it should rest.
3. **`status` again after every `hello`.** After a second `ready` Synergon waits for `live` anew; a page that only reports changes would stay on *Starting…*.
4. **Rest in every document.** A page that frames further pages of its own passes the rest on; a nested page must not decide by its own visibility.
5. **No flash after a rest; resume at once** ([above](#rest-rate-0)).

## Further rules for a page

1. **`live` only once the view is drawn.** Synergon shows the page from that moment, and until then keeps it at full rate even out of sight.
2. **Tolerant readers.** Take each known field when it is there and ignore the rest; never drop a message for a field you did not expect. Synergon always sends all four fields of `hello`.
3. **Esc.** Send `leave` only for an Esc nothing in the page used (decide after the key's listeners have run).
4. **Drags end** on `pointerleave`, `pointercancel`, `lostpointercapture` and `blur`: the frame can become inert under the pointer.
5. **No notices of your own outside *Use*.** Report a state and one sentence; Synergon draws the plate. What belongs to the app's own content stays: Fieldwork greys a camera picture its exercise has frozen or delayed and says so on the picture, as its console does, while the page itself is `live`.

Not decided (the owner's, 2026-12-05): whether a screen may be audible never, only in *Use*, or after one press. Until then: Synergon delegates no autoplay, and an app should stay silent outside `use {active: true}`.

## Changing the contract

- **Additive only.** New optional fields and new message types may be added at any time; both sides ignore what they do not know. Nothing is renamed, removed or given a new meaning.
- Because of that, **each side deploys alone**, in any order. No "must be live first".
- Not wanted: a shared package, a version handshake, a compatibility layer, an "end run" message, reason codes on `rate`, a pixel-density field, status plates or the rest note moved into the apps, calls from Synergon's server to an app.
- A change is made here first, then in `tools/live-host.html` and the fake app, then in the apps.

## The reference host page

`tools/live-host.html` (no dependencies, no build) frames one page with Synergon's real `sandbox`, `allow`, referrer policy and inert rule, speaks Synergon's side, and shows a pass or fail per step:

1. `ready` within 30 s;
2. `hello`, answered with `status live`;
3. `rate 0`, then nothing for 5 s. A host can only see messages; drawing, timers and requests at rest are for the page's own test;
4. wake (`rate`, then a `hello`): `live` again within 3 s, and no other state shown;
5. an unknown message and a `hello` with an unknown field: still answered, still live;
6. the frame loaded again: a second `ready`, and `live` again;
7. `use {active: true}`, Esc pressed inside the frame, `leave` (skipped for a page that said `operable: false`).

Serve it from a loopback address and give the page's address URL-encoded: `http://127.0.0.1:<port>/?page=<address>` (`&kind=page` frames it as a plain page; `&width=`, `&height=`). The first lines of the file say how. A browser check waits for `document.body.dataset.result` (`pass` or `fail`), reads `window.liveHost.steps`, and presses Esc while `document.body.dataset.wants` is `escape`.

**An app copies the file unchanged into its own repository** (with the commit it was copied at in the comment at its top) and runs its real page against the copy in its own browser check. That check, not a message between sessions, is what fails when a side breaks a rule on this page. Synergon's own stand-in for an app is the fake app `tools/live-provider.ts`; both of its greeting pages pass all seven steps (tried once in headless Chromium, 2026-12-05).

## The contract probe

`bun run live-apps check` (in `tools/live-apps.ts`, beside `refresh`) reads the other sites and changes nothing:

- the list each app serves **equals the committed copy** in `server/live-apps.json`;
- each app's page answers 200 with a `frame-ancestors` that **names Synergon's origin** (`--site <origin>`; by default the origin of `publicUrl` in `deploy.config.json`).

It prints one line per check and exits 1 if one fails. Run it by hand before a deploy and whenever a screen says *Not answering*. It is a tool, not part of the server (which makes no outbound requests), and not part of `bun run check`, which must pass with every other site down; its logic is unit-tested there against stand-in answers (`tools/live-apps.test.ts`). On 2026-12-05 the lines passed against the public apps; with this branch's eight Leitbild items and the Fieldwork app, the list lines fail until both apps release (Leitbild's eight scenarios, Fieldwork's list).

## Where it is in code

| Side | Files |
|---|---|
| Synergon | `viewer/src/room-content.ts` (reading messages, a screen's state), `viewer/src/room-frames.ts` (the frame, `hello`, the rate rule `frameRate`), `shared/room-content.ts` (addresses, limits), `shared/run-name.ts`, `server/live-apps.json`, `tools/live-apps.ts`, `tools/live-host.html`, `tools/live-provider.ts` |
| Leitbild | `apps/world/src/ui/external-screen/greeting.ts`, `core/external-screens.ts` (origins, the run-name pattern, the framing header), `scenarios/live-surfaces.ts` and `core/api/external-screens-api.ts` (the list, making a run) |
| Fieldwork | `public/surface.mjs` (the greeting), `public/surface-use.mjs` (its controls in *Use*), `server.mjs` (the framing header), `docs/surface-views.md` |

Known differences from this page on 2026-12-07, none of which breaks a screen today: Leitbild's reader drops a `hello` that lacks any of its four fields (against "tolerant readers"), and Leitbild still has its own table of the messages, to be replaced by a link to this page and a copy of the host page. Fieldwork keeps the whole contract since its releases of 2026-12-05 to 2026-12-07 and links here instead of keeping a table.

## Related

- [Live screen content](live-screen-content.md): what people and agents do with it, the data format, the security rules, the checks
- [Deployment](deployment.md#live-screen-content-in-a-release)
- [Decision D-61](../20-decisions/decision-log.md#d-61)
