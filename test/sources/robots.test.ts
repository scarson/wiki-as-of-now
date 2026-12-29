// ABOUTME: Tests for reading robots.txt rules that apply to every crawler or to this reader by name.
// ABOUTME: The longest matching rule wins; an allow rule wins a tie, as the robots standard says.
import { describe, expect, it } from "vitest";
import { robotsAllow } from "../../src/sources/robots";

const may = (robots: string, path: string) => robotsAllow(robots, "public-page-reader", path);

describe("robotsAllow", () => {
  it("allows everything when no rule applies", () => {
    expect(may("", "/a")).toBe(true);
    expect(may("User-agent: otherbot\nDisallow: /", "/a")).toBe(true);
    expect(may("User-agent: *\nDisallow:", "/a")).toBe(true);
  });
  it("honours rules for every crawler", () => {
    expect(may("User-agent: *\nDisallow: /private/", "/private/x")).toBe(false);
    expect(may("User-agent: *\nDisallow: /private/", "/public")).toBe(true);
  });
  it("prefers the group that names this reader", () => {
    const r = "User-agent: *\nDisallow: /\n\nUser-agent: Public-Page-Reader\nDisallow: /x";
    expect(may(r, "/a")).toBe(true);
    expect(may(r, "/x/1")).toBe(false);
  });
  it("takes several names, and is refused when any of them is refused", () => {
    const r = "User-agent: ClaudeBot\nDisallow: /\n\nUser-agent: *\nAllow: /";
    expect(robotsAllow(r, ["public-page-reader", "claudebot"], "/a")).toBe(false);
    expect(robotsAllow(r, ["public-page-reader", "otherbot"], "/a")).toBe(true);
  });
  it("lets the longest rule win, and allow win a tie", () => {
    const r = "User-agent: *\nDisallow: /a\nAllow: /a/open\nDisallow: /t\nAllow: /t";
    expect(may(r, "/a/open/1")).toBe(true);
    expect(may(r, "/a/shut")).toBe(false);
    expect(may(r, "/t")).toBe(true);
  });
  it("reads grouped agents, comments, wildcards and end anchors", () => {
    const r = "User-agent: a\nUser-agent: * # all\nDisallow: /*.pdf$\nDisallow: /q?*id=";
    expect(may(r, "/x/y.pdf")).toBe(false);
    expect(may(r, "/x/y.pdf.html")).toBe(true);
    expect(may(r, "/q?a=1&id=2")).toBe(false);
  });
  it("stays fast on a hostile pattern", () => {
    const t = Date.now();
    may(`User-agent: *\nDisallow: /${"*a".repeat(200)}$`, "/" + "a".repeat(5000));
    expect(Date.now() - t).toBeLessThan(500);
  });
});
