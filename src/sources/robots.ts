// ABOUTME: Decides whether a site's robots.txt lets this reader open a path.
// ABOUTME: Linear matching without regular expressions, because the rules are untrusted text.

interface Rule { allow: boolean; path: string }

/** Matches a robots path pattern: `*` is any run of characters and a final `$` anchors the end. */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    const last = i === parts.length - 1;
    const found = last && anchored ? path.length - parts[i].length : path.indexOf(parts[i], at);
    if (found < at || !path.startsWith(parts[i], found)) return false;
    at = found + parts[i].length;
  }
  return !anchored || at === path.length;
}

/** Names an AI-assisted reader answers to: a site that turns any of them away has turned this reader away. */
export const READER_NAMES = ["public-page-reader", "claudebot", "claude-user", "claude-searchbot", "claude-web", "anthropic-ai"];

export function robotsAllow(robots: string, names: string | string[], path: string): boolean {
  if (Array.isArray(names)) return names.every((n) => robotsAllow(robots, n, path));
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open = false;
  for (const raw of robots.slice(0, 500_000).split(/\r?\n|\r/)) {
    const line = raw.split("#", 1)[0];
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1].agents.push(value.toLowerCase());
      open = true;
    } else if (field === "allow" || field === "disallow") {
      open = false;
      if (value && groups.length > 0) groups[groups.length - 1].rules.push({ allow: field === "allow", path: value });
    }
  }
  const name = names.toLowerCase();
  const named = groups.filter((g) => g.agents.includes(name));
  const applying = (named.length > 0 ? named : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  let best: Rule | null = null;
  for (const r of applying) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best?.allow ?? true;
}
