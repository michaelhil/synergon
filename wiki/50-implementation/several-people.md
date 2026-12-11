---
title: Several people in a scene
tldr: A scene holds several people, each seated at a station, seated in a task chair or standing on the floor with aims (look at, point at), addressed by id in the person.* commands, undone one by one and carried in saved and exported scenes (since component library step 5 as person parts of the scene of parts). The small room (the demo until 2026-12-01) starts with four; the control-room demo has seven.
status: draft
updated: 2026-12-11
tags: [manikin, viewer, commands, scene-format, performance]
---

# Several people in a scene

## TL;DR

- **What:** a scene's `people` is a list. Each person has an `id`, a `label`, its body and look (`state`, as before) and is
  either **seated** at a station (`seat`: the station's instance id; one person per seat), **seated in a task chair**
  (`seat`: the chair's instance id, and `sit`; [a person seated in a task chair](seated-in-a-chair.md)) or
  **standing** on the floor
  (`stand`: `x`, `y` in metres east and north, `heading` in degrees, 0 facing east and 90 north, the `release` whose person
  package draws it, and its `aims`).
- **The small room** (template `small`; it was the demo, behind Open demo, `demo.open` and the first-run example, until
  2026-12-01) starts with four people, all in the light skin tone (the
  owner's choice): Operator A at Station A (median man, glasses and headset), Operator B at Station B (small woman, P5,
  headset), and two people standing at the front of the operator desk: a median man who points at the desk's left big
  screen and looks at it, and a median woman beside him who looks at the same screen. Their spots and headings are records
  of `assets/manikin/params/runtime-scene.toml` (`[small_room.*]`).
- **The demo since 2026-12-01** (live on the public site) is a control room with seven people: the two seated
  operators in the rigs, a supervisor and two desk operators seated in task chairs at their desks, and two people
  standing in front of the wall display, one pointing at it ([the control-room demo](control-room-demo.md#the-people)). Wherever this page says "the
  demo" below, it means the small room, on which every measurement and review here was made.
- **Measured, not drawn only:** the server poses a standing person with the same solver as the page
  (`viewer/src/person/standing.ts`), so `person.measure` gives a standing person's eye as well as a seated one's.
- **Alive:** near enough to see it, people breathe, blink and move their eyes ([the people move](#the-people-move)).
- **Reviewed:** the designer passed all four at working distance in the small room's default lighting view (L4−); close
  views are still open ([the review](#the-visual-review)).

## The scene format

`synergon-room/2` replaces the one `person` (`{host, state}` or `null`) of `synergon-room/1` with `people`:

```json
"people": [
  {"id": "operator-a", "label": "Operator A", "seat": "station-a", "state": {"style": "dressed", "sex": "male", "posture": "operating", …}},
  {"id": "standing-1", "label": "Standing person 1",
   "stand": {"x": 6.22, "y": 1.88, "heading": -15, "release": "rig-b@…#…",
             "aims": {"look": {"part": "desk-a", "member": "S_big_screen_L"},
                      "right_hand": {"mode": "point", "target": {"part": "desk-a", "member": "S_big_screen_L"}}}},
   "state": {"style": "dressed", "sex": "male", "posture": "standing", …}}
]
```

- A seated person's aims stay in `state.aims` with its station's member ids, exactly as before.
- A person in a task chair has `sit: {release, aims?}` beside `seat`: the release whose person package draws it, and
  aims at members of other assets ([the format](seated-in-a-chair.md#the-scene-format)).
- A standing person's aims are `look` and `left_hand` / `right_hand` (`{mode: "rest"}` or `{mode: "point", target}`); a
  target is `{part, member}` (an `S_` screen means its centre) or `{person}` (that person's eyes in its pose without
  aims). An aim at an asset or person the scene no longer has waits (the person looks ahead, the hand rests) and comes back
  with Undo, as a removed asset's screen content does.
- **One format.** Only `synergon-room/2` was read, from storage, named versions and project files. (Component library
  step 5, on its branch: stored scenes, named versions and project packages, `synergon-project/2`, hold scenes of parts,
  `synergon-scene/1`; a package of `synergon-project/1` is refused, [portable projects](portable-projects.md).) Scenes of format /1 (one
  `person`) were converted on every way in until 2026-12-02, and the stored ones were written as /2 by that day's housekeeping;
  an exported project file with such a scene needs a release before that day.
- **Honest refusal.** An installation from before several people refuses a /2 scene: a stored one as `unsupported_format`,
  an imported one as `newer_format` (the field `people` is one it does not know). The project file format stayed
  `synergon-project/1` then; step 5 makes it `synergon-project/2`.
- The release that draws a standing person (or one in a task chair) is a dependency of the scene like an asset's: it is
  in the scene's lock (`drawn_by`), so exports embed or link it and restore checks it.

## Commands

| Command | Does |
|---|---|
| `person.add {person?, label?, seat \| stand {x, y, heading}, …body and look, aims?}` | adds a person; without `person` an id `person-<n>` is chosen |
| `person.set {person, seat? \| stand?, label?, …body and look, aims?}` | configures or moves one person: `seat` sits it down at a free station, `stand` stands it up or moves it (omitted `x`, `y`, `heading` stay; `stand {}` stands a seated person up beside its station) |
| `person.remove {person}` | removes one person |
| `person.options {person? \| seat?, sex?, style?}` | presets, controls, tones and postures (a standing person: `standing`; a person in a task chair: `seated`) |
| `person.measure {person?, to}` | the person's eyes (seated: the operating solve; standing: the standing solve) to a qualified point; `person` may be left out when the scene has one person |
| `person.report {person?, what?, numbers?}` | what one, several or all people see, reach and have room for, with the reason for what is not measured there ([the report](../80-reference/remote-commands.md#what-a-person-reaches-and-has-room-for)) |

- `person` takes an id, a unique label, or a station's id or label (the person seated there).
- Each person has its own undo key (`person/<id>`): undoing one person's change never touches another's.
- `parts.remove` of a station or chair someone sits in removes the person with it (the reply names them under
  `people`); one undo brings both back. At most 8 people per scene.
- `seat` in `person.add` and `person.set` is a station or a task chair; `person.measure` solves a person in a chair
  with the chair's own seated solve ([commands for a person in a chair](seated-in-a-chair.md#commands)).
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

- One figure per person (`room-view.ts`), posed one at a time: who the view shows before who it does not (a link to a face
  shows that face first), then the seated ones in the scene's order, then the standing ones; on a
  [first visit](timeline-and-performance.md#a-first-visit-2026-12-03) the standing ones first, who need fewest shader programs.
- **Nobody is shown in another pose than the one they keep** (2026-12-03, the designer's veto). Somebody who stands is posed once
  what they look and point at has loaded, somebody in a task chair once the scene's objects have; who looks at another person
  comes after that person, and of two who look at each other the first is posed, kept hidden and posed again. Before, the
  demo's pointing man was posed without the wall display on a first visit: his arms down for 2 to 3 s, then pointing from one picture
  to the next (release a8d5877 the same). Who is there already stays as they are while a new target loads. The
  `shader programs` check watches every joint of every drawing.
- People of one package share everything they have in common ([what the people share](#what-the-people-share)).
- **Each person's eye uniforms are its own** (`materials.ts` `eyeShell`, `opts.eyeUniforms`): one table for the page made
  every eye take the last-built tone's iris and the last-posed person's lids (the designer's REVIEW-P1 "iris regression";
  `eye-uniforms.test.ts`).
- People in the room now get their own soft key ([look], REVIEW-11), which the room had never set; in the lighting view
  at `[standing.contact] dim_key` of its daylight strength. A standing person stands on a soft contact shadow.
- **Plan:** a seated person's marker at its station as before; a standing person as shoulders, head and a nose tick toward
  the heading, selectable (Enter or a click) and dragged to move it (one `person.set`).
- **Panel:** a *People* list under the scene objects (a seated person opens its station's Operator card, a standing one its
  own panel: spot sliders, body, *Looks at*, the hands' *Points at*, *Sit down at*) and *Add a standing person*.
- **Operator's eye view:** the person seated at the focused or selected station, else the person in the first seat
  in the room's order (the order the parts were added; `firstSeated` in `shared/room.ts`).
- Local installations expose `window.__synergonView` for checks and review pictures (`people()`, `eye(from, to, fov)`,
  `clearance()`, `bench()`).

## What the people share

Until 2026-12-02 every person loaded, decoded and kept a whole person package for itself (only the textures of other skin
tones and the weaves were shared). In the demo with its seven people that was 455 requests for 89 files, and seven copies of the
same geometry. Since then each package (`operator-m`, `operator-f`, `clay-m`, `clay-f`) is a **family** (`viewer/src/person/family.ts`):
loaded, decoded and prepared once per page, whoever comes first.

| The family's | A person's own |
|---|---|
| the parsed model (never drawn itself); index, texture coordinates, skin weights, morph targets, crease weights of every mesh; the whole geometry of the meshes no one writes (eyeballs, lashes, tear line) | joints and skeleton with **its own inverse bind matrices** (the body's shape rewrites them; `Skeleton.clone()` shares them, and the person placed last then decided how everyone sat) |
| the shape files and the scratch arrays they are worked out in | positions and normals of the meshes the shape is baked into, and of the body for its eyelids |
| the textures, the body masks of the worn garments | materials, uniforms, pose, tone, clothes, aims, contact map |

- A package nobody is drawn from any more is kept for a minute (`runtime-person.toml` `[runtime] family_keep`), so that taking a person
  away and putting it back, or changing somebody's sex and back, loads nothing. Then its buffers and textures are given back. Closing the view
  gives them back at once. The weaves both operators use stay until neither needs them.
- Changing one person's tone, body, sex or style touches nobody else: `tools/room-people-families-check.ts` compares the skin points and
  a close picture of the others, and the page in which it all happened with a fresh page of the same scene.
- A garment in a GLB of its own (`source` in the wardrobe) is no longer read: no package has one.

### Textures on need

A package's textures come in two parts ([asset contract 14.6](../40-method/asset-contract.md)). Everybody is drawn from the first parts (half the
width and height); the whole ones take their place when a person is drawn large (`viewer/src/room-people-detail.ts`, `[runtime]
room_whole_px`), measured in **device pixels a metre covers at the sharp pixel ratio**, so that a drag, which draws fewer pixels, changes nothing:

- **Over 500 px/m** the person's package is made whole, for all its people. The look review compared both at 499 px/m: at most 0.003 % of
  the pixels differ by more than 8 of 255 levels. The check compares at 489: 0.0001 % of the values.
- **The exchange is not seen.** The whole textures are fetched, transcoded in workers and sent to the graphics chip over several frames; then
  they take the old ones' places in the materials in one step. No material is made anew, so no shader is. With a mouse wheel from the
  whole room to a face in one and a half seconds the exchange came at 537 to 571 px/m, 70 to 130 ms after the 500, and no frame took longer
  than the others (*tested*, 2026-12-02, headless Chrome, M2).
- **A person placed into a view closer than 660 px/m** (a link to a close-up) is shown only with its whole textures; on a line too slow for them it
  comes from the half-size ones after 8 s rather than not at all (`room_whole_wait`).
- **When idle** after the first full picture, the top parts' files are fetched into the browser's cache, two at a time at low priority, by the
  homepage's rules (not on a touch screen, when the browser asks to save data, or on a slow line). They cost no memory until somebody is drawn large.
- A package that became whole stays whole while it is used.

`data-operator-detail` on the stage says `full` when everybody shown has the textures its size in the view needs, and `first` while whole ones are on
their way; in the whole-room view it is `full` at once. (Until 2026-12-02: the first seated person's whole textures had arrived.)

### What it saves

Measured (*tested*, 2026-12-02, on an M2 on mains power, headless Chrome, 1,600 × 1,000 at pixel ratio 2, the demo with its seven people,
live screens off, people still, a local server; the build before and after served side by side, three pairs in turn, a fresh browser for each
run; another session's checks ran between the pairs, load 3.6 to 4.9; every run is in `work/b/ab3.json`, not committed):

| | Before | After |
|---|---|---|
| Memory of the whole browser (footprint of all its processes) | 1,824–1,833 MB | 1,019–1,026 MB |
| of which the page's process, the graphics process | 805–809, 988–994 MB | 372–375, 616–620 MB |
| Array buffers in the page | 353 MB | 100 MB |
| Textures on the graphics chip (the empty room has about 93) | 317 MB | 146 MB |
| Vertex and index buffers on the graphics chip | 40 MB | 18 MB |
| Requests for people's files in one load (89 files either way) | 455 | 145 |
| People's bytes over the line at 20 Mbit/s until all seven are shown; in all | 14.6–15.1; 15.6 MB | 9.6; 15.6 MB (the rest when idle) |
| First person shown, files not in the cache | 1,013, 842, 846 ms | 1,006, 822, 764 ms |
| All seven shown, files not in the cache | 2,609, 2,375, 2,623 ms | 2,038, 1,882, 1,812 ms |
| First person shown, files in the cache | 737, 717, 756 ms | 776, 721, 704 ms |
| All seven shown, files in the cache | 2,313, 2,215, 2,334 ms | 1,712, 1,777, 1,735 ms |
| All seven at 20 Mbit/s and 40 ms, nothing in the cache (two pairs) | 8,034, 8,096 ms | 6,612, 6,656 ms |
| An eighth person added, shown after | 150–205 ms | 80–111 ms |
| A frame of the whole room (`bench`, pixel ratio 1) | 22.8–25.6 ms | 23.2–25.5 ms |
| Orbiting for 3 s: frames a second, 95th percentile | 52–56, 33 ms | 57–59, 17–33 ms |

A frame costs what it did: the same triangles are skinned and drawn (475 draw calls, 653,000 triangles), and the frame rates differ by no more
than from run to run. Shaders were already compiled on this Mac in every run: a first visit ever is not in these numbers. With the men's package whole after a close look the
graphics chip held 160 MB of textures and the browser 1,072 MB (one run, on battery).

**Pictures:** the campaign's 15 fixed views and 12 more (three tones, a woman's face, the clay figure, two operators' eyes, a selection, part
colours, pixel ratio 1, a moving frame) differ from the build before by at most one level in any pixel. (In the last run the floor plan's slanting lines were smoothed differently, in 0.003 % of the
pixels, in both builds alike: the browser's own drawing of the plan varies between runs.) **Values:** 42 `person.measure` answers and two viewing
checks of the demo, as it is and with every person's sex and tone changed: 4,642 numbers, none different.

### What the page lets go of (2026-12-03)

The people's decoder workers end 10 s after the last file they decoded, and the pictures behind their textures go once the graphics chip has
them; both come back by themselves (a person added, a close view, a lost graphics context). How, what it saves, and the four Int16Arrays of
19.4 MB that stay (the operators' shape files): [the room's memory](room-memory.md).

### The little finger that kept opening

**The fault.** Every time a person at a desk was posed again (a chair turned, or a few seconds of breathing seen from near), its little fingers opened a little more, until they bent up the wrong way.
The finger clamp (`operator.ts` `clampFingers`) opens a finger that would pass through the joystick. Nobody in a task chair has one, but the solver keeps a stand-in joystick for everybody, and the
resting hand's little finger lay in it. A still is one step of 1/30 s, the clamp opens at 240°/s, so each pose added 8°, and nothing set it back. *Measured* on the demo's 714 joints, turning
the task chairs and back: only the supervisor drifts, at the middle and tip joints of both little fingers: 16° in release D's first picture, 30° and 40° (the clamp's limit) after five rounds.
Of 28 bodies tried at a keyboard up to 16 were touched, some at another finger or the thumb.

**The rule since 2026-12-03** ([D-76](../20-decisions/decision-log.md#d-76)): the clamp works only for a hand on its way onto or off a grip. A hand that rests (keyboard, worktop, lap, armrest) or holds a
grip opens nothing, and a run of the solver starts with no opening. In a scene a hand either holds a grip or rests, so its fingers depend on the pose alone. The second solve that kept the old look
(`room-person-renderer.ts` `settle`) is gone. The earlier patch kept the clamp for resting hands: drawn, they would have stood 8° open for good, and in a solve with a time step of 0, as that trial's probe took it, 30° and 40° (*measured*, the median man).

**What changed** (*tested*): those four joints, 16° less open each. The skin of the other six people is the same at every point; hands at the rigs, of the standing people and of the other desk
operators, in both lights: not one pixel different; 23,728 numbers of `person.measure`, `person.report` and the viewing check, for the demo and seven other sets of bodies: none different; 240 stills of
the asset viewer's moving scripts: none different. A fresh designer agent, shown three unlabelled versions, passed the new one, called release D's first pose stiff and vetoed the one after five rounds.
The pass covers the finger, not the hands as a whole, which are still below the benchmark.

**Left as it is, and known:**

- The stand-in joystick also pushed resting **palms** aside; fixed on the same day: [resting palms](seated-in-a-chair.md#resting-palms-2026-12-03).
- At a rig, a hand resting on the armrest while the joystick leans as far as it goes toward it: the middle fingertip lies 7 to 15 mm in the lever. It used to open in steps of 8°.
- The moving scripts' hands between grip and touchscreen use an allowance recorded from the grips held before. No scene uses these scripts.
- The designer's next point, the fingers at the rig's joysticks: done on the same day, [hands on the joysticks](person-in-viewer.md#hands-on-the-joysticks-in-a-room-2026-12-03).

Found beside it and fixed: the packages' hand poses lay in one table of the module, filled whenever any person's solver was made. A man whose hands were fitted again later (a
joystick moved) got the thumb of whoever came last. Each solver now keeps its own (`hand-poses.test.ts`).

## The people move

The person was built to breathe, shift its weight, blink and move its eyes ([the person in the viewer](person-in-viewer.md)), but only
the single station's viewer ever ran that. The scene editor posed each person once, at a fixed time, and drew it still from
its first version on. The owner noticed on 2026-12-02. Since then (`viewer/src/room-people-motion.ts`, numbers in
`runtime-person.toml` `[runtime]` `room_*`):

- **What moves.** Seated in a rig or a task chair: the seated solver's own breathing and weight shifts. Standing, or in a
  library posture without the solver: the same breath on the chest and collar bones, the head kept level (new: these poses
  had no motion layer). Everyone blinks and moves the eyes: about their screen, or, with a named target, on it with the small
  movements of looking at something (within about 2°). Each person has its own point of the breath and its own eyes. A library
  posture taken from a clip only blinks and moves its eyes.
- **Who moves.** People whose metre covers at least 90 CSS px (`room_metre_px`). The demo's whole-room view is at about 70: a
  breath there is under half a pixel, so people hold still and the page draws nothing, as before. Zoom in and they start.
- **What is drawn.** Only the part of the view the moving upper bodies cover, with the live pictures' partial render; as
  often as keeps a step under 0.35 px, 3 to 12 times a second by how large people are; between two body steps the eyes' part alone, up to
  30 times a second, when they moved. People out of the part take no vertex work (live pictures' renders gain that too).
  The shadow maps follow twice a second. The seat's contact map stays the still pose's: the pelvis moves 2 to 3 mm, and a new
  map is several draws of the whole person and can make the page wait for the graphics chip.
- **When not.** In the plan, in a hidden page, while a part is dragged or its slider held, while the camera moves (a blink under
  way is finished), when the system asks for less motion, and with `?person_idle=0`. A machine that takes over 0.4 s a render
  (software graphics) holds them still for 30 s at a time.
- **Nothing else changes.** Poses, the server's measures and the viewing check are those of the still pose; people out of reach go back to
  it exactly. The drawn eye is up to about 1 cm from it while a person moves.

Two faults of the motion code itself came to light, both hidden by the single station: the head's spring, stepped
explicitly, swings by 18 cm once a step is longer than about 90 ms (live steps are now solved in steps of about 1/30 s), and the eye
model, which works in world azimuths, sent the eyes the long way round (68°) for a person who faces the half-turn
(now unwrapped).

**Measured** (*tested*, 2026-12-02, M2, headless, the demo in the lighting view, 1470 × 790 at DPR 2, live screens off, other work
on the machine): chest 3 mm, head 10 to 19 mm, feet 0; blinks nearly all drawn fully closed, in about 7 pictures each.
A render for moving people takes 25 to 80 ms on the graphics chip (1 to 5 m away; less when it is busy and so clocked up) and is asked for 8 to 11 times a second. Frame pace at rest and while
dragging the view, with motion and without, 2 runs each:

| | at rest, p95 | dragging, p50 |
|---|---|---|
| Chrome | 17 ms, 17 ms without | 17 ms, 17 ms without |
| Firefox | 18 ms, 18 ms without | 17 ms, 17 ms without |
| WebKit | 51–55 ms, 17 ms without | 30–32 ms, 26–27 ms without (two runs under load: 46 and 66 ms, 27 and 28 ms without) |

So Safari's engine lets each such render hold up a frame; Chrome and Firefox do not. What the page shows (parts, shadows up to
half a second old) differs from a whole render of the same pose in under 0.01 % of the pixels by more than 8 levels.

**Not measured:** live screens on beside moving people; an iPhone or iPad; Windows; battery use. The designer has not looked at the motion.

## Checks

- `tools/room-people-motion-check.ts` (in `bun run check`, *people move*): the demo's whole-room view draws nothing at rest;
  near a rig operator, the supervisor and a standing person the chest, head and eyes move within a person's small range, the
  feet stay, a blink comes, and the parts redrawn make the picture a whole render makes; less motion and `?person_idle=0`
  hold people still; back in the whole-room view every pose is the still one, everybody's skin at every point (since 2026-12-03).
- `tools/room-people-families-check.ts` (in `bun run check`, *people's packages*): the small room with all three tones, both sexes, a heavy body and the
  clay figure: each package asked for and held once; a change of one person moves no point and no pixel of another; a fresh page draws the
  same; the exchange of the textures is not visible at its limit; nothing fetched ahead before everybody's first parts are in; a package given back with its last person.
- `viewer/src/person/hand-poses.test.ts`: a man's hands stay his own after a woman's solver was made.
- `server/room-people.test.ts`: the small room's four (seats, standing eyes on the floor at standing height, the screen in
  front), the commands, undo per person, aims that wait, migration of a stored /1 record with its history, a /1 scene of a
  project file, and what an older installation would refuse.
- `tools/room-browsers-check.ts` (in `bun run check`): the standing pair from the owner's viewpoint drawn alike in Chrome,
  Chrome offered only Firefox's texture formats, and Firefox and WebKit when Playwright's builds are installed; no refused
  texture upload ([the light in the 3D view](lighting.md#firefox-the-inside-out-garments)).
- `tools/room-people-check.ts` (in `bun run check`): the small room in headless Chrome (its server is started with
  `example: "small"`): four drawn, the standing soles within
  1 mm of the floor, no skin point inside any asset part's box, the eyes within 15° of the head and the pointing finger
  on its line, the plan markers, a drag that moves a person, its panel, add and remove reaching the open view.
- `server/control-room.test.ts` and `tools/room-control-room-check.ts` (in `bun run check`): the control-room demo's seven
  people: who sits and who stands, everyone inside the outline, all drawn, the three in task chairs with no skin inside a
  part of a desk or chair beyond the cushion's and backrest's designed sink, the standing ones with their soles on the
  floor and no skin inside an asset's part, every joint of everybody as it was after the task chairs were turned and turned back ([checks](../40-method/checks.md#the-control-room-demo-and-rooms-of-any-outline-2026-12-01)).

## Performance

Orbiting the furnished demo with all nine live screens, headless Chrome, 1470 × 790, DPR 2, local server, the same scene
(one Leitbild run), on AC power (`work/people/perf/`, not committed):

| | lighting view (the demo's default) | daylight |
|---|---|---|
| one person (main) | 55–58 fps, p95 16.8 ms (one run 33.3) | — |
| four people, first build | 45–53 fps, p95 33.4 ms | 56–57 fps, p95 16.8 ms |
| four people, now | **56.9–57.9 fps, p95 16.8 ms** | 57.5–58.4 fps, p95 16.8 ms |

What it took (measured with `bench()` while toggling lights in the page): of the people's 15.6 ms in a lighting-view
frame, the key light's soft-shadow filter on the people took about 5 ms, the screens' and strips' rectangular lights 4.7
ms, the desk lamps' shadows 2 ms. While the view moved the people then drew a quicker look (`personQuick`: shadows from a
few taps, no rectangular lights). **That switch is gone since the lighting review of 2026-11-29**: the owner saw the
people's light change on every zoom or pan. The same frame rate now comes from a cheaper constant look for everything
([the light in the 3D view](lighting.md)): the area lights exact only near their screens, spot lights only where they
reach, the people's soft shadow in the key's real frustum. Garments without sheen
(`clothLite`, below) changed the frame time within the noise; skinning the still people once on the CPU gained nothing
measurable and was not kept.

### Loading on Windows

On Windows PCs the demo stayed on "Seating the operator" for minutes in Chrome and Zen and for ever in Firefox (found by
a Claude session on a Windows 11 PC against release 6809aab, 2026-11-30). Windows browsers translate WebGL to Direct3D 11,
whose shader compiler is very slow on long shaders with many inlined copies of a big function; the Mac pays the same
costs about fifty times smaller. Measured there, cold browser profile: Chromium seated the first person after 113 s and
all four after 143 s, with the page frozen 123 s; with the first four changes below, 7.4 s, 15.2 s and 6.5 s. Six changes,
none of which changes the picture:

1. **The screens' area lights are a real loop** (`light-chunks.ts`): three.js copied its body once per light, 13 times
   in the lighting view, each copy with the full area-light integral. Room programs 2.9 → 0.5 s on Direct3D.
2. **The contact's flattening has one call site** (`person/shaders.ts` `CONTACT_APPLY`): the base point and its two
   normal probes go through one loop instead of three inlined copies. A person program 5.7–6.3 → about 1.2 s with 1.
3. **The joint indices are floats on the GPU** (`person/family.ts` `eightInfluences`): the package stores them as plain
   bytes, which Direct3D cannot feed to a float input, so the browser built a second copy of every person program at its
   first draw (1–5 s each, 18 programs).
4. **A person's shaders were built for the lights its first frame has**: three gathers the lights from visible objects, and
   models whose own shaders were still being built were hidden, so every person program was built a second time at the first
   draw. Since 2026-12-03 no program follows from the lights ([the light table](lighting.md#the-light-table-2026-12-03)), and
   the room's queue builds a person's: the seat contact's pass (`Contact.passes`) before it is posed, its materials and shadow
   passes (`Avatar.passes`) before it is shown. Nobody is shown before all of it is there
   ([a first visit](timeline-and-performance.md#a-first-visit-2026-12-03)).
5. **The geometry decoder's workers keep their script** (`makeLoaders`): it revoked their script URL at once, and Firefox,
   which fetches it later, lost all four workers during a long shader build; the people never appeared and nothing said
   so. A person not placed within `[runtime] place_watchdog` (90 s) is now reported in the view's status line.
6. **A person's material is wrapped once** (`personShader`): rebuilding the materials when the whole textures arrive
   stacked a second wrapper on the glTF materials kept as they are (shoes, glasses), and relinked them.

On this Mac (headless, 960 × 720, each run with fresh shader text so no cache helps; `work/winload/`, not committed), the
furnished demo before and after: all four placed in Chrome 1.8–1.9 s and 1.8–2.0 s, Chrome without parallel shader
builds (as Firefox) 2.2–3.8 s and 2.0–3.6 s, Firefox 6.2–6.9 s and 6.0–6.1 s, WebKit 6.9–8.8 s and 7.8–8.2 s; 44–50
programs instead of 48–54, 4.1–4.7 MB of shader text instead of 4.7–5.4. The pictures (the owner's viewpoint and six
close-ups of the seated pair, both lights) differ by at most one level. A first version of 3 copied the indices value by
value and cost WebKit about a second; they are copied whole now.

Not measured here: the Windows numbers after the change itself (the Windows session can re-run its cold-profile loads
against the public site), the watchdog, and 6. Still slow on Windows after these: Firefox and Zen keep no compiled shaders
between visits and cannot build them in the background, so the page freezes for the whole build every time (about 50 s
with 1 and 2; since 2026-12-03 the queue builds them one at a time there too, the room in the first look meanwhile: not measured on Windows); 18 person programs for four people; the demo opens in the lighting view, the most expensive set of lights.

### The people's look in the room

- **Garments without sheen** (`materials.ts` cloth, `clothLite`: three's standard material with the same maps, roughness
  and weave). The sheen drew streaks across the trousers under the lighting view's overhead spot lights; `?person_cloth=full`
  on a local installation draws the full recipe for comparison.
- **In the lighting view** (`room-person-renderer.ts`, numbers in `[standing.contact]`): the garments' fold normals at
  `lamps_folds` 0.35 of their strength (folds at a grazing angle read as stripes), the skin's albedo `lamps_desaturate`
  0.3 less saturated and its red wrap and back-scatter at `lamps_scatter` 0.2 (tuned for one key light, they added up
  under eight spot lights to red cheeks, necks and ears), and the person's own key at `dim_key` 0.35. Daylight is
  unchanged.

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

Five rounds by an independent designer (`work/people/REVIEW-P1..P5.md`, packets `work/people/packet-r1..r5/`, not
committed). Rounds 1–3 fixed the standing pose (the body turned toward the point, the hand at eye height, relaxed hanging
arms, the head leading the eyes) and found the shared eye uniforms; rounds 4–5 the lighting view. **Round 5: in the demo's
default lighting view at working distance (1.5–4 m) all four people pass at L4−**; the stripes and the red skin are gone
at 1× and 2×. Cleared for the owner, in the lighting view: `W4b`, `W4`, `W1` (the standing pair) and `S1`, `S3` (the
seated operators).

Still open, close views only (0.5–1.2 m), mostly the shared person package:

- the women's hair shell with its white dotted outline, the female head's pout;
- Operator B's inner fingers open beside the handle (the seated grip of the small woman);
- a trace of warm colour at the edge of shadows on skin, hair red-brown under the lamps;
- package nits: the back yoke line, shirt cuffs, faceted shoes.
