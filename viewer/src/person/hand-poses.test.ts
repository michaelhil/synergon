// The packages' hand poses (opposed thumb, rest curl) differ between the man's and the woman's. The solver takes them from a
// table of the module that the page fills whenever a person's solver is made, and fits the hands again later (another joystick,
// a moved pod): a person keeps the poses of its own package then, whoever was posed in between.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Operator, adoptHandPoses, defaultTargets } from "./operator.ts";

const root = join(import.meta.dir, "../../../assets/manikin");
const manifest = (name: string) => { const m = JSON.parse(readFileSync(join(root, name, name + ".avatar.json"), "utf8")); m.poses ??= JSON.parse(readFileSync(join(root, name, m.posesFile), "utf8")); return m; };

test("a man's hands stay his own after a woman's solver was made", () => {
  const m = manifest("operator-m"), f = manifest("operator-f"), fixture = JSON.parse(readFileSync(join(import.meta.dir, "rig-binding.fixture.json"), "utf8")).persons.M50 as { rest: any };
  const hands = (op: Operator) => JSON.parse(JSON.stringify([op.hands.l.lib, op.hands.r.lib]));
  adoptHandPoses(m);
  const op = new Operator(fixture.rest); op.targets = defaultTargets(op);
  const fit = () => { op.targets.grip.l.radius = op.targets.grip.r.radius = 0.021; op.fitGrips(undefined, true); return hands(op); };
  const before = fit();
  adoptHandPoses(f);
  const woman = new Operator(fixture.rest);
  expect(hands(woman)).not.toEqual(hands(op));      // the two packages' poses do differ
  expect(fit()).toEqual(before);
});
