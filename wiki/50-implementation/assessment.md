---
title: Viewing check (assessment, step 1)
tldr: The first step of the assessment framework. One scene command, assessment.check, asks whether seated viewers see their own screen and the placed displays within five draft checks, in the model as drawn. It stores nothing. The viewer shows the reply by seat and draws each finding as a figure and, in the 3D view and the plan, as geometry in the room: the zone from the target, the checked eyes, the angle.
status: living
updated: 2026-12-01
tags: [implementation, assessment, standards, agents, viewer]
---

# Viewing check (assessment, step 1)

## TL;DR

- **One command, `assessment.check`.** It reads the scene and answers; it stores nothing and is never an edit. The same
  on a local installation and on the public site, over HTTP, MCP and the command line.
- **Model only.** It says what the model as drawn gives. Nothing is verified on site, and every finding says so.
- **Five draft checks**, each a wiki page with its limits: three for a seat's own display, two for a group-view display.
  No check is accepted by a person yet. The source is review guidance, not a requirement.
- **Three words per eye:** *inside*, *outside*, *too close to call*. The third applies when the eye is nearer to a limit
  than the model itself is known.
- **In the viewer:** a section at the top of the Assessment tab (hidden for now: Layout only since 2026-12-07), the findings by seat with the worst first, and a card
  per finding with a figure drawn like a sheet of an engineering drawing.
- **In the room:** the selected finding is drawn in the 3D view and in the plan: the zone from the target (cone, wedge
  or shell), the checked eyes as marks that can be chosen, the sight line, the angle with its value and limit.
- **Additive.** The older screening, its four commands, every stored format and every asset are unchanged
  ([D-64](../20-decisions/decision-log.md#d-64)).

Commands: [remote commands](../80-reference/remote-commands.md#viewing-check). Check pages:
[11.3.1.2-1](../85-standards/checks/nureg0700r4.11.3.1.2-1.md), [-2](../85-standards/checks/nureg0700r4.11.3.1.2-2.md),
[-3](../85-standards/checks/nureg0700r4.11.3.1.2-3.md), [12.1.1.3.1-2](../85-standards/checks/nureg0700r4.12.1.1.3.1-2.md),
[-3](../85-standards/checks/nureg0700r4.12.1.1.3.1-3.md).

## What it is, and what it is not

| It is | It is not |
|---|---|
| a check of geometry in the model: angles and distances from seated eyes to screens | a verification of a room; nothing is measured on site |
| five guidelines of NUREG-0700 held as **draft checks** | an accepted rule set; no person has accepted a check |
| a statement about named eyes of a body model fitted to a 2012 survey of US Army personnel | a statement about your staff |
| an answer for the seat and the monitor **as set** | an answer for every adjustment of the seat and the monitor |
| separate from the screening | a replacement for it: the [screening](../85-standards/workstation-screening.md) needs site evidence and keeps its own commands, saved runs and tab section |

It does not look at standing viewers, which way the seat faces (a display behind the viewer can be inside every
limit), see-over, reach, legibility, a forward lean, or a desk without a seat (a desk has a
seated viewer when an occupied task chair stands at it:
[a person seated in a task chair](seated-in-a-chair.md#the-viewing-check)). Every
reply lists these under *not assessed*.

## The data model

| Thing | Where | In short |
|---|---|---|
| **Check page** | `wiki/85-standards/checks/<id>.md`, one fenced TOML block each | id `nureg0700r4.<clause>`, the edition and where it was read, the strength word of the source (`should`), `state = "draft"`, the measure, the reference direction, variants with a limit and sometimes a preferred band, worked examples that run as tests. Paraphrase only, no source text. A server reads and validates the pages once; a local installation reads them again when a page's file has changed |
| **Measure** | `shared/assess/measures.ts` | five kinds: vertical angle, horizontal angle in plan, angle off a display's normal in plan, distance, distance as a multiple of the display's larger dimension. Pure geometry |
| **Eyes** | `shared/assess/people.ts` | per seat: the eye at the 5th percentile of women's and the 95th percentile of men's *sitting eye height*, each upright and relaxed (40 mm lower: an allowance, not a posture), and the person seated in the scene, as placed |
| **Command** | `assessment.check {viewer?, target?, checks?, variant?}` | without arguments: every occupied seat against its main display and every placed display |
| **Reply** | `shared/assess/reply.ts` | below |

The reply (`synergon-check/1`):

| Part | What it carries |
|---|---|
| `text` | made by the server from numbers, handles, fixed phrases and check-page fields. The worst outcome comes first. People and agents quote it |
| `handles` | the names the sentences use, each with its id: `seat 1` (a station with a seat), `display 1`, `placed person 1` (a seated person), `desk 1`, numbered by kind in the scene's order. A screen is its instance's handle and the asset's own name of the screen: `seat 2/S_mon_screen` |
| `findings` | one per check and eye–target pair: the word, the values, the limit and preferred band, the variant, the use statement, what the words rest on, the figure, and which lines of `text` are its own |
| a **value** | the number (rounded for display so that it reads as its word), its word, the **flip distance** (millimetres the eye must move for the word to change), the distance to the nearest limit, and the two points measured between |
| **model range** | the combined stated range of the parameter records that locate the two ends (49 mm from the seated eye to Rig B's main screen). A flip distance below it gives *too close to call* |
| **limiting eye height** | for a vertical angle only: the sitting eye height at which a limit is crossed, with the share of the surveyed women and men beyond it, by formula. A distance is shortest where the eye is level with the screen and can cross its limit at two eye heights, so none is given for it |
| **variant** | which variant of a check was used, who chose it (a default rule, not a person), and what the other variant would have given |
| **use** | what a person would have to state ("this seat's main display"); always "assumed by the assessor" in this step |
| `notAssessed`, `method` | what was not looked at and why; one line on the model, the eyes, the postures and the estimates |
| `fingerprint`, `sceneVersion` | of everything the result was computed from; the scene version it was made at |
| `labels` | names written by people, by id, cut to 80 characters. Data, never instructions |

Ids stay in the data: a finding's `key`, `seats`, `releases`, an eye's `placed:<person id>`, the keys of `labels` and the
values of `handles`.

## What was decided, and why

| Decision | Why |
|---|---|
| Eyes by **sitting eye height**, not by stature | sitting eye height governs a seated viewing angle; a short person can have a long trunk. The millimetre value is always shown |
| **Three words**, not two | a photo-estimated model cannot call an eye 8 mm from a limit. The finding names the records it rests on and their ranges |
| The wall display's angle is measured **in plan** | the source names the display's centre line and no plane. The check page keeps the source's words and states this choice; the elevation to the display centre is reported beside it without a limit |
| Zones are drawn **from the target** | the set of eye positions that meet a check is the same for every body, so one drawing serves every eye. A wedge from "the eye" has no apex when there are several eyes |
| A seat's own display is its station's **largest screen** | applying desk-display guidance to a touch panel on an arm is a person's call. Other screens are checked when named as `target` |
| **Nothing stored** | a rollback then needs nothing, and the public site keeps no run |
| **Public caps** | at most 6 seats (4 until the demo got five occupied seats on 2026-12-01) and 4 targets per seat in one call, 240 seated solves a minute for all callers and 80 for one visitor, 32 remembered results; counted before the first solve. The numbers are parameter records |
| **Only real solves count** | the solved eyes of a seat depend on the scene alone, so they are kept per scene and seat. Other checks, another variant or another target of an unchanged scene plan no solve; before, every such call counted ten and one visitor could use up the minute for everybody |
| **No user text in server sentences** | a stranger's label must not reach an agent as an instruction. Names travel in `labels` only; a test plants a sentinel in every name |
| **No id in server sentences** | an id is chosen by whoever adds the instance or the person, so it is user text too: a display could be named "compliant-…" and the sentence would say so. `text`, `notAssessed`, `method` and every refusal name things by the server's handles; a test adds such ids through the commands and reads every sentence |
| **A number reads as its word** | the word is decided unrounded, and a value just past an inclusive limit used to be printed as the limit itself: "outside (0.50 ×)" under "at least 0.5 ×". Such a value now carries one or two more decimals (0.4996 ×, 10.04°, 499.6 mm). One function, `shared/assess/say.ts`, makes the number for the sentence, the figure and the room's label; no word changes |
| **Honest words** | never "pass", "compliant" or "meets"; every finding says "draft check, not accepted by a person" and "in the model". A test scans the replies |
| **Adds and never changes** | no scene field, no stored format, no asset and none of the four screening commands changed, so an older release still reads everything ([checks](../40-method/checks.md#the-viewing-check-2026-12-01)) |

## In the viewer

The Assessment tab has two parts. **Viewing check (model only)** stands at the top. **Screening (needs site evidence)**
keeps the earlier content under its own heading. Both headings appear only when the server lists `assessment.check`
in `GET /api/commands`.

- **Run viewing check** sends the command without arguments and shows the reply's counts line, the findings by seat
  with the worst first, one folded line per seat for findings far inside their limits, the *not assessed* list and the
  method. Every sentence is a line of the server's `text`, shown as given; the viewer adds only short fixed phrases
  of its own (the stale notice, "N far inside their limits", the labels in the room). Names come from `labels` and
  are set as text.
- **A finding's card** opens over the drawing, on the side away from the seat (in the panel on a narrow screen). It
  holds the result, the figure, then the server's other lines: limit and preferred band, the nearest change of word and
  what it rests on, the limiting eye height, the variant, the use, the check's id and source with the draft phrase and
  a link to its page, and the method.
- **In the room** the finding is drawn as geometry ([below](#in-the-room)). Another eye is picked in the figure's
  list (its rows are 24 px high: the stated way to pick an eye) or by its mark in the 3D view. Closing the card clears
  the drawing. Every change of the selection (a finding and one of its eyes, or none) reaches the room through one
  function, `showFinding` in `viewer/src/room-app.ts`. The panel tells the room in one place (`tell` in
  `assess-view.ts`) and only when what the room shows changes: a repaint of the panel rebuilds nothing.
- **The card and the room share the drawing.** The camera glides to the finding and frames it in the part of the
  drawing the card leaves free. A button in the card's heading makes the card small (heading and result only), so the
  room has most of the drawing; the same button brings the whole card back. The card lies under the page's notices
  and ends above the view tools, so both stay in reach.
- **The camera of before.** The room camera as it stood before the first finding is kept as data. Closing the card
  gives it back: by a glide; at once when the 3D view is not on screen or an operator's eye is; into the camera kept
  for the room when one asset is shown alone. A glide's end counts as where the camera stands, so a finding opened
  while the camera still glides back loses nothing. A camera the person moved is left where they put it: closing the
  card, or making it small, moves the camera only while it still stands where the last frame put it. *Fit* and a
  restored view stop a running glide.
- **Keyboard.** Escape closes the card from inside it, from a mark in the 3D view and from the finding's row. Enter
  on a mark picks its eye and the focus stays on that mark.
- **A narrow screen:** the card opens in the panel, and the figure keeps its full size there and scrolls sideways.
- **A changed scene:** when the scene version differs from the reply's, the section says so and offers *Check again*.
  The card closes, no finding of the old result can be opened, and every mark of it leaves the room.
- **A refusal** (`public_limit`, `busy`) shows the server's message and hint.
- **A reply this page cannot read.** A reply whose schema is not `synergon-check/1` (a newer server under a page left
  open) gives one sentence, "Reload the page: the viewing check on the server is newer than this page.", and nothing
  is drawn. A finding of the right schema without what the figure reads gives one sentence too and leaves no card.

### The figure

One SVG per finding, a pure drawing of the reply's `figure` and `values` (`viewer/src/assess-figure.ts`). It is built as
marks (data) and rendered with `createElementNS` and `textContent`; no markup is made from strings. The shapes
themselves come as numbers from a small pure module, `viewer/src/assess-geometry.ts`: the zone's edges, the eyes, the
sight line, where its dimension goes and the distance to the nearest limit, in the figure's plane and in the room. A
drawing in the 3D view can use the same numbers.

| Part | Shows |
|---|---|
| Main view | to scale, in the plane the reply names (side view or plan): the zone from the target, the target with a crosshair and the screen's profile, the centre line, every checked eye, the picked eye's sight line with its dimension and its distance to the nearest limit |
| Detail A | the eyes enlarged, each with an item number; an upright eye and its relaxed eye joined by a thin line |
| List of eyes | per item: mark, eye, posture, sitting eye height, value, word, distance to the limit. The person seated in the scene is named as in the sentences, by the server's handle ("placed person 2"), also in the title block and on an eye's mark in the room |
| Title block | the check and its source, "draft check, not accepted by a person", seat and target, scene version, fingerprint, eyes and postures |

| Meaning | Drawn as |
|---|---|
| limit | solid line, 1.7 px |
| preferred band | dashed line with a light 45° hatch |
| horizontal or reference axis | long dash, dot |
| eye inside | small ink disc |
| eye too close to call | ring |
| eye outside | larger disc in magenta with a ring about it |
| posture | upright bare; relaxed in a thin diamond; as placed in a thin square |

The drawing is dark ink and one alert hue. Magenta is used nowhere else in the viewer: not by selection and measuring
(teal) and not by the cabling. A word is told by size and fill as well as by hue, so the figure reads without colour.
Labels have a paper-coloured halo and give way to each other. There is no tick and no "pass".

Every colour, weight and dash is a CSS custom property in `viewer/room.css`, set once for daylight (on `.room-app`)
and once for the lighting view (on `.rm-drawing-dim`). A script reads them from an element of the drawing with
`getComputedStyle(element).getPropertyValue(name)`, as the cabling layer reads its colours.

| Token | For | Daylight | Lighting view |
|---|---|---|---|
| `--as-ink` | limit lines, eye marks, the sight line, text | `#20332c` | `#e6ece4` |
| `--as-ink-soft` | dimension, leader and centre lines | `#55655c` | `#a9b6ac` |
| `--as-note` | notes, captions, small headings | `#5a6a61` | `#a3b0a6` |
| `--as-preferred` | the preferred band's dashed line | `#20332c` | `#e6ece4` |
| `--as-outside` | the alert hue: an eye outside | `#b0006a` | `#ff79b8` |
| `--as-close` | the ring of an eye too close to call | `#20332c` | `#e6ece4` |
| `--as-paper`, `--as-halo` | the sheet; the halo behind labels and marks | `#fdfdf9` | `#1c2220` |
| `--as-tint`, `--as-hatch` | the zone's fill; the preferred band's hatch | ink at 5.5 % and 17 % | ink at 6.5 % and 20 % |
| `--as-w-limit`, `--as-w-line`, `--as-w-thin` | line weights | 1.7, 1, 0.7 px | the same |
| `--as-dash-preferred`, `--as-dash-centre` | dashes | `6 3.5`; `13 3 2 3` | the same |

![The figure for Station B's main display: a side view with the zone from the target, five checked eyes, one of them outside the 0° limit by 54 mm, a detail of the eyes, the list of eyes and the title block](../img/viewer/viewing-check-figure.jpg)
*The viewing check's figure for Station B and its main display, vertical viewing angle (the small room, then the demo scene, 2026-12-01, headless Chromium).*

### In the room

The selected finding is drawn in the room itself: in the 3D view, and for an angle measured in plan also in the floor
plan. The numbers are the figure's own. A pure module, `viewer/src/assess-room.ts`, turns `figure.zone` and `values`
into shapes in room coordinates; `viewer/src/room-assess-3d.ts` draws them in the 3D view and
`viewer/src/assess-plan.ts` in the plan.

| Check | The zone, drawn from the target | Beside it |
|---|---|---|
| Vertical viewing angle | the horizontal plane through the target and the cone at the limit angle above it, as sectors toward the seat (light surfaces); the limit's two lines and the preferred band's two dashed lines in the vertical plane through the picked eye | the eye's horizontal (long dash, dot), the sight line, the arc between them |
| Angle off a display's centre line; horizontal angle to an own display | a vertical-sided wedge about the display's normal (or the seat's axis): a flat sector at the picked eye's height with its limit edges, the preferred edges dashed, the centre line; its footprint on the floor, faint, with posts at the limit edges | the level line from under the target to the eye, the arc at the display (or at the eye), the true sight line as a thin line |
| Minimum distance; distance as a multiple of display size | the near limit as a patch of a sphere about the target point (for a display: about the nearest point of its active area), toward the seat; the limit's arc in the vertical plane through the picked eye, with its radius written | the sight line with the distance on it |

| Part | Drawn as |
|---|---|
| Lines in the scene | unlit lines of a fixed width in pixels (three.js fat lines), not tone-mapped, casting no shadow; a little heavier than on the sheet. Where a surface is merely cut off the line is pale: only a limit is drawn strong |
| Hidden parts | what stands behind furniture or a person is drawn again, fainter and in short dashes |
| Surface | one light tint per limit surface; no stacked volumes |
| The room | a little paler while a finding is shown (one sheet across the view), so the lines carry; the room and the people still read |
| Checked eyes | the figure's own marks, as elements over the picture, always in front (an eye sits inside the manikin's head). A mark is a button: choosing it picks that eye; it is reached by keyboard too |
| Target | a crosshair over the picture at the point the value was measured to |
| Labels | the band's ends at the ends of their lines; the value with the limit on a plate ("+3.5° · limit −40° to 0°"); the distance to the nearest limit ("54 mm beyond the limit", "264 mm to the limit"). Numbers and fixed phrases only. A label keeps off the marks, the other labels and, where it can, the lines |
| Stamp | one line at the foot of the drawing: "Viewing check, model only · draft checks · scene version N" |

With a result and **no finding selected** the room shows only the checked eyes of every seat, each by the figure's
own mark of the worst word it has in any finding of its seat: the alert disc for *outside*, the ring for *too close
to call*, a small soft disc for neither. Its name says the same ("too close to call in 1 of 7 checks"). Choosing one
opens the first finding in which it has that word. When the scene has changed since the check, or the tab is left,
nothing of the check is drawn. A word this page does not know (a newer server's) is drawn as a dashed ring with the
word beside it, never as the calm disc of *inside*.

Colours, weights and dashes are the `--as-*` tokens, read from the drawing at every update while something of the
check is shown, so the lighting view has its own. The plan is drawn on light paper in either view and keeps the daylight tokens. A saved picture carries the
marks, the labels and the stamp.

The camera looks at a vertical angle from the side and a little behind, at an angle in plan from above and behind the
seat, at a distance from further behind. Of a few such places it takes the one from which the fewest of the eyes, the
target and the labels are covered by another object of the room. A standing person counts as a column; its half
width is a parameter record (`[assess.view] standing_half_width`). It moves only the camera.

The 3D drawing is a module of its own (30 kB), loaded when the check first has something to show in the 3D view; if
that load fails it is asked for again the next time. The default page loads nothing of it; the 3D view's own script
grew by 3 kB (a layer's hooks and the camera glide). The long dash, dot of a reference axis replaces two pieces of
three.js's fat-line shader; a test holds that each piece is in three's file exactly once.

A placed person is named by the reply's handle ("placed person 2"), looked up by the id it stands for; no id is in a
text or an attribute of the figure or of a mark.

![The vertical viewing angle of Station B's main display drawn in the 3D view: the wedge from the target with the 0° and −40° limits and the dashed preferred band, the cone's surface, five eye marks at the operator's head, one of them outside in magenta, the value +3.5° on a plate and 54 mm beyond the limit](../img/viewer/viewing-check-in-room.jpg)
*The same finding as the figure above, drawn in the room (the small room, then the demo scene, 2026-12-01, headless Chromium, enlarged twice).*

## What the demo room shows

This section describes the **small room** (template `small`), which was the demo when the viewing check was built. The
demo since 2026-12-01 is a control room; its result is [at the end of this section](#the-control-room-demo).

The small room has two stations, a wall display and a freestanding display. `assessment.check` gives 14 findings
at 2 seats: 2 outside in the model, none too close to call, 12 with no checked eye outside (7 of them far inside
their limits). *Tested* on 2026-12-01; the reply text is a golden file (`server/fixtures/viewing-check-demo.txt`).

| Finding (Station B) | Result in the model |
|---|---|
| Main display, vertical angle (limit −40° to 0°) | outside for the small woman's relaxed eye: +3.5°, 54 mm beyond the limit. Too close to call for her upright eye (+0.9°, 14 mm) and for the person as placed (−0.5°, 8 mm). Inside for the large man's eye. Preferred band met by nobody. Model range ±49 mm |
| … limiting sitting eye height at 0° | 712 mm upright (below it: 12 % of the surveyed women, 0 % of the men); 752 mm relaxed (56 % and 6 %) |
| Wall display, angle off the centre line (at most 30°) | 25.6° to 25.8°: no checked eye outside; the seat would cross the limit 264 to 279 mm further sideways. Preferred band (20°) met by nobody. As "individual viewers in a fixed location" (10°) every eye would be outside |
| Main display, distance (at least 500 mm) | 849 to 870 mm |

In words: the main monitor of both stations stands a little high for a small seated person. The centre of its picture
is level with or above her eye. Whether that matters on site depends on the real monitor height, which the model knows
to ±40 mm from a photograph.

### The control-room demo

On the control-room demo (live since 2026-12-01) the same command gives 14 findings at 2 seats, the two
rigs: 4 outside in the model, none too close to call, 10 with no checked eye outside (7 of them far inside their
limits). *Tested* on 2026-12-01 on the scene as built. The two rigs' monitors read as above. The freestanding briefing
display is about 41° off its centre line for both seats (limit 30°): outside. The wall display is 27° off its centre
line for Station B, with no checked eye outside. The four standing people and the three desks are listed as not
assessed. Detail, and the layout drawing's separate sight-line estimate:
[the control-room demo](control-room-demo.md#what-the-viewing-check-says).

## Checks

`bun test server` runs them as part of `bun run check`; the browser part runs in the full check only. Where a line
below says "the demo", it runs on the small room, the demo when these tests were written; `server/control-room.test.ts`
holds that the check answers for both seats of the control-room demo.

- `server/assessment-golden.test.ts`: a saved run of the older screening, replayed to an equal report. A saved run stores
  the scene of parts as it was (its lock names the exact releases) and is replayed only on those releases; the fixture
  was written again in that shape on 2026-12-10 (rooms made of parts), after a probe showed the same report as the
  fixture before it.
- `server/assess-measures.test.ts`, `assess-checks.test.ts`, `assess-people.test.ts`: known answers, mirrored and moved
  rooms, exactly on a limit, the drawn zone against the word at 2,000 positions, the pages' own examples.
- `server/assess-check.test.ts`: the demo's numbers and text, arguments and refusals, public caps before the first
  solve, 31 calls with other checks on one scene answered from two seats' solves, a visitor's own allowance, the sentinel in every name, hostile ids added through the commands and found in no sentence, the word scan,
  nothing written.
- `server/assess-say.test.ts`: a value just past an end of a band is shown with the decimals that say so (the three
  cases of the review, and a sweep about every end); a display moved to just nearer than its limit reads the same in the
  sentence, the figure and the room's label.
- `server/assess-figure.test.ts`: for every finding of the demo, every eye is drawn on the side of the limit its word
  says; the drawn limit lines are the zone's; the geometry module gives the same eyes in the plane and in the room; a
  planted name reaches the drawing only through `textContent`.
- `server/assess-room.test.ts`: for every finding of the demo, the zone as a shape in the room places every checked
  eye, at its room position, inside or outside the limit and the preferred band as its word says; every drawn limit
  line and surface lies on that shape's boundary; the arc's angle, computed from the two witness points, is the value;
  the labels are the reply's numbers; a planted name is in no label.
- `tools/room-people-check.ts` (headless Chromium): the tab, the check run, 14 findings, a card with five eye marks in
  each view, the sight line, another eye picked, Escape, a changed scene, and a server without the command. In the 3D
  view: ten eye marks with no finding selected, the selected finding's geometry in the scene with five eye marks, a
  mark chosen there, the card made small; the wedge in the plan; deselecting and a changed scene clear the room.

## Not built yet

| Next | What it adds |
|---|---|
| Adjustment | the seat and the monitor moved through their ranges: "outside as set, inside when the monitor is lowered" |
| See-over | what of a group-view display is hidden behind the viewer's own monitor |
| Compare | two scenes or two versions side by side, with the change of each word |
| Saved runs | a stored result that can be replayed and transferred (local installations) |
| Reach, legibility | further measures and their check pages |
| In the room | choosing a zone's edge for its check; the zones of several checks on one target cut into one solid; the person as an outline; a hatch on the preferred band in 3D; stepping through eye marks that lie on each other |
| A curved screen's bow in the plan figure | it is worked out from the first eye's edge angle and assumes that eye sits on the screen's axis; for a seat well off axis the drawn curve is wrong |
| A screen's tilt in the side figure | the profile is drawn upright: the reply gives no tilt |
| The shell of a distance to a display | it is a sphere about the picked eye's own nearest point of the display; the other eyes' marks stand against that eye's sphere, not their own |
| A far-inside finding's card | its headline is the line it shares with the seat's other far-inside checks; the card says nothing of its own check's value |
| Names for a reader | internal names are shown: "S_mon_screen", "women-p5" |

Known limit of what is built: the model range of an angle seen from above (the horizontal angle to an own screen)
also counts the seat's vertical records (cushion height and compression), though its flip distance is sideways. The
range is then larger than those records justify, so more values read *too close to call*: it errs on the cautious side.

Standards behind these steps: the [check pages](../85-standards/checks/nureg0700r4.11.3.1.2-1.md) and the
[screening criteria](../85-standards/workstation-screening.md). The five guidelines were read in Rev. 4 itself
on 2026-12-01 (printed pages 11-25, 11-26 and 12-12); its numbers are those of Rev. 3, which the pages were first
read in. The owner allowed the batch of free standards; what is saved and what its sites refused to a program is
listed in the reference folder outside the repository.

## How it was reviewed

After the build, a review of the server, the shared code and the release found one thing to fix before a release
(ids chosen by callers in the server's sentences) and seven smaller ones. They are fixed as described above: handles in
the sentences, solves counted only where eyes are not yet solved and an allowance for each visitor, a number that
reads as its word, limiting eye heights for a vertical angle only, two check pages reworded, the pages read once.

The framework was proposed and reviewed in three rounds before any code: by human-factors, architecture, visual,
agent-safety, release and simplicity reviewers, and with a worked example on the demo room whose numbers the build
reproduces. The owner then asked for the build. The proposal and the reviews are working files and are not published.
