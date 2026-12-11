---
title: Design mode
tldr: Which design decisions of a scene are taken. A few decisions per object (model, placement, adjustments set up before use; the room's floor, ceiling, door, window, raised floor), derived the same way for every asset; each clicked through unchecked, confirmed, deficient, not applicable and assigned, keeping its note and owner through every state; a whole object at once. Objects shaded by status with lines along their edges (or badges only); in the Layout panel, a review filtered by status with each object's decisions in a fold; agents use design.list and design.set.
status: living
updated: 2026-12-11
tags: [implementation, layers, design, agents, viewer]
---

# Design mode

## TL;DR

- **What it answers:** of everything in the room, what is decided, what is wrong, what is waiting for whom and by when,
  what changed after it was agreed, and what nobody has looked at. Asked for by the owner on 2026-12-07 after a standalone
  draft (not in the repository) that the owner accepted. Version 1 was released the same day (4628f5e, f63634a, fcc5a2c).
  Version 2 was built after four expert reviewers (UI, UX, graphics, project management) found version 1 too granular
  (247 raw properties in the demo, mostly coordinates and joint angles), beside the data instead of in it, and silent about
  changes after confirmation; the same four reviewed version 2 and their findings were fixed before it was released
  (the tracker forgetting notes and the red X, rows sliding under the pointer, the room flooding the view, colours lost in the
  lighting view). Version 2 was released the same evening (62ad252). The owner then found regressions against the
  accepted draft, fixed the same evening: white objects hard to see (the draft drew their edges, and version 2's own light
  flattened their shading), no way to settle a whole object at once, an object with something assigned shaded white,
  and an assignment lost when its status was clicked on (released as 4ca6859).
- **Decisions are derived, never listed per asset** (`designObjects` in `shared/room-design.ts`, for the server, agents and
  the viewer). Every placed asset has *Model* (its name; a confirmation also compares which build); *Placement* (the gaps
  from its footprint to the two nearest walls more than 60° apart, and its turn: "1.64 m to the north wall · 1.88 m to the
  west wall · turned 90°"; an object against a wall reads "against the north wall" and gets its gap along the wall to the
  wall across); and one decision for each section of its adjustments that are set up before use (the words' sections:
  *Monitor*, *Desk*, *Left armrest pad*, *Mount height*), each a signed setting from the joint's zero ("height +0.04 m ·
  tilt −7°") so that it never reads as a size. A joint whose manifest kind is `control` (a joystick, a pedal) and a locked
  joint are never decisions. The room has *Floor* (width × depth, corners), *Ceiling height*, *Door*, *Window* and *Raised
  floor*. The control-room demo has 72 decisions (version 1: 247).
- **Each decision is unchecked, confirmed (green check), deficient (red X), not applicable (grey disc with a dash: needs
  no decision, counts as settled) or assigned (amber clock: waiting on an owner by a due date; the owner may still be to
  name).** Clicking the status moves it on: unchecked, confirmed, deficient, not applicable, assigned, unchecked;
  Shift-click goes straight back to unchecked. *Assign* (the owner, due date and note) shows only while a decision is
  assigned (the owner, 2026-12-07). A decision found deficient asks what is wrong, unless it has a note already.
  **Nothing is forgotten:** a decision keeps its note, owner and due date through every state, so that clicking round the
  cycle brings them back (the owner, 2026-12-07); an owner or a note written over is kept with the state it replaced
  (`prev`, one level) and shown as "Before: …".
- **A whole object at once:** an open object's first row (*Set all 5*) has a status control for all of the decisions it
  shows: their mark when they share one, else a ring with the share settled in green. A click on a mixed one confirms those not settled; on one
  they share, it moves all of them on together; Shift-click makes all unchecked. While all are assigned, *Assign all* names
  one owner for all of them.
- **A confirmation (and a deficiency) keeps the value it was given for.** When the value is different later (the desk was
  moved, the wall changed), the decision counts as *changed since checked* and says what it was, with who checked it and
  its note; the plan's gap lines say "3.00 m (was 1.38 m)". Confirming again accepts the new value. Values are rounded once,
  to centimetres and degrees, which is the tolerance.
- **An object's status is the most pressing of its decisions':** deficient, changed, assigned, unchecked, done. Assigned
  comes before unchecked, as in the accepted draft: an object with something assigned is amber. Overdue (assigned past its
  due day) adds a red ring to its mark.
- **The views** (per browser, the *Design* button beside the cabling plug; a link with `#layers=design`): objects are
  shaded by status for a quick look at what is good, bad and unfinished (the owner, 2026-12-07): their own colours when
  everything is settled; red deficient; orange changed since checked; amber assigned; amber with white stripes assigned
  and partly settled; white unchecked; white with grey stripes partly settled. Every shaded object has thin dark lines
  along its edges, as in the accepted draft, so that a white object reads against the light room. The three warm colours
  differ in lightness as well as hue (dark red, mid orange, light amber with dark marks), and each gives off a share of its
  own colour, so that they read in the lighting view and for red-green colour blindness; the white looks give off none, so
  that their shading shows the shapes. **The room never floods the view:**
  its floor keeps its own colours, and only something deficient, changed or waiting colours its walls (the plan: their
  strokes). A badge over each object, and one marked *Room* inside the room's north-west corner, says the same in a form that
  survives greyscale: a number (decisions unchecked), ✕, !, a clock, or a small ✓. A badge that would cover another moves
  aside; a click on a badge picks its object. The palette switch in the review's head (kept by the browser) leaves the
  objects their own colours, with the badges alone. The plan draws the picked object's placement gaps as dimension lines in the selection's teal.
- **The panel stays the Layout panel**, with the inspector that edits, in one fixed order. Design mode puts the review in
  place of the list of scene objects (tidied on 2026-12-07 at the owner's request: a UI/UX designer, a "could this be
  simpler" critic and a front-end engineer proposed it, and two of them reviewed what was built):
  - *Its head* stays at the top while the panel scrolls: how many decisions of the objects listed are settled, the palette
    switch (colours or badges only), and a gear for *Review settings*, a small window under it (your name, and every
    decision as CSV).
  - *The filter*: an on-off mark for each status a decision shows, without words (deficient, changed since checked,
    assigned, unchecked | confirmed, not applicable), and *All*. From All a mark shows only its decisions, more marks add
    theirs, and the last one off is All again. It is not kept: a reload shows All. A mark is grey while the filter hides
    it, and faint and not clickable while no decision has it; the assigned mark has a red dot while something is overdue.
    Pointing at a mark shows its count and what a click does, under the bar. A filter outlines the objects it lists in the
    views, and while it is on the panel shows the review only (no *Add object*, people, simulations or room card).
  - *The objects*, the room first, then the scene's order: one fold each, its status mark (the same as its badge) and its
    name in bold. Under All they are folded, an index of the scene; under a filter, those it lets something through of are
    open with those decisions. **A click on a name picks the object**, as a pick in the views or a badge does: it opens
    with all its decisions, tinted, with a bar down its side; a pick in the views scrolls it into view. At its foot,
    *Edit <name>* folds out its card (placement, model, adjustments) right after it, the bar running on down the card. The
    room is never picked from the list (nothing picked is the room's panel); its name only opens it. The chevron only folds
    and unfolds; a new pick or filter folds back what was opened by hand.
  - *An open object's decisions* hang from a line down from its mark, each with its status control, its name, its value
    and the lines under it. With two or more shown, the first row (*Set all 5*, or *Set the 3 shown* under a filter) sets
    them all at once, and assigns them all while all of them are assigned; it acts only on the decisions shown. **A row
    given a status there stays listed** until the filter changes or its object folds, so the next row never slides under
    the pointer.
  - At the foot of the list: how many decisions are on objects of a layer that is off (*Show them*), that the decisions of
    removed objects are kept for Undo (*Discard*), and *Add object*. Escape lets go of a picked object. With one asset in
    view, only that asset is listed, its card always shown under it.
- **Agents:** `design.list` and `design.set` ([remote commands](../80-reference/remote-commands.md#design-mode)).

## Stored, and undone

| | |
|---|---|
| Where | `scene.layers.design = {"<object>": {"<decision>": state}}`, the object an instance id or `room`; read leniently (a malformed entry is left out, a malformed `prev` dropped, never stops a scene); transfers and project packages keep it as they keep every layer |
| Confirmed | `{s: "confirmed", value: "1.64 m to the north wall · …", basis?: "…", by?: "Hanna", at: "2026-12-07", …kept}` (`basis` when a confirmation compares more than the value shown: the model's build, the floor's corners, a placement with one wall in sight) |
| Deficient | `{s: "deficient", value, basis?, by?, at, …kept}` |
| Not applicable | `{s: "na", by?, at, …kept}` |
| Assigned | `{s: "delegated", by?, at, …kept}`, waiting on `owner` by `due` (no owner: nobody named yet) |
| Reopened | `{s: "open", by?, at, …kept}`: unchecked, stored for what it keeps |
| Kept through every state | `note?`, `owner?: "Facilities"`, `due?: "2026-12-20"` (owner and name at most 80 characters, note 600): carried from state to state, so that clicking round the cycle loses nothing; owner and due count while it is assigned; and `prev?` |
| `prev` | the state replaced, one level, without its own `prev`: kept when the new state would lose something of it (another state, its value, a note or an owner written over), holding only what the new one does not keep |
| One edit | `design.set {object, decisions?, to, owner?, due?, note?, by?}`; no `decisions` means all of the object; every decision named takes the state, settled ones too (the panel's control for a whole object, when mixed, names those not settled); `note`, `owner`, `due` given replace what is kept (`""` clears) |
| Undo | one history entry per edit, keyed `layer/design/<object>`; its *before* is that object's block only |
| Removed objects | their decisions stay stored for the removal's Undo (the remove reply says `design: {kept, unsettled}`; `design.list` lists them under `removed`); `design.set {object: <id>, to: "open"}` discards them; adding an object with that id is refused until then, so a new object never takes them over |
| A named version restored | the whole scene comes back exactly as saved, its design decisions included: a decision made after the save is gone with the rest of that work (owner, 2026-12-11) |
| Two people at once | edits of different objects never conflict; an edit is refused as stale only when *its* object (the instance, or for the room the room and the cabling) changed since the version it was made at |
| Who | the name typed into *Your name* in *Review settings* (kept by the browser, `synergon.yourName`; the gear has an amber dot while it is empty) goes with each status as `by`. Synergon has no accounts: it is what people say they are |

## How it is drawn, and what it costs

Design mode must cost nothing while it is off and must not slow editing while it is on
([timeline and performance](timeline-and-performance.md)).

- **Off:** nothing of it is loaded. The look module (`viewer/src/room-design-look.ts`) and the panel module
  (`viewer/src/room-design-panel.ts`) are imported when the button is first pressed; the main bundle names the layer and
  places the room's badge through `shared/room-design-names.ts`, and `wear()` puts a look and its edge lines on a mesh.
- **Six materials, one program.** The looks are `MeshStandardMaterial`s shared by every mesh, with one `onBeforeCompile`
  stripe by world position, a share of the coloured looks' own colour given off (`runtime-lighting.toml` `[design]
  self_light`, 0.35; none for the white ones), and one program key; a solid look has a stripe colour equal to its base. The program is built through the shader
  queue on the floor slab before the first mesh wears a look (`RoomOrbit.warmDesign`), with the outlines' two. A mesh's own
  material is kept where live screens keep theirs (`userData.liveOriginal`, `wear()` in `room-assets-renderer.ts`); a
  see-through mesh, one not drawn from the front only, one of several materials and one the single program does not fit
  (not shadowed, skinned, instanced or morphed) keep their own. The room's look goes on its walls only.
- **Edge lines, one program more.** A mesh wearing a look gets a `LineSegments` child with one shared
  `LineBasicMaterial` (`--dm-edge`, `[design] edge_opacity` 0.5): the edges where its faces meet at more than `[design]
  edge_angle` (28°), an `EdgesGeometry` made once a model geometry (shared by every placement of the model, disposed with
  the model) and hidden while the mesh wears its own (`wear()`). The control-room demo: 313 meshes, 59 000 segments, made in
  about 0.2 s when the switch is first pressed; about 1 ms more for a moving frame of 26 ms (headless, 2026-12-07).
- **Badges** are HTML over the 3D view (`RoomOrbit.drawBadges`, written anew only when a status, a place or the selection
  changes; one that would cover another, nearer the top, moves aside by a badge's width) and SVG in the plan (at the far
  corner of each footprint, clear of its name and of an operator's mark); no program.
- **A change of design only repaints the looks:** a scene that differs from the one shown only in `layers.design` is
  drawn with the shadow maps kept and no asset touched (`setScene`); switching design mode or its look is the same.
- **Outlines** (`Silhouettes` in `room-design-look.ts`): while a filter is on, two passes after the view. The
  outlined meshes are drawn into a mask (copies sharing their geometry, without depth), the objects into its red channel
  and the room into its green; one pass over the view colours what lies outside a silhouette and within the line's width
  of it (`runtime-lighting.toml` `[design] outline_width`, 3 px). About 1.5 ms more for a moving frame with everything
  outlined (2026-12-07). In the plan, a line along the parts' edges, under the parts.
- **Statuses and gaps are worked out again** only when the scene's objects, room or layers are others.
- **Checked:** `tools/room-programs-check.ts design` (four programs on: the looks', the edge lines' and the outlines' two;
  none for edits, outlines, the badges-only look or a desk added; a badge over each object, a badge picking its object, open in the review; a filter's outlines' colour in the picture; the
  same picture after switching off; geometries and textures unchanged after ten times on and off) and
  `tools/room-edit-path-check.ts` (shadow maps kept, the kept panel the same as one built anew after confirming,
  assigning, flagging an assigned decision, assigning it again to the owner it kept, reopening, undo, an edit while the
  assign form is open, a filter, two filters with the room folded by hand, and All with the room unfolded by hand); `server/room-design.test.ts` (the decisions, the gaps against a wall,
  assigning with and without an owner, the note and owner kept round the cycle, `prev`, removed objects) and `server/project.test.ts` (a restore brings back the saved decisions).
- **Colours** are the `--dm-*` custom properties in `viewer/room-view.css`; the stripes' period is
  `runtime-lighting.toml` `[design] stripe_period` (0.2 m).

## Not done yet

- People, cables and trays as objects of design mode.
- Viewing-check results as decisions (a seat whose screen is outside the guidelines arriving flagged), clearance to the
  neighbours, heights above the floor, and measurements pinned as decisions.
- One Tab stop for the filter and per object (arrow keys within), a decision's value opening its editor, the wall gaps beside the X
  and Y sliders, and Revert for a changed decision.
- A door or window decision colouring only its own wall; the cabling layer's power orange and data blue are close to the
  changed orange and the outline blue.
- From the accepted draft, not brought back: the legend floating on the view with a count of objects per look, and the
  hover label over an object (its name and how many of its decisions are settled).
