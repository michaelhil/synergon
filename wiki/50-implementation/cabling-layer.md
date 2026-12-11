---
title: Cabling layer
tldr: The first information layer. Assets carry ports, cabling equipment is ordinary assets shown only while the layer is on, a scene stores its raised floor, trays and connections, and routes, lengths, fill and problems are worked out; agents use layer.list, layer.connect and layer.set.
status: living
updated: 2026-12-11
tags: [implementation, layers, cabling, agents, viewer, assets]
---

# Cabling layer

## TL;DR

- **An information layer** is data of a scene that viewers draw only while it is switched on (the *Cabling* button beside
  the lighting button; a link with `#layers=cabling`). Cabling is the first: power, data and video.
- **Ports are part of the products.** A port is a `D_` datum of an asset with a `port` table: its class
  (`power.c14`, `data.rj45`, `video.hdmi`: system and connector), direction, which cables it takes, a load or rating.
  They come with the release, so the public site and transferred projects have them.
- **Distribution equipment are ordinary assets** with `layer = "cabling"` in their spec: `floor-box`,
  `distribution-board`, `equipment-rack`. Placed, moved and removed like any asset; hidden while the layer is off (they
  still count for clearances).
- **A scene stores little** (in its scene of parts): the room's `raised_floor {void}`, the trays as parts `T1: {kind: "tray",
  way, points, section, carries, label?}` and the connections `W001: {a: {part, port}, b: {part, port}, carrier, via?}`. Routes,
  lengths, how full each tray is, the load on each circuit and the problems are worked out each time, so moving a desk
  re-measures every cable without a cabling edit.
- **Agents first:** `layer.list` gives the whole picture in one call; `layer.connect` plans an asset's cables (or one
  cable); `layer.set` changes trays, connections and the raised floor. One undo chain.
- **Both furnished rooms are cabled** by the same planner, each with one deliberate problem that an agent fixes with
  HDBaseT. The small room (the demo until 2026-12-01): 24 cables, two trays under a 0.3 m raised floor, an HDMI cord too
  long for the freestanding display (`W011`). The control-room demo (live since 2026-12-01): 37 cables, six
  trays, an HDMI cord too long for the supervisor desk's display (`W016`)
  ([the control-room demo](control-room-demo.md#the-cabling-and-its-one-deliberate-problem)).

Decision: [D-63](../20-decisions/decision-log.md#d-63). Commands: [remote commands](../80-reference/remote-commands.md#cabling-layer).
The plan, its research and its review are in the working notes of the feature, not published.

## The data model

Three kinds of thing, chosen so that further layers (piping, air, data flows, access routes) fit the same shape:

| Thing | Where it lives | Fields |
|---|---|---|
| **Port** (a connection point) | the asset's spec, as a `D_` datum: `port = {class, dir, wiring?, count?, load?, rating?}` | `class` `<system>.<connector>`, an open vocabulary; `dir` `in`, `out`, `both` (IFC's sink, source, source-and-sink); `wiring` `cord` (equipment cords), `fixed` (installed cable) or `both` (one of each: an outlet or patch-panel port); `count` identical sockets, addressed `D_id#n`; `load` (W) and `rating` (A) are parameter keys with class and evidence |
| **Tray** (a cable way: tray, trunking, duct) | a part of the scene at its top level, `kind: "tray"`, written only by `layer.set` | `way` (tray, trunking, duct, …), `points` (room metres; z below 0 lies in the raised floor), `section` [width, height], `carries` (the systems it takes), `label` |
| **Connection** (a cable) | the scene's `connections`, id `W001` … | `a` the source and `b` the consumer (`{part, port}`), `carrier` (a cable type), `via` (tray ids, optional) |

Ports are sparse: an asset that needs none has none, and a new property is one more optional field of the port table.
The IFC equivalents are `IfcDistributionPort`, `IfcCableCarrierSegment`, `IfcCableSegment` with `IfcRelConnectsPorts`,
and a layer is an `IfcDistributionSystem`; cable ids follow the `-W` class of IEC 81346 (we call the scheme "81346-style",
not compliant). Physical cables stop at termination points: a fixed cable runs from a board's breaker way to a floor box's
feed, a cord from the floor box's socket to the device; a data channel is rack patch port → installed cable → floor-box
outlet → cord.

**Ports on the assets (2026-11-30):** freestanding and wall displays (power 120 W and 200 W, HDMI in), the operator desk
(power 400 W: its five displays, three KVM receivers, lift and lamps; three network ports for the receivers), the rig
(power 450 W: computer, curved monitor, touchscreen; one network port), the floor box (feed, four sockets, four data
outlets), the distribution board (twelve 16 A ways, a supply), the equipment rack (24 patch ports, four video outputs of a
wall controller, a 600 W power inlet). Loads and ratings are typical values, class *assumed*. The assets' geometry did not
change; adding the port datums gave them new builds, and the earlier builds stay in the library archive (a scene pinned to
one opens as before, without ports; `parts.swap` takes the new one).

**Since 2026-12-01**: the video wall (power 2200 W, HDMI in) and the supervisor desk (power
320 W, one network port, HDMI in) carry ports too, their loads *assumed*; the task chair has none.

## What is worked out

`resolveCabling` in `shared/room-cabling.ts` (pure; the server runs it, viewers draw its result):

- **Installed cable:** from the port straight down to the level of a path that carries its system (the `via` paths in
  order, else the one giving the shortest route), onto it, along it, off it and up to the other port. No such path: a
  direct run in the raised floor, flagged `unrouted`.
- **Cord:** directly between its ends. Under a raised floor it drops through the floor box or a grommet at each end, runs
  across in the void and comes up under the device, so no cord lies across the room or the furniture; without a raised
  floor it runs along the floor.
- **Length** = run × 1.05 for bends + drops + slack (data: 3 m at the rack and 0.3 m at the outlet; power 0.3 m per end; a
  cord 0.3 m). A cord's order length is the next stock length (0.5 … 20 m).
- **Fill** of a path = the installed cables' cross-sections (π·OD²/4) ÷ width × height, against 40 %.
- **Load** below a breaker way: every device fed through it (through floor boxes), against 80 % of its rating at 230 V.
- **Problems:** `too_long` (over the cable type's reach: Cat 6A link 90 m, HDMI cord 5 m, DisplayPort cord 3 m, HDBaseT
  40 m; video cords get the extender hint), `over_fill`, `overload`, `unrouted`, `wrong_path` (via a path that does not
  carry the system), `dangling` (waits for a removed asset; Undo brings it back), `malformed`.

All numbers (outer diameters, reaches, slack, fill limit, voltage, the two furnished rooms' layouts under `[demo.cabling]`
and `[small_room.cabling]`) are records with class and evidence
in `assets/manikin/params/runtime-cabling.toml`; the cable types' names and whether they are installed or cords are words
in the code. Voltage drop was left out: in a room this size it stays far under the 5 % limit.

**Planning** (`layer.connect` with an asset): each unconnected port of a device gets a cord to the nearest compatible
free port of the cabling equipment (a floor box socket or outlet, the rack's video outputs); each floor box's feed, and
its outlets in use, get installed cables to equipment of another kind (the board, the rack). Ties go by id; nothing is
random.

## In the viewer

The *Cabling* button (a plug) sits beside the lighting button; it is per browser, not a scene edit, and `#layers=cabling` (or the
view link) opens a scene with it on. While it is off the equipment is not drawn and cannot be picked. While on, the viewer
asks the server for `layer.list` at each scene version and draws:

- **Plan:** the trays as bands with how full they are, the cables coloured by system and, as a second cue, by line style
  (power solid, data dashed, video dotted), with a small legend.
- **3D:** thin unlit tubes per system (no shadows) and translucent trays. While the layer is on, the floor is see-through:
  it is drawn first and keeps no depth, so what lies under it shows through it (the cables there in a paler colour), while
  the rigs, the furniture and the people still cover the cables behind and beneath them, as in the room. Cables of different systems in one tray are drawn a few
  millimetres apart so each shows; cords on the floor are lifted by their radius. The shaders are built in the background
  once the scene has its full look, so the first switch does not wait; when a link opens with the layer it comes with the full look,
  in the fade of [the first look](lighting.md#the-first-look-2026-12-03), through whose floor the cables did not read.

Colours are colour-blind safe (Okabe–Ito). Adding cabling equipment turns the layer on. A saved picture does not yet
include the legend. The ceiling lights' fixtures are not drawn (since 2026-11-30); their light is.

## Agents

| Command | What |
|---|---|
| `layer.list {layer?, part?}` | equipment to place, cable types (`carrier`), the raised floor, ports (their part, where, used, free), trays with fill, connections as schedule rows (`a`, `b`, `carrier`) with routes and lengths, problems with hints, totals per carrier |
| `layer.connect {from, to?, carrier?, via?}` | plan an asset's unconnected ports, or one connection between named ports (`{part, port}`); ids made by the server |
| `layer.set {raised_floor?, trays?, connections?}` | change the raised floor, trays and connections (an entry by id; null removes) as one undoable edit |

`parts.remove` and `parts.swap` list cables that now wait (`layer.cabling.waiting`). The agent guide (`/llms.txt`),
the scene MCP server's instructions and the operating Skill (v5) describe the workflow, and a test keeps every scene
command named in the guide and the Skill. Example, on the small room (template `small`, the demo until 2026-12-01):
`layer.list` → 24 cables, data tray 2 % and power tray 4 %
full, one problem (W011, an HDMI cord of 9.1 m); `layer.set` with W011 as `video-hdbaset` → routed in the data tray,
13.6 m, no problems. On the control-room demo: `layer.list` → 37 cables, six trays 0.4 % to 5.8 % full, one problem
(W016, an HDMI cord of 8.5 m to the supervisor desk); `layer.set` with W016 as `video-hdbaset` and `via: ["T1"]` →
routed in T1, 12.7 m, no problems, as the agent guide says; without `via` it runs straight under the raised floor, 11.0 m
(*tested* on the branch, 2026-12-11; the earlier "11.0 m in a data tray" mixed the two).

## Checks

- `shared/room-cabling.test.ts`: reading and strict checking, port names, routes and lengths, cords, fill, too long,
  unrouted, wrong path, dangling, overload, planning.
- `server/room-cabling.test.ts`: the small room's cabling, every command with undo and refusals, waiting cables, moving an asset,
  a malformed stored block, transfer, the MCP tools.
- `server/control-room.test.ts`: the control-room demo's cabling: a spine and two branches of trays, every device fed, every
  installed cable told its trays, the wall display's video over HDBaseT along T1 and T3.
- `generator/ports.test.ts` and `server/room-library.test.ts`: the spec's port table, the releases' ports, kinds and layers.
- `server/agent-docs-drift.test.ts`: every scene command in the guide and the Skill.
- The new assets' own checks run in `bun run check` (about 3 s each).

## Not yet

A cable card in the viewer, the change dot on the button, a scene-level port override, voltage drop, power/data
separation as a geometric check (the demo keeps the two trays 300 mm apart), redundant A/B feeds, IFC export, routing over
several paths without naming them, and further layers.
