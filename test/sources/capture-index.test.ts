// ABOUTME: Tests for locating index blocks and reading page captures out of them.
// ABOUTME: Uses a small hand-built cluster file so block-boundary cases are explicit.
import { describe, expect, it } from "vitest";
import { ClusterIndex, capturesFor, joinRanges } from "../../src/sources/capture-index";

const idx = [
  "com,a)/ 20260101000000\tcdx-00000.gz\t0\t10\t1",
  "com,b)/x 20260101000000\tcdx-00000.gz\t10\t20\t2",
  "com,b)/x 20260103000000\tcdx-00000.gz\t30\t5\t3",
  "com,d)/ 20260101000000\tcdx-00001.gz\t0\t7\t4",
].join("\n") + "\n";
const cluster = new ClusterIndex(Buffer.from(idx));

describe("ClusterIndex.blocksFor", () => {
  it("returns the one block whose range covers the key", () => {
    expect(cluster.blocksFor("com,a)/zzz").map((b) => b.offset)).toEqual([0]);
    expect(cluster.blocksFor("com,z)/").map((b) => [b.file, b.offset, b.length])).toEqual([["cdx-00001.gz", 0, 7]]);
  });
  it("returns every block that may hold a key spanning a block boundary", () => {
    expect(cluster.blocksFor("com,b)/x").map((b) => b.offset)).toEqual([0, 10, 30]);
  });
  it("returns nothing for a key before the first block", () => {
    expect(cluster.blocksFor("aaa)/")).toEqual([]);
  });
});

describe("capturesFor", () => {
  const block = [
    'com,a)/ 20260101000000 {"url": "https://a.com/", "status": "301", "mime-detected": "text/html", "length": "9", "offset": "1", "filename": "f1"}',
    'com,a)/ 20260102000000 {"url": "https://a.com/", "status": "200", "mime": "text/html", "mime-detected": "text/html", "length": "9", "offset": "2", "filename": "f2"}',
    'com,a)/b 20260102000000 {"url": "https://a.com/b", "status": "200", "mime": "text/html", "length": "9", "offset": "3", "filename": "f3"}',
  ].join("\n");
  it("matches the whole key only and keeps the status", () => {
    const found = capturesFor(block, new Set(["com,a)/"]));
    expect(found.get("com,a)/")).toEqual([
      { url: "https://a.com/", timestamp: "20260101000000", status: 301, mime: "text/html", filename: "f1", offset: 1, length: 9 },
      { url: "https://a.com/", timestamp: "20260102000000", status: 200, mime: "text/html", filename: "f2", offset: 2, length: 9 },
    ]);
    expect(found.size).toBe(1);
  });
});

describe("joinRanges", () => {
  const b = (offset: number, length: number, file = "f") => ({ file, offset, length });
  it("reads near neighbours in one request and keeps distant ones apart", () => {
    const joined = joinRanges([b(100, 10), b(0, 10), b(20, 5), b(0, 10, "g")], { gap: 15, span: 1000 });
    expect(joined.map((j) => [j.file, j.offset, j.length, j.blocks.map((x) => x.offset)])).toEqual([
      ["f", 0, 25, [0, 20]],
      ["f", 100, 10, [100]],
      ["g", 0, 10, [0]],
    ]);
  });
  it("starts a new request rather than exceed the span", () => {
    expect(joinRanges([b(0, 10), b(10, 10), b(20, 10)], { gap: 5, span: 20 }).map((j) => j.length)).toEqual([20, 10]);
  });
});
