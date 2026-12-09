---
title: Summary
tldr: Synergon supports work environment layout, design and evaluation, organised as Workspace → Project → Scene. Its first example is a photo-estimated remote operator’s station with an adjustable rig and a seated person, placed in scenes that people and AI agents edit together.
status: living
updated: 2026-12-07
tags: [overview, summary, results]
---

# Summary

**Design mode** (2026-12-07; version 2 the same day, after two four-expert reviews; the owner's regressions of version 2 fixed the same evening; the panel tidied that night): which design decisions of a scene are taken. A few decisions per object, derived the same way for every asset (model, placement as gaps to the walls, the adjustments set up before use; the room's floor, ceiling, door, window, raised floor), each clicked through unchecked, confirmed, deficient, not applicable and assigned (to an owner by a due date), keeping its note and owner through every state; a whole object at once. A *Design* button shades the objects by status with thin lines along their edges (or shows badges only; the room only on its walls), puts a review into the Layout panel (on-off status filters without words, then each object a fold with its decisions under its name, and Edit for the picked one's card), and draws the picked object's gaps to the walls in the plan. AI agents use `design.list` and `design.set`. [Design mode](../50-implementation/design-mode.md)

**Live screens in front of each other** (2026-12-03): the wall display's page no longer covers the screens of a desk that stands in front of it; pages are stacked as their screens stand in the room. [F-36](../60-lessons/failures-and-fixes.md#f-36)

**The campaign's results** (2026-12-03): measured before and after, what was not reached or tested, and what is left to the owner. [The campaign of December 2026](../70-results/performance-campaign.md)

**Campaign, release E** (2026-12-03), the last: every stored scene is on the current format and builds, so the code that read the retired room database and scene format /1 is gone, and so is the safety copy of the project folders. [Log](../log.md), [the campaign's results](../70-results/performance-campaign.md)

**Campaign, release D** (2026-12-03): a first visit to the demo shows the room after 0.6 s instead of 9.5 s (M2, nothing cached), the people complete and in their final pose from about 6 s on, and the view never stands still for more than about half a second. Another desk or light no longer builds programs. [A first visit](../50-implementation/timeline-and-performance.md#a-first-visit-2026-12-03), [D-75](../20-decisions/decision-log.md#d-75)

**Campaign, release C** (2026-12-03): the single-station product is deleted, and its report of reach and clearance is the scene command `person.report`. [D-74](../20-decisions/decision-log.md#d-74)

**Campaign, release B** (2026-12-02): the people of a scene share one copy of their model and textures, and the large textures come only when someone is drawn close. The whole browser needs about 1,020 MB for the demo instead of 1,830. On the server only the live release stays, stored scenes follow the current builds of their assets, and the builds nothing names any more are deleted. [What the people share](../50-implementation/several-people.md), [housekeeping](../50-implementation/workspaces-projects-scenes.md), [D-73](../20-decisions/decision-log.md#d-73)

**Campaign, release A** (2026-12-02): an audit of the whole system, its adversarial review, and a first release. An open scene page comes back by itself after a server restart; dragging an adjustment draws about twice as many frames; a change costs 130 bytes on the live channel instead of 13,090; a scene no longer locks after many cabling edits; one damaged file no longer stops the server; the homepage fetches the demo while it is read; the people's clothes are credited; and a release needs the receipt of a whole check of exactly its files. [D-72](../20-decisions/decision-log.md#d-72), [the live channel and the limits](../50-implementation/workspaces-projects-scenes.md#the-live-channel-and-the-public-limits), [checks](../40-method/checks.md)

**People move** (live since 2026-12-02): near enough to see it, a scene's people breathe, shift their weight, blink and move their eyes. The person was built for this, but only the single station's viewer ran it; the scene editor had drawn people still from its first version. [The people move](../50-implementation/several-people.md#the-people-move)

**Brighter demo** (2026-12-02): the task chairs' and desks' fabric, the desks' dark edges and the rigs' upholstery and platforms are lighter, and the lighting view (where a demo opens) has more fill and a third more ceiling light, so that things are easy to identify in a demo ([D-71](../20-decisions/decision-log.md#d-71)). [The light in the 3D view](../50-implementation/lighting.md#brighter-for-demos-2026-12-02)

**Game controller** (2026-12-02): an Xbox controller steers the scene's floor plan, 3D view and operator's eye on Windows and macOS (by cable or Bluetooth) in the usual browsers: the sticks move, turn and look, the triggers zoom, and the buttons fit the view, step through the named views, switch the operator's eye and the floor plan, and show the controls. [Scene editor](../50-implementation/room-layout.md#game-controller)

**Control-room demo** (live since 2026-12-01): the demo scene is a concept control room, laid out by the supervisor's clock as the owner asked and approved from a layout drawing. A room can now have any outline: this one has eight walls, a 2.4 m double door in the middle of the rear wall and no window. In it stand a 7.2 m video wall, a supervisor desk with a tilted display in its top, two operator desks, two rigs, a briefing display, three task chairs and seven people, with cabling and one deliberate problem to fix. The video wall, the supervisor desk and the task chair are new concept assets: every size is invented or assumed, and no independent reviewer has looked at them. Since a second release on 2026-12-01 a person can be seated in the task chair, and the demo's supervisor and an operator at each operator desk sit, seven people in all ([a person seated in a task chair](../50-implementation/seated-in-a-chair.md)); in the first release of that day the chair was furniture and they stood. The former demo stays as the template `small`. [The control-room demo](../50-implementation/control-room-demo.md)

**Viewing check** (2026-12-01): the first step of the assessment framework. One command, `assessment.check`, asks whether seated viewers see their own screen and the placed displays within five viewing guidelines held as draft checks, in the model as drawn; it stores nothing and says *inside*, *outside* or *too close to call* for named eyes. The Assessment tab shows the findings by seat and draws each as a figure and, in the 3D view and the plan, in the room itself: the zone from the target as a cone, wedge or shell, the checked eyes, the sight line and the angle. In the small room, the demo then, the main monitors stand a little high for a small seated person; the same rigs stand in the control-room demo. [Viewing check](../50-implementation/assessment.md)

**Cabling layer** (2026-11-30): the first information layer. The assets carry ports (power, data, video); floor boxes, a distribution board and an equipment rack are assets shown only while a viewer's *Cabling* switch is on; a scene stores its raised floor, trays and cables, and Synergon works out routes, lengths, how full each tray is, circuit loads and problems. AI agents plan and fix the cabling with `layer.list`, `layer.connect` and `layer.set`; the demo comes cabled, with one deliberate problem to fix (so does the small room, the demo until 2026-12-01). [Cabling layer](../50-implementation/cabling-layer.md)

**Several people per scene** (2026-11-29, branch `people`): a scene holds several people, each seated at a station or standing on the floor with aims (look at, point at a screen); the small room, the demo then, starts with four, and the control-room demo has six. [Several people](../50-implementation/several-people.md)

Synergon is organised as **Workspace → Project → Scene** ([workspaces, projects and scenes](../50-implementation/workspaces-projects-scenes.md)). A scene holds a room, its placed assets and optionally a seated operator; the scene editor supports independent placements, component and operator editing, and modular ergonomic screening. Projects carry scenes, named versions and assessment records, and on a local installation transfer between installations. [Scene editor](../50-implementation/room-layout.md) · [Portable projects](../50-implementation/portable-projects.md) · [Screening criteria](../85-standards/workstation-screening.md)


**Live screen content** (released; since 2026-11-28): the screens of a scene's assets show a live web page instead of their built-in picture, such as the displays of a Leitbild scenario on the operator desk or a YouTube clip on the wall display; the rigs' curved monitors show real pages too. Scenes open with their built-in pictures; the *Simulation* section starts or joins a run of any Leitbild scenario or Fieldwork's yard (16 screens in the demo) and stops it. People also choose content on the object or the screen and operate a screen with *Use*; AI agents start and stop simulations, configure what every screen shows, move views between screens, restart and clear, all live and undoable, and read back what each open viewer reports. [Live screen content](../50-implementation/live-screen-content.md) · [The screen protocol](../50-implementation/screen-protocol.md) (the contract with a framed page) · [What live screens cost](../50-implementation/live-screen-cost.md)

Synergon is a tool for the layout, design and evaluation of work environments. Its first example is a seated remote operator’s station. The [platform plan](../30-plan/platform-plan.md) covers ergonomic assessment and layouts containing multiple assets.

## TL;DR

- **Asked:** can a credible, adjustable 3D model of a real teleoperation rig be built from photos alone, with a reusable method for later assets; then a full test implementation with a browser viewer, a wiki and a deployment.
- **Built:** a model of Rig B with 46 parts that have shape, 20 joints and 14 reference points, generated from 305 parameter records by code; 28,070 triangles, 0.72 MB; a browser viewer to turn, hide and adjust every part; 20 automatic checks; an Agent Skill for the next asset.
- **Shown:** an independent reviewer that never saw the builders' notes accepted the model after two rounds (41 of 46 parts accepted, 5 with minor fixes, none rejected); the three small fixes it required were then made. Every joint moves to both limits without tearing or collision.
- **Not shown:** that the sizes are right. They are photo estimates with stated ranges, unchecked against any tape. All three of the owner's remembered figures conflict with the photos, and the seat's five adjustments are assumed, not seen.
- **Platform step 1** (2026-11-24, [plan](../30-plan/platform-plan.md)): Claude Code can move parts and steer a browser's view through `bun run rig`; every open viewer shows each change at once with who made it and an Undo; one small server keeps the shared scene, the same program on the laptop and on mightwork.ai. Built and checked on the branch `platform-step1-main`; live on mightwork.ai since 2026-11-24 (host setup and merge with the owner's yes; the two-browser check on the live site passed). The public site has it without the manikin until the owner approves it.
- **Agent interface v2** (2026-11-24, [D-47](../20-decisions/decision-log.md#d-47)): an agent does an everyday request in one tool call, in plain words ("make the backrest straight"), through five MCP tools the server itself offers, locally and on mightwork.ai; it can ask a browser for a picture of its view. What every adjustment means is generated into the tools' descriptions, the Skill and the wiki.
- **Remote commands** gained scoped discovery, structured receipts and aim updates that preserve other aims on 2026-11-26. [Remote commands guide](../80-reference/remote-commands.md)
- **Cost:** about 3.5 hours of planning with 16 agents, then 2 h 46 min to the reviewed model with 14 agent runs; 12.3 agent-hours and 9.4 million tokens in those two phases.

New here? Read this page, then the [index](../index.md). Terms are in the [glossary](glossary.md).

## What was asked

A human-factors and ergonomics researcher asked whether an open, modular environment for modelling,
evaluating and live-testing remote-operation stations is feasible, starting with "a credible 3D model
of that rig, using just the pictures" (eleven phone photos), with the model decomposed into parts that
can be measured again, moved and assessed later. After approving the plan, the owner asked for a full
test implementation: a rotatable, zoomable, high-quality model in a browser with every component
switchable, a separate ruthless reviewer that "will not accept a micky-mouse version", a complete wiki,
a private GitHub repository and deployment to the owner's server. The owner's words are on
[The owner's requests](../10-request/original-request.md); the 69 requirements derived from them are on
[Requirements](../10-request/requirements.md).

## What exists now

![The model of Rig B from the rear right, render](../img/model/rig-b-view-rear-right.jpg)
*The model of Rig B (render, neutral pose): platform, seat, two armrest pods with joysticks, touchscreen on an arm, monitor stand with a curved monitor, pedal set.*

![Masked photo 2530, the model through the same solved camera, and the model's outlines on the photo](../img/matched/rig-b-photo-2530-strip.jpg)
*Left: photo 2530 (rear right), masked. Middle: the model rendered through the camera solved for that photo. Right: the model's outlines on the photo. Layout and proportions agree within a few centimetres sideways; depth along this line of sight cannot be checked from this photo.*

| Deliverable | What it is | Where |
|---|---|---|
| The asset | one model file (GLB) and one description file (JSON) with the component tree, joints and their limits, reference frames, and every parameter with its source, class and range | built from `assets/rig-b/`; [asset contract](../40-method/asset-contract.md) |
| The source | 305 parameter records, a spec of the tree, one code module per component group; a real measurement replaces an estimate with no code change | `assets/rig-b/params/`, `spec/`, `src/` |
| The scene viewer | scenes in 3D and as a plan, edited by people and agents together | [scene editor](../50-implementation/room-layout.md) |
| The asset renderer | the page and tools that make every image of a single asset the agents judge | [asset renderer](../50-implementation/asset-renderer.md) |
| The checks | checks on every build, unit and server tests, browser checks of the scene page | [checks](../40-method/checks.md) |
| The method | measuring from photos, filling gaps honestly, decomposition, the agent process | [pipeline](../40-method/pipeline.md) |
| The Skill | `modeling-3d-assets-from-references` 0.1.0 and three agent definitions | [skills and agents](../80-reference/skills-and-agents.md) |
| The platform, step 1 | commands, a server with a live channel and undo, the operating Skill, the host's service and setup script (the single-station viewer it was built with was deleted on 2026-12-02) | [platform plan](../30-plan/platform-plan.md), [deployment](../50-implementation/deployment.md) |
| Live screen content | web pages and app views (Leitbild) on the scene's flat screens, operable with *Use*, configured by people and agents with the `content.*` commands | [live screen content](../50-implementation/live-screen-content.md) |
| The control-room demo (live since 2026-12-01) | a furnished concept control room in a room of eight walls; rooms of any outline; three concept assets | [the control-room demo](../50-implementation/control-room-demo.md) |
| This wiki | request, decisions, plan, method, implementation, lessons, results, reference | [index](../index.md) |

## The verdict in plain words

| Question | Answer | How it is known |
|---|---|---|
| Is the model credible to someone who knows the rig? | **Yes.** Round 2: "the model is no longer a toy in any view"; 41 accepted, 5 accepted with minor fixes, 0 rejected; the three required fixes were made in round 3 and spot-checked | *judgment* of two independent reviewer agents (round 1 rejected 8 of 45 parts) and of the coordinator; no person has judged it yet |
| Is it modular? | **Yes.** 53 named nodes for parts and assemblies, in five groups; any part or group can be hidden, shown alone or addressed by name | *tested*: coverage and naming checks, the browser checks |
| Is it parametric? | **Yes.** Every size is a parameter record; the build refuses a record without source, class, range and evidence; a value in `measured.toml` overrides an estimate without code changes | *tested* |
| Is it articulated? | **Yes.** 20 joints: seat (5), armrests (2), joysticks (4), touchscreen (2), monitor (3), pedals (3), pedal tray (1); each moves exactly the parts it should, and nothing tears or collides at the limits | *tested* (motion check) and *judgment* of the round-2 reviewer with its own collision scripts |
| Can it be viewed in a browser? | **Yes**, at 60 fps on the build machine, with a link that reproduces any view | *tested* on one Apple M2, headless; other devices *not verified* |
| Are the sizes right? | **Not known.** They are photo estimates with ranges: two-view lengths typically ±1 cm (±0.6–3 cm), single-view typically ±2 cm (±0.5–6 cm), the rest assumed. Scale closes within 0–2 % against purchased parts. Depth along the main photos' line of sight cannot be checked at all | *measured* where stated; **not verified** against a tape |
| Do the owner's figures hold? | **No, all three conflict with the photos:** platform 1.50 × 1.41 m, not 1.5 × 1.5; seat back top 1.28 m above the deck (1.48 above the floor), not 1.4; 1.2 m fits headrest to screen, not eye to screen (about 0.89–1.05 m). The model follows the photos and keeps the owner's figures on record | *measured* on two rigs; a tape must settle it ([measurement results](../50-implementation/measurement-results.md#the-owners-three-figures)) |
| Are the adjustments real? | **Partly.** Joystick, pedal and touchscreen motion is seen in photos; armrest and monitor motion is inferred; the five seat adjustments and the pedal tray are **assumed** (usable, marked "assumed range") | recorded per joint in the description file |
| Is it ready for ergonomic evaluation? | **Not yet.** Viewing distance, reach and posture results depend on the unchecked sizes and on the assumed seat ranges | *judgment*; see the [goal assessment](../70-results/goal-assessment.md) |

The numbers below are those of the final, published build (SHA-256 `0b6d8248b63f…`).

## The numbers that matter

| Measure | Value | Source |
|---|---|---|
| Triangles | 28,070 (budget 150,000) | description file, round-3 build |
| Model file | 719,872 bytes (0.72 MB; budget 4 MB); description file 0.22 MB | same |
| Draw primitives | 67 (budget 80) | same |
| Nodes, joints, reference frames | 89 nodes, 20 joints, 14 reference frames | same |
| Parameter records by class | 305: measured 3, document 22, photo 80, assumed 179, invented 21 | same |
| Parameter records by tier | critical 33 (31 of them measured, document or photo), layout 96, cosmetic 176 | same |
| Photo measurements | 118 dimension records: 26 two-view, 60 single-view, 20 assumed, 7 recorded gaps, 3 owner, 2 document | [measurement results](../50-implementation/measurement-results.md) |
| Build time | 0.19 s median (full build) | [timeline and performance](../50-implementation/timeline-and-performance.md#tool-performance) |
| All checks | 4.2 s median, 20 checks | same |
| Planning | 16 agents, 336 agent-minutes, 4.48 M tokens, about 3.5 h elapsed | [timeline and performance](../50-implementation/timeline-and-performance.md#every-agent-run) |
| Implementation to the reviewed model | 14 agent runs (11 agents), 402 agent-minutes, 4.93 M tokens, 2 h 46 min elapsed | same |
| Round 3 and the second documentation pass | 4 agent runs (after a usage-limit interruption stopped seven agents), 96 agent-minutes, 1.67 M tokens | same |
| All reported agent runs | 34 runs, 834 agent-minutes (13.9 h of agent work), 11.1 M tokens, in about 7.5 h elapsed from first request to deployment | same |

All figures come from one Apple M2 machine and one run of the project on 2026-11-23.

## Where to look next

| If you want | Read |
|---|---|
| What was asked, in the owner's words | [The owner's requests](../10-request/original-request.md), [Requirements](../10-request/requirements.md) |
| Why it was done this way | [Decision log](../20-decisions/decision-log.md), [Options considered](../20-decisions/options-considered.md), [Approved plan](../30-plan/approved-plan.md), [Deviations](../30-plan/deviations.md), [Platform plan](../30-plan/platform-plan.md) |
| How an asset is made | [Pipeline](../40-method/pipeline.md), [Measuring from photos](../40-method/measuring-from-photos.md), [Filling gaps](../40-method/filling-gaps.md), [Decomposition](../40-method/decomposition.md), [Asset contract](../40-method/asset-contract.md), [Agent process](../40-method/agent-process.md), [Checks](../40-method/checks.md) |
| What happened and how long it took | [Modelling rounds](../50-implementation/modeling-rounds.md), [Measurement results](../50-implementation/measurement-results.md), [Timeline and performance](../50-implementation/timeline-and-performance.md), [Tech stack](../50-implementation/tech-stack.md), [Deployment](../50-implementation/deployment.md), [The server and its host setup](../50-implementation/server-and-host-setup.md), [Project log](../log.md) |
| What was learned | [Lessons learned](../60-lessons/lessons-learned.md), [Failures and fixes](../60-lessons/failures-and-fixes.md), [Patterns](../60-lessons/patterns.md), [Ideas](../60-lessons/ideas.md) |
| The result and its critique | [Model card](../70-results/rig-b-model-card.md), [Goal assessment](../70-results/goal-assessment.md) |
| What to do next | [Next steps](../90-next/next-steps.md); the most useful single action is a tape measurement of the ten values listed in [measurement results](../50-implementation/measurement-results.md#the-most-useful-tape-measurements) |
| To continue the work as an agent | `CLAUDE.md` at the repository root, then [Skills and agents](../80-reference/skills-and-agents.md) and the [tool reference](../80-reference/tools.md) |

## Current status

As of 2026-11-25 (the model's rows unchanged since 2026-11-23, about 22:00 local time):

| Item | Status |
|---|---|
| Model | round 3 done: the three fixes required by the round-2 reviewer and a joint-limit bug; all checks pass; spot-checked by the coordinator |
| Wiki | 39 pages on the platform branch (37 published on main); lint clean; published with the viewer. On 2026-12-01: 69 pages and the generated index, lint without errors |
| Skill | version 0.1.0; not yet tested on a second object |
| Tape measurements, seat make and model, which adjustments exist | requested, not received |
| GitHub repository | <https://github.com/michaelhil/synergon> (renamed on 2026-11-25; GitHub keeps a redirect from the earlier address); **public**, as GitHub reports it since its creation on 2026-11-23, although the request and [D-33](../20-decisions/decision-log.md#d-33) said private: the owner decides |
| Public site | <https://synergon.mightwork.ai/>, live since 2026-11-25 (first release `998bd07` from this Mac, then `2f12241` from GitHub); since 2026-11-27 it serves only Workspace → Project → Scene (the single-station workspaces such as the Playground are retired); the earlier address answers 404; every push to `main` deploys automatically ([D-37](../20-decisions/decision-log.md#d-37)) |
| Public wiki | <https://synergon.mightwork.ai/wiki/>, live since 2026-11-25 |
| Platform step 1 (agent control) | live on the public site since 2026-11-24 (commit `ff90f30`): the server's health check reports the deployed revision, the checks on the host after the release passed, and the two-browser check on the live site passed and left the public scene as it found it. Open: the result of the ten-minute idle test, the owner's own trial, the re-forecast of the later steps ([next steps](../90-next/next-steps.md#0-platform-step-1-the-rollout-and-after)) |
| Remote commands | Scene commands over HTTP, MCP (`/api/scenes/<id>/mcp`) and `bun run rig`, plus creation of workspaces, projects and scenes; the agent guide `/llms.txt` explains the hierarchy ([remote commands](../80-reference/remote-commands.md), [how-to](../80-reference/agent-how-to.md)) |
| Workspaces | since 2026-11-27 the top of Workspace → Project → Scene, the same on both installations; the earlier single-station workspaces (2026-11-25 to 2026-11-27, [D-57](../20-decisions/decision-log.md#d-57)) are retired ([workspaces, projects and scenes](../50-implementation/workspaces-projects-scenes.md)) |
| Live screen content | step 1 (2026-11-28): Release A (the reader) is on `main`; the server, viewer and agent guide are built on the branch `live-surfaces` and are released after Leitbild's side is deployed and the live gates pass ([live screen content](../50-implementation/live-screen-content.md)) |
| Demo scene | a control room with eight walls, live on the public site since 2026-12-01: *Open demo* and `demo.open` give it; the template `small` gives the earlier small room (8 × 6 m, two stations, four people). The scene stored on the public site as "Examples / Control room" was made before this release and is not replaced by it: it stays the small room until someone replaces it by hand ([the control-room demo](../50-implementation/control-room-demo.md)) |
| Concept assets | video wall, supervisor desk, task chair (live since 2026-12-01): built without photographs, every size invented or assumed, each passes its asset check, **no independent review** |
| Manikin | live since 2026-11-25 (the dressed operator by default, the clay figure one click away), after the designer's pass and the owner's local preview ([D-44](../20-decisions/decision-log.md#d-44), [the person in the viewer](../50-implementation/person-in-viewer.md)) |
