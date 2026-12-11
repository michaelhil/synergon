---
title: "Rig lab: a whole room built from photos"
tldr: A lab with four rig stations, modelled from two phone photos as a script of scene commands (4.57 × 9.36 × 2.61 m, partition, ceiling lights, trunking, rigs, TVs, desks, bookcase); placement matches the photos closely, the look not yet, because the platform draws no ceiling.
status: living
updated: 2026-12-11
order: 1
tags: [rig-lab, results, room, images]
---

# Rig lab: a whole room built from photos

## TL;DR

- **What:** the lab where the rig stations stand, as photographed on 2 December 2026: four Rig B stations (two under
  two wall TVs at the north end, two at the south end), office desks along the walls, a glazed partition onto a hall,
  wall trunking, a suspended ceiling with eight light panels and three skylights.
- **From:** two phone photos taken nine seconds apart, looking in opposite directions, and one older photo for the
  architecture. Masked copies: [contact sheet](../img/rig-lab/photos/contact-sheet.jpg).
- **How:** measured on the ceiling's 600 mm grid by two agents who never saw each other's work; built as
  `scenes/rig-lab.toml`, a script of scene commands that makes an ordinary, editable scene
  ([how](how-it-was-done.md)).
- **Sizes:** width 4.57 m and height 2.61 m are solid (two methods agree within 1.5 %); the length, 9.36 m, is an
  estimate that needs one tape reading ([accuracy](measurements-and-accuracy.md)).
- **Verdict, in parts.** *Placement:* good. Through the photo's own camera the TVs, the rigs, the bookcase and the desks
  land where the photo has them. *Sizes:* unverified until a tape is held against the room. *Look:* not yet the room;
  no ceiling is drawn, the walls and floor keep the viewer's colours, the chairs are the library's blue concept chair.
  *Independent review:* REJECT in round 1, for the finishes, the missing ceiling and the chairs (platform gaps) and two
  rigs that look mirrored ([review](review-and-lessons.md#the-review)).
  *Re-adjustable:* every number is in the script and the parameter files; a tape value replaces an estimate with no code
  change.

## The result

![Left the masked photo looking north; right the model rendered through the same camera: two wall TVs above two rig stations, a white bookcase on the right, desks and chairs in the foreground](../img/rig-lab/matched-a.jpg)
*Left: photo A (masked). Right: the model through the camera solved for that photo. The TVs, the rigs and the bookcase
land within a few pixels of the photo. Missing: the ceiling with its lights and skylights; the carpet and wall colours.*

![Floor plan of the rig lab: four rig stations at the two short walls, desks along the east wall and the partition, the bookcase, the glazed west wall with two doors](../img/rig-lab/plan.jpg)
*The floor plan.*

![The rig lab from above the south-west corner](../img/rig-lab/overview.jpg)
*The room from above.*

![Left the masked photo looking south; right the model through the same camera: two rig stations at the south wall](../img/rig-lab/matched-b.jpg)
*Photo B and the model looking south. The camera was tied to photo A's room frame through the ceiling grid; its
position along the room is the least certain number (±0.25 m).*

## What is in the model

| Item | How it is modelled | Source |
|---|---|---|
| Room 4.57 × 9.36 × 2.61 m | a rectangle (`room.set`) | measured; length estimated |
| Glazed partition, west wall | five full-height glazed bays and two doors (glass, dark) | measured; the southern bays assumed |
| Ceiling lights | eight lights at the panels' centres (`lighting.set` with `at`) | measured on the grid |
| Wall trunking | one run on the north, east and south walls at 0.81–0.93 m (`layer.set`, a tray of kind trunking) | measured |
| Four rig stations | `rig-b@1`, deck centres and facing from the photos | measured (south pair ±0.1 m) |
| Two wall TVs | `wall-display@3`, a new edition at the measured 70-inch size, centre 1.93 m | measured |
| Three desks with chairs | `sit-stand-desk@1` (white) and `@2` (dark top), new; the library's task chair | positions estimated ±0.3 m |
| Bookcase | `bookcase@1`, new | estimated; two measurers disagree on its width |
| Four operators | seated in the rigs (`person.add`), library bodies | added at the owner's request |

**People:** an operator seated at each of the four rigs (added at the owner's request after the review; the pictures
on this page were taken before they were seated). No one sits at the desks.

**Left out on purpose** (the owner's rule: broad inventory, nothing small or passing): laptops, keyboards,
cables, jackets, bottles, papers, the portable radiator, things on the bookcase.

**Left out for lack of a part or a platform feature:** the suspended ceiling itself, the skylights and air diffusers,
the fixed radiators, socket outlets, desk monitors, a visitor chair, door leaves, the tape line on the floor. Each is in
[future improvements](review-and-lessons.md#future-improvements).

## Pages in this section

1. [How it was done](how-it-was-done.md): the team, the steps, the corrections on the way.
2. [Measurements and accuracy](measurements-and-accuracy.md): the scale, the room, the ceiling, what cannot be checked.
3. [Review, lessons and future improvements](review-and-lessons.md).
4. [Questions for the site](questions-for-the-site.md): four questions and ten tape readings.
