import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formProblems } from "../shared/scene-rules.ts";
import { runScript, ScriptRefusal, type Script } from "../tools/scene-script.ts";
import { createRoomApi } from "./room-api.ts";
import { loadRoomLibrary } from "./room-library.ts";

let dir: string, api: ReturnType<typeof createRoomApi>, edition: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "synergon-scripts-"));
  const { catalog } = await loadRoomLibrary(join(dir, "build"));
  // any installed station, found by its role
  const station = catalog.releases.find(r => r.roles?.includes("station"));
  edition = station!.asset + "@" + station!.version;
  api = createRoomApi({ dataDir: join(dir, "data"), catalog });
}, 120_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const post = async (path: string, body: object) => {
  const response = await api.fetch(new Request("http://localhost" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Synergon": "1" }, body: JSON.stringify(body) }));
  const data = await response.json() as any;
  if (!response.ok || data.ok === false) throw new Error(JSON.stringify(data.error ?? data));
  return data;
};
const runAndCheck = async (script: Script) => {
  const done = await runScript(script, post);
  const doc = await (await api.fetch(new Request("http://localhost/api/scenes/" + done.scene + "/state"))).json() as any;
  expect(formProblems(doc)).toEqual([]);
  return { done, doc };
};

describe("scene scripts", () => {
  test("a tiny inline script makes a scene", async () => {
    const { done, doc } = await runAndCheck({ name: "Tiny", step: [
      { id: "room.set", args: { outline: [[0, 0], [6, 0], [6, 8], [0, 8]] } },
      { id: "parts.add", args: { release: edition, part: "first", x: 3, y: 4 } },
    ] });
    expect(done.steps).toBe(2);
    expect(JSON.stringify(doc.parts)).toContain("first");
  });
  test("the first refusal stops the run and names the step", async () => {
    const run = runScript({ step: [{ id: "room.set", args: { height: 2.7 } }, { id: "parts.add", args: { release: "no-such@1" } }, { id: "room.set", args: {} }] }, post);
    await expect(run).rejects.toThrow(/Step 2 \(parts\.add\) refused/);
    await expect(run).rejects.toBeInstanceOf(ScriptRefusal);
  });
  for (const file of readdirSync(join(import.meta.dir, "../scenes")).filter(f => f.endsWith(".toml")))
    test("scenes/" + file, async () => { await runAndCheck(Bun.TOML.parse(readFileSync(join(import.meta.dir, "../scenes", file), "utf8")) as Script); }, 60_000);
});
