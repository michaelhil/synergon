---
title: Design mode
tldr: Which design decisions of a scene are taken. Every object's properties are derived from the scene and the builds; each is unchecked, confirmed, deficient, not applicable or delegated (owner, note). A Design button colours the room by it, a legend outlines and lists objects by their state, a checklist confirms and delegates; agents use design.list and design.set.
status: living
updated: 2026-12-07
tags: [implementation, layers, design, agents, viewer]
---

# Design mode

## TL;DR

- **What it answers:** of everything in the room, what is decided, what is waiting for someone, what nobody has looked
  at. Asked for by the owner on 2026-12-07 after a standalone draft (not in the repository) that the owner accepted.
- **Properties are derived, never listed per asset.** Every placed asset has *Position* (east, north, turned), *Size*
  (width, depth, height), *Model* (its build), *Settings* (each adjustment that is not locked), and for assets with
  screens *Screen sizes* and *Resolution* (no build states a resolution yet: "not stated"). The room has *Shape*
  (corners, width × depth, ceiling height), one group per wall (ends, length), *Door*, *Window* and *Raised floor*.
  One function, `designObjects` in `shared/room-design.ts`, for the server, agents and the viewer.
- **Each property is unchecked, confirmed (green check), deficient (red X: something is wrong), not applicable (grey
  filled circle: needs no decision, and counts as settled like a confirmation) or delegated.** Unchecked ones are not stored:
  `scene.layers.design = {"<object>": {"<group>/<property>": state}}`, the object an instance id or `room`.
- **A confirmation (and a deficiency) keeps the value it was given for.** When the value is different later (the desk was moved, the wall
  changed), the property counts as open again and says what it was. No hook in other edits is needed. Values are
  rounded once, to centimetres and degrees, which is the tolerance.
- **The 3D view and the plan** (per browser, the *Design* button beside the cabling plug; a link with
  `#layers=design`): all confirmed or not applicable, the object's own colours; anything deficient, red; partly, white with
  grey stripes; nothing, white;
  delegated with nothing confirmed, amber; delegated and partly confirmed, amber with white stripes. People and the
  cabling drawing stay as they are.
- **Outlines** follow each object's shape, as in the accepted draft: a 3-pixel line round its silhouette in the 3D view, round
  its parts in the plan, along the walls for the room. (Released first as boxes round each object; the owner asked for the
  draft's outlines the same day.)
- **The panel** (Layout tab, while design mode is on): a legend of the five looks with counts; a pressed row outlines
  those objects in the views and lists them, each folding out. Picking an object opens its checklist; picking the
  floor or a wall opens the room's (or the list, while rows are pressed). Every property, group and object has a
  status toggle and a delegate button. A click moves the status on: unchecked (empty circle), confirmed (green check),
  deficient (red X), not applicable (grey filled circle; the property's name and value turn grey), unchecked again;
  Shift-click goes straight back to unchecked (the owner, 2026-12-07). A group or object of mixed states shows a half
  circle (red when something is deficient); its click confirms the ones not settled. Delegating asks for an owner and a
  note and is stored only with **Delegate**; it leaves confirmed and not applicable properties as they are.
- **Agents:** `design.list` and `design.set` ([remote commands](../80-reference/remote-commands.md#design-mode)).

## Stored, and undone

| | |
|---|---|
| Where | `scene.layers.design`, read leniently (a malformed entry is left out, never stops a scene); transfers and project packages keep it as they keep every layer |
| A confirmed property | `{s: "confirmed", value: "2.70 m", at: "2026-12-07"}` |
| A deficient property | `{s: "deficient", value: "2.70 m", note?: "…", at: "2026-12-07"}` |
| Not applicable | `{s: "na", note?: "…", at: "2026-12-07"}` |
| A delegated property | `{s: "delegated", owner: "Facilities", note?: "…", at: "2026-12-07"}` (owner at most 80 characters, note 600) |
| One edit | `design.set {object, properties?, to, owner?, note?}`: `properties` names groups (`position`) or properties (`size/width`), none means all of the object |
| Undo | one history entry per edit, keyed `layer/design/<object>`; its *before* is that object's block only, so an entry is small (one property's edit under 300 bytes) |
| Two people at once | edits of different objects never conflict; an edit is refused as stale only when *its* object (the instance, or for the room the room and the cabling) changed since the version it was made at |

Who confirmed is not stored: Synergon has no accounts, and its history carries no authors. Dates only.

## How it is drawn, and what it costs

Design mode must cost nothing while it is off and must not slow editing while it is on
([timeline and performance](timeline-and-performance.md)).

- **Off:** nothing of it is loaded. The look module (`viewer/src/room-design-look.ts`) and the panel module
  (`viewer/src/room-design-panel.ts`) are imported when the button is first pressed; the main bundle names the layer
  through `shared/room-design-names.ts` only, so the derivation of properties comes with them.
- **Four materials, one program.** The four looks are `MeshStandardMaterial`s shared by every mesh, with one
  `onBeforeCompile` stripe by world position and one program key; a solid look has a stripe colour equal to its base.
  The program is built through the shader queue on the floor slab before the first mesh wears a look
  (`RoomOrbit.warmDesign`). Measured headless on the control-room demo, 2026-12-07: 42 programs with design mode off,
  45 after switching it on (the looks' one, the outlines' two), none more on confirming, delegating or outlining.
- **Swapping, not recolouring:** a mesh's own material is kept where live screens keep theirs
  (`userData.liveOriginal`, `wear()` in `room-assets-renderer.ts`); a see-through mesh, one not drawn from the front only
  and one of several materials keep their own, and so does one that the looks' single program does not fit (not
  shadowed, skinned, instanced or morphed), so that no program is ever built outside the shader queue. A live screen's hole or plate stays; its look comes back with its
  built-in picture. Switching off gives every mesh its own material back.
- **A change of design only repaints the looks:** a scene that differs from the one shown only in `layers.design` is
  drawn with the shadow maps kept and no asset touched (`setScene`); switching design mode on or off is the same.
- **Outlines** (`Silhouettes` in `room-design-look.ts`): while a legend row is pressed, two passes after the view. The
  outlined meshes are drawn into a mask (copies sharing their geometry, without depth, so the whole silhouette counts, also
  behind something), the objects into its red channel and the room into its green, so that objects in an outlined room keep
  their own lines; then one pass over the view colours what lies outside a silhouette and within the line's width of it
  (`runtime-lighting.toml` `[design] outline_width`, 3 px; sixteen samples a pixel). The mask is drawn again only when the
  camera, the size or an outlined object's place is another; the meshes are gathered again only when the outlined objects or
  their models are others, never for a move. Measured headless on the control-room demo, 2026-12-07: about 1.5 ms more for a
  moving frame with every object and the room outlined. In the plan, a line twice that width along the parts' edges, under the
  parts; for the room, along its walls, over them. Until the same day: the edges of each object's box.
- **Looks are worked out again** only when the scene's objects, room or layers are others: a simulation's lighting, a
  selection or a measurement keep them; a step of a drag formats a few dozen numbers.
- **Checked:** `tools/room-programs-check.ts design` (three programs on, none for edits, outlines or a desk added, the outlines' colour in the picture, the same
  picture after switching off, geometries and textures unchanged after ten times on and off) and
  `tools/room-edit-path-check.ts` (shadow maps kept when switching and editing, the kept panel the same as one built
  anew after confirming, delegating, reopening, undo, an edit while the delegate form is open, and a legend row).
- **Reviewed** before and after the build by a "could this be simpler" reviewer and a performance reviewer (2026-12-07);
  their findings are in the code above.
- **Colours** are the `--dm-*` custom properties in `viewer/room-view.css`; the stripes' period is
  `runtime-lighting.toml` `[design] stripe_period` (0.2 m; 0.12 m shimmered on the walls seen from the overview).

## Not done yet

- Who confirmed or delegated (needs accounts).
- People, cables and trays as objects of design mode (the owner asked for the objects and elements of the room).
- Resolutions in the builds: until then every screen's resolution is "not stated", and it can still be confirmed or
  delegated as a decision.
