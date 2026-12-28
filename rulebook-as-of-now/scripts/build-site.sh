#!/usr/bin/env bash
# ABOUTME: Assembles the publishable page: template, accuracy and needs text, the browser copy of the detector, and data.
# ABOUTME: Output goes to data/work/site; the pieces live in site/.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/work/site
node_modules/.bin/esbuild src/detect.ts --bundle --format=esm --log-level=warning --outfile=data/work/site/detector.js
python3 - <<'P'
page = open("site/index.html").read()
for mark, name in (("<!--ACCURACY-->", "accuracy"), ("<!--NEEDS-->", "needs")):
    page = page.replace(mark, open(f"site/{name}.html").read())
open("data/work/site/index.html", "w").write(page)
P
cp site/dated.json site/references.json data/work/site/
