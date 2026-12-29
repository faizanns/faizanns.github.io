#!/usr/bin/env bash
# Publish: bring main, the branch GitHub Pages serves, up to date with dev, without the working notes CLAUDE.md and
# HANDOFF.md. Commits on main only; pushing stays a separate step: git push origin main.
#
# Usage, from a clean dev: tools/publish.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

notes=(CLAUDE.md HANDOFF.md)

[ "$(git branch --show-current)" = dev ] || { echo 'Run this from dev.' >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo 'Commit or stash the changes on dev first.' >&2; exit 1; }
trap 'git checkout -q dev 2>/dev/null || true' EXIT

if git show-ref -q --verify refs/heads/main; then
  git checkout -q main
  # A change to the notes on dev conflicts with their removal on main; removing them again settles it.
  git merge -q --no-ff --no-commit dev >/dev/null 2>&1 || true
else
  git checkout -q -b main dev
fi
git rm -q --ignore-unmatch -- "${notes[@]}"

if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
  echo 'Conflicts outside the notes; resolve them on main by hand:' >&2
  git diff --name-only --diff-filter=U >&2
  trap - EXIT
  exit 1
fi
if git diff --cached --quiet && [ ! -f .git/MERGE_HEAD ]; then
  echo 'main already matches dev.'
  exit 0
fi
git commit -q -m "Publish dev at $(git rev-parse --short dev)"
echo "main is at $(git rev-parse --short main). To go live: git push origin main"
