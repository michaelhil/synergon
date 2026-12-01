---
title: Several people in a scene
tldr: A scene holds several people, each seated at a station, seated in a task chair or standing on the floor with aims (look at, point at), addressed by id in the person.* commands, undone one by one and carried in saved and exported scenes (format synergon-room/2; older scenes migrate). The small room (the demo until 2026-12-01) starts with four; the control-room demo has seven.
status: draft
updated: 2026-12-01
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
- **Reviewed:** the designer passed all four at working distance in the small room's default lighting view (L4−); close
  views are still open ([the review](#the-visual-review)).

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
- A person in a task chair has `sit: {release, aims?}` beside `seat`: the release whose person package draws it, and
  aims at members of other assets ([the format](seated-in-a-chair.md#the-scene-format)).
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
| `person.options {person? \| seat?, sex?, style?}` | presets, controls, tones and postures (a standing person: `standing`; a person in a task chair: `seated`) |
| `person.measure {person?, to}` | the person's eyes (seated: the operating solve; standing: the standing solve) to a qualified point; `person` may be left out when the scene has one person |

- `person` takes an id, a unique label, or a station's id or label (the person seated there).
- Each person has its own undo key (`person/<id>`): undoing one person's change never touches another's.
- A station or chair someone sits in cannot be removed (`occupied`, with the person named). At most 8 people per scene.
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
  floor and no skin inside an asset's part ([checks](../40-method/checks.md#the-control-room-demo-and-rooms-of-any-outline-2026-12-01)).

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
3. **The joint indices are floats on the GPU** (`person/avatar.ts` `secondInfluences`): the package stores them as plain
   bytes, which Direct3D cannot feed to a float input, so the browser built a second copy of every person program at its
   first draw (1–5 s each, 18 programs).
4. **A person's shaders are built for the lights its first frame has** (`RoomOrbit.prepare`, which now also runs the
   person's shadow-map and sink-pass warm-up): three gathers the lights from visible objects, and models whose own
   shaders were still being built were hidden, so every person program was built a second time at the first draw.
   `prepare` now waits for a switch of the lighting view and shows those models (and a ceiling grid waiting for its
   shaders) while it starts the build.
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
with 1 and 2); 18 person programs for four people; the demo opens in the lighting view, the most expensive set of lights.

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
