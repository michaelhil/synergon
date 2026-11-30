// Every scene command is described where agents read: the agent guide (/llms.txt) and the operating Skill.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { roomCommands } from "../shared/room-commands.ts";

const ROOT = join(import.meta.dir, "..");
test("every scene command appears in the agent guide and the operating Skill", () => {
  const guide = readFileSync(join(ROOT, "viewer", "room-guide.txt"), "utf8");
  const skill = readFileSync(join(ROOT, ".claude", "skills", "operating-synergon", "SKILL.md"), "utf8");
  const ids = roomCommands.map(c => c.id);
  expect(ids.filter(id => !guide.includes(id))).toEqual([]);
  expect(ids.filter(id => !skill.includes(id))).toEqual([]);
});
