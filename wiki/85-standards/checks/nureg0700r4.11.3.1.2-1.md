---
title: "Check: vertical viewing angle to a workstation display (NUREG-0700 11.3.1.2-1)"
tldr: Draft check, not accepted by a person. The centre of a seat's own screen should lie between the eye's horizontal and 40° below it; 15° to 25° below is preferred. Review guidance, not a requirement.
status: draft
updated: 2026-12-01
tags: [assessment, standards, checks, viewing]
---

# Check: vertical viewing angle to a workstation display

**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline 11.3.1.2-1 ("should"): review guidance, not a requirement. The numbers were read in Rev. 3 (OSTI copy, printed page 11-23) on 2026-12-01 and agree with three earlier readings of Rev. 4 recorded in this project; the Rev. 4 file itself could not be opened by a program that day. This page paraphrases; it holds no source text.

## What the guideline says

The centre of a workstation display's image area should be seen at a vertical angle between level with the eye and 40° below the eye's horizontal line of sight. Its additional information gives 15° to 25° below as the preferred range for the normal working posture, and allows the bridge of the nose to stand in for the eye. The source attributes the guideline to two other documents by its codes 100 (ANSI/HFES 100-2007) and 9241-303 (an ISO standard, quoted there with a copyright note); neither was checked against its own text.

## What Synergon measures

From the solved eye midpoint of a seated person to the screen's target point (the origin of the screen's own frame in the posed model, the centre of its lit area): the angle above the horizontal through the eye, up positive, so a screen centre below the eye gives a negative value. Level with the eye, 0.0°, is inside. The value is compared unrounded and both ends are inclusive.

Used by the scene command `assessment.check` for a seat's main display (its station's largest screen) by default, and for another screen of its station when that screen is named as target, for the eye at the 5th percentile of women's and the 95th percentile of men's sitting eye height, each upright and relaxed, and for the person as placed. The flip distance is how far the eye would have to move straight up or down (or the screen the other way) for the word to change.

## What is Synergon's, not the guideline's

- The relaxed eye (40 mm lower) is an allowance of Synergon's; the guideline does not state it.
- The guideline is written for desk displays of computer-based workstations. Whether a large monitor used as a window on a remote machine should follow it is a question for a person.
- The preferred band is not the limit, and the top edge of the screen is not checked.

## The check

```toml
id = "nureg0700r4.11.3.1.2-1"
title = "Vertical viewing angle to a workstation display"
edition = "NUREG-0700 Rev. 4 (2026)"
edition_read = "Rev. 3 (OSTI 1644018), p. 11-23"
source = "https://www.nrc.gov/docs/ML2602/ML26022A094.pdf"
clause = "11.3.1.2-1"
strength = "should"
numbers_from = "guideline (limit), additional information (preferred)"
upstream = ["100", "9241-303"]
text = "paraphrase only"
state = "draft"
accepted = []
target = "own display"
measure = "elevation"
reference = "horizontal at the eye, up positive"
target_point = "centre of the image area"
posture_from = "Synergon's envelope: upright and relaxed (the source names the normal working posture for the preferred band)"

[[variants]]
name = "default"
when = "none stated by the source"
min = -40
max = 0
preferred_min = -25
preferred_max = -15

[[examples]]
variant = "default"
eye = [0.0, 0.0, 1.20]
target = [0.80, 0.0, 1.00]
expect = "inside"
value = -14.0

[[examples]]
variant = "default"
eye = [0.0, 0.0, 1.20]
target = [0.80, 0.0, 0.90]
expect = "preferred"
value = -20.6

[[examples]]
variant = "default"
eye = [0.0, 0.0, 1.20]
target = [0.80, 0.0, 1.25]
expect = "outside"
value = 3.6
```

## The examples in words

An eye 1.20 m above the floor and a screen centre 0.80 m ahead of it: at 1.00 m the centre is 14.0° below the horizontal (inside, not preferred); at 0.90 m it is 20.6° below (preferred); at 1.25 m it is 3.6° above (outside). The examples run as tests with every build.
