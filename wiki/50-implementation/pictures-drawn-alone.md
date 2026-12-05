---
title: Pictures drawn alone
tldr: How a live picture on a screen (a camera page's next picture) is redrawn without walking the whole scene - the picture screens alone over the kept picture and its depth, where that is proved pixel-identical to a whole render, and today's part render everywhere else - with the cases, the pixel proof in Chrome and WebKit, and what it saves.
status: living
updated: 2026-12-05
tags: [implementation, viewer, live-content, performance, rendering]
---

# Pictures drawn alone

## TL;DR

- A picture page (a camera) sends 10 pictures a second. Until 2026-12-03 every one cost a part render that walked the whole scene: 458 draw calls, 7 to 8 ms of script, 70 to 79 ms of every second, even when the measuring rig had hidden every frame.
- Now only the picture screens are drawn again (2 draw calls), into the kept picture and against its kept depth, wherever that gives the whole render's pixels; everywhere else the view draws as before.
- Proved pixel for pixel against a whole render in Chrome and WebKit, at pixel ratios 1 and 2, with antialiasing, in 16 cases; a control without the checks finds the difference.
- With every frame hidden from outside (the measuring rig's "out of sight"), the browser went from 38 to 31 % of a core in the lighting view, 36 to 30 % in daylight, and with real pages 56 to 33 %; the room's own render script from 96 to 107 ms a second to 56 to 67 (lighting view, mostly the screen light's full renders) and 21 to 31 (daylight). WebKit on a phone gains 3 points. The room alone is 1.5 to 2.4 %.

Part of [what live screens cost](live-screen-cost.md#pictures-drawn-alone-2026-12-03) and of [live screen content](live-screen-content.md); the screen light is in [the light in the 3D view](lighting.md).

## The cause

The browser's 28 to 33 % of a core "with every screen out of sight" (the measuring rig's figure) was not idle
work. The rig hid the frames from outside, but the two camera screens on the rigs' curved monitors are picture screens drawn
inside the canvas, so hiding their frames hid nothing: each kept sending 10 pictures a second, and Synergon redrew for each
content tick. That redraw was a part render: it clipped the pixels to the picture screens' boxes, but three still walked the
scene and issued all 458 meshes' draw calls, 7 to 8 ms of script each, 70 to 79 ms of every second (headless Chrome 156,
1,470 × 790, ratio 2, lighting view, real Leitbild pages; the room's page 9 to 10 % of a core, the graphics process 18 to 20 %).
With every screen truly out of sight Synergon draws nothing, as before.

## The fix

The code: `viewer/src/picture-render.ts`, `room-orbit-renderer.ts` `aloneWhy` and `drawScreens`. When nothing but the
pictures of some sheets changed (the same texture of the same material, new pixels), those sheets alone are drawn again into
the kept drawing buffer: nothing is cleared, the camera, the lights (the same list and order three makes, so the same program
and uniforms) and every other object stand as at the last render that walked the scene, so each sheet writes the same depth
and passes the depth test exactly where it was the nearest thing; whatever stands in front of it keeps its pixels.
`preserveDrawingBuffer` keeps colour, depth and the antialiasing samples between frames, in Chrome and in WebKit (both proved
below). That holds only for opaque, depth-tested things, so before drawing alone the view checks, once after each walk:

| The sheets are drawn alone only if | Otherwise |
|---|---|
| the kept picture is a whole render at the current size and pixel ratio (not after a resize, a ratio change or a lost context) | part render |
| no shadow map is due, and everything is drawn in its own look (not during the first look) | part render |
| the camera is exactly where the last walk drew it (view and projection matrices equal) | part render |
| each sheet is opaque, depth-tested and written, single-material, visible and on the camera's layers | part render |
| nothing drawn without depth order (depth test off, no colour, another depth comparison) reaches into a sheet's outline | part render |
| no other object shows a sheet's picture | part render |
| nothing blended that reaches into a sheet's outline and is not surely behind it **shows there**: the graphics chip is asked (an occlusion query: those objects drawn with their own programs, no colour, no depth written, "less or equal" against the kept depth, scissored to the part of the outline they reach); the answer comes a frame later, and the pictures wait for it at most 4 frames | part render |

A sheet's outline is held in 24 rows of its projected triangles, so the arc of a curved monitor seen at an angle does not count
as its whole box (the operators' heads below the rigs' monitors in the default view would otherwise rule them out). A
person's blended parts (the eyes' wet line, lashes, glasses) are first judged by the box of their bones, then by their
vertices as posed. `?pictureRender=part` (local only) restores the part render for every picture; `?pictureRender=unguarded`
draws the sheets alone without the checks, as the proof's control.

## Where it draws alone and where it falls back

Per second, demo with 16 shows, two pictures at 10 a second; Chrome 1,470 ×
790 and WebKit at an iPhone 15 Pro's 393 × 659, the fake provider; `work/idle-cost/proof.ts`, not committed:

| View | Drawn alone / s | Scene walks / s | Falls back because |
|---|---|---|---|
| Default view, daylight | 10 (WebKit 8.3) | 0 | — |
| Default view, lighting view | 9.7 (WebKit 8.7) | 2 (the screen light's full renders) | — |
| A monitor seen from in front, with its seat and operator; its bezel and curve close up; half out of the view; the operator's eye | 6 to 22 | 10 to 14 (the people's breathing and eyes ask part renders of their own) | — |
| An opaque object or glass hidden behind a picture screen | 4 to 9 | 11 to 13 | — |
| Glass in front of a picture screen (depth written or not), or glass behind it that is seen around it | 0 | 16 to 21 | a blended object shows over a picture screen (5 to 8 / s) |
| Short zooms (the moving ratio while the view settles) | 8 to 10 | 2 | — |
| View glides (Overview, Left, Back …) | none while gliding: the pages are paused after 250 ms of movement | | — |
| The first second after a lost and restored context | 0 to 3 | 7 to 15 | not everything in its own look (2 to 8 / s) |
| *Use* on a picture screen | 0: the page in *Use* is raised over the view and its sheet is not redrawn; the other monitor is out of sight | | — |
| The lighting view, when a picture's mean colour moves the screen light | not a fallback: the screen light asks for a full render (`lightTick`, about 2 a second with the fake pattern), which draws the pictures too. Since 2026-12-04 that render keeps the shadow maps (area lights cast no shadow, so a colour change is a look-only redraw); when this page was measured it redrew them | | |

## The pixel proof

`RoomOrbit.proveAlone` (local only, `window.__synergonProveAlone`): each render that draws the sheets alone is followed in the same task
by a whole render, and both pictures are read back and compared pixel by pixel, with how many pixels the sheets changed. 16
cases in each of Chrome at ratio 2 and 1 and WebKit at ratio 3 (drawn at 2) and 1, 4× antialiasing in all:

| Engine, ratio | Proofs drawn alone | Identical to a whole render | Pixels the sheets changed per proof |
|---|---|---|---|
| Chrome, 2 (2,336 × 1,580; 1,168 × 790 while moving) | 201 | 201 | up to 2.0 million |
| Chrome, 1 (1,168 × 790) | 258 | 258 | up to 501,000 |
| WebKit, iPhone at 3 (drawn at 2: 786 × 1,318; 1 while moving) | 222 | 222 | up to 502,000 |
| WebKit, iPhone at 1 (393 × 659) | 219 | 219 | up to 126,000 |
| WebKit at 3, the people's idle motion off (3 cases) | 24 | 24 | up to 104,000 |
| Control, Chrome at 2: drawn alone without the checks | 24 | opaque object in front 7 of 8 (the 8th: 1 pixel by 1 level where nothing was drawn); glass in front 0 of 16 (280,000 to 298,000 pixels by up to 124 levels) | |

The cases: the default view in the lighting view and in daylight; a monitor from in front with its seat and operator
before it; its bezel edges and curve close up; the monitor half outside the view; an opaque object, glass that writes no
depth, and tinted glass that does, each in front of a picture screen; glass hidden behind it and glass behind it seen around
it; the operator's eye (a perspective camera); view glides; short zooms (the moving ratio while the view settles: proofs at
ratio 1 while moving and 2 still in both engines); the first seconds after a lost and restored context, and later; *Use* on a
picture screen, and after *Done*. Today's part render, proved the same way (`?pictureRender=part`), was identical in 46 of 46.

The proof reads only what was there to read: where a whole render differs from a picture drawn alone in pixels the render did
not touch, something else had changed without asking for a render. That happens with the people's eyes, which move a little
between redraws without asking for one when they moved less than a step (`room-people-motion.ts`): a WebKit run on an earlier build of
this change showed 3 of 8 proofs with up to 245 pixels differing by at most 2 levels under the operator's face; today's part
renders show the same (232 pixels, 2 levels, the same rectangle), and with the people's idle motion off there is none (the
table above). It is not new: a part render leaves those eyes as they were too, unless they lie in its rectangle. And in *Use* the used screen's
sheet is not redrawn while its page is raised over it, so a whole render differs there; nothing is drawn alone then.

## What it costs

The CPU of all the browser's processes over 8 s, in % of one core, each sample a fresh demo in a fresh browser, all 16 screens
verified showing before and after, on mains power, the Mac otherwise busy (load average 2 to 6). "Before" is the same build
with `?pictureRender=part`, which draws every picture as until today. Headless Chrome 156, 1,470 × 790 at ratio 2, the fake
provider (`work/idle-cost/probe.ts`, not committed):

| State | Lighting view (as the demo opens): before → after | Daylight: before → after |
|---|---|---|
| Every frame hidden from outside, the cameras sending (the measuring rig's "out of sight") | 38.1, 38.2 → 32.4, 30.5 | 36.7, 35.5 → 30.4, 29.1 |
| Only the two camera screens in sight | 35.7, 37.0 → 33.2, 30.2 | 39.5, 37.6 → 28.4, 31.7 |
| Every screen in sight, at rest (the app pages told rate 0) | 45.0, 47.2 → 43.4, 39.9 | 46.0, 27.7 → 41.2, 41.7 |
| Every screen out of sight for Synergon itself (the camera turned away) | 8.9, 7.4 → 9.8, 8.4 | — |
| Live content off: the room alone | 2.4, 1.7 | 2.0, 1.5 |

- Synergon's own render script per second: lighting view 96 to 107 ms → 56 to 67 ms, of which about 50 are the two full
  renders a second with shadow maps that the screen light asked for then (`lightTick`; no longer with shadow maps since
  2026-12-04, [resting and waking](live-screen-cost.md#resting-and-waking-2026-12-04), not measured again); daylight 85 to 100 ms →
  21 to 31 ms. Scene walks a second: 10 to 12 → 2 (lighting view) and 0 (daylight).
- A third "before" sample at rest in the lighting view read 16.7 %: Synergon drew nothing in it at all (0 renders while 10
  redraws a second were asked for); it is left out. The state at rest varies most (the daylight "before" 27.7 and 46.0).
- **Real pages, once** (the local Leitbild stack behind a proxy, the demo as committed, lighting view): every frame hidden from
  outside 56.2 → 32.7 % (the room's page 37.7 → 12.9 %), in sight at rest 38.4 → 32.1 %; render script 65 to 68 → 17 to
  23 ms a second, scene walks 9.9 → 0 a second (real camera pictures hardly move the screen light).
- **WebKit** at an iPhone 15 Pro's screen (ratio 3, drawn at 2), the silent launcher, fake provider, lighting view: every frame
  hidden from outside 46.6, 46.3 → 43.7, 43.3 %; at rest in sight 45.7, 47.2 → 44.3, 43.8 %; every screen out of sight 19.0,
  17.8 → 17.8, 18.4 %. Its graphics process carries 25 to 26 % either way: there the script was the smaller part.

**Corrected baselines.** The room alone is 1.5 to 2.4 % of a core (the earlier 6.4 % included the measuring rig's own
animation-frame loop). With all 16 pages resting and nothing drawn it is 7.4 to 9.8 % in Chrome and 17.8 to 19.0 % in
WebKit: the pages' own cost. The two camera pictures (camera screens alone in sight, less every screen out of sight) cost
about 27 to 30 points before and 21 to 25 after in the lighting view, and in daylight about 29 to 32 before and 19 to 24 after;
what is left is mostly the camera pages drawing and sending their pictures and the browser compositing them, and in the
lighting view the screen light's two full renders a second.

## Checks

- `viewer/src/picture-render.test.ts` (unit tests beside the code).
- `tools/room-live-content-check.ts`, step *pictures alone*: with a still camera the rig's monitor is drawn alone at least 5 times a second, the scene is walked at most 3 times a second (10 before), and three proofs are pixel-identical to a whole render; it fails on the code before (no picture is drawn alone there).

## Related

- [Live screen content](live-screen-content.md)
- [The light in the 3D view](lighting.md)


