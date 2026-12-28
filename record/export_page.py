# ABOUTME: Writes the compact data files the public page loads: projects, forecasts and summary figures.
# ABOUTME: Projects whose outcome is sealed are exported as they stood on 31 Dec 2023 and marked as sealed.
from __future__ import annotations

import argparse
import json
import pathlib
import re
import statistics as st
from collections import defaultdict

import numpy as np

from record.forecast import errors, forecast_all, paired_interval, snapshot, ym


PRACTICE_DAYS = ("2018-12", "2019-06", "2019-12", "2020-06", "2020-12", "2021-02")


def filing(url: str) -> str:
    """'m2023-01' for a monthly file, 'a2019' for an annual one; the page rebuilds the link."""
    m = re.search(r"xls/([a-z]+)_generator(\d{4})", url)
    if m:
        months = "january february march april may june july august september october november december".split()
        return f"m{m[2]}-{months.index(m[1]) + 1:02d}"
    return "a" + re.search(r"eia860(\d{4})", url)[1]


def compact(r: dict, forecast: dict | None, sealed: bool) -> dict:
    e = r["outcome_evidence"]
    out = dict(i=r["id"], n=re.sub(r"\s+", " ", r["name"]), u=r["unit_label"], g=r["units"][0], k=r["kind"], s=r["region"], w=r["mw"],
               p=[[p["as_of"], p["date"], p["status"], filing(p["url"])] for p in r["promises"]],
               o="sealed" if sealed else r["outcome"], d=r["outcome_date"])
    if e:
        out["e"] = [filing(e["url"]), re.search(r"Status (\w+)", e["quote"])[1]]
    if forecast:
        out["f"] = [forecast["chance"], forecast.get("low"), forecast.get("mid"), forecast.get("high"), forecast.get("average")]
    return out


def practice(records: list[dict], day_iso: str) -> dict:
    """Forecasts made on `day_iso` from earlier outcomes only, scored on the next 34 months."""
    day = ym(day_iso)
    test = snapshot(records, day)
    p = forecast_all(records, day, test)
    miss = {k: errors(test, p[k]) for k in ("official", "average", "median", "model")}
    plants = [r["id"].split("-")[1] for r in test if r["opened"]]
    inside = [l <= r["actual"] <= h for r, l, h in zip(test, p["low"], p["high"]) if r["opened"]]
    return dict(day=day_iso, opened=len(plants), miss={k: round(float(v.mean()), 2) for k, v in miss.items()},
                gain={k: [round(v, 2) for v in paired_interval(miss[k], miss["model"], plants)] for k in ("official", "average", "median")},
                inside80=round(float(np.mean(inside)), 2))


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("open", "today", "forecasts", "out"):
        ap.add_argument(f"--{a}", required=True)
    a = ap.parse_args()
    records, today = json.load(open(a.open)), json.load(open(a.today))
    fc = json.load(open(a.forecasts))
    unfinished = {r["id"]: r for r in today if r["outcome"] == "unfinished"}
    rows = [compact(r, None, r["outcome"] == "unfinished") for r in records if r["id"] not in unfinished]
    rows += [compact(r, fc["forecasts"].get(i), False) for i, r in unfinished.items()]
    rows.sort(key=lambda r: (r["n"], r["i"]))
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "projects.json").write_text("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n")
    by = defaultdict(list)
    for r in records:
        if r["outcome"] == "opened":
            by[r["kind"]].append(r["months_late"])
    late = [v for x in by.values() for v in x]
    summary = dict(
        total=len(today), shown=len(rows), opened=len(late), mean_late=round(st.mean(late), 1), median_late=st.median(late),
        share_late=round(sum(v > 0 for v in late) / len(late), 3), share_year_late=round(sum(v >= 12 for v in late) / len(late), 3),
        stopped=sum(r["outcome"] in ("cancelled", "postponed", "went quiet") for r in records),
        kinds=sorted([[k, len(v), round(st.mean(v), 1), round(sum(x >= 12 for x in v) / len(v), 3)] for k, v in by.items() if len(v) >= 40],
                     key=lambda x: -x[2]),
        practice=[practice(records, d) for d in PRACTICE_DAYS], unfinished=len(unfinished), day=fc["day"])
    (out / "summary.json").write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
