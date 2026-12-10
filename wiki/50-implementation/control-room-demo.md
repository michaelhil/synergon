---
title: The control-room demo
tldr: The demo is a concept control room in a room with eight walls - a video wall, a supervisor desk, two operator desks, two rigs and cabling with one deliberate problem. Live since 2026-12-01; since a second release that day it has seven people, three of them seated in task chairs at the desks. Every size of the room and the three new assets is invented or assumed.
status: draft
updated: 2026-12-01
tags: [implementation, demo, room, assets, cabling, assessment]
---

# The control-room demo

## TL;DR

- **What:** *Open demo*, `demo.open` and the template `demo` now make a control room of 13.2 × 12.2 m with eight walls,
  a 2.4 m double door in the middle of the rear wall and no window. The owner asked for it and approved a layout
  drawing first (2026-12-01).
- **In it:** a 7.2 m video wall at the head of the room, a supervisor desk in the middle, an operator desk at 10 and at
  2 o'clock, two rigs at 4 o'clock, a briefing display, three task chairs, seven people, and cabling with one
  deliberate problem.
- **New in the platform:** a room can have any outline ([scene editor](room-layout.md#rooms-of-any-outline)). Three new
  concept assets: the video wall, the supervisor desk and the task chair.
- **Honest limits:** nothing here was measured on a real room. Every size of the room and of the three new assets is
  *invented* or *assumed*. No independent reviewer has looked at the three assets.
- **Seated at the desks** (a second release on 2026-12-01): the supervisor and an operator at each operator desk sit
  in task chairs ([a person seated in a task chair](seated-in-a-chair.md)). In the first release of that day the demo
  had six people: the supervisor and the operator of desk B stood and the chairs were furniture. This page describes
  the demo as it is now and says where the first release differed.
- **Released:** live on the public site since 2026-12-01. *Open demo* there gives the control room; the template `small`
  gives the earlier 8 × 6 m room.

Decisions: [D-65](../20-decisions/decision-log.md#d-65) to [D-69](../20-decisions/decision-log.md#d-69). A fault found on
the way: [F-35](../60-lessons/failures-and-fixes.md#f-35). Checks: [C-101 to C-104](../40-method/checks.md#the-control-room-demo-and-rooms-of-any-outline-2026-12-01).

## What was asked

The owner's words (2026-12-01, verbatim on [the owner's requests](../10-request/original-request.md#2026-12-01-the-control-room-demo)):
a credible demo of a future nuclear control room, in a room with a more interesting geometry and a large central
entrance; a large wall display at the head of the room; a central supervisor desk with a flat, tilted display; two of
the custom workstations at 2 o'clock and 10 o'clock from the supervisor desk; and two rigs behind the supervisor to the
right, at 4 o'clock, facing forward. First a layout drawing, then, once approved, the build.

## The layout drawing

![Floor plan to scale of the proposed control room: an eight-sided room with the wall display at the top, the supervisor desk in the middle, two operator desks at 10 and 2 o'clock, two rigs at 4 o'clock, the double door at the bottom, and a side panel listing the proposal](../img/control-room/layout-drawing.jpg)
*The layout drawing shown to the owner, to scale, head of the room at the top. Look at the clock around the supervisor desk and the shaded wedge of the supervisor's view of the wall display. The side panel is the proposal as it stood then; its last line, a task chair "so people can sit at desks", was not built.*

The owner answered: "Approve, build it".

## The built demo

![The control room in the 3D view from the rear left: the video wall on the far wall showing a plant overview, two people standing in front of it, an operator desk on each side with an operator seated at it, the supervisor seated at the supervisor desk in the middle, two rigs with seated operators in the foreground](../img/control-room/demo-3d.jpg)
*The demo in the 3D view (daylight, headless Chromium, 2026-12-01). The walls toward the camera are cut away. Look at the supervisor seated at the desk in the middle and at the operator seated at each operator desk.*

![The same room as a floor plan: eight walls, the wall display along the top wall, the double door drawn with two leaves in the bottom wall, the furniture and the people's markers](../img/control-room/demo-plan.jpg)
*The same scene as a floor plan. Look at the outline with its cut rear corners and angled front walls, the doorway with two leaves in the rear wall, and the two dimension lines, which give the outline's box (13.20 × 12.20 m).*

![The control room seen from the entrance at eye height in the lighting view: the supervisor seated with his back to the camera in a task chair at the supervisor desk, the video wall beyond on the head wall, an operator desk with its canopy on each side, part of a rig at the right](../img/control-room/demo-from-entrance.jpg)
*The demo as someone walking in through the entrance sees it (lighting view, eye height 1.7 m, headless Chromium, 2026-12-01). Look at how the supervisor sees the whole wall display between the two operator desks, and at the operator desks' canopies, which stand as high as a person.*

![Operator C, a woman in a cap and a blue jacket, seated in a task chair at operator desk B with both hands at its keyboard, looking at the screens in front of her](../img/control-room/demo-desk-b.jpg)
*Operator C seated at operator desk B, her hands at the desk's keyboard (daylight). Look at the forearms laid over the worktop: the keyboard lies far onto a desk that is high for a seated person.*

| The room | Value | How it is known |
|---|---|---|
| Box | 13.2 m wide (east) × 12.2 m deep (north), 4.0 m high | *invented*: a concept, not a surveyed room |
| Floor area | about 154 m² | computed from the outline |
| Walls | eight: the rear (south) wall 10.2 m, two rear corners cut at 45° (2.1 m each), two side walls 8.7 m, two front walls 3.1 m angled 40° toward the head (north) wall of 8.4 m | *invented* |
| Entrance | a 2.4 m double door in the middle of the rear wall (wall 0, offset 3.9 m) | *invented* |
| Window | none | |
| Ceiling lights | 4 across × 3 along | *invented* |

The numbers are records of `assets/manikin/params/runtime-scene.toml` (`[demo.*]`), each with its class and evidence.

## What stands where, by the supervisor's clock

Twelve o'clock is the direction from the supervisor desk toward the head wall.

| Object | Id in the scene | Where |
|---|---|---|
| Wall display (the [video wall](#the-video-wall)) | `wall-display` | 12 o'clock, centred on the head wall |
| [Supervisor desk](#the-supervisor-desk) | `supervisor-desk` | the centre of the clock, at 6.6 m east and 5.2 m north, facing the wall display; 0.04 m above its lowest height (worktop 0.78 m) for the tall supervisor seated at it (first release: raised 0.36 m for a standing supervisor) |
| Operator desk A and B (the [operator desk built from photos](../75-operator-desk/overview.md)) | `desk-a`, `desk-b` | 10 and 2 o'clock, each 4.5 m from the supervisor desk (centre to centre), each turned 15° inward |
| Station A and B (Rig B) | `station-a`, `station-b` | the pair at 4 o'clock, 4.5 m away, side by side, facing forward |
| Freestanding display (a briefing display) | `display-a` | rear left, kept from the small room |
| Three [task chairs](#the-task-chair) | `chair-a`, `chair-b`, `chair-s` | at desk A, at desk B and at the supervisor desk, each 0.07 to 0.16 m behind its desk's edge with a person seated in it |
| Entrance | | 6 o'clock |

Each desk and its chair are one workstation (`workstation-a`, `workstation-b`, `workstation-s`): the workstation stands
where its desk does, so moving it moves the desk with its chair and the person in it, and removing it removes all three.
The desk and the chair keep their ids, and commands that name them work as before.

*Tested* (`server/control-room.test.ts`): each object stands at its hour, everything stands inside the walls, and no two
pieces of furniture share floor, except each chair and the desk it stands at (the chair's base is under the worktop).
If a library lacks the supervisor desk, the operator desk, the chair or the video wall, the demo opens without that
part and without the people who would sit there (it needs only a station, a freestanding display and a wall display).

## The people

| Person | Body | Where | Aims |
|---|---|---|---|
| Operator A | median man | seated in Station A | operating |
| Operator B | small woman (5th percentile) | seated in Station B | operating |
| Supervisor | tall man (95th percentile) | seated in `chair-s` at the supervisor desk | hands at the keyboard; looks at the wall display |
| Operator C | median woman | seated in `chair-b` at operator desk B | hands at the keyboard; looks at the small screen in front |
| Operator D | median man | seated in `chair-a` at operator desk A | right hand at the keyboard, left in the lap; looks at the right big screen |
| Standing person 1 | median man | in front of the wall display, 3.6 m from it | looks and points at the wall display |
| Standing person 2 | median man | beside the first | looks at the wall display |

Five of the seven are seated: the two operators in the rigs, and three in task chairs. Straight-line distances from each
person's eyes to the centre of the wall display, by `person.measure` (*tested* on the scene as built, 2026-12-01):
Supervisor 7.6 m, Operator A 10.1 m, Operator B 10.9 m, Operators C and D 6.7 m, the two standing people 3.8 and
4.0 m. Measured square to the wall, the rigs' eyes are about 9.4 m from it (the coordinator's figure, *not verified*
here). The layout drawing gave 7.7 m for a seated supervisor.

How people stand, look and point is on [several people](several-people.md); how they sit in a task chair is on
[a person seated in a task chair](seated-in-a-chair.md).

## The cabling and its one deliberate problem

The demo comes cabled by the same planner as before ([cabling layer](cabling-layer.md)). *Tested* with `layer.list` on
the scene as built:

| Part | In the demo |
|---|---|
| Raised floor | 0.3 m |
| Equipment | the rack and the distribution board on the west wall; 8 floor boxes |
| Trays | 6: a data spine (T1) and a power spine (T2) across the room, a north branch of each to the wall display (T3, T4), a south branch of each to the rigs (T5, T6). They are 0.4 % to 5.8 % full, against a limit of 40 % |
| Cables | 37: 9 data cords and 9 installed data cables, 8 power cords and 8 installed power cables, 2 HDMI cords, 1 HDBaseT link |
| The wall display's video | already HDBaseT, 19.8 m, along T1 and T3 |

Every installed cable is told which trays it takes: the spine, or the spine and the branch nearest its far end.

**The one deliberate problem** is `W016`, the HDMI cord from the rack to the supervisor desk's display: 8.5 m against the
5 m an HDMI cord reaches. It is there so that an agent can be shown fixing it. `layer.set` with `W016` as
`video-hdbaset` gives a link of 11.0 m in a data tray and no problems (*tested*).

The loads on the new assets' ports (2200 W for the video wall, 320 W for the supervisor desk) are *assumed*.

## What the viewing check says

This is the product's own check, `assessment.check` ([viewing check](assessment.md)). It works from the model only,
with five draft checks that no person has accepted. Since the people sit at the desks it gives 32 findings at 5 seats, 9 of
them outside (*tested*, 2026-12-01): the five seats are the two rigs and the three occupied task chairs, and a chair's
own displays are the screens of the desk it stands at
([the findings of the chairs](seated-in-a-chair.md#the-viewing-check)). Run on the demo of the first release, with its standing supervisor (*tested*, 2026-12-01): 14 findings at
2 seats, 4 outside in the model, none too close to call, 10 with no checked eye outside (7 of them far inside their
limits). The two seats were the rigs. The rigs' findings are the same in both:

| Finding | Result in the model |
|---|---|
| Briefing display, angle off its centre line (at most 30°) | **outside** for every checked eye: 41.3° to 41.6° from Station A, 40.5° to 40.7° from Station B. A real finding of this layout: the briefing display is turned toward the middle of the room, not toward the rigs |
| Each rig's own main monitor, vertical angle (−40° to 0°) | **outside** for the small woman's relaxed eye (+3.5°) at both stations. The monitors stand a little high for a small seated person, as in the small room |
| Wall display, angle off its centre line (at most 30°) | no checked eye outside: 27.0° to 27.1° from Station B, 0.64 m of sideways movement from the limit; Station A is far inside the limit |
| Wall display, distance against its size (no nearer than half its larger dimension) | far inside the limit for both seats |
| Each rig's own main monitor, distance (at least 500 mm) | no checked eye outside: 849 to 870 mm |

The check lists as *not assessed*: the four standing people (it looks at seated viewers only), the three desks (a desk
has no seated viewer of its own), and what of the wall display is hidden behind a viewer's own monitor.

## What the layout drawing's sight-line estimate says

This is **not** the viewing check. It is an estimate made by the script that drew the layout drawing, in plan view only,
with the tall parts of the desks treated as blocking everything behind them. It is *not verified* in 3D and is not part
of the product.

| Viewer | How much of the wall display's width is in view (plan estimate) |
|---|---|
| Supervisor | all of it, between the two operator desks |
| Station A | about 85 %, 17° off the display's centre line |
| Station B | about 56 %, 28° off the centre line; operator desk B hides the rest |
| A person seated at an operator desk | none: the desk's own canopy and big screens are 2 m high |

These are properties of the owner's layout with the existing operator desk. They were stated to the owner with the
drawing and left as they are.

## The three concept assets

Each was built by its own builder agent from one common brief, without photographs. **Every size is invented or
assumed; none is measured.** Each passed its own asset check (0 failures, 0 warnings, as the builders reported). **No
independent reviewer has reviewed any of them**, and no person other than the coordinator, looking at the contact
sheets, has judged them. Compare the [operator desk](../75-operator-desk/overview.md), which was built from photos and
went through independent reviews.

### The video wall

![Contact sheet of the video wall: six views of a long, thin display 7.2 m wide; the panel labelled Rear shows the plant-overview picture, the panel labelled Front shows the mounting frame behind it](../img/control-room/video-wall-sheet.jpg)
*The video wall's contact sheet. The picture side is in the panel labelled "Rear" and in the perspective view; the panel labelled "Front" shows the mounting frame on the wall side. The scale bar is 0.5 m.*

![The video wall's picture seen from 7.7 m away at an eye height of 1.25 m: a plant overview with a loop diagram in the middle, trend strips left and right, alarm tiles top left](../img/control-room/video-wall-from-supervisor.jpg)
*The wall's built-in picture from the supervisor's distance in the drawing (7.7 m, eye 1.25 m up). The picture is invented and names no real plant.*

| | |
|---|---|
| What | a seamless LED video wall, `video-wall@1`, kind *display*, variant *wall* |
| Active surface `S_screen` | 7.20 × 2.025 m (32:9); lower edge 1.25 m above the floor at neutral, centre 2.26 m |
| Footprint | 0.14 m deep, 7.26 m wide; from 1.22 m to 3.31 m above the floor |
| Joint | `J_mount_height`: slides −0.25 to +0.35 m (*assumed*) |
| Ports | `D_port_power` (power inlet, 2200 W ± 800: about 150 W per m² on 14.6 m², *assumed*); `D_port_video` (HDMI in) |
| Size of the model | 2,298 triangles, 5 draw primitives, 0.08 MB |
| Numbers behind it | 32: 25 invented, 7 assumed |

Its built-in picture (`screen_wall`, 2048 × 576 px) is new: a mimic of a pressurised-water plant's loops, turbine and
switchyard, with trend strips and alarm tiles. To carry it, a spec's own material may now name a built-in picture
([asset contract](../40-method/asset-contract.md#7-materials-palette), [D-68](../20-decisions/decision-log.md#d-68)).

### The supervisor desk

![Contact sheet of the supervisor desk: a wide curved worktop on a leg frame with one long display lying in the top, tilted up at its far edge, a keyboard in front of it](../img/control-room/supervisor-desk-sheet.jpg)
*The supervisor desk's contact sheet. Look at the side views: the display lies in the top and rises toward its far edge, carried by a hinge and arms with no stay behind it.*

| | |
|---|---|
| What | a wide, low sit-stand console with one large display lying in the top, tilted toward the user; `supervisor-desk@1`, kind *desk* |
| Worktop | about 2.70 × 1.00 m, a gentle arc |
| Footprint | 1.09 m deep, 2.70 m wide; 1.00 m high at neutral (the display's far edge is 0.26 m above the worktop) |
| Display surface `S_display` | 2.00 × 0.56 m; it shows the same plant-overview picture |
| Joints (*assumed*) | `J_desk_height`: 0 to 0.46 m (worktop 0.74 m at neutral, 1.20 m at the top); `J_display_tilt`: 10° to 40° from horizontal, 20° at neutral |
| Ports | `D_port_power` (320 W), `D_port_data` (network), `D_port_video` (HDMI in) |
| Reference points | `D_floor`, `D_user`, `D_desk_surface`, `D_desk_front_edge`, `D_keyboard`, `D_display_center` |
| Size of the model | 10,298 triangles, 23 draw primitives, 0.30 MB |
| Numbers behind it | 96: 71 invented, 25 assumed |

Two known limits. At 20° the display faces up more than the limit for offering live content, so **live screen content
is not offered on it** and the viewing check lists it as a panel unless it is named as the target. The display is
carried by its hinge and four arms with no rear stay (the builder's own note).

### The task chair

![Contact sheet of the task chair: a five-star base with castors, a gas lift, a dark blue seat and high backrest, a headrest and two armrests](../img/control-room/task-chair-sheet.jpg)
*The task chair's contact sheet (the chair since the second release of 2026-12-01: its cushion is 55 mm shorter than in the first). The scale bar is 0.5 m.*

| | |
|---|---|
| What | a 24-hour control-room chair: five-star base with castors, gas lift, seat, high backrest, headrest, two armrests; `task-chair@1`, kind *furniture* |
| Footprint | 0.78 m deep, 0.72 m wide; 1.27 m high |
| Joints (*assumed*) | `J_seat_swivel`: ±180°; `J_seat_height`: cushion top 0.42 to 0.54 m, 0.47 m at neutral; `J_back_recline`: 0 to 20° |
| Reference points a seated person is bound to | `D_seat_ref` (with the cushion's measured top line), `D_seat_front`, `D_armrest_L`, `D_armrest_R`, `D_backrest_ref`, `D_floor` |
| Screens, ports | none |
| Size of the model | 24,422 triangles, 22 draw primitives, 0.50 MB |
| Numbers behind it | 149: 120 invented, 29 assumed (the first release's chair: 145) |

*Furniture* is a new kind of asset: its first role is `furniture` ([asset contract](../40-method/asset-contract.md#1-files-of-an-asset)). The viewer lists it under "Furniture" with
a chair icon. Since the second release of 2026-12-01 this chair is furniture a person can be seated in: its cushion is
0.425 m long (0.48 m in the first release's chair, too deep for a median woman) and it carries the cushion compression and the
measured cushion line the seated person needs ([what changed in the chair](seated-in-a-chair.md#the-chair)). The
first release's chair is furniture only.

## The small room, as a template of its own

The former demo is still there: the 8 × 6 m room with two stations, a wall display, a freestanding display, an
operator desk, four people and its own cabling (24 cables, the too-long HDMI cord `W011`). It is the template `small`:
`workspace.create`, `project.create` and `project.scene` take `template: "empty"`, `"demo"` or `"small"`
([remote commands](../80-reference/remote-commands.md#create-and-rename)).

Everything this wiki wrote about "the demo" before 2026-12-01 describes the small room: the four people, the 24
cables, `W011`, the viewing check's 14 findings with 2 outside. The feature tests and the five older browser checks
still run on the small room ([D-66](../20-decisions/decision-log.md#d-66)).

## What it costs to draw

*Measured* on one Apple M2 in headless Chromium at 1600 × 1000, each frame drawn in full with its shadow maps and read
back (the worst case: a camera that only moves keeps the shadow maps), median of 12 frames, 2026-12-01:

| Scene | Lighting view | Daylight |
|---|---|---|
| The small room (4 people) | 19.9 ms | 17.1 ms |
| The control room (6 people) | 23 to 25 ms | 20 ms |

The control room costs about a fifth more per frame. Its 4 × 3 grid of ceiling lights costs nothing measurable against
3 × 2 (24 to 27 ms). Other machines and browsers are *not verified*. Loading the asset library at a server's start takes
about 2 s longer with the three new assets (their builds: 0.4 to 0.7 s each).

## Not built

- **An editor for the outline.** The corners of an outline cannot be dragged or typed in the room panel. An outline is
  set with `room.set`, by an agent or on the command line.
- **Live content on the supervisor desk's tilted display.**
- **An independent review** of the three new assets.
- **A new shared example on the public site.** The scene stored there as "Examples / Control room" was made before
  this release, and a release does not replace it: it stays the small room until someone replaces it by hand.

Built since this list was first written: **people seated at the desks**. The approved drawing said the task chair was
needed "so people can sit at desks"; the first release of 2026-12-01 left that out
([D-67](../20-decisions/decision-log.md#d-67)), the second has it
([a person seated in a task chair](seated-in-a-chair.md), [D-69](../20-decisions/decision-log.md#d-69)).

What follows from this list is on [next steps](../90-next/next-steps.md#after-the-control-room-demo-2026-12-01).
