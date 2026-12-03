---
title: The room's memory
tldr: What the 3D room holds in a phone-sized WebKit and what it lets go of since 2026-12-03 (the people's decoder workers after 10 s idle, the pictures behind the textures once the graphics chip has them, the shadow maps' unread colour picture), measured before and after in WebKit and Chrome, with the same pictures.
status: living
updated: 2026-12-03
tags: [implementation, performance, viewer, manikin, phone, memory]
---

# The room's memory

## TL;DR

- **Why:** an iPhone's Safari kept ending and reloading the demo. In WebKit at an iPhone 15 Pro's screen the room held 606 to 684 MB.
- **What goes now:** the people's decoder workers, 10 s after the last file they decoded; the pictures behind the textures (assets'
  decoded pictures, the levels of the people's textures, the body masks) once the graphics chip has them; the shadow maps' unread
  four-byte colour picture, made when three would make the map ([lighting](lighting.md#the-shadow-maps-colour-picture-2026-12-03);
  made earlier it drew scenes that open in daylight empty, [F-38](../60-lessons/failures-and-fixes.md#f-38)). Each comes back by itself when needed.
- **Measured:** WebKit at the phone's screen 607 and 620 MB before, 447 to 470 after (page and graphics processes); headless Chrome at
  1,600 × 1,000 1,136 and 1,167 before, 1,027 to 1,034 after. Chrome draws every view the same to the byte; WebKit the room views
  too, and its close views within the one level by which it varies them from run to run by itself.
- **Not measured:** a real iPhone, Safari itself, Firefox.

## Measured (2026-12-03)

*Tested*, 2026-12-03 (M2 on mains at 73 to 92 %, the last run after on battery at 97 %, load 2.6 to 4.6; the control-room demo, live screen content off, its full look and
15 s, two garbage collections and 8 s, then `footprint` of the page and graphics processes; the code before and after each served from its own
checkout, a fresh browser for every run, in turn; `work/room-memory/`, not committed). The record before (606 to 684 MB) is
`work/phone-live-2026-12-03/anatomy/ROOM.md` in the main checkout, also not committed.

| | Before | After |
|---|---|---|
| WebKit (Playwright's build 2227) at an iPhone 15 Pro's screen (393 × 659, ratio 3), page + graphics | 607, 620 MB | 453, 457, 470, 447 MB |
| of it the page's process, the graphics process | 255–269, 351–352 MB | 186–205, 260–265 MB |
| all its processes | 640, 653 MB | 480–502 MB |
| headless Chrome at 1,600 × 1,000, ratio 2, page + graphics | 1,136, 1,167 MB | 1,027, 1,028, 1,034 MB |
| all its processes | 1,263, 1,299 MB | 1,155–1,164 MB |
| textures on the graphics chip (the ledger of every WebGL call) | 149.6 MB | 124.1 MB |

What each part saves, from the same build with one of them held (`?hold=…`), WebKit at the phone's screen, three rounds against
444, 458 and 447 MB with all of them let go of: the decoders' workers 48 to 77 MB (all in the page's process), the assets' decoded
pictures 33 to 57 (37 of it in the graphics process every time), the body masks 27 to 52, the shadow maps' colour pictures 35 to 55
(33 to 36 in the graphics process), the levels of the people's textures 10 to 34. A run differs from the next by about 10 MB.

The pictures (the room as the demo opens in the lighting view and in daylight, a seated and a standing person close up, the seated one in the
lighting view, the room again; drawing buffers compared byte for byte, `work/room-memory/pictures.ts`):

- **Chrome:** every view the same to the byte (two runs before, three after).
- **WebKit, the room views:** the same to the byte (11 runs before, 9 after).
- **WebKit, the close views:** WebKit does not draw them alike twice, with either build: 11 runs of the code before gave 6, 6 and 5
  different pictures of the three views, up to 13 values of 4.1 million apart, by one level. 5 of the 9 runs after gave pictures byte for
  byte among those before. Three gave a set not seen before: the seated views 57 to 65 values from every picture before, all by one level;
  the standing view in it is one the code before gave too (one pixel 49 levels and about 20 by one level from the others). One more seated
  view is one value from the nearest before. Nobody can see one level; whether the code after only falls into that state more often (the
  decoders start again for the close view, which changes its timing) was not settled.

Not measured: a real iPhone, Safari itself, a phone's own graphics chip; Firefox (no Firefox ran for this).

## What the page lets go of

Each comes back by itself when it is needed again:

- **The decoders' workers** (`viewer/src/person/on-need.ts`, `family.ts` `decoders`): up to four meshopt decoders (geometry, shape files) and
  four KTX2 transcoders, each with the memory of its WebAssembly program. Until 2026-12-03 they were started with the first person and kept for
  the life of the page. Now every decoding of a person's file runs inside one use of them: they start with the first and end
  `[runtime] decoders_keep` (10 s) after the last. The demo's seven people load within one start. They start again for a person of a package
  the page does not hold, for a package's whole textures (a close view) and for the pictures of a lost graphics context, and start while the
  whole textures are still being fetched, so that their programs are compiled meanwhile. Held for good they cost 48 to 77 MB in the
  phone-sized WebKit (three pairs); starting them again holds a close view's whole textures back by 0.2 s in that WebKit and 0.08 s in Chrome with the
  files in the browser's cache (299 to 318 ms against 82 to 95, 167 to 169 against 89 to 90; until then the half-size ones are drawn, as
  always before the exchange). Over a line the files take longer than that and the start is hidden (not measured).
- **The pictures behind the textures** (`viewer/src/lean-pictures.ts`): three.js keeps what it sent to the graphics chip, and nothing reads it
  again but three after a lost graphics context, or for a texture whose settings change. The assets' decoded pictures (ImageBitmaps, 19 MB in
  the demo), every level of the people's compressed textures (10 MB) and the canvases the body masks are combined in (8 MB) are let go of
  once the chip has the picture in every form its textures ask for (three's own cache key, held against three's source by a test): 56
  pictures in the demo. A picture's size stays, so three can still make room for it.
- **When the graphics context comes back** the view counts as lost until every picture is back: the assets' from their model files, which the
  page keeps encoded for it (five files with pictures, 1.5 MB; no line needed, and a release that changed the library meanwhile cannot change
  them), the people's from their files with the release's revision (from the browser's cache), transcoded as the first time. In Chrome they
  were back in about 130 ms. On a line too slow for the people's files the view comes back without them after `[context] pictures_wait`
  (8 s) and each is drawn as it arrives. A person's file the cache no longer has comes from the server, as the whole textures of a close
  view always did: if a release changed that package while the page stayed open, the texture would be the new one (or, at another size,
  stay away with an error in the console). A texture that is drawn while its picture is gone (its settings changed later) is noticed, its
  picture fetched and drawn again; the check counts such uploads and finds none in the demo, in a close view or with a person added.

`?hold=decoders,bitmaps,levels,masks,shadows` (or `pictures` for the three kinds of picture) on a local installation keeps each of them, for
measuring what it holds.

**Still held** (both measured on the phone-sized WebKit): the people's geometry arrays (26 MB), which picking, the checks and the measuring
tools read; and **four Int16Arrays of 19.4 MB**, which the room's memory record of 2026-12-03 could not place: they are the shape files' 40
body-measurement targets of the two operator packages, decoded (`Family.readShape`): the body (13,380 vertices) and the garments (29,599 for
the woman's, 28,596 for the man's), 2 bytes × 3 axes each, 3.06 + 6.77 + 3.06 + 6.55 MB. Every person's own body is worked out from them when
it is placed or its measurements change. Encoded the four files are 4.7 MB; keeping them so and decoding on need would save about 15 MB more
(not done).
