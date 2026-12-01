// bun test generator — ports on D_ datums (spec `port`), the spec's `layer` and a spec material's `screen`: validation at load, resolution in the build.
import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSpec, assemble, portProblems, paletteOf } from "./assemble.ts";
import { loadParams } from "./params.ts";

const root = mkdtempSync(join(tmpdir(), "synergon-ports-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
/** A spec folder with one assembly root, a floor anchor and the given extra nodes (TOML), plus a params folder. */
function asset(nodes: string, params = "", top = "") {
  const dir = join(root, String(n++)), spec = join(dir, "spec"), par = join(dir, "params");
  mkdirSync(spec, { recursive: true }); mkdirSync(par, { recursive: true });
  writeFileSync(join(spec, "rig.toml"), `asset = "t"\ntitle = "T"\ngroups = []\n${top}\n[nodes.C_root]\nlabel = "Root"\nassembly = true\n\n[nodes.D_floor]\nparent = "C_root"\n\n${nodes}`);
  writeFileSync(join(par, "devices.toml"), params);
  return { spec, par };
}
const W = `[ports]\nload = { value = 600, unit = "W", class = "assumed", basis = "standard_default", tier = "layout", evidence = "typical" }\n` +
  `rating = { value = 16, unit = "A", class = "assumed", basis = "standard_default", tier = "layout", evidence = "typical" }\n` +
  `metres = { value = 1, unit = "m", class = "invented", tier = "layout", evidence = "x" }\n`;

test("a valid port is resolved into the datum, with defaults, load and rating through the parameters", async () => {
  const a = asset(`[nodes.D_port_power]\nparent = "C_root"\nlabel = "Power"\nport = { class = "power.c14", dir = "in", load = "ports.load" }\n\n` +
    `[nodes.D_port_way]\nparent = "C_root"\nport = { class = "power.terminal", dir = "out", wiring = "fixed", count = 12, rating = "ports.rating" }\n`, W, `layer = "cabling"`);
  const spec = loadSpec(a.spec), params = loadParams(a.par, spec.groups);
  expect(spec.layer).toBe("cabling");
  const asm = await assemble(spec, params, { srcDir: join(root, "none") });
  expect(asm.errors).toEqual([]);
  expect(asm.datums.find((d) => d.id === "D_port_power")!.port).toEqual({ class: "power.c14", dir: "in", wiring: "cord", count: 1, load: 600 });
  expect(asm.datums.find((d) => d.id === "D_port_way")!.port).toEqual({ class: "power.terminal", dir: "out", wiring: "fixed", count: 12, rating: 16 });
  expect(asm.datums.find((d) => d.id === "D_floor")!.port).toBeUndefined();
  expect([...params.usage.get("D_port_power")!]).toEqual(["ports.load"]);
});

test("a load in the wrong unit, or naming no parameter, stops the build", async () => {
  for (const [key, want] of [["ports.metres", "one non-negative number in W"], ["ports.nothing", "unknown parameter"]]) {
    const a = asset(`[nodes.D_port_power]\nparent = "C_root"\nport = { class = "power.c14", dir = "in", load = "${key}" }\n`, W);
    const asm = await assemble(loadSpec(a.spec), loadParams(a.par, []), { srcDir: join(root, "none") });
    expect(asm.errors.join("\n")).toContain(want);
  }
});

test("invalid port tables and layers are refused at load", () => {
  expect(portProblems({ class: "power.c14", dir: "in" })).toEqual([]);
  const bad: [unknown, string][] = [
    [{ class: "Power.C14", dir: "in" }, "class"], [{ class: "power", dir: "in" }, "class"], [{ class: "power.c14", dir: "up" }, "dir"],
    [{ class: "power.c14", dir: "in", wiring: "wireless" }, "wiring"], [{ class: "power.c14", dir: "in", count: 0 }, "count"],
    [{ class: "power.c14", dir: "in", count: 2.5 }, "count"], [{ class: "power.c14", dir: "in", count: "4" }, "count"],
    [{ class: "power.c14", dir: "in", load: 600 }, "load"], [{ class: "power.c14", dir: "in", colour: "red" }, "unknown field"], ["power.c14", "table"],
  ];
  for (const [port, word] of bad) expect(portProblems(port).join(" ")).toContain(word);
  const onComponent = asset(`[nodes.C_part]\nparent = "C_root"\nassembly = true\nport = { class = "power.c14", dir = "in" }\n`);
  expect(() => loadSpec(onComponent.spec)).toThrow("a port belongs on a D_ node");
  const badDir = asset(`[nodes.D_port]\nparent = "C_root"\nport = { class = "power.c14", dir = "sideways" }\n`);
  expect(() => loadSpec(badDir.spec)).toThrow("port dir 'sideways'");
  expect(() => loadSpec(asset("", "", `layer = "Cabling Layer"`).spec)).toThrow("layer");
});

test("a spec's own material may name a built-in screen picture; a name the generator does not have stops the build", () => {
  const own = (screen: string) => paletteOf(loadSpec(asset("", "", `[materials]\nscreen_own = { color = "#000000", screen = "${screen}" }\nplain = { color = "#202020" }\n`).spec));
  const palette = own("screen_overview");
  expect(palette.screen_own.emissiveTexture).toBe("screen_overview");
  expect(palette.plain.emissiveTexture).toBeUndefined();
  expect(() => own("screen_nowhere")).toThrow("screen 'screen_nowhere' is not a built-in picture");
});
