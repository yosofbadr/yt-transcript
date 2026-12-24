#!/bin/bash
# Publishes the committed raycast/ folder to the Raycast store. The store builds from the
# raycast/extensions repo, so this copies the folder to extensions/youtube-transcript on a branch of
# the fork and pushes it. test/ stays here, because the store takes only the extension itself.
# Usage: publish-raycast.sh "<commit message>" [branch]
# Set DRY_RUN=1 to show the change without pushing. RAYCAST_FORK names another fork.
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$PWD"
message="${1:?Give a commit message}"
branch="${2:-ext/youtube-transcript}"
fork="${RAYCAST_FORK:-yosofbadr/extensions}"
url="git@github.com:$fork.git"
target=extensions/youtube-transcript
if [ -n "$(git status --porcelain raycast)" ]; then
  echo "Commit the changes in raycast/ first. Only committed files are published." >&2
  exit 1
fi
# A branch that is not on the fork yet starts from the fork's main, brought up to date with the store.
from="$branch"
if ! git ls-remote --exit-code --heads "$url" "$branch" >/dev/null; then
  gh repo sync "$fork" --branch main
  from=main
fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git clone --quiet --depth 1 --filter=blob:none --sparse --branch "$from" "$url" "$work/store"
cd "$work/store"
git sparse-checkout set "$target"
rm -rf "$target"
mkdir -p "$target"
git -C "$repo" archive HEAD:raycast | tar -x -C "$target"
rm -rf "$target/test"
git add -A "$target"
if git diff --cached --quiet; then
  echo "The store copy on $branch already matches"
  exit 0
fi
git diff --cached --stat
if [ -n "${DRY_RUN:-}" ]; then
  echo "Dry run: nothing pushed"
  exit 0
fi
git commit --quiet -m "$message"
git push "$url" "HEAD:refs/heads/$branch"
