---
name: uv-workspace
description: "Trigger: uv workspace, pyproject.toml, uv sync, uv lock, member, lockfile, monorepo python. Apply uv workspace conventions to apps/api."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when working on the BE app (`apps/api/`) and the task touches Python dependencies, the workspace lockfile, the venv location, or how a Python app is wired into the monorepo.

Activate when the task is one of:
- Adding, upgrading, or removing a Python dependency
- Adding a new Python app or library to the monorepo
- Debugging a `uv` resolution error, lockfile conflict, or venv issue
- Configuring `[tool.uv]` for the workspace
- Deciding where a venv lives (root vs per-app) or how scripts run

## Hard Rules

- **The workspace root is `/Users/Luis.Rios/Documents/projects/ai-platform/`.** The root `pyproject.toml` declares `[tool.uv.workspace]` with `members = ["apps/*"]` and `exclude = ["apps/web"]`. Do not change the exclude unless you also have a Python app to add.
- **There is exactly one `uv.lock`, at the monorepo root.** Per-app `uv.lock` files are not part of the workspace. If you find one inside `apps/<pyapp>/`, delete it.
- **The venv lives at the monorepo root** (`./.venv`) by default. Do not create a per-app venv unless there is a real reason (e.g., conflicting Python versions across apps).
- **The project name in `apps/<pyapp>/pyproject.toml` maps to the Python module name** by replacing hyphens with underscores. `ai-platform-api` → `ai_platform_api`. The package directory must match.
- **Do not run `uv init` inside an existing workspace member.** It creates a new `[project]` table that conflicts with the workspace's. Edit the existing `pyproject.toml`.
- **Use `uv add` (or `uv remove`) for dependency changes** so the lockfile and the `[project.dependencies]` array stay in sync.
- **Python 3.14 is the floor.** `requires-python = ">=3.14"`. Do not lower it.

## Decision Gates

| Need | Action |
|------|--------|
| Add a new dependency to `apps/api` | `cd apps/api && uv add <pkg>` (or edit `pyproject.toml` and run `uv sync` from root) |
| Upgrade a dependency | `cd apps/api && uv add <pkg>@latest` |
| Add a new Python app | Create `apps/<name>/pyproject.toml` with the right project name; the root workspace picks it up via `members = ["apps/*"]` |
| Add a new Python library (not runnable) | Same as a new app, but no `[project.scripts]` entry. Reusable via `ai-platform-api = { workspace = true }` from another app. |
| Need a per-app script | Add a `[project.scripts]` entry pointing to a function in the app's package (e.g., `ai-platform-api = "ai_platform_api:main"`). |
| Need a tool like ruff or pytest | Add as a dev dependency in the app's `pyproject.toml`, or to the root if used by all apps. |
| Resolve a lockfile conflict | `uv lock --upgrade` from root; if the conflict is a real version clash, negotiate with the dependents. |
| Venv location feels wrong | Confirm the workspace is recognized (`uv tree` from root). If not, check the `[tool.uv.workspace]` block and the `exclude` list. |

## Execution Steps

1. From the monorepo root, run `uv tree` to see the current workspace members and their resolved versions.
2. If you need a dependency change, prefer `cd apps/api && uv add <pkg>` so the change is scoped to that member and the root lockfile is updated atomically.
3. Run `uv sync` from the root to apply changes to the shared venv.
4. Verify with `uv run --project apps/api <command>` (e.g., `uv run --project apps/api fastapi dev apps/api/main.py`).
5. Commit the modified `apps/api/pyproject.toml` and the root `uv.lock` together. Never commit one without the other.
6. If you added a new app, also add a README for it and a `.agents/skills/.gitkeep` (and `.agents/agents/.gitkeep` for future agents).

## Output Contract

Return:
- The dependency change (added, removed, upgraded, with version).
- Whether the root `uv.lock` was updated.
- The `uv tree` snippet showing the new state.
- Any `[tool.uv]` config changes.
- The verification command(s) that confirm the new state works.

## References

- `pyproject.toml` at the monorepo root — workspace config.
- `uv.lock` at the monorepo root — single source of truth for resolved versions.
- `apps/api/pyproject.toml` — the API member.
- `.venv/` at the monorepo root — the shared venv.
