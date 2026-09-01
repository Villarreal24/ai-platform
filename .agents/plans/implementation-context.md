# ai-platform — Implementation Context (Source of Truth)

> **Usage**: Paste this document as context in a new conversation to implement the three-tier security architecture. Read alongside `multi-tenant-auth-plan.md` for the full implementation plan.

> [!NOTE]
> **Partial Phase 1 work already done**: Backend dependencies (`pyjwt[crypto]`, `pydantic-settings`, `supabase`, `httpx`, `pytest`, `ruff`) were added to `apps/api/pyproject.toml` and `uv.lock` was updated. These changes are **uncommitted** in git. No source files were created yet — all code creation starts fresh.

---

## Project Context

**ai-platform** is a multi-tenant SaaS platform for AI-driven business automation (chatbots, booking management, client follow-ups) targeting small businesses (PyMEs) in Sonora, México.

The platform is a **monorepo** with two apps:
1. **`apps/web/`**: Next.js 16 (App Router) + React 19 + Tailwind v4 — handles UI, session cookies (Supabase Auth), dashboard pages
2. **`apps/api/`**: FastAPI (Python 3.14) — handles business logic, data access, webhook ingestion, AI interaction tracking

---

## Current State (What Exists)

### Backend (`apps/api/`)
- **Entry point**: `apps/api/main.py` — minimal FastAPI with only `GET /` and `GET /items/{item_id}` demo routes
- **Package**: `apps/api/src/ai_platform_api/` — empty except `__init__.py`
- **Package manager**: **uv** (NOT Poetry). Root `pyproject.toml` orchestrates workspace. `apps/api/pyproject.toml` is the app manifest.
- **Python**: 3.14 (pinned in `.python-version`)
- **Dependencies installed**: `fastapi[standard]>=0.141.1`, `pyjwt[crypto]>=2.10`, `pydantic-settings>=2.9`, `supabase>=2.15`, `httpx>=0.28`
- **Dev dependencies installed**: `pytest>=8.3`, `pytest-asyncio>=0.25`, `pytest-cov>=6.0`, `ruff>=0.11`
- **Docker**: Production-ready multi-stage `Dockerfile` (tini, non-root user UID 10001, `fastapi run --workers 4 --proxy-headers`)
- **No business logic, auth, services, or routers implemented yet**

### Frontend (`apps/web/`)
- **Framework**: Next.js 16, React 19, Chakra UI v3, Tailwind v4, bun
- **Supabase SSR**: Fully configured — 3 client boundaries:
  - `utils/supabase/client.ts` → browser client (publishable key)
  - `utils/supabase/server.ts` → server component client (cookies)
  - `utils/supabase/admin.ts` → service role client (`server-only`)
- **Auth flow**: **NOT IMPLEMENTED** — no login page, no signup, no auth callback
- **Middleware**: `src/middleware.ts` → `updateSession()` refreshes Supabase cookies on every request
- **Data access**: RSC pages call `data-service.ts` → `_lib/service.ts` → `createAdminClient()` directly to Supabase
- **Tenant isolation**: Hardcoded `demoWorkspaceId = "00000000-0000-0000-0000-000000000001"` in `utils/supabase/config.ts`
- **API routes (BFF)**: GET endpoints for bookings, clients, ai-events — all locked to demo workspace
- **Mock data**: Payments and some AI events are still static TS arrays in `shared/data/`
- **Dashboard pages**: `/dashboard`, `/dashboard/bookings`, `/dashboard/clients`, `/dashboard/ai-activity`, `/dashboard/payments`, `/dashboard/settings`
- **OpenAPI codegen**: Script exists (`scripts/generate-api-types.ts`) but no types generated yet (FastAPI has no real endpoints)

### Supabase Schema (Live Production)

**Tables** (all have RLS enabled but **zero policies exist yet**):

| Table | Key columns | Live rows |
| :--- | :--- | :--- |
| `workspaces` | `id`, `name`, `created_at` (needs: `plan`, `is_active`, `updated_at`, `ai_interactions_*`) | ~1 |
| `clients` | `id`, `workspace_id`, `name`, `email`, `phone`, `created_at` | 11 |
| `bookings` | `id`, `workspace_id`, `client_id`, `title`, `date`, `status`, `notes`, `created_at` | 8 |
| `payments` | `id`, `workspace_id`, `booking_id`, `amount`, `status`, `created_at` | 3 |
| `ai_events` | `id`, `workspace_id`, `type`, `message`, `metadata (JSONB)`, `created_at` | 14 |
| `integrations` | `id`, `workspace_id`, `type`, `status`, `created_at` | 3 |

**Does NOT exist yet**: `workspace_members` table, RLS policies, `plan`/`is_active`/`updated_at` columns on workspaces.

---

## Monorepo Conventions

- **App boundaries enforced by directory**: `apps/web/` (FE, TS, bun) and `apps/api/` (BE, Python, uv). No cross-app imports.
- **API contract flows BE → FE**: FE regenerates TS types from `apps/api/openapi.json` via `bun run generate:api-types`
- **Conventional Commits only, no AI attribution**
- **FE standards**: `apps/web/AGENTS.md` (GGA pillars: Risk, Readability, Resilience, Architecture, Reliability)
- **BE skills**: `apps/api/.agents/skills/` — `fastapi-patterns`, `openapi-authoring`, `uv-workspace`, `python-3-14-modern`
- **Engram project name**: `ai-platform`
- **Response envelope**: All API responses MUST use `ApiResponse<T> = { ok: boolean, data?: T, error?: string, meta?: Record<string, unknown> }`

### Key FastAPI Conventions (from `fastapi-patterns` skill)
- Type every request/response with Pydantic v2 models
- Use `Annotated[Type, Depends(...)]` (not legacy `=Depends(...)`)
- All responses use structured envelope (see above)
- No business logic in route handlers — handlers orchestrate, services compute
- `main.py` stays at `apps/api/main.py` as the single entrypoint
- Business logic goes in `apps/api/src/ai_platform_api/services/`

### Key OpenAPI Conventions (from `openapi-authoring` skill)
- Every endpoint declares `response_model`, `status_code`, `tags`, `summary`
- Errors declared in `responses={...}` for the FE to generate typed error handling
- Tags by domain: `bookings`, `clients`, `health`, `admin`, `webhooks`
- Field descriptions via `Field(description=...)`

---

## Architecture Decisions Made

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| Login method | Google OAuth + Magic Link | Low friction for PyMEs, Supabase supports both natively |
| Data access from FastAPI | Supabase Python SDK (`supabase-py`) | Familiar API, consistent with FE patterns |
| RLS strategy | **Three-tier hybrid** | Tenant=RLS enforced, System=service role, Admin=service role+role gate |
| JWT verification | PyJWT offline (HS256, aud=authenticated) | No network hop, fast, `python-jose` is unmaintained |
| Workspace provisioning | Auto-provision on first API call | Zero friction for new users |
| Migration strategy | Incremental | One resource at a time from direct Supabase → FastAPI |
| Workspace model | Multi-user from start | `workspace_members` table with roles (owner/admin/member) |
| Admin role storage | `app_metadata.platform_role` | User-uneditable, set via service role or direct DB |
| Package manager | uv (NOT Poetry) | Already configured in monorepo |
| Python version | 3.14 | Pinned in project |

---

## Three-Tier Security Model (Summary)

### Tier 1 — Tenant (User-facing endpoints)
- **Auth**: User JWT verified offline via PyJWT
- **Client**: `get_user_client(jwt)` → anon key + `postgrest.auth(jwt)` → **RLS enforced**
- **Safety**: Even if Python forgets `.eq("workspace_id", ...)`, RLS blocks cross-tenant access at DB level
- **Endpoints**: `/workspaces/me`, `/bookings`, `/clients`, `/payments`, `/ai-events`, `/integrations`

### Tier 2 — System (Webhooks, external APIs)
- **Auth**: HMAC secret in `X-Webhook-Secret` header, constant-time comparison
- **Client**: `get_admin_client()` → service role key → **bypasses RLS**
- **No user context**: System-level operations targeting specific tenant by ID
- **Endpoints**: `/webhooks/n8n`

### Tier 3 — Admin (Platform owner only)
- **Auth**: Triple-gated — valid JWT + `app_metadata.platform_role == "platform_admin"` + service role
- **Client**: `get_admin_client()` → service role key → **bypasses RLS**
- **`app_metadata`**: Stored in `auth.users.raw_app_meta_data`, **cannot be self-assigned by users**
- **Endpoints**: `/admin/analytics`, `/admin/workspaces`

---

## Implementation Phases

### Phase 1 — Foundation (Schema + Backend Auth)
1. Supabase migration: `workspace_members`, evolve `workspaces`, RLS policies
2. Config (`pydantic-settings`), Supabase clients, JWT verification
3. Three security dependencies (Tier 1, 2, 3)
4. Health + workspace endpoints
5. Set `platform_admin` role on owner user

### Phase 2 — Core Data Endpoints (Incremental)
1. CRUD: bookings, clients, ai-events, payments, integrations (all Tier 1)
2. OpenAPI codegen → FE types
3. FE API client migration (one resource at a time)

### Phase 3 — Auth UI + Protected Routes
1. Login page (Google OAuth + Magic Link)
2. Auth callback route (`/auth/callback`)
3. Protected route middleware (redirect unauthenticated → `/login`)
4. Remove `demoWorkspaceId`

### Phase 4 — Operational
1. Webhook endpoint (Tier 2)
2. Admin analytics (Tier 3)
3. Usage tracking, test suite (≥ 70%), Docker verification

---

## Running the Project

```bash
# Docker (recommended)
make setup     # First time
make run       # FE :3000, BE :8000
make logs      # Tail all

# Without Docker
cd apps/web && bun install && bun run dev           # FE
cd apps/api && uv sync && uv run fastapi dev main.py  # BE

# Tests
cd apps/web && bun run test                          # FE unit
cd apps/api && uv run pytest --cov=ai_platform_api   # BE
```

---

## Files to Read Before Implementing

1. `apps/api/.agents/skills/fastapi-patterns/SKILL.md` — FastAPI conventions
2. `apps/api/.agents/skills/openapi-authoring/SKILL.md` — OpenAPI contract rules
3. `apps/web/AGENTS.md` — FE engineering standards (GGA pillars)
4. `apps/web/.agents/skills/supabase/SKILL.md` — Supabase security rules (CRITICAL for RLS)
5. `.agents/plans/multi-tenant-auth-plan.md` — The full implementation plan with code
