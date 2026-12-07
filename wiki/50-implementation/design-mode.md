---
title: Design mode
tldr: Which design decisions of a scene are taken. A few decisions per object (model, placement, adjustments set up before use; the room's floor, ceiling, door, window, raised floor), derived the same way for every asset; each unchecked, confirmed, deficient, not applicable or waiting on an owner, each keeping the state it replaced. Objects shaded by status (or badges only), a to-do list walked with Next to do, and each object's decisions in the Layout panel; agents use design.list and design.set.
status: living
updated: 2026-12-07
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
  lighting view). Version 2 was released the same evening (62ad252).
- **Decisions are derived, never listed per asset** (`designObjects` in `shared/room-design.ts`, for the server, agents and
  the viewer). Every placed asset has *Model* (its name; a confirmation also compares which build); *Placement* (the gaps
  from its footprint to the two nearest walls more than 60° apart, and its turn: "1.64 m to the north wall · 1.88 m to the
  west wall · turned 90°"; an object against a wall reads "against the north wall" and gets its gap along the wall to the
  wall across); and one decision for each section of its adjustments that are set up before use (the words' sections:
  *Monitor*, *Desk*, *Left armrest pad*, *Mount height*), each a signed setting from the joint's zero ("height +0.04 m ·
  tilt −7°") so that it never reads as a size. A joint whose manifest kind is `control` (a joystick, a pedal) and a locked
  joint are never decisions. The room has *Floor* (width × depth, corners), *Ceiling height*, *Door*, *Window* and *Raised
  floor*. The control-room demo has 72 decisions (version 1: 247).
- **Each decision is unchecked, confirmed (green check), deficient (red X, with a note), not applicable (grey disc with a
  dash: needs no decision, counts as settled) or waiting on an owner (amber clock, with a due date and a note).** A
  deficient decision can be assigned too and stays deficient (red) with its owner and due date. Clicking the status moves it
  on: unchecked, confirmed, deficient, not applicable, unchecked; Shift-click goes straight back to unchecked (the owner,
  2026-12-07). **Nothing is forgotten:** each state keeps the one it replaced (`prev`, one level), so reopening or flagging
  again never loses a note; the panel shows it as "Before: …".
- **A confirmation (and a deficiency) keeps the value it was given for.** When the value is different later (the desk was
  moved, the wall changed), the decision counts as *changed since checked* and says what it was, with who checked it and
  its note; the plan's gap lines say "3.00 m (was 1.38 m)". Confirming again accepts the new value. Values are rounded once,
  to centimetres and degrees, which is the tolerance.
- **An object's status is the worst of its decisions':** deficient, changed, unchecked, waiting, done. Overdue (waiting, or
  deficient and assigned, past its due day) adds a red ring to its mark.
- **The views** (per browser, the *Design* button beside the cabling plug; a link with `#layers=design`): objects are
  shaded by status for a quick look at what is good, bad and unfinished (the owner, 2026-12-07): their own colours when
  everything is settled; red deficient; orange changed since checked; white unchecked; white with grey stripes partly
  settled; amber waiting on someone; amber with white stripes waiting and partly settled. The three warm colours differ in
  lightness as well as hue (dark red, mid orange, light amber with dark marks), and each look gives off a share of its own
  colour, so that they read in the lighting view and for red-green colour blindness. **The room never floods the view:**
  its floor keeps its own colours, and only something deficient, changed or waiting colours its walls (the plan: their
  strokes). A badge over each object, and one marked *Room* inside the room's north-west corner, says the same in a form that
  survives greyscale: a number (decisions unchecked), ✕, !, a clock, or a small ✓. A badge that would cover another moves
  aside; a click on a badge picks its object. *Badges only* (a switch in the Review section, kept by the browser) leaves the
  objects their own colours. The plan draws the picked object's placement gaps as dimension lines in the selection's teal.
- **The panel stays the Layout panel**, with its object list and the inspector that edits, in one fixed order. Design mode
  adds:
  - *Review* at the top: a key to the marks, the share settled and how many are overdue, your name, *Next to do*, and the
    to-do list (*Changed since checked*, *Deficient*, *Waiting on <owner>* per owner, the earliest due first, owners told
    apart without regard to capitals, *Unchecked*); each row with its status control. **A row settled there stays in
    place** (with its new mark) until its group is folded, so the next row never slides under the pointer. *Outline in the
    views* outlines a group's objects. A line says how many decisions are on objects of a layer that is off (*Show them*),
    and that the decisions of removed objects are kept for Undo (*Discard*). A CSV of every decision.
  - While an object is picked (from the list, Next to do, the views, a badge or a part), the review is one line (*‹ All
    to-dos*, *Next to do ›*) and the object's decisions come next, titled with its name, the decision walked to
    highlighted, above its card (and above a part's card). Escape goes back to the list.
  - A status mark on each object row.
- **Agents:** `design.list` and `design.set` ([remote commands](../80-reference/remote-commands.md#design-mode)).

## Stored, and undone

| | |
|---|---|
| Where | `scene.layers.design = {"<object>": {"<decision>": state}}`, the object an instance id or `room`; read leniently (a malformed entry is left out, a malformed `prev` dropped, never stops a scene); transfers and project packages keep it as they keep every layer |
| Confirmed | `{s: "confirmed", value: "1.64 m to the north wall · …", basis?: "…", by?: "Hanna", at: "2026-12-07", prev?}` (`basis` when a confirmation compares more than the value shown: the model's build, the floor's corners, a placement with one wall in sight) |
| Deficient | `{s: "deficient", value, basis?, note?, owner?, due?, by?, at, prev?}` (assigned: `owner` and `due`, and it stays deficient) |
| Not applicable | `{s: "na", note?, by?, at, prev?}` |
| Waiting | `{s: "delegated", owner: "Facilities", due?: "2026-12-20", note?, by?, at, prev?}` (owner and name at most 80 characters, note 600) |
| Reopened | `{s: "open", prev, by?, at}`: unchecked, kept only for what it was |
| `prev` | the state replaced, one level, without its own `prev`: kept when the new state would lose something of it (another state, its note, its value, the owner it waited on); assigning a deficient decision loses nothing |
| One edit | `design.set {object, decisions?, to, owner?, due?, note?, by?}`; no `decisions` means all of the object; the reply lists `skipped` (confirmed or not applicable decisions an assignment left as they are, with the reason) |
| Undo | one history entry per edit, keyed `layer/design/<object>`; its *before* is that object's block only |
| Removed objects | their decisions stay stored for the removal's Undo (the remove reply says `design: {kept, unsettled}`; `design.list` lists them under `removed`); `design.set {object: <id>, to: "open"}` discards them; adding an object with that id is refused until then, so a new object never takes them over |
| A named version restored | the decisions stay today's: the restored scene takes the current `layers.design` (a confirmation whose value the version changes reads as changed) |
| Two people at once | edits of different objects never conflict; an edit is refused as stale only when *its* object (the instance, or for the room the room and the cabling) changed since the version it was made at |
| Who | the name typed into *Your name* (kept by the browser, `synergon.yourName`; the field is marked while empty) goes with each status as `by`. Synergon has no accounts: it is what people say they are |

## How it is drawn, and what it costs

Design mode must cost nothing while it is off and must not slow editing while it is on
([timeline and performance](timeline-and-performance.md)).

- **Off:** nothing of it is loaded. The look module (`viewer/src/room-design-look.ts`) and the panel module
  (`viewer/src/room-design-panel.ts`) are imported when the button is first pressed; the main bundle names the layer and
  places the room's badge through `shared/room-design-names.ts` only.
- **Six materials, one program.** The looks are `MeshStandardMaterial`s shared by every mesh, with one `onBeforeCompile`
  stripe by world position, a share of the look's own colour given off (`runtime-lighting.toml` `[design] self_light`,
  0.35), and one program key; a solid look has a stripe colour equal to its base. The program is built through the shader
  queue on the floor slab before the first mesh wears a look (`RoomOrbit.warmDesign`), with the outlines' two. A mesh's own
  material is kept where live screens keep theirs (`userData.liveOriginal`, `wear()` in `room-assets-renderer.ts`); a
  see-through mesh, one not drawn from the front only, one of several materials and one the single program does not fit
  (not shadowed, skinned, instanced or morphed) keep their own. The room's look goes on its walls only.
- **Badges** are HTML over the 3D view (`RoomOrbit.drawBadges`, written anew only when a status, a place or the selection
  changes; one that would cover another, nearer the top, moves aside by a badge's width) and SVG in the plan (at the far
  corner of each footprint, clear of its name and of an operator's mark); no program.
- **A change of design only repaints the looks:** a scene that differs from the one shown only in `layers.design` is
  drawn with the shadow maps kept and no asset touched (`setScene`); switching design mode or its look is the same.
- **Outlines** (`Silhouettes` in `room-design-look.ts`): while a to-do group is outlined, two passes after the view. The
  outlined meshes are drawn into a mask (copies sharing their geometry, without depth), the objects into its red channel
  and the room into its green; one pass over the view colours what lies outside a silhouette and within the line's width
  of it (`runtime-lighting.toml` `[design] outline_width`, 3 px). About 1.5 ms more for a moving frame with everything
  outlined (2026-12-07). In the plan, a line along the parts' edges, under the parts.
- **Statuses and gaps are worked out again** only when the scene's objects, room or layers are others.
- **Checked:** `tools/room-programs-check.ts design` (three programs on, none for edits, outlines, the badges-only look or
  a desk added; a badge over each object, a badge picking its object and back; the outlines' colour in the picture; the
  same picture after switching off; geometries and textures unchanged after ten times on and off) and
  `tools/room-edit-path-check.ts` (shadow maps kept, the kept panel the same as one built anew after confirming,
  assigning, flagging an assigned decision, reopening, undo, an edit while the assign form is open, and a to-do group
  shown); `server/room-design.test.ts` (the decisions, the gaps against a wall, assigning a deficient decision, `prev`,
  `skipped`, removed objects) and `server/project.test.ts` (a restore keeps today's decisions).
- **Colours** are the `--dm-*` custom properties in `viewer/room-view.css`; the stripes' period is
  `runtime-lighting.toml` `[design] stripe_period` (0.2 m).

## Not done yet

- People, cables and trays as objects of design mode.
- Viewing-check results as decisions (a seat whose screen is outside the guidelines arriving flagged), clearance to the
  neighbours, heights above the floor, and measurements pinned as decisions.
- One Tab stop per to-do row (arrow keys between rows), a decision's value opening its editor, the wall gaps beside the X
  and Y sliders, and Revert for a changed decision.
- A door or window decision colouring only its own wall; the cabling layer's power orange and data blue are close to the
  changed orange and the outline blue.
