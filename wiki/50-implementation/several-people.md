---
title: Several people in a scene
tldr: A scene holds several people, each seated at a station or standing on the floor with aims (look at, point at), addressed by id in the person.* commands, undone one by one and carried in saved and exported scenes (format synergon-room/2; older scenes migrate). The demo starts with four.
status: draft
updated: 2026-11-29
tags: [manikin, viewer, commands, scene-format, performance]
---

# Several people in a scene

## TL;DR

- **What:** a scene's `people` is a list. Each person has an `id`, a `label`, its body and look (`state`, as before) and is
  either **seated** at a station (`seat`: the station's instance id; one person per seat) or **standing** on the floor
  (`stand`: `x`, `y` in metres east and north, `heading` in degrees, 0 facing east and 90 north, the `release` whose person
  package draws it, and its `aims`).
- **The demo** (Open demo, `demo.open`, the first-run example) starts with four people, all in the light skin tone (the
  owner's choice): Operator A at Station A (median man, glasses and headset), Operator B at Station B (small woman, P5,
  headset), and two people standing at the front of the operator desk: a median man who points at the desk's left big
  screen and looks at it, and a median woman beside him who looks at the same screen. Their spots and headings are records
  of `assets/manikin/params/runtime-scene.toml`.
- **Measured, not drawn only:** the server poses a standing person with the same solver as the page
  (`viewer/src/person/standing.ts`), so `person.measure` gives a standing person's eye as well as a seated one's.
- **Not yet:** the designer passed the standing pair and Operator B at working distance in daylight only; see
  [the review](#the-visual-review) for what still blocks the lighting view and the close views.

## The scene format

`synergon-room/2` replaces the one `person` (`{host, state}` or `null`) of `synergon-room/1` with `people`:

```json
"people": [
  {"id": "operator-a", "label": "Operator A", "seat": "station-a", "state": {"style": "dressed", "sex": "male", "posture": "operating", …}},
  {"id": "standing-1", "label": "Standing person 1",
   "stand": {"x": 6.22, "y": 1.88, "heading": -15, "release": "rig-b@…#…",
             "aims": {"look": {"instance": "desk-a", "member": "S_big_screen_L"},
                      "right_hand": {"mode": "point", "target": {"instance": "desk-a", "member": "S_big_screen_L"}}}},
   "state": {"style": "dressed", "sex": "male", "posture": "standing", …}}
]
```

- A seated person's aims stay in `state.aims` with its station's member ids, exactly as before.
- A standing person's aims are `look` and `left_hand` / `right_hand` (`{mode: "rest"}` or `{mode: "point", target}`); a
  target is `{instance, member}` (an `S_` screen means its centre) or `{person}` (that person's eyes in its pose without
  aims). An aim at an asset or person the scene no longer has waits (the person looks ahead, the hand rests) and comes back
  with Undo, as a removed asset's screen content does.
- **Migration.** Every way in reads format /1 and migrates it: stored scenes and their history (`server/room-model.ts`
  `parseRoom`: the person becomes `{id: "operator", label: "Operator", seat: host}`, history entries under the key `person`
  become `person/operator`, so they still undo), project folders' named versions, and imported project files
  (`server/project-package.ts` `sceneShape`). Writing is always /2.
- **Honest refusal.** An installation from before several people refuses a /2 scene: a stored one as `unsupported_format`,
  an imported one as `newer_format` (the field `people` is one it does not know). The project file format stays
  `synergon-project/1`; the scenes inside carry their own schema.
- A standing person's `release` is a dependency of the scene like an instance's: exports embed or link it
  (`sceneReleases`), restore checks it.

## Commands

| Command | Does |
|---|---|
| `person.add {person?, label?, seat \| stand {x, y, heading}, …body and look, aims?}` | adds a person; without `person` an id `person-<n>` is chosen |
| `person.set {person, seat? \| stand?, label?, …body and look, aims?}` | configures or moves one person: `seat` sits it down at a free station, `stand` stands it up or moves it (omitted `x`, `y`, `heading` stay; `stand {}` stands a seated person up beside its station) |
| `person.remove {person}` | removes one person |
| `person.options {person? \| seat?, sex?, style?}` | presets, controls, tones and postures (a standing person: `standing`) |
| `person.measure {person?, to}` | the person's eyes (seated: the operating solve; standing: the standing solve) to a qualified point; `person` may be left out when the scene has one person |

- `person` takes an id, a unique label, or a station's id or label (the person seated there).
- Each person has its own undo key (`person/<id>`): undoing one person's change never touches another's.
- A station someone sits at cannot be removed (`occupied`, with the person named). At most 8 people per scene.
- The old `person.set {"host": …}` is gone; the agent guide (`/llms.txt`), the operating Skill and the MCP tool list
  (generated from `shared/room-commands.ts`) describe the new form.

## The standing solver

`viewer/src/person/standing.ts`, shared by the page and the server. It works in the package's dof space (the manifest's
`dofs`: joint, local axis, limits) and solves every step against the joints it moves, so no sign or axis is assumed and it
holds for every body. Numbers: `runtime-person.toml` `[standing.*]`.

1. **Base:** the package's relaxed stand (`packet.poses.RELAXED_STAND.dofs`, from the idle-stand take): weight on the right
   leg, the left knee relaxed.
2. **Turning toward a target:** for a pointing target to the side the pelvis (at most 15°) and the chest turn toward it, so
   the arm goes forward from the shoulder; for a look target far to the side the chest takes a share.
3. **Head and eyes:** the head turns and nods so that at most `comfort_deg × (1 − inside_share)` = 5° of the gaze is left
   to the eyes (the designer: the eyes within 15° of where the head faces); the eyes fixate the target
   (`Avatar.gaze` to the eyes plug-in). `report.eye_in_head_deg` says what is left.
4. **Pointing arm:** the index fingertip on the line from between the shoulder and the eyes (`eye_line_share` 0.8) to the
   target, at `reach_share` 0.88 of the arm's length, the finger along the line, the package's pointing hand; a
   Levenberg-Marquardt solve over shoulder, elbow, forearm and wrist within their limits (0.1–2 mm, under 1.5°).
5. **Hanging arms:** the forearm turned so the palm faces the thigh, the shoulder's swing so the palm is 4 cm from the side
   of the thigh (from the body's thigh circumference), fingers curled a little more than the relaxed stand's.
6. **On the floor:** the page puts the drawn soles on the floor (the avatar's ground rule); the server lowers the pose by
   the joint rule (the lower ankle at its rest height) for the eye; the difference is a few millimetres.

## In the viewer

- One figure per person (`room-view.ts`), posed one at a time, the first seated person first (cold startup), the others
  after it; a person whose target is another person is posed again once that one is drawn.
- People of the same package share their textures on the GPU (`Avatar` texture cache per renderer).
- **Each person's eye uniforms are its own** (`materials.ts` `eyeShell`, `opts.eyeUniforms`): one table for the page made
  every eye take the last-built tone's iris and the last-posed person's lids (the designer's REVIEW-P1 "iris regression";
  `eye-uniforms.test.ts`).
- People in the room now get their own soft key ([look], REVIEW-11), which the room had never set; in the lighting view
  at `[standing.contact] dim_key` of its daylight strength. A standing person stands on a soft contact shadow.
- **Plan:** a seated person's marker at its station as before; a standing person as shoulders, head and a nose tick toward
  the heading, selectable (Enter or a click) and dragged to move it (one `person.set`).
- **Panel:** a *People* list under the scene objects (a seated person opens its station's Operator card, a standing one its
  own panel: spot sliders, body, *Looks at*, the hands' *Points at*, *Sit down at*) and *Add a standing person*.
- **Operator's eye view:** the person seated at the focused or selected station, else the first seated person.
- Local installations expose `window.__synergonView` for checks and review pictures (`people()`, `eye(from, to, fov)`,
  `clearance()`, `bench()`).

## Checks

- `server/room-people.test.ts`: the demo's four (seats, standing eyes on the floor at standing height, the screen in
  front), the commands, undo per person, aims that wait, migration of a stored /1 record with its history, a /1 scene of a
  project file, and what an older installation would refuse.
- `tools/room-people-check.ts` (in `bun run check`): the demo in headless Chrome: four drawn, the standing soles within
  1 mm of the floor, no skin point inside any asset part's box, the eyes within 15° of the head and the pointing finger
  on its line, the plan markers, a drag that moves a person, its panel, add and remove reaching the open view.

## Performance

Orbiting the furnished demo with all nine live screens, headless Chrome, 1470 × 790, DPR 2, local server, the same scene
(one Leitbild run), on AC power (`work/people/perf/`, not committed):

| | lighting view (the demo's default) | daylight |
|---|---|---|
| one person (main) | 55–58 fps, p95 16.8 ms (one run 33.3) | — |
| four people | 45–53 fps, p95 33.4 ms | 56–57 fps, p95 16.8 ms |

Daylight meets the target (p95 ≤ 20 ms); the lighting view does not. Measured with `bench()`: the people cost about 8 ms
of a frame in daylight and 14 ms in the lighting view, nearly independent of the pixel ratio; most of it is their
garments' material (three's physical material with sheen, the person's soft-shadow filter) under the lighting view's
many lights: with a standard material of the same maps on the garments the four people cost 10 ms less, without sheen
about 4 ms less. Skinning the still people once on the CPU instead of every frame gained nothing measurable and was not
kept. Both levers change the look the designer passed, so they are for the owner to decide.

**Cold startup**, the same demo scene, headless, throttled to 45 ms and 48 Mbit/s as measured to production, `--no-screens`,
median of 3 (`tools/startup-measure.ts`):

| | first operator seated | its whole textures | everything drawn | bytes |
|---|---|---|---|---|
| one person (main) | 1.94–1.96 s | 2.04–2.06 s | 1.94 s | 9.3 MB |
| four people | 2.01 s | 2.21 s | 4.07 s (all four) | 17.3 MB |

The first attempt seated the first operator 0.4–0.9 s later: every person's files were asked for at once (the second
package shared the line) and the request waited for the 3D view's code. Now only the first person's files are asked for
ahead, at once; the others load after it is shown, one at a time.

## The visual review

Three rounds by an independent designer (`work/people/REVIEW-P1..P3.md`, packets `work/people/packet-r1..r3/`, not
committed). Round 3: at working distance (1.5–4 m) the pointing man and the listener reach L4− in daylight, L3 in the
lighting view; Operator B passes (L4−) in both lights. Still blocking:

- **the lighting view:** banding on the trousers and too-red skin near the desk (scene lighting on the people);
- **close views of the women** (shared package): the hair shell and its halo, the pout of the female head;
- **Operator B's inner fingers** open beside the handle (the seated grip of the small woman, shared solver);
- nits in the package: shirt cuffs and yoke line, faceted shoes.

The designer allows four pictures for the owner now (two standing pictures in daylight, two of Operator B), with a
caption that says the lighting view is still being fixed.
