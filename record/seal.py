# ABOUTME: Splits registry records into an open set known by 31 Dec 2023 and a sealed set of later outcomes.
# ABOUTME: Prints counts only, never sealed outcomes, and writes a manifest with the sealed file's fingerprint.
"""Run once: python -m record.seal --raw RAW --open OPEN_DIR --sealed SEALED_DIR"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import hashlib
import json
import pathlib
import random

import pandas as pd

from record import registry_eia as eia
from record.confirm_eia import Originals, confirm

SEAL_DAY = pd.Timestamp("2023-12-31")
SEED = 20231231
RESOLVED = {"opened", "cancelled", "postponed", "cancelled or postponed", "went quiet"}


def draw_holdouts(records: list[dict]) -> dict:
    """Seeded draw of whole states and whole kinds that builders get no outcomes for."""
    rng = random.Random(SEED)
    states = collections.Counter(r["region"] for r in records if r["region"])
    kinds = collections.Counter(r["kind"] for r in records)
    big_states = sorted(s for s, n in states.items() if n >= 100)
    mid_kinds = sorted(k for k, n in kinds.items() if 60 <= n <= 1500)
    return {"regions": sorted(rng.sample(big_states, min(4, len(big_states)))),
            "kinds": sorted(rng.sample(mid_kinds, min(2, len(mid_kinds))))}


def split(at_seal: list[dict], today: list[dict], holdouts: dict) -> tuple[list[dict], list[dict]]:
    """Open records are the at-seal view minus held-out groups. Sealed records are everything builders may not see:
    held-out groups, projects unfinished at the seal, and projects first promised after it."""
    def held(r):
        return r["region"] in holdouts["regions"] or r["kind"] in holdouts["kinds"]
    open_ids = {r["id"] for r in at_seal if r["outcome"] in RESOLVED and not held(r)}
    open_records = [r for r in at_seal if not held(r)]
    sealed = [dict(r, sealed_reason="held-out group" if held(r) else "resolved or first promised after the seal")
              for r in today if r["id"] not in open_ids]
    return open_records, sealed


def build(raw: str, original: str, cutoff: pd.Timestamp) -> list[dict]:
    units = eia.unit_table(eia.load_filings(raw, cutoff), eia.load_openings(raw, cutoff), cutoff)
    records = eia.group_projects(units, eia.load_plants(raw))
    wanted = {(int(r["id"].split("-")[1]), r["units"][0]) for r in records}
    originals = Originals(pd.read_parquet(original), wanted, cutoff)
    return [confirm(r, originals) for r in records]


def main() -> None:
    ap = argparse.ArgumentParser()
    for a in ("raw", "original", "open", "sealed"):
        ap.add_argument(f"--{a}", required=True)
    a = ap.parse_args()
    with concurrent.futures.ProcessPoolExecutor(2) as pool:
        at_seal, today = pool.map(build, [a.raw] * 2, [a.original] * 2, [SEAL_DAY, pd.Timestamp("2100-01-01")])
    saved = pathlib.Path(__file__).parent / "data" / "holdouts.json"
    if not saved.exists():
        saved.write_text(json.dumps(draw_holdouts(at_seal), indent=1) + "\n")
    holdouts = json.loads(saved.read_text())
    open_records, sealed = split(at_seal, today, holdouts)
    for d in (a.open, a.sealed):
        pathlib.Path(d).mkdir(parents=True, exist_ok=True)
    pathlib.Path(a.open, "eia_open.json").write_text(json.dumps(open_records))
    blob = json.dumps(sealed).encode()
    pathlib.Path(a.sealed, "eia_sealed.json").write_bytes(blob)
    pathlib.Path(a.sealed, "eia_today.json").write_text(json.dumps(today))
    manifest = dict(seal_day=str(SEAL_DAY.date()), seed=SEED, holdouts=holdouts, open_records=len(open_records),
                    sealed_records=len(sealed), sealed_sha256=hashlib.sha256(blob).hexdigest(),
                    raw_sha256={p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(pathlib.Path(a.raw).glob("*.parquet"))})
    pathlib.Path(a.open, "seal_manifest.json").write_text(json.dumps(manifest, indent=1))
    print(json.dumps({k: v for k, v in manifest.items() if k != "raw_sha256"}, indent=1))
    print("at-seal records", len(at_seal), collections.Counter(r["outcome"] for r in at_seal))
    print("all records today", len(today))
    for side in ("promise", "outcome"):
        seen = [r["checked"][side] for r in today if r["checked"][side] is not None]
        print(f"{side} side matches the original file: {sum(seen)} of {len(seen)}")
    both = [r for r in today if r["outcome"] == "opened"]
    print("opened, both sides match:", sum(all(r["checked"].values()) for r in both), "of", len(both))


if __name__ == "__main__":
    main()
