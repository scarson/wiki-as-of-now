# ABOUTME: Builds the full registry record from every filing published so far, for the page and today's forecasts.
# ABOUTME: Leaves the sealed files of the final test untouched.
"""python -m record.current --raw RAW --original original.parquet --out today.json"""
from __future__ import annotations

import argparse
import collections
import json

import pandas as pd

from record.seal import build


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("raw", "original", "out"):
        ap.add_argument(f"--{a}", required=True)
    a = ap.parse_args()
    records = build(a.raw, a.original, pd.Timestamp("2100-01-01"))
    json.dump(records, open(a.out, "w"))
    print(len(records), collections.Counter(r["outcome"] for r in records))


if __name__ == "__main__":
    main()
