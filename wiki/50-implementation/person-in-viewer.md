---
title: The person in the viewer
tldr: The designer-passed manikin runs in the product viewer as its own script, after the rig is ready; in a room the operator is drawn first from half-size textures and completed a quarter of a second later (cold 2.6 → 1.8 s at 48 Mbit/s). Its shader changes are confined to its materials; it idles at 30 frames a second only in a live view.
status: draft
updated: 2026-12-03
tags: [viewer, manikin, implementation, rendering, performance]
---

# The person in the viewer

## TL;DR

- **What:** the lab's working manikin code, ported into `viewer/src/person/`: package loader, the body shape baked on the CPU from the survey controls, joint drivers, eight-influence dual-quaternion skinning, eyes, cloth pose, seat contact, styles, wardrobe and skin tones, and the seated-operator solver. The person sits in the real rig through the rig binding (`rig-binding.ts`, owner MV-rig).
- **The rig is unchanged.** No three.js shader chunk is changed for everyone; each person material patches its own shader. With the person loaded but not shown, the rig's 16 standard pictures (8 views in perspective and orthographic, a posed and selected rig) are identical to those of `main`: 0 of 20.7 million pixels differ.
- **Loading:** the page is ready in 0.21 to 0.25 s, with 748 kB of scripts before ready (budget 800 kB, test T10); the person's own script (250 kB) and the default package (about 10 MB: geometry, KTX2 textures, shape files) come after, with the line "Loading the person…", and the person shows about 0.6 s after the rig on this machine (test T10b).
- **Drawing:** the page still draws only on change. The person breathes, shifts and blinks only while shown in a live view, at most 30 frames a second; a still view (`ui=0`, scripts, the render tool) draws nothing and its pictures repeat exactly (test T44b).
- **Cost:** about 10 to 15 ms a frame at 1600 × 1000 on the M2 with the person idling (the rig alone 3 to 4 ms); its pose takes 0.4 ms of that, the rest is the GPU (skinning in the colour and shadow passes, the soft-shadow filter).
- **Several people** (2026-11-29): a room draws every person of its scene, seated or standing, with the standing solver; [several people in a scene](several-people.md).
- **Not yet:** ambient occlusion on the person, the eye light, the designer's look in the product scene (phase 5). The scene viewer's operator controls and credits are on [several people](several-people.md).

## Where it lives

| File | What it holds | Ported from (work/avatar-lab/viewer/src/) |
|---|---|---|
| `index.ts` | the chunk's entry: loading line, default package from `version.json`, placement in the rig, idle ticker, `viewer.person` | new |
| `avatar.ts` | one person: loader (GLTFLoader with MeshoptDecoder and KTX2Loader), shape bake (raw or meshopt shape files), joint deltas, dof poses, drivers, styles, wardrobe, tones | `main.ts` class `Avatar` |
| `shaders.ts` | the person's shader patch: skinning, contact, soft shadows | `dqs.ts`, `contact.ts` (shader part), `studio.ts` (soft shadows) |
| `contact.ts` | seat pan and backrest rows, the sink map and roll field, capsules; the real cushion's profile | `contact.ts` |
| `materials.ts` | skin, eye, lash, cornea, hair, cloth, leather, rubber recipes | `materials.ts` |
| `operator.ts` | the seated-operator solver | `operator.ts` |
| `eyes.ts`, `cloth-pose.ts`, `plugins.ts` | eye movement and lids; cloth fold normal and correctives; the plug-in contract | same names |
| `params.ts`, `toml.d.ts` | the run-time numbers | new |
| `types.ts` | the interface with the rig binding | new |
| `rig-binding.ts` | targets, placement and contact planes from the rig's own points | MV-rig's |

`person/index.ts` is the entry for a single person in the [asset renderer](asset-renderer.md) (`?person=1`), which the people's review
packets use; scenes draw people through `viewer/src/room-person-renderer.ts` and the same `avatar.ts`. `tools/serve.ts` serves `assets/manikin/` at
`asset/manikin/` and three's KTX2 transcoder at `libs/basis/`; `version.json` names the default package when the release carries it.

## What was ported, and what was left out

Ported in behaviour unchanged: the loader and shape bake, joint deltas and inverse bind matrices, the twist and corrective drivers with the
sign-safe reading (a joint rotation with w < 0 is read as the same rotation), eight influences per vertex, dual-quaternion skinning mixed by
the `_DQS` mask, the B5 eyes (saccades, vergence, blinks, lids riding over the cornea, lid-shadow planes), the cloth fold normal and the
trouser correctives, the seat contact of round 7 (pan solid, sink map, the displaced tissue rolled back out), capsules, the skin recipe with
its wrapped terminator and per-tone clear coat, the hair, lash and cloth recipes, the wardrobe with per-pixel body masks (the glasses and
headset can be taken off, the cap cannot), and the seated-operator solver. The solver was checked against the lab's on the rest skeletons
of operator-m and operator-f over 2,400 frames of two scripts, with and without a person's fit: the largest difference in any joint
rotation or the pelvis position was 4 × 10⁻¹⁶.

Changes forced by the product: one contact texture per person instead of one shared through every three.js material; the operator's gaze
point handed to the eyes directly, not through a global; the person's materials take the rig's key light and its shadow map, with the light's
size and the map's frustum as their own uniforms (so the rig's light keeps its settings) and a 1.5 mm shadow offset of their own (the rig's
12 mm one drew a fringe along every contact in the lab); the clay figure is its own package (`clay-m`, `clay-f`), so "clay" swaps packages and
keeps the body controls; the seat contact follows the real cushion's centre-line profile from the rig binding instead of one flat slab.

Clips were ported afterwards (the coordinator's decision of 2026-11-25): loaded on demand from `assets/manikin/clips/`, the take baked for
the body preferred, sampled at a time in a still and played in a live view, with the same sign-safe drivers after them; the relaxed stand
(`RELAXED_STAND`, clip `idle-stand` at 1.0 s) and the walk come this way. Left out: the lab's debug views, the plain stool, the stand-in props (the real rig is drawn) (several people at once came later: [several people](several-people.md)), the lab's studio lights and post-processing chain (presentation, not the person's look), ambient occlusion (the lab's GTAO pass works
on the whole picture and would change the rig's; not cheap to confine), the eye light (a rectangular light in front of the face would light
the rig too; the eye's own catch light remains), the procedural iris for an eye without the B5 marker (no package has one).

## The rig looks exactly as today

Every shader change is installed per material (`onBeforeCompile`): skinning, contact, the skin, eye, hair and cloth recipes and the shadow
filter. `THREE.ShaderChunk` and `THREE.ShaderLib` are read, never written; the depth material of each person mesh is its own. The proof
(`work/mv-core/pixels.ts` and `compare.ts`, not committed): `main`'s viewer (`git archive` of 67e22d9) and this branch with `person=off` (the
person code and the default package load, nothing is shown), headless Chromium, 1440 × 900, eight views in perspective and orthographic
projection plus a posed rig with a selection: **16 pictures, 20,736,000 pixels, 0 differ.**

## Loading and drawing

| | Measured (M2, local server) | Budget |
|---|---|---|
| Page ready | 0.21–0.25 s | ≤ 1 s (T10) |
| Scripts before ready | 748 kB in 2 files (was 745 kB in 1) | ≤ 800 kB (T10) |
| Person's scripts after ready | 308 kB (person chunk 250 kB, KTX2 transcoder 58 kB) | ≤ 400 kB (T10b) |
| Bytes after ready | 10.3 MB in 18 requests (dressed man, light tone) | MP's 10 MB target |
| Person shown | 0.63 s after the page was ready | ≤ 6 s here (T10b) |
| Package load, binding, shape bake | 0.31–0.36 s, 2.5–47 ms, 18 ms | — |

Idle motion runs only while the person is shown in a live view, at most `[runtime] idle_fps` = 30 frames a second, measured 30.0 (T44b).
That is the single station's viewer; a scene's people move since 2026-12-02, by rules of their own ([the people move](several-people.md#the-people-move)).
A still view poses the person at a fixed time (`still_time` 0 s for the solver, `eye_still_time` 1 s for the eyes, the packet's seed) and
draws nothing until something changes; two pictures 1.5 s apart are identical. With the person hidden the page draws nothing at rest, as
before (T44, now run with `person=off`).

## Frame cost with the person shown

`viewer.person.bench(n, { idle })`, 1600 × 1000, default view, each frame finished with a one-pixel read, median of 90 frames:

| | Rig alone | Person still (camera moving) | Person idling (pose, contact and shadow map every frame) |
|---|---|---|---|
| Run 1 | 4.5 ms | 14.9 ms | 14.8 ms |
| Run 2 | 3.3 ms | 9.5 ms | 9.9 ms |
| `bun run check` | — | — | 15.4 ms (153 draw calls) |

The person's pose update (solver, drivers, contact rows, eyes) is 0.4 ms of a frame; the rest is the GPU. The machine was never idle
(other agents ran), so the spread is load, not the method. At 30 idle frames a second the person takes about a third of the GPU.

## Run-time numbers

Every number the person code uses is a record of `assets/manikin/params/runtime-person.toml` (471 records: value, unit, range, class, tier,
evidence), read through `params.ts`; the bundle carries only the values and refuses an incomplete record, and `bun run check` validates every
`runtime*.toml` (MV-rig's `runtime-rig.toml` too). What stays in the code is arithmetic (halves, unit vectors, epsilons, indices) and the
eye model's own method constants.

## Script interface

`viewer.person`: `ready` (a promise), `state()`, `definition()` (controls, presets, tones, wardrobe slots, clips, poses, licences),
`show(on)`, `set({ sex, style, tone, wear, shape, pose, script, clip, time })`, `place({ origin, yawDeg } | null)` (off the seat, model frame:
`origin` gives x and y; the soles go on what is there, the deck top over the platform's footprint and `D_floor` anywhere else, and
`state().placed` says which, `on: "deck" | "floor"`, with the height used), `anchor(name)` (model frame: the package's anchors and joints,
`eye_midpoint`, `head_centre`, `body_centre`, `feet`, `hands`, and `hand_centre_L|R`, the middle of the palm, for framing a hand),
`pickAt(x, y)`, `depthAt(x, y)`, `shells()` (how deep the drawn skin lies inside each pod's inner side, before and after the contact, mm,
measured on the GPU: the CPU skinning has no contact), `look(on)` (the person's own look in the product's light, below; on by default),
`object()`, `still(on)`, `bench(n, { idle })`. Every change raises the window event
`synergon:person` with the state. A swap of package (sex, or the clay figure) keeps the tone, what is worn and the pose; another sex takes
the new package's default body unless a shape comes in the same call. URL: `person=0` (no person code), `person=off` (loaded, not shown), `person=<manifest url>`, `person_style`,
`person_sex=m|f`, `person_tone`, `person_wear=glasses:none,headset:none`, `person_shape=<preset>`, `person_idle=0`, `person_look=0`. The render tool and the rig's checks use
`person=0`: the rig's documentation pictures stay pictures of the rig.

## The designer's packet in the product (phase 5)

`tools/person-packet.ts` renders the designer's fixed shot list (`work/avatar-lab/VD/review-packet.json`, with the designer's own
corrections) in this viewer: the real rig, the product's light, tone curve and exposure, one frozen build of the viewer for the whole
run, no shared scene. Same shot ids, persons (F05, M50, M95H, M50_HEAVY, F50_HEAVY, M50_THIN, F50_THIN), azimuths, distances and lenses.
Seated shots use the operator layer on the rig binding; standing shots put the person beside the rig on the side where the product's key
light falls as the lab's studio key did, and turn the figure for each azimuth (the rig stays behind it). Line-ups become series (one
person at a time); the lab's grey "clay" mode becomes the clay figure; wire, checker and the 40 mm cylinder are skipped with the reason.
Extra product views: the default view, the operator's eye view, front, left.

```
bun tools/person-packet.ts --quick --self-test --run quick-01      # the early-gate list, about 50 images
bun tools/person-packet.ts --run full-01                            # everything; --only F,P1  --persons M50,F05  --styles clay  --tones dark
```

Output: `<main checkout>/work/manikin-v1-packets/<run>/` with `shots/`, `sheets/` (the lab's sheet style), `manifest.json` (camera per
image in the model frame, what the rig hides of the person, where the eyes aim, skipped shots) and `metrics.json` (the person's vertices
as its shader skins them, `Avatar.skinnedPositions`, against every rig part's triangles: penetration by part and body region; hands
against the real levers; shoes against the pedals; the eye against the survey; the binding's findings; frame time per shot set).
`--self-test` renders three shots alone and twice inside the run and compares every pixel by the lab's rule (more than 2 of 255
counts); `--list` shows what a run would render and skip. The tool uses only the page's interface (`viewer.person`: `set`, `place`,
`anchor`, `avatar`, `object`, `still`, `bench`; `viewer.manifest`, `pickAt`, `project`); the faults its first packet found are in the
table below.

**Where the real rig is in the way.** The designer's cameras were set round a person on a plain seat; in the rig some see the monitor
stand, the pod shell or the seat back instead of what the shot is about. For each seated shot the tool measures how much of the
subject (the target anchor, or the left hand for the reach strip) the camera sees through the rig: points of the person within 30 % of
the frame height of the subject, a rig part counting only when it stands more than 3 cm in front of the skin, and a part the body rests
on (seat pan, back cushion, grips, pedals, armrests) not counting where it is within 5 cm of the skin. Under 75 % visible, or with the
camera inside a part, it tries the nearest cameras (5° steps up to 30° in azimuth and elevation, up to 40 cm nearer, cheapest change
first) until one shows 85 %; failing that it hides, layer by layer, the parts in front of the subject (never one the body rests on),
and keeps whichever of the two shows more, a moved camera winning a near tie. One fit holds for both styles and every tone, so pairs
compare; a frame strip is fitted on its worst frame and keeps one camera. The caption says what was moved or hidden, and
`manifest.json` keeps, per image, the designer's camera and the one used with the reason (`camera_fit`).

**Hand shots** aim at `anchor("hand_centre_L|R")`, the middle of the palm, so the wrist and the fingertips stay in the frame. The
viewer's orbit keeps its look-at point inside a box of ±1.5 m (engine controls); a camera aimed outside it would turn away from the
hand, so the tool moves the look-at point along the same line of sight into the box (`aim.look_at_moved_m`), which leaves the picture
the same.

## Fixes from the product review packet (MPK, 2026-11-25)

| Found | Cause | Fix | Check |
|---|---|---|---|
| After a change of body the person sat 31–67 mm too low or high | the rig binding used the previous body's solver | `rebind()` rebuilds the solver whenever the body's rest key changed | T10c: 0.00 mm (38–68 mm with the old code) |
| The operator's view sat 39–77 mm inside the person's head | the camera stayed on the rig's own eye point | with a person seated the view takes the person's own eye (engine `hooks.operatorEye`) and does not draw what is worn on the head | T10d: 0.00 mm from the eyes, nothing of the person within 25 cm on the line of sight |
| A still could show the previous shot's seat sink map | the sink map's moving-body shortcut ran in stills too | a still always draws and reads the map at once | T10e: the first still after a change = the same still again |
| Standing faces stared at the rig's screen | the eyes kept the seated gaze point | cleared when the operator layer does not drive the body | T10f |
| Picks up to 190 mm off | three's raycast skins with four influences | picks on the vertices as the person's shader skins them (`Avatar.skinnedPositions`) | T10g: median 0.08 mm against the depth the shader draws |
| Shoes 8 mm under the floor when standing | takes not grounded | the lower foot joint at its rest height for standing clips and poses | T10h: 0.0 mm |
| Standing soles still 6–9 mm under the floor (full packet, A_POSE, both styles) | the joint rule keeps the ankle at its rest height, but A_POSE spreads the legs 7–8° and the foot rolls onto its sole's edge; the old T10h tried only feet-flat poses on the dressed package | then the lowest skinned sole point on the floor (`Avatar.groundSoles`, after the drivers: the vertices that move with a foot and lie within `[ground] sole_band` of its lowest at rest, 2–5 thousand, 0.8–0.9 ms on the CPU) | T10h: 0.0 mm in A_POSE, the relaxed stand and the idle take, dressed and clay (7.6–8.4 mm with the joint rule alone) |
| Figures beside the rig afloat at the deck's height | `place()` put the package's floor at the given z (0, the deck top) | the soles go on what is under the spot: the deck top over the platform's footprint, `D_floor` (200 mm lower) elsewhere | T10h: placed on the floor beside the platform, on the deck over it |
| Thighs through the pods' inner sides (M50_HEAVY 8.7 mm, M95H 7 mm) | the contact knew the seat and the backrest only; and the seat's roll of displaced tissue pushed thigh 9–21 mm sideways into the pods even for the median man | the pods' inner sides (MV-rig's `contactPlanes` `pod_L/R`, a `slab` profile) are hard shells in the contact: flesh pressed in is brought out as on the seat (quadratic knee, the lip by the seat's mask, the knee out of it, a roll from each shell's own sink map), the seat's roll stops at a shell (a soft minimum of itself and the room left, as at the backrest), and at the end nothing stays inside (see below) | T10j: M50_HEAVY 12.5 → 0.7 mm, M95H 9.5 → 2.5 mm, median man 0 (was 9 mm from the roll) |
| No `hand_centre` anchor | not ported | `anchor("hand_centre_L|R")`: the operator's palm centre (`[operator.hand] palm_centre`) from the wrist toward the knuckle line | MPK's hand shots |
| Hand skin 8–11 mm inside the levers | the solver held a 40 mm cylinder | on the real handle (`targets.grip.profile`, `hold`): the palm on the handle's surface at the middle of the hold section, its skin below where the button head widens; each finger's three joints solved together against the profile at their own height; the thumb opened until it clears; the lab's behaviour unchanged without a profile | T10i: at most 1.6 mm (P5 woman, P50 man, P95 man, both hands) |

## Fixes from the designer's REVIEW-11 (2026-11-25)

| Found | Cause | Fix | Check |
|---|---|---|---|
| A flat skin-coloured sheet across the men's lap in the operator's own view (P2), widest on M95H; an outline in clay | not the seat's roll (with every contact term off it stayed) and not the groin's skinning: the person's own nose and cheeks, 60–72 mm from the eye, cut by the camera's near plane; the women's smaller noses stay out of the view | in the operator's own view nothing of the person nearer the eyes than `[runtime] first_person_near` (0.15 m) is drawn or picked (`personNear`, per material; the shadow pass is measured from the light, so the head still casts its shadow) | T10l: nearest drawn person surface 651 mm (65 mm with the face drawn); P2 and down-looks at 45° and 54° (the look-around's limit) clean |
| Medium and dark tones showed the light tone's pale green iris | the eye material kept its iris uniforms from the first build (they hold what the eye module moves each frame) and with them the first tone's colours | the uniforms are kept, their colours set from the tone's `eye_ball.iris` on every build (tone switch, package swap) | T10k: each tone its own iris, through tone switches and a sex swap |
| The index finger straight into the air past the handle on every person (F5) | the rig's grip profile is the handle's largest radius at each height (35 mm), but its front, where the fingers lie, is 22–26 mm deep: the fingers wrapped a circle 10 mm larger than the handle; and the finger's solve went joint by joint from straight, its path rising into the button head | the handle's measured cross-section (`index.ts gripSection`: radius in 24 directions at each profile height, from the lever's mesh in the grip datum's frame) and the fingers fitted on it once the hand's orientation on the stick is solved; a coarse grid starts each finger's solve; the index may turn up to 20° toward the middle finger; each finger's nearest point is drawn to the surface (`[operator.handle]` section_bins, wrap_grid, tip_share, index_turn, contact_weight) | T10i (against the cross-section): index skin 0–0.9 mm off the handle, no hand skin inside; the middle finger now wraps 128–145° (was 112–125°) |
| Close head views (1.2 m) flat in the product's light; skin red pushed by the tone curve | the product's key comes from behind the operator; no occlusion on the person | the person's own look, seen by its materials only (`[look]`): a soft key from the camera side and above (az −40°, el 35°, 0.6 of the product key, no shadow) evaluated by each material's own light model; shading in its own creases from a per-vertex cavity baked at load (`cavityOf`); skin colour 10 % less saturated. `look(false)` or `person_look=0` shows the materials as before | the rig's 16 pictures 0 px against `main`; the named shots re-rendered (`full-03`) |

**The pods' inner sides (contact.ts, shaders.ts `labSlab`).** Each `slab` the binding gives (up to four: rows 2 to 5 of the contact
texture, with a 64 × 64 sink map each) is the shell's face toward the body as a height field along it, resampled to at most 56 even steps:
at each place how far it stands out and from what height up to its top edge. The cross-section is closed at the top (the plate and the
joystick base stand above the shell, so flesh is not squeezed over it; the push fades over the 7 mm edge radius there and at the shell's
ends), rounded at the bottom edge and has no back, so flesh is pushed across the shell, never along it. Numbers in `[contact.slab]`
(depth 50 mm, knee 6 mm, map margin 60 mm). What is left (2.5 mm for M95H) lies at the shell's top edge, where the thigh rises into the gap
under the joystick base; the joystick bases are not contact surfaces yet. The frame time with and without the shells is the same within
the machine's noise (15.0–16.1 against 16.2–17.2 ms at 1600 × 1000, the machine busy).

**For the packet tool:** a standing spot beside the rig is now on `D_floor` (z = −0.2 m), so the lowest point is measured against
`state().placed.origin[2]`, not 0; and `metrics.json`'s penetration uses `Avatar.skinnedPositions`, which has no contact: the drawn depth
in the pods is `viewer.person.shells()`.

**Grip, a finding (facts, no standard claimed):** the handle at the hold is 70 mm across (220 mm round). Held there, the middle finger wraps
116° (P5 woman, hand breadth 75 mm, length 171 mm), 124° (P50 man, 89 mm, 194 mm) and 133° (P95 man, 92 mm, 205 mm) round it, and the
middle fingertip stays 76, 67 and 59 mm from the thumb tip: for all three the handle is thicker than a full power grip can close around.

## Hands on the joysticks in a room (2026-12-03)

**The fault.** In the scene editor the fingers of a rig's operator cupped the air beside the joystick. The fix of 2026-11-25 above (fingers on the handle's measured cross-section) lived in the asset viewer only: the room and the
server never had the cross-section, so the fingers wrapped the handle's largest radius at each height (35 mm) where its front is 22 to 26 mm. *Measured* against the lever's mesh for 28 bodies, both hands and five positions of
the stick (280 hands): index and middle 9 mm off, ring 5 mm (medians). And a hand whose arm was too short (the P5 woman, stick leaned away) stopped on the line to the shoulder, which lies inside the handle: up to 17 mm of finger in it.

**What changed** ([D-78](../20-decisions/decision-log.md#d-78)):

- The rig's build writes the lever's cross-section into the description file (`D_grip_axis_*` `section`, [asset contract](../40-method/asset-contract.md)). Page, server and tests read the same shape; the asset viewer's own measurement of it is deleted.
- The hand takes its place on the handle with the stick let go and keeps it however the stick leans (`Stick.knuckles`); it slipped round the handle by 7° at a limit. So one fit of the fingers serves every lean.
- An arm that is too short still says by how much (`out_of_reach_mm` as before). Its hand is drawn back along its knuckles, beside the handle, with 5 mm of reach in reserve so that breathing does not move it on the handle. Its fingers
  close from the flat hand until they touch the handle, none much further than its neighbour: one open hand that reaches (`reachingHand`).
- The little finger of a held hand goes with the ring finger (`little_ahead`): in 14 of 56 hands the search had folded it double behind the handle's neck.

| 280 hands, nearest skin to the lever (mm, negative: inside) | before: median, deepest | now: median, deepest |
|---|---|---|
| thumb | 5.8, none inside | 1.0, −3.0 |
| index | 8.7, −11.9 | −0.4, −1.5 |
| middle | 9.1, −16.6 | −0.2, −1.0 |
| ring | 4.9, −14.0 | −0.1, −0.7 |
| little finger | 2.9, −9.7 | 2.5, −4.4 |

20 s of live breathing: no fingertip moves on the handle. **Measured values** (63,814 numbers, as for the palms): nothing with the joysticks let go. With them leaned: the right grip's distance from the shoulder by up to 3.6 mm, its share of the
arm's length by up to 0.6 %, the forearm's height over the pad by up to 17 mm (the hand no longer slips round the handle), and for the P5 woman the hand's distance from the grip by up to 20 mm more (it lies beside the handle now, not in it).
The rig is a new build of the same edition, so the viewing check names another release and fingerprint; its findings are the same. **The designer** (fresh agents, versions unlabelled, three rounds) vetoed the version before and passed the new one for the man, for the small woman within reach and for her falling short (the weakest of the three: sideways the hand is flat and stiff). The pass covers the fingers' pose. Their next points: the thumb still hovers off the buttons; contact shadows between hand and handle; the wrist's torn edge in the cuff; a jagged gap in the small woman's trousers at the thighs.

**Not changed:** a hand resting on the armrest with the stick leaned fully toward it has its middle fingertip 7 to 15 mm in the lever. That has another cause (a resting hand's fingers look for no joystick, [D-76](../20-decisions/decision-log.md#d-76)); every joint is as it was (8,568 compared).

## Seated gaze and named limb targets

The shared scene's target IDs go to the same binding and solver run by the server. The binding carries part centres through their current joint transforms, and looks up reference frames at their current positions. The eyes lock on a named point within their rotation limits. The head follows within its yaw and pitch bounds. The operator camera starts at the solved eye and can show the solved gaze direction.

The pointing hand uses the package's index-point pose. For a touch, the spine can lean forward while the pelvis and untargeted feet keep their operating placement. The arm searches different elbow positions and approaches while respecting the wrist limit and checking its forearm, palm and fingers against posed rigid bounds. The touchscreen has a face-aligned bound so a valid touch can reach the glass. When the target remains outside a clear reach, the hand stops short or goes back to its grip. These checks approximate the drawn skin and rig geometry.

The P5 woman, P50 man and P95 man were rendered from the right side and their own eyes for touchscreen pointing, touchscreen touch and soundbar pointing. The 18 local pictures are under `work/renders/aims/`. [what a person reaches](person-report.md).

## Startup in the room: the operator first from its smaller texture levels (2026-11-29)

The seated operator's cold load was download-bound: 8.5 of the 10.1 MB a scene link fetched were the person, the GLB alone
6.3 MB with 4.3 MB of KTX2 textures inside it, which also kept the server from compressing the GLB's 2 MB of meshopt
geometry (Zstandard saves a third of it, but less than an eighth of the whole file). After the download, 0.8 s of main-thread
work and waiting came before the operator was seated.

| What | Change | Where |
|---|---|---|
| Textures in two parts | the GLB's images are files beside it; every KTX2 file of 64 kB or more is a first part (a valid KTX2 of all but the largest mip level, half the width and height) and a top part; the room draws the operator from the first parts and replaces every texture with the whole one as soon as the top parts are in; the picture is then main's, to the pixel | [asset contract 14.6](../40-method/asset-contract.md), `shared/ktx2-levels.ts`, `tools/manikin-build/progressive.ts`, `Avatar.completeTextures` |
| Download order | the prefetch asks for the GLB, shape files, first parts, masks and transcoder at once and for the top parts only when those have arrived | `room-person-prefetch.ts` |
| Body masks | fetched and decoded with `createImageBitmap` instead of `<img>`: the browser held the images back up to 0.4 s behind the top parts | `Avatar.combineMasks` |
| Shape files, pose list | asked for at the start of `loadPackage`, beside the GLB, not one after another | `Avatar.loadPackage` |
| Shaders | the contact's sink pass, the shadow-map pass and the drawn materials are built by the scene viewer's queue (`shader-queue.ts`) before the operator is posed and shown; before, the first frames waited for the driver 40 to 140 ms each | `Avatar.passes`, `Contact.passes` |
| CPU at load | the skin's pore normal map by a grid search (83 → 24 ms) and the crease weights without string keys (`cavityOf`); both give exactly the earlier values (`cells.test.ts`, `cavity.test.ts`) | `materials.ts`, `avatar.ts` |

**Since 2026-12-02** a package is loaded once for all its people, the room replaces the first parts only when a person is drawn large, and their top
parts are fetched when the page is idle ([what the people share, textures on need](several-people.md#what-the-people-share)). The
loading code named in the table lies in `viewer/src/person/family.ts` now (`Family.completeTextures`, `Family.mask`, `cavityOf`). The measurements below are of
2026-11-29.

`data-operator-detail` on the room's stage was `first` while the operator was drawn from the first parts and `full` once
whole ([what it says now](several-people.md#textures-on-need)); `tools/startup-measure.ts` reports the second as `full`. The standalone viewer (`person/index.ts`) completes the
textures before it shows the person, so scripts, the packet tool and saved pictures see the whole textures only.

Measured on the M2 (headed Chrome, 1600 × 1000, DPR 2) against a local server compressing as production does, throttled to
45 ms and 48 Mbit/s as measured to production, the default scene's operator (P50 man, glasses and headset), median of 5
(`work/live-surfaces/perf/operator/`, not committed):

| Headless Chrome (the owner's mode from 2026-11-29) | operator seated | operator whole | first 3D frame | bytes | person's bytes before its first picture | main-thread long tasks |
|---|---|---|---|---|---|---|
| cold, main | 2.63 s | 2.63 s | 0.54 s | 10.0 MB | 9.0 MB | 560 ms |
| cold, now | **1.78 s** | 2.00 s | 0.55 s | 9.3 MB | 5.2 MB | 404 ms |
| warm, main | 1.17 s | 1.17 s | 0.44 s | 464 kB | — | 545 ms |
| warm, now | 1.07 s | 1.14 s | 0.44 s | 466 kB | — | 392 ms |

Headed Chrome gave the same picture (cold 2.61 → 1.76 s seated, 2.01 s whole; long tasks 533 → 338 ms; warm 1.15 → 1.05 s).
The operator is drawn from the first parts for about a quarter of a second (0.23 s median) before the whole textures replace
them. Of the person's main-thread work after the download (one cold profile), `loadPackage` fell from 167 to 86 ms and the
shader waits at its first frames from about 150 to 50 ms; seating it (the solver and the contact, about 230 ms) is unchanged.

**Pictures.** After the whole textures are in, six views (whole scene, focused station, three close views of the head and
upper body and one at 11× zoom) are identical to main's: 0 of 38.4 million pixels differ; the same for the woman, dark tone,
headset off (4 views) and for a live switch in an open page. Drawn from the first parts alone, the operator differs only in
fine detail: at working distance the skin's stubble and the cap's weave are slightly softer; with a quarter-size first part
(two levels left out) the softening is visible for longer, so one level is the setting (`texture.first_drop_levels`).

**Not done yet** (expected gain at 48 Mbit/s): a quarter-size first part (seated −0.13 s, softer for 0.44 s); the shape files
in planar int16 streams (lossless, −0.2 MB, −35 ms); the body baked on the server for the scene's body so the shape files
(1.9 MB) load after the operator appears (−0.25 s, larger change); the sink pass's and the first frame's skinned bounding
spheres (24 + 20 ms of CPU); the glasses' and shoes' programs that three builds again at the first frame though compiled
in the background (27–40 ms, also on main).

## Open problems

- The fixed relaxed stand uses the seat location and can pass through the chair. Named targets apply to the seated operating pose.
- The designer has not seen the person in the product scene: the lights, the tone curve and the exposure are the rig's, not the lab's.
- No ambient occlusion on the person; folds and contact lines are flatter than in the lab.
- Dark facets at the hip in close seated views: the trousers' waistband passes through the shirt (it goes when the trousers are hidden and
  stays with the contact, the body and the lighting changed), so it is the garments' layering at seated hip flexion in the package, not
  the port and not the lighting; to be confirmed in the lab at the same pose.
