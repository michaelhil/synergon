// One port, one server (B4): a second server on a port that is taken must fail, and a restart must get the port back at once,
// also with clients still connected (what every restart of `bun run serve` is).
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveRoom } from "./room-serve.ts";
import { startServer } from "./serve.ts";
process.env.SYNERGON_DEMO_CONTENT ??= "off";

const dir = mkdtempSync(join(tmpdir(), "serve-port-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const room = (port: number, name: string) => serveRoom({ port, dataDir: join(dir, name), emptyLibrary: true });
const message = (p: Promise<unknown>) => p.then(() => "it started", (e) => `${e.code ?? ""} ${e.message}`);

test("bun run serve: a second server on the port fails, a restart works with open streams", async () => {
  let a = await room(0, "a"); const port = Number(a.url.port);
  expect(await message(room(port, "b"))).toContain("EADDRINUSE");
  for (let i = 0; i < 5; i++) {
    const held = Array.from({ length: 5 }, () => fetch(`${a.url.origin}/`, { headers: { connection: "keep-alive" } }).then((r) => r.text()).catch(() => ""));
    await Promise.all(held);
    a.close(); a = await room(port, "a");
    expect((await fetch(a.url.origin + "/")).status).toBe(200);
  }
  a.close();
}, 120_000);

test("the render harness's server: the same", async () => {
  const a = await startServer({ port: 0, data: false });
  expect(await message(startServer({ port: a.port, data: false }))).toContain("EADDRINUSE");
  a.stop(); const b = await startServer({ port: a.port, data: false }); b.stop();
}, 120_000);
