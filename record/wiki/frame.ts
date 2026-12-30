// ABOUTME: Lists articles about projects from Wikipedia's dated categories, with the category that named each one.
// ABOUTME: Usage: node --import ./record/wiki/ts-resolve.mjs record/wiki/frame.ts FIRST_YEAR LAST_YEAR OUT.jsonl CACHE_DIR
import { writeFileSync } from "node:fs";
import { MediaWiki } from "./mediawiki";

const [first, last, outFile, cacheDir] = process.argv.slice(2);
if (!cacheDir) throw new Error("usage: frame.ts FIRST_YEAR LAST_YEAR OUT.jsonl CACHE_DIR");

const YEARLY = ["Infrastructure completed in", "Buildings and structures completed in", "Railway stations opened in", "Railway lines opened in",
  "Sports venues completed in", "Bridges completed in", "Dams completed in", "Tunnels completed in", "Airports established in", "Energy infrastructure completed in",
  "Hospital buildings completed in", "Museums established in", "Spacecraft launched in", "Ships launched in", "Roads opened in", "Skyscrapers completed in",
  "Office buildings completed in", "Hotel buildings completed in", "Shopping malls established in", "Amusement rides introduced in", "Library buildings completed in"];
/** Old or ruined things, people's works and list-like branches that hold no projects. */
const SKIP = /demolish|disestablish|destroyed|monuments and memorials|sculptures|works|paintings|by country$|lists? of|templates|stubs|video games|films|houses/i;
const MAX_DEPTH = 3;

interface Member { ns: number; title: string }
const wiki = new MediaWiki(cacheDir);

async function members(category: string): Promise<Member[]> {
  const out: Member[] = [];
  let more: Record<string, string> = {};
  do {
    const body = await wiki.call({ action: "query", list: "categorymembers", cmtitle: `Category:${category}`, cmlimit: "500", cmtype: "page|subcat", ...more });
    out.push(...((body.query as { categorymembers?: Member[] } | undefined)?.categorymembers ?? []));
    more = (body.continue as Record<string, string> | undefined) ?? {};
  } while (Object.keys(more).length > 0);
  return out;
}

const found = new Map<string, { title: string; year: number; root: string; category: string }>();
for (let year = Number(first); year <= Number(last); year++) {
  const seen = new Set<string>();
  // Narrow categories are read first so an article keeps its most telling root.
  for (const root of [...YEARLY].reverse()) {
    let level = [`${root} ${year}`];
    for (let depth = 0; depth <= MAX_DEPTH && level.length > 0; depth++) {
      const next: string[] = [];
      for (const category of level) {
        if (seen.has(category)) continue;
        seen.add(category);
        for (const m of await members(category)) {
          if (m.ns === 14) {
            const name = m.title.replace(/^Category:/, "");
            if (!SKIP.test(name) && name.includes(String(year))) next.push(name);
          } else if (m.ns === 0 && !/^(?:List of|Lists of|\d{4} in )/.test(m.title)) {
            const key = `${m.title}`;
            if (!found.has(key)) found.set(key, { title: m.title, year, root, category });
          }
        }
      }
      level = next;
    }
  }
  console.log(`${year}: ${found.size} articles so far, ${wiki.requests} requests`);
}
writeFileSync(outFile, [...found.values()].map(x => JSON.stringify(x)).join("\n") + "\n");
