# ABOUTME: Compares the current scan of a copy with an earlier judged sample: what was lost, what wrong items remain.
# ABOUTME: Usage: python3 scripts/compare.py <scan-date> <sample-dir> <reviewer> [--lost N] [--left N]
import glob, json, random, sys
date, d, who = sys.argv[1:4]
opt = lambda k: int(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else 0
now = set()
for line in open(f"data/work/{date}/findings.jsonl"):
    f = json.loads(line)
    if not f["heldOut"]: now.add((f["title"], f["section"], f["passage"], f["kind"] == "reference", f["trigger"] if f["kind"] == "reference" else f["quote"]))
items = {i["n"]: i for f in glob.glob(f"{d}/batch-*.json") for i in json.load(open(f))["items"]}
v = {r["n"]: r for f in glob.glob(f"{d}/verdict-*.{who}.jsonl") for r in map(json.loads, filter(str.strip, open(f)))}
kept = {"expired": [], "not_expired": [], "unsure": []}; lost = {k: [] for k in kept}
sections = {k[:2] for k in now}
index = {}
for t, s, p, ref, q in now: index.setdefault((str(t), s, str(p), ref), []).append(q)
for n, r in v.items():
    i = items[n]; t, s, p, kind = i["id"].split("|")[:4]
    qs = index.get((t, s, p, kind == "reference"), [])
    probe = i["trigger"] if kind == "reference" else i["listed"].strip("… ")[:60]
    (kept if any(probe in q for q in qs) else lost)[r["verdict"]].append(n)
k = {x: len(y) for x, y in kept.items()}
print("kept", k, "lost", {x: len(y) for x, y in lost.items()}, "share", round(k["expired"] / max(1, sum(k.values())), 3))
random.seed(1)
show = lambda ns, m, tag: [print(f"\n{tag} {n} [{items[n]['kind']}] {items[n]['cite']} <{items[n]['trigger']}> {items[n]['listed'][:300]}" + ("" if tag == "LOST" else f"\n   {v[n]['why'][:200]}")) for n in sorted(random.sample(ns, min(m, len(ns))))]
show(lost["expired"], opt("--lost"), "LOST"); show(kept["not_expired"], opt("--left"), "LEFT")
