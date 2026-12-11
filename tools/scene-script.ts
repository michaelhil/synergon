// Scene scripts: a TOML file of command steps run, in order, into a new empty scene (scenes/README.md).
export interface Step { id: string; args?: Record<string, unknown> }
export interface Script { name?: string; step?: Step[] }
export type Post = (path: string, body: object) => Promise<any>;
export class ScriptRefusal extends Error {}
/** TOML has no null: the string "null" stands for it anywhere in a step's args (removing an opening, a tray, a value). */
export const nulls = (v: unknown): unknown => v === "null" ? null : Array.isArray(v) ? v.map(nulls) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nulls(x)])) : v;

/** Make an empty scene (in `where.project`, else in `where.workspace`, else in a new workspace) and run the steps in it. */
export async function runScript(script: Script, post: Post, where: { project?: string; workspace?: string } = {}) {
  const steps = script.step ?? [], name = script.name ?? "Scene script";
  if (!steps.length) throw new ScriptRefusal("The script has no [[step]] tables.");
  const made = where.project ? await post("/api/projects/command", { id: "project.scene", args: { project: where.project, name, template: "empty" } })
    : where.workspace ? await post("/api/projects/command", { id: "project.create", args: { workspace: where.workspace, name, sceneName: name, template: "empty" } })
    : await post("/api/projects/command", { id: "workspace.create", args: { name, template: "empty" } });
  const scene = made.scene as string;
  let version: number | undefined;
  for (const [i, step] of steps.entries()) {
    try {
      const receipt = await post("/api/scenes/" + scene + "/command", { id: step.id, args: nulls(step.args ?? {}), ...(version === undefined ? {} : { expectedVersion: version }) });
      version = receipt.version ?? version;
    } catch (e) {
      throw new ScriptRefusal("Step " + (i + 1) + " (" + step.id + ") refused: " + (e instanceof Error ? e.message : String(e)) + " (scene " + scene + " keeps steps 1 to " + i + ")");
    }
  }
  return { scene, link: "/workspaces/" + scene, steps: steps.length, version };
}
