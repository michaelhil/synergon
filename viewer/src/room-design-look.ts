// Design mode in the room view (loaded when the Design switch is first pressed): how each object looks by how many of its
// design decisions are taken (shared/room-design.ts), and the four materials it is drawn with.
//
// All confirmed: the object's own materials. Otherwise one of four materials shared by every mesh in the view: open (white),
// partly (white with grey stripes), delegated (amber) and delegated-partly (amber with white stripes). The four are one
// program: a MeshStandardMaterial whose base colour is mixed with a stripe colour by world position, with a fixed program key;
// a solid look has a stripe colour equal to its base. Colours: the --dm-* custom properties (room-view.css); the stripes'
// period: runtime-lighting.toml [design].
import * as THREE from "three";
import { designCounts, designLook, designObjects, designOf, type DesignLook } from "../../shared/room-design.ts";
import type { RoomRelease, RoomScene } from "../../shared/room.ts";
import type { DesignShown } from "./room-plan-renderer.ts";
import { LIGHTING } from "./room-lighting-params.ts";

/** The material of each look but confirmed (drawn with the object's own). */
export type DesignMaterials = Record<Exclude<DesignLook, "confirmed">, THREE.Material>;
const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

let made: DesignMaterials | undefined;
/** The four materials (made once a page; kept: the room's rebuilds and a placement's end never dispose them). */
export function designMaterials(): DesignMaterials {
  if (made) return made;
  const period = { value: LIGHTING.design.stripe_period };
  const one = (look: DesignLook, base: string, stripe: string) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(base), roughness: .9, metalness: 0 });
    const colour = { value: new THREE.Color().setStyle(stripe) };
    m.name = "design-" + look; m.userData.kept = true;
    m.onBeforeCompile = shader => {
      shader.uniforms.dmStripe = colour; shader.uniforms.dmPeriod = period;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvDmWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vDmWorld;\nuniform vec3 dmStripe;\nuniform float dmPeriod;")
        // stripes along the room's diagonal, their edges smoothed over a pixel: far away (a wall seen across the room) they blend
        // into an even tone instead of shimmering
        .replace("#include <color_fragment>", "#include <color_fragment>\nfloat dmS = (vDmWorld.x + vDmWorld.y + vDmWorld.z) / dmPeriod, dmW = min(fwidth(dmS), 0.5);\ndiffuseColor.rgb = mix(diffuseColor.rgb, dmStripe, smoothstep(0.5 - dmW, 0.5 + dmW, abs(fract(dmS) - 0.5) * 2.0));");
    };
    m.customProgramCacheKey = () => "design-look";
    return m;
  };
  const open = css("--dm-open", "#f7f7f4"), grey = css("--dm-stripe", "#bfc5cc"), amber = css("--dm-delegated", "#f3bd4f");
  return made = { open: one("open", open, open), partly: one("partly", open, grey), delegated: one("delegated", amber, amber), "delegated-partly": one("delegated-partly", amber, open) };
}

let outline: number | undefined;
/** The outline colour (a line colour of the 3D view). */
const outlineColour = () => outline ??= new THREE.Color().setStyle(css("--dm-outline", "#2563eb")).getHex();

let last: { from: unknown[]; looks: Map<string, DesignLook> } | undefined;
/** Each object's look (instances by id, and the room), worked out again only when what it depends on is another (a simulation's
 *  lighting, a selection or a measurement keep it; a drag's step makes it anew, which is a few dozen numbers formatted). */
function designLooks(scene: RoomScene, releases: readonly RoomRelease[]) {
  const from = [scene.instances, scene.room, scene.layers, releases];
  if (last && from.every((x, i) => x === last!.from[i])) return last.looks;
  const stored = designOf(scene);
  last = { from, looks: new Map(designObjects(scene, releases).map(o => [o.id, designLook(designCounts(stored[o.id], o.groups))])) };
  return last.looks;
}

/** What the views draw: each object's look, and the objects outlined (those whose look is one of `rows`). */
export function designShown(scene: RoomScene, releases: readonly RoomRelease[], rows: ReadonlySet<DesignLook>): DesignShown {
  const looks = designLooks(scene, releases);
  return { looks, outlined: new Set([...looks].filter(([, look]) => rows.has(look)).map(([id]) => id)), outline: outlineColour() };
}
