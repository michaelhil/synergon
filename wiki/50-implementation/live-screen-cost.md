---
title: What live screens cost
tldr: Every measurement of what live screen content costs a browser, oldest first - orbiting and a still camera (2026-11-29), sixteen screens, pictures drawn alone, resting and waking - and the whole public demo measured again on 2026-12-05 in three engines. A watched room costs today what it did before the December work; what improved is start-up and resting when nobody looks.
status: living
updated: 2026-12-05
tags: [implementation, live-content, performance, measurement]
---

# What live screens cost

## TL;DR

- **A watched room is expensive and has stayed so.** The public demo with all 16 screens in sight costs Chromium about 0.9 of a processor core at rest and 1.3 to 1.6 cores while the room is turned, with 3.3 to 4.2 GB of memory ([2026-12-05](#the-whole-demo-measured-again-2026-12-05)).
- **What the work of November and December bought** is everything around that: orbiting at 52 to 58 frames a second instead of 18, a room drawn in 4 to 6 s instead of 12, and screens that rest when out of sight, while the camera moves, in a hidden tab and when nobody has touched the viewer for 10 minutes.
- **Most of the cost is the framed pages' own**, not Synergon's: with live content off the room costs 1.5 to 2.4 % of a core at rest.
- Measure with one tool: [how to measure](timeline-and-performance.md#how-to-measure).

The feature itself: [live screen content](live-screen-content.md). The rules a framed page follows when told to rest: [the screen protocol](screen-protocol.md#rest-rate-0).

## Running cost: orbiting and a still camera

Measured 2026-11-29 on the development Mac (Apple M2, Metal, on mains power) in **headed** Chrome (a visible window,
real site isolation and compositor; 1,470 × 790 at device pixel ratio 2, the largest window this display gives) on a
fresh demo scene framing the production apps: 5 Leitbild views on the desk, the Leitbild map on the wall, ife.no on the
freestanding display, two Fieldwork cameras on the rig monitors, lighting view on. Each case in a fresh browser, median
of 3 (with `tools/live-orbit-measure.ts`, removed on 2026-12-05 in favour of [`tools/live-measure.ts`](timeline-and-performance.md#how-to-measure)). Still camera unchanged: 60 fps, Synergon idle at about 1 % of main thread
without pictures and 4–5 % with the two Fieldwork pictures (10 part renders a second).

| Orbiting, 5 s drag | Before (b9b8711) | After |
|---|---|---|
| All 9 screens | 17.7 fps, p95 102 ms | 52 fps, p95 34 ms |
| Desk only (5 Leitbild views) | 21 fps, p95 83 ms | 53 fps, p95 33 ms |
| Live content off | 24 fps, p95 67 ms | 60 fps, p95 18 ms |
| ife.no alone / Fieldwork alone / desk without its map (one run) | — | 60 / 60 / 57 fps, p95 18–19 ms |

**What cost the time.** Not the frames' placement or style work (≤ 1 % of Synergon's main thread) and not the picture
uploads: the GPU. Synergon's own render in the lighting view took 26–28 ms on the GPU per frame at pixel ratio 2 (9 ms
in daylight): the 13 screen area lights about 17 ms of it, the 8 spot lights about 7, the shadow maps redrawn on every
frame about 2–3. A GPU that busy also made the browser's compositor wait for every frame's surface
(`IOSurfaceImageBacking::WaitForCommandsToBeScheduled`, 300–600 ms in each second of orbiting). So even with live
content off the lighting view orbited at about 24–33 fps.

**What changed.**
- *Shadow maps stay while only the camera moves* (orbit, zoom, the eye's look, a glide): no light and no shadow caster
  moved, and the shadow cameras do not follow the view. Anything else redraws them as before.
- *A moving camera draws at pixel ratio 1* (a quarter of the pixels at ratio 2) and sharp again 160 ms after it stops;
  a single step (a preset, a fit) stays sharp, and *Save picture* is always sharp. Frames are placed in CSS pixels, so
  they do not move. (An adaptive step below 1 was tried and dropped: other pages' stalls set it off, and every change
  reallocates the drawing buffer.)
- *Area lights skip points behind them first*: three's area-light code returned nothing there, but only after its
  table look-ups and set-up; the same test now comes first (same picture; most of the room lies behind most screens).
  Lighting view 26.7 → 21 ms per sharp frame.
- *Pages pause while the camera keeps moving*: after 250 ms of continuous movement every settled page is told `rate 0`
  (the screen keeps its last picture; the page in *Use* excepted) and its rate again when the camera stops: since
  2026-12-04 two pages a frame, the largest on screen first ([below](#resting-and-waking-2026-12-04)).
- *A picture redraws only the picture screens' part of the view* (above).

**What is left.** With Leitbild on the desk orbiting runs at 52–53 fps with a p95 of 33 ms: Leitbild's six views share
one renderer process, whose main thread stays 25–30 % busy at `rate 0` (style recalculation, map animation frames up to
57 ms), and its late frames hold the compositor. Leitbild alone without its map views orbits at 57 fps, the two maps
alone at 56. The fix is Leitbild's: stop map repaints and DOM updates at `rate 0`. In Synergon, the 13 screen lights
still cost about 9 ms of a sharp lighting-view frame (0.7 ms each). Since 2026-11-29 each is integrated exactly only within
1.25 of its diagonals and is a sphere light of the same power farther away (the frame 15.6 → 11.8 ms at pixel ratio 1;
[the light in the 3D view](lighting.md)); combining a desk's screens into one or two lights remains a further, visible
lever.

**Leitbild rests (2026-11-29, Leitbild 55c6f5001).** At `rate 0` a Leitbild page now holds back its animation-frame
requests and pauses its document's animations (the alert icons' flashing recalculated style on every frame, and each
map's overlay asked for a frame on every frame); its shared connection tells the server to rest once every page sharing
it is out of sight, and the server sends one catch-up batch when a screen wakes. On production, six frames of one run at
`rate 0`: renderer CPU 34–37 % → 0.9–1.1 %, socket 60 kB/s → 0, no layouts or style recalculations, renderer memory
1.9 GB → 0.5–1.0 GB; a woken screen is current again after 0.08–0.28 s. Orbiting the furnished demo with all nine
screens (headless Chrome, 1470 × 790, median of 3 on production): 58 fps, p95 16.8 ms (33 ms before on the same harness
locally), with one late frame of 50–67 ms per 8 s orbit left. While shown, a Leitbild page still costs about as before.

**Sixteen screens (2026-12-02).** The control-room demo with Leitbild on both desks and the rigs' touchscreens: 16 shows,
13 of them Leitbild views of one run. Headless Chrome on the development Mac, 1,470 × 790, the local server framing the
production apps, lighting view, one sample each (`work/demo-leitbild/cost.ts`, not committed): the browser's memory, the
CPU of all its processes over 8 s with a still camera, and the page's frame rate still and during an 8 s orbit drag.

| Demo | Frames | Still | Orbiting | CPU, still | Memory |
|---|---|---|---|---|---|
| Before (9 shows) | 9 | 60 fps | 43 fps, worst 83 ms | 51 % of one core | 1.2 GB |
| 16 shows, at most 12 frames | 12 | 60 fps | 39 fps, worst 267 ms | 71 % | 2.1 GB |
| 16 shows, all framed (the cap since then) | 16 | 57 fps | 36 fps, worst 133 ms | 119 % | 2.2 GB |

Most of the added cost is Leitbild's: one renderer process holds every view of the run (1.5 GB of the 2.2). Screens out
of sight still rest as above, so a view of one desk costs less than the whole room.

**Could other views on the repeated screens save frames? No (looked at 2026-12-02, nothing changed).** The sixteen screens
show nine addresses: the thirteen Leitbild screens show *Dashboard* and *Unit 1 procedures* three times each, *Map*, *Unit 1
overview* and *Unit 2 overview* twice, *Grid overview* once, and the other three screens a page each. Every screen has a frame
of its own, so another view on a repeated screen is still a frame. And there is no other view to give: the app's list offers
these six. Nine frames instead of sixteen would need built-in pictures back on seven of the stations' screens. By the table
above that is about 1.0 GB, two thirds of a core and 7 frames a second while orbiting, and it is what the owner's request of
the same day replaced ("put Leitbild screens on all stations instead of the default views"). One page that draws a run's
views as pictures for several screens would save them too, but the owner ruled pictures of app pages out on 2026-12-03:
a screen shows the real web page.

### Pictures drawn alone (2026-12-03; retired 2026-12-05)

The browser's 28 to 33 % of a core "with every screen out of sight" (the measuring rig's figure) was the two camera pictures on
the rigs' curved monitors: hiding their frames hid nothing, as they are drawn inside the canvas, and each content tick's part
render still walked the whole scene (458 draw calls, 7 to 8 ms of script, 10 times a second). Now a redraw for pictures alone
draws **the picture screens alone** (2 draw calls) over the kept picture and its depth, wherever that is proved to give the
whole render's pixels, and falls back to the part render wherever it might not (glass or anything blended showing over a
picture screen, a camera that moved, a pending shadow map, the first look, a lost context). In 924 picture-only renders across
16 cases in Chrome and WebKit it was pixel-identical to a whole render every time.
With every frame hidden from outside the browser went from 38 to 31 % of a core (lighting view), 36 to 30 % (daylight) and with
real pages 56 to 33 %; the room alone is 1.5 to 2.4 %.
Retired on 2026-12-05 with the picture path itself: curved screens now show the real page ([curved screens](live-screen-content.md#curved-screens)); the page that held the design, the cases and the proof went with it.

### Resting and waking (2026-12-04)

Five small changes to when a page is told to rest (`rate 0`) and when its frame is hidden (`viewer/src/room-frames.ts`,
`room-content.ts`; the rate rule is one function, `frameRate`, with unit tests):

- **Woken a few at a time.** When the camera comes to rest, the paused pages are woken two per frame, the largest on screen
  first, not all 13 in one frame. With the repository's fake app on the demo's 13 app screens (headless Chrome, five moves
  each, one run per build, *tested*): before, all 13 `rate 30` messages arrived within 2–19 ms (up to 13 within one 17 ms
  frame); after, over 51–72 ms (at most 5–8 within one 17 ms, as the pages' own clocks read them).
- **A page that starts again is reset.** An app says `ready` once per start of its page; a second `ready` (a reload) now
  makes the screen unsettled again: full rate, and out of sight its frame is laid out again (parked) until the app says
  `live`, then hidden and told `rate 0`. Before, the reloaded page kept `rate 0` from the hello alone: Leitbild then ignored
  the hello's `fps` and stayed awake out of sight (it obeys it now, as [the protocol](screen-protocol.md) requires); the fake
  app, which obeyed it, never went live again. Tested with the fake
  app (an out-of-sight frame loaded again): before, hidden, hello 0, still *Starting* after 3 s; after, hello 30, parked,
  live within 0.5 s, hidden again with `rate 0`.
- **A plain page settles when it has loaded**, so out of sight its frame is hidden (`display: none`) rather than parked at
  full size under the canvas, its video playing. A frame in sight is never hidden by this: only a parked frame is hidden on settling,
  and a frame shown over its screen is not parked.
- **A hidden tab rests every page at once** (`rate 0` to all, the one in *Use* too; a page that starts meanwhile hears
  it as `fps: 0` in its hello), and the pages are woken as above when the tab is shown again. Before, the pages heard
  nothing until the frames were removed after two minutes. Tested with the fake app (the tab's hidden state forced):
  12 `rate 0` messages within 5 ms, and `rate 30` again over 64 ms when shown.
- **Nobody here rests every page too** (added later the same day, owner: "a run nobody is watching pauses"). A viewer
  nobody has touched for 10 minutes (`FRAMES.idleRestMs`: no pointer, wheel, key or touch on the viewer, no camera move,
  no screen in *Use*) tells every page `rate 0` as a hidden tab does, and the next input wakes them as above. Leitbild
  holds a run's clock a few seconds after the last of its pages rests and resumes when one wakes (live on 2026-12-05), so
  a tab left open no longer keeps a simulation playing on the shared server. The check is the state clock's (four times a second); input
  only stamps the time. Tested in the live content check (the page's clock moved on by 11 minutes): every page at 0,
  then the five in sight back at 30 after one pointer move. While they rest, a note at the top of the view says
  so (2026-12-05, the owner: "add the note"): *Live screens are resting. Move the pointer or tap to wake them.*, styled as
  the *Use* bar, without a button and letting clicks through; it shows only when the viewer has live frames and goes with
  the first input.
- **A screen light's colour keeps the shadow maps.** The lighting view's screen lights follow the picture screens' colours
  at most twice a second; each change redrew the shadow maps. Area lights cast no shadow, so it is now a look-only redraw.

The whole demo with its real pages (the production apps and pages framed by a local server of each build; headless Chrome for
Testing 156 on the M2, 1,470 × 790 at ratio 2, the browser's CPU summed over its processes, one run per build, *tested once*):

| | Before | After |
|---|---|---|
| Still camera, 20 s | 71.6 % of a core | 63.0 % (the out-of-sight plain page now hidden and resting, before parked and running) |
| Orbiting, 20 s | 136.1 %, 54.4 frames/s | 136.1 %, 54.9 frames/s |
| Busiest process in the 100 ms after a move, three moves | 118, 113, 140 % | 76, 165, 109 %: no clear change, the apps share one process |
| Tab hidden (forced in the page), 12 s | 72.6 %, every page still at its rate | 24.9 %, every page at 0 |

The hidden figure overstates a real hidden tab, where the browser stops the 3D drawing by itself: of it, the pages' processes
fell from 46.6 to 21.2 %. Not verified: a really hidden tab, a real app reloading in a frame, Firefox and WebKit.

## The whole demo, measured again (2026-12-05)

For the review of 2026-12-05 ([log](../log.md)) the public demo was opened seven times and measured with what is now
`tools/live-measure.ts` ([how to measure](timeline-and-performance.md#how-to-measure)): all 16 screens in sight (13
Leitbild views of one run, two Fieldwork cameras, one other page), headless and silent, on the development Mac (Apple M2)
on battery, 1,470 × 879 at device pixel ratio 2. CPU is % of one processor core summed over the browser's processes;
memory is the footprint Activity Monitor shows. The machine's load average was 2.4 to 4.3 in most windows and 5 to 8.7 in
the late windows of the second Chromium visit and the first WebKit visit. All *tested*; "before" is 2026-12-04 from
scratch scripts of that campaign (not committed), mostly one visit each.

**Chromium** (Chrome for Testing 156, new headless, **3 visits**):

| | Before the December work | 2026-12-05 |
|---|---|---|
| Room drawn after opening | 11.7 s (one visit) | 4.1, 4.2, 6.4 s |
| Every screen showing | 8.1 s after the click | 6.4 to 6.7 s after opening |
| At rest, a fresh run (32 to 65 s) | 61 % | 59, 53 % (one visit) |
| At rest, alarms standing | 95 % | 82 to 100 %, median 88 (10 windows) |
| of it Leitbild's one process | 65 to 67 % | 56 to 70 % |
| Frames at rest | 59.6 a second | 59.4 to 60 |
| Turning the room, 20 s | 154 %, 55.1 frames a second, 17 frames over 50 ms | 132, 154, 155 %; 57.7 and 56.8 frames a second; 9 and 9 over 50 ms (the first visit's frame figures were lost) |
| After the turn: last page told its rate | 211 to 228 ms (stand-in pages) | 248 to 339 ms with the real pages (5 wakes); CPU settles in about 1 s |
| Memory (under Playwright: inflated, see below) | 3.2 to 3.7 GB | 3.3 to 4.2 GB |
| A Leitbild page's first read | 4.7 MB (401 kB on the wire) | 0.17 to 0.23 MB (15 to 18 kB) |
| Leitbild's bytes at start | 3.0 MB on the wire, 46.7 MB unpacked | 2.6 to 3.6 MB, 37.7 to 44.8 MB |

**Memory over time is not measured under Playwright** (2026-12-06). Playwright attaches DevTools to every page, and with it
attached each Leitbild page grows about 20 MB a minute without end (dashboard alone 198 -> 424 MB in 12 min; the room's
Leitbild process 0.74 -> 2.54 GB in 20 min). In Chrome started without DevTools the same pages level off (dashboard 121
to 205 MB and back; the room 1.42 -> 1.59 GB, flat from minute 9). The growth reported on 2026-12-05 (1.05 -> 3.31 GB in
20 minutes) was this, not a leak in Leitbild. The memory rows above come from visits of a few minutes and are high by an
unknown part ([lessons](../60-lessons/lessons-learned.md#l-59)).

**Other engines** (no earlier figures to compare with):

| Engine and visits | At rest | Turning the room | Also |
|---|---|---|---|
| WebKit (Playwright's build 2227, WebKit 26.0), desktop size, **2 visits** | 97 to 118 %; 47 to 53 frames a second, 14 to 40 frames over 50 ms in 20 s, stalls up to 0.7 s | 80 %, 38 to 40 frames a second | room drawn in 20 and 24 s; wake 0.34 to 0.87 s; 3.8 to 4.5 GB |
| Firefox 144 (Playwright's own; an older Gecko than Zen's, not comparable with it), **1 visit** | 163 to 183 %, 60 frames a second | 263 to 287 %, 38.5 to 39.8 frames a second, 77 frames over 50 ms in 20 s | 3.7 to 4.8 GB; the framed documents could not be reached, so no wake figure |
| WebKit at an iPhone's size, live content off, **1 visit** | 540 MB, page and graphics together (447 to 470 MB on a local server on 2026-12-03, [room memory](room-memory.md)) | | |
| WebKit at an iPhone's size, all screens on, **1 visit** | 8.85 GB and rising 8.5 s after the switch, 11 of 16 showing; stopped | | unchanged: a phone cannot hold it ([phones](live-screen-content.md#phones)) |
| **Zen** | **not measured** | | Starting it hidden raised a password prompt of its pending update on the owner's screen four times; stopped, nothing installed. On 2026-12-04: 94 to 112 % at rest, 148 to 248 % turning at 54 to 59 frames a second, and nothing released since addresses what made it slow |

**What the figures say.**

- With all 16 screens in sight the demo costs what it cost before the work, in every figure that could be repeated. The
  gains are around a watched room: a room drawn in a third of the time, a first read 20 times smaller, about half the
  long frames while turning, and screens that rest when nobody looks. Those rests (out of sight, a hidden tab, 10 minutes
  idle) were not measured again that day.
- **At rest in Chromium the cost is the framed pages' own.** Leitbild's 13 screens share one process that takes 56 to 70
  of the 82 to 100 points; the room page takes 2.5 to 4 and graphics 13 to 16.
- With every Leitbild animation paused and its animation frames refused (one visit), that process fell from 61 to 37 %
  and the browser from 88 to 70 %. So about 25 points are per-frame animation; **about 37 remain, and what they are has
  not been measured.**
- The two map pages each ask for about 1,190 animation frames a second in Chromium while nothing moves (about 100 each
  in WebKit; every other Leitbild document under 5).
- **Turning the room costs the same with every Leitbild document frozen** (149 against 154 %, one visit): the pages
  rest during a turn anyway, so it is not what they do. Whether lighter pages would be cheaper to move is untested.
- WebKit is the least comfortable engine measured: there every framed page shares the room's process, and the room's
  own frame clock stalls at rest. Safari itself and a real iPhone were not measured.
- Leitbild's process grew about 0.1 GB a minute over the first four minutes (three visits); not followed further.

The logs and raw rows are in the review's working folder, which is not committed.
