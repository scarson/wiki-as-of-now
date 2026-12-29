# ABOUTME: Packs everything the Codex reading job needs into one zip: instructions, the runner, the passages and the trial's answers.
# ABOUTME: Usage: python3 scripts/codex-kit.py <trial-dir> <units.json>:<removal-reviews>,... <control-review-dir>,... <out.zip>
import glob, gzip, json, os, shutil, sys, zipfile
trial, sources, controls, out = sys.argv[1:5]
lines = lambda p: [json.loads(l) for l in open(p) if l.strip()]
answers = lambda pattern: {r["n"]: r for f in glob.glob(pattern) for r in lines(f)}
os.makedirs("codex-read/data", exist_ok=True)
def save(name, rows):
    with gzip.open(f"codex-read/data/{name}.jsonl.gz", "wt", encoding="utf-8") as h: h.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)
    print(name, len(rows))
batches = [json.load(open(f)) for f in glob.glob(f"{trial}/batch-*.json")]
save("trial", sorted(({**i, "asOf": b["asOf"]} for b in batches for i in b["items"]), key=lambda i: i["n"]))
key, found = json.load(open(f"{trial}/key.json")), answers(f"{trial}/found-*.jsonl")
save("trial-key", [{"n": int(n), "kind": k["kind"], "units": k["units"], "earlier": int(n) in found} for n, k in key.items()])
removals = []
for source in sources.split(","):
    units, reviews = source.split(":"); v = answers(f"{reviews}/verdict-*.jsonl")
    removals += [{"cite": u["cite"], "rules": bool(u["caught"])} for n, u in enumerate(json.load(open(units)), 1) if v[n]["ran_out"] == "yes" and v[n]["shows"] != "none"]
save("removals", removals)
save("full", [{"n": n, "asOf": "2026-12-28", **p} for n, p in enumerate(lines("data/work/readers/latest.jsonl"), 1)])
live = []
for d in controls.split(","):
    v = answers(f"{d}/verdict-*.jsonl")
    for f in sorted(glob.glob(f"{d}/batch-*.json")):
        b = json.load(open(f))
        live += [{"asOf": b["asOf"], **{k: i[k] for k in ("cite", "heading", "enclosing", "listed", "paragraph")}} for i in b["items"] if i["kind"] not in ("reference", "ended") and v[i["n"]]["verdict"] == "not_expired"]
save("controls", [{"n": 900000 + n, **i} for n, i in enumerate(live[:40], 1)])
shutil.copy("docs/rubric.md", "codex-read/rubric.md")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(glob.glob("codex-read/*") + glob.glob("codex-read/data/*")):
        if os.path.isfile(f): z.write(f)
print(out, os.path.getsize(out) // 1024, "KB")
