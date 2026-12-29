#!/usr/bin/env bash
# ABOUTME: Bundles one TypeScript script with esbuild and runs it in Node, passing arguments through.
# ABOUTME: Bundling is needed because the unchanged comparison detector uses extensionless imports.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
name="$1"; shift
mkdir -p "$root/data/work/bin"
"$root/node_modules/.bin/esbuild" "$root/scripts/$name.ts" --bundle --platform=node --format=esm --log-level=warning \
	--outfile="$root/data/work/bin/$name-$$.mjs"
cd "$root"
export NODE_USE_ENV_PROXY=1
exec node --max-old-space-size=10000 "$root/data/work/bin/$name-$$.mjs" "$@"
