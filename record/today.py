# ABOUTME: Forecasts every project that is unfinished in the newest filing, learning from every outcome known by that day.
# ABOUTME: Also writes the sealed list of promises for next year, with a fingerprint that proves it was not edited later.
from __future__ import annotations

import argparse
import hashlib
import json

from record.forecast import HORIZON, forecast_all, official_forecast, snapshot, to_iso, ym

def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("today", "out", "next_year"):
        ap.add_argument(f"--{a}".replace("_", "-"), required=True)
    ap.add_argument("--day", required=True, help="month of the newest filing, YYYY-MM")
    a = ap.parse_args()
    today = json.load(open(a.today))
    unfinished = [r for r in today if r["outcome"] == "unfinished"]
    rows = snapshot(unfinished, ym(a.day))
    p = forecast_all(today, ym(a.day), rows)
    out = {}
    for i, r in enumerate(rows):
        within = r["official"] <= r["day"] + HORIZON
        out[r["id"]] = dict(official=to_iso(r["official"]), overdue=r["official"] <= r["day"], chance=round(float(p["chance"][i]), 2),
                            **(dict(low=to_iso(round(p["low"][i])), mid=to_iso(round(p["model"][i])), high=to_iso(round(p["high"][i])),
                                    average=to_iso(round(p["average"][i])), later=round(float(p["model"][i]) - official_forecast(r), 1)) if within else {}))
    year = int(a.day[:4]) + 1
    named = {r["id"]: r for r in unfinished}
    lines = [json.dumps(dict(id=i, name=named[i]["name"], kind=named[i]["kind"], state=named[i]["region"], **f), sort_keys=True)
             for i, f in sorted(out.items()) if f["official"].startswith(str(year))]
    text = "[\n" + ",\n".join(lines) + "\n]\n"
    open(a.next_year, "w").write(text)
    sealed = dict(year=year, promises=len(lines), sha256=hashlib.sha256(text.encode()).hexdigest())
    json.dump(dict(next_year=sealed, day=a.day, horizon=HORIZON, forecasts=out), open(a.out, "w"))
    dated = [f for f in out.values() if "mid" in f]
    print(len(out), "unfinished,", len(dated), "dated forecasts,", sum(f["overdue"] for f in out.values()), "already past their official date;", sealed)


if __name__ == "__main__":
    main()
