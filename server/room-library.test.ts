import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import ts from "typescript";
import type { Manifest } from "../shared/manifest.ts";
import { servedAt } from "./room-installed.ts";
import { assetRoles, loadRoomLibrary, peopleFiles } from "./room-library.ts";
import { newRoom, roomCommand } from "./room-model.ts";

const dir = mkdtempSync(join(tmpdir(), "synergon-installed-room-"));
let library: Awaited<ReturnType<typeof loadRoomLibrary>>;
beforeAll(async () => { library = await loadRoomLibrary(join(dir, "build")); }, 120_000);   // not the folder itself: library-archive/ lies beside the build folder (T-01)
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("actual release bytes reproduce all pins, with distinct screen heights and explicit floor anchors", () => {
  for (const release of library.catalog.releases) {
    const inventory = library.files.get(release.modelUrl.replace(/model.glb$/, "inventory.json"))!;
    expect(createHash("sha256").update(inventory).digest("hex")).toBe(release.digest);
    const files = JSON.parse(inventory.toString()) as { path:string; sha256:string }[];
    for (const file of files) {
      const bytes = library.files.get(servedAt(release, file.path))!;
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
    }
    // a station carries the person packages; a chair a person can be seated in carries none (its person names a station's)
    expect([release.id, files.some(f => f.path.endsWith("operator-m.avatar.json"))]).toEqual([release.id, !!release.people]);
    if (release.asset === "task-chair" && !release.retained) expect([release.seat, release.people, release.kind]).toEqual([true, undefined, "furniture"]);
  }
  const [a,b] = library.catalog.releases.filter(r => r.asset === "floor-display");
  const at = (id:string) => library.catalog.point({id:"device",label:"Screen",release:id,x:0,y:0,yaw:0,pose:{}}, "D_screen_center");
  expect(a.digest).not.toBe(b.digest);
  expect(at(b.id)[2] - at(a.id)[2]).toBeCloseTo(0.1, 6);
  expect(b.footprint.max[1] - a.footprint.max[1]).toBeCloseTo(.145, 6);
});

test("the people's address names the files a browser loads, not the number records: another record keeps every address", () => {
  const station = library.catalog.releases.find(r => r.people && !r.retained)!;
  const files = JSON.parse(library.files.get(servedAt(station, "inventory.json"))!.toString()) as { path: string; sha256: string }[];
  const records = files.filter(f => f.path.startsWith("manikin/params/")), people = files.filter(f => f.path.startsWith("manikin/") && !records.includes(f));
  expect(records.length).toBeGreaterThan(0);
  expect(createHash("sha256").update(JSON.stringify(people.map(f => ({ ...f, path: f.path.slice("manikin/".length) })))).digest("hex")).toBe(station.peopleUrl!.split("/").at(-2)!);
  for (const f of records) expect(servedAt(station, f.path)).toStartWith(station.modelUrl.replace(/model\.glb$/, ""));
  for (const f of people) expect(servedAt(station, f.path)).toStartWith(station.peopleUrl!);
});

test("installed station's off-axis grip and seated eye follow one host through 90 degrees", () => {
  const catalog = library.catalog, release = catalog.releases.find(r=>r.seat)!;
  const manifest: Manifest = JSON.parse(library.files.get(release.manifestUrl)!.toString());
  const grip = manifest.datums.find(d=>d.id === "D_grip_R")!.origin;
  const record = newRoom("geometry", "Explicit placement", catalog, "small");
  const execute = (id:string,args:object) => {
    const reply = roomCommand(record,catalog,{id,args});
    Object.assign(record,reply.record); return reply.result as any;
  };
  const floor = (instance:string) => ({instance,member:"floor"});
  const a = "station-a", b = "station-b", screen = {instance:a,member:"S_mon_screen"};
  execute("instances.move",{instance:a,x:0,y:0,yaw:0});
  execute("instances.move",{instance:b,x:3,y:4,yaw:0});
  expect(execute("measure.distance",{from:floor(a),to:floor(b)}).metres).toBeCloseTo(5,10);
  execute("person.set",{person:"operator-a",aims:{look:"S_mon_screen",right_hand:{mode:"touch",target:"D_grip_R"}}});
  const before = execute("person.measure",{person:"operator-a",to:screen}).metres;
  expect(before).toBeGreaterThan(.1);
  execute("instances.move",{instance:a,x:2,y:3,yaw:90});
  const after = execute("person.measure",{person:"operator-a",to:screen}).metres;
  expect(after).toBeCloseTo(before,10);
  const p = execute("measure.distance",{from:floor(b),to:{instance:a,member:"D_grip_R"}}).to.point;
  const expected = [2-grip[1]+release.anchor[1],3+grip[0]-release.anchor[0],grip[2]-release.anchor[2]];
  expected.forEach((v,k)=>expect(p[k]).toBeCloseTo(v,5));
  const independentPose = structuredClone(record.scene.instances.find(i=>i.id === b)!.pose);
  execute("pose.set",{instance:a,member:"J_mon_height",value:.045});
  expect(record.scene.instances.find(i=>i.id === b)?.pose).toEqual(independentPose);
});

test("seat and monitor surfaces share the functional controls of their placement",()=>{
  const station=library.catalog.releases.find(r=>r.seat)!;
  const seat=station.members.find(m=>m.id==="C_seat_pan")!;
  expect(seat.controls).toContain("J_seat_slide");
  const monitor=station.members.find(m=>m.controls?.includes("J_mon_pan") && m.id.startsWith("S_"));
  expect(monitor?.controls).toContain("J_mon_tilt");
});

test("scoped discovery reports the posed direction and footprint of just the chosen rig", () => {
  const catalog=library.catalog;
  let record=newRoom("discovery","Room",catalog,"small");
  function call(id:string,args:object) {
    const reply=roomCommand(record,catalog,{id,args});
    record=reply.record;return reply.result as any;
  }
  const summary=call("discover",{});
  expect(summary.instances[0].placement).toEqual({x:2.65,y:3.6,yaw:90});
  expect(summary.instances[0].footprintRoom).toBeUndefined();
  const query={instance:"station-b",query:"J_seat_slide"};
  const original=call("discover",query).instances[0];
  expect(original.frame).toContain("X forward");
  expect(original.footprintRoom).toHaveLength(4);
  expect(original.joints[0].axis).toEqual([1,0,0]);
  expect(original.joints[0].axisRoom[1]).toBeCloseTo(1,8);
  call("instances.move",{instance:"station-b",yaw:35});
  call("pose.set",{instance:"station-b",member:"J_seat_swivel",value:.17,allowAssumed:true});
  const result=call("discover",query).instances[0], joint=result.joints[0];
  expect(result.footprintRoom).not.toEqual(original.footprintRoom);
  const endpoints={from:{instance:"station-b",member:"floor"},to:{instance:"station-b",member:"D_seat_front"}};
  const before=call("measure.distance",endpoints).to.point;
  call("pose.set",{instance:"station-b",member:"J_seat_slide",value:.02,allowAssumed:true});
  const after=call("measure.distance",endpoints).to.point;
  for(let k=0;k<3;k++) expect((after[k]-before[k])/.02).toBeCloseTo(joint.axisRoom[k],6);
  const edited=call("discover",query);
  expect(edited.instances[0].joints[0].value).toBe(.02);
  expect(edited.version).toBe(record.scene.version);
  expect(call("discover",{instance:"station-b",query:"C_seat_pan"}).instances[0].joints.map((j:any)=>j.id)).toContain("J_seat_slide");
  expect(call("discover",{instance:"station-a",query:"J_seat_slide"}).instances[0].joints[0].value).toBe(0);
});

test("the operator desk is a desk in the library and the demo room: placed clear, measurable from its eye reference, not assessed", async () => {
  const catalog=library.catalog, desk=catalog.releases.find(r=>r.asset==="operator-desk")!;
  expect(desk.kind).toBe("desk");
  expect(desk.seat).toBe(false);
  expect(desk.joints.find(j=>j.id==="J_desk_height")?.label).toBe("Desk: height");
  let record=newRoom("desk","Room",catalog,"small");
  const call=(id:string,args:object)=>{ const reply=roomCommand(record,catalog,{id,args}); record=reply.record; return reply.result as any; };
  const placed=record.scene.instances.find(i=>i.id==="desk-a")!;
  // five assets and, with the cabling layer, its equipment: the rack, the board and six floor boxes
  expect(record.scene.instances).toHaveLength(13);
  expect(record.scene.instances.filter(i=>catalog.releases.find(r=>r.id===i.release)?.layer==="cabling").map(i=>i.id))
    .toEqual(["equipment-rack","distribution-board",...[1,2,3,4,5,6].map(n=>"floor-box-"+n)]);
  expect(record.scene.instances[0].id).toBe("station-a");
  expect({id:placed.id,release:placed.release,x:placed.x,y:placed.y,yaw:placed.yaw}).toEqual({id:"desk-a",release:desk.id,x:6.9,y:1.4,yaw:0});
  // inside the room, the doorway fully open, no footprint of another object within half a metre
  const {footprint}=await import("../shared/room-geometry.ts");
  const boxes=record.scene.instances.map(i=>{ const v=footprint(i,catalog.releases.find(r=>r.id===i.release)!).vertices;
    return {id:i.id,min:[Math.min(...v.map(p=>p[0])),Math.min(...v.map(p=>p[1]))],max:[Math.max(...v.map(p=>p[0])),Math.max(...v.map(p=>p[1]))]}; });
  const own=boxes.find(b=>b.id==="desk-a")!, {width,depth}=record.scene.room;
  expect(own.min[0]).toBeGreaterThan(0); expect(own.min[1]).toBeGreaterThan(0); expect(own.max[0]).toBeLessThan(width); expect(own.max[1]).toBeLessThan(depth);
  // flush floor boxes lie in the floor (floor box 4 under the desk's equipment base)
  for (const other of boxes.filter(b=>b.id!=="desk-a" && !b.id.startsWith("floor-box-"))) {
    const gap=Math.hypot(...[0,1].map(k=>Math.max(0,other.min[k]-own.max[k],own.min[k]-other.max[k])));
    expect(gap).toBeGreaterThan(.5);
  }
  const door=call("measure.clearance",{instance:"desk-a"});
  expect(door.opening.metres).toBeCloseTo(record.scene.room.door.width,9);
  expect(door.opening.blockers).toEqual([]);
  expect(door.metres).toBeGreaterThan(4);
  // every screen centre can be measured from the seated eye reference
  const eye={instance:"desk-a",member:"D_eye_seated"};
  for (const member of ["D_small_center_1","D_small_center_2","D_small_center_3","D_big_center_L","D_big_center_R","D_touch_center"]) {
    const metres=call("measure.distance",{from:eye,to:{instance:"desk-a",member}}).metres;
    expect(metres).toBeGreaterThan(.5); expect(metres).toBeLessThan(1.5);
  }
  expect(call("discover",{instance:"desk-a",query:"seated eye"}).instances[0].members.map((m:any)=>m.id)).toContain("D_eye_seated");
  // no operator of its own: nobody sits at it, its assumed height needs the caller's word, and the assessment says so
  expect(()=>call("person.set",{person:"operator-a",seat:"desk-a"})).toThrow("has no seat for a person");
  expect(()=>call("pose.set",{instance:"desk-a",member:"J_desk_height",value:.01})).toThrow("allowAssumed");
  const {assessmentCommand}=await import("./assessment.ts");
  const run=assessmentCommand(record.scene,catalog,{id:"assessment.run"},{read:()=>null,write(){}}) as any;
  expect(run.report.findings.some((f:any)=>f.binding.includes("desk-a"))).toBe(false);
  expect(run.report.unassessed.some((u:string)=>u.startsWith("Operator desk"))).toBe(true);
});

test("the cabling layer's equipment and the existing products carry their ports", () => {
  const releases = library.catalog.releases.filter(r => !r.retained);
  const of = (asset: string) => releases.filter(r => r.asset === asset);
  const ports = (asset: string) => Object.fromEntries(of(asset)[0].ports!.map(p => [p.id, [p.class, p.dir, p.wiring, p.count, p.load, p.rating]]));
  for (const asset of ["floor-box", "distribution-board", "equipment-rack"]) {
    expect(of(asset)).toHaveLength(1);
    expect(of(asset)[0]).toMatchObject({ kind: "equipment", layer: "cabling", version: "1", seat: false });
  }
  expect(ports("floor-box")).toEqual({ D_port_feed: ["power.terminal", "in", "fixed", 1, undefined, undefined],
    D_port_socket: ["power.socket", "out", "cord", 4, undefined, undefined], D_port_data: ["data.rj45", "both", "both", 4, undefined, undefined] });
  expect(ports("distribution-board")).toEqual({ D_port_way: ["power.terminal", "out", "fixed", 12, undefined, 16], D_port_supply: ["power.terminal", "in", "fixed", 1, undefined, undefined] });
  expect(ports("equipment-rack")).toEqual({ D_port_patch: ["data.rj45", "both", "both", 24, undefined, undefined],
    D_port_video: ["video.hdmi", "out", "cord", 4, undefined, undefined], D_port_power: ["power.c14", "in", "cord", 1, 600, undefined] });
  // the products of the room keep their kind, gain ports and belong to no layer
  for (const [asset, kind, ids] of [["rig-b", "station", ["D_port_power", "D_port_data"]], ["operator-desk", "desk", ["D_port_power", "D_port_data"]],
    ["floor-display", "display", ["D_port_power", "D_port_video"]], ["wall-display", "display", ["D_port_power", "D_port_video"]]] as const)
    for (const release of of(asset)) {
      expect(release.kind).toBe(kind); expect(release.layer).toBeUndefined();
      expect(release.ports!.map(p => p.id).sort()).toEqual([...ids].sort());
      expect(release.ports!.find(p => p.id === "D_port_power")!.load).toBeGreaterThan(0);
      // a port is a member: its room position comes from the datum, as for any other
      const at = library.catalog.point({ id: "x", label: "X", release: release.id, x: 0, y: 0, yaw: 0, pose: {} }, "D_port_power");
      expect(at.every(Number.isFinite)).toBe(true);
    }
  expect(ports("operator-desk").D_port_power[4]).toBe(400);
  expect(ports("operator-desk").D_port_data[3]).toBe(3);
  // the board stands against a wall like the wall display: its back face on the anchor's x, everything in front (-x)
  const board = of("distribution-board")[0];
  expect(board.footprint.max[0]).toBeCloseTo(0, 9); expect(board.footprint.min[0]).toBeLessThan(-.1);
});

test("a release whose manifest carries a malformed port is refused", async () => {
  const { createRoomLibrary, releaseInventory } = await import("./room-installed.ts");
  const release = library.catalog.releases.find(r => r.asset === "floor-box")!, base = release.modelUrl.replace(/model.glb$/, "");
  const manifest = JSON.parse(library.files.get(base + "manifest.json")!.toString());
  for (const port of [{ class: "power", dir: "in" }, { class: "power.c14", dir: "in", count: 0 }, { class: "power.c14", dir: "in", load: -1 }, { class: "power.c14", dir: "sideways" }]) {
    manifest.datums.find((d: any) => d.id === "D_port_feed").port = port;
    const payload = new Map([["model.glb", library.files.get(base + "model.glb")!], ["manifest.json", Buffer.from(JSON.stringify(manifest))]]);
    const pin = "floor-box@1#" + releaseInventory(payload).digest;
    expect(() => createRoomLibrary({ roles: assetRoles() }).install(pin, payload)).toThrow("Invalid port D_port_feed");
  }
});

/** The code files the public server's bundle and the page's bundles take in: the closure of their entries' relative imports. */
function shipped(root: string): Set<string> {
  const seen = new Set<string>(), follow = (file: string) => {
    if (seen.has(file) || !existsSync(join(root, file))) return;
    seen.add(file);
    for (const [, spec] of readFileSync(join(root, file), "utf8").matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+\.ts)"/g))
      follow(posix.normalize(posix.join(posix.dirname(file), spec!)));
  };
  for (const entry of ["server/room-public.ts", "viewer/src/room-app.ts", "viewer/src/home.ts"]) follow(entry);
  return seen;
}
/** The general code: every source and data file of the server, the shared code and the viewer, and every tool file that
 *  ships (none today). Not the tests and their fixtures, which name real assets on purpose. */
function generalCode(root: string): string[] {
  const walk = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(e => {
    const path = dir + "/" + e.name;
    if (e.isDirectory()) return e.name === "node_modules" || e.name === "fixtures" ? [] : walk(path);
    return /\.(ts|mts|tsx|js|json|txt|toml|html|css)$/.test(e.name) && !/\.test\.ts$|\.fixture\.json$/.test(e.name) ? [path] : [];
  });
  return [...walk("server"), ...walk("shared"), ...walk("viewer"), ...[...shipped(root)].filter(f => f.startsWith("tools/")).sort()];
}
/** The two places in general code that may spell an asset's name, each one top-level constant of plain strings, declared
 *  once in its file: the editions table, and the furnished rooms' fixed instance ids that are spelled like an asset. The
 *  instance ids may be read in one place only (`refs`), the line that names them, so they cannot serve a lookup. */
const EXEMPT: Record<string, { name: string; refs?: number }> = { "server/room-library.ts": { name: "editions" }, "server/room-model.ts": { name: "INSTANCE_IDS", refs: 1 } };
/** The string literals of an exempt constant, when it is only plain strings (an object of them, or an array of such
 *  objects, `as const`); anything else in it, a call or a comparison, leaves it unexempt and so reported. */
function exemptLiterals(source: ts.SourceFile, exempt: { name: string; refs?: number } | undefined): Set<ts.Node> {
  const out = new Set<ts.Node>();
  if (!exempt) return out;
  const name = exempt.name;
  let declared = 0, refs = 0;
  const count = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && n.text === name) { if (ts.isVariableDeclaration(n.parent) && n.parent.name === n) declared++; else refs++; }
    ts.forEachChild(n, count);
  };
  count(source);
  if (declared !== 1 || (exempt.refs !== undefined && refs !== exempt.refs)) return out;
  const topLevel = (d: ts.VariableDeclaration) => ts.isVariableDeclarationList(d.parent) && (d.parent.flags & ts.NodeFlags.Const) !== 0 && ts.isVariableStatement(d.parent.parent) && ts.isSourceFile(d.parent.parent.parent);
  const visit = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer && topLevel(n)) {
      let init: ts.Expression = n.initializer;
      if (ts.isAsExpression(init)) init = init.expression;
      const plain = (o: ts.Expression) => ts.isObjectLiteralExpression(o) && o.properties.every(p => ts.isPropertyAssignment(p) && ts.isStringLiteral(p.initializer));
      const objects = ts.isArrayLiteralExpression(init) ? [...init.elements] : [init];
      if (objects.every(plain)) for (const o of objects as ts.ObjectLiteralExpression[]) for (const p of o.properties as unknown as ts.PropertyAssignment[]) out.add(p.initializer);
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}
/** Where a file names an asset. In code: a string literal, a template's literal parts and a regular expression literal
 *  (TypeScript's own parser finds them), and a path assets/<name> anywhere, comments included; a name in a comment that is
 *  no path, or in an identifier, is not a use. In a JSON file: a quoted string (keys too), except the value of an
 *  "instance" key, an instance id (JSON has no comment to mark one with). In a TOML, CSS or HTML file: anywhere, bare keys,
 *  table headers, selectors and attributes included. In a .txt file, which is prose: a path assets/<name>. A name is seen
 *  whole or followed by -<digits> (an instance numbered after it), not as the start of a longer word. Exempt: the two
 *  constants of EXEMPT, when plain strings. A name made of pieces at run time is not seen here: the whole-library rename in
 *  server/unseen-edition.test.ts is the guard against that. */
function namings(file: string, text: string, names: string[]): string[] {
  const literals: { at: number; text: string }[] = [];
  if (/\.(ts|mts|tsx|js)$/.test(file)) {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : file.endsWith(".js") ? ts.ScriptKind.JS : ts.ScriptKind.TS);
    const exempt = exemptLiterals(source, EXEMPT[file]);
    const visit = (n: ts.Node): void => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isRegularExpressionLiteral(n)) && !exempt.has(n))
        literals.push({ at: n.getStart(source), text: n.text });
      ts.forEachChild(n, visit);
    };
    visit(source);
  } else if (file.endsWith(".json")) for (const m of text.matchAll(/"(?:[^"\\\n]|\\.)*"/g)) {
    if (!/"instance"\s*:\s*$/.test(text.slice(Math.max(0, m.index! - 40), m.index!))) literals.push({ at: m.index!, text: m[0] });
  } else if (!file.endsWith(".txt")) literals.push({ at: 0, text });
  const lineAt = (at: number) => text.slice(0, at).split("\n").length, out: string[] = [];
  for (const name of names) {
    const word = new RegExp(`(?<![A-Za-z0-9_-])${name}(?:-\\d+)?(?![A-Za-z0-9_-])`, "g"), path = new RegExp(`assets/${name}(?![A-Za-z0-9_-])`, "g");
    for (const l of literals) for (const m of l.text.matchAll(word)) out.push(`${file}:${lineAt(l.at + (l.at === 0 && l.text === text ? m.index! : 0))} names ${name}`);
    for (const m of text.matchAll(path)) out.push(`${file}:${lineAt(m.index!)} names ${name}`);
  }
  return [...new Set(out)];
}
test("the name test sees a name in a string, a regular expression, a path and a data file's every word; not in prose or an identifier", () => {
  const names = ["floor-box", "rig-b", "wall-display"];
  const code = [
    `const a = "floor-box", b = \`${"x"}floor-box-${1}\`;`,                    // 1: a string and a template part
    `// the rig-b's seat, at assets/rig-b/params`,                                 // 2: prose no; the path yes
    `const rigB = 1, badge = "wall-display-badge", second = "floor-box-2";`,       // 3: an identifier and a longer word no; a numbered one yes
    `if (/^rig-b$/.test(r.asset)) go(); // instance id`,                           // 4: a regular expression; the old marker exempts nothing
    `const INSTANCE_IDS = { wall: "wall-display" } as const;`,                     // 5: not the exempt file
  ].join("\n");
  expect(namings("a.ts", code, names)).toEqual(["a.ts:1 names floor-box", "a.ts:3 names floor-box", "a.ts:4 names rig-b", "a.ts:2 names rig-b", "a.ts:5 names wall-display"]);
  // the exempt constant only when it is plain strings, top-level, declared once, and (the instance ids) read only once
  const ids = `const INSTANCE_IDS = { wall: "wall-display" } as const;\nconst { wall: WALL } = INSTANCE_IDS;`;
  expect(namings("server/room-model.ts", ids, names)).toEqual([]);
  expect(namings("server/room-model.ts", `const INSTANCE_IDS = { wall: pick("wall-display") } as const;\nconst { wall: WALL } = INSTANCE_IDS;`, names)).toEqual(["server/room-model.ts:1 names wall-display"]);
  expect(namings("server/room-model.ts", `${ids}\nconst chair = c.find(r => r.asset === INSTANCE_IDS.wall);`, names)).toEqual(["server/room-model.ts:1 names wall-display"]);
  expect(namings("server/room-library.ts", `export const editions = [{ asset: "rig-b", version: "1" }] as const;\nfunction f() { const editions = [{ asset: "rig-b" }]; return editions; }`, names)).toEqual(["server/room-library.ts:1 names rig-b", "server/room-library.ts:2 names rig-b"]);
  expect(namings("server/room-library.ts", `function f() { const editions = [{ asset: "rig-b" }]; return editions; }`, names)).toEqual(["server/room-library.ts:1 names rig-b"]);
  expect(namings("server/room-library.ts", `export const editions = [{ asset: "rig-b", version: "1" }] as const;\nconst x = "rig-b";`, names)).toEqual(["server/room-library.ts:2 names rig-b"]);
  expect(namings("b.json", `{"x": "rig-b@1", "y": "floor-boxes", "instance": "floor-box"}`, names)).toEqual(["b.json:1 names rig-b"]);
  expect(namings("c.txt", "Place the rig-b, built from assets/floor-box.", names)).toEqual(["c.txt:1 names floor-box"]);
  expect(namings("d.toml", "[rig-b]\nfloor-box = 1\nwall-display-badge = 2", names)).toEqual(["d.toml:2 names floor-box", "d.toml:1 names rig-b"]);
  expect(namings("e.css", ".x { }\n.rig-b .seat { }", names)).toEqual(["e.css:2 names rig-b"]);
  expect(namings("f.html", "<p>\n<div class=floor-box>", names)).toEqual(["f.html:2 names floor-box"]);
});
test("no asset name in general code: the server, shared and viewer code find what they need by role", () => {
  // the components of the library: every asset with a component.toml (the person model has none: it is no component)
  const root = join(import.meta.dir, ".."), names = readdirSync(join(root, "assets")).filter(a => existsSync(join(root, "assets", a, "component.toml")));
  expect(names.length).toBeGreaterThanOrEqual(10);
  const files = generalCode(root);
  expect(files.length).toBeGreaterThan(150);
  expect(files).toEqual(expect.arrayContaining(["viewer/room-guide.txt", "server/live-apps.json", "viewer/room.css"]));
  expect([...shipped(root)]).toEqual(expect.arrayContaining(["server/room-installed.ts", "shared/room.ts", "viewer/src/person/rig-binding.ts"]));
  // both exempt constants are there and plain strings
  for (const [file, exempt] of Object.entries(EXEMPT)) {
    const text = readFileSync(join(root, file), "utf8");
    expect({ file, exempt: exemptLiterals(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), exempt).size > 3 }).toEqual({ file, exempt: true });
  }
  expect(files.flatMap(file => namings(file, readFileSync(join(root, file), "utf8"), names))).toEqual([]);
});

test("the furnished rooms take these editions: the editions table's order decides, so a change of it shows here", () => {
  const took = (template: "demo" | "small") => {
    const by = new Map(library.catalog.releases.map(r => [r.id, r.asset + "@" + r.version]));
    return Object.fromEntries(newRoom("00000000-0000-4000-8000-0000000000e3", "Room", library.catalog, template).scene.instances.filter(i => !/^floor-box-[2-9]$/.test(i.id)).map(i => [i.id, by.get(i.release)]));
  };
  const shared = { "station-a": "rig-b@1", "station-b": "rig-b@1", "display-a": "floor-display@1", "desk-a": "operator-desk@1",
    "equipment-rack": "equipment-rack@1", "distribution-board": "distribution-board@1", "floor-box-1": "floor-box@1" };
  expect(took("demo")).toEqual({ ...shared, "wall-display": "video-wall@1", "desk-b": "operator-desk@1", "supervisor-desk": "supervisor-desk@1",
    "chair-a": "task-chair@1", "chair-b": "task-chair@1", "chair-s": "task-chair@1" });
  expect(took("small")).toEqual({ ...shared, "wall-display": "wall-display@2" });
});

test("an edition the code has never seen is what its roles say; one the installation does not know is refused", async () => {
  const { createRoomLibrary, releaseInventory } = await import("./room-installed.ts");
  const release = library.catalog.releases.find(r => r.kind === "equipment" && !r.people)!, base = release.modelUrl.replace(/model.glb$/, "");
  const manifest = JSON.parse(library.files.get(base + "manifest.json")!.toString());
  manifest.asset = "kiosk";
  const payload = () => new Map([["model.glb", library.files.get(base + "model.glb")!], ["manifest.json", Buffer.from(JSON.stringify(manifest))]]);
  const pin = "kiosk@7#" + releaseInventory(payload()).digest;
  const open = (roles: string[]) => { const lib = createRoomLibrary({ roles: { kiosk: { roles } } }); lib.install(pin, payload()); return lib.catalog.releases[0]!; };
  expect(open(["display", "wall-mounted"])).toMatchObject({ id: pin, kind: "display", variant: "wall", seat: false });
  expect(open(["desk", "freestanding"])).toMatchObject({ kind: "desk", variant: "freestanding" });
  expect(open(["furniture"]).variant).toBeUndefined();
  expect(() => open(["station"])).toThrow("is missing its seated operator dependency");
  // a seat without what the chair binding reads cannot be sat in, whatever its roles say
  expect(open(["furniture", "seat"])).toMatchObject({ kind: "furniture", seat: false });
  expect(() => open(["wall-mounted"])).toThrow("kiosk@7 is a wall-mounted, which is not a kind this installation places");
  expect(() => createRoomLibrary({ roles: assetRoles() }).install(pin, payload())).toThrow("This installation does not know what kiosk is, so it cannot open kiosk@7");
});

test("every current edition is what its roles promise: a seat can be sat in, and each name its asset gives beside its roles is in its build", () => {
  for (const r of library.catalog.releases.filter(x => !x.retained)) {
    const manifest: Manifest = JSON.parse(library.files.get(r.manifestUrl)!.toString()), members = new Set(r.members.map(m => m.id));
    if (r.roles!.includes("seat")) expect({ edition: r.id, seat: r.seat }).toEqual({ edition: r.id, seat: true });
    if (r.roles!.includes("station")) expect({ edition: r.id, seat: r.seat, people: r.people }).toEqual({ edition: r.id, seat: true, people: true });
    const centre = r.carried?.["display-centre"], located = r.carried?.["located-by"] ?? {};
    if (centre !== undefined) expect({ edition: r.id, centre, member: members.has(centre) }).toEqual({ edition: r.id, centre, member: true });
    for (const [end, keys] of Object.entries(located)) {
      expect({ edition: r.id, end, known: end === "eye" || members.has(end) }).toEqual({ edition: r.id, end, known: true });
      for (const key of keys) expect({ edition: r.id, key, record: !!manifest.parameters[key] }).toEqual({ edition: r.id, key, record: true });
    }
  }
});

test("an asset's editions carry the person packages when its roles say station, whatever its name", () => {
  const carried = peopleFiles("unseen", { unseen: { roles: ["station"] } });
  expect(carried.size).toBeGreaterThan(10);
  expect([...carried.keys()].every(p => p.startsWith("manikin/"))).toBe(true);
  expect(peopleFiles("unseen", { unseen: { roles: ["display", "freestanding"] } }).size).toBe(0);
  expect(peopleFiles("unseen", {}).size).toBe(0);
});

test("a kept build of a version missing from the editions table still opens, with its asset's roles", async () => {
  const { createRoomLibrary, releaseInventory } = await import("./room-installed.ts");
  const release = library.catalog.releases.find(r => r.asset === "wall-display" && !r.retained)!, base = release.modelUrl.replace(/model.glb$/, "");
  const payload = new Map([["model.glb", library.files.get(base + "model.glb")!], ["manifest.json", library.files.get(base + "manifest.json")!]]);
  const lib = createRoomLibrary({ roles: assetRoles() });
  lib.install("wall-display@0#" + releaseInventory(payload).digest, payload);
  expect(lib.catalog.releases[0]).toMatchObject({ kind: "display", variant: "wall", version: "0" });
});
