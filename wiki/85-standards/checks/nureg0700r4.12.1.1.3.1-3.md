---
title: "Check: viewing angle off the centre line of a group-view display (NUREG-0700 12.1.1.3.1-3)"
tldr: Draft check, not accepted by a person. A viewer of a group-view display should not sit far off its centre line; the source's additional information gives 10° for individual viewers in a fixed location and 20° (preferred) to 30° for several viewers. Review guidance, not a requirement.
status: draft
updated: 2026-12-01
tags: [assessment, standards, checks, viewing]
---

# Check: viewing angle off the centre line of a group-view display

**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline 12.1.1.3.1-3 ("should"): review guidance, not a requirement. The numbers were read in Rev. 3 (OSTI copy, printed page 12-12) on 2026-12-01 and agree with earlier readings of Rev. 4 recorded in this project. Not confirmed: that Rev. 4, which adds a section of its own on group-view displays, keeps this guideline unchanged. This page paraphrases; it holds no source text.

## What the guideline says

The criterion itself states **no number**: limits on viewing angle from distortion, brightness and colour should be considered. The numbers are in its additional information: individual viewers in a fixed location should be no more than 10° off the display's centre line; for several viewers 20° is preferred and 30° is the outer value. Those figures address geometric distortion only; the effects of high-gain and projection screens are separate. The source's codes for where it took this from are 5908 and 2090; those documents were not read.

## What Synergon measures

Seen from above: the angle between the display's normal at the centre of its active area and the line from that centre to the eye. Unsigned (left and right are alike); height plays no part. The source does not state the plane; it speaks of a centre line, and its remedy in the next guideline is to angle displays toward each other, which is a plan idea. A cone in three dimensions about the normal would add the display's height above the eye to the angle and is not what is measured here. The elevation from the eye to the display centre is reported beside the value as information, without a limit: the guideline sets none.

The flip distance is how far the seat would have to move sideways, parallel to the display, for the word to change.

## Which variant

The source's two cases are kept in its own words. Whether two operators at fixed stations are "individual viewers in a fixed location" (10°) or "several viewers" (20° and 30°) is a person's call. Until a person makes it, the check takes "several viewers" when two or more seats in the scene are paired with the display and "individual viewers in a fixed location" when one is. Every finding says that the variant was chosen by default rule, not by a person, and states what the other variant would have given.

## What is Synergon's, not the guideline's

- Measuring in plan, and the default rule for the variant.
- The figures address geometric distortion only. How a particular flat panel looks off its axis (brightness, colour) is the maker's to state and is not modelled.

## The check

```toml
id = "nureg0700r4.12.1.1.3.1-3"
title = "Viewing angle off the centre line of a group-view display"
edition = "NUREG-0700 Rev. 4 (2026)"
edition_read = "Rev. 3, p. 12-12"
source = "https://www.nrc.gov/docs/ML2602/ML26022A094.pdf"
clause = "12.1.1.3.1-3"
strength = "should"
numbers_from = "additional information"
criterion = "the criterion itself asks only to consider distortion, brightness and colour, and states no number"
upstream = ["5908", "2090"]
text = "paraphrase only"
state = "draft"
accepted = []
target = "group-view display"
measure = "normal-angle"
reference = "the display's normal at its centre, seen from above (the source: the display's centre line; plane not stated)"
target_point = "centre of the active area"
posture_from = "Synergon's envelope: upright and relaxed (the source states no posture; seen from above, eye height plays no part)"
also = "the elevation from the eye to the display centre, without a limit"

[[variants]]
name = "individual viewers in a fixed location"
when = "the source's words; whether operators at fixed stations are this is a person's call"
chosen_when = "one seat"
max = 10

[[variants]]
name = "several viewers"
when = "the source's words: multiple viewers"
chosen_when = "several seats"
max = 30
preferred_max = 20

[[examples]]
variant = "several viewers"
eye = [1.0, 3.0, 1.20]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
expect = "preferred"
value = 18.4

[[examples]]
variant = "several viewers"
eye = [1.2, 3.0, 1.20]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
expect = "inside"
value = 21.8

[[examples]]
variant = "several viewers"
eye = [2.0, 3.0, 1.20]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
expect = "outside"
value = 33.7

[[examples]]
variant = "individual viewers in a fixed location"
eye = [1.0, 3.0, 1.20]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
expect = "outside"
value = 18.4

[[examples]]
variant = "individual viewers in a fixed location"
eye = [0.5, 3.0, 1.20]
target = [0.0, 0.0, 1.60]
normal = [0.0, 1.0, 0.0]
expect = "inside"
value = 9.5
```

## The examples in words

A display at the origin facing north, an eye 3.0 m in front of it. 1.0 m off the centre line is 18.4°: preferred for several viewers, outside for individual viewers in a fixed location. 1.2 m off is 21.8° (inside for several viewers, not preferred); 2.0 m off is 33.7° (outside); 0.5 m off is 9.5° (inside for individual viewers).
