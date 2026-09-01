# Design: Three-Tier Security Architecture & Multi-Tenant Auth

## Technical Approach

We implement a defense-in-depth model across three security tiers:
1. **Tier 1 (Tenant)**: User JWT verified offline via PyJWT. DB access is executed via a user-scoped PostgREST client (`postgrest.auth(jwt)`) where PostgreSQL RLS policies enforce `auth.uid()` membership in `workspace_members`.
2. **Tier 2 (System)**: Webhooks (n8n) verified with constant-time HMAC comparison on `X-Webhook-Secret`. Uses service-role client targeted by explicit tenant ID.
3. **Tier 3 (Admin)**: Platform admin endpoints triple-gated (Valid JWT + `app_metadata.platform_role == "platform_admin"` + service role).

## Architecture Decisions

| Decision | Options Considered | Tradeoffs | Selected Decision & Rationale |
|:---|:---|:---|:---|
| **RLS Enforcement** | A) Application-layer filtering only<br>B) Hybrid 3-tier RLS in PostgreSQL | A is simpler but leaks data on Python bugs. B guarantees DB-level isolation. | **Option B**: PostgreSQL RLS is the single source of truth for tenant boundaries. |
| **JWT Verification** | A) Remote verification (`/auth/v1/user`)<br>B) Offline HS256 PyJWT | A introduces 50-150ms network latency per request. B is stateless, fast (<1ms). | **Option B**: PyJWT with `SUPABASE_JWT_SECRET` and `aud="authenticated"`. |
| **Workspace Resolution** | A) Frontend passes `workspace_id` header<br>B) Backend resolves from `workspace_members` | A allows header spoofing without strict checks. B is cryptographically bound to `auth.uid()`. | **Option B**: FastAPI dependency resolves tenant context and auto-provisions if first login. |
| **Admin Authorization** | A) `user_metadata.platform_role`<br>B) `app_metadata.platform_role` | A is editable by client. B can ONLY be set by service-role or direct SQL. | **Option B**: Triple-gated via immutable `app_metadata.platform_role`. |

## Data Flow

```
[ Tier 1: User Request ]
  Client (FE) ──(Bearer <jwt>)──→ FastAPI /bookings ──→ PyJWT Verify ──→ Resolve Workspace
                                                            │
                                                     User-scoped DB Client
                                                            │
                                            PostgreSQL (RLS auth.uid() check)

[ Tier 2: System Webhook ]
  n8n ──(X-Webhook-Secret)──→ FastAPI /webhooks/n8n ──→ HMAC Match ──→ Service Role DB Client

[ Tier 3: Platform Admin ]
  Admin ──(Bearer <admin_jwt>)──→ FastAPI /admin/* ──→ Verify JWT + app_metadata == "platform_admin"
                                                                │
                                                         Service Role DB Client
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `supabase/migrations/001_multi_tenant_auth.sql` | Create | Schema evolution (`workspace_members`, indexes, RLS policies). |
| `apps/api/pyproject.toml` | Modify | Add `pyjwt[crypto]`, `pydantic-settings`, `supabase`, `httpx`, `pytest-cov`, `ruff`. |
| `apps/api/src/ai_platform_api/config.py` | Create | Pydantic Settings for Supabase URLs, keys, JWT secret, and environment. |
| `apps/api/src/ai_platform_api/envelope.py` | Create | Standard `ApiResponse[T]`, `ApiMeta`, and `ApiErrorResponse` envelopes. |
| `apps/api/src/ai_platform_api/errors.py` | Create | Global exception handlers mapping domain errors to structured envelopes. |
| `apps/api/src/ai_platform_api/security/jwt.py` | Create | Offline JWT decoding and `AuthenticatedUser` model. |
| `apps/api/src/ai_platform_api/security/dependencies.py` | Create | `get_tenant_context` resolving `TenantContext` with user-scoped client. |
| `apps/api/src/ai_platform_api/security/admin.py` | Create | `get_admin_context` triple-gating `platform_admin` role. |
| `apps/api/src/ai_platform_api/security/webhooks.py` | Create | `verify_webhook_secret` constant-time HMAC check. |
| `apps/api/src/ai_platform_api/clients/supabase.py` | Create | Client factory: `get_admin_client()` vs `get_user_client(token)`. |
| `apps/api/src/ai_platform_api/routers/*.py` | Create | Domain routers: `health`, `workspaces`, `bookings`, `clients`, `ai_events`, `payments`, `integrations`, `webhooks`, `admin`. |
| `apps/api/src/ai_platform_api/schemas/*.py` | Create | Pydantic v2 schemas for all request/response bodies. |
| `apps/api/main.py` | Modify | Mount routers, configure CORS, and register error handlers. |
| `apps/web/src/app/(auth)/login/page.tsx` | Create | Login interface (Google OAuth + Magic Link). |
| `apps/web/src/app/auth/callback/route.ts` | Create | Supabase Auth exchange callback handler. |
| `apps/web/src/middleware.ts` | Modify | Session cookie refresh and dashboard route guard. |
| `apps/web/src/utils/supabase/config.ts` | Modify | Remove hardcoded `demoWorkspaceId`. |

## Interfaces / Contracts

```python
# Standard Response Envelope
class ApiResponse[T](BaseModel):
    ok: bool = True
    data: T | None = None
    error: ErrorPayload | None = None
    meta: ApiMeta | None = None

# Tier 1 Dependency Context
class TenantContext:
    workspace_id: str
    workspace_name: str
    role: Literal["owner", "admin", "member"]
    user: AuthenticatedUser
    db: Client  # PostgREST client authenticated with user JWT (RLS enforced)
```

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| **Unit (BE)** | JWT decode, HMAC compare, Pydantic schemas, envelope formatting | Pytest isolated tests mocking inputs. |
| **Integration (BE)** | Tier 1 RLS isolation, Tier 2 webhook rejection, Tier 3 admin gates | `httpx.AsyncClient` with mock Supabase PostgREST client fixtures. |
| **Unit (FE)** | Login UI rendering, Form validation, RelativeTime | Vitest + Testing Library. |
| **E2E (FE)** | Unauthenticated redirect to `/login`, OAuth redirect trigger | Playwright smoke tests. |

## Threat Matrix

| Boundary | Applicable? | Safe/Failure Behavior | RED Test Case |
|:---|:---|:---|:---|
| **Tenant Boundary (Tier 1)** | Applicable | Even if `.eq("workspace_id")` omitted, PostgREST RLS blocks cross-tenant rows. | Query with User A token must not return User B data. |
| **Webhook Ingestion (Tier 2)** | Applicable | Invalid or missing `X-Webhook-Secret` immediately aborts with 401. | POST `/webhooks/n8n` with forged header returns 401. |
| **Admin Privilege (Tier 3)** | Applicable | User with `user_metadata.platform_role="platform_admin"` gets 403. Only `app_metadata` passes. | Request to `/admin/analytics` with forged user metadata returns 403. |
| **Inactive Tenant (Tier 1)** | Applicable | Workspace with `is_active=False` returns 402/403 before executing queries. | Request with inactive workspace token returns 402. |

## Migration / Rollout

1. Apply Supabase migration `001_multi_tenant_auth.sql` to live database.
2. Deploy FastAPI backend with all 3 security tiers and routers.
3. Run `bun run generate:api-types` in `apps/web/` to sync TypeScript contracts.
4. Deploy Next.js frontend with Auth UI and route protection.

## Open Questions

- None. Architecture, boundaries, and dependencies are fully resolved.
