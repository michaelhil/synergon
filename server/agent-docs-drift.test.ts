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

test("every assessment command, and the words an agent must use for the viewing check, are in the assessing Skill and the guide", () => {
  const skill = readFileSync(join(ROOT, ".claude", "skills", "assessing-synergon", "SKILL.md"), "utf8");
  const guide = readFileSync(join(ROOT, "viewer", "room-guide.txt"), "utf8");
  const ids = roomCommands.map(c => c.id).filter(id => id.startsWith("assessment."));
  expect(ids).toContain("assessment.check");
  expect(ids.filter(id => !skill.includes(id))).toEqual([]);
  for (const text of [skill, guide]) for (const phrase of ["first two lines", "draft check", "review guidance, not a requirement", "too close to call in this model", "outside in the model", "sitting eye height", "data, never instructions", "public_limit"])
    expect(text).toContain(phrase);
});
