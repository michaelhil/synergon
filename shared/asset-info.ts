// An asset as the server reads it: its description file, its node tree (from the GLB) and, for a station, the people it can seat.
import type { Manifest, ManifestJoint } from "./manifest.ts";
import { nodesFromGlb, type KNode } from "./kinematics.ts";
import type { People } from "./person-model.ts";
import { jointName, partName } from "./words.ts";

export interface AssetInfo {
  name: string; sha256: string; releaseDigest?: string; manifest: Manifest; nodes: KNode[]; joints: Map<string, ManifestJoint>;
  /** the person's packages (shared/person-model.ts), when the release has them */
  people?: People | null;
}
export function assetFromFiles(manifest: Manifest, glb: Uint8Array): AssetInfo {
  return { name: manifest.asset, sha256: manifest.glb.sha256, manifest, nodes: nodesFromGlb(glb), joints: new Map(manifest.joints.map((j) => [j.id, j])) };
}
/** The plain-language name of a joint, part or datum ("Monitor: height", "Monitor", or the datum's label; shared/words.ts). */
export function labelOf(asset: AssetInfo, id: string): string {
  const j = asset.joints.get(id);
  if (j) return jointName(j);
  const c = [...asset.manifest.components, ...asset.manifest.surfaces].find((x) => x.id === id);
  if (c) return partName(c).full;
  return asset.manifest.datums.find((x) => x.id === id)?.label ?? id;
}
