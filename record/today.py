# ABOUTME: Forecasts every project that is unfinished in the newest filing, using a model trained only on the open set.
# ABOUTME: Reads unfinished projects alone from the current records, so no sealed outcome is used or printed.
from __future__ import annotations

import argparse
import json

from record.forecast import HORIZON, forecast_all, official_forecast, snapshot, to_iso, ym

SEAL = ym("2023-12")


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("open", "today", "out"):
        ap.add_argument(f"--{a}", required=True)
    ap.add_argument("--day", required=True, help="month of the newest filing, YYYY-MM")
    a = ap.parse_args()
    unfinished = [r for r in json.load(open(a.today)) if r["outcome"] == "unfinished"]
    rows = snapshot(unfinished, ym(a.day))
    p = forecast_all(json.load(open(a.open)), SEAL, rows)
    out = {}
    for i, r in enumerate(rows):
        within = r["official"] <= r["day"] + HORIZON
        out[r["id"]] = dict(official=to_iso(r["official"]), overdue=r["official"] <= r["day"], chance=round(float(p["chance"][i]), 2),
                            **(dict(low=to_iso(round(p["low"][i])), mid=to_iso(round(p["model"][i])), high=to_iso(round(p["high"][i])),
                                    average=to_iso(round(p["average"][i])), later=round(float(p["model"][i]) - official_forecast(r), 1)) if within else {}))
    json.dump(dict(day=a.day, horizon=HORIZON, forecasts=out), open(a.out, "w"))
    dated = [f for f in out.values() if "mid" in f]
    print(len(out), "unfinished,", len(dated), "dated forecasts,", sum(f["overdue"] for f in out.values()), "already past their official date")


if __name__ == "__main__":
    main()
