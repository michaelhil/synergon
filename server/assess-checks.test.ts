// The check pages (wiki/85-standards/checks/) and their parser: every built-in page is a valid draft check whose own
// worked examples run through the same measure and words as a real pair; a block that is wrong is refused with the reason.
import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chooseVariant, exampleSubject, judge, runExample, summarise } from "../shared/assess/checks.ts";
import { inZone, measure, zone, type Measured } from "../shared/assess/measures.ts";
import { checkPages, CHECKS_DIR, loadChecks, parseCheckPage } from "./assess.ts";

const checks = loadChecks();
const page = (id: string) => readFileSync(join(CHECKS_DIR, id + ".md"), "utf8");
const VERT = "nureg0700r4.11.3.1.2-1", WALL = "nureg0700r4.12.1.1.3.1-3";

test("the five built-in checks: drafts, accepted by nobody, numbers as read", () => {
  expect(checks.map(c => c.id)).toEqual(["nureg0700r4.11.3.1.2-1", "nureg0700r4.11.3.1.2-2", "nureg0700r4.11.3.1.2-3", "nureg0700r4.12.1.1.3.1-2", "nureg0700r4.12.1.1.3.1-3"]);
  for (const c of checks) {
    expect(c.state).toBe("draft"); expect(c.accepted).toEqual([]); expect(c.text).toBe("paraphrase only");
    expect(c.edition).toBe("NUREG-0700 Rev. 4 (2026)"); expect(c.edition_read).toStartWith("Rev. 3");
    expect(c.strength).toBe("should");
    // the page says the same in its front matter and in a fixed sentence
    const md = page(c.id);
    expect(md).toContain("\nstatus: draft\n");
    expect(md).toContain("**Draft check, not accepted by a person.** NUREG-0700 Rev. 4 guideline " + c.clause + " (\"" + c.strength + "\"): review guidance, not a requirement.");
    expect(md).toContain("it holds no source text");
  }
  const limits = Object.fromEntries(checks.map(c => [c.clause, c.variants.map(v => [v.name, v.limits])]));
  expect(limits).toEqual({
    "11.3.1.2-1": [["default", { limit: { min: -40, max: 0 }, preferred: { min: -25, max: -15 } }]],
    "11.3.1.2-2": [["one screen", { limit: { min: -35, max: 35 }, preferred: { min: -15, max: 15 } }], ["screens side by side, head may turn", { limit: { min: -60, max: 60 } }]],
    "11.3.1.2-3": [["normal viewing", { limit: { min: 0.5 } }], ["short looks at dim images", { limit: { min: 0.25 } }]],
    "12.1.1.3.1-2": [["whole display viewed at once", { limit: { min: 0.5 } }]],
    "12.1.1.3.1-3": [["individual viewers in a fixed location", { limit: { max: 10 } }], ["several viewers", { limit: { max: 30 }, preferred: { max: 20 } }]],
  });
  expect(checks.map(c => [c.target, c.measure])).toEqual([["own display", "elevation"], ["own display", "plan-angle"], ["own display", "distance"], ["group-view display", "distance-ratio"], ["group-view display", "normal-angle"]]);
  // the one whose criterion states no number says so; the one with a person's condition carries it
  expect(checks.find(c => c.id === WALL)!.criterion).toContain("states no number");
  expect(checks.find(c => c.clause === "12.1.1.3.1-2")!.condition).toBe("the whole display is viewed at one time");
});

test("the pages say what the source says and what the command does: the source's \"perpendicular\" is kept with the reason for the forward axis; the main display by default", () => {
  const horizontal = page("nureg0700r4.11.3.1.2-2"), says = horizontal.split("## What the guideline says")[1]!.split("\n## ")[0]!, measures = horizontal.split("## What Synergon measures")[1]!.split("\n## ")[0]!;
  expect(says).toContain("perpendicular");
  expect(measures).toContain("\"perpendicular\" leans toward the screen's normal"); expect(measures).toContain("the station's forward axis instead, and states this as its own choice");
  expect(checks.find(c => c.clause === "11.3.1.2-2")!.reference).toBe("the station's forward axis through the eye, seen from above, left positive (the source: direct, frontal, perpendicular viewing)");
  // by default the command checks a seat's main display, and another screen of its station only when named (server/assess.ts)
  const vertical = page(VERT);
  expect(vertical).not.toContain("for every screen of a seat's own station");
  expect(vertical).toContain("for a seat's main display (its station's largest screen) by default, and for another screen of its station when that screen is named as target");
});

test("every page's worked examples give the word and the number the page states, and the drawn zone agrees", () => {
  let n = 0;
  for (const c of checks) for (const e of c.examples) {
    const got = runExample(c, e) as { value: number; word: string };
    expect(got.word).toBe(e.expect);
    if (e.value !== undefined) expect(Math.abs(got.value - e.value)).toBeLessThan(0.05);
    const variant = c.variants.find(v => v.name === e.variant)!, m = measure(c.measure, exampleSubject(e)) as Measured, z = zone(c.measure, variant.limits, m.scale);
    expect(!inZone(z, "limit", m.at) ? "outside" : inZone(z, "preferred", m.at) ? "preferred" : "inside").toBe(e.expect);
    n++;
  }
  expect(n).toBe(20);
  // every variant of every check has an example
  for (const c of checks) for (const v of c.variants) expect(c.examples.some(e => e.variant === v.name)).toBe(true);
});

test("a block that is wrong is refused, with the reason", () => {
  const md = page(VERT), bad = (from: string | RegExp, to: string, why: string | RegExp) => { expect(md).toMatch(from); expect(() => parseCheckPage(md.replace(from, to), VERT)).toThrow(why); };
  expect(parseCheckPage(md, VERT).id).toBe(VERT);
  bad('state = "draft"', 'state = "accepted"', "'state' must be \"draft\"");
  bad("accepted = []", 'accepted = ["a builder"]', "no check is accepted by a person yet");
  bad('strength = "should"', 'strength = "must"', "'strength' is one of");
  bad('text = "paraphrase only"', 'text = "full text"', "holds no source text");
  bad('measure = "elevation"', 'measure = "see-over"', "'measure' is one of");
  bad('measure = "elevation"', 'measure = "normal-angle"', "does not belong to the target kind");
  bad('target = "own display"', 'target = "doorway"', "'target' is one of");
  bad("min = -40", "min = 10", "'min' is above 'max'");
  bad("preferred_min = -25", "preferred_min = -45", "the preferred band is not inside the limits");
  bad("max = 0\n", "max = 0\nmaxx = 3\n", "unknown key maxx");
  bad('clause = "11.3.1.2-1"', 'clause = "11.3.1.2-9"', "its id does not end with its clause");
  bad('edition_read = "Rev. 3 (OSTI 1644018), p. 11-23"\n', "", "'edition_read' is missing");
  bad('expect = "preferred"', 'expect = "inside"', /example 2 gives preferred .* the block expects inside/);
  bad('expect = "outside"', 'expect = "inside"', "its examples need one outside and one not outside");
  bad("value = -14.0", "value = -15.0", /example 1 gives -14\.03.* the block states -15/);
  bad('expect = "inside"', 'expect = "acceptable"', "'expect' is preferred, inside or outside");
  bad('variant = "default"\neye', 'variant = "other"\neye', "names no variant of this check");
  bad(/```toml/, "```toml\nid = 3 ; title = 4", "not valid TOML");
  expect(() => parseCheckPage(md, "nureg0700r4.11.3.1.2-2")).toThrow("its block's id is " + VERT);
  expect(() => parseCheckPage(md + "\n```toml\nx = 1\n```\n", VERT)).toThrow("exactly one fenced toml block, found 2");
  expect(() => parseCheckPage("# no block", VERT)).toThrow("found 0");
  // an unsigned angle takes an upper end only
  const wall = page(WALL);
  expect(() => parseCheckPage(wall.replace("max = 10", "min = -10\nmax = 10"), WALL)).toThrow("a normal-angle takes 'max'");
  expect(() => parseCheckPage(wall.replace('chosen_when = "one seat"', 'chosen_when = "several seats"'), WALL)).toThrow("two variants are chosen for several seats");
});

test("every page in the folder is a check, named by its id", () => {
  for (const f of readdirSync(CHECKS_DIR)) expect(f).toMatch(/^[a-z0-9][a-z0-9.-]*\.md$/);
  expect(() => loadChecks(join(CHECKS_DIR, "absent"))).toThrow("could not be read");
});

test("the pages are read and validated once for a server, and again when a page's file has changed", () => {
  const dir = mkdtempSync(join(tmpdir(), "synergon-check-pages-")), file = join(dir, VERT + ".md"), good = page(VERT);
  try {
    cpSync(CHECKS_DIR, dir, { recursive: true });
    // a local installation: the same list while no file changes, even when a page's text is swapped behind its time and size
    const T = 1_700_000_000;                                    // a file time in whole seconds, so that it can be set again exactly
    utimesSync(file, T, T);
    const local = checkPages(dir), first = local();
    expect(first.map(c => c.id)).toEqual(checks.map(c => c.id));
    expect(local()).toBe(first);
    const bad = good.replace('state = "draft"', 'state = "final"');
    expect(bad.length).toBe(good.length);
    writeFileSync(file, bad); utimesSync(file, T, T);
    expect(statSync(file).mtimeMs).toBe(T * 1000);
    expect(local()).toBe(first);
    // an edited page (a new time) is read again: refused while it is wrong, back when it is right
    utimesSync(file, T + 5, T + 5);
    expect(() => local()).toThrow("An installed check page is not a valid check.");
    expect(() => local()).toThrow("An installed check page is not a valid check.");
    writeFileSync(file, good.replace("## The examples in words", "## The examples, in words")); utimesSync(file, T + 9, T + 9);
    const again = local();
    expect(again).not.toBe(first); expect(again).toEqual(first); expect(local()).toBe(again);
    // the public site: its pages are part of the release and are read once
    const fixed = checkPages(dir, true), once = fixed();
    rmSync(dir, { recursive: true, force: true });
    expect(fixed()).toBe(once);
    expect(() => local()).toThrow("The installed check pages could not be read.");
    expect(() => checkPages(dir, true)()).toThrow("The installed check pages could not be read.");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the variant: asked for, else by the block's rule for the number of seats, else the first", () => {
  const wall = checks.find(c => c.id === WALL)!, vert = checks.find(c => c.id === VERT)!, horiz = checks.find(c => c.clause === "11.3.1.2-2")!;
  expect(chooseVariant(wall, 2)).toMatchObject({ variant: { name: "several viewers" }, chosenBy: "default rule" });
  expect(chooseVariant(wall, 1)).toMatchObject({ variant: { name: "individual viewers in a fixed location" }, chosenBy: "default rule" });
  expect(chooseVariant(wall, 2, "individual viewers in a fixed location")).toMatchObject({ variant: { limits: { limit: { max: 10 } } }, chosenBy: "argument" });
  expect(chooseVariant(wall, 2, "nobody")).toBeNull();
  expect(chooseVariant(vert, 5)).toMatchObject({ variant: { name: "default" }, chosenBy: "only variant" });
  expect(chooseVariant(horiz, 5)).toMatchObject({ variant: { name: "one screen" }, chosenBy: "default rule" });
});

test("words: too close to call inside the model range, worst first in the finding", () => {
  const vert = checks.find(c => c.id === VERT)!, limits = vert.variants[0]!.limits;
  // eyes 0.84 m from the screen centre: 8 mm above it, 54 mm below it, 147 mm above it, 300 mm above it
  const at = (above: number) => measure("elevation", { eye: [0, 0, 1.2 + above], target: { point: [0.84, 0, 1.2] } }) as Measured;
  const values = (range: number | null) => [0.008, -0.054, 0.147, 0.30].map(a => judge("elevation", limits, at(a), range));
  // a model that knows its ends to 49 mm: the first is too close to call, the second firmly outside, the third inside, the fourth preferred
  const known = values(0.049);
  expect(known.map(j => j.word)).toEqual(["too close to call", "outside", "inside", "preferred"]);
  expect(known.map(j => j.nominal)).toEqual(["inside", "outside", "inside", "preferred"]);
  expect(known.map(j => Math.round(j.flip! * 1000))).toEqual([8, 54, 78, 75]);
  expect(known.map(j => j.flipTo)).toEqual(["outside", "inside", "preferred", "inside"]);
  expect(known.map(j => Math.round(j.margin! * 1000))).toEqual([8, -54, 147, 300]);
  expect(summarise(known, limits, 0.049, 0.49)).toMatchObject({ word: "outside", outside: [1], tooClose: [0], preferred: [3], preferredClose: [], far: false, worstMargin: expect.closeTo(-0.054, 9) });
  // without the outside eye the finding is too close to call; without both, no checked eye outside
  expect(summarise([known[0]!, known[2]!], limits, 0.049, 0.49).word).toBe("too close to call");
  expect(summarise([known[2]!, known[3]!], limits, 0.049, 0.49)).toMatchObject({ word: "no checked eye outside", preferred: [1], far: false });
  // a model that states no range: every word stands
  expect(values(null).map(j => j.word)).toEqual(["inside", "outside", "inside", "preferred"]);
  expect(summarise(values(null), limits, null, 1).tooClose).toEqual([]);
  // an eye within the model range of the preferred band's edge is listed there, and does not make the finding too close to call
  const edge = [judge("elevation", limits, at(0.84 * Math.tan(15 * Math.PI / 180) + 0.01), 0.049), judge("elevation", limits, at(0.30), 0.049)];
  expect(edge.map(j => j.word)).toEqual(["too close to call", "preferred"]);
  expect(summarise(edge, limits, 0.049, 0.49)).toMatchObject({ word: "no checked eye outside", tooClose: [], preferred: [1], preferredClose: [0] });
  // far inside: every eye further from the nearest limit than the stated distance, and nothing left to say about a preferred band
  const dist = { limit: { min: 0.5 } }, d = (m: number) => judge("distance", dist, measure("distance", { eye: [0, 0, 1], target: { point: [m, 0, 1] } }) as Measured, 0.049);
  expect(summarise([d(1.2), d(1.3)], dist, 0.049, 0.49).far).toBe(true);
  expect(summarise([d(0.9), d(1.3)], dist, 0.049, 0.49).far).toBe(false);
  expect(summarise([known[2]!, known[3]!], limits, 0.049, 0.1).far).toBe(false);          // the preferred band is not met by all
  expect(summarise([known[3]!], limits, 0.049, 0.1).far).toBe(true);
});
