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
- **Engineering standards — 4R (5 GGA pillars)**:
  - Canonical rules live at [`/AGENTS.md`](../../AGENTS.md). This file is the single source of truth for the framework; the app-specific `apps/<app>/AGENTS.md` files ONLY add stack overrides.
  - FE stack overrides: [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md).
  - BE stack overrides: [`apps/api/AGENTS.md`](../../apps/api/AGENTS.md).
  - Procedural skill (root): [`.agents/skills/4r-review/`](../../.agents/skills/4r-review/).
  - When in doubt, the root `/AGENTS.md` wins. Stack overrides that contradict a pillar are bugs, not bypasses.
- **Discovery by AI tool**: the repo provides `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, and `.github/copilot-instructions.md` so the 4R rules load regardless of which tool is reviewing. All four point at `/AGENTS.md`.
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
| Add a new app's engineering standards | `apps/<app>/AGENTS.md` as a STACK OVERRIDE of the root `/AGENTS.md`; never redefine the 5 pillars there |
| Add a new cross-tool discovery file | A pointer at the repo root that loads `/AGENTS.md` (e.g. `CLAUDE.md`, `GEMINI.md`, `.cursorrules`) |
| Configure the 4R provider for the repo | Set the GitHub repo variable `vars.GGA_PROVIDER` (`codex\|claude\|gpt\|kimi-k\|github:<model>`) — defaults to `codex` (`gpt-6-luna`) |

## Execution Steps

1. Identify whether the task is FE, BE, or monorepo-wide. The directory you are in is the answer.
2. For FE work, also load `apps/web/.agents/skills/nextjs-16-react-19/SKILL.md`, `vercel-react-best-practices/SKILL.md`, `nextjs-dal-security/SKILL.md`, and `tailwind-v4-design-system/SKILL.md`.
3. For BE work, load `apps/api/.agents/skills/fastapi-patterns/SKILL.md`, `fastapi-owasp-security/SKILL.md`, and `uv-workspace/SKILL.md`.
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
