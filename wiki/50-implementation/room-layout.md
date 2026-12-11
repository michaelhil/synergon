---
title: Scene editor
tldr: Arrange a scene's room, edit its assets and operator, and discover the same instance-qualified controls through HTTP, MCP or the CLI.
status: living
updated: 2026-12-11
tags: [implementation, viewer, server, assets]
---

# Scene editor

## TL;DR

Open the Synergon homepage or run `bun run serve` for a local installation. The homepage tells the story in seven slides (photos, model, person, room, assessment, AI control, wiki); while it is read it fetches what **Open demo** will load ([performance](timeline-and-performance.md#the-homepage-fetches-the-demo-ahead-2026-12-02)). Choose **Open demo** for a freshly reset, furnished demo scene (since 2026-12-01 [a control room](control-room-demo.md), on the public site too; before that the small 8 × 6 m room), or pick a workspace, project and scene from the breadcrumb **Workspaces ▾ › Projects ▾ › Scenes ▾** in the bar at the top and press **Play** (it starts filled with your last scene); **Wiki** at the right of that bar opens this wiki. In the editor the head of the left panel shows `Workspace ▾ › Project ▾` and the scene's name, each with its list and **New …** ([workspaces, projects and scenes](workspaces-projects-scenes.md)). The view title **Whole scene ▾** shows one asset on its own when you choose it. The **2D / 3D** switch at the left of the view controls in the lower right changes between the floor plan and the 3D view. A fresh installation also creates the furnished **Control room**. The local store lives under `work/synergon-data/scene-1` (the store of the releases before rooms were made of parts, `work/room-layout`, is never opened; `serve` names it while it is there). Set `--data <folder>` (the store is its `scene-1`) and `--port <number>` to run another independent installation.

## Arrange and measure

Use **Add object** to select a release, or **Workstation** (chosen when the menu opens) for a desk and its seat as one part (it goes to a free place for both; each part is named by its release's kind and the workstation, for whatever desk and seat it holds: "Desk, Workstation 1" and "Task chair, Workstation 1" for the library's default pair, a station seat "Station, …"; equipment and furniture go by their own label, the other kinds by the kind's word, the rule a new part's name follows too, shared/scene-words.ts `kindName`); the Workstation row names the same two the same way ("Desk and task chair · v1"). Each release row shows the release's display name (a station by its kind, "Operator station") and the version this scene would place (the scene's own when it already stands on an earlier build of that edition), marked "(newest)" when the same asset is offered in more than one version. The object list nests as the scene holds them: a workstation's desk and seat under it, a seat's person under the seat. An object's row, hovered, names its release as the Add object list does ("Video wall · v1"). A workstation's row is a row like the others, with its own icon; clicking it picks the workstation. Drag an object in plan, use its rotation handle or enter exact placement in the left panel. A desk or seat of a workstation, picked, offers **Whole workstation** or **<Part> alone** in its Placement, the part named by its release's kind ("Task chair alone", "Desk alone"): the switch decides what both its fields and a drag in the plan move, and **Option (Alt)** held (named "Alt" off a Mac) reverses it for one drag, on the rotation handle too. The plan outlines what will move, the whole workstation or the part alone, while it is picked and while it is dragged. The card says it in one sentence that follows the switch ("Drag in the plan to move the whole workstation; hold Option (Alt) to move the task chair alone."), and so does the status line ("Drag moves the workstation · Hold Option (Alt) to move the task chair alone"). A workstation picked by its row moves whole. A seat moved away from its desk, or a desk from its seat, leaves a notice with **Undo** in which the server's ids are the parts' own labels and the person's name, by one rule for every message (shared/scene-words.ts `sceneWords`, which also leaves out what is meant for agents): "Chair, desk A is no longer at Operator desk A, so Operator D no longer sits at it." The **Activity** panel names a restored version and when: Restored version “Two doors and a window” (11 Dec, 09:30). Every length in the panel, in text and in its fields, is in metres to the centimetre with a point ("3.90 m"); a field also takes a comma. The panel shows a turn wrapped to −180° to 180°; what is stored and measured is the turn as composed. Select a part to inspect its station's adjustments. Change the release to swap the selected placement. The drawing uses the whole height of the window: the view tools float over its lower right corner, half see-through. **3D** there is a toggle: highlighted, the drawing is the 3D orbit view (the default); pressed again, it is the floor plan with dimensions. **Fit** frames the room. The **Measure** tab compares qualified points and the selected object's projected footprint with the doorway. One operator can occupy a station. The furnished demo is a control room: a video wall at the head of the room, a supervisor desk in the middle, two operator desks, two north-facing stations and a freestanding briefing display ([the control-room demo](control-room-demo.md)). The wall display's adjustable mount sets its height, and the station monitors' own joints set their heights. The earlier furnished room (8 × 6 m, two north-facing stations with a shared wall display, the freestanding screen facing the pair from the east side) is kept as the template `small`.

A scene's floor is a rectangle by default, or any outline ([below](#rooms-of-any-outline)). East and north coordinates are measured from the southwest corner of the room's box. In a rectangle the door is on the south wall and the window on the north wall, and their offsets are measured east from the west corner. Positive yaw turns east towards north. Every asset declares a floor anchor. Rig B's deck origin sits 0.20 m above that anchor. Doorway approach is the shortest distance from the threshold to one rotated bounding footprint. The unblocked opening is the longest continuous interval at the threshold after subtracting every footprint. A doorway measurement includes the defining points and edges. These are plan projections, including overhanging features. The **Measure** tab and the selected object's panel give these numbers; selecting an object draws no line to the door in the plan or in 3D (it did until 2026-12-02 and was found confusing). Only a measurement you choose draws a line. They work for a door on any wall of an outline.

## Rooms of any outline

Since 2026-12-01 a room need not be a rectangle (built and *tested*; live since 2026-12-01;
[D-65](../20-decisions/decision-log.md#d-65)). A rectangular room is stored exactly as before, and the scene format is
unchanged (`synergon-room/2`; component library step 5, on its branch, stores scenes of parts, `synergon-scene/1`).

| Part | How it works |
|---|---|
| Outline | optional: the room's corners `[x, y]` in metres (x east, y north), listed counter-clockwise, 3 to 32 of them. Width and depth are the outline's box: the outline spans x from 0 to the width and y from 0 to the depth exactly. Each wall is at least 0.2 m long and the outline must not cross itself |
| Wall numbers | the walls are numbered from 0 in the outline's order: wall *k* runs from corner *k* to corner *k* + 1. Each is named by the side it closes (south, south-east, east, …) |
| Openings on a wall | a door or a window may carry `wall` (a wall number). Its offset is then measured along that wall from the wall's first corner. Without `wall` it is as before: the door on the south wall, the window on the north wall |
| No window | `window` may be `null` |
| People | a standing person must stand inside the outline (before: inside the box) |

**In the floor plan** the floor is the outline. Each wall is drawn at its own thickness, outward from its inner face, between its openings, with mitred corners; the dimension lines and the captions sit outside the thickest wall. A doorway of 1.8 m or more is
drawn with two leaves. The captions "Window" and "Door" sit beside their wall. The floor area shown for an empty room
is the outline's area, and the two dimension lines give the box.

**In the 3D view** the floor slab follows the outline and there is one wall per side, with the outer corners mitred. A
wall is cut away while the camera is on its outer side, as before for four walls. The floor grid is cut to the outline.
Ceiling lights that would hang over a cut-off corner of the box are left out. The door's lintel is at most 2.4 m up
(before: 82 % of the room height; nothing changes for rooms up to 2.9 m high).

**Wall thickness, heights and sills (step 5).** Each wall is drawn with its own thickness: its own value, else the room's
one value, else the rule `min(0.10 m, 0.018 × the shorter side of the box)`. The slab's outer outline takes one offset per
wall, each corner where two walls' outer faces meet, and each wall runs on to that corner (`wallRunOn` in
`shared/room-shape.ts`); with one thickness for every wall the drawing is the one before step 5, number for number. Each
door and window is drawn with its own height and sill, by the rule while none is set (`[room]` in
`assets/manikin/params/runtime-scene.toml`, the records of these rules with their evidence); a window's frame is a share
of its own wall's thickness.

**In the room panel** a room with an outline reads, for example, "8 walls · width and depth are the outline's box and
scale it". **Walls, doors and windows** sets every wall's thickness at once ("All walls · standard (0.10 m)", or a link back to the standard) and lists every wall, with or without openings: its own thickness, which reads "Standard (0.10 m)" or "Same as all walls (0.30 m)" until set, or offers "Use the all-walls thickness" or "Use the standard". Each door and window is indented under its wall: its name, width and **Remove** on one line, then its place along the wall from the end named by the compass ("From east end", worked out from the wall's direction, or the neighbouring wall's name when the wall runs at an angle), width, height and, for a window, sill, with "Standard height (2.40 m)" or a link back to it. The openings of a wall are listed in order along it, from the end their places are told from; a folded wall reads its openings and its thickness ("Door 1 · 0.30 m"). A link back to a standard always follows its line on the left ("All walls  Use the standard (0.10 m)"). A door or window with a generated id (door-7) is named by its place among the room's openings of its kind, counted in the ids' order, so the numbers close up when one is removed (the only door left reads "Door 1", whatever its id); a new one takes the next number after every id of its kind (shared/room-shape.ts `ShapeOpening.number`). Below a divider, **Add a door or window · On [wall]** with **+ Door** and **+ Window** puts a new one on the chosen wall, in the middle of its longest free stretch, as wide as a new room's; a door also keeps clear of every other door's swing, on its own wall and the others: no two leaves sweep the same floor (the server moves it along by `door_swing_step`, narrows it to the least door, or refuses: "… its leaf would hit Door 1's when both are open. Move or remove an opening, or choose another wall."). The new opening's wall opens on it, it is marked a moment, and a notice says where it went, with **Undo**: "Door 2 added to the west wall, 3.75 m from its south end". A turn reads "75°". Any opening can be removed but the room's only door, whose Remove is disabled with the line "A room needs at least one door". When the room has several doors, the doorway clearance names the nearest ("Nearest door: Door 2 (west wall)"). **The outline's
corners cannot be dragged or typed in the panel yet**: an outline is set with `room.set`, by an agent or on the command
line. An outline editor is not built.

**`room.set`** takes `outline` (or `null` to return to the rectangle), `window: null`, and `wall` in the door and the
window. An outline given alone brings its own width and depth. Changing the width or depth of a room with an outline
scales the outline. It refuses, with the reason: an outline listed clockwise, one that does not span its box, one that
crosses itself, a wall shorter than 0.2 m, an opening that does not fit its wall, a door and a window that overlap on
one wall, and a change that would leave a standing person outside the new outline.

```json
{"id":"room.set","args":{"outline":[[1.5,0],[11.7,0],[13.2,1.5],[13.2,10.2],[10.8,12.2],[2.4,12.2],[0,10.2],[0,1.5]],
  "door":{"wall":0,"offset":3.9,"width":2.4},"window":null}}
```

**Door clearance** (`measure.clearance`, the plan's "to door" and "clear opening" lines, the door-opening screening
criterion) works on any wall: it is computed in the doorway's own frame. A room may have several doors (step 5): each is
measured, the nearest answers, and the screening binds each door's threshold. A door's edges are named by its id: on a
wall that runs east its jambs are `<door>/west-jamb` and `<door>/east-jamb`; on any other wall `<door>/first-jamb` and
`<door>/second-jamb`.

A project file with an outline or with `window: null` cannot be read by an older Synergon, which refuses room fields it
does not know. *Judgment*: acceptable; the same holds for every earlier addition to the scene.

## Edit a component or operator

Click a part in either view to open its controls in the left panel. For overlapping geometry, select the station in the object list and expand **Components** to choose the part by name. The inspector names the station it edits, so the same seat on a second station has its own settings. A fixed part offers **Object placement**.

In 3D, select a movable component and drag it to adjust the joint along its visible direction of travel. Release to commit the movement as one edit. Drag empty space to orbit. Sliders and two-axis pads preview movement as you drag. Release to share one undoable edit. Escape cancels the preview. Click the value beside a slider to type a precise number. Return or leaving the field saves it. Escape cancels an unfinished edit. The room dimensions, object placement, joint adjustments and operator body measurements use the same controls. Component cards display lengths in millimetres and angles in degrees. Joysticks and adjustable screens also have an expandable two-axis pad with keyboard arrow controls. **Reset component** restores the selected part's controls to neutral. Room undo restores each pad gesture or reset in one step.

Click the operator in 3D, the operator tag in Plan, or choose **Operator** in Components. Set the person's body, posture, appearance, gaze or limb targets. **Operating** uses the host's seat and joystick geometry. Eye measurements use this posture.

Drag the left divider to resize the panel or drag it to the edge to collapse; the small tab on the panel's edge, beside its top line, folds it away, and the tab at the drawing's left edge brings it back. With the panel closed, picking a component opens a movable inspector. Shift-click opens another inspector for comparison. Use the header icons to pop out, dock or close a card.

## Focus on one asset

Open **Whole scene**, the last menu on the panel's top line (after the workspace, project and scene menus, all in one font; in a line too short for all their names, the short ones stay whole and the longest are cut), and choose an asset (the cross beside its name goes back to the whole scene), or click the station name above a component's controls. The viewer frames the asset in 3D with its attached operator. Pick and adjust its components as in the full room. These edits apply to the same placed asset. Other viewers keep their own camera and scope.

In the view heading, **Full room** returns to your previous camera and selection. The adjacent asset name switches directly to another asset. **Plan** returns to the full floor plan. A shared view link preserves the focused asset.

**Settings › Credits** names the makers of the people's clothes (CC BY 4.0) and opens the whole list; the homepage names them under its slides. Both come from `assets/manikin/CREDITS.md` when the page is built (`viewer/src/credits-read.ts`), and `viewer/src/credits.test.ts` fails when a source is missing.

Asset labels start hidden. Turn on **Object labels** in the left panel’s **Settings** to show object names and plan feature captions. Dimensions, active measurements and the operator marker remain available when labels are hidden.

## Agent entry point

The homepage links to `/llms.txt`, the guide written for AI agents acting on their user's requests. The same paths work locally and on the public site. Substitute the scene's ID for `{id}`.

| Operation | Interface |
|---|---|
| Find a scene | GET `/api/workspaces`, then GET `/api/workspaces/{workspace}` for its projects and scenes |
| Read the scene revision and objects | GET `/api/scenes/{id}/state` |
| Read revision, live viewers, workspace and project | GET `/api/scenes/{id}/meta` |
| Resolve names or inspect one placement | GET `/api/scenes/{id}/discover?query=monitor` or supply `part` |
| Inspect installed pins or command schemas | GET `/api/catalog` or GET `/api/commands` |
| Run one operation | POST `/api/scenes/{id}/command` with JSON, `X-Synergon: 1`, `id`, `args` and optional `expectedVersion` |
| Read what the screens show and what each viewer reports | GET `/api/scenes/{id}/content` (= `content.list`) |
| Subscribe or reconnect | GET `/api/scenes/{id}/live` for authoritative scene snapshots ([the live channel](workspaces-projects-scenes.md#the-live-channel-and-the-public-limits)) |
| Use MCP | JSON-RPC at `/api/scenes/{id}/mcp`. Every scene has its own address, so the repository names none: `.mcp.json` is empty, and you add the scene you work on ([how](../80-reference/skills-and-agents.md#mcp-in-claude-code)) |
| Create workspaces, projects and scenes | POST `/api/projects/command` ([remote commands](../80-reference/remote-commands.md#create-and-rename)) |
| Use the command line | `bun run rig discover '{"query":"monitor"}' --scene <scene link>` |

## Place or adjust an asset remotely

Start with the homepage's agent guide. An unfiltered scene discovery returns the room dimensions, current revision, the placed parts (`parts`) with their positions and yaws, and the installed release IDs. Narrow discovery with `part` and `query` before editing.

| Intent | Command and arguments |
|---|---|
| Find a seat adjustment on a particular station | `discover {"part":"station-b","query":"seat"}`. A part lists its associated controls. |
| Interpret a joint's direction | `discover {"part":"station-b","query":"J_seat_slide"}`. Read its current `value`, limits, unit by joint type, and `axisRoom` in east/north/up coordinates. The release's authored `frame` describes its forward direction. |
| Move that seat 20 mm from a neutral setting of zero | `pose.set {"part":"station-b","member":"J_seat_slide","value":0.02,"allowAssumed":true}`. Supply the discovery revision as `expectedVersion`. Values are absolute. |
| Place another copy | `parts.add` with the source part's exact `release` (or its edition; one the scene already uses takes the build the scene stands on), a fresh `part` ID, `label`, and `x`, `y`, `yaw`. Without `x` and `y` it goes to a free place near the middle of the room (a wall display to a wall), and the reply says where; `no_free_place` when there is none. A place wholly outside the room is refused (`outside_room`), here and in `parts.move`. A desk with its seat as one part: `workstation.add`. `parts.remove` takes what a part holds and names every person removed. Supply initial joint settings in `pose` when required. |
| Check placement | Scoped `discover` includes `footprintRoom`, the four corners of the release's floor-plan bounding box at the saved placement. Compare it with room boundaries and other objects. `measure.clearance {part}` screens the doorway threshold. |

For a prismatic joint the positive room axis gives its direction of travel. For a revolute joint it is the positive right-hand rotation axis. The room axis includes the placement yaw and current parent-joint rotations. A ball joint's three angles use its own mount frame.

## Ownership and persistence

A release identifies its asset, version and SHA-256 digest of its ordered file inventory. Model geometry, manifest and operator package dependencies belong to the release. Fetch `inventory.json` next to its model URL to inspect file digests. An instance owns its placement and joint overrides. Address a point with an instance and its local member ID. The operator carries an explicit host and host-local targets. Each viewer owns its own camera and selection.

An accepted edit writes the scene and its undo record together in one atomic file write in the project folder. Pass the revision on which an edit is based to detect overlapping changes. The receipt gives the recorded version for targeted undo. Changes to separate placements can proceed independently. A scene's screen content (`content`: which page or app view each screen shows, [live screen content](#live-screen-content)) is kept, undone in one step like the lighting, transferred and compared; a malformed block leaves the scene openable. An undo record of a kind this installation does not know (from a newer release) is kept but never offered for undo. Reconnect reads the current snapshot ([below](#when-the-connection-drops)). An unsupported scene format or unavailable pin identifies what must be supplied. When an asset changes, both installations keep its earlier builds (the public server in its library archive, a local installation in `<data>/library-archive`), so a scene pinned to an earlier build still opens; earlier builds are marked retained and are not offered under **Add object**, and the release picker labels them "earlier build". **Swap release** moves a placed asset to the current build. 

### When the connection drops

An open page keeps its stream with `viewer/src/live-connection.ts` (the tested module of the retired single-station viewer, with its tests). When the stream ends, or the web server answers with an error because the scene server is restarting, the page says *Reconnecting* and tries again after 1 s, then 2, 4, 8, 16 and at most 30 s; at once when the page comes back to the front or the network returns. The stream counts as open with its first `snapshot`, which carries the scene as it is, so an edit made in between shows. Until 2026-12-02 the page used the browser's own retry, which gives up for good on an error answer: every release left the open scene pages on *Reconnecting* until a reload.

- After a release of the server a scene can hold an asset the open page's catalogue does not know: the page then reads the catalogue again.
- A stream that the public server ends at its 512 KB says so with an `end` event; the page comes back at once with `/live?resume=<token>`, once, which frees the old stream's place (*tested* on the bundled public server with the visitor's other five places taken).
- `undoable` in a snapshot event says whether something can be undone; the first event says it for the scene the page opened with. A server that does not send it is asked after each change, as before.

### What an edit and a drag do

One change of the scene is drawn once, and the panel's parts (the object list, the people, the selected thing) stay as they are until something they show changes. Each part names what it shows (`keep` in `viewer/src/room-app.ts`): a value left out there is a control that shows an old value, so `tools/room-edit-path-check.ts` compares the kept panel with one built anew after fifteen kinds of edit and four selections.

| A drag of | What moves meanwhile | What waits for the release |
|---|---|---|
| a joint (slider, pad, or the part in 3D) | the part; with a slider or pad also the person seated there | nothing (the map of how far the body sinks into the seat is kept from step to step and drawn anew whenever the pointer rests for a tenth of a second, and after the release) |
| a placement (X, Y, Turn) | the object and who sits in it | everyone else who looks at it, points at it or rests a hand on it; the cables |
| a body size, the room, the lighting | the whole scene, as before | – |

A drag is drawn like a moving camera: at pixel ratio 1, sharp again 160 ms after the last step, live pages resting meanwhile. A selection, a measurement, the labels, the grid, part colours and the cables keep the shadow maps, as nothing that casts a shadow moved. The picture's pixel ratio follows the screen and the browser's zoom. Numbers: [performance](timeline-and-performance.md#editing-and-dragging-2026-12-02).

## Lighting

A scene has its own artificial lighting, saved with the scene and changed with one command, `lighting.set`, so people, agents and a later simulation all control it the same way and every open viewer follows at once. It is shown in the **lighting view**: the lamp button in the view controls dims the daylight and darkens the background. Editing any lighting control switches the lighting view on.

| Part | Controls (Room envelope › Lighting) | Command fields |
|---|---|---|
| Ceiling lights | On; lights across and along (1–8 each, evenly spaced), or `at`: 1–64 given `[x, y]` positions (then no counts); height (default: just under the ceiling); brightness; spread (narrow downlight to wide, diffuse); colour temperature (2200–8000 K); colour (replaces the temperature) | `ceiling: {on, countX, countY, height, intensity, spread, cct, colour}` |
| Screens | Screens glow and give light; brightness (also how bright they glow) | `screens: {on, intensity}` |
| Asset lamps | On, brightness, colour for every asset's own lamps (a desk's downlights and light strip); per asset in its card under **Lamps** | `lamps: {on, intensity, colour}`, with `part` for one asset |

A design change is an undoable edit. A simulation sends its values with `"live": true`: every viewer follows at once and the value is stored, but it is not an undoable edit and adds no revision, so it never buries a person's own edits (at most 10 a second per scene). For example `{"part":"desk-a","lamps":{"colour":"#ff2a1a"},"live":true}` for an alarm: the lit strip and its light both turn red. A viewer in daylight sees a dot on the lamp button when the lighting changes; small discs mark the ceiling lights in the lighting view. Switching the lighting view, changing the ceiling lights or adding a desk builds no shader and shows at once ([the light table](lighting.md#the-light-table-2026-12-03)). A grid uses at most 12 real light sources: a denser grid shows every fixture but is lit by a coarser grid of the same total brightness. Values are visual (relative brightness), not lux; lights cast no shadows except an asset's own downlights, and of those only the first two of a scene since 2026-12-01 ([F-35](../60-lessons/failures-and-fixes.md#f-35)).

## Live screen content

The screens of the placed assets can show a live web page instead of their built-in picture: the views of a Leitbild scenario, any allowed page such as a YouTube clip, and, on the rigs' curved monitors too, pages that send pictures such as Fieldwork's views ([live screen content](live-screen-content.md)). The scene stores which screen shows what, so Undo, versions and transfer apply and every open viewer follows at once.

| Where | What |
|---|---|
| An object's panel › **Screens** (first and open, under *Placement*, for an asset with offered screens) | *Shows*: *Built-in pictures* (also how content is removed), an app's items, or *Web address…* with *Load*; an item's views go to the asset's screens, largest first, and a note offers *Look* and *Undo*. Then *Restart* and one status line (*Starting…*, *Live on 5 screens*, …) |
| A screen's card (*Screen*) | *Shows* (one screen), *View* (for an app item), one status line with at most one action (*Retry*, *Restart*, *Show*), *Use* (*Done* while in use), and *Spread over all N screens of <asset>* when one view of a larger item shows there |
| The screen itself | the page, laid over the screen; a status plate (*Starting…*, *Not answering*, *This view could not start.*, *The scenario has ended.*, "Select it, then press Show", *Not allowed here*) when it is not showing; double-click to **use** it (operate the page); *Done*, a click outside or Esc to leave |
| Settings | **Live screen content**: off for this browser only; it starts on in a computer's or tablet's browser and off on a phone; a page that closed while showing live screens (a phone out of memory) turns it off ([phones](live-screen-content.md#phones)) |

Agents use `content.list`, `content.show`, `content.move`, `content.clear`, `content.restart` and `content.set` ([remote commands](../80-reference/remote-commands.md#live-screen-content)). Curved screens (the rig's monitors) and panels that face up keep their built-in picture in this release.

<a id="camera-and-workspace-tools"></a>

## Camera and scene tools

**Views** in the lower-right corner of the drawing offers an overview, four elevations and a top view. The **lamp** button beside it switches the lighting view on: the daylight is dimmed so the scene's [lighting](#lighting) shows; it is a picture, not a lux calculation. **Operator’s eye** uses the seated eye and its named look target from the same measurement command as the assessment engine. Drag to turn your head and scroll to zoom. Changing the station pose or placement updates the eye position. Select **Operator’s eye** again to return to orbit. Click the operator in 3D or the operator tag in plan to open the station's operator controls.

At the bottom of the panel a line gives the drawing's mouse help (*Drag to orbit · Scroll to zoom*), whether this viewer is live and the scene's revision. **Shift with the wheel or two fingers** moves the view forward and back
along the floor, where the camera looks, by as much as the picture moved (in the plan, up and down); away from you is forward, as
the wheel zooms in (the owner, 2026-12-07). Not in an eye view, whose wheel widens and narrows the view. The panel footer holds **Copy view link**, **Save picture**, **Trace** and **Settings**. A view link opens this scene with its plan centre and zoom or its 3D camera, selected object and component. Pictures are PNGs of the visible plan or 3D drawing; with live screens in view, Chrome and Edge ask once to share the tab so the picture includes them, and elsewhere they appear as labelled plates ([live screen content](live-screen-content.md#what-you-see-and-do)). Trace lists recorded layout edits newest first. Settings controls object labels, the floor grid, colours and component visibility. **Agent access** gives the scene MCP endpoint.

<a id="game-controller"></a>

**Game controller.** An Xbox controller steers the plan, the 3D view and the operator's eye: in Chrome and Edge on Windows and macOS, in Firefox on Windows and in Safari on macOS, connected by cable or Bluetooth (on a Mac: an Xbox One S or Series controller by Bluetooth, or by cable from macOS 15). Any controller the browser reports in the standard layout works the same way. The browser shows a controller to the page only after one of its buttons is pressed with the page in front; the view then says *Controller connected*. Settings › **Controls and shortcuts** lists the controls, and the controller's Menu button opens that list.

| Control | 3D view | Operator's eye | Floor plan |
|---|---|---|---|
| Left stick | move the view centre over the floor; pressed in, faster | look around | move over the plan |
| Right stick | turn and tilt, as a drag does | look around | move over the plan |
| Right / left trigger | zoom in / out | narrow / widen the view | zoom in / out about the middle |
| D-pad up / down | raise / lower the view centre | – | – |
| LB / RB | previous / next view of **Views** (Overview, Front, Back, Left, Right, Top) | the same, leaving the eye | the same, in 3D |
| Y | fit the room, or the asset shown alone | look straight ahead | fit the plan |
| X | **Operator’s eye** on / off | | |
| B | close a menu | leave the operator's eye | close a menu |
| View button | floor plan / 3D view | | |
| Menu button | show the controls | | |

A short note at the top of the view says what a button did. The view centre stays within the room and 1.5 m about it. The controller does nothing while a dialog asks a question, while a live screen is used, or while a part is dragged; a mouse or touch gesture still works alongside it. While a controller is connected the page reads it once per frame and draws only when a stick, a trigger or the D-pad is off rest; with none connected nothing runs. A controller the browser does not report in the standard layout (Firefox on macOS with some Xbox controllers) is not read: the view says so and suggests Chrome or Edge. Speeds are `RoomOrbit.PAD` and `RoomPlan.PAD` in the source; the check is [C-108](../40-method/checks.md#the-game-controller-2026-12-02).

**Reset all** restores neutral joint settings, component visibility and the camera. Undo restores the affected joint settings. To transfer a layout and saved versions to a colleague, see [Portable room projects](portable-projects.md).


## Assessment and private projects

The **Assessment** tab loads the screening module on demand. Since 2026-12-07 the panel shows Layout only, at the owner's word ("we focus on Layout"): the Layout, Measure and Assessment tabs are hidden, their panels kept, and agents reach measuring and assessment by their commands. Choose a profile, identify the task and scene targets, and open each finding for its source, applicability and measurement. The evaluator uses the same posed scene and exact asset releases as the viewer. See [workstation and doorway screening](../85-standards/workstation-screening.md).

The local [project directory](portable-projects.md) organizes scenes and named versions, and can package their exact asset releases and saved assessments for another installation.
