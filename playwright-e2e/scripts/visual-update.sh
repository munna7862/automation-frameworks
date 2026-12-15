#!/usr/bin/env bash
# ==============================================================================
# Regenerate (or just compare) Playwright visual baselines inside the official
# Playwright image, so they match CI's Linux rendering on any host OS.
#
# Usage (from playwright-e2e/, with the DOCKER stack up on localhost:4000/5173):
#   npm run visual:update            # regenerate baselines
#   npm run visual:update -- --check # compare only
# ==============================================================================
set -euo pipefail

PW_VERSION="$(node -p "require('@playwright/test/package.json').version")"
IMAGE="mcr.microsoft.com/playwright:v${PW_VERSION}-noble"
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

UPDATE_FLAG="--update-snapshots"
if [ "${1:-}" = "--check" ]; then
  UPDATE_FLAG=""
fi

echo "Using ${IMAGE} (Playwright ${PW_VERSION}); repository mounted at /work"
docker run --rm --network host --ipc host \
  -v "${REPO_ROOT}:/work" -w /work/playwright-e2e \
  -e ENV=DOCKER -e CI=true \
  "${IMAGE}" \
  bash -c "npx playwright install chrome && npx playwright test src/tests/ui/VisualRegression \
    --config=src/config/playwright.config.ts --project=chrome ${UPDATE_FLAG}"
