// ABOUTME: Small read-only MediaWiki client for revision lists and dated page text, following Wikimedia's etiquette.
// ABOUTME: Named User-Agent, maxlag, Retry-After back-off, batched ids and a disk cache so nothing is fetched twice.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Revision } from "./extract";

export type PagedRevision = Revision & { pageId: number };
export interface RevisionStub { id: number; timestamp: string }
type Json = Record<string, unknown>;
export type FetchLike = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

const USER_AGENT = "open-promise-record/0.1 (read-only research; page-history study)";
const IDS_PER_REQUEST = 50;
const TITLES_PER_REQUEST = 20;
const MAX_TRIES = 10;
const MAX_WAIT_S = 60;

interface RawRevision { revid: number; timestamp: string; slots?: { main?: { content?: string } } }
interface RawPage { pageid?: number; title?: string; missing?: boolean; revisions?: RawRevision[] }

export class MediaWiki {
  requests = 0;
  refused = 0;
  private cacheDir: string;
  private fetchImpl: FetchLike;
  private sleep: (ms: number) => Promise<void>;
  private host = "https://en.wikipedia.org";

  constructor(cacheDir: string, fetchImpl: FetchLike = fetch, sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))) {
    this.cacheDir = cacheDir;
    this.fetchImpl = fetchImpl;
    this.sleep = sleep;
    mkdirSync(cacheDir, { recursive: true });
  }

  async call(params: Record<string, string>): Promise<Json> {
    const query = new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params });
    query.sort();
    const url = `${this.host}/w/api.php?${query}`;
    const key = createHash("sha256").update(url).digest("hex");
    const file = join(this.cacheDir, key.slice(0, 2), `${key}.json.gz`);
    if (existsSync(file)) return JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Json;
    for (let attempt = 0; ; attempt++) {
      this.requests++;
      let wait = Math.min(2 ** attempt, MAX_WAIT_S) * 1000;
      let failure: string;
      try {
        const res = await this.fetchImpl(url, { headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip" } });
        const retry = Number(res.headers.get("retry-after"));
        if (retry > 0) wait = Math.max(wait, retry * 1000);
        if (res.ok) {
          const body = (await res.json()) as Json & { error?: { code: string } };
          if (!body.error) {
            mkdirSync(join(this.cacheDir, key.slice(0, 2)), { recursive: true });
            writeFileSync(`${file}.part`, gzipSync(JSON.stringify(body)));
            renameSync(`${file}.part`, file);
            return body;
          }
          if (body.error.code !== "maxlag" && body.error.code !== "ratelimited") throw new Fatal(`API error ${body.error.code}`);
          failure = body.error.code;
        } else {
          failure = `HTTP ${res.status}`;
          this.refused++;
          if (res.status < 500 && res.status !== 429) throw new Fatal(failure);
        }
      } catch (e) {
        if (e instanceof Fatal) throw e;
        failure = String(e);
      }
      if (attempt >= MAX_TRIES - 1) throw new Error(`gave up after ${attempt + 1} tries: ${failure}`);
      await this.sleep(wait);
    }
  }

  private async pages(params: Record<string, string>): Promise<RawPage[]> {
    const out: RawPage[] = [];
    let more: Record<string, string> = {};
    do {
      const body = await this.call({ action: "query", prop: "revisions", redirects: "1", ...params, ...more });
      out.push(...((body.query as { pages?: RawPage[] } | undefined)?.pages ?? []));
      more = (body.continue as Record<string, string> | undefined) ?? {};
    } while (Object.keys(more).length > 0);
    return out;
  }

  /** Ids and times, oldest first, up to the end of month `until` (YYYY-MM) when given. */
  async list(title: string, until: string | null = null): Promise<RevisionStub[]> {
    const end: Record<string, string> = until ? { rvend: `${until}-28T23:59:59Z` } : {};
    const pages = await this.pages({ titles: title, rvprop: "ids|timestamp", rvlimit: "500", rvdir: "newer", ...end });
    return pages.flatMap(p => p.revisions ?? []).map(r => ({ id: r.revid, timestamp: r.timestamp }))
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  /** The newest text of many articles, keyed by the title that was asked for. */
  async newest(titles: string[]): Promise<Map<string, PagedRevision>> {
    const out = new Map<string, PagedRevision>();
    for (let i = 0; i < titles.length; i += TITLES_PER_REQUEST) {
      const asked = titles.slice(i, i + TITLES_PER_REQUEST);
      const renamed = new Map<string, string>();
      let more: Record<string, string> = {};
      const byTitle = new Map<string, PagedRevision>();
      do {
        const body = await this.call({ action: "query", prop: "revisions", redirects: "1", titles: asked.join("|"), rvprop: "ids|timestamp|content", rvslots: "main", ...more });
        const q = (body.query ?? {}) as { pages?: RawPage[]; normalized?: Rename[]; redirects?: Rename[] };
        for (const r of [...(q.normalized ?? []), ...(q.redirects ?? [])]) renamed.set(r.from, r.to);
        for (const p of q.pages ?? []) {
          const r = p.revisions?.[0], text = r?.slots?.main?.content;
          if (p.title && r && text !== undefined) byTitle.set(p.title, { pageId: p.pageid ?? 0, id: r.revid, timestamp: r.timestamp, wikitext: text });
        }
        more = (body.continue as Record<string, string> | undefined) ?? {};
      } while (Object.keys(more).length > 0);
      for (const t of asked) {
        let name = t;
        for (let hop = 0; hop < 3 && renamed.has(name); hop++) name = renamed.get(name)!;
        const r = byTitle.get(name);
        if (r) out.set(t, r);
      }
    }
    return out;
  }

  async contents(ids: number[]): Promise<Revision[]> {
    const out: Revision[] = [];
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
      const { redirects: _unused, ...params } = { redirects: "", revids: ids.slice(i, i + IDS_PER_REQUEST).join("|"), rvprop: "ids|timestamp|content", rvslots: "main" };
      for (const p of await this.pages(params)) {
        for (const r of p.revisions ?? []) {
          const text = r.slots?.main?.content;
          if (text !== undefined) out.push({ id: r.revid, timestamp: r.timestamp, wikitext: text });
        }
      }
    }
    return out;
  }
}

interface Rename { from: string; to: string }

class Fatal extends Error {}

/** About when a page was created, from its id, using `table` rows of [page id, YYYY-MM] in id order. */
export function createdAbout(pageId: number, table: [number, string][]): string {
  let month = table[0][1];
  for (const [id, m] of table) if (id <= pageId) month = m;
  return month;
}

/** The first revision of every quarter up to `until` (YYYY-MM), plus the very first, capped by thinning evenly. */
export function sampleRevisions(all: RevisionStub[], until: string | null, cap = 60): RevisionStub[] {
  const seen = new Set<string>();
  const picked = all.filter(r => {
    if (until && r.timestamp.slice(0, 7) > until) return false;
    const quarter = `${r.timestamp.slice(0, 4)}-${Math.floor((Number(r.timestamp.slice(5, 7)) - 1) / 3)}`;
    return seen.has(quarter) ? false : (seen.add(quarter), true);
  });
  if (picked.length <= cap) return picked;
  return Array.from({ length: cap }, (_, i) => picked[Math.round((i * (picked.length - 1)) / (cap - 1))]);
}
