// The contract probe of `bun run live-apps check`: the framing rule, and the probe against stand-in answers (no network).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FILE, framing, probe } from "./live-apps.ts";
import { checkLiveApps } from "../server/live-apps.ts";

const SITE = "https://synergon.example", settings = checkLiveApps(JSON.parse(readFileSync(FILE, "utf8")), true), app = settings.apps[0]!;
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

describe("probe: the list and the framing header of each app, the demo's pages", () => {
  const answers = (items: unknown, pageHeaders: Record<string, string>, demoHeaders: Record<string, string> = {}) => async (url: string) =>
    url === new URL(app.list!, app.origin).href ? Response.json({ format: "live-surfaces/1", label: "x", items })
      : new Response("<html>", { headers: url.startsWith(app.origin) ? pageHeaders : demoHeaders });
  test("passes when the list is the committed one and the page names the site; an open demo page passes", async () => {
    const lines = await probe(settings, SITE, answers(app.items, { "content-security-policy": "frame-ancestors 'self' " + SITE }));
    expect(lines.filter(l => !l.ok)).toEqual([]);
    expect(lines.length).toBe(2 + new Set((settings.demo ?? []).filter(d => d.url).map(d => d.url)).size);
  });
  test("fails on a changed list, an app page that does not name the site, and a demo page that forbids framing", async () => {
    const changed = [{ ...app.items[0]!, views: app.items[0]!.views.slice(1) }];
    const lines = await probe(settings, SITE, answers(changed, {}, { "x-frame-options": "SAMEORIGIN" }));
    expect(lines[0]).toMatchObject({ ok: false }); expect(lines[0]!.detail).toMatch(/difference\(s\).*refresh/);
    expect(lines[1]).toMatchObject({ ok: false }); expect(lines[1]!.detail).toMatch(/no frame-ancestors/);
    expect(lines.slice(2).every(l => !l.ok && /X-Frame-Options/.test(l.detail))).toBe(true);
  });
  test("a site that is down is a failed line, not a crash", async () => {
    const lines = await probe(settings, SITE, async () => { throw new Error("connection refused"); });
    expect(lines.every(l => !l.ok && l.detail === "connection refused")).toBe(true);
  });
});
