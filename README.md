# ai-platform

Monorepo for the ai-platform multi-tenant SaaS business automation platform (chatbots, booking management, client follow-ups) for PyMEs.

## Structure

| Path | Stack | Purpose |
| --- | --- | --- |
| `apps/web/` | Next.js 16 (App Router) + React 19 + Tailwind v4 + Bun | Frontend with Supabase SSR Auth & Dashboard |
| `apps/api/` | Python 3.14 + FastAPI + uv | Three-Tier Security Multi-Tenant Backend API |
| `supabase/` | PostgreSQL + Row-Level Security (RLS) + PostgREST | Multi-tenant schema, migrations, and RLS policies |
| `packages/` | (reserved) | Shared libraries between apps |

## Authentication & Security Architecture

The platform implements a **Three-Tier Security Architecture** with multi-tenant data isolation:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                             SECURITY TIERS                                  │
├─────────────────┬───────────────────────────┬───────────────────────────────┤
│ Tier 1 (Tenant) │ PyJWT offline validation  │ User queries execute via      │
│                 │ (HS256) + PostgreSQL RLS  │ user-scoped PostgREST client  │
│                 │ evaluating auth.uid()     │ checking workspace_members    │
├─────────────────┼───────────────────────────┼───────────────────────────────┤
│ Tier 2 (System) │ HMAC constant-time secret │ Webhook ingestion (e.g. n8n)  │
│                 │ comparison                │ scoped by tenant_id           │
├─────────────────┼───────────────────────────┼───────────────────────────────┤
│ Tier 3 (Admin)  │ Triple-gated: Valid JWT + │ Platform analytics and global │
│                 │ app_metadata.platform_role│ management                    │
└─────────────────┴───────────────────────────┴───────────────────────────────┘
```

### Frontend Authentication (Google OAuth & Magic Link)

The frontend uses `@supabase/ssr` with PKCE flow and HttpOnly cookies:
- **Login UI** (`/login`): Supports Google OAuth and Magic Link email OTP.
- **PKCE Callback** (`/auth/callback`): Exchanges authorization code for session tokens.
- **Route Guard Middleware** (`src/middleware.ts`): Automatically guards `/dashboard/*` routes and handles chunked OAuth session cookies (`sb-<project-ref>-auth-token.N`).
- **Account Linking**: Users signing in via Magic Link and subsequently with Google OAuth (with the same email) share the same `auth.uid()` and access the exact same workspace.
- **Workflow Guide**: Full sequence diagrams and details in [`docs/auth-workflow.md`](./docs/auth-workflow.md).

## Tooling

- **Frontend**: Bun workspaces, Next.js 16, React 19, Vitest, Playwright, Tailwind v4
- **Backend**: uv workspaces, Python 3.14, FastAPI, PyJWT, Pydantic v2, Pytest, Ruff
- **Database & Auth**: Supabase (PostgreSQL 15+, GoTrue, PostgREST, RLS)
- **MCP & Persistence**: Engram (persistent memory), Codegraph (multi-language code index)
- **AI agents**: `gentle-ai` OpenSpec SDD workflow & 4R code review

## Engineering Standards

- Commit messages: Conventional Commits, no AI attribution
- **4R code review (5 GGA pillars)** — see [`/AGENTS.md`](./AGENTS.md).
- API contract: FastAPI produces OpenAPI `/openapi.json`, frontend generates TypeScript types via `bun run generate:api-types`.

### 4R (5 GGA pillars) at a glance

| Pillar | Nickname | Focus |
| --- | --- | --- |
| 1. Risk & Security | R1 | Secrets, auth/authz, input validation, dependency risk, privilege boundaries |
| 2. Readability & Clean Code | R2 | Naming, single responsibility, type discipline, centralized domain models |
| 3. Resilience & Error Handling | R3 | No silent failures, structured envelopes (`ApiResponse[T]`), graceful degradation |
| 4. Architecture | A | Layered boundaries, container/presentational, framework-light render mode |
| 5. Reliability & Testing | R4 | Tests verify behavior, ≥70% coverage, E2E on critical paths, deterministic tests |
| 6. Commit & Workflow Hygiene | — | Conventional Commits, no AI attribution, issue-linked PRs, branch naming |

## Quickstart (with Docker, recommended)

The whole monorepo runs in two containers with full env reproducibility — Python 3.14, Bun 1.3.14, and Playwright browsers are all locked in the images.

```bash
# First time setup (build images & install pre-push hooks)
make setup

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
- **Frontend**: http://localhost:3000 (Redirects to `/login`)
- **Backend (Swagger UI)**: http://localhost:8000/docs (or http://localhost:8000/)
- **Backend (Health Check)**: http://localhost:8000/health/

### Useful targets

| Target | What it does |
| --- | --- |
| `make help` | List all targets with descriptions |
| `make build` / `make rebuild` | Build or rebuild Docker images |
| `make test` | Run all available tests |
| `make test-web` | Run frontend Vitest tests |
| `make test-api` | Run backend Pytest tests |
| `make lint` | Lint frontend and backend |
| `make codegen` | Regenerate FE TS types from BE OpenAPI |
| `make clean` | Stop services and remove artifacts |

## Setup (without Docker)

```bash
# 1. Database Setup (in Supabase SQL Editor)
# Run supabase/migrations/001_multi_tenant_auth.sql

# 2. Frontend
cd apps/web
bun install
bun run dev

# 3. Backend
cd apps/api
uv sync
uv run fastapi dev main.py
```

## API Contract

- `GET /` — Redirects to Swagger UI documentation (`/docs`)
- `GET /health/` — Service health check
- `GET /openapi.json` — OpenAPI 3.1 schema (used for TypeScript codegen)
- `GET /workspaces/me` — Authenticated tenant workspace context
- `GET /bookings/`, `POST /bookings/` — Tenant booking management (RLS-gated)
- `GET /clients/`, `POST /clients/` — Tenant client management (RLS-gated)
- `POST /webhooks/n8n` — Tier 2 HMAC-authenticated webhook ingestion
- `GET /admin/analytics` — Tier 3 triple-gated platform admin analytics

## Deployment

### Frontend → Vercel
- Monorepo configured via `vercel.json` (`Root Directory: apps/web`, `Install: bun install --frozen-lockfile`, `Build: bun run build:web`).
- Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` in Vercel project settings.

### Backend → Railway
- Uses production-ready `apps/api/Dockerfile` (multi-stage, non-root user, tini, `fastapi run --workers 4 --proxy-headers`).
- Configure `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, and `WEBHOOK_SECRET` in Railway project settings.
