// ABOUTME: Converts a page address to the reversed-host sort key that Common Crawl's index files are ordered by.
// ABOUTME: Deterministic; two spellings of one address (scheme, www, query order) give the same key.

const SESSION_PARAMETER =
  /^(?:jsessionid=[0-9a-z]{32}|phpsessid=[0-9a-z]{32}|sid=[0-9a-z]{32}|aspsessionid[a-z]{8}=[a-z]{24}|cfid=[^&]+|cftoken=[^&]+)$/i;

/** Decodes repeated percent-encoding, then re-encodes only what the index encodes. */
function canonicalEscapes(s: string): string {
  let bytes = Buffer.from(s, "utf8").toString("latin1");
  for (let i = 0; i < 5 && /%[0-9a-f]{2}/i.test(bytes); i++) {
    bytes = bytes.replace(/%([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  }
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i);
    out += c <= 0x20 || c >= 0x7f || c === 0x23 || c === 0x25 ? "%" + c.toString(16).padStart(2, "0") : bytes[i];
  }
  return out;
}

export function toSurt(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\d*\./, "").replace(/\.$/, "");
  if (!host) return null;
  const port = u.port ? `:${u.port}` : "";
  const reversed = host.split(".").reverse().join(",");

  let path = canonicalEscapes(u.pathname)
    .replace(/;jsessionid=[0-9a-z]{32}$/i, "")
    .replace(/\/{2,}/g, "/")
    .toLowerCase();
  if (path.length > 1) path = path.replace(/\/$/, "");

  const query = canonicalEscapes(u.search.replace(/^\?/, ""))
    .split("&")
    .filter((p) => p !== "" && !SESSION_PARAMETER.test(p))
    .map((p) => p.toLowerCase())
    .sort()
    .join("&");
  return `${reversed}${port})${path || "/"}${query ? `?${query}` : ""}`;
}
