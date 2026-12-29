# ABOUTME: Turns catch-rate output into review batches that hide whether our list caught each removal.
# ABOUTME: Usage: python3 scripts/removal-batches.py <units.json> <out-dir> <batch-size>
import json, os, sys
units = json.load(open(sys.argv[1])); out = sys.argv[2]; size = int(sys.argv[3])
os.makedirs(out, exist_ok=True)
keep = ("cite", "agency", "heading", "rule", "published", "said", "gone", "gonePassages", "wholeSection")
items = [{"n": i + 1, **{k: u[k] for k in keep}} for i, u in enumerate(units)]
for b in range(0, len(items), size): json.dump(items[b:b + size], open(f"{out}/batch-{b // size + 1}.json", "w"), indent=1, ensure_ascii=False)
print(len(items), "items in", -(-len(items) // size), "batches")
