# ABOUTME: The one-time final test: forecasts made on 31 Dec 2023 against sealed openings from 2024 to October 2026.
# ABOUTME: Refuses to run if the sealed file changed, the code is uncommitted, or a result already exists.
"""Rules fixed before the seal was opened.

Main test: projects unfinished on 31 Dec 2023, outside the held-out groups, that opened by October 2026. Forecasts use only
filings published by that day. PASS when the 95% interval of (their miss - our miss), resampled by plant, is above zero
against both the official date and the average for the kind. The median for the kind is reported as a harder comparison.
Also reported: the held-out states and kinds, the share inside the stated range, and how good the chance of opening is.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import subprocess

import numpy as np

from record.forecast import HORIZON, errors, forecast_all, paired_interval, snapshot, ym
from record.seal import SEAL_DAY, build

DATA = pathlib.Path(__file__).parent / "data"
RESULT = DATA / "sealed_result.json"


def attach_outcomes(at_seal: list[dict], today: list[dict]) -> list[dict]:
    """At-seal records carrying today's outcome of their first unit; filings after the seal are never attached."""
    fate = {(r["id"].split("-")[1], u): r for r in today for u in r["units"]}
    out = []
    for r in at_seal:
        if r["outcome"] == "unfinished":
            now = fate.get((r["id"].split("-")[1], r["units"][0]))
            if now:
                out.append(dict(r, outcome=now["outcome"], outcome_date=now["outcome_date"]))
    return out


def summarise(rows: list[dict], p: dict, use: np.ndarray) -> dict:
    rows = [r for r, u in zip(rows, use) if u]
    p = {k: v[use] for k, v in p.items()}
    miss = {k: errors(rows, p[k]) for k in ("official", "average", "median", "model")}
    opened = np.array([r["opened"] for r in rows])
    plants = [r["id"].split("-")[1] for r in rows if r["opened"]]
    inside = [l <= r["actual"] <= h for r, l, h in zip(rows, p["low"], p["high"]) if r["opened"]]
    return dict(unfinished_at_seal=len(rows), opened=int(opened.sum()), miss={k: round(float(v.mean()), 2) for k, v in miss.items()},
                median_miss={k: round(float(np.median(v)), 1) for k, v in miss.items()},
                lead={k: [round(x, 2) for x in paired_interval(miss[k], miss["model"], plants)] for k in ("official", "average", "median")},
                inside_range=round(float(np.mean(inside)), 2), chance_stated=round(float(p["chance"].mean()), 2),
                chance_error=round(float(np.mean((p["chance"] - opened) ** 2)), 3),
                chance_error_if_constant=round(float(opened.mean() * (1 - opened.mean())), 3))


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("raw", "original", "open", "sealed"):
        ap.add_argument(f"--{a}", required=True)
    a = ap.parse_args()
    manifest = json.loads((DATA / "seal_manifest.json").read_text())
    if RESULT.exists():
        raise SystemExit("already scored; the final test runs once")
    if hashlib.sha256(pathlib.Path(a.sealed, "eia_sealed.json").read_bytes()).hexdigest() != manifest["sealed_sha256"]:
        raise SystemExit("the sealed file is not the one that was sealed")
    if subprocess.run(["git", "status", "--porcelain", "record"], capture_output=True, text=True, check=True).stdout.strip():
        raise SystemExit("commit the model and this script first")
    day = ym(f"{SEAL_DAY:%Y-%m}")
    records = json.loads(pathlib.Path(a.open, "eia_open.json").read_text())
    today = json.loads(pathlib.Path(a.sealed, "eia_today.json").read_text())
    rows = snapshot(attach_outcomes(build(a.raw, a.original, SEAL_DAY), today), day, HORIZON)
    p = forecast_all(records, day, rows)
    region = np.array([r["region"] in manifest["holdouts"]["regions"] for r in rows])
    kind = np.array([r["kind"] in manifest["holdouts"]["kinds"] for r in rows])
    result = dict(commit=subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip(),
                  main=summarise(rows, p, ~(region | kind)), held_out_states=summarise(rows, p, region), held_out_kinds=summarise(rows, p, kind))
    result["passed"] = all(result["main"]["lead"][k][1] > 0 for k in ("official", "average"))
    RESULT.write_text(json.dumps(result, indent=1) + "\n")
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
