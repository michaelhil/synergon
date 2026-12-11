// The words for a scene's parts (scene-words.ts): one rule for every kind and every room, shown on made-up releases and a
// made-up room that no template holds.
import { describe, expect, test } from "bun:test";
import { kindName, sceneWords } from "./scene-words.ts";
import { roomShape } from "./room-shape.ts";
import type { RoomPart } from "./scene.ts";

describe("kindName: what a part is called by its release's kind", () => {
  test("a station, desk or display by its kind's word; equipment and furniture by their own label", () => {
    expect(["station", "desk", "display"].map(kind => kindName({ kind, label: "Anything" }))).toEqual(["Station", "Desk", "Display"]);
    expect(kindName({ kind: "furniture", label: "Drafting stool" })).toBe("Drafting stool");
    expect(kindName({ kind: "equipment", label: "Floor box" })).toBe("Floor box");
  });
});

describe("sceneWords: a server's message in a page's words", () => {
  // a hexagonal room, a door on its third wall, two parts with labels of their own
  const room: RoomPart = { kind: "room", width: 9, depth: 7, height: 3, outline: [[0, 0], [6, 0], [9, 3], [9, 7], [3, 7], [0, 4]], parts: {
    "wall-0": { kind: "wall" }, "wall-1": { kind: "wall" }, "wall-2": { kind: "wall", parts: { "door-7": { kind: "door", at: { pos: [1, 0, 0] }, width: 1 } } },
    "wall-3": { kind: "wall" }, "wall-4": { kind: "wall" }, "wall-5": { kind: "wall" } } };
  const shape = roomShape(room);
  const scene = { walls: shape.walls, openings: shape.openings, tree: { parts: new Map<string, { part: unknown }>([
    ["stool-9", { part: { label: "Drafting stool, Bench" } }], ["bench-desk", { part: { label: "Desk, Bench" } }]]) } } as unknown as Parameters<typeof sceneWords>[1];
  test("ids as the page names them, and no instruction for an agent", () => {
    expect(sceneWords("stool-9 is no longer at bench-desk, so Kim no longer sits at it. Move bench-ws to move the desk and its seat together.", scene))
      .toBe("Drafting stool, Bench is no longer at Desk, Bench, so Kim no longer sits at it.");
    expect(sceneWords("No room for another door on the east wall: it needs 1.40 m of free wall. Move or remove an opening, choose another wall, or give an offset and width.", scene))
      .toBe("No room for another door on the east wall: it needs 1.40 m of free wall. Move or remove an opening, choose another wall.");
    // the room's only door, door-7, is its first: opening numbers close up (second design look L3)
    expect(sceneWords("wall-1 is too short for door-7.", scene)).toBe("South-east wall is too short for Door 1.");
    // an id the scene does not hold stays as it is
    expect(sceneWords("left-over-1 is gone.", scene)).toBe("Left-over-1 is gone.");
  });
});
