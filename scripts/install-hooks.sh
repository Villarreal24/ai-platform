#!/usr/bin/env bash
# install-hooks.sh — Install the 4R pre-push hook into the current repo's .git/hooks.
#
# Idempotent: re-running overwrites the pre-push hook with the latest version.
#
# Usage:
#   ./scripts/install-hooks.sh
#   make install-hooks

set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
src="$repo_root/scripts/4r-prepush.sh"
dst="$repo_root/.git/hooks/pre-push"

if [[ ! -f "$src" ]]; then
  echo "FATAL: $src not found. Run from the repo root."
  exit 1
fi

cp "$src" "$dst"
chmod +x "$dst"

echo "Installed pre-push hook → $dst"
echo "Source: $src"
echo ""
echo "Verify with: ls -la $dst"
echo "Bypass with: GGA_SKIP_PREPUSH=1 git push"
