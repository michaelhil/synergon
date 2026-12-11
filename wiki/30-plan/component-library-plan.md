---
title: The component library programme
tldr: Approved by the owner on 2026-12-09 and closed on 2026-12-11. Synergon and Leitbild got one shared component library and cleaned house in steps 0 to 8, all released; step 9, the pump wear study, was dropped by the owner (D-82).
status: stable
updated: 2026-12-11
tags: [plan, components, leitbild, decisions]
---

# The component library programme

## TL;DR

- **One idea.** A component is a name that stays while what we know about it grows. It starts with a name, the roles it can serve as, and values that each state their unit and how they are known. Parts, ports, frames, shape and behaviour are optional and can be added later ([D-79](../20-decisions/decision-log.md#d-79)).
- **One shared tool.** It reads components, checks them, and answers which value is in force and why. Its master copy lives in Leitbild; Synergon carries a checked copy. This replaces [D-20](../20-decisions/decision-log.md#d-20).
- **Clean house, as one programme.** The owner chose this over adding first and rewriting later ([D-80](../20-decisions/decision-log.md#d-80)). The step-0 counts show that the stored data to convert is small.
- **The freeze.** From step 0, no new work may build on the forms the programme removes ([the freeze](#the-freeze)).
- **Where it stands.** Closed on 2026-12-11. Steps 0 to 8 are released in both apps; the last, rooms made of parts, went out on 2026-12-11 ([D-81](../20-decisions/decision-log.md#d-81)) and Synergon's old stored data is wiped. Step 9 was dropped by the owner (D-82).

## What the investigation found

An expert team investigated both apps and about 75 industry formats (2026-12-08). Three independent teams then proposed a design each, and a new team critiqued, merged and tested them (2026-12-09). Every team had a "could this be simpler" member. The working files are kept outside the repository with the other agent working files.

- **Synergon** has one strong idea, parameter records with a unit, range, class and evidence for every number. But an asset cannot exist without a 3D model, cannot contain another asset and has no behaviour. What a thing is gets guessed from its part names, and Rig B is named in general code.
- **Leitbild** has three component worlds that do not know each other: plant equipment, the physical layout and dispatch units. The reference plant file holds 169 components and 802 plain numbers, none with a source. The ambulance is defined in three exercise files, in two versions.
- **Industry formats.** None covers logic, behaviour, shape, requirements and evidence together. The design keeps its own small language and borrows the proven ideas:
  - type, placed copy and single real unit kept apart;
  - a placed copy states only its differences;
  - a small description apart from heavy content;
  - behaviour behind an interface.

  A received file is a source, kept unchanged; it is never the component.

## The programme

| Step | What | App | Agent-days | Stored data |
|---|---|---|---|---|
| 0 | Decisions, rule changes, the freeze, read-only counts | both | 1 to 2 | none |
| 1 | The shared tool, proven in both apps; the owner reads two sample pages before either app changes | both | 9 to 15 | none |
| 2 | Synergon assets lifted into the library; `vendor` becomes `document` | Synergon | 3 to 5 | none |
| 3 | Seat by role; no asset name left in general code | Synergon | 3 to 5 | none |
| 4 | Frozen versions and the store | Synergon | 5 to 8 | every scene rewritten once |
| 5 | Rooms made of parts ([D-81](../20-decisions/decision-log.md#d-81)) | Synergon | 15 to 25 | old scenes wiped, on a separate yes |
| 6 | Leitbild's hidden dispatch defaults removed | Leitbild | 1 to 3 | built-in exercises reseeded |
| 7 | Plant components generated, with a record of every number the solver reads | Leitbild | 3 to 5 | none |
| 8 | Plant and layout identity | Leitbild | 16 to 26 | stored plant runs stop restoring |
| 9 | ~~Wear study of one pump on the bench~~ dropped ([D-82](../20-decisions/decision-log.md#d-82)) | Leitbild | — | none |

60 to 100 agent-days in all. After step 1 the two apps run side by side. Received CAD and building files are not in the programme; they start when a real file arrives.

**How it runs.**
- A step starts when the one before it passes its gate. An independent reviewer judges each gate; the team that built the step does not.
- A failed gate stops its lane and comes back to the owner.
- The owner's word is needed for:
  - the step-1 sample pages;
  - each release that changes stored data: steps 4, 5, 6 and 8;
  - any failed gate.

  Every other release is announced, as today.

## The freeze

From step 0, no new work may build on the forms the programme removes. The forms are listed in each app's rule book: `CLAUDE.md` here, `apps/world/AGENTS.md` in Leitbild. Each rule is deleted by the step that removes its form. Fixes to what is live go on. Step 3 lifted Synergon's two step-3 items (an asset named in general code; a kind decided from part names or an asset's name); a test now holds the first, and `CLAUDE.md` states both as a standing rule.

## The owner's decisions (2026-12-09)

The owner accepted the recommended answers: the shared library and its rules are [D-79](../20-decisions/decision-log.md#d-79), the clean-house programme and the freeze are [D-80](../20-decisions/decision-log.md#d-80). Agents may also count stored data on the public servers, read-only.

The decisions later steps need are settled by the recommended answers:
- a scene names exact versions;
- logical, physical and display stay apart and linked;
- plant kinds and ports are generated, inner parts named by hand;
- solver code stays in the app;
- the wear study runs outside a run;
- the two seat solvers are not merged ([D-69](../20-decisions/decision-log.md#d-69)).

## Step 0: the counts

Taken read-only on the public servers on 2026-12-09.

- **Synergon.** 112 stored scenes, all `synergon-room/2`, 4.0 MB:
  - 108 are per-browser demo scenes, which reset to the furnished default when opened, and 4 are other scenes;
  - no named versions;
  - no unreadable scene and no missing edition.
- **Leitbild.** 171 stored scenario revisions in 9 workspaces, every one a built-in seed; no exercise was ever edited.
  - 45 of them hold dispatch unit types, and all 45 lean on at least one hidden default.
  - 21 stored runs, of which 18 are plant runs, all on the reference plant and none on LD-01; no dispatch run.

So the conversions of steps 4 to 6 touch little real work. Step 8 ends the restoring of 18 stored plant runs.

## Step 1 in Synergon: roles

Each asset states its roles in `component.toml`; an edition's kind, variant and people come from them alone, checked by
Synergon's copy of the shared tool ([what was built](../log.md#2026-12-09--component-library-step-1-in-synergon-roles)).
The roles travel to the public server keyed by asset, not by edition as the plan said, so that kept builds of an edition
dropped from the table, and the scenes pinned to them, still open.

## Step 2 in Synergon: the lifted view

Every build writes the asset as the library sees it, beside the GLB, and a page of it
([the asset contract](../40-method/asset-contract.md#1-files-of-an-asset)); each asset's page is published in the wiki
([Rig B's](../80-reference/library/rig-b-edition-1.md), one page per edition). No value changes and the parameter files stay the authority. The package
learnt frames with joints whose position is a property (a ball joint's roll, pitch and yaw as three, each with its own
limits), ports that name the properties of their values, shape as a file with its checksum, and `[carried.<app>]` for what
only one app reads; Leitbild runs the same new corpus cases. Rig B lifts to 324 parameter records (5 of them replace a
record of `devices.toml`), 100 frames, 20 joints and 2 ports; its five touchscreen sizes resolve to the build's values,
each flagged as weaker than the data sheet it replaced, with both values on the page. A kit test compares every edition's
view with its build field by field.

**The class `vendor` is now `document`** (27 records of Rig B). The values stay; the stored builds change. Every manifest
lists the class order, so all 12 editions get new builds, and Rig B's GLB changes too (two parts carry the class). On
release the housekeeping moves every stored scene and named version to the new builds and deletes the old builds no one
uses. An old build that stays because a saved assessment pins it still says `vendor`: in the class view its two joystick
bases show white in the asset viewer and grey in the room view. There is no compatibility code for it.

## Step 3 in Synergon: seat by role, no asset name in general code

Synergon's general code finds every asset by its roles; only the editions table names assets, and a test fails on a name
anywhere else. `seat` is a plain seat (the chair binding), `station` a seat with its own (the rig binding); both solvers
stay. The editions table's order still matters: the first current edition that states a role is the one a furnished room
takes, and a test pins which edition each of the demo's instances takes, so a change of order shows. Every seated pose,
report number and picture is unchanged ([what was built](../log.md#2026-12-09--component-library-step-3-seat-by-role-no-asset-name-in-general-code)).
For step 4: what Synergon reads of an asset beside its roles (`[carried.synergon]`) is keyed by asset, not frozen per
edition, so a kept build takes its asset's current facts; it belongs in the build's manifest, which changes the digests.

## Step 4 in Synergon: frozen versions and the store

Every build of an edition is a release of the shared package: its id the edition, its digest of what the asset says and
the build is and of the release format, a lock of every type it reaches, and the build's own pin as its second key, so every
old pin resolves. Synergon keeps them in one store of its own; a release goes with its build. A stored scene, and a named
version in its own file, names its releases and is verified when opened; one that fails opens read-only with a plain notice
(the page for viewing only), and nothing changes at read. Housekeeping follows each scene and its undo history to the current
releases through the package's `follow`: names pass through earlier names (`was`), renames and clamps are counted, a gone
name or a limit in another unit keeps the scene as it is. The one-time rewrite runs in the first round after the release,
after a full copy of the projects folder (`copy-before-releases/`), made once and kept until the owner removes it after the
next release; nothing names a release before it. `tools/room-releases.ts` runs the rewrite on a copy of a store and sets its
counts beside the disk's, and the deploy requires none read-only, unreadable or skipped after the switch
([how it works](../50-implementation/workspaces-projects-scenes.md#releases),
[what was built](../log.md#2026-12-10--component-library-step-4-frozen-versions-and-the-store)).

Not done in step 4: what Synergon reads of an asset beside its roles (`[carried.synergon]`, the cable wiring of a port) is
frozen in each release (it is in the lifted view), but the server still reads it per asset from `room-roles.json`, so a kept
build takes its asset's current facts. Moving it into the build's manifest changes every build's digest; it is left for a
later step.

## What the programme does not fix

- **LD-01** is described and gets its identity, but its engine takes no values from outside.
- **One unit and its history.** The format for one particular unit (this pump, its wear) is reserved but not built: step 9 would have built it and was dropped. It is built when a real unit's history is to be studied.
- **Detail per pump.** One engine runs a whole plant, so the level of detail cannot be chosen per pump. Changing that is solver work nobody has sized.
- **Shared components.** No component is used by both apps yet. They share the language, the tool and frozen versions.
