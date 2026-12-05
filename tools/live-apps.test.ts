// The contract probe of `bun run live-apps check`: the framing rule, and the probe against stand-in answers (no network).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FILE, framing, probe } from "./live-apps.ts";
import { checkLiveApps } from "../server/live-apps.ts";

const SITE = "https://synergon.example", all = checkLiveApps(JSON.parse(readFileSync(FILE, "utf8")), true), app = all.apps[0]!;
const settings = { ...all, apps: [app] };
const csp = (value: string) => new Headers({ "content-security-policy": value });

describe("framing: may this site frame the page?", () => {
  test("named by an exact origin, a port wildcard, a scheme or *", () => {
    expect(framing(csp("default-src 'self'; frame-ancestors 'self' " + SITE), SITE)).toBe("named");
    expect(framing(csp("frame-ancestors 'self' http://127.0.0.1:*"), "http://127.0.0.1:4173")).toBe("named");
    expect(framing(csp("frame-ancestors https:"), SITE)).toBe("named");
    expect(framing(csp("frame-ancestors *"), SITE)).toBe("named");
  });
  test("not named: another origin, 'self' alone, or one of two policies", () => {
    expect(framing(csp("frame-ancestors 'self' https://other.example"), SITE)).toMatch(/does not name/);
    expect(framing(csp("frame-ancestors 'self'"), SITE)).toMatch(/does not name/);
    expect(framing(csp("frame-ancestors " + SITE + ", frame-ancestors 'none'"), SITE)).toMatch(/does not name/);
  });
  test("without frame-ancestors: X-Frame-Options forbids, nothing at all is open; frame-ancestors overrides X-Frame-Options", () => {
    expect(framing(new Headers({ "x-frame-options": "DENY" }), SITE)).toBe("X-Frame-Options: DENY");
    expect(framing(new Headers({ "content-security-policy": "default-src 'self'" }), SITE)).toBe("open");
    expect(framing(new Headers({ "content-security-policy": "frame-ancestors " + SITE, "x-frame-options": "DENY" }), SITE)).toBe("named");
  });
});

describe("probe: the list and the framing header of each app", () => {
  const answers = (items: unknown, pageHeaders: Record<string, string>) => async (url: string) =>
    url === new URL(app.list!, app.origin).href ? Response.json({ format: "live-surfaces/1", label: "x", items })
      : new Response("<html>", { headers: pageHeaders });
  test("passes when the list is the committed one and the page names the site", async () => {
    const lines = await probe(settings, SITE, answers(app.items, { "content-security-policy": "frame-ancestors 'self' " + SITE }));
    expect(lines.filter(l => !l.ok)).toEqual([]);
    expect(lines.length).toBe(2);
  });
  test("fails on a changed list (a view or the runs path) and an app page that does not name the site", async () => {
    const changed = [{ ...app.items[0]!, runs: "/elsewhere", views: app.items[0]!.views.slice(1) }];
    const lines = await probe(settings, SITE, answers(changed, {}));
    expect(lines[0]).toMatchObject({ ok: false }); expect(lines[0]!.detail).toMatch(/runs: .*elsewhere.*difference\(s\).*refresh|difference\(s\).*runs.*refresh/);
    expect(lines[1]).toMatchObject({ ok: false }); expect(lines[1]!.detail).toMatch(/no frame-ancestors/);
  });
  test("a site that is down is a failed line, not a crash", async () => {
    const lines = await probe(settings, SITE, async () => { throw new Error("connection refused"); });
    expect(lines.every(l => !l.ok && l.detail === "connection refused")).toBe(true);
  });
});
