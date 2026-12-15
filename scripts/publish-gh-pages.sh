#!/usr/bin/env bash
# ==============================================================================
# Publish a directory to the gh-pages branch, safe against concurrent publishers.
#
# Usage: scripts/publish-gh-pages.sh <source-dir> [destination-dir-on-gh-pages]
# Env:   GH_TOKEN (contents: write), GITHUB_REPOSITORY, optional PUBLISH_ATTEMPTS,
#        optional PUBLISH_REMOVE_LIST (a file of paths, relative to the destination, to delete
#        in the same commit; used by the results-history retention job)
#
# The nightly suite publishes five Allure reports plus the portal at the same time.
# We clone the newest gh-pages tip once (shallow), copy the files in without deleting
# anything already there (same as keep_files: true), commit, and push. When the push is
# rejected because another publisher got there first, we fetch the new tip and
# cherry-pick our one commit onto it, which takes a second even for a large report, so
# a big report no longer loses every race to small ones. Namespaces never overlap, so
# the cherry-pick is clean; if it ever isn't, that attempt starts over from a fresh copy.
# Waits between attempts grow and are jittered so publishers spread out.
# ==============================================================================
set -euo pipefail

SRC_DIR="${1:?source directory required}"
DEST_DIR="${2:-}"
ATTEMPTS="${PUBLISH_ATTEMPTS:-20}"
: "${GH_TOKEN:?GH_TOKEN is required}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

SRC_DIR="$(cd "$SRC_DIR" && pwd)"
if [ -n "${PUBLISH_REMOVE_LIST:-}" ]; then
  PUBLISH_REMOVE_LIST="$(cd "$(dirname "$PUBLISH_REMOVE_LIST")" && pwd)/$(basename "$PUBLISH_REMOVE_LIST")"
fi
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

AUTH_HEADER="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
echo "::add-mask::$AUTH_HEADER"
REMOTE="${PUBLISH_REMOTE:-https://github.com/${GITHUB_REPOSITORY}.git}"
git_auth() { git -c "http.https://github.com/.extraheader=${AUTH_HEADER}" "$@"; }

GIT_BOT=(-c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com')

# Deletes the files named in PUBLISH_REMOVE_LIST under the destination. Only plain relative
# paths are accepted, so a bad line can never reach outside the destination folder.
remove_listed_files() {
  local target="$1" line
  while IFS= read -r line || [ -n "$line" ]; do
    [ -z "$line" ] && continue
    case "$line" in
      /* | *..* | *\\* )
        echo "::error::Refusing to remove '$line': only plain paths inside '${DEST_DIR:-/}' are allowed."
        exit 1
        ;;
    esac
    rm -f -- "$target/$line"
  done < "$PUBLISH_REMOVE_LIST"
}

# Builds a fresh commit on the newest tip. Exits 0 straight away when nothing changed.
prepare_commit() {
  cd "$WORK_DIR"
  rm -rf "$WORK_DIR/site"
  git_auth clone --quiet --depth 1 --single-branch --branch gh-pages "$REMOTE" "$WORK_DIR/site"
  cd "$WORK_DIR/site"

  TARGET="$WORK_DIR/site${DEST_DIR:+/$DEST_DIR}"
  mkdir -p "$TARGET"
  cp -a "$SRC_DIR/." "$TARGET/"
  if [ -n "${PUBLISH_REMOVE_LIST:-}" ]; then
    remove_listed_files "$TARGET"
  fi
  touch .nojekyll

  git add -A
  if git diff --cached --quiet; then
    echo "Nothing to publish for '${DEST_DIR:-/}'."
    exit 0
  fi
  git "${GIT_BOT[@]}" commit --quiet -m "deploy: ${DEST_DIR:-portal} from ${GITHUB_SHA:-local} (run ${GITHUB_RUN_ID:-local})"
  OUR_COMMIT="$(git rev-parse HEAD)"
}

# Moves our commit onto the newest tip. Returns 1 when it can't be applied cleanly.
rebase_onto_new_tip() {
  git_auth fetch --quiet --depth 1 origin gh-pages || return 1
  git checkout --quiet --detach FETCH_HEAD || return 1
  if ! git "${GIT_BOT[@]}" cherry-pick --allow-empty --keep-redundant-commits "$OUR_COMMIT" >/dev/null 2>&1; then
    git cherry-pick --abort >/dev/null 2>&1 || true
    return 1
  fi
  OUR_COMMIT="$(git rev-parse HEAD)"
}

prepare_commit
for attempt in $(seq 1 "$ATTEMPTS"); do
  if git_auth push --quiet origin HEAD:gh-pages; then
    echo "Published '${DEST_DIR:-/}' to gh-pages on attempt ${attempt}."
    exit 0
  fi

  # Grows from about 1-3s to at most about 15-20s, with jitter.
  base=$(( attempt < 8 ? attempt * 2 : 15 ))
  delay=$(( base + RANDOM % 5 ))
  echo "::warning::gh-pages moved while publishing '${DEST_DIR:-/}' (attempt ${attempt}/${ATTEMPTS}); retrying on the new tip in ${delay}s."
  sleep "$delay"

  if ! rebase_onto_new_tip; then
    echo "::warning::Could not move the commit onto the new tip; starting over from a fresh copy."
    prepare_commit
  fi
done

echo "::error::Could not publish '${DEST_DIR:-/}' to gh-pages after ${ATTEMPTS} attempts."
exit 1
