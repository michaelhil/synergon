---
title: "How the rig lab was modelled"
tldr: Seven specialist agents measured the room twice, decided how the platform can express it, and built it as a script of ordinary scene commands; two of the coordinator's early readings of the photos were wrong and the agents caught them.
status: living
updated: 2026-12-11
order: 2
tags: [rig-lab, method, agents, room]
---

# How the rig lab was modelled

## TL;DR

- **A room is mostly composition.** The rigs, TVs and chairs already existed as library assets. The new work was the room
  itself (walls, glazed partition, ceiling lights, cable channels) and where everything stands.
- **The room is a script, not a saved file.** `scenes/rig-lab.toml` lists the commands that build it (`room.set`,
  `lighting.set`, `layer.set`, `parts.add`); `bun run rig script scenes/rig-lab.toml` runs them into a new, ordinary,
  editable scene. Every number in it cites the measurement table. A test runs it on every check, so it cannot rot.
- **Seven agents, mostly at once.** The first wave (four agents) ran in parallel from the start; the builders started as
  soon as the architect had answered, not after the measurements.
- **Two platform changes were needed, both generic:** ceiling lights at given positions (before: only an even grid), and
  wall trunking drawn as part of the building (before: only while the cabling layer was on).

## The request

The owner asked to model the room in a folder of site photos, in the configuration with the remote-control rigs, using
the existing rig model; to add the inventory broadly, without small or passing things (laptops, jackets, bottles); to
model the cable channels and the ceiling light positions; and to record process, results, lessons and future
improvements here. A specialist agent team with as much parallel work as possible. Mid-way the owner added a third
photo.

## The team

| Agent | Kind | What it did | Ran |
|---|---|---|---|
| Coordinator | main session | Brief, rulings, the scene script, the TV edition, this section | throughout |
| Measurer | `asset-measurer` | Cameras for photos A and B on the ceiling grid; 65 values with class, range and evidence; a plan | 44 min |
| Size judge | `asset-measurer`, kept apart | Eight key sizes by another method, without seeing the measurer's files | 27 min |
| Evidence | general | Which older photos show this room; 62 crops; the inventory with include or omit; masked copies | 24 min |
| Architect | general | How the platform can express each part of the room; what is missing; a work plan with file ownership | 16 min |
| Script runner | general (smaller model) | `bun run rig script` and its test | 21 min |
| Lights and trunking | general (smaller model) | Ceiling lights at given positions; trunking always drawn | see the log |
| Furniture | `component-modeller` (smaller model) | A sit-stand desk and a bookcase | see the log |
| Reviewer | `asset-reviewer`, fresh | Matched views against the photos | see [review and lessons](review-and-lessons.md) |

The measurer and the size judge were the Skill's rule that sizes need a judge other than their measurer, applied from
the start rather than after the fact.

## Steps

1. **Intake.** The folder held four files but only two pictures: files 1 and 3, and 2 and 4, are byte for byte the same.
   The site's name is on the repository's list of banned words, so the room is "the rig lab" everywhere.
2. **Evidence.** Working copies under `private/`; crops per component; which of Rig B's older photos were taken in this
   room (four of eleven were); an inventory sorted into include and omit by the owner's rule.
3. **Design, in parallel with measuring.** The architect read the scene format (rooms made of parts) and answered, per
   item, how it can be expressed today: the glazed partition as full-height windows and doors on the west wall, the trunking as
   cable trays of the kind "trunking", the TVs as a wall display, the rigs as stations. Two things could not be
   expressed: lights at given places, and trays seen without the cabling layer. Placing parts at a height, a ceiling
   with skylights, and per-placement sizes are not possible at all today (see [future improvements](review-and-lessons.md#future-improvements)).
4. **Measuring, twice.** The measurer solved one camera per photo on the ceiling grid and the room's corners and closed
   the scale against the TVs and the rig decks; the size judge measured eight sizes by vanishing points and tile
   counts. The two agree within about 1.5 % ([measurements](measurements-and-accuracy.md)).
5. **Rulings.** The coordinator compared the two and ruled per conflict: the length 9.36 m (estimated, tape requested);
   Rig B's deck depth conflict recorded; the owner's earlier room size belongs to another room.
6. **Building.** A new edition of the wall display at the measured 70-inch size (`wall-display@3`); the scene script;
   the two platform changes; two furniture assets. The tests that counted the library's builds as a fixed number now
   follow the editions table.
7. **Pictures and review.** The scene rendered locally from the photo cameras and from above; a fresh reviewer compared
   them with the photos.
8. **This section, the log and the checks.**

## Corrections on the way

- **Which photo shows which configuration.** The coordinator first read photo B as "the other configuration", since it
  shows rigs in a different place. The size judge read the capture times: B was taken nine seconds before A. B shows two
  more rigs, at the south end, in the same configuration: four rigs in all.
- **Where photo B was taken.** The coordinator then assumed B was taken from A's spot, which made the room about 13 m
  long. The measurer showed it wrong from a jacket seen in both photos and a skylight seen in B and C: 9.36 m.
- **The "jog" in the east wall** seen in photo A is a pipe boxing about 0.1 m deep (the evidence agent, from an older
  photo of the corner face-on).
- **A third skylight.** Photo B's skylight is not one of A's two: the room has three.
- **The default window** of an empty scene did not fit the narrower north wall, so the script removes it together with
  setting the outline.

## How to rebuild or change it

```bash
bun run rig script scenes/rig-lab.toml
```

It makes a new workspace, project and scene on the local server (or `--project <id>` / `--server URL`). Change a number
in the script and run it again; a refused step names itself and the server's reason. A tape value replaces an estimate
there and in the table, with no code change.
