// Design mode's names, apart from shared/room-design.ts so that the viewer's main bundle can name the layer and the room
// without carrying the derivation of properties (loaded only when design mode is switched on).
import { roomOutline } from "./room-shape.ts";
export const DESIGN = "design";
/** The object id of the room (its outline, walls, openings, height and raised floor). */
export const ROOM_OBJECT = "room";
type Room = Parameters<typeof roomOutline>[0];
/** Where the views put the room's own status badge (plan coordinates, metres): inside its north-west corner (the outline's
 *  corner farthest up and to the left), 0.7 m in toward the middle, clear of the walls' displays and of the door's swing. */
export function roomMarkAt(room: Room): [number, number] {
  const outline = roomOutline(room), corner = outline.reduce((a, b) => b[1] - b[0] > a[1] - a[0] ? b : a);
  const mid = outline.reduce((a, b) => [a[0] + b[0] / outline.length, a[1] + b[1] / outline.length] as [number, number], [0, 0] as [number, number]);
  const dx = mid[0] - corner[0], dy = mid[1] - corner[1], len = Math.hypot(dx, dy) || 1, inset = Math.min(0.7, len / 2);
  return [corner[0] + dx / len * inset, corner[1] + dy / len * inset];
}
