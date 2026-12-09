---
title: The component library programme
tldr: Approved by the owner on 2026-12-09. Synergon and Leitbild get one shared component library and clean house in one programme of ten steps (0 to 9). Each step starts when the one before it passes its gate. The old forms are frozen from step 0. The owner's word is still needed for the step-1 sample pages, the four releases that change stored data, and any failed gate.
status: living
updated: 2026-12-09
tags: [plan, components, leitbild, decisions]
---

# The component library programme

## TL;DR

- **One idea.** A component is a name that stays while what we know about it grows. It starts with a name, the roles it can serve as, and values that each state their unit and how they are known. Parts, ports, frames, shape and behaviour are optional and can be added later ([D-79](../20-decisions/decision-log.md#d-79)).
- **One shared tool.** It reads components, checks them, and answers which value is in force and why. Its master copy lives in Leitbild; Synergon carries a checked copy. This replaces [D-20](../20-decisions/decision-log.md#d-20).
- **Clean house, as one programme.** The owner chose this over adding first and rewriting later ([D-80](../20-decisions/decision-log.md#d-80)). The step-0 counts show that the stored data to convert is small.
- **The freeze.** From step 0, no new work may build on the forms the programme removes ([the freeze](#the-freeze)).
- **Where it stands.** Step 0 (decisions, rules, the freeze, counts) awaits the owner's review of both commits. Of step 1, the shared tool is built in Leitbild and the owner passed its two sample pages; Synergon's part, [roles](#step-1-in-synergon-roles), is built and not yet released.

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
| 5 | Rooms made of parts | Synergon | 15 to 25 | scenes converted |
| 6 | Leitbild's hidden dispatch defaults removed | Leitbild | 1 to 3 | built-in exercises reseeded |
| 7 | Plant components generated, with a record of every number the solver reads | Leitbild | 3 to 5 | none |
| 8 | Plant and layout identity | Leitbild | 16 to 26 | stored plant runs stop restoring |
| 9 | Wear study of one pump on the bench | Leitbild | 4 to 6 | none |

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

From step 0, no new work may build on the forms the programme removes. The forms are listed in each app's rule book: `CLAUDE.md` here, `apps/world/AGENTS.md` in Leitbild. Each rule is deleted by the step that removes its form. Fixes to what is live go on.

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

Synergon carries a checked copy of the tool in `shared/components/`, with the Leitbild commit it came from and a digest
of its files (`copied-from.json`); `bun run check` fails if the copy changes, runs the tool's own tests and checks every
asset's `component.toml`.

- Each asset that is an edition has a `component.toml` with its label and roles, such as `roles = ["display", "wall-mounted"]`
  ([asset contract](../40-method/asset-contract.md#1-files-of-an-asset)). The manikin has none.
- What an edition is comes from its roles alone: its kind is the first role, its variant comes from `wall-mounted` or
  `freestanding`, and the person packages are bundled with a `station`. The old guess from part names and the asset
  names in that logic are gone; a test fails if one comes back. Only the editions table in `server/room-library.ts`
  names assets.
- The public server never reads `assets/`, so the release carries the roles by edition (`asset@version`) in
  `server/room-roles.json`, beside `server/room-catalog.json`. Kept older builds of an edition get the same roles. An
  edition the installation does not know is refused: "This installation does not know what … is, so it cannot open it".
- Nothing stored changes: all twelve editions keep their kind, variant, seat flag and digest, locally and in the packed
  release, and every build is byte-identical.

## What the programme does not fix

- **LD-01** is described and gets its identity, but its engine takes no values from outside. The wear study runs on the reference plant only.
- **Detail per pump.** One engine runs a whole plant, so the level of detail cannot be chosen per pump. Changing that is solver work nobody has sized.
- **Shared components.** No component is used by both apps yet. They share the language, the tool and frozen versions.
