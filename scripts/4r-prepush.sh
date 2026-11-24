#!/usr/bin/env bash
# 4r-prepush.sh — Pre-push hook that runs the 4R (5 GGA pillars) review
# against the full PR diff before `git push` lands the commits on the remote.
#
# Install:
#   make install-hooks
# Or manually:
#   cp scripts/4r-prepush.sh .git/hooks/pre-push && chmod +x .git/hooks/pre-push
#
# Behavior:
#   - Runs only when pushing to "origin".
#   - Runs only on branches matching ^(feat|fix|chore|docs|refactor|test|style|perf|build|ci|revert)/.
#   - Skips if the branch has no commits ahead of origin/main (nothing to review).
#   - Calls `gga run --pr-mode --diff-only --no-cache` so the whole PR diff is
#     reviewed in a single invocation (not per-commit).
#   - Uses the root /.gga for PROVIDER/RULES_FILE/STRICT_MODE/TIMEOUT. The
#     apps/*/.gga scopes FILE_PATTERNS to the app being changed.
#
# Environment variables:
#   GGA_PROVIDER       Override the provider from .gga (codex|claude|gpt|kimi-k|github:<model>).
#   GGA_SKIP_PREPUSH=1 Skip the hook entirely (escape hatch for emergencies).
#   GGA_DRY_RUN=1      Print what would be reviewed without invoking gga.

set -euo pipefail

# --- 0. Honor escape hatches -------------------------------------------------

if [[ "${GGA_SKIP_PREPUSH:-0}" == "1" ]]; then
  echo "[4r-prepush] GGA_SKIP_PREPUSH=1, skipping hook."
  exit 0
fi

# --- 1. Read git's pre-push arguments ----------------------------------------
# git passes: <remote_name> <remote_url> to pre-push. Default to origin if manual.
remote="${1:-origin}"
url="${2:-}"

if [[ -z "$remote" ]]; then
  echo "[4r-prepush] No remote name provided; aborting hook."
  exit 1
fi

if [[ "$remote" != "origin" ]]; then
  echo "[4r-prepush] Pushing to '$remote' (not origin). Skipping 4R review."
  exit 0
fi

# --- 2. Detect current branch and filter on conventional branch names --------
branch="$(git rev-parse --abbrev-ref HEAD)"
branch_pattern='^(feat|fix|chore|docs|refactor|test|style|perf|build|ci|revert)/[a-z0-9._-]+$'

if [[ ! "$branch" =~ $branch_pattern ]]; then
  echo "[4r-prepush] Branch '$branch' does not match conventional pattern. Skipping 4R review."
  echo "[4r-prepush] (rename the branch to feat/*/fix/*/chore/*/... to enable the hook)"
  exit 0
fi

# --- 3. Locate the repo root and the canonical config -------------------------
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git rev-parse --show-toplevel)"
root_gga="$repo_root/.gga"

if [[ ! -f "$root_gga" ]]; then
  echo "[4r-prepush] FATAL: canonical config not found at $root_gga"
  echo "[4r-prepush] The 4R framework requires /.gga at the monorepo root."
  exit 1
fi

# --- 4. Detect scope of changes (FE, BE, or root) -----------------------------
# Detect by checking which apps have commits ahead of origin/main.
base_ref="origin/${GGA_BASE_BRANCH:-main}"
if ! git rev-parse --verify "$base_ref" >/dev/null 2>&1; then
  # Fall back to FETCH_HEAD if origin/main is not fetched.
  base_ref="HEAD~1"
fi

changed_files="$(git diff --name-only "$base_ref"...HEAD 2>/dev/null || echo "")"

if [[ -z "$changed_files" ]]; then
  echo "[4r-prepush] No changes ahead of $base_ref; nothing to review."
  exit 0
fi

touches_fe=0
touches_be=0
touches_db=0
touches_root=0

while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$f" in
    apps/web/*)   touches_fe=1 ;;
    apps/api/*)   touches_be=1 ;;
    supabase/*)   touches_db=1 ;;
    apps/*)       : ;;  # some other app under apps/
    packages/*)   : ;;  # shared library; no app-specific scope
    *)            touches_root=1 ;;
  esac
done <<< "$changed_files"

# Build a list of active scopes for the reviewer output.
scopes=()
[[ $touches_root -eq 1 ]] && scopes+=("root")
[[ $touches_fe    -eq 1 ]] && scopes+=("apps/web")
[[ $touches_be    -eq 1 ]] && scopes+=("apps/api")
[[ $touches_db    -eq 1 ]] && scopes+=("supabase")
scope_list="$(IFS=', '; echo "${scopes[*]}")"

echo "[4r-prepush] Branch:  $branch"
echo "[4r-prepush] Remote:  $remote ($url)"
echo "[4r-prepush] Base:    $base_ref"
echo "[4r-prepush] Scopes:  $scope_list"
echo "[4r-prepush] Files:   $(echo "$changed_files" | wc -l | tr -d ' ')"

# --- 5. Resolve the provider -------------------------------------------------
provider=""
case "${GGA_PROVIDER:-}" in
  codex|claude|gpt|kimi-k|deepseek|github:*)
    provider="$GGA_PROVIDER"
    ;;
esac
if [[ -z "$provider" ]]; then
  # Extract PROVIDER="..." from /.gga (simple parse; format is stable).
  provider="$(grep -E '^PROVIDER=' "$root_gga" | head -n1 | sed -E 's/^PROVIDER=["'"'"']?([^"'"'"']+)["'"'"']?$/\1/')"
fi
if [[ -z "$provider" ]]; then
  echo "[4r-prepush] FATAL: PROVIDER not set in $root_gga and GGA_PROVIDER is empty."
  exit 1
fi
export GGA_PROVIDER="$provider"
echo "[4r-prepush] Provider: $GGA_PROVIDER"

# --- 6. Compile active rules & skills into .gga-rules.md ---------------------
"$repo_root/scripts/build-gga-rules.sh" "$scope_list"

# --- 7. Dry-run short circuit ------------------------------------------------
if [[ "${GGA_DRY_RUN:-0}" == "1" ]]; then
  echo "[4r-prepush] GGA_DRY_RUN=1. Skipping gga invocation."
  echo "$changed_files"
  exit 0
fi

# --- 8. Invoke gga -----------------------------------------------------------
# Switch CWD to repo root so GGA finds /.gga and .gga-rules.md.
echo "[4r-prepush] Running 4R review on full PR diff (--pr-mode --diff-only --no-cache)..."

cd "$repo_root"
if gga run --pr-mode --diff-only --no-cache; then
  echo "[4r-prepush] 4R review PASSED. Push will proceed."
  exit 0
else
  rc=$?
  echo ""
  echo "[4r-prepush] 4R review FAILED (exit $rc)."
  echo "[4r-prepush] Fix the reported violations and commit again, or set GGA_SKIP_PREPUSH=1 to bypass."
  exit $rc
fi
