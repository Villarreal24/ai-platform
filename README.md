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

Skills and agents live in `.agents/` at the appropriate scope:

- `.agents/` (root) — monorepo-wide skills (conventions, codegen, cross-cutting review)
- `apps/web/.agents/` — frontend skills (Next.js, Chakra, GGA, Supabase) and agents
- `apps/api/.agents/` — backend skills (FastAPI, uv, OpenAPI authoring) and agents

Skill registry lives at `.atl/skill-registry.md` (single source for the whole monorepo).
