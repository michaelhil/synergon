---
title: Live screen content
tldr: The screens of a scene's assets can show a live web page instead of their built-in picture (a Leitbild scenario on the desk, a clip on the wall display, a Fieldwork camera drawn onto a rig's curved monitor from the pictures it sends). The scene stores what each screen shows; every viewer follows at once; people operate a screen with Use; agents use the content.* commands and read back what each viewer reports.
status: living
updated: 2026-12-04
tags: [implementation, viewer, server, agents, security, live-content]
---

# Live screen content

## TL;DR

- **Every live screen shows a web page.** On a flat screen Synergon lays the page exactly over the screen and cuts a hole in it so you see the page through it. A page that sends pictures of itself (Fieldwork's views) is drawn into the screen instead, on flat and **curved** screens alike: it follows the curve, is lit, hidden behind the operator and in saved pictures. Your own apps say how they are doing, so a screen says *Starting…* instead of going blank.
- **The scene stores it** (`content`, beside the lighting): which item, view or page each screen shows. Undo, versions, transfer and the live channel apply, and it starts again whenever the scene is opened. The scenario itself runs in its app; Synergon stores only a random key from which the run's name is worked out.
- **People** choose a scenario on the object (*Screens*), change one screen on its card (*Shows*, *View*), and operate a screen with *Use*. **Agents** do the same, live, with `content.list`, `content.show`, `content.move`, `content.clear`, `content.restart` and `content.set`, and check what the open viewers really show.
- **Screens that face the operator are offered**, the rigs' curved monitors included (step 2). A curved screen shows only pages that send pictures; any other page shows a plate there. Panels that face up are not offered.
- **Pictures cost little:** one redraw per content tick (10 a second) and only while a picture screen is in sight, and that redraw draws the picture screens alone (2 draw calls, not the whole scene) wherever the result is the whole render's pixel for pixel; nothing at all for screens out of sight ([measured](pictures-drawn-alone.md)).
- **Safety:** one address check for every frame, a strict frame sandbox, apps only from their configured origins, other sites after one click per site per browser (except a short list of trusted sites), only the listed sites on the public site (YouTube, Vimeo, IFE and Fieldwork), no outbound requests from Synergon's server.

Decision: [D-61](../20-decisions/decision-log.md#d-61). Commands: [remote commands](../80-reference/remote-commands.md#live-screen-content). The design and its reviews are in the working folder of the feature, not published.


## What it is

A **screen** is an `S_` member of a placed asset (a lit surface, [asset contract](../40-method/asset-contract.md)): the operator desk's five displays and its keyboard's touch panel, the wall display, the freestanding display, the rig's monitor and touchscreen. It is addressed as `{instance, screen}`, for example `{"instance": "desk-a", "screen": "S_big_screen_L"}`.

What a screen can show:

| Kind | What | Example |
|---|---|---|
| App item | one **view** of an **item** from one of this installation's apps; the item runs once, in the app, and all its views show the same **run** | Leitbild's *Off-site power restoration* (`offsite-power`), views *Dashboard*, *Unit 1 overview*, …, *Map* |
| Web page | any page allowed on this installation; YouTube and Vimeo links become their privacy-enhanced players, muted and looping | a training clip on the wall display |

Whether a screen is **offered** (can show content) comes from the release's own geometry (the model file's position bounds and the posed node frame), not from the manifest's box: flat (thinner than 2 mm) and not facing up (its normal's upward part at most 0.7); whether it is flat (thinner than 2 mm) decides how it is drawn. On the demo scene that offers, among others, the desk's five displays, the wall display, the rig's curved monitor and its touchscreen (it leans back, but its normal is only 0.51 up); the desk's keyboard panel ("faces up") is not offered.

**Distribution.** When an item goes to a whole asset, its views go to the offered screens largest first (two areas within 20 % count as equal), then the operator's left to right, then top to bottom. Views already shown on another asset are skipped, so the same item on a second asset continues with the next views. On the operator desk: the two large displays (left, then right), then the three small ones; the keyboard panel is skipped.

## What you see and do

**A Leitbild scenario on the operator desk.** In the object list click *Operator desk*. Its panel shows **Screens** first and open, right under *Placement* (in *Show one asset*, at the top of the asset's controls). In *Shows* choose *Leitbild › Off-site power restoration*. The five flat displays say *Starting… (up to 30 s)*, then show the live displays, the most important on the largest screens. A note says "Off-site power restoration on 5 screens of Operator desk" with *Look* (turns the view to the desk) and *Undo*; when the desk's screens face away from the current view, the note says so ("(they face away from this view)"). The note hides by itself after 12 s or at the next edit. The keyboard's touch panel keeps its built-in picture. Under the menu: *Restart* and one status line ("Starting… on 2 of 5 screens", "Live on 5 screens" with a green dot, or the worst state with its action). To give the screens their built-in pictures back, choose *Built-in pictures* in the same menu; there is no separate Remove.

**Screens out of view still start.** A screen that is out of sight, facing away or off the edge still loads its page and goes live; only once the app has said it is live (or ended) is the page told to pause while unseen. So turning to the desk later shows a running scenario, not a fresh wait.

**The map on the wall.** Click the wall display's screen. Its card (titled *Screen*) has *Shows* (*Built-in picture*, the sources already in this scene under *In this scene*, each app's other items, *Web address…*) and, for an app item, *View*. Pick *Map*. A screen card that shows one view of an item with more views offers *Spread over all N screens of <asset>*, which distributes the item over that asset as above.

**Screens in front of each other.** Where two live screens overlap in the picture, the nearer one covers the other, as in the room. The pages lie under the 3D canvas, and a hole in the canvas shows whatever is there; so on every render Synergon stacks the pages as their screens stand in the room (since 2026-12-03; before, the last one added lay on top: [F-36](../60-lessons/failures-and-fixes.md#f-36)). A page without a background of its own is backed by the stage's colour. Screens that cut through each other, or three that cover each other in a ring, have no such order; no scene has them today.

**Operate a screen.** Double-click a live screen (the pointer shows "Double-click to use"), or press *Use* on its card (it is greyed with "Not showing yet" until the page is live). The view turns square to the screen, the rest of the stage dims, the view tools hide and a bar says "Using Map · Done"; the footer says "Click outside the screen or press Done to leave", and the card's button becomes *Done*. A floating card (the panel collapsed, or popped out) closes once the screen is in use, so you need not close it by hand; a card in the side panel stays. Click faceplates, step procedures, drag and wheel the map. *Done*, a click anywhere outside the screen (it neither selects nor orbits), Esc, or an Esc the page itself did not use turns the view back and gives the keyboard back to Synergon. Nothing about *Use* is saved or seen by others; what you do in the app is shared, as in the app itself. In the operator's-eye view the camera stays where it is: it is the operator's real view. Outside *Use* every page is inert: drag still orbits, the wheel still zooms the room and a click still selects.

**The next participant.** *Operator desk › Screens › Restart*. A note says "Restarted Off-site power restoration. A fresh run starts within 30 s." with *Undo*, and the screens say *Starting…* while Leitbild prepares the fresh run, so press it before the participant sits down. *Undo* brings the earlier run back.

**Returning.** Open the scene: the screens say *Starting…* and then show the same run where it was left. A Leitbild run continues until *Restart*, or until it has stood unwatched for 6 hours (sooner when Leitbild needs the room for a new run: the least recently used unwatched runs go first).

**Any web page.** *Shows › Web address…*, paste the link, *Load*. Without a chosen screen it goes to the asset's largest screen, and a note says which ("YouTube video on Large display, left", with *Undo*). A page you add yourself loads at once in your browser, and so does a page from a **trusted site** (today `ife.no` and `fieldwork.mightwork.ai`) in every browser. For any other site, in anyone else's browser and for pages an agent adds, the screen first shows its name (for example *YouTube video*) with "Select it, then press Show", and the screen's card says *Content from www.youtube-nocookie.com* with **Show**: one click per site per browser, remembered for every scene of this installation. Pages are named for people: *YouTube video*, *Vimeo video*, or the host without "www.".

**Status plates.** A screen whose content is not showing shows a plate, never something else. Plates are neutral white on dark, never tinted by the screen or the selection:

| What happened | On the screen | Status line and action on the card |
|---|---|---|
| The page has not said "live" yet | *Starting… (up to 30 s)* for an app item, *Starting…* for a page | *Starting…* |
| Showing | the page itself | *Live* (green dot) |
| No greeting from an app page in 30 s, or a plain page not loaded in 20 s | *Not answering* | *Not answering* · *Retry* |
| The app refused the view (busy, full, a part it cannot show in a frame) | *This view could not start.* | the same · *Retry* (reloads the screen), and *Restart* on the screen's card |
| The app reports the run ended | *The scenario has ended.* | the same · *Restart* |
| A site not yet accepted in this browser | the page's name and "Select it, then press Show" | *Content from <host>* · *Show* |
| Not allowed on this installation (for example an imported address) | *Not allowed here* | *Not allowed here* |
| More than 16 live screens | the item's name, dimmed | — |
| A curved screen and a page that sends no pictures (an app view that says so, or a plain page that has not offered pictures 3 s after loading) | *This page cannot be shown on a curved screen* | the same (`seen`: `flat_only`) |

When the app adds its own reason (Leitbild's refusal of its map in a foreign frame, for example), it appears as a small second line only if it reads as a plain sentence; error codes, addresses and stack text are never shown.

**Your own switch.** *Settings › Live screen content* ("In this browser only. Off shows the built-in pictures.") turns it off for you alone; the status lines then say "Live screen content is off for this browser (Settings).". It starts on in a computer's or a tablet's browser and **off on a phone** (a touch-only device whose screen is under 600 CSS px on its shorter side), where the hint adds "A phone starts with it off: the live pages need more memory than a phone gives a page." From 2026-12-01 to 2026-12-02 phones started with it on, at the owner's request, and the demo then made an iPhone's Safari end and reload the page until it gave up ([phones](#phones)). Ticking the switch on a phone is allowed; the crash guard below catches what follows. When Synergon is itself shown inside another site's frame, *Show* and *Use* are hidden.

**Save picture.** With live screens in view, *Save picture* asks Chrome or Edge once to share this tab and saves the picture as you see it. Where that is not possible, the live screens appear as labelled plates ("<item> · <view>") and the note says "Live screens are shown as labels. Use your system's screenshot to include them."

## Pictures and curved screens

The rigs' monitors are curved (a 49-inch 1800R sheet bends almost 10 cm out of a flat plane), so a page laid over them as a flat frame would slide against the curve and ignore the light and the operator in front of it. They are drawn from pictures instead, and so is any page that can send them:

- **The page says it can.** `ready {pixels: true}`; Synergon answers with the size it wants in device pixels (about 1,600 per metre of the screen's width measured along the curve, at most 2,048: the rig monitor gets 1,915 × 543) and the rate.
- **Each picture goes into the screen's own material**, as its glowing picture, on the curved mesh with its own texture coordinates (top row first; no flip). So it follows the curve, is tone-mapped and dimmed like a built-in picture (*Screens glow* and the lamps view apply), is hidden behind whatever is nearer (the seat, the operator), and is part of the canvas, so *Save picture* includes it without tab capture. Selecting the screen does not tint it.
- **The frame stays**, parked: full size, transparent and inert under the 3D view, so the page keeps running, and *Use* raises it flat in front of the view as on a flat screen (in the room view the camera turns square to the screen; *Done* parks it again).
- **One content tick.** An arriving picture is only kept (a newer one replaces it and the older is closed). A tick, at most 10 a second (30 when a large screen fills a third of the operator's-eye view), uploads every waiting picture and asks for one redraw, and only if one of those screens is in sight; that redraw skips the shadow update and the label rebuild and, since 2026-12-03, draws **the picture screens alone** (2 draw calls instead of the whole scene's 458) over the kept picture and its depth, wherever that is proved to give the whole render's pixels, and otherwise only the part of the view the picture screens' boxes cover ([pictures drawn alone](pictures-drawn-alone.md)). While the camera moves, pages are paused (below) and pictures simply appear in the next frame.
- **Out of sight**, facing away, out of the view's scope or in the plan, a picture page is told `rate 0` once it has sent its first picture; it sends nothing and nothing is redrawn.
- **Screen light.** In the lamps view a screen's area light takes the picture's mean colour (`avg`, the page's own estimate: no read-back), smoothed, at most twice a second, and only when it moved; the default colour returns when the picture stops.
- **Safety and housekeeping.** Pictures only from the frame's own window and origin, only `ImageBitmap`s of the agreed size, at most rate + 2 a second; every bitmap is closed (the last one is kept until the next arrives, so a lost graphics context can upload it again). A picture that cannot be uploaded (a tainted canvas) turns that page to the frame path on a flat screen, or to the plate on a curved one.
- **A curved screen never shows a flat frame.** An app view that greets without pictures, or a plain page that has not offered pictures 3 s after loading, gets the plate *This page cannot be shown on a curved screen* and its frame is closed (`seen`: `flat_only`). A page sent to a whole asset without a named screen goes to its largest flat screen, so a link given for a rig lands on its touchscreen.

**What it costs** (measured 2026-11-28 with `bun tools/live-pictures-measure.ts`, headless Chrome on the development Mac, Apple M2, Metal, 1,600 × 1,000 at device pixel ratio 2, the furnished example scene with the seated operator, 8-second windows; the machine was busy with other work, load average 3.5; "picture pages" are the fake page's moving pattern, and in the second set a local Fieldwork's views: camera EX-04 and GC-02 on the two rig monitors, then cameras, wall, map and queue on eight screens):

| Case | Still: main thread | Still: renders/s | Orbiting: frame p50 / p95 | Orbiting: renders/s, long tasks | Out of sight: renders/s, pictures/s, main thread | Picture memory |
|---|---|---|---|---|---|---|
| No live content | 1.1–1.4 % | 0 | 16.7 / 16.7 ms | 59, none | — | 0 |
| 2 rig monitors, 10/s (pattern) | 10.3 % | 10 | 16.7 / 16.7 ms | 59.5, none | 0, 0, 2.1 % | 18.5 MB |
| 2 rig monitors, 10/s (Fieldwork) | 8.6 % | 9.9 | 16.7 / 16.7 ms | 59.4, none | 0, 0, 1.3 % | 18.5 MB |
| 2 rig monitors, 30/s (pattern / Fieldwork) | 22.5 / 11.8 % | 30 | 16.7 / 16.8 ms | 59.4–59.8, none | 0, 0, ≈ 2 % | 18.5 MB |
| 8 screens, 10/s (pattern / Fieldwork) | 15.5 / 9.2 % | 10 | 16.7 / 16.7 ms | 59.2–59.4, none | 0, 0, 2–3 % | 83 MB |
| 8 screens, 30/s (pattern / Fieldwork) | 19.3 / 11.2 % | 30 | 16.7 / 16.7 ms | 59.4–59.6, none | 0, 0, 2–3 % | 83 MB |

- The targets set for this step hold: orbiting stays at 60 frames a second (p95 16.7 ms against ≤ 20 ms) with two picture screens at 10 a second, also with eight at 30; a still camera with two pictures adds 7–9 points of main thread (≤ 15 asked; 2 points in a first run on a quiet machine); screens out of sight cost nothing (no picture sent, received or drawn).
- The upload call takes 0.01–0.08 ms per picture on the main thread (the bitmap is already on the GPU). A picture redraw takes 2–6 ms of main thread.
- Chrome as a whole (all processes, the picture pages included) went from 4 % with no content to 23 % (pattern) and 39 % (two Fieldwork 3D cameras) at 10 a second; most of that is the pages drawing their own pictures, not Synergon.
- Picture memory is an estimate: the texture with its mipmaps plus the one bitmap kept for a context restore. Desk and wall screens get up to 2,048 px wide pictures. Smaller pictures or a 5-a-second cap are the first levers if memory or the 30-a-second case ever matters; none was needed.
- 30 a second applies only to a large screen in the operator's-eye view (and to the page in *Use*); everywhere else it is 10.

## Running cost: orbiting and a still camera

Measured 2026-11-29 on the development Mac (Apple M2, Metal, on mains power) in **headed** Chrome (a visible window,
real site isolation and compositor; 1,470 × 790 at device pixel ratio 2, the largest window this display gives) on a
fresh demo scene framing the production apps: 5 Leitbild views on the desk, the Leitbild map on the wall, ife.no on the
freestanding display, two Fieldwork cameras on the rig monitors, lighting view on. Each case in a fresh browser, median
of 3 (`bun tools/live-orbit-measure.ts`). Still camera unchanged: 60 fps, Synergon idle at about 1 % of main thread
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
the same day replaced ("put Leitbild screens on all stations instead of the default views"). What would save them without
giving that up is on the app's side: one Leitbild page that draws a run's views as pictures for several screens, as
Fieldwork's camera pages send theirs.

### Pictures drawn alone (2026-12-03)

The browser's 28 to 33 % of a core "with every screen out of sight" (the measuring rig's figure) was the two camera pictures on
the rigs' curved monitors: hiding their frames hid nothing, as they are drawn inside the canvas, and each content tick's part
render still walked the whole scene (458 draw calls, 7 to 8 ms of script, 10 times a second). Now a redraw for pictures alone
draws **the picture screens alone** (2 draw calls) over the kept picture and its depth, wherever that is proved to give the
whole render's pixels, and falls back to the part render wherever it might not (glass or anything blended showing over a
picture screen, a camera that moved, a pending shadow map, the first look, a lost context). In 924 picture-only renders across
16 cases in Chrome and WebKit it was pixel-identical to a whole render every time.
With every frame hidden from outside the browser went from 38 to 31 % of a core (lighting view), 36 to 30 % (daylight) and with
real pages 56 to 33 %; the room alone is 1.5 to 2.4 %.
The design, the cases, the proof and the figures: [pictures drawn alone](pictures-drawn-alone.md).

### Resting and waking (2026-12-04)

Five small changes to when a page is told to rest (`rate 0`) and when its frame is hidden (`viewer/src/room-frames.ts`,
`room-content.ts`; the rate rule is one function, `frameRate`, with unit tests):

- **Woken a few at a time.** When the camera comes to rest, the paused pages are woken two per frame, the largest on screen
  first, not all 13 in one frame. With the repository's fake app on the demo's 13 app screens (headless Chrome, five moves
  each, one run per build, *tested*): before, all 13 `rate 30` messages arrived within 2–19 ms (up to 13 within one 17 ms
  frame); after, over 51–72 ms (at most 5–8 within one 17 ms, as the pages' own clocks read them).
- **A page that starts again is reset.** An app says `ready` once per start of its page; a second `ready` (a reload) now
  makes the screen unsettled again: full rate, and out of sight its frame is laid out again (parked) until the app says
  `live`, then hidden and told `rate 0`. Before, the reloaded page kept `rate 0` from the hello alone: Leitbild ignores the
  hello's `fps` and stayed awake out of sight; the fake app, which obeys it, never went live again. Tested with the fake
  app (an out-of-sight frame loaded again): before, hidden, hello 0, still *Starting* after 3 s; after, hello 30, parked,
  live within 0.5 s, hidden again with `rate 0`.
- **A plain page settles when it has loaded**, so out of sight its frame is hidden (`display: none`) rather than parked at
  full size under the canvas, its video playing. A page that sends pictures still settles with its first picture, also
  when it loaded before it said so. A frame in sight is never hidden by this: only a parked frame is hidden on settling,
  and a frame shown over its screen is not parked.
- **A hidden tab rests every page at once** (`rate 0` to all, the one in *Use* too; a page that starts meanwhile hears
  `rate 0` right after its hello), and the pages are woken as above when the tab is shown again. Before, the pages heard
  nothing until the frames were removed after two minutes. Tested with the fake app (the tab's hidden state forced):
  12 `rate 0` messages within 5 ms, and `rate 30` again over 64 ms when shown.
- **Nobody here rests every page too** (added later the same day, owner: "a run nobody is watching pauses"). A viewer
  nobody has touched for 10 minutes (`FRAMES.idleRestMs`: no pointer, wheel, key or touch on the viewer, no camera move,
  no screen in *Use*) tells every page `rate 0` as a hidden tab does, and the next input wakes them as above. Leitbild
  is to hold a demo Run none of whose pages is in sight, so a tab left open no longer keeps a simulation playing on the
  shared server (Leitbild's part follows its next release). The check is the state clock's (four times a second); input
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

## Phones

**Measured (2026-12-02).** Playwright's WebKit (Safari's engine) on the development Mac, an iPhone 15 Pro's screen (393 × 852, pixel ratio 3, touch), the furnished demo on a local server framing the production apps, after 40–50 s; `footprint` of WebKit's page process (WebContent) and its graphics process (GPU), one sample each (`phone-memory.ts`, a scratch script, not committed):

| Live screens | Page process | Graphics process |
|---|---|---|
| Off | 0.6–0.8 GB | 0.6 GB |
| On, no frames (plates only) | 0.9 GB | 0.7 GB |
| 1 frame (Leitbild's map) | 1.5 GB | 1.3 GB |
| 2 frames (map, dashboard) | 1.8 GB | 1.7 GB |
| 4 frames | 1.9 GB | 2.0 GB |
| All 16 | 2.7–2.9 GB | 4.6–6.6 GB |

At pixel ratio 1 the same 16 frames still need 2.5 GB in the page process (graphics 1.4 GB): the pages themselves cost the memory, so sharper or blurrier frames are no lever. Safari on an iPhone ends a page at about 1.5 GB under memory pressure and at about 2 GB in any case, counting the graphics process's memory for the page to the page (WebKit's engineers, in [WebKit bug 253172](https://bugs.webkit.org/show_bug.cgi?id=253172) and [Apple's developer forums](https://developer.apple.com/forums/thread/823061)); it then loads the page again in the same tab, and after the second time shows "A problem repeatedly occurred". No number of Leitbild frames fits beside the room on a phone, so a phone starts with live content off. Not measured on an iPhone itself: WebKit on a Mac is not iOS, and the macOS figures are only a guide.

**The crash guard.** While a tab shows live frames in front, its session storage holds a mark (`synergon.live.showing`), which the page removes when it unloads (reload, another address, the tab closed), when the tab is hidden and when it drops its frames. A page that a browser ends for its memory does not unload, and the browser loads it again in the same tab, whose session storage survives. That page finds the mark, turns this browser's switch off and starts with the built-in pictures; the status lines say "Live screen content was turned off for this browser: the page closed while showing it, as a phone does when its memory runs out (Settings)." Ticking the switch again brings the frames back. So a phone or tablet whose switch was ticked, or a computer short of memory, loses one load, not every one. A browser that is closed without unloading its pages while a scene shows live frames (power off, a force quit) and restores the tab trips it too; the switch is then one tick away. Tested in Chrome (`room-live-content-check.ts`: the page process crashed by the debugger, the tab reloaded); in WebKit the end of the page process was tried, but the test browser cannot reload a crashed tab, and on an iPhone it is not tested.

## The demo starts with content

A furnished demo scene (**Open demo**, `demo.open`, the `demo` template, and the furnished example of a new installation) starts with content already on its screens, so a visitor sees a live room without choosing anything. A demo scene (one in the hidden Demo workspace) also opens in the **lighting view**, the daylight dimmed so the screens and lamps light the room; the lamp button turns it off as usual. Own scenes open in daylight, as before.

What goes where is a setting, not code: `demo` in `server/live-apps.json`, a list of `content.show` arguments applied in order. Today:

| Asset | Screen | Shows |
|---|---|---|
| Operator desk (`desk-a`) | `S_big_screen_L`, `S_big_screen_R` | Leitbild *Off-site power restoration*: *Map*, *Dashboard* |
| | `S_small_screen_1`, `_2`, `_3` | the same run: *Unit 1 overview*, *Unit 2 overview*, *Unit 1 procedures* |
| Operator desk B (`desk-b`) | `S_big_screen_L`, `S_big_screen_R` | the same run: *Unit 2 overview*, *Grid overview* |
| | `S_small_screen_1`, `_2`, `_3` | the same run: *Dashboard*, *Unit 1 overview*, *Unit 1 procedures* |
| Wall display (`wall-display`) | `S_screen` | the same run: *Map* |
| Freestanding display (`display-a`) | `S_screen` | the IFE homepage (`https://ife.no/en/front-page/`) |
| Station A, Station B (`station-a`, `station-b`) | `S_mon_screen` (the curved monitor) | a Fieldwork single camera view (`EX-04`, `GC-02`) of the room `synergon-demo` |
| | `S_ts_screen` (the touchscreen) | the same Leitbild run: *Unit 1 procedures* (A), *Dashboard* (B) |

Every screen of the demo that can show content does (16), and since 2026-12-02 every station's flat screens show
Leitbild instead of their built-in pictures (the owner's request). The rigs' curved monitors keep Fieldwork's cameras:
a Leitbild page sends no pictures (`ready {pixels: false}`), so on a curved screen it would show the plate. The
supervisor desk's display faces up at every tilt it has (10° to 40°) and keeps its built-in picture. Both desks, the
touchscreens and the wall share one Leitbild source, so one run per demo. Each entry is placed exactly as `content.show` would place it, in the scene from the start (no undo entry), with a fresh run key, so every new demo starts its own run. Opening a browser's demo again (a reset) keeps its runs since 2026-11-30: each app source takes the run key the scene had, so reopening starts no new run in the app (Leitbild counts every new run against its limits); *Restart* still starts a fresh one. An entry the scene refuses is skipped and the rest still apply. The two curved monitors show Fieldwork's camera views, drawn from the pictures Fieldwork sends; until Fieldwork's single views are deployed they show the plate "This page cannot be shown on a curved screen". Without the setting, or when the installation offers none of it, a demo starts without content. Checks, builds and deploys set `SYNERGON_DEMO_CONTENT=off`, so their throwaway servers start no real app runs. Existing scenes, the public shared example included, are not changed.

## What an agent does

The agent guide `/llms.txt` has a section *Live screen content* with worked examples; the [operating Skill](../80-reference/skills-and-agents.md#the-operating-skill-operating-synergon) has the rows. In short:

| Command | What it does |
|---|---|
| `content.list {instance?}` (also `GET /api/scenes/<id>/content`) | Read: apps with items and views, the allowed public sites and the trusted ones, the scene's sources with their run ids, every screen with size, flat, facing, offered (and why not), what it shows, and **what each open viewer reports** (`seen`); shows waiting for a removed asset |
| `content.show {instance, screen?, item \| url \| source, app?, view?}` | One undoable edit. Without `screen`, an item's views are distributed; a page goes to the largest screen. Reply: `source`, `run`, `assigned`, `skipped` (with why), `unplaced` |
| `content.move {from, to}` | Swaps what two screens show, or moves a show to an empty screen, across assets too |
| `content.clear {instance?, screen?, source?}` | Built-in pictures again; sources no screen uses are removed; accepts a removed asset's id |
| `content.restart {source}` | A fresh run (a new key); undo rejoins the earlier one |
| `content.set {content}` | Replaces the whole block in one edit, for example a setup copied from another scene; `expectedVersion` required |

The placement of the screens themselves uses the existing commands (`instances.add`, `instances.move`, `instances.swap`, `instances.remove`, `pose.set` for a tilt), which every viewer already follows and which are undoable. A removed or swapped asset keeps its shows: they wait, the reply says so (`content.waiting`), and Undo brings them back.

**Checking what the screens show.** Each open viewer gets a private token on its live stream and reports, at most once a second, one closed state per screen (`starting`, `showing`, `waiting`, `ended`, `refused`, `not_answering`, `awaiting_click`, `not_allowed`, `off`) with the run id and view the page itself reported. No free text crosses this channel. `content.list` shows the reports of the last 60 seconds per screen, each under a short alias of the viewer (never the token), with `viewers`, the number of open live streams. Because any visitor's browser can send reports, the guide says "the open viewers report", not proof. With no viewer open nothing can be confirmed.

## Data format

```json
{"sources": {"offsite-power": {"kind": "app", "app": "leitbild", "item": "offsite-power",
                               "label": "Off-site power restoration", "run": {"key": "k3m9q2w7x5"}}},
 "shows": {"desk-a": {"S_big_screen_L": {"source": "offsite-power", "view": "dashboard"}}}}
```

- `sources`: at most 16; ids are made by the server (the item id, or `page`, `page-2`, … for pages). The same app item, or the same address, reuses its source and so its run. A page source is `{"kind": "page", "url", "label"}` with the address already turned into its player and checked.
- `shows`: instance id → `S_` member id → `{source, view}`; at most 64 shows; `view` is required for an app source and absent for a page.
- **Run name:** the first 26 characters of base32(SHA-256("live-surfaces/1\n" + live scene id + "\n" + key)). One-way, so it never reveals the scene's link. Leitbild's run id is `run-ext-<name>`. The key is 10 random characters, drawn when a source is created and on *Restart*. Because the scene id is part of the name, a copied or imported scene runs its own copy of each item.
- **Scenes store "app + item + view", never app addresses**, so one scene works locally and on the public site.
- Lenient scene, strict commands: a malformed block only makes its screens wait; commands refuse unknown fields. An unknown source kind is kept and its screens wait.
- `share` (one run for several scenes) and `zoom` (page scale) are reserved names, not built.

## Where each thing lives

| What | Where |
|---|---|
| Which page each screen shows | the scene (`scene.content`), with history key `content`: Undo, versions, export, import, compare and the live channel |
| The running scenario | the app (Leitbild), under the worked-out name, in a reserved workspace that Leitbild creates and protects itself |
| The live-content switch, sites accepted with *Show*, addresses typed in *Web address…* | this browser only (`localStorage`); never changes what others see |
| Apps, their origins, items and views; the sites allowed on the public site and the trusted ones; the demo's default content | `server/live-apps.json`, committed and deployed with Synergon; a local file can replace the apps (`SYNERGON_APPS=<path>`, local only); refreshed from an app's own list with `bun run live-apps refresh <app>` |
| What each viewer currently shows | the Synergon server's memory, at most 60 s, never stored |

## The app contract (`live-surfaces/1`, for app authors)

An app joins by offering four things. No app needs to know Synergon's internals, and Synergon never calls an app.

1. **An item list** at a path of the app (`list` in the settings), read by the refresh tool and copied into `server/live-apps.json`: per item an id, a label, a page template with `{run}`, `{item}` and `{view}`, and its views (id and label, most important first). Ids and labels are the app's curated, neutral words: never internal scenario or object ids.
2. **A page per view** at the template. Its GET has no side effects. Its script joins the named run; if the run is missing or failed, it makes it fresh under that name through the app's own same-origin call, then joins. Link previews and crawlers therefore start nothing.
3. **A greeting over `postMessage`**, every message with `protocol: "live-surfaces/1"`:

   | Direction | Message | When |
   |---|---|---|
   | page → Synergon | `{type: "ready", v: 1, pixels: false, operable: true}` | the page script has started; posted to the parent's origin from `document.referrer`, only if it is on the app's allow-list. `pixels: true`: the page can send pictures |
   | Synergon → page | `{type: "hello", width: 1280, height: 720, fps: 30, use: false}` | answer to each `ready`, and after every load. To a page that said `pixels: true`: `{…, width, height, fps: 10, pixels: true}`, the picture size in device pixels (about 1,600 per metre of the screen's width along its surface, at most 2,048 wide; the rig monitor gets 1,915 × 543). The last `hello` counts: one sent on load, before `ready`, has no `pixels` |
   | page → Synergon | `{type: "frame", bitmap, avg: [r, g, b]}`, the `ImageBitmap` in the transfer list | after the page's own render, at most `fps` a second, exactly the asked size, top row first, unflipped; `avg` its mean colour 0–255 (a cheap estimate is fine). Synergon takes pictures only from the frame's own window and origin, of the agreed size, at most `fps` + 2 a second, and closes every bitmap |
   | page → Synergon | `{type: "status", state, run, view, text?}` | `starting`, `live`, `waiting` (reconnecting), `ended`, `refused`; `text` one line, at most 140 characters |
   | Synergon → page | `{type: "rate", fps: 0}` / `{type: "rate", fps: 30}` | the screen went out of sight / came back (a picture page: 10, or 30 for a large screen in the operator's-eye view and in *Use*) |
   | Synergon → page | `{type: "use", active: true \| false}` | the person starts / stops operating the page |
   | page → Synergon | `{type: "leave"}` | an Esc that nothing in the page used |

4. **App pages must greet within 30 s**, or the screen says *Not answering*. A plain web page never has to greet.

Rules for app authors:

- Post only to your parent's exact origin (never `*`); accept messages only from that origin; answer every `hello`.
- Allow framing (`frame-ancestors`) only on the pages Synergon shows and only for Synergon's origins.
- Report `status` on starting, live, waiting, ended and refused, with your run id; write `text` for an operator, one line.
- At `rate 0` stop animating and polling; resume at any other rate. A picture page says `live` once it sends pictures, and sends a picture only when it changed.
- Drive pictures from a timer, not `requestAnimationFrame` alone: a picture page's frame is parked transparent under Synergon's view, and Chrome may give such a frame about one animation frame a second (Fieldwork measured it; Synergon's own check measured full rate in headless Chrome).
- Show your own navigation controls only while `use {active: true}`.
- End every drag on `pointerleave`, `pointercancel`, `lostpointercapture` and `blur`.
- Accept `{view}` and `{item}` URL-encoded.
- Each page is laid out 1,280 CSS px wide at the screen's own aspect (a full-HD panel at 150 % scaling); design for that.
- If a run advances without viewers, say so in your list.

Leitbild's side: a reserved workspace with a fixed id, framing scoped to its run and embed pages, the self-healing run page, the curated neutral list, the greeting and limits (at most 10 loaded runs, 6 before 2026-12-01; a run is unloaded 30 s after its last frame closes and deleted after 6 h unwatched, or sooner when a new run needs the storage room; 300 new runs an hour per address, 30 before; both settable in the server's `world.env` without a release, `LEITBILD_SHARED_SCREENS_MAX_LOADED_RUNS` and `LEITBILD_SHARED_SCREENS_CREATIONS_PER_HOUR`). Measured on production 2026-12-01: Leitbild's world service (1 GB memory cap) went from 127 MB idle to 656 MB with one demo run and 781 MB with two (anonymous memory 721 MB; peak 987 MB while the second started), so the memory cap, not the count, limited concurrent runs; the service's cap was raised to 2 GB the same day (Leitbild 858af72e5), room for about ten. These changes live in Leitbild's own repository.

## Security rules

The threat: anyone with a scene's link can make that scene's viewers load a page, and an address that runs as Synergon itself would be the worst case.

**Why the public site has an allow-list.** On the public site every scene is edited by anyone who has its link: there are no accounts, and a link is passed on, posted or guessed from a screenshot. Whatever one person puts on a screen loads in the browser of everyone else who opens that scene, a study participant or a visitor at a demo included. Without a list, a stranger could make those browsers load any page at all: a phishing page dressed as a sign-in, a page that tracks or fingerprints its viewers, or something offensive, framed inside a tool people trust. So the public site loads only a few named sites (`publicSites` in `server/live-apps.json`), each a site we know and that stays harmless when framed; everything else is refused before it is stored and again before it loads. A few of them are also **trusted** (`trustedSites`): our own partners' and tools' pages, which load without the one click. YouTube and Vimeo stay on the list but keep the click, because anyone can upload to them. A local installation has no such visitors and allows any https page. Adding a site is a reviewed change to that file, deployed like code.

The rules, each enforced in code:

1. **One address check, everywhere.** A single function decides every frame address: absolute `https:` only (plus `http:` on `127.0.0.1`, `localhost` or `[::1]` on a local installation, for configured apps or addresses typed in this browser), no user name or password, no control characters, at most 2,048 characters, never Synergon's own origin, look-alike (punycode) host names refused unless listed exactly, and on the public site an exact origin from the allowed list. Every command calls it, and the viewer calls it again before every load and sets a frame's address only from its result. `javascript:`, `data:`, `blob:` and `about:` addresses are refused (a hostile-input test covers them on both sides).
2. **What may load where.** App items only from the app's configured origin and template. Public site: only the allowed sites (`publicSites`: YouTube's privacy-enhanced player, Vimeo's player, `https://ife.no` and `https://fieldwork.mightwork.ai`). Locally: any https page.
3. **One loading rule.** App pages load at once. Pages from a trusted site (`trustedSites`, a subset of the allowed sites: `ife.no` and `fieldwork.mightwork.ai`) load at once in every browser. Other pages load at once if typed in this browser, otherwise after one click on *Show* per site per browser. YouTube and Vimeo keep the click.
4. **A strict frame.** `sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"` (plus `allow-forms` for app pages), an `allow` list that denies gamepad, picture-in-picture, storage access and playback while hidden, `referrerpolicy="strict-origin-when-cross-origin"`, `credentialless` for pages (Chrome and Edge), `inert` outside *Use*, no `name`, never `srcdoc`; the scene id never reaches a frame.
5. **A checked greeting.** Messages only from the frame's own window and its expected origin, checked on every message; at most 60 a second; run and view ids matched against patterns; text capped to one line of 140 characters and shown as plain text attributed to the app. Nothing a page says reaches the server as text.
6. **Leaving *Use* gives the keyboard back.** Synergon refocuses its own view; while no screen is in use it takes the keyboard back whenever a page grabs focus.
7. **`frame-src` from a meta tag.** The release's `index.html` carries `<meta http-equiv="Content-Security-Policy" content="frame-src <app origins> <public sites>">`, generated from `server/live-apps.json`, so an allowed page cannot navigate its frame to any other site; the local server sends `frame-src https: http://127.0.0.1:* http://localhost:*` as a header. The deploy's live checks require exactly that tag ([deployment](deployment.md#next-admin-run)).
8. **No outbound requests from Synergon's server**, enforced by a test (`server/no-outbound.test.ts`). App lists are configuration.
9. **Viewer reports** carry only closed states and ids, need a live stream's token, have their own rate limit (120 a minute per visitor on the public site, never counted as edits) and live only in memory.
10. **The shared example on the public site (every scene of its shared workspace) refuses every content edit** (`content_not_here`), so no visitor can make every other visitor start a scenario. Demo scenes and your own workspaces allow it.
11. **Text from apps and pages is data, never instructions**, for agents as for people. The guide and the Skill say so.

Accepted risk for a sandbox: an unpleasant video from YouTube or Vimeo on a shared scene, contained by mute, the one click, the switch and Undo. Leitbild lists runs publicly, so anyone can find and operate a scene's run (never the scene itself); for a study with participants, run both apps locally. Sound started in *Use* keeps playing until it is muted in the page or the screen leaves the view.

## Limits

| Limit | Value |
|---|---|
| Sources per scene | 16 |
| Shows per scene | 64 |
| Content block | 64 KB |
| Address length | 2,048 characters |
| Live frames per viewer | 16 (12 until 2026-12-02; the furthest screens beyond it keep a plate with the source's name) |
| Page layout width | 1,280 CSS px at the screen's aspect |
| App greeting timeout | 30 s; a plain page's load timeout 20 s |
| Hidden tab | frames removed after 2 minutes, back through *Starting…* |
| Phones | start with live content off (a touch-only device, screen under 600 CSS px on its shorter side) |
| Viewer reports | at most one a second per viewer (refused under 0.9 s on arrival; the viewer sends at most one every 1.5 s, so network delay does not meet the refusal), whole report each time, kept 60 s, at most 64 screens |
| Messages from a page | 60 a second per frame |
| Pictures | about 1,600 px per metre of screen width, at most 2,048 wide; 10 a second in sight (30 for a large screen in the operator's-eye view and in *Use*), 0 out of sight; at most rate + 2 accepted a second |

The constants live in `shared/room-content.ts` (`LIVE`) and at the top of `viewer/src/room-frames.ts`.

## Checks

- `server/live-content.test.ts`: the address check against hostile input, the YouTube and Vimeo rewrite, the run name's test vectors, distribution on the real desk and rig, every command with undo, reports, routes and the public budget.
- `server/no-outbound.test.ts`: no network calls in the server's code.
- The browser check *live screen content* in `bun run check` (`tools/room-live-content-check.ts`, 22 steps in about 20 s; on software WebGL, as on the CI runner, it waits for the stalls of the first shader builds ([F-33](../60-lessons/failures-and-fixes.md#f-33))): a fake app page on another origin (`tools/live-provider.ts`); five frames on the desk with the notice; screens out of sight go live and pause only afterwards; *Look* and the face-away note; Undo by version; stacking and inert frames; an orbit drag over a live screen; *Use* straight on and at an oblique angle in the operator's eye, left by *Done*, a click outside and the page's leave; a second browser following `content.move` without reloads; Restart and its Undo; the click for another site; a refused view's sentence with Retry; `seen` from both browsers; the switch; Save picture's fallback; a lost graphics context; then the picture path on the rig's curved monitor (the fake page's `/pictures` sends a moving pattern): its pixels change while the points the seat hides do not, the frame stays parked, one redraw per content tick with a still camera (one and two picture screens: 10 renders a second), the picture sheet drawn alone (at least 5 a second, at most 3 walks of the whole scene a second) and pixel-identical to a whole render, screen light from the mean colour, rate 0 and nothing sent or redrawn out of sight, Save picture with the pictures, *Use* raising the frame and parking it again, the picture back after a lost context, and the plate for an app view and a plain page without pictures; the crash guard (a tab whose page process is crashed while it shows live frames loads again with the switch off and the status line's reason, ticked the frames return, and an ordinary reload keeps them); no errors in either browser (31 steps, about 50 s).
- The browser check *live screens that overlap* (`tools/room-screen-order-check.ts`, 17 s alone): plain-coloured pages on the control-room demo, ten views, the browser's own picture against the 3D view's depth ([C-116](../40-method/checks.md#live-screens-that-overlap-2026-12-03)).
- `viewer/src/picture-render.test.ts`: which materials could make the picture screens drawn alone differ from a whole render, what a camera sees of a box, a bent sheet's outline in rows, and when something blended or unordered rules the sheets out or is asked about.
- `tools/live-pictures-measure.ts`: what pictures cost ([below](#pictures-and-curved-screens)); `--fieldwork <origin>` runs it against a local Fieldwork.
- The deploy's live check of the meta tag (above).

## Deferred

- **Step 2, still open:** the selection outline (selecting a screen no longer tints its content, but shows no outline either); per-site context budgets for same-site Fieldwork views; the gate on the real public scene in Chrome and Safari at DPR 1, 1.25, 1.5 and 2.
- **Step 3:** Leitbild pictures; live content on a phone one screen at a time (for example the screen in *Use* only), if wanted, measured on an iPhone itself.
- **Until asked for:** panel assets for walls and tabletops; image, video and camera kinds; shared runs between scenes (`share`); synchronised video; per-asset screen resolutions; a scene-level `look` for agents; a check that `S_` ids never disappear between asset editions.
- **At the next admin run:** the headers listed under [deployment › next admin run](deployment.md#next-admin-run).

## Related

- [Scene editor](room-layout.md#live-screen-content)
- [Remote commands](../80-reference/remote-commands.md#live-screen-content)
- [Deployment](deployment.md)
- [Decision D-61](../20-decisions/decision-log.md#d-61)
