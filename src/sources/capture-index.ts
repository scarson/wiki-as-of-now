// ABOUTME: Finds which compressed index block covers a page key, and reads that page's captures out of the block.
// ABOUTME: Pure over in-memory data; the caller fetches the cluster file and the blocks.

export interface IndexBlock {
  file: string;
  offset: number;
  length: number;
}

export interface Capture {
  /** Address as crawled, which can differ from the one asked for in scheme, www or letter case. */
  url: string;
  /** yyyymmddhhmmss, UTC. */
  timestamp: string;
  status: number;
  mime: string;
  filename: string;
  offset: number;
  length: number;
}

const NEWLINE = 10;

/** One crawl's block directory: a sorted text file whose lines name each block's first key. */
export class ClusterIndex {
  constructor(private readonly data: Buffer) {}

  private lineStart(i: number): number {
    return i <= 0 ? 0 : this.data.lastIndexOf(NEWLINE, i - 1) + 1;
  }

  private lineEnd(start: number): number {
    const e = this.data.indexOf(NEWLINE, start);
    return e < 0 ? this.data.length : e;
  }

  private blockAt(start: number): IndexBlock {
    const [, file, offset, length] = this.data.toString("latin1", start, this.lineEnd(start)).split("\t");
    return { file, offset: Number(offset), length: Number(length) };
  }

  /** Every block that may hold `surt`: the last one starting before it, plus any that start with it. */
  blocksFor(surt: string): IndexBlock[] {
    const target = Buffer.from(surt + " ", "latin1");
    // Smallest line start whose text is >= target.
    let lo = 0;
    let hi = this.data.length;
    while (lo < hi) {
      const start = this.lineStart((lo + hi) >>> 1);
      const end = this.lineEnd(start);
      if (this.data.compare(target, 0, target.length, start, Math.min(end, start + target.length)) < 0) lo = end + 1;
      else hi = start;
    }
    const out: IndexBlock[] = [];
    if (lo > 0) out.push(this.blockAt(this.lineStart(Math.min(lo, this.data.length) - 1)));
    for (let at = lo; at < this.data.length; at = this.lineEnd(at) + 1) {
      if (this.data.compare(target, 0, target.length, at, Math.min(this.data.length, at + target.length)) !== 0) break;
      out.push(this.blockAt(at));
    }
    return out;
  }
}

export interface JoinedRange extends IndexBlock {
  blocks: IndexBlock[];
}

/**
 * Groups blocks into fewer, longer reads. The archive limits requests per second, not bytes,
 * so reading across a gap of up to `gap` bytes is cheaper than asking twice.
 */
export function joinRanges(blocks: readonly IndexBlock[], limits: { gap: number; span: number }): JoinedRange[] {
  const sorted = [...blocks].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.offset - b.offset));
  const out: JoinedRange[] = [];
  for (const block of sorted) {
    const last = out.at(-1);
    const end = block.offset + block.length;
    if (last && last.file === block.file && block.offset - (last.offset + last.length) <= limits.gap && end - last.offset <= limits.span) {
      last.length = end - last.offset;
      last.blocks.push(block);
    } else out.push({ ...block, blocks: [block] });
  }
  return out;
}

/** Captures in one decompressed block for each wanted key. Keys with none are absent. */
export function capturesFor(block: string, wanted: ReadonlySet<string>): Map<string, Capture[]> {
  const out = new Map<string, Capture[]>();
  let at = 0;
  while (at < block.length) {
    let end = block.indexOf("\n", at);
    if (end < 0) end = block.length;
    const keyEnd = block.indexOf(" ", at);
    if (keyEnd > 0 && keyEnd < end) {
      const key = block.slice(at, keyEnd);
      if (wanted.has(key)) {
        const json = JSON.parse(block.slice(keyEnd + 16, end)) as Record<string, string>;
        const list = out.get(key) ?? [];
        list.push({
          url: json.url,
          timestamp: block.slice(keyEnd + 1, keyEnd + 15),
          status: Number(json.status) || 0,
          mime: json["mime-detected"] ?? json.mime ?? "",
          filename: json.filename,
          offset: Number(json.offset),
          length: Number(json.length),
        });
        out.set(key, list);
      }
    }
    at = end + 1;
  }
  return out;
}
