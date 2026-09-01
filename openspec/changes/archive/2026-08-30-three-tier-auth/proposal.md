# Proposal: Three-Tier Security Architecture & Multi-Tenant Auth

## Intent

Transform `ai-platform` from a single-workspace demo into a multi-tenant SaaS with defense in depth across three security tiers (Tenant, System, Admin), eliminating cross-tenant data leaks and securing backend operations.

## Scope

### In Scope
- Supabase schema evolution: `workspace_members` table, workspace columns, and RLS policies on all tenant tables.
- FastAPI backend foundations: `pydantic-settings` config, structured `ApiResponse[T]` envelope, offline PyJWT verification, and Supabase client factory (user-scoped vs admin).
- Three security dependencies: Tier 1 (Tenant RLS), Tier 2 (System HMAC), Tier 3 (Admin triple-gated).
- Domain routers and schemas for health, workspaces, bookings, clients, ai-events, payments, integrations, webhooks, and admin analytics.
- Frontend Auth UI: Login page (Google OAuth + Magic Link), auth callback, Supabase session middleware, and deprecation of hardcoded `demoWorkspaceId`.
- OpenAPI TS type generation and client integration.

### Out of Scope
- Stripe / billing gateway subscription enforcement (plan tracking is in-schema only).
- Self-serve team invitations flow (handled by admin direct member creation initially).
- Custom OAuth providers beyond Google.

## Capabilities

### New Capabilities
- `multi-tenant-security`: Three-tier security model (Tier 1 DB RLS, Tier 2 System HMAC, Tier 3 Admin triple-gate).
- `workspace-management`: Multi-tenant resolution, role-based membership, and auto-provisioning on first login.
- `tenant-data-api`: Domain endpoints for workspace-scoped entities with standard `ApiResponse[T]` envelope.
- `auth-ui-session`: Next.js authentication flow, protected routes, and session cookie lifecycle.

### Modified Capabilities
- None

## Approach

Implement defense-in-depth across three tiers:
1. **Tier 1 (Tenant)**: User JWT verified offline via PyJWT. DB access through `postgrest.auth(jwt)` where PostgreSQL RLS enforces `auth.uid()` membership in `workspace_members`.
2. **Tier 2 (System)**: Constant-time HMAC comparison (`X-Webhook-Secret`) with service-role access targeting specific tenant IDs.
3. **Tier 3 (Admin)**: Triple-gated access (Valid JWT + `app_metadata.platform_role == "platform_admin"` + service role).

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `supabase/migrations/` | New | `001_multi_tenant_auth.sql` schema and RLS policies |
| `apps/api/pyproject.toml` | Modified | Add `pyjwt`, `pydantic-settings`, `supabase`, `httpx`, `pytest-cov` |
| `apps/api/src/ai_platform_api/` | New | Config, envelope, security tiers, Supabase clients, schemas, and routers |
| `apps/api/main.py` | Modified | Register routers, CORS, and standard error handlers |
| `apps/web/src/app/(auth)/` | New | Login page and auth callback routes |
| `apps/web/src/middleware.ts` | Modified | Route protection redirecting unauthenticated traffic |
| `apps/web/src/utils/supabase/` | Modified | Remove `demoWorkspaceId`, enforce authenticated sessions |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| RLS performance degradation | Low | Add composite indexes on `workspace_members(user_id, workspace_id)` and wrap `auth.uid()` in `SELECT` |
| Admin role spoofing | Low | Read role strictly from `app_metadata.platform_role` (user-uneditable) |
| FE breaking during migration | Med | Regenerate TypeScript types via `bun run generate:api-types` on every BE change |

## Rollback Plan

- Revert Supabase migration (`DROP TABLE workspace_members; DROP POLICY ...`).
- Fall back `apps/web` data access to previous service-layer client configuration.
- Rollback FastAPI routers via git commit revert.

## Dependencies

- Supabase project with service-role key and JWT secret.
- Google OAuth credentials configured in Supabase Auth dashboard.

## Success Criteria

- [ ] 100% of tenant queries are blocked across workspaces at the DB level by RLS.
- [ ] Tier 3 admin endpoints return 403 for non-admin users and 200 for `platform_admin`.
- [ ] Tier 2 webhook endpoints validate HMAC secrets with constant-time comparison.
- [ ] Automated test suite achieves >= 70% coverage across BE and FE without test leaks.
