// Words for the parts of a scene, shared by the page and the server: what a new part of a release is called, and a
// server's message told in a person's words. One rule each, for every release of every kind in every room; nothing here
// knows a particular scene.
import { openingLabel, wallWords } from "./room-shape.ts";
import type { SceneView } from "./scene-view.ts";

/** What a part of a release is called by its kind, as a new part is named ("Desk 2", "Desk, Workstation 1"): a station,
 *  desk or display by its kind's word; equipment and furniture, whose kind says little ("Furniture"), by the release's own
 *  label ("Task chair"). */
export const kindName = (r: { kind: string; label: string }) =>
  r.kind === "station" ? "Station" : r.kind === "desk" ? "Desk" : r.kind === "display" ? "Display" : r.label;

/** A label's first letter small in running text ("and task chair"), unless the label starts with a capitalised word
 *  ("LED …"). */
export const inText = (label: string) => /^\p{Lu}\p{Ll}/u.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;

/** A server's refusal or warning in the words of a page: no instruction meant for an agent ("Use discover …", "Move
 *  workstation-b to move …", "or give an offset and width"), and every id it names (wall-4, door-2, a part's id) as the
 *  page names that thing: a wall by its side of the room, an opening by its label, a part by its own label; the first
 *  letter a capital. */
export function sceneWords(text: string, scene: Pick<SceneView, "walls" | "openings" | "tree">): string {
  const plain = text.replace(/\s*Use discover\b[^.]*(\.|$)/gi, "").replace(/\s*\(?see the command's argument schema\)?\.?/gi, "")
    .replace(/\s*Move [a-z][a-z0-9]*(?:-[a-z0-9]+)+ to move [^.]*\./g, "").replace(/,? or give an offset and width(?=\.)/g, "").trim();
  const named = plain.replace(/\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+\b/g, id => {
    const wall = scene.walls.find(w => w.id === id); if (wall) return wallWords(wall, scene.walls);
    const opening = scene.openings.find(o => o.id === id); if (opening) return openingLabel(opening);
    return (scene.tree.parts.get(id)?.part as { label?: string } | undefined)?.label ?? id;
  });
  return named.replace(/^\p{Ll}/u, c => c.toUpperCase());
}
