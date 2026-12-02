---
title: What a person reaches and has room for
tldr: The command person.report gives, for people at stations, in task chairs and standing, the eye, the sight lines, the reach as a share of the arm's length and the clearances of thighs, knees, hips, head and feet, computed on the server from the solve the page draws. With the rig's numbers for the three presets and where each number comes from.
status: living
updated: 2026-12-02
tags: [commands, agents, people, server, ergonomics, implementation]
---

# What a person reaches and has room for

## TL;DR

- `person.report` reads a scene and answers for one, several or all people: the command, its arguments and its reply are on
  [remote commands](../80-reference/remote-commands.md#what-a-person-reaches-and-has-room-for).
- The numbers are the ones the person's solver and its bindings give: `ergonomics()` of `shared/person-model.ts` at a station,
  the chair binding's report in a [task chair](seated-in-a-chair.md), the standing solve for a
  [standing person](several-people.md). `shared/person-report.ts` groups them, says them in words and says what does not apply.
- **No browser needed.** The server runs the person's own solver and the rig binding, the code the page runs.
- It came with the single-station product (2026-11-25) as that product's report of the person in the seat, and moved to scenes
  on 2026-12-02 before that product was deleted: same solve, same numbers (*tested*, `server/person-report.test.ts`).
- **Not shown:** that any of it is right. The numbers rest on the rig's photo-estimated sizes and the survey's body. The gaze
  cone is a reporting convention quoted from memory, not an assessment; the [viewing check](assessment.md) is the one with sources.

## Aims at a station

A target belongs to the rig: "left pedal" is a part, a person's own left foot is not.

Targets can be parts or reference points. A part means the centre of its physical bounding box. For an assembly, the solver uses the bounds of its posed parts. A named `D_` or `S_` point uses its frame origin. “Little monitor” and “small screen” select the touchscreen's active centre. Ambiguous names list the candidates, and unknown names offer suggestions. Each target moves with the current rig adjustment.

The report gives for a gaze whether both modelled visual axes reach the target within the angular tolerance (alignment, not visual
occlusion), for a pointing hand the gap and the direction of the index finger, for a touching hand the gap when it falls short, and for
hands the reach share: shoulder to target over the arm's length through to the estimated index tip. Tolerances are in
`runtime-person.toml` `[operator.aim]`.

## The three presets

The three percentile presets are the package's own presets with their exact values, so the page, the package and the
commands agree (the coordinator's decision of 2026-11-25): a stature percentile with the survey's build for it, the usual
ergonomic convention.

| Preset | Package preset | Body | Collision capsules |
|---|---|---|---|
| P5 woman | Small woman (stature P5) | 1525 mm, 58.3 kg | yes: the body matches the lab's baked person F05 |
| P50 man | Median man (also the default person) | 1756.2 mm, 85.5 kg | yes: matches M50 |
| P95 man | Tall man (stature P95) | 1870 mm, 96.6 kg | derived from its shape weights (`body-fit.ts`) |

The lab's tall heavy test body (`M95H`, 1869 mm, 115 kg) is a preset of the package by that name, kept for clearance worst
cases; it is not "P95 man". A body that is not one of the baked persons (P95 man, any slider body) gets collision capsules
derived from its shape weights by MV-rig's `viewer/src/person/body-fit.ts`, so every clearance is measured for every body;
the report names the capsules' source (`clearance.body_capsules`).

## The numbers, for the three presets

The rig as photographed, back on the backrest, hands on the grips, feet on pedals 1 and 3 (`person.report`, computed 2026-11-25 to 12-02 on rig edition 1);
the last column is the tall heavy test body, by its name. The M95H column equals the binding's in
[Three people in Rig B](../70-results/people-in-rig-b.md); P5 woman and P50 man differ from that page's F05 and M50 by at most
2 mm of stature and 0.5 kg, and their numbers by about a millimetre.

| | P5 woman | P50 man | P95 man | M95H |
|---|---|---|---|---|
| Eye above the cushion, m | 0.700 | 0.793 | 0.835 | 0.839 |
| Main monitor: distance, m; centre below the eye, °; off the normal, ° | 0.884; −4.3 (above); 7.8 | 0.860; 1.8; 1.7 | 0.858; 4.6; 1.1 | 0.851; 4.9; 1.4 |
| Main monitor's top edge above the eye, mm | 235 | 142 | 100 | 97 |
| Monitor centre inside the gaze cone (0–30° below horizontal, ±15° sideways) | no | yes | yes | yes |
| Touchscreen: distance, m; below the eye, °; to the right, ° | 0.809; 27.4; 31.8 | 0.840; 33.6; 32.8 | 0.856; 36.3; 33.3 | 0.858; 36.5; 33.3 |
| Grips, share of the arm's length (left, right) | 0.84, 0.84 | 0.77, 0.77 | 0.74, 0.74 | 0.73, 0.74 |
| Knee crease behind (+) the seat's front edge, mm: solved body; survey estimate | −102; −24 | −8; +32 | +28; +66 | +30; +79 |
| Thigh to the left joystick base; lever, mm | 109; 165 | 41; 86 | −3; 23 | −13; 13 |
| Hips to the pods (left, right), mm; survey hip room each side, mm | 26, 28; 56 | 2, 3; 58 | −17, −16; 49 | −27, −26; 31 |
| Head to the nearest part (the headrest), mm | 22 | 35 | 37 | 43 |
| Feet short of the pedals, mm | 116 | 0 | 0 | 0 |

The whole main monitor is outside the cone for everyone: its ends are about 35° to each side. A report takes 15 to 40 ms
on the server (one solve; more under load), then comes from a cache until the person or the rig changes.

### Where each number comes from

| Group | Source |
|---|---|
| Eye | The solved pose: the rig binding, then the still the page shows. The seat-height rule is the survey sitting eye height (shape measure `eyeheightsitting`) less the cushion's compression (`seat.eye_cushion_compression`). |
| Sight | `S_mon_screen` and `S_ts_screen`, posed, and the active areas' sizes (`monitor.active_arc`, `active_height`, `radius`; `touchscreen.active_width`, `active_height`). The curved screen's side edges come toward the viewer by the arc's sagitta. The cone is `[queries.sight]` in `runtime-queries.toml`. |
| Reach | Shoulder from the solved pose; the grips `D_grip_axis_L/R`; arm length = upper arm, forearm and hand to the grip point. |
| Thighs, hips | The body's collision capsules (a baked person's fit, or derived from the shape weights) against the parts (`C_joy_base_*`, `C_joy_lever_*`, `C_pod_shell_*`), posed. This is an upper bound on any overlap. The survey cross-check is half of (the pod gap less `hipbreadthsitting`). |
| Knee | `D_seat_front` and `D_backrest_ref`; the crease from the solved knee less the thigh's radius; the survey estimate is 0.81 × `buttockkneelength`. |
| Head | A sphere about the person's head centre (`anchors.head_centre`), radius 0.5 × `headlength` (`[queries.head]`), against the boxes of the headrest, the monitor, its stand and the touchscreen. The cap, its brim, the glasses and the headset are not counted. |
| Feet | The solved legs' reach to the heel rest and the pedal faces. |

## How the server gets there without a browser

The server reads each package's manifest (shape model, joint deltas, survey measures, baked persons' fits, hand poses) and the skeleton nodes in its GLB. It never reads the meshes, textures or shape files.

It builds the rest skeleton for the body exactly as `avatar.ts applyShape` does: 5 µm from the lab's fixtures. It runs `viewer/src/person/operator.ts` and `rig-binding.ts` in Bun, then the still at the runtime `still_time` that a still view shows. The pitched screen uses a box aligned to its face for arm and finger clearance. Other parts use posed bounds and the body uses collision capsules. Fingertip locations are estimated from the skeleton.

- **Live views.** The page's idle motion moves the drawn eye by a few millimetres, up to about 1 cm near a person
  ([the people move](several-people.md#the-people-move)). Measures are of the still pose.
- **Other postures.** At a station, postures other than operating are dof poses and clips that only the browser applies. The
  server reports the operating posture and says so first.

The server bundle (`tools/dist.ts`) may take these files besides `server/` and `shared/`: the solvers and bindings under
`viewer/src/person/` that are plain TypeScript without three.js, and the run-time records `assets/manikin/params/runtime*.toml`.

## Files

| File | What |
|---|---|
| `shared/person-report.ts` | the report's groups, words, sources and what does not apply |
| `shared/person-model.ts` | packages, bodies, the seated solves, the station's ergonomic numbers |
| `shared/person.ts`, `shared/person-state.ts` | a person's look, body and posture; the solves kept in memory |
| `server/room-model.ts` `personReport` | the command in a scene: who, the scene around them, names |
| `assets/manikin/params/runtime-queries.toml` | the gaze cone, the head sphere, the cache size |
