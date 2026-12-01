---
title: "Check: minimum viewing distance to a workstation display (NUREG-0700 11.3.1.2-3)"
tldr: Draft check, not accepted by a person. A seat's own screen should be at least 50 cm from the eye; 25 cm for short looks at dim images. Review guidance, not a requirement.
status: draft
updated: 2026-12-01
tags: [assessment, standards, checks, viewing]
---

# Check: minimum viewing distance to a workstation display

**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline 11.3.1.2-3 ("should"): review guidance, not a requirement. The numbers were read in Rev. 4 itself (published January 2026, printed page 11-26) on 2026-12-01; Rev. 3 (printed page 11-23) gives the same numbers. This page paraphrases; it holds no source text.

## What the guideline says

Under normal control room viewing conditions the distance from the eye to the centre of a workstation display's image area should be at least 50 cm. Its additional information allows 25 cm for short observation periods of dim images. The source's codes for where it took this from are 100 (ANSI/HFES 100-2007) and 1472G; neither was checked against its own text.

## What Synergon measures

The straight distance, in three dimensions, from the solved eye midpoint to the screen's target point (the origin of the screen's own frame, the centre of its lit area; on a curved screen that point is on the glass, not at the middle of the screen's bounding box). Exactly 0.500 m is inside. The flip distance is how far the eye or the screen would have to move along the sight line for the word to change.

## What is Synergon's, not the guideline's

- The distance is to the centre, not to the nearest glass.
- A forward lean, which brings the eye nearer, is not modelled; the relaxed eye is only 40 mm lower. A screen near 50 cm needs a person's look.
- The 25 cm variant is not an alternative for ordinary work: it needs a person to state the task.
- The screening page [Workstation and doorway screening](../workstation-screening.md) holds a different, older rule for the same quantity (a preferred range from another source, with site evidence). The two are separate.

## The check

```toml
id = "nureg0700r4.11.3.1.2-3"
title = "Minimum viewing distance to a workstation display"
edition = "NUREG-0700 Rev. 4 (2026)"
edition_read = "Rev. 4, p. 11-26"
source = "https://www.nrc.gov/docs/ML2602/ML26022A094.pdf"
clause = "11.3.1.2-3"
strength = "should"
numbers_from = "guideline (50 cm), additional information (25 cm)"
upstream = ["100", "1472G"]
text = "paraphrase only"
state = "draft"
accepted = []
target = "own display"
measure = "distance"
reference = "straight line from the eye to the target point"
target_point = "centre of the image area"
posture_from = "Synergon's envelope: upright and relaxed; a forward lean is not modelled"

[[variants]]
name = "normal viewing"
when = "default: normal control room viewing conditions"
min = 0.50

[[variants]]
name = "short looks at dim images"
when = "short observation periods and dim images (a person's call)"
min = 0.25

[[examples]]
variant = "normal viewing"
eye = [0.0, 0.0, 1.20]
target = [0.60, 0.0, 1.00]
expect = "inside"
value = 0.632

[[examples]]
variant = "normal viewing"
eye = [0.0, 0.0, 1.20]
target = [0.40, 0.0, 1.00]
expect = "outside"
value = 0.447

[[examples]]
variant = "short looks at dim images"
eye = [0.0, 0.0, 1.20]
target = [0.40, 0.0, 1.00]
expect = "inside"
value = 0.447

[[examples]]
variant = "short looks at dim images"
eye = [0.0, 0.0, 1.20]
target = [0.10, 0.0, 1.00]
expect = "outside"
value = 0.224
```

## The examples in words

A screen centre 0.20 m below the eye: 0.60 m ahead it is 0.632 m away (inside); 0.40 m ahead, 0.447 m: outside for normal viewing, inside for short looks at dim images; 0.10 m ahead, 0.224 m: outside under both.
