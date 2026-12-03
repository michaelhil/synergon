---
title: The clean-up and performance campaign of December 2026
tldr: What four releases on 2 and 3 December 2026 changed, measured against the code they started from; where the 10 to 20 times the owner asked for was reached and where not; what was never tested; and the decisions left to the owner.
status: living
updated: 2026-12-03
tags: [results, performance, measurement, review]
---

# The clean-up and performance campaign of December 2026

## TL;DR

- Ten audits, a plan, an adversarial review by fresh agents, a second plan, and releases A to D, all live on 2026-12-02 and 03 ([request](../10-request/original-request.md), [D-72](../20-decisions/decision-log.md#d-72) to [D-75](../20-decisions/decision-log.md#d-75)).
- **The target of 10 to 20 times was reached in three places, not everywhere:** the room on a first visit (about 17 times sooner), the bytes one change costs on the live channel (about 100 times fewer) and the server's stored library (about 20 times smaller).
- Elsewhere 1.3 to 8 times; a returning visitor gains 1.5 times at most, and a frame in daylight got 8 to 11 % dearer.
- About 3,800 fewer lines of code in all (183 code files: 7,479 added, 11,271 removed). Release C, with the retired single-station product, took out the most; the other releases added.

## Measured

The code the campaign started from (`0a719a8`) against the live release D (`f862ee9`), served from the same Mac (M2, mains), in turn, on the control-room demo, live content off,
1600 × 1000 at pixel ratio 2. The Mac was busy with its own indexing in both (load about 20). Scripts under `work/campaign/final/` (not committed).

| | before | after | |
|---|---|---|---|
| First visit, nothing cached (3 rounds): all seven people there | 12.2 s | 8.8 s | 1.4 × |
| … everything finished (the full look) | 12.2 s | 9.7 s | 1.3 × |
| … longest time without a frame | 3.77 s | 0.45 s | 8.5 × |
| … all frames over 0.1 s, together | 9.9 s | 4.8 s | 2.1 × |
| Returning visit (5 rounds): all seven people there | 2.30 s | 1.57 s | 1.5 × |
| … first person there | 0.75 s | 0.79 s | none |
| Whole browser's memory, demo open (2 rounds) | 1,831–1,849 MB | 1,007–1,015 MB | 1.8 × |
| Array buffers | 353 MB | 100 MB | 3.5 × |
| Dragging an adjustment: frames in 2.5 s (2 rounds) | 45–46 | 112–115 | 2.5 × |
| … work per frame | 55 ms | 10 ms | 5 × |
| Someone else's move, nothing selected: work on the page | 35 ms | 18–19 ms | 1.9 × |
| … with a station selected | 49 ms | 21 ms | 2.4 × |
| Turning the view | 60 frames a second | 60 | none |

Measured in the releases, not repeated at the end: the room on the screen of a first visit 9.5 → 0.6 s (release D against release C's code; the mark did not exist before), a third desk
1.95 → 0.03 s, one change on the live channel 13,090 → 130 bytes, and, with a library like the server's, the archive 806 → 40 MB, its start 1.1 → 0.19 s and its memory 346–387 → 105 MB.

## What changed

| Release | Live | In short |
|---|---|---|
| A | 2 Dec, 22:20 | open pages come back after a restart; the live channel compressed; edits and drags touch only what they change; eight faults on the public site; a check leaves a receipt that a release needs |
| B | 3 Dec, 00:02 | the people share one model and its textures; only the live release stays on the server; scenes follow the current asset builds and unused ones are deleted |
| C | 3 Dec, 00:44 | the single-station product is deleted; `person.report` gives its report for scenes |
| D | 3 Dec, 04:31 | a first visit: a fixed light table, a build queue, a first look of the room |

## Corrections to the first report

- "541 requests" was about 150 transfers, 368 answers from the cache and 23 addresses inside the page. "380 MB of heap" counted the 353 MB of buffers twice.
- The first baseline (`5405363`) was four hours older than the code the campaign changed: people who breathe and blink came between. They cost a resting page 3 to 4 ms a second, before and after alike.
- Dropped after the review: an append-only log for scenes, a patch protocol on the live channel, and a new agent protocol instead of MCP ([D-72](../20-decisions/decision-log.md#d-72)).

## Not reached, not tested

- A first visit still takes 9.7 s to the full look and about 6 s to the first person; a link that opens on a face shows an empty chair for about 7 s.
- No phone, no Windows computer, no real Safari; a visible window only for a few first visits behind others. The new light loop on Windows' graphics system is the open worry.
- Little fingers still drifted open with every re-pose at release D. Fixed and released on 2026-12-03, after release E: [the little finger](../50-implementation/several-people.md#the-little-finger-that-kept-opening).
- The server's memory on the host itself was not measured, only a library like it on the Mac.
- Dark ragged fringe under one monitor in the first look; the matt chair base there.

## Left to the owner

- The old data of the retired product, which nothing reads. (Decided 2026-12-03: the safety copy of the project folders that release B made is deleted for good, once the housekeeping is `done`; release E does it.)
- `tools/manikin-build/` (about 14,300 lines, only needed to rebuild the people) and the clay figure: keep or take out.
- A backup of the server's data, and an admin step on the host for cache headers.
- Whether a scene link should give access to its whole workspace; whether the shared example should be read-only.
- What a visitor who only reads the homepage should download ahead (11.4 MB today).
- Whether a saved picture needs the clothing credit; which of the interface's modes may be merged.
- The gaze rule: for two people of the demo the server's eye point and the drawn one are 46 to 57 mm apart (by the server's solver, not confirmed in a browser). Recommended: the pose as drawn. It changes some measured values.
