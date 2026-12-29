# ABOUTME: Runs the reader trial: draws batches, turns readers' finds into blind checking batches, and scores the result.
# ABOUTME: Usage: python3 scripts/reader-trial.py draw|checks|score <dir>, plus for draw: <seed> <units.json>:<removal-reviews>:<pool>:<as-of> ...
import collections, glob, json, os, random, sys
lines = lambda p: [json.loads(l) for l in open(p) if l.strip()]
answers = lambda pattern: {r["n"]: r for f in glob.glob(pattern) for r in lines(f)}
step, d = sys.argv[1:3]
SIZE = 125

def write(name, as_of, items, size, start):
    for k in range(0, len(items), size): json.dump({"asOf": as_of, "items": items[k:k + size]}, open(f"{d}/{name}-{start + k // size}.json", "w"), indent=1, ensure_ascii=False)
    return start + -(-len(items) // size)

if step == "draw":
    seed, sources = sys.argv[3], sys.argv[4:]
    os.makedirs(d); key = {}; n = 0; batch = 1
    groups = [("2026-12-28", [("current", [], p) for p in random.Random(seed).sample(lines("data/work/readers/latest.jsonl"), 1000)])]
    for source in sources:
        units, reviews, pool_file, as_of = source.split(":")
        u, v, pool = json.load(open(units)), answers(f"{reviews}/verdict-*.jsonl"), lines(pool_file)
        units_of = collections.defaultdict(list)
        for i, x in enumerate(u, 1):
            if v[i]["ran_out"] != "yes" or v[i]["shows"] == "none": continue
            title, where = x["cite"].split(" CFR ")
            for j, p in enumerate(pool):
                if p["title"] == int(title) and (where == p["section"] or where.startswith(p["section"] + "(")) and any(p["paragraph"].startswith(g[:300]) for g in x["gone"]):
                    units_of[j].append(x["cite"])
        chosen = [("removal", cites, pool[j]) for j, cites in units_of.items()]
        rest = [p for j, p in enumerate(pool) if j not in units_of]
        chosen += [("ordinary", [], p) for p in random.Random(seed).sample(rest, 250 - len(chosen))]
        random.Random(seed).shuffle(chosen); groups.append((as_of, chosen))
    for as_of, rows in groups:
        items = []
        for kind, cites, p in rows:
            n += 1; key[n] = {"kind": kind, "units": cites, "asOf": as_of, "cite": p["cite"]}
            items.append({"n": n, **{k: p[k] for k in ("cite", "heading", "enclosing", "paragraph")}})
        batch = write("batch", as_of, items, SIZE, batch)
    json.dump(key, open(f"{d}/key.json", "w"))
    print(n, "items,", batch - 1, "batches,", collections.Counter((k["asOf"], k["kind"]) for k in key.values()))

if step == "checks":
    items = {i["n"]: (b["asOf"], i) for f in glob.glob(f"{d}/batch-*.json") for b in [json.load(open(f))] for i in b["items"]}
    found, batch = answers(f"{d}/found-*.jsonl"), 1
    for as_of in sorted({a for a, _ in items.values()}):
        rows = []
        for n in sorted(found):
            a, i = items[n]
            if a == as_of: rows.append({"n": n, "cite": i["cite"], "heading": i["heading"], "listed": found[n]["sentence"], "reason": found[n]["why"], "enclosing": i["enclosing"], "paragraph": i["paragraph"]})
        batch = write("check", as_of, rows, 60, batch)
    inexact = [n for n in found if " ".join(found[n]["sentence"].split()) not in " ".join((items[n][1]["paragraph"] + " " + " ".join(items[n][1]["enclosing"])).split())]
    print(len(found), "found,", batch - 1, "checking batches; sentence not word for word:", len(inexact), inexact[:20])

if step == "score":
    key, found = {int(k): v for k, v in json.load(open(f"{d}/key.json")).items()}, answers(f"{d}/found-*.jsonl")
    v = {who: answers(f"{d}/verdict-*.{who}.jsonl") for who in ("second", "a", "b")}
    yes = lambda who, n: v[who][n]["verdict"] == "expired"
    accepted = {n for n in found if yes("second", n)}
    for kind in ("current", "ordinary", "removal"):
        read = [n for n in key if key[n]["kind"] == kind]; f = [n for n in read if n in found]; ok = [n for n in f if n in accepted]
        if f: print(f"{kind}: read {len(read)}, found {len(f)}, accepted {len(ok)}; reviewer A agrees {sum(yes('a', n) for n in ok)}, B {sum(yes('b', n) for n in ok)}, both {sum(yes('a', n) and yes('b', n) for n in ok)}; of the {len(f) - len(ok)} rejected, A calls {sum(yes('a', n) for n in f if n not in accepted)} expired")
    for source in sys.argv[3:]:
        units, reviews = source.split(":"); u, r = json.load(open(units)), answers(f"{reviews}/verdict-*.jsonl")
        vis = [x for i, x in enumerate(u, 1) if r[i]["ran_out"] == "yes" and r[i]["shows"] != "none"]
        shown, got, first = ({c for n in ns for c in key[n]["units"]} for ns in (key, accepted, found))
        print(f"{units}: visible {len(vis)}, rules {sum(x['caught'] for x in vis)}, shown to readers {sum(x['cite'] in shown for x in vis)}, first reader {sum(x['cite'] in first for x in vis)}, accepted {sum(x['cite'] in got for x in vis)}, rules or accepted {sum(x['caught'] or x['cite'] in got for x in vis)}")
