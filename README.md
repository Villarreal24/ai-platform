# ai-platform

Monorepo for the ai-platform product. No official product name yet.

## Structure

| Path | Stack | Purpose |
| --- | --- | --- |
| `apps/web/` | Next.js 16 + React 19 + Chakra UI v3 + bun | Frontend ("NexusAI" internal name) |
| `apps/api/` | Python 3.14 + FastAPI + uv | Backend API |
| `packages/` | (reserved) | Shared libraries between apps |

## Tooling

- **Frontend**: bun workspaces, Vitest, Playwright
- **Backend**: uv workspaces, FastAPI, Pydantic v2
- **MCP**: codegraph (multi-language index), engram (persistent memory), context7 (docs)
- **AI agents**: `gentle-ai` skills and agents, hybrid scope (root + per-app)

## Engineering standards

- Commit messages: Conventional Commits, no AI attribution
- Frontend pillars: see `apps/web/AGENTS.md` (GGA: Risk, Readability, Resilience, Architecture, Reliability)
- API contract: the backend owns the source of truth, the frontend regenerates TS types from `/openapi.json` at build time

## Setup

```bash
# Frontend
cd apps/web
bun install
bun run dev

# Backend
cd apps/api
uv sync
uv run fastapi dev main.py
```

## API contract

- `GET /docs` — Swagger UI
- `GET /openapi.json` — OpenAPI schema, used by the frontend to generate typed clients

## Monorepo conventions

Skills and agents live in `.agents/` at the appropriate scope. Two layers exist, with different discovery mechanisms:

- **User-level skills** (the global toolchain) — listed in `.atl/skill-registry.md`. Auto-refreshed via `gentle-ai skill-registry refresh --force`.
- **Project-level skills and agents** (this repo) — listed below. They are not auto-discovered; load them by reading the `SKILL.md` or agent file directly.

### Project skills

| Scope | Skill | Purpose |
| --- | --- | --- |
| Root (`.agents/skills/`) | `monorepo-conventions` | Boundaries, workspace commands, MCP project name |
| Root (`.agents/skills/`) | `api-contract-codegen` | Regenerate FE TS types from BE OpenAPI |
| FE (`apps/web/.agents/skills/`) | `nextjs-16-react-19` | RSC vs `"use client"`, hydration, data fetching |
| FE (`apps/web/.agents/skills/`) | `chakra-ui-v3` | v3 primitives, theme tokens, presentational vs container |
| FE (`apps/web/.agents/skills/`) | `gga-pillars-enforcer` | Compressed reminder of the 5 GGA pillars for review |
| FE (`apps/web/.agents/skills/`) | `supabase` (vendored) | Supabase access patterns and 3 client boundaries |
| FE (`apps/web/.agents/skills/`) | `supabase-postgres-best-practices` (vendored) | SQL, RLS, and Postgres patterns |
| BE (`apps/api/.agents/skills/`) | `fastapi-patterns` | Endpoints, Pydantic v2, async, structured envelopes |
| BE (`apps/api/.agents/skills/`) | `uv-workspace` | uv workspace member patterns and lockfile |
| BE (`apps/api/.agents/skills/`) | `openapi-authoring` | Write endpoints that produce a good OpenAPI schema |
| BE (`apps/api/.agents/skills/`) | `python-3-14-modern` | T-strings, deferred annotations, free-threading, JIT |

### Project agents

| Agent | Scope | Loads |
| --- | --- | --- |
| `frontend-engineer` | FE | All FE skills + GGA pillars + api-contract-codegen |
| `nextjs-specialist` | FE | Focused on Next.js 16 / React 19 mechanics |
| `chakra-ui-specialist` | FE | Focused on v3 components and the design system |
| `supabase-engineer` | FE | Supabase boundaries, RLS, and SQL patterns |

The BE has an empty `apps/api/.agents/agents/` folder with a `.gitkeep` placeholder. Add BE agents as the BE work scales.
