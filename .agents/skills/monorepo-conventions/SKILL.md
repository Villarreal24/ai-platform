---
name: monorepo-conventions
description: "Trigger: monorepo, workspace, ai-platform structure, apps/web, apps/api, root package.json, root pyproject.toml. Apply ai-platform monorepo conventions."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill whenever you are working inside `/Users/Luis.Rios/Documents/projects/ai-platform/` and need to know where a thing belongs, how to run a thing, or how a thing should be structured.

Activate when the task is one of:
- Adding a new app, package, or shared library
- Running or testing the FE or the BE
- Configuring tooling that affects more than one app
- Setting up or debugging MCPs (codegraph, engram, context7)
- Resolving which agent or skill should be loaded for a given task

## Hard Rules

- **App boundaries are enforced by directory**: `apps/web/` (FE, TypeScript, bun workspace) and `apps/api/` (BE, Python, uv workspace). Cross-app imports at compile time are forbidden.
- **The API contract flows from BE to FE**: the FE regenerates TS types from `apps/api/openapi.json` via `bun run generate:api-types`. Never hand-edit generated types.
- **Skills and agents are hybrid-scoped**: root `.agents/` holds monorepo-wide skills; `apps/<app>/.agents/` holds app-specific skills and agents. The root `.atl/skill-registry.md` is the single index for user-level skills.
- **Conventional Commits only, no AI attribution** in commit messages.
- **Engineering standards**: FE follows `apps/web/AGENTS.md` (GGA pillars). BE has no equivalent file yet; the per-app agent skills are the closest thing.
- **The MCP engram project name is `ai-platform`**. Never reference the old names `ai-powered-saas-platform` or `ai-platform-backend`.

## Decision Gates

| Need | Action |
|------|--------|
| Add a new TS app or library | `apps/<name>/package.json` + add to root `package.json` workspaces |
| Add a new Python app or library | `apps/<name>/pyproject.toml`; root `pyproject.toml` already excludes `apps/web` |
| Add a new workspace-wide script | Root `package.json` `scripts` section |
| Add a new monorepo-wide skill | `.agents/skills/<name>/SKILL.md` at the root |
| Add a new app-specific skill | `apps/<app>/.agents/skills/<name>/SKILL.md` |
| Add a new agent | `apps/<app>/.agents/agents/<name>.md` |
| Add a shared TS library | `packages/<name>/package.json`; add to root `package.json` workspaces |
| Add a shared Python library | `packages/<name>/pyproject.toml`; consider adding to root `pyproject.toml` workspace members |

## Execution Steps

1. Identify whether the task is FE, BE, or monorepo-wide. The directory you are in is the answer.
2. For FE work, also load `apps/web/.agents/skills/nextjs-16-react-19/SKILL.md` and `chakra-ui-v3/SKILL.md`.
3. For BE work, load `apps/api/.agents/skills/fastapi-patterns/SKILL.md` and `uv-workspace/SKILL.md`.
4. For cross-app work (e.g., adding an endpoint and consuming it from the FE), load `api-contract-codegen/SKILL.md`.
5. Run commands from the monorepo root when orchestration matters (`bun run test:web`, `bun run dev:api`), or from inside `apps/<app>/` for app-specific work.
6. After structural changes, refresh the skill registry: `gentle-ai skill-registry refresh --force` (only updates user-level skills; project skills live in their own `.agents/skills/` trees).

## Output Contract

Return:
- Which app or scope owns the change.
- The exact command(s) to run for verification.
- Any cross-app impact (regenerated types, new env vars, MCP reinit).

## References

- `apps/web/AGENTS.md` — FE engineering standards (GGA pillars).
- `.atl/skill-registry.md` — user-level skills index.
- `package.json` and `pyproject.toml` at the monorepo root — workspace orchestration.
