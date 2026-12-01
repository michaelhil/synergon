---
title: "Check: minimum viewing distance to a group-view display (NUREG-0700 12.1.1.3.1-2)"
tldr: Draft check, not accepted by a person. A viewer who is to see a whole group-view display at once should be no nearer than half its larger dimension. Review guidance, not a requirement.
status: draft
updated: 2026-12-01
tags: [assessment, standards, checks, viewing]
---

# Check: minimum viewing distance to a group-view display

**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline 12.1.1.3.1-2 ("should"): review guidance, not a requirement. The numbers were read in Rev. 3 (OSTI copy, printed page 12-12) on 2026-12-01 and agree with earlier readings of Rev. 4 recorded in this project. Not confirmed: that Rev. 4, which adds a section of its own on group-view displays, keeps this guideline unchanged. This page paraphrases; it holds no source text.

## What the guideline says

Where an observer is expected to view the entire display at one time, the display should be no closer to that observer than half its width or half its height, whichever is the greater. The source's code for where it took this from is 5908; that document was not read.

## What Synergon measures

The straight distance from the solved eye midpoint to the nearest point of the display's active area, divided by the larger of the active width and height. The source does not say which point of the display the distance is taken to; the nearest point is the reading that cannot understate nearness. A value of exactly 0.50 is inside. Flat displays only. The flip distance is how far the eye or the display would have to move along that line for the word to change.

Used by `assessment.check` for every seat against every placed display. Its sizes are whatever the placed display's model says; a display that is a layout concept has layout values.

## What is Synergon's, not the guideline's

- The guideline applies only if the whole display is to be viewed at once. That is a statement about the task and only a person can make it. This release records it as **assumed by the assessor** in every finding and shows it.
- It is not a rule about legibility: a display far enough away under this check can still be too far to read.
- The diagonal is not used.

## The check

```toml
id = "nureg0700r4.12.1.1.3.1-2"
title = "Minimum viewing distance to a group-view display"
edition = "NUREG-0700 Rev. 4 (2026)"
edition_read = "Rev. 3, p. 12-12"
source = "https://www.nrc.gov/docs/ML2602/ML26022A094.pdf"
clause = "12.1.1.3.1-2"
strength = "should"
numbers_from = "guideline"
upstream = ["5908"]
text = "paraphrase only"
state = "draft"
accepted = []
target = "group-view display"
measure = "distance-ratio"
reference = "straight line from the eye to the nearest point of the active area, as a multiple of the larger of its width and height (the source does not state the point)"
target_point = "nearest point of the active area"
posture_from = "Synergon's envelope: upright and relaxed (the source states no posture)"
condition = "the whole display is viewed at one time"

[[variants]]
name = "whole display viewed at once"
when = "the condition holds"
min = 0.5

[[examples]]
variant = "whole display viewed at once"
eye = [0.0, 2.00, 1.60]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
size = [1.60, 0.90]
expect = "inside"
value = 1.25

[[examples]]
variant = "whole display viewed at once"
eye = [0.0, 0.60, 1.60]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
size = [1.60, 0.90]
expect = "outside"
value = 0.375

[[examples]]
variant = "whole display viewed at once"
eye = [1.40, 0.60, 1.60]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
size = [1.60, 0.90]
expect = "inside"
value = 0.53
```

## The examples in words

A display 1.60 m wide and 0.90 m high, its centre 1.60 m above the floor. An eye 2.00 m straight in front of the centre is 1.25 widths away (inside); 0.60 m in front, 0.375 widths (outside). An eye 0.60 m in front and 1.40 m to the side is 0.85 m from the nearest edge of the active area, 0.53 widths (inside): the distance is taken to the nearest point, not to the centre.
