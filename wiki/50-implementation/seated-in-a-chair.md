---
title: A person seated in a task chair
tldr: A person can be seated in the task chair, at a desk or anywhere, by a second binding beside the rig's - back on the backrest, feet on the floor, hands at the desk's keyboard, on the armrests or in the lap. The control-room demo seats its supervisor and an operator at each operator desk. An independent reviewer passed the look against the rig's seated operator. Released on 2026-12-01.
status: draft
updated: 2026-12-03
tags: [implementation, manikin, viewer, commands, scene-format, assessment, demo]
---

# A person seated in a task chair

## TL;DR

- **What:** `person.add {"seat": "<a task chair>"}` seats a person in the [task chair](control-room-demo.md#the-task-chair),
  over HTTP, MCP and in the viewer. The person sits with its back on the backrest and its feet flat on the floor.
- **Hands:** on the keyboard of the desk the chair stands at when that is within reach, otherwise on the armrests; or
  where they are told: armrest, lap, resting on, pointing at or touching a part of another asset.
- **The demo:** the supervisor sits at the supervisor desk and an operator at each operator desk
  ([the control-room demo](control-room-demo.md#the-people)). Seven people, five of them seated.
- **Measured:** the server seats the person with the same code as the page, so `person.measure` and the
  [viewing check](assessment.md) work for a person in a chair. The seated supervisor is now a viewer of the wall display.
- **Reviewed:** an independent reviewer, shown pictures only, passed all three seated people against the rig's seated
  operator in both lights ([the review](#the-visual-review)).
- **Honest limits:** the chair and both desks are concept or photo-built models; every size of the chair is invented
  or assumed. The operator desk's keyboard lies far onto a high worktop, so the operators reach for it with their
  forearms on the desk. Released on 2026-12-01, in the second release of that day.

Decision: [D-69](../20-decisions/decision-log.md#d-69). Checks:
[C-105 to C-107](../40-method/checks.md#a-person-seated-in-a-task-chair-2026-12-01).

![The supervisor, a tall man in a cap and glasses, seated in a dark blue task chair at the supervisor desk, both hands at the keyboard, looking ahead over the tilted display](../img/control-room/demo-supervisor-seated.jpg)
*The supervisor seated at the supervisor desk (daylight, headless Chromium, 2026-12-01). Look at the hands at the keyboard, the forearms above the worktop and the space between his front and the desk's edge.*

## Why it needed a second binding

Seating a person means telling the person's solver where the hip, the back, the hands, the feet and the gaze go. Until
now one piece of code did that, the rig binding (`viewer/src/person/rig-binding.ts`), and it reads Rig B by name: about
30 of the rig's parameters and 20 of its reference points (grips, armrest pods, pedals, touchscreen, monitor). A chair
has none of those. The solver itself was not the obstacle: it already poses a body from plain points.

So the chair has a binding of its own, `viewer/src/person/chair-binding.ts`. It returns the same kind of result as the
rig's (where the person is placed, the solver's targets, the contact surfaces, a report), so the drawn person, the
seat contact and the server's solve take it unchanged. The rig binding was not touched.

## How a person sits in the chair

| Part | Rule | Where the numbers are |
|---|---|---|
| **Seat height of the body** | the rig's rule, unchanged: the eye is the person's survey sitting eye height less the cushion's compression above the unloaded cushion, with the trunk at the backrest's neutral lean | the chair's `seat.eye_cushion_compression` (0.02 m, *assumed*) |
| **Back** | on the backrest's general line; the lumbar curve stands forward of it, into the small of the back | the chair's `D_backrest_ref` and `back.lumbar_depth` |
| **Cushion** | the cushion's centre line as the chair's build measured it on its own mesh (waterfall front, raised rear), handed to the seat contact | `D_seat_ref` `surface` in the chair's description file |
| **Feet** | always flat on the floor, the shank 8° forward of vertical; a foot that does not reach is reported | `runtime-rig.toml` `[chair_binding.feet]` |
| **Hands, no aim** | at the keyboard of the desk the chair stands at when within 93 % of the arm's length; otherwise on the armrest pads (elbow over the pad's rear, forearm along it) | `[chair_binding.desk]`, `[chair_binding.armrest]` |
| **Forearms over a desk** | laid on or above the worktop: the elbow is swung outward and up about the shoulder-wrist line by the least angle that lifts the forearm's underside 8 mm clear | `[chair_binding.desk]` `forearm_clear`, `elbow_swing` |
| **Gaze, no aim** | the screen of that desk nearest to straight ahead; without a desk, level and straight ahead | `[chair_binding.gaze]` |
| **Chair adjustments** | the person follows the chair's own joints: seat height, swivel, backrest recline | the chair's `J_seat_height`, `J_seat_swivel`, `J_back_recline` |

**The desk a chair stands at is worked out, not stored** (`shared/room-sit.ts`, one implementation for the server and
the page): the desk whose user-side edge lies up to 0.75 m ahead of the seat, no more than 0.6 m to either side of
the desk's centre line, with the seat facing it within 50°. Move the chair away and the hands go back to the armrests
without an edit to the person. A desk is an asset with the points `D_desk_front_edge` and `D_desk_surface`.

**What the binding says when something does not fit** (the report's `notes`, *tested*): a keyboard or a target out
of reach, a forearm that cannot be laid clear of a worktop from this seat height, feet that do not reach the floor,
thighs wider than the space between the fixed armrest pads (the tall heavy test body of 115 kg presses 6 mm into a
pad), a pointing hand with no clear way to its target.

## The scene format

A person in a chair has `seat` (the chair's instance id) and, beside it, `sit`:

```json
{"id": "supervisor", "label": "Supervisor", "seat": "chair-s",
 "sit": {"release": "rig-b@…#…",
         "aims": {"look": {"part": "wall-display", "member": "S_screen"}}},
 "state": {"style": "dressed", "sex": "male", "posture": "seated", …}}
```

- **`sit.release`** names the release whose person package draws and measures the person, as a standing person's
  `stand.release` does. The chair's own release carries no person package (0.5 MB, as before), so a browser downloads
  nothing it does not already have for the rigs' operators and the standing people.
- **`sit.aims`**: `look` is `{part, member}` or `{person}`; `left_hand` and `right_hand` are `{mode: "armrest"}`,
  `{mode: "lap"}` or `{mode: "rest" | "point" | "touch", target: {part, member}}`. An absent hand is the default
  above. The callers resolve the targets to points in the chair's own frame; the binding never learns of another
  asset. An aim at something the scene no longer has waits, as a standing person's does.
- **Posture** is `seated`, the only one in a chair. A station's operator keeps `state.aims` with its station's member
  ids, exactly as before.
- **A release says what it is:** `seat` now means "a person can be seated here" (a station, or a chair); the new
  `people` means "carries the person packages" (a station). A chair is a seat when its description file has the six
  points `D_floor`, `D_seat_ref`, `D_seat_front`, `D_backrest_ref`, `D_armrest_L`, `D_armrest_R`, the record
  `seat.eye_cushion_compression` and the measured cushion line.
- The format's name stays `synergon-room/2`. An installation from before this step refuses a scene with `sit` (a field
  it does not know) and knows only the earlier chair, which is furniture.

## Commands

| Command | For a person in a chair |
|---|---|
| `person.add {seat: "<chair>", …}` | seats a new person (default label "Seated person", no glasses or headset); its packages come from the scene's first station, else the library's |
| `person.set {person, seat: "<chair or station>"}` | moves a person between chairs, stations and the floor; a new chair starts with no aims; into a station the posture becomes `operating` |
| `person.set {person, aims: {look, left_hand, right_hand}}` | as in the format above; `null` clears one; foot aims are refused ("keeps its feet on the floor") |
| `person.set {person, stand: {}}` | stands the person up beside its chair |
| `person.options {person}` or `{seat: "<chair>"}` | the same presets, tones and body controls; `postures: ["seated"]` |
| `person.measure {person, to}` | the eyes from the chair's seated solve |
| `person.report {person}` | the eye above the floor, where each hand rests and its share of the arm's length, the knee crease against the seat's front edge, legs, hips and forearms to the desk and the armrest pads, feet to the floor; the head and the screens are not applicable, with the reason ([the report](../80-reference/remote-commands.md#what-a-person-reaches-and-has-room-for)) |

The chair's seat height, swivel and recline are its own joints (`pose.set`). `parts.remove` of an occupied chair removes its person with it; one undo brings both back.

## In the viewer

- A person in a chair is drawn by `RoomAvatar.sit` (`viewer/src/room-person-renderer.ts`) with the scene around the
  chair resolved from the loaded models; it waits for the scene's models, because the desk decides where the hands go.
  It follows the chair's joints while they are dragged.
- **Panel:** a chair's card has *Seat a person*; a seated person's card has its body and look, *Looks at* (the
  default, a screen, a person), each hand (*Rests on the desk, else the armrest*, *On the armrest*, *In the lap*,
  *Points at …*) and *Stand up beside the chair*. A standing person's *Sit down at* lists free chairs too.
- **Operator's eye view** of a person in a chair looks at its gaze target; without one the view says so.
- **The probe** (`window.__synergonView.clearance`, local installations) now covers people in chairs. For them a part's
  box is too coarse (hands rest on a keyboard, the body on a cushion), so a skin point counts when it lies inside the
  part's own closed mesh, deeper than 4 mm.

## The viewing check

*Decided* ([D-69](../20-decisions/decision-log.md#d-69)): an occupied chair is a seat of the
[viewing check](assessment.md). Its *own displays* are the screens of the desk it stands at, because those are the own
screens of whoever sits there and the check's limits for own displays are written for seated work at a screen. The
largest offered screen is its main display, as at a station; the others are checked when named. The placed displays are
its group-view displays. A desk is listed as *not assessed* only while no occupied chair stands at it. The named eyes of
a chair look level; the person as placed looks where it is told.

The public site's cap on seats in one call went from 4 to 6, because the demo now has five occupied seats
(`runtime-assess.toml` `[assess.caps]`).

On the demo as built (*tested*, 2026-12-01): **32 findings at 5 seats, 9 outside in the model**, none too close to
call, 23 with no checked eye outside (16 of them far inside their limits).

| Finding | Result in the model |
|---|---|
| Wall display from the seated supervisor: distance and angle off its centre line | no checked eye outside: 7.6 m away, on the centre line |
| Wall display from the two operator desks, angle off its centre line (at most 30°) | **outside** for every checked eye: 37.5° to 37.9°. The desks at 10 and 2 o'clock are turned 15° inward, not toward the middle of the wall |
| Each operator desk's left big screen (its largest), vertical angle (−40° to 0°) | **outside** for every checked eye: 6° to 18° above the eye's horizontal. The big screens stand above the seated eye line; they are overview screens |
| The same screens, horizontal angle (±35°) and distance (at least 500 mm) | no checked eye outside: 28° to 30° to the side; 1.14 to 1.22 m |
| Briefing display from operator desk A, angle off its centre line | **outside**: 55° to 56° |
| The rigs' findings | as before ([the control-room demo](control-room-demo.md#what-the-viewing-check-says)) |

The supervisor desk's own display lies in the worktop and faces up more than the limit for a display read from the
seat, so it is listed as a panel and not checked unless named.

## The chair

Three changes to the [task chair](control-room-demo.md#the-task-chair), all in its parameter records and spec:

| Change | Why |
|---|---|
| `seat.eye_cushion_compression` 0.02 m (*assumed*) | what a seated person sinks into the cushion; its presence is what makes the chair a seat |
| The cushion's top is measured on the built mesh along its centre line (`D_seat_ref` `surface`, three device records) | the binding reads the cushion as built, so the two cannot drift apart |
| Seat depth: the cushion is 0.425 m long instead of 0.48 m (`seat.depth`, `seat.front_x`) | at 0.48 m the front edge reached 29 mm beyond the knee crease of a median woman with her back on the backrest. The seat is now 0.437 m deep from the backrest to the front edge, within the usual 0.40 to 0.44 m of a work chair (*assumed*) |

The chair's release digest changed with them. A local installation keeps the earlier build beside the new one, so a
scene pinned to the earlier chair still opens; that chair stays furniture.

## The demo

Numbers: `assets/manikin/params/runtime-scene.toml` `[demo.*]`, each with its class and evidence.

| Person | Body | Chair and desk | Seat height | Hands and gaze |
|---|---|---|---|---|
| Supervisor | tall man (95th percentile) | `chair-s`, 0.16 m behind the supervisor desk's edge; the desk 0.04 m above its lowest (worktop 0.78 m) so that his thighs clear its underside | 0.50 m | both at the keyboard; looks at the wall display |
| Operator C | median woman | `chair-b`, 0.07 m behind operator desk B's edge | 0.43 m | both at the keyboard; looks at the small screen in front |
| Operator D (new) | median man | `chair-a`, 0.10 m behind operator desk A's edge | 0.48 m | right at the keyboard, left in the lap; looks at the right big screen |

*Tested* on the scene as built: eyes 1.33, 1.15 and 1.27 m above the floor; 7.6, 6.7 and 6.7 m from the centre of
the wall display. Every seated person's feet reach the floor, every cushion's front edge is short of the knee crease
(by 101, 30 and 56 mm), and the binding has nothing to say about any of the three.

**A real property of the operator desk shows:** its worktop is 0.77 m up and its keyboard lies 0.2 to 0.3 m onto it,
with the tops of the keys at 0.81 m. A seated median woman's elbow hangs about 0.15 m below that. So both operators
reach forward with their forearms laid over the desk and their elbows swung out (60° and 36°). The reviewer noted the
reach as strained but passing; it is what this desk and chair give.

![Operator D, a man in a cap, seated in a task chair at operator desk A seen from the side and above, his right hand on the keyboard and his left arm down at his side](../img/control-room/demo-operator-d-seated.jpg)
*Operator D at operator desk A (daylight). Look at the right forearm laid over the worktop to the keyboard and the left hand resting in the lap.*

## Resting palms (2026-12-03)

A task chair has no joysticks, but the solver keeps a stand-in pair for everybody, and a hand that does not hold its joystick keeps its palm and forearm out of it. So a hand resting at a desk was
pushed off its place by a joystick that is not there. The chair binding now says so (`Targets.noSticks`), and the solver keeps such a hand out of nothing ([D-77](../20-decisions/decision-log.md#d-77)). At a rig
everything is as it was: there the joysticks are real.

**Measured** (*tested*, 2,304 answers with 63,814 numbers, before and after: the demo as it is and with seven other sets of bodies, each with hands on armrests, in the lap and on the desk top, chairs low, high and turned):

| What moved | How much | Why the new value is right |
|---|---|---|
| distance of a resting hand from its place (`hand_error_mm`), 67 hands | by up to 45 mm, every one to 0 | the hand lies where the report says it rests |
| gap between a forearm and the desk or the parts around, 31 reports (26 of them visible in `person.report`'s text) | by up to 7 mm | measured on the forearm as it lies now |
| elbow above the armrest pad, forearm above the worktop, wrist angle | by up to 10.6 mm, 13.4 mm and 3.6° | the same |
| a hand's result against its target (`aims` `status`) | 30 from "short" to "contact" (15 left, 15 right) | the palm now reaches the place it was pushed off |
| "elbow over the pad" | 3 from true to false | the elbow follows the hand to its place |
| the release ids and fingerprints the viewing check names (the rig's release carries the person's parameters, which got three records) | 32 values: 16 release ids, 8 fingerprints and the 8 texts that print them | compared line by line: its findings are the same |
| everything else: eyes, sight lines, reach shares, legs, rigs, standing people | nothing | |

At a worktop without a keyboard, which the library's desks do not have, the push was 74 mm (median man) and 78 mm (tall heavy man). One resting hand still keeps its distance on purpose: over a worktop 66 cm high the
115 kg man's own body holds his hands 18 mm further out.

**The thumb.** The first version failed in pictures: with the push gone the thumb tips were buried in the keys (a designer agent, shown both versions unlabelled, chose the old one). The resting pose lets the thumb hang 17 to 34 mm
below the key tops; the old push had hidden that for one hand. A thumb over a desk is now raised as far as a whole thumb needs, a little over half of the turn at its base and the rest from its middle joint on (`operator.ts` `liftThumb`,
`Targets.restTop`, `[operator.fingers] thumb_*`); raised to the key tops, and all at the base, its web broke into an edge (second round). It moves no measured value. **The designer** (fresh agents, versions unlabelled): round 1 chose the old one (thumbs); round 2 passed the new one narrowly; round 3 passed it and vetoed the old one, whose thumb tips read as cut off. The next point: a crease at the web of the raised thumb ("the best result is the old web with the thumb lifted clear of the keys"). As before, the hands as a whole are below the benchmark: palms hover, cuffs gape, operator C's skin is chalky under lamps.

## Checks made

- `viewer/src/person/chair-binding.test.ts`, 10 tests: what makes a chair a seat; the cushion line; the seat rule for
  three bodies; feet and armrest hands; the chair's adjustments; hands at a desk; a resting palm lies where it is told; a person posed again and again has every finger
  where it was ([the little finger](several-people.md#the-little-finger-that-kept-opening)); what cannot be done is said.
- `server/control-room.test.ts`: the demo's seven people; the three reports; the viewing check at five seats; a person
  seated, aimed, stood up and seated again by command; storing and transferring.
- `tools/room-control-room-check.ts` (headless Chromium, in `bun run check`): seven people drawn; for the three in
  chairs no skin deeper than 4 mm inside any part of a desk or chair, apart from the cushion's and the backrest's
  designed sink (*measured*: 33 to 35 mm and 23 to 25 mm, before the drawn flattening); feet on the floor; the panel.

## The visual review

Two rounds by an independent reviewer agent, a fresh one each round, shown pictures only (the rig's seated operator as
the benchmark, the three seated people from eight to twelve views each, daylight and the lighting view;
`work/seat-at-desks/REVIEW-1.md`, `REVIEW-2.md` and the packets, not committed).

| Round | Verdict | What it asked for |
|---|---|---|
| 1 | **Pass**, all three people, both lights; no blocking defect | a strained two-armed reach of both operators; clearances it could not see (thigh, armrest pad and worktop; the supervisor's front against the desk's edge); both operators posed alike |
| 2 | **Pass**, all three people, both lights; no blocking defect | see the open points below |

After round 1: the supervisor's chair moved 0.06 m back and the desk 0.04 m up; Operator D got one hand in the lap and
another screen to look at; views from inside the desks' knee space were added, which show open space between thigh,
armrest pad and worktop and both feet flat on the floor. A try at resting the operators' hands on the worktop in front
of the keyboard was dropped: the wrists sank into the worktop.

**Still open after round 2** (the reviewer's "should fix", not changed after the pass):

- The hands at a keyboard are one pose used five times: fingers almost straight and fanned, the palm held flat above
  the keys. The rig's hands closed around their grips read as more natural.
- Small dark notches at the corners of the shirt tail where it lies on the seat (the two operators). The rig's seat
  hides the shirt's hem, so the benchmark does not show whether it has them too.
- Minor, and shared with the rig's operator in kind: Operator C reaches with both arms nearly straight, the supervisor
  sits symmetric and stiff, no contact shadow under the shoes, dark trousers merge with the dark chair under the lamps.
- Not visible in any picture, so neither passed nor failed by the reviewer: the armrest pads against the outer thighs
  and the supervisor's heels against the chair's base. The probe finds no skin inside those parts (*measured*).

## Not built, not verified

- **A forward lean.** A person reaching far onto a desk keeps the back on the backrest; a real person would lean
  forward. The solver has a lean, the binding does not use it yet.
- **Hands on a worktop without a keyboard** are placed by the binding (*tested* in numbers) but were not reviewed in
  pictures: both desks of the library have a keyboard.
- **Armrest height** is fixed in the chair; a real chair's is adjustable.
- **Other chairs.** The binding reads the points and records named above; no second chair exists to try it on.
- **Frame cost of seven people** and the load time on Windows: *not measured*.
