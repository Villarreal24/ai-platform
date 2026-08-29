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

## Quickstart (with Docker, recommended)

The whole monorepo runs in two containers with full env reproducibility — Python 3.14, bun 1.3.14, and Playwright browsers are all locked in the images.

```bash
# First time only
make setup       # builds the Docker images

# Start both services
make run         # FE on :3000, BE on :8000

# Tail logs
make logs        # both
make logs-api    # backend only
make logs-web    # frontend only

# Stop
make down
```

Open:
- Frontend: http://localhost:3000
- Backend (Swagger UI): http://localhost:8000/docs

### Useful targets

| Target | What it does |
| --- | --- |
| `make help` | List all targets with descriptions |
| `make build` / `make rebuild` | Build or rebuild Docker images |
| `make test` | Run all available tests (FE unit + e2e) |
| `make test-web` / `make test-e2e` | Run a specific test suite |
| `make lint` | Lint the frontend |
| `make codegen` | Regenerate FE TS types from BE OpenAPI |
| `make clean` | Stop services and remove artifacts |

## Setup (without Docker)

If you prefer to run things natively (faster iteration, less container overhead):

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

You will need Python 3.14, bun 1.3+, and `npx playwright install` for the e2e tests. The Docker setup is recommended to avoid version drift across machines.

## Deployment

### Frontend → Vercel

The `vercel.json` at the repo root tells Vercel this is a monorepo:

- **Root Directory**: `apps/web` (read from `vercel.json`)
- **Framework**: Next.js (auto-detected)
- **Runtime**: Bun 1.4.x (`bunVersion` field)
- **Install command**: `bun install --frozen-lockfile` from the repo root
- **Build command**: `bun run build:web` (the root script)
- **Output directory**: `apps/web/.next`

To deploy:

1. Import `Villarreal24/ai-platform` from Vercel.
2. Vercel reads `vercel.json` and configures the build automatically.
3. Add environment variables from `apps/web/.env.example` in the Vercel dashboard.

Note: Vercel does NOT use `Dockerfile.web`. It has its own Next.js build pipeline.

### Backend → Railway

The Dockerfile at `apps/api/Dockerfile` is production-ready: multi-stage build, non-root user (UID 10001), tini as PID 1 for signal handling, healthcheck, and `fastapi run --workers 4 --proxy-headers`.

To deploy:

1. New Project in Railway → Deploy from GitHub → `Villarreal24/ai-platform`.
2. Railway detects `apps/api/Dockerfile` automatically (no override needed).
3. Set environment variables in the Railway dashboard.
4. The CMD in the Dockerfile runs `tini -- fastapi run ... --workers 4 --proxy-headers`. `--proxy-headers` is required because Railway terminates TLS at their edge.

Note: If you need to tune workers for your Railway plan (e.g., hobby plan with 512MB RAM may need `--workers 2`), override the start command in the Railway dashboard.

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
