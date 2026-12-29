// ABOUTME: Browses the ranked list of expired claims: loads shards on demand, filters, finds articles, opens one claim.
// ABOUTME: All list text is untrusted data and only ever reaches the page through textContent.
{
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  };
  const num = (n) => Number(n).toLocaleString("en-US");
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = (n) => { const s = String(n).replaceAll("-", ""); return `${+s.slice(6, 8)} ${MONTHS[+s.slice(4, 6) - 1]} ${s.slice(0, 4)}`; };
  const fold = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const PAGE = 40, PER_ARTICLE = 3, SHARDS_PER_SEARCH = 4;
  const KIND = ["Still written as future", "Old “as of” value", "Past or unclear plan", "Old, may still hold"];
  // Count tables are indexed by kind, plus HUMAN for human-only articles, plus SOURCED for a checked source.
  const HUMAN = 4, SOURCED = 8;
  // Field positions in the packed rows, as written by build-list.ts.
  const A = { title: 0, id: 1, rev: 2, views: 3, flags: 4, about: 5, claims: 6 };
  const C = { kind: 0, cueAt: 1, cueLen: 2, dateAt: 3, dateLen: 4, due: 5, text: 6, heading: 7, rule: 8, index: 9, tagged: 10, sources: 11 };

  let M = null;
  const starts = [];
  const cache = new Map();
  const wide = matchMedia("(min-width:1000px)");

  async function unpack(file) {
    if (cache.has(file)) return cache.get(file);
    const job = (async () => {
      const r = await fetch(file);
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      if (M.encoding === "plain") return r.json();
      let bytes;
      if (M.encoding === "binary") bytes = new Uint8Array(await r.arrayBuffer());
      else {
        const s = atob((await r.json()).gz);
        bytes = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      }
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
    })();
    cache.set(file, job);
    job.catch(() => cache.delete(file));
    return job;
  }

  // ------------------------------------------------------------ filters
  const F = { kinds: [true, true, false, false], sourced: false, human: false, from: 0, to: 9999, text: "", article: null };
  try { Object.assign(F, JSON.parse(localStorage.getItem("wan-filters") ?? "{}"), { text: "", article: null, human: false }); } catch { /* start fresh */ }
  F.kinds = [0, 1, 2, 3].map((k) => F.kinds[k] ?? false);
  const remember = () => { try { localStorage.setItem("wan-filters", JSON.stringify({ kinds: F.kinds, sourced: F.sourced, from: F.from, to: F.to })); } catch { /* not kept */ } };

  const combos = () => {
    const out = [];
    for (let k = 0; k < HUMAN; k++) if (F.kinds[k]) for (const s of F.sourced ? [SOURCED] : [0, SOURCED]) out.push(k + (F.human ? HUMAN : 0) + s);
    return out;
  };
  const inYears = (y) => y >= F.from && y <= F.to;
  const expected = () => {
    const c = combos();
    let n = 0;
    for (const [y, counts] of Object.entries(M.years)) if (inYears(+y)) for (const i of c) n += counts[i];
    return n;
  };
  const wanted = (a, words) => {
    if ((a[A.flags] !== 0) !== F.human && !F.article) return [];
    return a[A.claims].filter((c) => {
      if (F.article) return true;
      if (!F.kinds[c[C.kind]] || (F.sourced && !c[C.sources]) || !inYears(Math.floor(c[C.due] / 10000))) return false;
      if (!words.length) return true;
      const t = fold(`${a[A.title]} ${c[C.text]}`);
      return words.every((w) => t.includes(w));
    });
  };

  // ------------------------------------------------------------ the list
  let run = 0;            // a newer run cancels older ones
  let at = null;          // {shard, article} to read next
  let shown = 0, searched = 0, selected = null;

  async function restart() {
    run++;
    at = { shard: 0, article: 0 };
    shown = 0; searched = 0;
    $("rows").replaceChildren();
    close();
    $("clear-article").hidden = !F.article;
    if (F.article) $("clear-article").textContent = "Back to the whole list";
    $("lane-note").hidden = !F.human || Boolean(F.article);
    await more();
  }

  async function more() {
    const mine = run;
    $("more").hidden = true;
    const words = fold(F.text).split(/\s+/).filter(Boolean);
    const c = combos();
    const target = shown + PAGE;
    let opened = 0;
    const box = document.createDocumentFragment();
    try {
      if (F.article) {
        const list = await unpack(M.shards[F.article.shard].file);
        if (mine !== run) return;
        const i = list.findIndex((a) => a[A.title] === F.article.title);
        if (i >= 0) { shown = list[i][A.claims].length; box.append(articleNode(list[i], list[i][A.claims], starts[F.article.shard] + i, true)); }
        at.shard = M.shards.length;
      }
      while (at.shard < M.shards.length && shown < target && !(words.length && opened >= SHARDS_PER_SEARCH)) {
        const s = M.shards[at.shard];
        const here = c.reduce((n, i) => n + s.counts[i], 0);
        if (!here || s.years[1] < F.from || s.years[0] > F.to) { at = { shard: at.shard + 1, article: 0 }; continue; }
        if (!shown || words.length) $("count").textContent = words.length ? `Reading sentences: ${num(searched)} so far…` : "Loading the list…";
        const list = await unpack(s.file);
        if (mine !== run) return;
        for (; at.article < list.length && shown < target; at.article++) {
          const hits = wanted(list[at.article], words);
          if (hits.length) { shown += hits.length; box.append(articleNode(list[at.article], hits, starts[at.shard] + at.article, false)); }
        }
        if (at.article >= list.length) { searched += here; opened++; at = { shard: at.shard + 1, article: 0 }; }
      }
    } catch (e) {
      if (mine !== run) return;
      $("count").textContent = "Part of the list did not load. Check your connection, then try again.";
      $("more").textContent = "Try again"; $("more").hidden = false;
      console.error(e);
      return;
    }
    $("rows").append(box);
    const done = at.shard >= M.shards.length;
    const total = expected();
    if (F.article) $("count").textContent = shown ? `${num(shown)} on ${F.article.title}` : "That article is no longer on the list.";
    else if (words.length) $("count").textContent = `${num(shown)} found ${done ? `in all ${num(total)} sentences` : `in the ${num(Math.min(searched, total))} read so far, of ${num(total)}`}`;
    else $("count").textContent = total ? `${num(Math.min(shown, total))} of ${num(total)} sentences, most-read articles first` : "Nothing matches these filters.";
    $("more").textContent = words.length ? "Search further" : "Show more";
    $("more").hidden = done;
  }

  function marked(c) {
    const t = c[C.text];
    const spans = [[c[C.cueAt], c[C.cueLen]], [c[C.dateAt], c[C.dateLen]]].filter(([i, n]) => i >= 0 && n > 0).sort((a, b) => a[0] - b[0]);
    const out = [];
    let i = 0;
    for (const [s, n] of spans) {
      if (s < i) continue;
      out.push(t.slice(i, s), el("mark", {}, t.slice(s, s + n)));
      i = s + n;
    }
    out.push(t.slice(i));
    return out;
  }

  function articleNode(a, claims, rank, all) {
    const box = el("div", { class: "art" },
      el("h2", {}, a[A.title]),
      el("p", {}, M.readersKnown && el("span", { class: "reads" }, `${num(a[A.views])} readers a month`), M.readersKnown && a[A.about] ? ". " : "", a[A.about]));
    const add = (list) => list.map((c) => {
      const b = el("button", { class: "claim", type: "button", id: `c-${a[A.id]}-${c[C.index]}`, "aria-expanded": "false" },
        el("span", {}, marked(c)),
        el("small", {},
          el("span", { class: "pill r" }, `${c[C.kind] === 1 || c[C.kind] === 3 ? "as of" : "due"} ${String(c[C.due]).slice(0, 4)}`), KIND[c[C.kind]],
          c[C.sources] && el("span", { class: "pill g" }, c[C.sources].some((s) => s[0] === 1) ? "source may settle it" : c[C.sources].some((s) => s[0] === 2) ? "source for the main figure" : "related source"),
          c[C.tagged] ? el("span", {}, "marked by editors") : null));
      b.addEventListener("click", () => (selected === b ? close() : open(b, a, c, rank)));
      return b;
    });
    const cut = all ? claims.length : claims.length > PER_ARTICLE + 1 ? PER_ARTICLE : claims.length;
    box.append(...add(claims.slice(0, cut)));
    if (cut < claims.length) {
      const b = el("button", { class: "ghost", type: "button" }, `${claims.length - cut} more on this article`);
      b.addEventListener("click", () => { const rest = add(claims.slice(cut)); b.replaceWith(...rest); rest[0].focus(); });
      box.append(b);
    }
    return box;
  }

  // ------------------------------------------------------------ one claim
  const wiki = (t) => "https://en.wikipedia.org/wiki/" + encodeURIComponent(t.replaceAll(" ", "_")).replaceAll("%2F", "/").replaceAll("%3A", ":");
  const part = (s) => encodeURIComponent(s).replaceAll("-", "%2D");
  function toSentence(t) {
    const w = t.split(" ");
    return w.length < 9 ? part(t) : `${part(w.slice(0, 4).join(" "))},${part(w.slice(-3).join(" "))}`;
  }
  const webLink = (url, text) => /^https?:\/\//i.test(url) ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text || url) : el("span", {}, text || url);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

  function why(c) {
    const cue = c[C.text].slice(c[C.cueAt], c[C.cueAt] + c[C.cueLen]), date = c[C.text].slice(c[C.dateAt], c[C.dateAt] + c[C.dateLen]);
    const due = day(c[C.due]), now = day(M.checkedOn);
    if (c[C.kind] === 0 && !date) return `The sentence says “${cue}”, but the article’s title dates the event to ${Math.floor(c[C.due] / 10000)}. That time ended on ${due}, and the list was checked on ${now}.`;
    if (c[C.kind] === 0) return `The sentence says “${cue}” about ${date}. That time ended on ${due}, and the list was checked on ${now}.`;
    if (c[C.kind] === 1 || c[C.kind] === 3) return `The sentence gives a value or status “${c[C.cueAt] < c[C.dateAt] ? c[C.text].slice(c[C.cueAt], c[C.dateAt] + c[C.dateLen]) : `${cue} ${date}`}”. That is at least ${Math.floor((+M.checkedOn.replaceAll("-", "") - c[C.due]) / 10000)} years before the list was checked on ${now}.${c[C.kind] === 3 ? " It may still hold: it is only a few years old, or its subject has ended, or it is not the kind of thing that is bound to change." : ""}`;
    if (/-(?:old|long|told)$/.test(M.rules[c[C.rule]])) return `The sentence says “${cue}” about ${date}, which has passed. Wording like this is often a story told in the future tense, so it is kept out of the main list.`;
    return `The sentence describes a plan for ${date} in the past tense (“${cue}”). Neither it nor the next sentence was found to say what happened.`;
  }

  function open(button, a, c, rank) {
    close();
    selected = button;
    button.setAttribute("aria-expanded", "true");
    const around = el("div", {}, el("p", { class: "around" }, "Loading the surrounding text…"));
    const human = a[A.flags] !== 0;
    const evidence = human
      ? el("p", {}, a[A.flags] & 1 ? "This is a biography of a living person, so no source is prepared here. Find and weigh sources yourself under Wikipedia’s living-persons policy." : "Editors have marked this article as disputed, so no source is prepared here. Read its talk page before changing anything.")
      : c[C.sources]
        ? c[C.sources].map((s) => el("div", { class: "ev" },
            s[7] ? figures(s[7].split(" | "), s[5].split(" | ")) : el("blockquote", {}, `“${s[5]}”`),
            el("p", { class: "meta" }, webLink(s[1], s[2] || s[1])),
            el("p", { class: "meta" }, [s[3] || host(s[1]), s[4] && `published ${s[4]}`, s[6] && `copy taken ${s[6]}`].filter(Boolean).join(", ")),
            el("p", { class: "meta ok" }, s[7] ? "✓ Every value found in this row of the source" : "✓ Quote found word for word on the page"),
            el("p", { class: "meta" }, ["On the same subject. It may not settle the claim.", "Appears to say what happened. Confirm by reading it.", "Gives a newer value for the main figure only. The sentence’s other figures need a source of their own."][s[0]])))
        : el("p", {}, "No checked source yet for this one.");
    const body = el("div", { class: "open" },
      el("h2", {}, a[A.title]),
      el("p", { class: "around" }, c[C.heading] ? `Section: ${c[C.heading]}` : "In the opening section"),
      el("p", { class: "quote" }, marked(c)),
      el("p", {}, el("span", { class: "pill o" }, "Why it is listed"), " ", why(c)),
      c[C.tagged] ? el("p", {}, "Editors have already marked this sentence as needing an update.") : null,
      el("h3", {}, "What sources say"), evidence,
      el("div", { class: "act" },
        el("a", { href: `${wiki(a[A.title])}#:~:text=${toSentence(c[C.text])}`, target: "_blank", rel: "noopener" }, "Open the live article"),
        el("a", { href: `https://en.wikipedia.org/w/index.php?oldid=${Number(a[A.rev])}`, target: "_blank", rel: "noopener" }, "The version we read")),
      el("p", {}, "This is not an edit suggestion. Open the source first, then write the update in your own words. The article may have changed since this copy."),
      around,
      el("p", { class: "meta rule" }, `rule ${M.rules[c[C.rule]]}, page ${a[A.id]}, revision ${a[A.rev]}, sentence ${c[C.index]}`));
    if (wide.matches) { $("pane").replaceChildren(body); $("pane").scrollTop = 0; }
    else { body.classList.add("inline"); button.after(body); }
    loadAround(around, a, c, rank);
  }

  async function loadAround(box, a, c, rank) {
    if (rank >= M.contextArticles) {
      box.replaceChildren(el("p", { class: "around" }, "The surrounding text and references are kept here only for the most-read articles. Open the live article to see them."));
      return;
    }
    try {
      let f = M.context[0];
      for (const x of M.context) if (x.from <= rank) f = x;
      const all = await unpack(f.file);
      const i = a[A.claims].indexOf(c);
      const [before, after, refs] = all[a[A.id]][i];
      box.replaceChildren(
        el("h3", {}, "The sentences around it"),
        before || after ? el("p", { class: "around" }, before, " ", el("em", {}, "[this sentence]"), " ", after) : el("p", { class: "around" }, "It stands alone in its paragraph."),
        el("h3", {}, "References the article gives for it"),
        refs.length ? el("ul", {}, refs.map(([u, t, d, w]) => el("li", {}, webLink(u, t || host(u)), el("div", { class: "meta" }, [w || host(u), d].filter(Boolean).join(", "))))) : el("p", { class: "around" }, "None with a web address."),
        refs.length ? el("p", { class: "around" }, "These usually support the old wording. They have not been checked for what happened next.") : "");
    } catch (e) {
      box.replaceChildren(el("p", { class: "around" }, "The surrounding text did not load."));
      console.error(e);
    }
  }

  function close() {
    if (selected) selected.setAttribute("aria-expanded", "false");
    selected = null;
    $("pane").replaceChildren();
    for (const n of document.querySelectorAll(".inline")) n.remove();
  }

  // ------------------------------------------------------------ find an article
  let hits = [], pick = -1, findRun = 0;
  function showHits(items, message) {
    const box = $("title-hits");
    hits = items; pick = -1;
    box.replaceChildren(...items.map((h, i) => el("li", { role: "option", id: `hit-${i}`, "aria-selected": "false", onmousedown: (e) => { e.preventDefault(); choose(i); } }, h.title)),
      ...(message ? [el("li", { class: "none" }, message)] : []));
    box.hidden = !items.length && !message;
    $("title-q").setAttribute("aria-expanded", String(!box.hidden));
    $("title-q").removeAttribute("aria-activedescendant");
  }
  async function find() {
    const mine = ++findRun;
    const q = fold($("title-q").value.trim());
    if (!q) return showHits([]);
    try {
      let i = 0;
      while (i + 1 < M.titleFiles.length && M.titleFiles[i + 1].from <= q) i++;
      const out = [];
      for (; i < M.titleFiles.length && out.length < 12 && (M.titleFiles[i].from <= q || M.titleFiles[i].from.startsWith(q)); i++) {
        for (const [title, shard] of await unpack(M.titleFiles[i].file)) if (fold(title).startsWith(q)) { out.push({ title, shard }); if (out.length >= 12) break; }
      }
      if (mine === findRun) showHits(out, out.length ? "" : "No article on the list starts with that.");
    } catch (e) { if (mine === findRun) showHits([], "The article index did not load."); console.error(e); }
  }
  function choose(i) {
    F.article = hits[i];
    $("title-q").value = hits[i].title;
    showHits([]);
    restart();
  }
  function step(d) {
    if (!hits.length) return;
    pick = (pick + d + hits.length) % hits.length;
    [...$("title-hits").children].forEach((n, i) => n.setAttribute("aria-selected", String(i === pick)));
    $("title-q").setAttribute("aria-activedescendant", `hit-${pick}`);
    $(`hit-${pick}`).scrollIntoView({ block: "nearest" });
  }

  /** A quoted table row, each value under its own column heading. */
  function figures(columns, cells) {
    const named = columns.length === cells.length;
    return el("dl", { class: "row" }, ...cells.map((v, i) => el("div", {}, el("dt", {}, named ? columns[i] : ""), el("dd", {}, v))));
  }

  // ------------------------------------------------------------ status
  function status() {
    const s = M.stats ?? {};
    const pct = (v) => `${Math.round(v * 100)}%`;
    const rate = (r) => (r && typeof r.value === "number" ? pct(r.value) : null);
    const note = (r, target) => [r?.n ? `${num(r.n)} checked${r.low !== undefined ? `, likely range ${pct(r.low)} to ${pct(r.high)}` : ""}.` : "", r?.note ?? "", target].filter(Boolean).join(" ");
    const of = (k) => M.counts[k] + M.counts[SOURCED + k];
    const main = of(0) + of(1), past = of(2), may = of(3), human = [0, 1, 2, 3].reduce((n, k) => n + of(HUMAN + k), 0), src = M.counts.slice(SOURCED).reduce((a, b) => a + b, 0);
    $("status-lead").textContent = s.lead ?? "";
    const rows = [
      ["Articles read", s.articlesRead ? num(s.articlesRead) : null, s.dumpDate ? `Copy of Wikipedia dated ${day(s.dumpDate)}.` : ""],
      ["Sentences on the open list", num(main), "Overdue plans and old “as of” values, outside human-only articles."],
      ["Truly out of date", rate(s.precision), note(s.precision, "Target 9 in 10.")],
      ["Expired sentences the list catches", rate(s.recall), note(s.recall, "")],
      ["Random claims with a source that settles them", rate(s.sourceRate), note(s.sourceRate, "Target 7 in 10.")],
      ["Listed sentences with a checked source", num(src), "Every quote or figure is matched against the page or file it comes from."],
      ["Minutes for an editor to fix one", typeof s.minutesPerFix?.value === "number" ? String(s.minutesPerFix.value) : null, note(s.minutesPerFix, "Target 5, from 30 to 45.")],
      ["Past or unclear plans", num(past), "Kept separate and off by default."],
      ["Old statements that may still hold", num(may), "Kept separate and off by default."],
      ["In human-only articles", num(human), "Living people and disputed articles."],
    ];
    $("figures").replaceChildren(...rows.map(([k, v, n]) => el("div", {}, el("dt", {}, k), el("dd", {}, el("b", { class: v === null ? "no" : "" }, v ?? "Not measured yet"), el("span", {}, n)))));
    $("status-notes").replaceChildren(...(s.notes ?? []).map((t) => el("li", {}, t)));
    $("past-count").textContent = `Most of the ${num(past)} sentences in that group would move.`;
    $("summary").textContent = `${num(M.claims)} sentences on ${num(M.articles)} articles whose stated date has passed${s.dumpDate ? `, from the copy of Wikipedia dated ${day(s.dumpDate)}` : ""}.${M.readersKnown ? " Most-read articles come first." : ""}`;
  }

  // ------------------------------------------------------------ views, keys, start
  function view() {
    const name = ["status", "decisions"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "list";
    for (const v of ["list", "status", "decisions"]) $(`view-${v}`).hidden = v !== name;
    for (const a of document.querySelectorAll("nav a")) if (a.hash === `#${name}`) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  const typing = (e) => e.target.closest?.("input[type=search],select");
  addEventListener("hashchange", view);
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e) || $("view-list").hidden) return;
    if (e.key === "Escape" && selected) { const b = selected; close(); b.focus(); }
    if (e.key !== "j" && e.key !== "k") return;
    const all = [...document.querySelectorAll(".claim")];
    if (!all.length) return;
    const from = all.indexOf(document.activeElement.closest(".claim") ?? selected);
    const next = from < 0 ? 0 : from + (e.key === "j" ? 1 : -1);
    if (next >= all.length) { if (!$("more").hidden) more().then(() => [...document.querySelectorAll(".claim")][next]?.focus()); return; }
    if (next < 0) return;
    const reopen = selected && wide.matches;
    all[next].focus();
    all[next].scrollIntoView({ block: "nearest" });
    if (reopen) all[next].click();
  });
  wide.addEventListener("change", () => { const b = selected; if (b) { close(); b.click(); } });

  const later = (f, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
  const changed = () => { F.article = null; $("title-q").value = ""; remember(); restart(); };
  $("title-q").addEventListener("input", later(find, 120));
  $("title-q").addEventListener("blur", () => showHits([]));
  $("title-q").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Enter" && hits.length) { e.preventDefault(); choose(Math.max(0, pick)); }
    else if (e.key === "Escape") showHits([]);
  });
  $("text-q").addEventListener("input", later(() => { F.text = $("text-q").value.trim(); changed(); }, 250));
  for (const k of [0, 1, 2, 3]) { $(`kind-${k}`).checked = F.kinds[k]; $(`kind-${k}`).addEventListener("change", (e) => { F.kinds[k] = e.target.checked; changed(); }); }
  $("sourced").checked = F.sourced;
  $("sourced").addEventListener("change", (e) => { F.sourced = e.target.checked; changed(); });
  for (const id of ["lane-open", "lane-human"]) $(id).addEventListener("change", () => { F.human = $("lane-human").checked; changed(); });
  $("clear-article").addEventListener("click", changed);
  $("more").addEventListener("click", more);
  $("filters").addEventListener("click", () => {
    const on = document.querySelector(".tools").classList.toggle("all");
    $("filters").setAttribute("aria-expanded", String(on));
    $("filters").textContent = on ? "Fewer filters" : "More filters";
  });

  // A republish reloads the page: put the visitor's place back.
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ text: F.text, human: F.human, article: F.article?.title ?? "" }));

  async function start(kept) {
    view();
    try { const r = await fetch("data/manifest.json"); if (!r.ok) throw new Error(String(r.status)); M = await r.json(); }
    catch (e) { $("count").textContent = "The list did not load. Reload the page to try again."; console.error(e); return; }
    let n = 0;
    for (const s of M.shards) { starts.push(n); n += s.articles; }
    const ys = Object.keys(M.years).map(Number).sort((a, b) => a - b);
    for (const [id, key, fallback] of [["year-from", "from", ys[0]], ["year-to", "to", ys[ys.length - 1]]]) {
      $(id).replaceChildren(...ys.map((y) => el("option", { value: y }, String(y))));
      if (!ys.includes(F[key])) F[key] = fallback;
      $(id).value = String(F[key]);
      $(id).addEventListener("change", (e) => {
        F[key] = Number(e.target.value);
        if (F.from > F.to) { F.from = F.to = F[key]; $("year-from").value = $("year-to").value = String(F[key]); }
        changed();
      });
    }
    if (!Object.values(M.counts.slice(SOURCED)).some(Boolean)) { $("sourced").checked = F.sourced = false; $("sourced").disabled = true; $("sourced").parentElement.append(" (none yet)"); }
    if (kept?.text) { F.text = kept.text; $("text-q").value = kept.text; }
    if (kept?.human) { F.human = true; $("lane-human").checked = true; }
    status();
    await restart();
    if (kept?.article) { $("title-q").value = kept.article; await find(); const i = hits.findIndex((h) => h.title === kept.article); if (i >= 0) choose(i); else showHits([]); }
  }
  if (hot?.ready) hot.ready((d) => start(d)); else start(hot?.data);
}
