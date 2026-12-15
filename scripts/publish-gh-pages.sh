#!/usr/bin/env bash
# ==============================================================================
# Publish a directory to the gh-pages branch, safe against concurrent publishers.
#
# Usage: scripts/publish-gh-pages.sh <source-dir> [destination-dir-on-gh-pages]
# Env:   GH_TOKEN (contents: write), GITHUB_REPOSITORY, optional PUBLISH_ATTEMPTS
#
# The nightly suite publishes five Allure reports plus the portal at the same time.
# Each attempt starts from the newest gh-pages tip (shallow, so a few seconds), copies
# the files in without deleting anything already there (same as keep_files: true), and
# pushes. A rejected push just starts over from the new tip. Namespaces never overlap,
# so a retry can't lose another suite's report.
# ==============================================================================
set -euo pipefail

SRC_DIR="${1:?source directory required}"
DEST_DIR="${2:-}"
ATTEMPTS="${PUBLISH_ATTEMPTS:-10}"
: "${GH_TOKEN:?GH_TOKEN is required}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

SRC_DIR="$(cd "$SRC_DIR" && pwd)"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

AUTH_HEADER="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
echo "::add-mask::$AUTH_HEADER"
REMOTE="${PUBLISH_REMOTE:-https://github.com/${GITHUB_REPOSITORY}.git}"
git_auth() { git -c "http.https://github.com/.extraheader=${AUTH_HEADER}" "$@"; }

for attempt in $(seq 1 "$ATTEMPTS"); do
  rm -rf "$WORK_DIR/site"
  git_auth clone --quiet --depth 1 --single-branch --branch gh-pages "$REMOTE" "$WORK_DIR/site"
  cd "$WORK_DIR/site"

  TARGET="$WORK_DIR/site${DEST_DIR:+/$DEST_DIR}"
  mkdir -p "$TARGET"
  cp -a "$SRC_DIR/." "$TARGET/"
  touch .nojekyll

  git add -A
  if git diff --cached --quiet; then
    echo "Nothing to publish for '${DEST_DIR:-/}'."
    exit 0
  fi
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "deploy: ${DEST_DIR:-portal} from ${GITHUB_SHA:-local} (run ${GITHUB_RUN_ID:-local})"

  if git_auth push --quiet origin HEAD:gh-pages; then
    echo "Published '${DEST_DIR:-/}' to gh-pages on attempt ${attempt}."
    exit 0
  fi

  cd "$WORK_DIR"
  delay=$((RANDOM % 8 + 2))
  echo "::warning::gh-pages moved while publishing '${DEST_DIR:-/}' (attempt ${attempt}/${ATTEMPTS}); retrying from the new tip in ${delay}s."
  sleep "$delay"
done

echo "::error::Could not publish '${DEST_DIR:-/}' to gh-pages after ${ATTEMPTS} attempts."
exit 1
