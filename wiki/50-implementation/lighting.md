---
title: The light in the 3D view
tldr: Every light, shadow and per-material lighting trick of the scene viewer, what each costs and why it is set as it is. Since the review of 2026-11-29 the people draw one look whether the camera moves or not, their soft shadows work in the key light's real frustum, the screens' area lights are exact only near them, and the ceiling lights share one shadow.
status: draft
updated: 2026-11-29
tags: [viewer, rendering, performance, manikin, lighting]
---

# The light in the 3D view

## TL;DR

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
- **Numbers:** `assets/manikin/params/runtime-lighting.toml` (the room's light), `runtime-person.toml` `[shadow]`,
  `[look]`, `[standing.contact]` (the people's).

## The lights

| Light | Where | Shadow | Notes |
|---|---|---|---|
| Room key (directional) | `room-orbit-renderer.ts` | 2048², fitted to the room (≈ 4 mm texels in the demo room; was ±longest side, 7.8 mm), bias 4 mm, normal offset 8 mm, filter radius 2 texels | daylight 2.3, lighting view 0.2 |
| Sky (hemisphere) and environment | same | – | daylight 1.12 / 0.62, lighting view 0.07 / 0.05 |
| Ceiling downlights (spot) | same, `buildCeiling`, lighting view only | one **shared** map straight down over the room (below) | at most 12 lights for any grid |
| Desk lamps (spot, from the asset's `lamp` nodes) | `room-assets-renderer.ts` | 512², normal offset 6 mm, radius 2.5 texels | the canopy's two downlights over the desk top |
| Screens' glow (area light per lit screen) and light strips | same | – | 5 nits per screen; a live page's mean colour |
| The people's own soft key | `person/shaders.ts` `PERSON_KEY`, per person | – | from the camera's side and above (REVIEW-11); lighting view 0.35 of its daylight strength |

**The ceiling's shared shadow.** The lighting view's strongest light, the ceiling downlights, cast no shadow before: the rigs
and the people floated. One map per downlight would cost a texture unit each (the people's materials are near the limit of
16). They now share one: a second shadow-casting directional light, of no light of its own, straight down over the room
(`light-chunks.ts` `CEILING_SHADOW`; it lives in the ceiling's group, so it exists exactly when the downlights do). A point
looks into it twice: blockers within 0.3 m above it shade it fully (a platform's edge, shoes on the floor), higher ones a
third (the spread-out shadow of a 0.3 m disc 2.8 m up, which one straight-down map cannot draw). Only surfaces facing up
take it (a wall below the wall display showed its column), and not the people themselves (grey spots under the eyes); they
cast it onto the floor.

## The material tricks

All in three's shader chunks, patched once for every material of the page (`viewer/src/light-chunks.ts`), or in the
person's own materials (`person/shaders.ts`, `person/materials.ts`):

- **Area lights:** nothing behind the light's plane; beyond `far_field` (1.25) diagonals the light is a sphere of the same
  power shaded by the material's own model, its irradiance the far-field form factor A cos cos / π(d² + diag²/6) (within
  1 % of the exact integral of a rectangle square-on from one diagonal out: `light-chunks.test.ts`), its highlight widened by
  the light's apparent size (α + r/2d). A clear coat's own third integral only within one diagonal.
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

Orbiting with `tools/live-orbit-measure.ts` (headless Chrome, 1470 × 790, DPR 2, the demo with its nine live screens, one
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
grip; in the room-wide orbit view the ceiling downlight discs draw over the operators' heads.
