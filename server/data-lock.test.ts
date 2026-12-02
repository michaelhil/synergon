// One process per data folder: a second one is refused, a killed one leaves the folder free, a restart waits for the one before.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FolderInUse, lockDataFolder } from "./data-lock.ts";

const root = mkdtempSync(join(tmpdir(), "synergon-lock-")), kids: Bun.Subprocess[] = [];
afterAll(() => { for (const k of kids) k.kill("SIGKILL"); rmSync(root, { recursive: true, force: true }); });
const script = join(root, "take.ts");
writeFileSync(script, "import { lockDataFolder } from " + JSON.stringify(join(import.meta.dir, "data-lock.ts")) + ";\n" +
  "try { lockDataFolder(process.argv[2]!, Number(process.argv[3])); console.log('held'); await Bun.sleep(60000); } catch (e) { console.log('refused ' + (e as Error).message); process.exit(3); }\n");
async function take(dir: string, waitMs = 200) {
  const p = Bun.spawn([process.execPath, script, dir, String(waitMs)], { stdout: "pipe", stderr: "inherit" }); kids.push(p);
  return { p, said: new TextDecoder().decode((await p.stdout.getReader().read()).value).trim() };
}

test("a second process is refused by name, and a killed one leaves the folder free", async () => {
  const dir = join(root, "a"), first = await take(dir);
  expect(first.said).toBe("held");
  const second = await take(dir);
  expect(second.said).toContain("refused Another Synergon server (process " + first.p.pid + ") uses the data folder");
  expect(() => lockDataFolder(dir, 100)).toThrow(FolderInUse);
  first.p.kill("SIGKILL"); await first.p.exited;
  expect((await take(dir)).said).toBe("held");
}, 20_000);
test("a restart that overlaps the server before it waits for it", async () => {
  const dir = join(root, "b"), first = await take(dir), next = take(dir, 5_000);
  await Bun.sleep(500);
  first.p.kill("SIGTERM");
  expect((await next).said).toBe("held");
}, 20_000);
test("the same process may open its folder again, and gives it back with the last one", async () => {
  const dir = join(root, "c"), one = lockDataFolder(dir), two = lockDataFolder(dir);
  one(); one();
  expect((await take(dir)).said).toContain("refused");
  two();
  expect((await take(dir)).said).toBe("held");
}, 20_000);
