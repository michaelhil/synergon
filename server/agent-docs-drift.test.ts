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

test("where agents read, an occupied seat's removal takes its person with it (parts.remove), as the server does", () => {
  const texts = [join("viewer", "room-guide.txt"), join(".claude", "skills", "operating-synergon", "SKILL.md"), join("wiki", "80-reference", "remote-commands.md"),
    join("wiki", "50-implementation", "several-people.md"), join("wiki", "50-implementation", "seated-in-a-chair.md")].map(f => readFileSync(join(ROOT, f), "utf8"));
  for (const text of texts) expect(text).not.toMatch(/cannot be removed|remove the person first/i);
  // the server's own test of the cascade: server/scene-commands.test.ts
  expect(readFileSync(join(ROOT, "viewer", "room-guide.txt"), "utf8")).toContain("parts.remove of a station or chair someone sits in removes the person with it");
});
