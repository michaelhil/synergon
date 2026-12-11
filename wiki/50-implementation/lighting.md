---
title: The light in the 3D view
tldr: Every light, shadow and per-material lighting trick of the scene viewer, what each costs and why it is set as it is; one table of lights that no shader program follows from, and the first look a first visit's room is drawn in.
status: draft
updated: 2026-12-03
tags: [viewer, rendering, performance, manikin, lighting]
---

# The light in the 3D view

## Ceiling lights at given positions, and wall trunking (2026-12-11)

`ceiling.at` is an optional list of `[x, y]` positions in metres from the room's south-west corner (x east, y north), 1 to 64 of
them, each inside the room's box (`validateLighting`, `lighting.set`). `null` or absent: the even `countX × countY` grid. When it
is a list, the lights stand there and `countX` and `countY` are ignored; on, height, brightness, spread, colour temperature and
colour work as before, and so does the total brightness: it follows the number of lights as the grid's does. A position outside
the room's outline is not lit. With more than 12 positions the closest pair is merged into its centroid (weighted by count)
until 12 groups are left, and each group's beam widens with its count (`mergeLights`, `buildCeiling`), as a dense grid's does.
The panel shows "N fixtures (positions from the scene)" instead of the two sliders, with "Use an even grid" to set `at: null`.
The floor plan draws no ceiling lights, and the orbit view still draws no fixtures, only their light.

Wall trunking (a tray whose `way` is `trunking`) is drawn as plain solid white channels also while the cabling layer is off
(`CablingMeshes.buildTrunking`: one mesh and one line set for all runs, no labels, unlit); with the layer on, the layer draws it
as every other path.

## TL;DR

- **Brighter for demos** (2026-12-02): the owner found the control-room demo too dark to identify things. In
  the lighting view (where a demo opens) the room's fill is 2.5 times what it was and the ceiling lights a third
  brighter; the chairs' and desks' fabric, the desks' dark edges and the rigs' upholstery and platforms are lighter
  ([below](#brighter-for-demos-2026-12-02), [D-71](../20-decisions/decision-log.md#d-71)).
- **One look, still or moving.** The people's quicker look while the camera moved (no screen light, four-tap shadows) is
  gone: the owner saw the people's light change on every zoom or pan and come back when the camera stopped. A moving camera
  still draws at pixel ratio 1 (sharp again 160 ms after it stops); the light is the same. A check holds it
  (`tools/room-people-check.ts`: a moving camera's picture equals the still one, in both lights).
- **Shadows that were wrong**, the "weird shadows": the people's soft-shadow filter ran in the room with a 1 m frustum
  instead of the key light's (a 4 cm bias, discs ten times too wide, a receiver slope four times too steep, constant per
  triangle: faceted, stepped shadow edges), and it also filtered the desk lamps' spot-light shadows, whose depth it cannot
  read. Now it gets the key's frustum, and a lamp's shadow is filtered on a person as on the rig.
- **Cost moved, not hidden:** the screens' area lights are integrated exactly only within 1.25 diagonals of the screen;
  farther away each is a small sphere light of the same power through the material's own model. Spot lights are evaluated
  only where they reach. Orbiting the demo (four people, nine live screens, lighting view, 1470 × 790 at DPR 2):
  57.4–58.1 fps, p95 16.8 ms; zoomed in on the standing pair 55.9–57.2 fps, p95 16.8 ms.
- **Firefox** drew the garments inside out (the owner's "shadows still weird" of 2026-11-29): two weave maps of a size
  WebGL refuses in the texture format Firefox on a Mac gets; they sampled black. Fixed in the package and guarded
  ([below](#firefox-the-inside-out-garments)).
- **A screen lit the back of its own curved housing** in two bright strips (Safari, Chrome, Firefox alike): no longer
  ([below](#the-monitors-backs-a-screen-lit-its-own-housing)).
- **Windows:** the area lights are drawn in a real loop, not 13 copies; Direct3D's shader compiler took seconds per
  copy ([several people: loading on Windows](several-people.md#loading-on-windows)).
- **Numbers:** `assets/manikin/params/runtime-lighting.toml` (the room's light), `runtime-person.toml` `[shadow]`,
  `[look]`, `[standing.contact]` (the people's).

- **One table of lights** (2026-12-03): no shader program follows from how many lights a scene has, so that daylight, the
  ceiling's settings and another desk build nothing ([below](#the-light-table-2026-12-03)).
- **A first look** (2026-12-03): on a first visit one small program draws the room until the materials' own are built
  ([below](#the-first-look-2026-12-03)).

"The demo" on this page is the small room (8 × 6 m, four people, one operator desk), which was the demo when these
measurements and reviews were made. The control-room demo of 2026-12-01 ([its page](control-room-demo.md)) has more
people, screens and lamps; this page holds no measurement of it.

## Firefox: the inside-out garments

The owner, in Zen (Firefox) on a Mac, after release 420e211: "shadows still weird": the standing pair's shirts, collars
and caps in irregular dark blotches and faceted light and dark patches, the shirts almost see-through. Chrome drew them
right. **Not a shadow or a light at all**, found by switching things off one at a time in headless Firefox on the Mac's GPU:
neither the people's shadows, nor any kind of light, nor the garments' own normal or colour maps changed the picture;
leaving out the garments' tiling weave (`materials.ts` `addDetail`) made it clean. The weave map sampled pure black there.

- **Why only Firefox.** The person's textures are Basis (KTX2), transcoded on load to a format the browser offers. Chrome
  and Safari on a Mac offer ETC2 and ASTC; Firefox there offers only S3TC (BC1-BC3) and RGTC, so it gets BC1. WebGL takes
  a BC1 (or BC7) texture only in whole 4 × 4 blocks at its largest level, and the two shared weave maps were 1024 × 1011
  (denim: trousers, cap) and 1024 × 1026 (linen: shirt) texels, their first parts 512 × 505 and 512 × 513: every upload
  was refused (`texStorage2D`: INVALID_OPERATION, 178 refusals per page), the texture never completed and sampled black.
  Black decodes to the tangent-space normal (−1, −1, −1): the shading normal turned inside out, mixed with the per-triangle
  screen-derivative frame of garments without tangents. Hence lit where they face away (the "glassy" sleeve), dark where
  they face the light, and facets. Chrome, Safari and every other texture were never affected; desktops on Windows and
  Linux, which transcode to BC7 or BC1 too, would have shown the same.
- **Brighter overall in Firefox?** No: the earlier comparison pictures were at different zooms (the wheel steps differ).
  At the same camera Firefox and Chrome now differ by at most 1 level in any 24-pixel block, room included.
- **The fix, at the source:** the packer (`tools/manikin-build/pack.ts` `blockAlign`) makes every texture whole blocks at
  both parts' largest level, resampling a tiling map across its wrapped edges, and refuses to write anything else; the
  two maps are now 1024 × 1008 and 1024 × 1024 (`pack.ts --shared-maps`, recorded in both packages' PROVENANCE.json).
  Scenes pinned to an earlier build still name the old maps, so the person's KTX2 loader (`avatar.ts` `PartsLoader`)
  transcodes a texture that came out as a block format of a size WebGL refuses again to plain RGBA (about 5 MB more GPU
  memory per map, only in such a browser and only for such a file). In Chrome and Safari neither path changes a thing but
  the weave maps' 1.3 % and 0.2 % resampling: Chrome's picture of the pair before and after differs in 0.7 % of its pixels
  by more than 4 levels (the weave's threads shifted), invisibly.
- **Guards.** `tools/manikin-check.ts`: every KTX2, stored and joined, in whole 4 × 4 blocks. `tools/room-browsers-check.ts`
  (in `bun run check`): the pair from the owner's viewpoint in both lights, in Chrome, in Chrome offered only Firefox's
  texture formats (it then takes exactly Firefox's path: the same 48.8 % of blocks wrong before the fix, the same refusals),
  and in Firefox and WebKit when Playwright's builds are installed; it fails on any refused texture upload or a picture
  that differs from Chrome's. Before the fix it failed: 48.8 % (lighting view) and 42.3 % (daylight) of the blocks off by
  up to 166 levels; after it, none off by more than 1.
- **Cost:** none. The release (26f3a8d) and this change alternated twice on the same machine within one quarter hour
  (headless Chrome, the demo with four people and nine live screens, 1470 × 790 at DPR 2, 6 s orbits): default view,
  lighting view 58.0–59.7 → 57.9–59.6 fps; daylight 57.4–59.4 → 59.0–59.3; zoomed in on the pair, lighting view 57.0–58.4
  → 56.7–58.3; daylight 58.0–59.6 → 57.9–59.6; p95 16.8 ms in every run. The GPU timer at the pair, pixel ratio 1:
  17.25–17.26 → 16.84–16.98 ms.
- **Review:** round F1 (`work/lighting/firefox/packet-ff-r1/`, not committed): an independent designer compared Firefox
  and Chrome side by side at eight cameras (the owner's viewpoint and a wider one, the pair at 1.5–3 m, the seated
  operators at 1.6 and 4 m), still and moving, in both lights: the people identical in the two browsers, no blotches,
  faceting or see-through cloth, still and moving alike (one difference was a selection the capture's drag left on a
  joystick in Firefox; gone without it). Round F2 (three browsers, the monitors' backs added) found the far field's arc on the monitor backs (fixed above) and
  selections the capture's drags had left. Round F3 (`packet-ff-r4/`, 44 triptychs: Firefox, Chrome, WebKit; eleven
  cameras, still and moving, both lights): **pass**: the three browsers identical in tone, texture, shading, shadows and
  highlights; no blotches, see-through cloth, strips, seams or glows; still and moving alike. The designer's other findings are the
  same in every browser and older than this change: grey-lavender skin in shadow under the lamps, hard hair edges, the
  raised arm's cuff and shoulder, weak contact shadows under the standing pair, almost black hair and shirt backs from
  behind under the lamps.
- **Safari's engine:** WebKit (Playwright's build, on the Mac's GPU) takes Chrome's texture path (ASTC and ETC2) and was
  never affected: before and after its pictures change exactly as Chrome's do (the weave's threads), and it matches Chrome
  within 1 level per block.

## The monitors' backs: a screen lit its own housing

The owner, in Safari the same day: "some weirdness at the edges of the monitors": the back of a station's curved monitor
showed a bright cream strip down each side. Switching lights off one at a time: only the monitor's own screen light made
them (with every other light off they stayed, with it off they went), in their colour the mean colour of its live
picture. A screen's light is a flat rectangle at the middle of its sheet's depth (`room-assets-renderer.ts` `screenLight`:
the box centre, 1 cm forward); the stations' monitor is curved, 9.8 cm deep from its middle to its edges, so the curve's
edges and the housing's back behind them stood up to 4 cm in front of the light's plane, and the plane test that keeps a
light off what is behind it let it light them. Not new: the same in a build of 1b43092 and since the screens had lights,
in every browser. **Fix:** an area light lights nothing less than `[area] own_depth` (6 cm) in front of its plane inside its
rectangle grown by `own_margin` (3 cm): its own sheet and housing (`light-chunks.ts`, one test before the integrals). The
light stays where it was, so its light on the operator, the desk and the room is unchanged: Chrome's pictures of the pair,
the operator's face over the monitor and the desk's screens are identical before and after (at most 1 level; elsewhere only
the live pictures' own movement differs); only the monitors' backs change.

The designer's second review then found a curved hard-edged arc down the same monitor backs under the lamps, in all three
browsers. Not the housing: with every area light integrated exactly (`far_field` raised to 100) it was gone. It was the
switch, new in 420e211, from the exact integral to the far field's sphere light, where the wall display's far field begins
(2.3 m from it); on a receiver at a grazing angle the two differ by up to 30 levels. The far field now fades in between
1.0 and 1.25 diagonals (`[area] far_blend`), in a block of its own before the integrals: no measurable cost (the GPU timer at the pair: 16.7–16.9 / 38.0–38.2 ms at pixel ratio 1 / 2, against 16.8–17.0 / 38.0–38.7 without it); a band beyond 1.25, or one block shared with the far field, had cost 1.7 / 4–7 ms: the monitor back then differs from the all-exact picture by at most 1 level
on average (0.4 % of pixels by more than 4).

## The lights

| Light | Where | Shadow | Notes |
|---|---|---|---|
| Room key (directional) | `room-orbit-renderer.ts` | 2048², fitted to the room (≈ 4 mm texels in the small room, the demo then; was ±longest side, 7.8 mm), bias 4 mm, normal offset 8 mm, filter radius 2 texels | daylight 2.3, lighting view 0.2 |
| Sky (hemisphere) and environment | same | – | daylight 1.12 / 0.62, lighting view 0.175 / 0.125 (0.07 / 0.05 until 2026-12-02) |
| Ceiling downlights (spot) | same, `buildCeiling`, lighting view only | one **shared** map straight down over the room (below) | at most 12 lights for any grid or list of positions; 12 per light at intensity 1 for a 3 × 2 grid (9 until 2026-12-02) |
| Desk lamps (spot, from the asset's `lamp` nodes) | `room-assets-renderer.ts` | 512², normal offset 6 mm, radius 2.5 texels; since 2026-12-01 only the first two lamps of a scene, in its order, cast a shadow of their own (`[lamp_shadow] count`); the others still light | the canopy's two downlights over the desk top |
| Screens' glow (area light per lit screen) and light strips | same | – | 5 nits per screen; a live page's mean colour |
| The people's own soft key | `person/shaders.ts` `PERSON_KEY`, per person | – | from the camera's side and above (REVIEW-11); lighting view 0.35 of its daylight strength |

**The ceiling's shared shadow.** The lighting view's strongest light, the ceiling downlights, cast no shadow before: the rigs
and the people floated. One map per downlight would cost a texture unit each (the people's materials are near the limit of
16). They now share one: a second shadow-casting directional light, of no light of its own, straight down over the room
(`light-chunks.ts` `CEILING_SHADOW`; since 2026-12-03 it is always there and its map is drawn only while the downlights are on). A point
looks into it twice: blockers within 0.3 m above it shade it fully (a platform's edge, shoes on the floor), higher ones a
third (the spread-out shadow of a 0.3 m disc 2.8 m up, which one straight-down map cannot draw). Only surfaces facing up
take it (a wall below the wall display showed its column), and not the people themselves (grey spots under the eyes); they
cast it onto the floor.

**Two desks, four lamps, two shadows** (2026-12-01). With two operator desks in one scene the
lighting view asked for 17 texture units where a GPU gives a material 16, and warned on every frame: each desk's two
canopy lamps cast a shadow of their own, and each shadow map takes a unit. Now only the first lamps of a scene cast a
shadow (`runtime-lighting.toml` `[lamp_shadow] count = 2`, `room-orbit-renderer.ts` `lampShadows`); the others still
light. In the control-room demo that is 2 of 4 lamps ([F-35](../60-lessons/failures-and-fixes.md#f-35)).

## Brighter for demos (2026-12-02)

The owner, looking at the control-room demo: "a lot of the things in synergon are now too dark", and asked for slightly
brighter fabric on the chairs and the sides of the control station, a lighter pedestal for the rig, and a little more
light where needed, "to make it look clearer to identify things in a demo". The demo opens in the lighting view, so
that is where it was too dark: its fill (sky and environment, 0.07 / 0.05) had been set in the small 8 × 6 m room under
a 2.8 m ceiling, and the control room (13.2 × 12.2 m, 4 m ceiling, 4 × 3 lights) gets less ceiling light per square
metre, from higher up.

- **Light** (`runtime-lighting.toml`, where these numbers now live instead of in the code): the lighting view's sky and
  environment 2.5 times as strong (0.175 / 0.125), its key unchanged at 0.2 (more would draw daylight shadows across the
  lamps' pools); the ceiling lights a third brighter (12 instead of 9). Daylight is unchanged.
- **Colours** ([D-71](../20-decisions/decision-log.md#d-71)): the task chair's fabric `#1d2742` → `#4a5c80`, its
  shells `#33363b` → `#5a5e66` and armrest pads `#242528` → `#4a4c50`; the operator desk's end screens and the
  supervisor desk's modesty panel the same fabric; both desks' anthracite edges and frames `#3d4046` → `#5c6067`; the
  rig's upholstery `#2a2b2f` → `#4a4c52`, its deck `#1f2228` → `#4a4f57` and its plinth (until then the black plastic)
  a material of its own, `#3c4047`. The video wall, the displays and the people are as before.
- **Chosen by eye** from pictures of the demo (overview, two close views, eye height at desk B), first with the lights
  and colours changed live, then from the real build; daylight checked as well. Not reviewed by the independent designer.

![Before: the demo in the lighting view, close over desk A, the supervisor desk and a rig: the chairs, the desk's end screen and the rig's platform almost black](../img/lighting/demo-before-brighter.jpg)
*Before (2026-12-02, headless Chromium, lighting view, built-in screen pictures).*

![After: the same view: the chairs and the desk's end screen read as blue fabric, the rig's platform as grey under its white rim, the floor and walls a little lighter](../img/lighting/demo-after-brighter.jpg)
*After, the same camera.*

Scenes saved with the earlier builds of the rig, the desks and the chair keep their colours until those objects are
swapped to the new builds; the light changes for every scene at once.

## The light table (2026-12-03)

three.js builds every material's program for an exact number of lights. Daylight, the lighting view, every number of ceiling
lights and every desk had programs of their own. On a first visit, with nothing in the browser's or the driver's cache
(salted shaders, headless Chrome, M2, `work/campaign/d/switch.ts`, not committed):

| In the control-room demo | Before | Now |
|---|---|---|
| lighting view → daylight | 19 programs linked, shown after 2.8 s, longest frame 2,972 ms | 0 programs, shown after 15 ms, longest frame 19 ms |
| ceiling grid 4 × 3 → 3 × 2 | 43 programs, 9,682 ms | 0, 19 ms |
| a third operator desk | 25 programs, drawn after 3.9 s, 1,948 ms | 0, drawn after 37 ms, 19 ms |
| a fourth | 25 programs, drawn after 3.9 s, 1,980 ms | 0, drawn after 37 ms, 19 ms |

How (`viewer/src/light-table.ts`, `light-chunks.ts`, numbers in `runtime-lighting.toml` `[table]`):

- three sees the same few lights always: the sky, the key, the ceiling's shadow light, the two lamps that cast a shadow of
  their own (black ones in the places nobody uses) and one black area light, which brings the area lights' code and tables.
- Every other light (14 spot lights and 21 area lights in the demo) is in one uniform buffer, written once a drawing: 60
  places for spot lights, 160 for area lights, 14.3 of the 16 KB every WebGL 2 browser gives. The shaders' loops end at the
  number in use, so an empty place costs nothing, and more than twenty desks fit. There is therefore no growing of the table and no
  build for it. A light past the last place stays dark.
- The loops have a constant bound and a `break`: with the number itself as the bound the area lights cost 5 ms more a frame.
- The spot lights are one loop too, not one copy of the light model each: 26.6 / 15.5 ms of GPU time at pixel ratio 2 / 1 in
  the demo, written out 27.1 / 16.2.
- Where a point lies in the lamps' and the ceiling's shadow maps is worked out in the fragment. As varyings, three's way, these
  three cost every frame 1 to 2 ms, lit or not.

Frame cost (`bench()`, 1600 × 1000 window, the demo, content off, ms a frame with the GPU waited for, best of three; CPU part in
brackets):

| | Before | Now |
|---|---|---|
| lighting view, pixel ratio 2 / 1 | 32.1 / 21.4 (3.5) | 30.3 / 18.2 (2.4) |
| daylight, pixel ratio 2 / 1 | 14.2 / 11.3 (2.0) | 15.4 / 12.5 (2.1) |

Daylight costs 8 to 11 % more than its own, smaller programs did; the lighting view, which a demo opens in, 6 to 15 % less. Of the
campaign's 27 reference pictures 18 differ by at most one level everywhere; the other nine in 1 to 14 of their 4.4 million pixels by
up to 20 levels, where a shadow comparison falls on the other side of its threshold.

## The first look (2026-12-03)

A first visit waits for the browser and the graphics driver to build the programs of the view, seconds of work
([the timeline](timeline-and-performance.md#a-first-visit-2026-12-03)). `viewer/src/first-look.ts` is one program of 0.2 s
that draws the whole room meanwhile: the same lights, light table and shadows through the same chunks, every light evenly diffuse (no
highlights, no exact area lights, no table look-ups), the studio environment as eighteen numbers; the grid, the door's swings, lines and
the live screens' holes flat. Numbers: `runtime-lighting.toml` `[first_look]`.

- **When.** Only if the materials' own programs are not ready 0.3 s after they are wanted: a returning visitor never sees it (checked).
- **Never a person.** People keep their own path: somebody is left out until every program of theirs is there, at any distance, so
  no face without brows or lashes, no wrong hair, and the contact shadow comes with its person.
- **The cabling layer** of a link that opens with it comes with the full look, in the same fade (its glass floor, cables and equipment).
- **The change** waits until objects and people have come and nothing is being built (8 s at most); then the last picture of the first look
  fades in 0.6 s over the full one, once two whole drawings came within 50 ms of each other, while no pipeline is made. A camera move, a
  switch of the light or another size of the view ends the fade at once. With less motion asked for there is no fade.
- **How near it is:** mean difference to the full look 1.7 of 255 levels in the whole-room view, 1.3 in daylight, 1.6 to 4.2 in close
  views (an area light counts as four quarters, so that the wall display's cool light lies on the floor before it; `?look=first` on a local installation keeps it, for pictures). It lacks the highlights on metal and glass and the clear coat.

![The demo a first time](../img/lighting/first-visit.jpg)
*A first visit to the demo (headless Chrome, shaders new to the machine): the room after 0.7 s, the first person after 5.8 s, everybody
after 8.7 s, then the fade to the full look.*

## The material tricks

All in three's shader chunks, patched once for every material of the page (`viewer/src/light-chunks.ts`), or in the
person's own materials (`person/shaders.ts`, `person/materials.ts`):

- **Area lights:** nothing behind the light's plane; beyond `far_field` (1.25) diagonals the light is a sphere of the same
  power shaded by the material's own model, its irradiance the far-field form factor A cos cos / π(d² + diag²/6) (within
  1 % of the exact integral of a rectangle square-on from one diagonal out: `light-chunks.test.ts`), its highlight widened by
  the light's apparent size (α + r/2d). From `far_blend` (1.0) to `far_field` diagonals the exact integral fades into the
  sphere (a hard switch drew an arc where they differ: below). Nothing within `own_depth` (6 cm) in front of the light
  inside its outline: its own screen and housing. A clear coat's own third integral only within one diagonal.
- **Spot and point lights** whose cone or range does not reach a point are not evaluated there (three evaluated every light
  everywhere with a zero colour).
- **The person's soft shadow** (contact-hardening, lab `studio.ts`) for the directional key only, in its real frustum
  (`setKey` passes it before every render); cloth facing away from the key skips the filter (it gets no direct light there;
  the skin's wrapped diffuse still needs it to −0.5).
- The person's skin (wrapped, colour-shifted diffuse, back-scatter, blended normals), crease occlusion, the lighting view's
  skin and garment adjustments: unchanged ([several people](several-people.md#the-peoples-look-in-the-room)).

## What it costs

`bench()` (`__synergonView.bench`, now with the GPU timer read back), lighting view, content off, 1470 × 790:

| | before | after |
|---|---|---|
| default view, pixel ratio 1 / 2 (GPU) | 15.6 / 28.0 ms | 11.8 / 18.4 ms |
| the standing pair filling the view (1.9 m), pixel ratio 1 (GPU), full look | 37.8 ms | 23.6 ms |
| of it the area lights | 23 ms | 10 ms |
| of it the key's soft shadow on the people | 5.8 ms | 2.2 ms |

Orbiting with `tools/live-orbit-measure.ts` (removed 2026-12-05; today [`tools/live-measure.ts`](timeline-and-performance.md#how-to-measure)) (headless Chrome, 1470 × 790, DPR 2, the demo with its nine live screens, one
Leitbild run, 6 s drags):

| | before (with the quick look) | after |
|---|---|---|
| default view, lighting view | 57.3 fps, p95 16.8 ms | 57.4–58.1 fps, p95 16.8 ms |
| default view, daylight | 58.3 fps, p95 16.8 ms | 56.9–58.4 fps, p95 16.8 ms |
| zoomed in on the standing pair (orbit, zoom 4), lighting view | 57.4 fps, p95 16.8 ms | 55.9–57.2 fps, p95 16.8 ms |
| the same, daylight | 57.1 fps, p95 16.8 ms | 57.0–58.1 fps, p95 16.8 ms |

Cold startup of the same demo (local, `tools/startup-measure.ts`, median of 3): every model drawn 418 → 414 ms, lighting
view on 208 → 191 ms, operator seated 1.10 → 1.12 s, ready 1.58 → 1.65 s (within the runs' spread).

A moving camera at pixel ratio 1.5 or 2 instead of 1: the default view holds 57.9 fps at 2, the zoomed pair drops to 42
(1.5) and 29 fps (2), all of it the people's fragments; so the moving camera keeps ratio 1.

## The shadow maps' colour picture (2026-12-03)

three.js draws a shadow map into a render target of its own: a depth map, which the shaders sample, and beside it a colour
picture of four bytes a texel, which the depth pass writes and nothing ever reads. The key's and the ceiling's maps are
2,048 × 2,048, so each carried 16 MB on the graphics chip for nothing (found by the WebGL ledger of a phone-sized WebKit,
[the room's memory](room-memory.md)). Since 2026-12-03 every
casting light is given its target at the moment three would make its own, in the drawing whose shadow pass draws it
(`viewer/src/shadow-target.ts` `leanShadows`, from the scene's `onBeforeRender`; three keeps a map a light already has): the depth
map exactly as three makes it for a directional or spot light and the PCF filter, the colour picture one byte a texel. Not earlier:
a map not yet drawn into has nothing on the chip, three then binds a colour texture to the shadow sampler, and Chrome refuses every
draw that samples it. A first version made the maps with the lights, and a scene of one's own, which opens in daylight and never draws
the ceiling's map, was drawn empty ([F-38](../60-lessons/failures-and-fixes.md#f-38)). A map nobody draws (the ceiling's in daylight)
is still not made at all. The shader queue warms its pipelines on a target of the same kind. The maps' sizes are unchanged, and so is every pixel in Chrome
(pictures before and after, both lights; WebKit within its own run-to-run spread, [the room's memory](room-memory.md#measured-2026-12-03)). On the chip the room's textures went from 149.6 to 124.1 MB.
`viewer/src/shadow-target.test.ts` holds the depth map against three's own source, so a three.js update that makes it otherwise
fails the tests.

## Still open

- The people's fragment cost at close range (13 area lights through the skin's and the cloth's full model, 8 spot lights):
  a person filling the view costs about 20 ms per frame at pixel ratio 1. A lighter far-field model for the people, or
  fewer, merged lights per desk (a visible change), are the next levers.
- The garments have no tangents: their normal maps and weave use per-triangle frames from screen derivatives, which can
  read as facets under a grazing light.
- The people's own key comes from the camera's side, so their shading turns with the camera while the room's does not
  (the designer's REVIEW-11 choice).

## The review

An independent designer judged a packet of 13 cameras, each still and mid-move, in the lighting view and daylight
(`work/lighting/packet-r1/`, not committed; review L1), and a frame strip across one drag and its stop at the owner's
viewpoint (`work/lighting/strip/`; review L2). **L1:** the faceted, blotchy shirt shadows, half-black caps and hard stepped
shadows are in none of the 52 pictures; every mid-move frame matches its still in light; all four people stay at L4− at
working distance in the lighting view, no regression against [REVIEW-P5](several-people.md#the-visual-review); the
standing man reads as pointing at the screen (from the owner's viewpoint his hand comes straight at the camera: the
screens are behind it). **L2:** no frame of the strip differs from the still in shadow shape or tone; the switch back to
sharp changes sharpness only. Condition: the same strip on the public site after the release, before the owner is told
it is fixed. Still open (close views, not passed): a grainy shadow edge on the rig's pillar cap at 0.8 m, a blocky speckle
on the man's cap crown at 0.5 m, the listener's hair reading auburn under the lamps, Operator A's open fingers above the
grip. (The ceiling downlight discs that drew over the operators' heads in the room-wide orbit view were removed on
2026-11-30 at the owner's request: the ceiling lights still shine, their fixtures are not drawn.)
