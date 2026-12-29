// ABOUTME: Tests for turning a page address into the sort key used by the Common Crawl index.
// ABOUTME: Expected keys follow the canonical form published in cdx index files.
import { describe, expect, it } from "vitest";
import { toSurt } from "../../src/sources/surt";

describe("toSurt", () => {
  it.each([
    ["https://www.Example.com/", "com,example)/"],
    ["http://example.com", "com,example)/"],
    ["https://www2.example.co.uk/News/Item.html", "uk,co,example)/news/item.html"],
    ["https://news.example.com/a/b/", "com,example,news)/a/b"],
    ["https://example.com/a?b=2&a=1", "com,example)/a?a=1&b=2"],
    ["https://example.com/a?", "com,example)/a"],
    ["https://example.com:443/a#part", "com,example)/a"],
    ["https://example.com:8080/a", "com,example:8080)/a"],
    ["https://example.com/a/../b/./c", "com,example)/b/c"],
    ["https://example.com/a?jsessionid=0123456789abcdefABCDEF0123456789&x=1", "com,example)/a?x=1"],
    ["https://1.2.3.4/x", "1,2,3,4)/x".split(")")[0].split(",").reverse().join(",") + ")/x"],
  ])("%s", (url, key) => expect(toSurt(url)).toBe(key));

  it("returns null for anything that is not a web address", () => {
    expect(toSurt("ftp://example.com/a")).toBeNull();
    expect(toSurt("not a url")).toBeNull();
  });
});
