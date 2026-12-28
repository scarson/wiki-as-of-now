#!/usr/bin/env bash
# ABOUTME: Downloads the official section-by-section change history (amended and removed dates) for every title.
# ABOUTME: Writes data/raw/versions/title-N.json; skips files already present.
set -uo pipefail
cd "$(dirname "$0")/.."; mkdir -p data/raw/versions
seq 1 50 | grep -v '^35$' | xargs -P 3 -I{} sh -c '[ -s data/raw/versions/title-{}.json ] || { curl -sS --fail --compressed --retry 5 --retry-all-errors -m 600 -o data/raw/versions/title-{}.part https://www.ecfr.gov/api/versioner/v1/versions/title-{}.json && mv data/raw/versions/title-{}.part data/raw/versions/title-{}.json || echo FAILED {}; }'
echo done
