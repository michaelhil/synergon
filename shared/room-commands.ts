import { operatorFields } from "./room-person.ts";
import { REPORT_PARTS } from "./person-report.ts";
import { assessmentCommands, viewingCommands } from "./assessment-commands.ts";
// HTTP, the agent guide, and MCP derive their argument contracts from this list.
import type { Schema } from "./schema.ts";
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: "object", properties, required, additionalProperties: false,
});
const text: Schema = { type: "string", pattern: "\\S", maxLength: 512 };
const id: Schema = { type: "string", pattern: "^[a-z0-9][a-z0-9_-]{0,79}$" };
const number: Schema = { type: "number" };
const version: Schema = { type: "integer", minimum: 0 };
const nullable = (s: Schema): Schema => ({ anyOf: [s, { type: "null" }] });
const vector: Schema = { type: "array", items: number, minItems: 3, maxItems: 3 };
const value: Schema = { anyOf: [number, vector] };
const ref = object({ instance: text, member: text }, ["instance", "member"]);
const screenRef = object({ instance: text, screen: text }, ["instance", "screen"]);
const opening = object({ offset: number, width: number, wall: { type: "integer", minimum: 0 } }, ["offset", "width"]);
const outline: Schema = { type: "array", items: { type: "array", items: number, minItems: 2, maxItems: 2 }, minItems: 3, maxItems: 32 };
const modes = (names: string[]): Schema => ({ type: "string", enum: names });
// A content block's shape (content.set); its meaning (apps, items, views, addresses, limits) is checked by validateContent.
const word = (maxLength: number): Schema => ({ type: "string", maxLength });
const contentBlock = object({
  sources: { type: "object", additionalProperties: { anyOf: [
    object({ kind: modes(["app"]), app: word(64), item: word(64), label: word(200), run: { anyOf: [object({ key: word(16) }, ["key"]), object({ name: word(32) }, ["name"])] } }, ["kind", "app", "item", "label", "run"]),
    object({ kind: modes(["page"]), url: word(2048), label: word(200) }, ["kind", "url", "label"]),
  ] } },
  shows: { type: "object", additionalProperties: { type: "object", additionalProperties: object({ source: word(64), view: word(64) }, ["source"]) } },
}, ["sources", "shows"]);
const foot = nullable({ anyOf: [object({ mode: modes(["floor"]) }, ["mode"]), object({ mode: modes(["on"]), target: text }, ["mode", "target"])] });
const target: Schema = { anyOf: [text, ref, object({ person: text }, ["person"])] };
const hand = nullable({ anyOf: [object({ mode: modes(["rest", "armrest", "lap"]) }, ["mode"]), object({ mode: modes(["point", "touch", "rest"]), target }, ["mode", "target"])] });
const aims = object({ look: nullable(target), left_hand: hand, right_hand: hand, left_foot: foot, right_foot: foot });
const stand = object({ x: number, y: number, heading: number });
const portEnd = object({ instance: text, port: text }, ["instance", "port"]);
const personId: Schema = { type: "string", pattern: "^[a-z0-9][a-z0-9_-]{0,39}$" };
const tool = (id: string, description: string, inputSchema: Schema, edit = false) => ({ id, description, inputSchema, edit });

export const roomCommands = [
  ...assessmentCommands,
  ...viewingCommands,
  tool("discover", "Find placements and exact releases by name. Narrow with instance and query for the placed footprint in east/north metres, asset frame, controls and joint values, limits and positive axes in room coordinates. Use an exact release pin to add or swap.", object({ query: text, instance: text })),
  tool("state", "Read the authoritative scene, its revision and the retained edits available for undo.", object({})),
  tool("instances.add", "Place one installed release at its floor anchor. Optional instance supplies a stable ID. x and y are metres; yaw is degrees. Without x or y it goes to a free place in the room (a wall display to a wall), and the reply says where; a place wholly outside the room is refused. Joint seeds are SI.", object({ release: text, instance: id, label: text, x: number, y: number, yaw: number, allowAssumed: {type:"boolean"}, pose: { type: "object", additionalProperties: value } }, ["release"]), true),
  tool("instances.move", "Set the selected instance's x (east), y (north) or yaw (degrees counter-clockwise). Omitted values stay as they are; a place wholly outside the room is refused.", object({ instance: text, x: number, y: number, yaw: number }, ["instance"]), true),
  tool("instances.swap", "Replace the pinned release, retaining the instance ID, placement and compatible explicit joint settings.", object({ instance: text, release: text }, ["instance", "release"]), true),
  tool("instances.remove", "Remove an instance. A person seated there must first move or leave.", object({ instance: text }, ["instance"]), true),
  tool("pose.set", "Set a single instance joint in metres or radians. A ball joint takes [roll,pitch,yaw]; null clears the explicit value. Set allowAssumed to adjust a modeled joint whose range is assumed.", object({ instance: text, member: text, value: nullable(value), allowAssumed:{type:"boolean"} }, ["instance", "member", "value"]), true),
  tool("pose.apply", "Apply several joint settings on one placement as one undoable edit. Values are metres or radians, or null to restore neutral.", object({ instance: text, values: {type:"object",additionalProperties:nullable(value)}, allowAssumed:{type:"boolean"} }, ["instance","values"]), true),
  tool("person.options", "Read body controls, units, ranges, styles, presets and postures for a person (person), for a seat (seat: a station, or a task chair, whose one posture is seated), or for a new standing person (neither).", object({ person: text, seat: text, sex: operatorFields.sex, style: operatorFields.style })),
  tool("person.add", "Add a person: seated at a station or in a task chair (seat: its instance) or standing on the floor (stand: {x, y} metres east and north, heading degrees, 0 = facing east, 90 = north). Optional person gives a stable id, label a name; body, look and aims as for person.set.", object({ person: personId, label: text, seat: text, stand, ...operatorFields, aims }), true),
  tool("person.set", "Configure or move one person (person: its id from scene.people). seat moves it to a station or a task chair; stand stands it on the floor or moves it (x, y, heading; omitted values stay). At a station the posture is operating or a library posture and the targets are member ids of that station. In a task chair the posture is seated, the feet stay on the floor, look is {instance, member} or {person}, and each hand is {mode: armrest}, {mode: lap}, {mode: rest | point | touch, target: {instance, member}}, or null for the default (on the keyboard of the desk the chair stands at when within reach, else on the armrest). A standing person aims with look and left_hand/right_hand {mode: point, target: {instance, member} or {person}}. Omitted aims are kept; null clears one.", object({ person: text, label: text, seat: text, stand, ...operatorFields, aims }, ["person"]), true),
  tool("person.remove", "Remove one person from the scene.", object({ person: text }, ["person"]), true),
  tool("person.report", "Read what people see, reach and have room for, from the same solve the page draws, each figure with what it is measured from. At a station: the eye, both screens (distance, angles, gaze cone), the reach to each grip as a share of the arm's length, thighs to the joystick bases and levers, knee crease to the seat's front edge, hips to the armrest pods, head to the nearest part, feet to the pedals. In a task chair: the eye above the floor, where each hand rests and its share of the arm's length, knee crease to the seat's front edge, legs, hips and forearms to the desk and the armrest pads, feet to the floor. Standing: the eye above the floor, head and chest turn, a pointing arm. The reply has each person's text (every figure in words), not_applicable with the reason for what nothing computes there, notes, and measured_from. numbers: true adds every number with its unit and its own source (about 5 KB a seated person). person: one id or a list; omitted, everyone in the scene. what: one part only.", object({
    person: { anyOf: [text, { type: "array", items: text, minItems: 1, maxItems: 24 }] }, what: modes([...REPORT_PARTS, "all"]), numbers: { type: "boolean" } })),
  tool("person.measure", "Measure a person's eyes (at a station: the operating solve; in a task chair: the chair's seated solve; standing: the standing solve) to an instance-qualified target in metres. person may be omitted when the scene has one person.", object({ person: text, to: ref }, ["to"])),
  tool("measure.distance", "Measure 3D distance between two posed instance members. Use member 'floor' for either placement anchor.", object({ from: ref, to: ref }, ["from", "to"])),
  tool("measure.clearance", "Measure floor-plan distance from the doorway threshold to this instance's footprint, and the longest unobstructed opening along that threshold across all instances.", object({ instance: text }, ["instance"])),
  tool("lighting.set", "Set the scene's artificial lighting; omitted fields stay. ceiling: a grid of countX × countY ceiling lights (1–8 each) at height metres (null: under the ceiling), intensity 0–3, spread 0 (narrow downlight) to 1 (wide, diffuse), cct colour temperature 2200–8000 K, colour \"#rrggbb\" or null for the colour temperature. screens: their light and glow, on and intensity 0–3. lamps: the assets' own lamps (on, intensity, colour); with instance, only that asset's lamps (null clears its own setting). Viewers show it in their lighting view; values are visual, not lux. live: true for values driven by a simulation: every viewer follows at once, but the change is not an undoable edit and adds no revision (at most 10 a second per scene); omit it for design changes.", object({
    ceiling: object({ on: { type: "boolean" }, countX: { type: "integer" }, countY: { type: "integer" }, height: nullable(number), intensity: number, spread: number, cct: number, colour: nullable({ type: "string", pattern: "^#[0-9a-fA-F]{6}$" }) }),
    screens: object({ on: { type: "boolean" }, intensity: number }),
    lamps: object({ on: nullable({ type: "boolean" }), intensity: nullable(number), colour: nullable({ type: "string", pattern: "^#[0-9a-fA-F]{6}$" }) }),
    instance: text,
    live: { type: "boolean" },
  }), true),
  tool("content.list", "Read live screen content: the installation's apps with their items and views, the allowed sites, the scene's sources with their run ids, every screen of the scene's assets (or of one instance) with size, flat, facing, whether it is offered, what it shows, and what each open viewer reports (seen), plus shows waiting for a removed asset or screen.", object({ instance: text })),
  tool("content.show", "Show one of item (an app item, with app if its id is not unique), url (a web page) or source (one already in the scene) on an instance's flat screens as one undoable edit: with screen (and view for an item) on that screen; without, an item's views go to the largest screens first, then the operator's left to right, and a page to the largest screen; the reply lists assigned, skipped (with why) and unplaced views.", object({ instance: text, screen: text, item: id, app: id, url: { type: "string", maxLength: 2048 },
    source: id, view: { type: "string", pattern: "^[A-Za-z0-9._:-]{1,64}$" } }, ["instance"]), true),
  tool("content.move", "Swap what two screens show, or move a show to a screen that shows nothing, as one undoable edit.", object({ from: screenRef, to: screenRef }, ["from", "to"]), true),
  tool("content.clear", "Give screens back their built-in picture: all of an instance's (also one no longer in the scene), one screen, or every screen showing a source; sources no screen uses any more are removed.", object({ instance: text, screen: text, source: id }), true),
  tool("content.restart", "Start a fresh run of an app source (a new key, so a new run name); undo rejoins the earlier run.", object({ source: id }, ["source"]), true),
  tool("content.set", "Replace the scene's whole content block {sources, shows} in one undoable edit, for example to copy a setup from another scene's state; expectedVersion is required.", object({ content: contentBlock }, ["content"]), true),
  tool("simulation.start", "Run one item (a scenario) of an app on the scene's screens as one undoable edit: a fresh run, or with join (a run's 26-character code, from content.list's name of another scene's source or from the app's list of runs) that run, joined with its own item. It replaces the app's earlier run in this scene: a screen that showed one of the app's views keeps that view if the item has it, else takes the layout's view for that screen, else the item's remaining views are distributed; screens beyond the item's views keep their built-in pictures; web pages and other apps' views stay. The reply lists source, run, name (the run's code, for joining from elsewhere), assigned and cleared screens.", object({ app: id, item: id, join: { type: "string", pattern: "^[a-z2-7]{26}$" } }, ["app", "item"]), true),
  tool("simulation.stop", "Stop showing an app's run in this scene (without app: every app's): its screens get their built-in pictures back, as one undoable edit. The run itself lives on in the app until the app removes it.", object({ app: id }), true),
  tool("layer.list", "Read an information layer (layer: \"cabling\", the default): the cabling equipment you can place (instances.add, hidden in viewers until the layer is on) with its ports, the cable types (system, installed or cord, outer diameter, longest length), the raised floor, every port of the placed assets (where it is, its class system.connector, direction, wiring, load or rating, the cables on it), the paths (trays, trunking) with how full each is, every cable as a schedule row (from, to, type, route, length: run, drops, slack, total, a cord's order length), problems (too_long, over_fill, overload, unrouted, wrong_path, dangling) with hints, and totals. With instance, only that asset's ports, cables and problems.", object({ layer: id, instance: text })),
  tool("layer.connect", "Add cables as one undoable edit. from and to are an asset (id or name) or {instance, port} (a port's D_ id, D_id#n for one of several sockets, or its label). With ports on both ends: that one cable (cable: a type from layer.list, default by the ports; via: path ids in order). With an asset alone: every unconnected port of it, each to the nearest compatible free port of the cabling equipment (only on to, if given): a device's ports get cords to floor boxes and the rack; a floor box's feed and its outlets in use get installed cables to the board and the rack. Cable ids (W001…) are made by the server. The reply lists connected (schedule rows), skipped (with why) and their problems.", object({ layer: id, from: { anyOf: [text, object({ instance: text, port: text }, ["instance"])] }, to: { anyOf: [text, object({ instance: text, port: text }, ["instance"])] },
    cable: id, via: { type: "array", items: { type: "string", maxLength: 32 }, maxItems: 8 } }, ["from"]), true),
  tool("layer.set", "Change an information layer's block (layer: \"cabling\", the default) as one undoable edit: floor {void} (the raised floor's void depth in metres; null removes it); paths {id: {kind, points: [[x, y, z], …] room metres (z below 0 lies in the raised floor), section: [width, height] metres, carries: systems such as [\"power\"] or [\"data\", \"video\"], label?} or null}; links {W001: {from: {instance, port}, to: {instance, port}, cable, via?: [path ids]} or null}. Omitted entries stay. Use it to add or move trays, change a cable's type or route, or remove cables.", object({ layer: id,
    floor: nullable(object({ void: number }, ["void"])),
    paths: { type: "object", additionalProperties: nullable(object({ kind: id, points: { type: "array", items: vector, minItems: 2, maxItems: 64 },
      section: { type: "array", items: number, minItems: 2, maxItems: 2 }, carries: { type: "array", items: id, minItems: 1, maxItems: 8 }, label: text }, ["kind", "points", "section", "carries"])) },
    links: { type: "object", additionalProperties: nullable(object({ from: portEnd, to: portEnd, cable: id,
      via: { type: "array", items: { type: "string", maxLength: 32 }, maxItems: 8 } }, ["from", "to", "cable"])) } }), true),
  tool("design.list", "Read design mode's checklist of which design decisions are taken: every object of the scene (each placed asset by id, and \"room\" for the room's shape, height, walls, door, window and raised floor) with its property groups (Position, Size, Model, Settings, Screen sizes, Resolution), each property's current value and state (open; confirmed, with the value confirmed and the date; delegated, with owner, note and date). A confirmation whose value is different now counts as open and gives was. Also each object's look (confirmed, partly, open, delegated, delegated-partly) and counts. With instance: that object only.", object({ instance: text })),
  tool("design.set", "Confirm, delegate or reopen design decisions of one object as one undoable edit. object: an asset (id or name) or \"room\". properties: keys from design.list, \"group\" for a whole group or \"group/property\" (absent: every property of the object). to: \"confirmed\" stores each property's current value; \"delegated\" needs owner (a name or role) and takes note, and leaves confirmed properties confirmed; \"open\" removes confirmation and delegation.", object({ object: text,
    properties: { type: "array", items: { type: "string", pattern: "\\S", maxLength: 160 }, maxItems: 200 }, to: modes(["confirmed", "delegated", "open"]),
    owner: { type: "string", pattern: "\\S", maxLength: 80 }, note: { type: "string", maxLength: 600 } }, ["object", "to"]), true),
  tool("room.set","Set the room in metres; omitted values stay. A rectangle is width × depth × height with the door on its south wall and the window on its north wall, their offsets measured east from the west corner. outline gives the room any shape: its corners [x, y] (x east, y north) counter-clockwise, spanning x from 0 to width and y from 0 to depth (width and depth follow the outline if omitted; changing width or depth later scales it; null returns to the rectangle). The outline's walls are numbered from 0 in its order (wall k runs from corner k to corner k + 1); a door or window with wall sits on that wall, its offset measured along it from the wall's first corner. window null: a room without a window.", object({ width: number, depth: number, height: number, door: opening, window: nullable(opening), outline: nullable(outline) }), true),
  tool("scene.reset", "Reset the explicit joint settings on one placement or the whole room to their release neutrals. Placement and occupants are preserved. One undo restores all affected settings.", object({instance:text}), true),
  tool("history.list", "Read recent room edits and recorded version numbers, newest first.", object({})),
  tool("undo", "Undo a retained edit by its recorded version, or the latest applicable edit. Disjoint later edits survive.", object({ version }), true),
];

export function roomToolList() {
  return roomCommands.map(({ id, description, inputSchema, edit }) => {
    if (!("type" in inputSchema) || inputSchema.type !== "object") throw new Error("Room tools require object arguments");
    return { name: id.replaceAll(".", "_"), description,
      inputSchema: edit ? { ...inputSchema, properties: { ...inputSchema.properties, expectedVersion: { ...version, description: "Scene version these arguments were based on; detects overlapping changes." } } } : inputSchema };
  });
}
