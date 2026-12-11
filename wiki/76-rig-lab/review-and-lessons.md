---
title: "Rig lab: review, lessons and future improvements"
tldr: A fresh reviewer judged the room against the photos. Twelve lessons from modelling a whole room - most of them about reading the photo set before trusting a first impression, about a ceiling grid as the best ruler a room offers, and about what the platform still cannot express (anything on the ceiling, anything at a height, sizes per placement). Future improvements are ranked.
status: living
updated: 2026-12-11
order: 4
tags: [rig-lab, review, lessons, next]
---

# Rig lab: review, lessons and future improvements

## TL;DR

- **Review.** One fresh reviewer, given only the pictures, the masked photos and the inventory list
  ([verdict below](#the-review)).
- **The model places things well.** Through photo A's camera the two TVs, the two rigs, the bookcase and the dark desk land
  within a few pixels of the photo.
- **It does not yet look like the room:** no ceiling is drawn (so no skylights, no tiles), the walls and floor keep the
  viewer's fixed colours, and the library's chair is a blue concept chair. These are platform gaps, listed below with
  what each would take.
- **The most useful lessons:** read the photos' capture times first; a suspended ceiling is the best ruler a room
  offers; two measurers who never see each other's files catch each other's wrong assumptions.

## The review

**Verdict: REJECT** (round 1, a fresh `asset-reviewer`, given only the pictures, the masked photos and the inventory).
Placement and the rig objects were judged believable: through each photo's camera the north and south ends sit on top
of the photos; the TVs, desks and bookcase were accepted. Six of twelve items were rejected:

- **Finishes** (room shell, partition): a pale floor under grey-green walls and pale partition frames, where the room
  has dark carpet, white walls and anthracite frames; door openings show empty white space. Platform gap: the viewer's
  room colours are fixed.
- **Ceiling lights:** placed right, but nothing is drawn, and their light falls like narrow downlights rather than broad
  panels. Platform gap: no ceiling.
- **Chairs:** the library's blue concept chair, where the room has black office chairs.
- **Two rigs look mirrored:** the north-east and south-west rigs appear to have the touchscreen on the seat's left, so
  each pair's screens face the aisle; Rig B exists only right-handed. A new finding, to be confirmed at the site.

Minor: the trunking stays standing where its wall is cut away; the glass door's leaf may sweep the north-west
platform's corner; the south rigs may stand slightly too far north (tape). Round 2 was not run: every major finding
needs a platform feature or a site answer, and the weekly usage limit was nearly reached. The full report is with the
agent working files (`work/rig-lab/review/round1.md`).

## Lessons

**Universal (any asset or room)**

1. **Check the input files before anything else.** Two of the owner's four files were byte-identical copies; a
   checksum at intake showed it in a second.
2. **Read the capture times.** Photo B looked like "another configuration". Its time stamp, nine seconds before photo A,
   showed it was the same moment seen the other way: four rigs, not two. The coordinator's first reading was wrong; an
   independent agent caught it.
3. **A ruling is an assumption too.** The coordinator then ruled that both photos were taken from one spot; the
   independent check, obeying the ruling, found a 13 m room. The measurer, who had evidence against the ruling (a jacket
   seen in both photos, a skylight seen in two), found 9.36 m. Give measurers a ruling with its basis, and let evidence
   overturn it.
4. **Two measurers who never see each other's files** agreed within about 1.5 % on width, height, TVs, trunking and
   rig spacing, at the cost of one extra agent-half-hour. Start them together, not one after the other.
5. **Older photo sets are evidence.** Four of Rig B's photos from November were taken in this room and settled two
   questions (the "jog" in the east wall is a pipe boxing; the TVs' height).
6. **Banned names reach further than expected:** the photo folder's own name was one. Choose a neutral name at intake
   and put it in the brief.

**Rooms**

7. **The ceiling grid is the ruler.** A suspended 600 mm grid is large, flat, fixed and in every photo; it gave square
   tiles to 0.2 % and closed against the TVs (exactly 70-inch class) and the rig decks (1 %). Prefer it to anything on
   the floor, which moves.
8. **Length along the line of sight is the weak number.** Two photos looking in opposite directions tie the room only
   through where the cameras stood. One tape reading of the length is worth more than any further photo.
9. **A room is mostly composition.** Of the inventory only the desk and the bookcase were new; the work was the room's
   fabric and where things stand. A script of ordinary scene commands keeps that reproducible and editable, and a test
   that runs it keeps it from rotting.
10. **Place with numbers, then look.** Two wall TVs placed with x and a turn but no y were put in a free place mid-room,
    not on the wall; the scene test passed, and only the photo-matched picture showed it. A matched view is the check
    for placement, as it is for shape.

**This platform**

11. **What a room needs that the platform lacked:** lights at given places (added: `ceiling.at`), wall trunking seen
    without the cabling layer (added), and, still missing, a ceiling (tiles, skylights, diffusers), parts placed at a
    height, and sizes per placement (a 70-inch TV needed its own edition).
12. **Tests that count the library are a tax on every new asset.** Four tests pinned the number of builds at 12; they
    now follow the editions table.

## Future improvements

Ranked by what they add to this room's credibility, each with the work it would take (agent-hours, from the
architect's plan in the agent working files):

| # | Improvement | Why | Size |
|---|---|---|---|
| 1 | **A ceiling as part of the room**: tiles, light fixtures drawn and lit at their places, skylights with wells, diffusers | The photos' strongest feature is missing; lights would come from the fixtures | about 21 h (scene form, rules, drawing) |
| 2 | **Wall and floor finishes** per room (white walls, dark carpet, the partition's dark frames) | The render reads as another room at a glance | 3–5 h |
| 3 | **Photo-matched views as a tool** (`tools/room-matched.ts`: a solved camera in, a render and a blend out, roll included) | The one check that caught the misplaced TVs; today a one-off script | about 6 h |
| 4 | **A plain office chair** edition beside the concept chair | The chairs are the most visible wrong thing in the near field | 3–4 h |
| 4b | **A left-handed Rig B** (touchscreen on the seat's left), if the site confirms the reviewer's reading | Two of the four rigs look mirrored | an edition with mirrored console geometry, 2–4 h |
| 5 | **Desk monitors** (a desk edition with a monitor) and **socket outlets** on the trunking | Inventory left out for lack of a part | 2–4 h each |
| 6 | **Door leaves and swing side**, fixed **radiators** | Clearance studies need the leaf | 2–4 h each |
| 7 | **Parts at a height** and **values per placement** | Generic gaps found here; both are platform decisions for the owner | to be sized |
| 8 | **Tape readings** ([ten of them](questions-for-the-site.md)) | Turn the estimated length and the assumed values into measurements | ten minutes at the site |
