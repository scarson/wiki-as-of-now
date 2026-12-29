# ABOUTME: Joins reviewers' answers about later removals with whether each list had caught them, and prints the rates.
# ABOUTME: Usage: python3 scripts/catch-summary.py <units.json> <review-dir> [--missed]
import glob, json, sys
units = json.load(open(sys.argv[1]))
v = {r["n"]: r for f in glob.glob(f"{sys.argv[2]}/verdict-*.jsonl") for r in map(json.loads, filter(str.strip, open(f)))}
rows = [(u, v[i + 1]) for i, u in enumerate(units) if i + 1 in v]
def rate(name, sel):
    n = len(sel); f = lambda k: sum(1 for u, _ in sel if u[k])
    if n: print(f"{name}: {n}; ours {f('caught')} ({f('caught') / n:.0%}), day before the rule {f('caughtByEve')} ({f('caughtByEve') / n:.0%}), unchanged detector {f('baseline')} ({f('baseline') / n:.0%})")
ran = [r for r in rows if r[1]["ran_out"] == "yes"]
rate("agency said it had run out", ran)
rate("  and the text itself shows it", [r for r in ran if r[1]["shows"] != "none"])
for k in ("date", "program", "reference"): rate(f"    by {k}", [r for r in ran if r[1]["shows"] == k])
if "--missed" in sys.argv:
    for u, r in ran:
        if r["shows"] != "none" and not u["caughtByEve"]: print(f"\n{u['cite']} [{r['shows']}] {r['why'][:200]}\n   " + " // ".join(g[:260] for g in u["gone"][:3]))
