# ABOUTME: Writes the compact data files the public page loads: projects, forecasts and summary figures.
# ABOUTME: Quotes are packed as shared column names plus each record's cells, and rebuilt word for word on the page.
from __future__ import annotations

import argparse
import json
import pathlib
import re
import statistics as st
from collections import defaultdict

STOPPED = ("cancelled", "postponed", "cancelled or postponed", "went quiet")


def filing(url: str) -> str:
    """'m2023-01' for a monthly file, 'a2019' for an annual one; the page rebuilds the link."""
    m = re.search(r"xls/([a-z]+)_generator(\d{4})", url)
    if m:
        months = "january february march april may june july august september october november december".split()
        return f"m{m[2]}-{months.index(m[1]) + 1:02d}"
    return "a" + re.search(r"eia860(\d{4})", url)[1]


class Quotes:
    """Stores 'Name: value, Name: value' quotes as a shared list of names plus each record's values."""

    def __init__(self):
        self.names: dict[tuple[str, ...], int] = {}

    def pack(self, evidence: dict) -> list:
        pairs = [p.split(": ", 1) if ": " in p else [p, ""] for p in evidence["quote"].split(", ")]
        names = tuple(p[0] for p in pairs)
        return [filing(evidence["url"]), self.names.setdefault(names, len(self.names)), *[p[1] for p in pairs]]


def compact(r: dict, forecast: dict | None, quotes: Quotes) -> dict:
    out = dict(i=r["id"], n=re.sub(r"\s+", " ", r["name"]), u=r["unit_label"], k=r["kind"], s=r["region"], w=r["mw"],
               a=r["first_promise"], p=[[p["as_of"], p["date"], p["status"], filing(p["url"])] for p in r["promises"]],
               o=r["outcome"], d=r["outcome_date"], c=[int(r["checked"]["promise"]), r["checked"]["outcome"] and 1 or 0])
    if r["checked"]["promise"]:
        out["q"] = quotes.pack(r["promise_evidence"])
    if r["checked"]["outcome"]:
        out["e"] = quotes.pack(r["outcome_evidence"])
    if forecast:
        out["f"] = [forecast["chance"], forecast.get("low"), forecast.get("mid"), forecast.get("high"), forecast.get("average")]
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("today", "forecasts", "out"):
        ap.add_argument(f"--{a}", required=True)
    ap.add_argument("--wiki", help="page-history records, one JSON object per line")
    a = ap.parse_args()
    today, fc, quotes = json.load(open(a.today)), json.load(open(a.forecasts)), Quotes()
    rows = [compact(r, fc["forecasts"].get(r["id"]) if r["outcome"] == "unfinished" else None, quotes) for r in today]
    rows.sort(key=lambda r: (r["n"], r["i"]))
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "projects.json").write_text("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n")
    by = defaultdict(list)
    for r in today:
        if r["outcome"] == "opened":
            by[r["kind"]].append(r["months_late"])
    late = [v for x in by.values() for v in x]
    opened = [r for r in today if r["outcome"] == "opened"]
    wiki = [json.loads(line) for line in open(a.wiki)] if a.wiki else []
    summary = dict(
        total=len(today), opened=len(late), mean_late=round(st.mean(late), 1), median_late=st.median(late),
        share_late=round(sum(v > 0 for v in late) / len(late), 3), share_year_late=round(sum(v >= 12 for v in late) / len(late), 3),
        stopped=sum(r["outcome"] in STOPPED for r in today), unfinished=sum(r["outcome"] == "unfinished" for r in today), day=fc["day"],
        promise_checked=sum(r["checked"]["promise"] for r in today), both_checked=sum(all(r["checked"].values()) for r in opened),
        kinds=sorted([[k, len(v), round(st.mean(v), 1)] for k, v in by.items() if len(v) >= 40], key=lambda x: -x[2]),
        test=json.loads((pathlib.Path(__file__).parent / "data" / "sealed_result.json").read_text()), quotes=[list(n) for n in quotes.names],
        next_year=fc["next_year"],
        wiki=[dict(t=r["title"], a=r["first_promise"], p=r["promises"][0]["precision"], d=r["outcome_date"], dp=r["outcome_evidence"]["precision"],
                   q=[r["promises"][0]["quote"], r["promises"][0]["revision"], r["promises"][0]["as_of"]],
                   e=[r["outcome_evidence"]["quote"], r["outcome_evidence"]["revision"], r["outcome_evidence"]["as_of"]])
              for r in wiki if r.get("promises") and r["outcome"] == "opened"])
    (out / "summary.json").write_text(json.dumps(summary, indent=1))
    print({k: v for k, v in summary.items() if k not in ("wiki", "quotes", "test")}, len(summary["wiki"]), "Wikipedia records")


if __name__ == "__main__":
    main()
