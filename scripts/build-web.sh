#!/usr/bin/env bash
# Builds the member web app into app/dist, the folder Vercel serves (app/vercel.json runs this too).
# METAKAI_BASE_URL hosts it in a sub-folder instead of the site root, e.g. METAKAI_BASE_URL=/app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/app"
# .env.local holds local test settings that must never reach a published build.
if [ -e .env.local ] && [ -z "${VERCEL:-}" ]; then
  echo "app/.env.local exists and would be bundled into the web app. Move it out first." >&2
  exit 1
fi

BASE="${METAKAI_BASE_URL:-}"
rm -rf dist
npx expo export --platform web --output-dir dist
# MSYS_NO_PATHCONV stops Git Bash on Windows from rewriting the base path into a Windows path.
MSYS_NO_PATHCONV=1 node ../scripts/web-sw.mjs dist "${BASE:-/}"
echo "Built app/dist"
