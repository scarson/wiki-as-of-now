// ABOUTME: Tests which candidate URLs may be rendered as links on the show-your-work page.
// ABOUTME: A malformed proposal can be any text, which as an href would lead into this app or run a script.
import { describe, it, expect } from "vitest";
import { isWebAddress } from "../../src/app/web-address";

describe("isWebAddress", () => {
  it("accepts http and https addresses in any letter case", () => {
    for (const url of ["https://example.com/a", "http://example.com/b", "HTTPS://EXAMPLE.COM"]) {
      expect(isWebAddress(url)).toBe(true);
    }
  });

  it("refuses everything else", () => {
    for (const url of ["", "not a url", "javascript:alert(1)", "/relative", "//example.com", " https://example.com", "ftp://example.com"]) {
      expect(isWebAddress(url)).toBe(false);
    }
  });
});
