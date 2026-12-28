# ABOUTME: Prints a seeded random sample of findings from builder agencies only, for error reading.
# ABOUTME: Usage: python3 scripts/peek.py <date> <kind|all> <n> [seed]. Held-out agencies are never printed.
import json, random, sys
date, kind, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
seed = int(sys.argv[4]) if len(sys.argv) > 4 else 1
rows = [r for r in map(json.loads, open(f"data/work/{date}/findings.jsonl")) if not r["heldOut"] and kind in ("all", r["kind"])]
random.Random(seed).shuffle(rows)
for r in rows[:n]:
    print(f"[{r['kind']}] {r['title']} CFR {r['section']}{r['label']} <{r['trigger']}> {r.get('target','')} | {r['quote'][:420]}\n")
