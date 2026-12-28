# ABOUTME: Summarises reviewer verdicts for one sample directory and prints every item judged not expired.
# ABOUTME: Usage: python3 scripts/verdicts.py <dir> <reviewer-suffix> [--errors]
import collections, glob, json, sys
d, who = sys.argv[1], sys.argv[2]
items = {i["n"]: i for f in glob.glob(f"{d}/batch-*.json") for i in json.load(open(f))["items"]}
v = {}
for f in glob.glob(f"{d}/verdict-*.{who}.jsonl"):
    for line in open(f):
        if line.strip():
            r = json.loads(line); v[r["n"]] = r
c = collections.Counter(r["verdict"] for r in v.values())
print(f"{len(v)} of {len(items)} judged: {dict(c)}  expired share {c['expired'] / max(1, len(v)):.3f}")
by = collections.defaultdict(collections.Counter)
for n, r in v.items(): by[items[n]["kind"]][r["verdict"]] += 1
for k, x in by.items(): print(f"  {k}: {x['expired']}/{sum(x.values())}")
if "--errors" in sys.argv:
    for n in sorted(v):
        if v[n]["verdict"] != "expired":
            i = items[n]; print(f"\n{n} [{i['kind']}] {i['cite']} <{i['trigger']}> {i['listed'][:380]}\n   {v[n]['verdict']}: {v[n].get('why','')[:230]}")
