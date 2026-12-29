# ABOUTME: Saves a final check's judged passages and removals as evidence that travels with the repository.
# ABOUTME: Usage: python3 scripts/save-check.py <passages-dir> <units.json> <removals-dir> <out-dir>
import glob, json, os, sys
passages, units, removals, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
rows = lambda pattern: {r["n"]: r for f in glob.glob(pattern) for r in map(json.loads, filter(str.strip, open(f)))}
items = {i["n"]: i for f in glob.glob(f"{passages}/batch-*.json") for i in json.load(open(f))["items"]}
a, b, r = rows(f"{passages}/verdict-*.a.jsonl"), rows(f"{passages}/verdict-*.b.jsonl"), rows(f"{removals}/verdict-*.jsonl")
gone = json.load(open(units))
assert set(items) == set(a) == set(b), "every passage needs both reviewers"
assert set(r) == set(range(1, len(gone) + 1)), "every removal needs a reviewer"
with open(f"{out}/passages.jsonl", "w") as h:
    for n, i in sorted(items.items()):
        h.write(json.dumps({"n": n, "cite": i["cite"], "kind": i["kind"], "trigger": i["trigger"], "listed": i["listed"][:400], "reviewerA": a[n]["verdict"], "whyA": a[n]["why"], "reviewerB": b[n]["verdict"], "whyB": b[n]["why"]}, ensure_ascii=False) + "\n")
with open(f"{out}/removals.jsonl", "w") as h:
    for n, u in enumerate(gone, 1):
        h.write(json.dumps({"n": n, **{k: u[k] for k in ("cite", "agency", "rule", "published", "caught", "caughtByEve", "baseline")}, **{k: r[n][k] for k in ("ran_out", "shows", "why")}}, ensure_ascii=False) + "\n")
print(len(items), "passages,", len(gone), "removals")
