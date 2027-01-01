#!/usr/bin/env bash
# See mobile-automation/README.md for the pinned APK and disposable backend setup.
set -euo pipefail
if [[ $# -ne 0 ]]; then
  echo "Legacy spec selection is quarantined. Run only the pinned Android baseline." >&2
  exit 1
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
npm run test:smoke
