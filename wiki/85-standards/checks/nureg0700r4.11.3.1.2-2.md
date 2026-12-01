---
title: "Check: horizontal viewing angle to a workstation display (NUREG-0700 11.3.1.2-2)"
tldr: Draft check, not accepted by a person. The centre of a seat's own screen should lie within 35° to either side of straight ahead; within 15° is preferred. Review guidance, not a requirement.
status: draft
updated: 2026-12-01
tags: [assessment, standards, checks, viewing]
---

# Check: horizontal viewing angle to a workstation display

**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline 11.3.1.2-2 ("should"): review guidance, not a requirement. The numbers were read in Rev. 4 itself (published January 2026, printed page 11-25) on 2026-12-01; Rev. 3 (printed page 11-23) gives the same numbers. This page paraphrases; it holds no source text.

## What the guideline says

The centre of a workstation display's image area should be seen within 35° to the left or right, in the horizontal plane, of direct, frontal, perpendicular viewing. Its additional information gives 15° to either side as preferred, and 60° to either side where several screens stand side by side and the task allows the head to turn. The source's codes for where it took this from are 100 (ANSI/HFES 100-2007) and 1472G; neither was checked against its own text.

## What Synergon measures

Seen from above: the angle from the station's forward axis (the asset's own forward direction, placed in the room) through the eye to the screen's target point, positive to the left. Height plays no part. The source's word "perpendicular" leans toward the screen's normal as the reference: the angle between that normal and the line to the eye. Synergon measures from the station's forward axis instead, and states this as its own choice. A neighbouring guideline speaks of the user's straight-ahead line. The wider limit for screens side by side is tied to turning the head, which is about where a screen stands around the user. An angle off the screen's normal would put a screen far to one side inside the limit as soon as it is turned to face the seat; that angle is what the group-view check measures ([12.1.1.3.1-3](nureg0700r4.12.1.1.3.1-3.md)). And the model has no head direction, so the station's forward axis stands in for straight ahead. For a screen that stands straight ahead and faces the seat squarely, the two readings agree. The angles to the screen's two side edges are reported beside the value as information, without a limit: a wide screen whose centre is straight ahead cannot be outside this check, whatever its width.

The flip distance is how far the eye or the screen would have to move sideways, across the forward axis, for the word to change.

## What is Synergon's, not the guideline's

- The choice of the forward axis as the reference, where the source's "perpendicular" suggests the screen's normal, and reporting the side edges. A person accepting this check decides whether that reading holds.
- The second variant needs a person to state that the screens stand side by side and that the task allows the head to turn. The check never chooses it by itself; the reply states what it would have given.

## The check

```toml
id = "nureg0700r4.11.3.1.2-2"
title = "Horizontal viewing angle to a workstation display"
edition = "NUREG-0700 Rev. 4 (2026)"
edition_read = "Rev. 4, p. 11-25"
source = "https://www.nrc.gov/docs/ML2602/ML26022A094.pdf"
clause = "11.3.1.2-2"
strength = "should"
numbers_from = "guideline (limit), additional information (preferred, and the wider limit for screens side by side)"
upstream = ["100", "1472G"]
text = "paraphrase only"
state = "draft"
accepted = []
target = "own display"
measure = "plan-angle"
reference = "the station's forward axis through the eye, seen from above, left positive (the source: direct, frontal, perpendicular viewing)"
target_point = "centre of the image area"
posture_from = "Synergon's envelope: upright and relaxed (the source states no posture)"
also = "the angles to the screen's two side edges, without a limit"

[[variants]]
name = "one screen"
when = "default"
min = -35
max = 35
preferred_min = -15
preferred_max = 15

[[variants]]
name = "screens side by side, head may turn"
when = "several screens in a row and the task allows the head to turn (a person's call)"
min = -60
max = 60

[[examples]]
variant = "one screen"
eye = [0.0, 0.0, 1.20]
axis = [1.0, 0.0, 0.0]
target = [0.80, 0.10, 1.10]
expect = "preferred"
value = 7.1

[[examples]]
variant = "one screen"
eye = [0.0, 0.0, 1.20]
axis = [1.0, 0.0, 0.0]
target = [0.80, 0.30, 1.10]
expect = "inside"
value = 20.6

[[examples]]
variant = "one screen"
eye = [0.0, 0.0, 1.20]
axis = [1.0, 0.0, 0.0]
target = [0.60, 0.50, 1.10]
expect = "outside"
value = 39.8

[[examples]]
variant = "screens side by side, head may turn"
eye = [0.0, 0.0, 1.20]
axis = [1.0, 0.0, 0.0]
target = [0.60, 0.50, 1.10]
expect = "inside"
value = 39.8

[[examples]]
variant = "screens side by side, head may turn"
eye = [0.0, 0.0, 1.20]
axis = [1.0, 0.0, 0.0]
target = [0.30, -0.60, 1.10]
expect = "outside"
value = -63.4
```

## The examples in words

An eye looking along +x. A screen centre 0.80 m ahead and 0.10 m to the left is 7.1° off the axis (preferred); 0.30 m to the left, 20.6° (inside, not preferred); 0.60 m ahead and 0.50 m to the left, 39.8°: outside as one screen, inside where the head may turn. A centre 0.30 m ahead and 0.60 m to the right is 63.4° to the right: outside under both.
