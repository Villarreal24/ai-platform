# Tasks: Three-Tier Security Architecture & Multi-Tenant Auth

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 750 - 950 lines |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 (Schema & Backend Security Core) → PR 2 (Domain Routers & Schemas) → PR 3 (Frontend Auth & Session) |
| Delivery strategy | auto-chain |
| Chain strategy | feature-branch-chain |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: feature-branch-chain
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | DB Schema, Dependencies, Settings, Security Core (Tier 1/2/3) | PR 1 | `uv run pytest tests/test_security.py` | FastAPI dev `/health` | `supabase/migrations/001_*.sql`, `apps/api/src/ai_platform_api/security/` |
| 2 | Domain Routers (bookings, clients, ai-events, etc.) & Schemas | PR 2 | `uv run pytest tests/test_routers.py` | FastAPI `/docs` OpenAPI | `apps/api/src/ai_platform_api/routers/` |
| 3 | Frontend Auth UI, Middleware Session, TS Codegen | PR 3 | `bun --cwd apps/web test` | Next.js `/login` & `/dashboard` | `apps/web/src/app/(auth)/`, `apps/web/src/middleware.ts` |

---

## Phase 1: Foundation (Schema + Backend Auth & Security Tiers)

- [x] 1.1 Create `supabase/migrations/001_multi_tenant_auth.sql` with `workspace_members`, workspace columns, indexes, and RLS policies.
- [x] 1.2 Update `apps/api/pyproject.toml` with `pyjwt[crypto]`, `pydantic-settings`, `supabase`, `httpx`, `pytest-cov`, and lock with `uv sync`.
- [x] 1.3 Create `apps/api/src/ai_platform_api/config.py` with `Settings` for Supabase URLs, keys, JWT secret, and origins.
- [x] 1.4 Create `apps/api/src/ai_platform_api/envelope.py` and `errors.py` with `ApiResponse[T]` and global exception handlers.
- [x] 1.5 Create `apps/api/src/ai_platform_api/clients/supabase.py` with `get_admin_client()` and `get_user_client(token)` factory.
- [x] 1.6 [RED] Write test for offline JWT decode in `apps/api/tests/test_jwt.py`.
- [x] 1.7 [GREEN] Create `apps/api/src/ai_platform_api/security/jwt.py` with PyJWT HS256 offline verification.
- [x] 1.8 [RED] Write test for Tier 1 `TenantContext` resolution and auto-provisioning in `apps/api/tests/test_tenant.py`.
- [x] 1.9 [GREEN] Create `apps/api/src/ai_platform_api/security/dependencies.py` (`get_tenant_context`).
- [x] 1.10 [RED] Write test for Tier 3 `AdminContext` triple-gating in `apps/api/tests/test_admin_auth.py`.
- [x] 1.11 [GREEN] Create `apps/api/src/ai_platform_api/security/admin.py` (`get_admin_context`).
- [x] 1.12 [RED] Write test for Tier 2 webhook HMAC secret check in `apps/api/tests/test_webhooks_auth.py`.
- [x] 1.13 [GREEN] Create `apps/api/src/ai_platform_api/security/webhooks.py` (`verify_webhook_secret`).
- [x] 1.14 Create `apps/api/src/ai_platform_api/routers/health.py` and `workspaces.py` (`GET /workspaces/me`).

## Phase 2: Core Domain Endpoints & OpenAPI Contract

- [x] 2.1 Create Pydantic v2 schemas in `apps/api/src/ai_platform_api/schemas/` (`booking`, `client`, `ai_event`, `payment`, `integration`, `webhook`, `admin`).
- [x] 2.2 [RED] Write integration tests for Tier 1 CRUD routers (`tests/test_bookings.py`, `tests/test_clients.py`).
- [x] 2.3 [GREEN] Create Tier 1 routers: `routers/bookings.py` and `routers/clients.py`.
- [x] 2.4 Create read-only Tier 1 routers: `routers/ai_events.py`, `routers/payments.py`, `routers/integrations.py`.
- [x] 2.5 Create Tier 2 webhook router: `routers/webhooks.py` (`POST /webhooks/n8n`).
- [x] 2.6 Create Tier 3 admin router: `routers/admin.py` (`GET /admin/analytics`, `GET /admin/workspaces`).
- [x] 2.7 Update `apps/api/main.py` mounting all routers, CORS middleware, and OpenAPI tags.
- [x] 2.8 Regenerate frontend TypeScript types via `bun run generate:api-types` in `apps/web/`.

## Phase 3: Frontend Auth UI & Route Protection

- [x] 3.1 Create `apps/web/src/app/(auth)/login/page.tsx` with Google OAuth button and Magic Link email form.
- [x] 3.2 Create `apps/web/src/app/auth/callback/route.ts` handling Supabase OAuth PKCE exchange.
- [x] 3.3 Update `apps/web/src/middleware.ts` to guard `/dashboard/*` and refresh Supabase auth cookies.
- [x] 3.4 Update `apps/web/src/utils/supabase/config.ts` removing hardcoded `demoWorkspaceId`.
- [x] 3.5 Migrate `apps/web/src/shared/services/data-service.ts` to consume authenticated tenant data.

## Phase 4: Verification & Coverage

- [x] 4.1 Run full backend test suite (`uv run pytest --cov=ai_platform_api --cov-report=term-missing`) and verify >= 70% coverage.
- [x] 4.2 Run full frontend test suite (`bun --cwd apps/web test`) and verify 0 regressions.
- [x] 4.3 Verify 4R review compliance via `make review-4r` or local inspection.
