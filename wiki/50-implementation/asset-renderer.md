---
title: The asset renderer
tldr: The page and the tools that make every picture of a single asset - contact sheets, groups, colour-coded parts, photo comparisons, joint limits - in headless Chromium, with the lighting it uses and why, and the one pose function it shares with the generator. A tool, not part of the release.
status: living
updated: 2026-12-02
tags: [renderer, tools, implementation, typescript]
---

# The asset renderer

## TL;DR

- `bun run render` draws one built asset alone on a plain stage and writes pictures: contact sheets, groups, colour-coded
  parts, outlines on the photographs, joint limits. Reviewers and agents judge an asset by them, and the wiki's model
  pictures come from them. Sets, options and times: [tool reference](../80-reference/tools.md#render-sets).
- The page is `viewer/index.html` with `viewer/src/app.ts` and `viewer/src/engine.ts`, served by `tools/serve.ts` and driven
  through `window.viewer`. It is not in the release. `bun tools/serve.ts --asset <id>` opens it by hand to turn an asset round.
- The product's 3D view is the scene viewer ([scene editor](room-layout.md), [the light in the 3D view](lighting.md)): another
  renderer, with other lighting. Only the model files, `shared/pose.ts` and the person module (`viewer/src/person/`) are common.
- `tools/person-packet.ts` uses the same page for the review pictures of people (`?person=<manifest>`, `viewer/src/person/index.ts`).

## The exposure correction

The round-1 reviewer measured lit white surfaces at 244–249 of 255 against 150–160 in the photos: the
white shell looked like flat paper, which "hides the form the builders did model" (finding R1,
[F-20](../60-lessons/failures-and-fixes.md#f-20), [L-23](../60-lessons/lessons-learned.md#l-23)).
The lighting was retuned the same day:

| Setting | Before (`look=previous`) | After |
|---|---|---|
| Exposure | 1.0 | 0.78 |
| Environment light | 1.0 | 0.6 |
| Key light, fill light | 2.6, 0.5 | 2.0, 0.3; key moved further behind the operator |
| Tone curve | three.js "neutral" | own curve: straight up to 0.6, then a soft shoulder; nothing taken away near black, so leather, deck and matte plastic stay apart |

Result (*measured*, mean of R, G, B per material, 0–255): three-quarter view, lit white
223–231 (median 221), shaded white 164, 0 % clipped; rear view, lit white 201–225 (median 190),
shaded 125, 0 % clipped; leather 61–63, black plastic 33–44, deck 59–74. The round-2 reviewer, with its
own method, measured lit white at 190–200 (median), 95th percentile 227, no pixel at 250 or above.
The materials were retuned separately by the structure modeller (matte black plastic, lighter satin
leather, anti-glare screens).

![The rig with the previous lighting](../img/viewer/exposure-before.jpg)
*Before: the earlier lighting (`look=previous`). The white shell and columns are nearly uniform.*

![The rig with the new lighting](../img/viewer/exposure-after.jpg)
*After: the same view with the new exposure and tone curve. Facets, bevels and roundness of the white parts show.*

## One pose function

- `shared/pose.ts` is **the** definition of how a joint value becomes a transform. The generator uses it to write the model file
  at the neutral pose; the asset renderer, the scene viewer and the server use it to pose. The planning trials had three
  slightly different conventions in three codebases.
- `bun run check` compares it with the independent Python reader on 96 poses ([C-13](../40-method/checks.md#c-13)): largest
  difference 2.4e-8.
- The page is TypeScript, bundled with three.js in memory in about 0.1 s and again when a file under `viewer/src` or `shared`
  changes ([D-29](../20-decisions/decision-log.md#d-29)).

## Known limits

| Limit | Status |
|---|---|
| Frame rate and exposure were measured only in headless Chromium on one Apple M2, capped at 60 fps | not verified on other devices ([I-15](../60-lessons/ideas.md#i-15)) |
| The eye points do not move with the backrest's recline: they are placed for the photographed recline (`assets/rig-b/params/seat.toml`), so reclining the backrest does not move `view=operator` | open; a change to the asset (the eye riding with the torso line) |
| A hard shadow edge from the seat back falls across the cushion and can be misread as a facet | round-2 finding N7, open |
| Photo views (`cam=`) work only on the machine with the private camera file | by design |
| Pressed or lit states of buttons, key switch and emergency stop are not modelled | provisional in the [asset contract](../40-method/asset-contract.md) |
