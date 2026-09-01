# Implementation Plan — Three-Tier Security Architecture

## Goal

Transform `ai-platform` from a single-workspace demo into a multi-tenant SaaS with **defense in depth** across three distinct security tiers:

| Tier | Who | Client | Security boundary |
| :--- | :--- | :--- | :--- |
| **Tenant** | Regular users | User JWT + anon key | **RLS enforced in the DB** — impossible to bypass from Python |
| **System** | n8n, external APIs | Service role | HMAC secret validation — no user context |
| **Admin** | Platform owner (you) | Service role | Triple-gated: valid JWT + `app_metadata.platform_role = "platform_admin"` + service role |

### Why Three Tiers?

```mermaid
flowchart LR
    subgraph "Tier 1 — Tenant (RLS enforced)"
        T1[User JWT] --> RLS[(PostgreSQL RLS)]
        RLS -->|"auth.uid() filters rows"| DATA1[Tenant data ONLY]
    end

    subgraph "Tier 2 — System (HMAC)"
        T2[X-Webhook-Secret] --> SR1[Service Role]
        SR1 -->|"bypasses RLS"| DATA2[Target tenant data]
    end

    subgraph "Tier 3 — Admin (triple-gated)"
        T3[User JWT] --> CHECK{app_metadata<br/>platform_role?}
        CHECK -->|"≠ platform_admin"| REJECT[403 Forbidden]
        CHECK -->|"= platform_admin"| SR2[Service Role]
        SR2 -->|"bypasses RLS"| DATA3[ALL tenant data]
    end

    style RLS fill:#3ecf8e,color:#000
    style REJECT fill:#ff4444,color:#fff
    style DATA1 fill:#2196f3,color:#fff
    style DATA3 fill:#ff9800,color:#fff
```

> [!IMPORTANT]
> **Tier 1 is the key guarantee**: Even if a developer writes a buggy query that forgets `.eq("workspace_id", ...)`, the database STILL blocks cross-tenant access because PostgREST sends the user's JWT and RLS evaluates `auth.uid()`. The security boundary is in the DB, not in Python code.

---

## Decisions (Confirmed + New)

| Decision | Choice |
| :--- | :--- |
| Login method | Google OAuth + Magic Link |
| Data access from FastAPI | Supabase Python SDK (`supabase-py`) |
| RLS strategy | **Three-tier hybrid**: tenant endpoints = RLS enforced, system = service role, admin = service role + role gate |
| Workspace provisioning | Auto-provision on first API call |
| Migration strategy | Incremental (one resource at a time) |
| Workspace model | Multi-user (`workspace_members` with roles) |
| Admin role storage | `app_metadata.platform_role` in Supabase Auth (user-uneditable) |

---

## User Review Required

> [!WARNING]
> **Setting the platform_admin role requires a one-time Supabase admin operation.** After you sign up as the first user, you need to run this SQL in Supabase Dashboard → SQL Editor (or via MCP):
> ```sql
> UPDATE auth.users
> SET raw_app_meta_data = raw_app_meta_data || '{"platform_role": "platform_admin"}'::jsonb
> WHERE email = 'your-email@example.com';
> ```
> This sets `app_metadata.platform_role = "platform_admin"` in your JWT. Regular users will NOT have this claim. It **cannot** be self-assigned — only set via service role or direct DB access.

> [!IMPORTANT]
> **Google OAuth requires Supabase Dashboard configuration** before Phase 3 (Auth UI) works. You need to enable the Google provider and paste Client ID/Secret from Google Cloud Console.

---

## Architecture Overview

### Per-Request Flow by Tier

```mermaid
sequenceDiagram
    participant User as Regular User
    participant Admin as Platform Admin
    participant N8N as n8n / External
    participant API as FastAPI
    participant DB as PostgreSQL (RLS)

    Note over User,DB: ━━━ Tier 1: Tenant Endpoint ━━━
    User->>API: GET /bookings<br/>Authorization: Bearer <user_jwt>
    API->>API: PyJWT verify (offline)
    API->>API: Resolve workspace from workspace_members
    API->>DB: postgrest.auth(user_jwt)<br/>SELECT * FROM bookings
    DB->>DB: RLS: workspace_id IN<br/>(SELECT ws FROM workspace_members<br/>WHERE user_id = auth.uid())
    DB-->>API: Only this user's tenant rows
    API-->>User: { ok: true, data: [...] }

    Note over N8N,DB: ━━━ Tier 2: System Endpoint ━━━
    N8N->>API: POST /webhooks/n8n<br/>X-Webhook-Secret: <hmac>
    API->>API: HMAC compare_digest
    API->>DB: Service role client<br/>(bypasses RLS, targets specific tenant)
    DB-->>API: Inserted event
    API-->>N8N: { accepted: true }

    Note over Admin,DB: ━━━ Tier 3: Admin Endpoint ━━━
    Admin->>API: GET /admin/analytics<br/>Authorization: Bearer <admin_jwt>
    API->>API: PyJWT verify (offline)
    API->>API: Check app_metadata.platform_role == "platform_admin"
    API->>DB: Service role client<br/>(bypasses RLS, cross-tenant)
    DB-->>API: All tenants' data
    API-->>Admin: { ok: true, data: { total_bookings: 847, ... } }
```

---

## Proposed Changes

### Supabase Schema Migration

#### SQL Migration: `001_multi_tenant_auth.sql`

```sql
-- ═══════════════════════════════════════════════════
-- 1. Evolve workspaces table
-- ═══════════════════════════════════════════════════
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'starter'
    CHECK (plan IN ('starter', 'pro')),
  ADD COLUMN IF NOT EXISTS ai_interactions_used INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_interactions_limit INTEGER DEFAULT 400,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- ═══════════════════════════════════════════════════
-- 2. Create workspace_members junction table
-- ═══════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner'
    CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

-- Index for tenant resolution (hot path: lookup by user_id)
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id
  ON public.workspace_members(user_id);

CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_id
  ON public.workspace_members(workspace_id);

-- ═══════════════════════════════════════════════════
-- 3. Enable RLS on all tables
-- ═══════════════════════════════════════════════════
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════
-- 4. RLS Policies — Tenant Isolation
-- ═══════════════════════════════════════════════════
-- Pattern: (SELECT auth.uid()) evaluated once per query (Supabase best practice)
-- All tenant-scoped tables use the same membership check

-- workspace_members: users see only their own memberships
CREATE POLICY "workspace_members_select" ON public.workspace_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Inserting members requires owner/admin role in that workspace
CREATE POLICY "workspace_members_insert" ON public.workspace_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  );

-- workspaces: users see workspaces they belong to
CREATE POLICY "workspaces_select" ON public.workspaces
  FOR SELECT TO authenticated
  USING (
    id IN (
      SELECT workspace_id FROM public.workspace_members
      WHERE user_id = (SELECT auth.uid())
    )
  );

-- workspaces: only owner/admin can update
CREATE POLICY "workspaces_update" ON public.workspaces
  FOR UPDATE TO authenticated
  USING (
    id IN (
      SELECT workspace_id FROM public.workspace_members
      WHERE user_id = (SELECT auth.uid())
        AND role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    id IN (
      SELECT workspace_id FROM public.workspace_members
      WHERE user_id = (SELECT auth.uid())
        AND role IN ('owner', 'admin')
    )
  );

-- ── Macro pattern for tenant-scoped tables ──
-- Each table with workspace_id gets SELECT, INSERT, UPDATE policies

-- clients
CREATE POLICY "clients_select" ON public.clients FOR SELECT TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
CREATE POLICY "clients_insert" ON public.clients FOR INSERT TO authenticated
  WITH CHECK (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
CREATE POLICY "clients_update" ON public.clients FOR UPDATE TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ))
  WITH CHECK (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));

-- bookings
CREATE POLICY "bookings_select" ON public.bookings FOR SELECT TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
CREATE POLICY "bookings_insert" ON public.bookings FOR INSERT TO authenticated
  WITH CHECK (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
CREATE POLICY "bookings_update" ON public.bookings FOR UPDATE TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ))
  WITH CHECK (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));

-- payments (read-only for users)
CREATE POLICY "payments_select" ON public.payments FOR SELECT TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));

-- ai_events
CREATE POLICY "ai_events_select" ON public.ai_events FOR SELECT TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
CREATE POLICY "ai_events_insert" ON public.ai_events FOR INSERT TO authenticated
  WITH CHECK (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));

-- integrations (read-only for users)
CREATE POLICY "integrations_select" ON public.integrations FOR SELECT TO authenticated
  USING (workspace_id IN (
    SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())
  ));
```

> [!NOTE]
> The `service_role` key used by Tier 2 (System) and Tier 3 (Admin) endpoints **automatically bypasses all RLS policies**. This is a Supabase built-in behavior — no extra policy is needed for admin access. The security gate for those tiers is in the FastAPI layer (HMAC for system, `app_metadata` for admin).

---

### Backend Package Structure

```
apps/api/
├── main.py                                    # [MODIFY] CORS, routers, error handlers
├── pyproject.toml                             # [MODIFY] Add dependencies
├── .env.example                               # [NEW] Environment template
└── src/ai_platform_api/
    ├── __init__.py
    ├── config.py                              # [NEW] Pydantic Settings
    ├── envelope.py                            # [NEW] ApiResponse<T> envelope
    ├── errors.py                              # [NEW] Error codes + exception handlers
    │
    ├── security/                              # [NEW] All auth logic isolated here
    │   ├── __init__.py
    │   ├── jwt.py                             # [NEW] JWT verification (shared by Tier 1 & 3)
    │   ├── dependencies.py                    # [NEW] Tier 1: get_tenant_context
    │   ├── admin.py                           # [NEW] Tier 3: get_admin_context
    │   └── webhooks.py                        # [NEW] Tier 2: verify_webhook_secret
    │
    ├── clients/
    │   ├── __init__.py
    │   └── supabase.py                        # [NEW] Admin + user-scoped Supabase clients
    │
    ├── routers/
    │   ├── __init__.py
    │   ├── health.py                          # [NEW] GET /health (no auth)
    │   ├── workspaces.py                      # [NEW] Tier 1: GET /workspaces/me
    │   ├── bookings.py                        # [NEW] Tier 1: CRUD /bookings
    │   ├── clients.py                         # [NEW] Tier 1: CRUD /clients
    │   ├── ai_events.py                       # [NEW] Tier 1: GET /ai-events
    │   ├── payments.py                        # [NEW] Tier 1: GET /payments
    │   ├── integrations.py                    # [NEW] Tier 1: GET /integrations
    │   ├── webhooks.py                        # [NEW] Tier 2: POST /webhooks/n8n
    │   └── admin.py                           # [NEW] Tier 3: GET /admin/analytics, etc.
    │
    └── schemas/
        ├── __init__.py
        ├── workspace.py                       # [NEW]
        ├── booking.py                         # [NEW]
        ├── client.py                          # [NEW]
        ├── ai_event.py                        # [NEW]
        ├── payment.py                         # [NEW]
        ├── integration.py                     # [NEW]
        ├── webhook.py                         # [NEW]
        └── admin.py                           # [NEW] Admin analytics response models
```

---

### Core Security Layer

#### [NEW] `apps/api/src/ai_platform_api/config.py`

```python
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase
    supabase_url: str
    supabase_publishable_key: str        # anon key — for user-scoped clients
    supabase_service_role_key: str       # admin key — bypasses RLS
    supabase_jwt_secret: str             # for offline JWT verification

    # App
    app_env: Literal["development", "production"] = "development"
    allowed_origins: list[str] = ["http://localhost:3000"]

    # Webhooks (Tier 2)
    webhook_secret: str = ""             # shared secret with n8n


settings = Settings()
```

#### [NEW] `apps/api/src/ai_platform_api/clients/supabase.py`

```python
"""Supabase client management — two client strategies for the three-tier model.

- admin_client: service role key, bypasses RLS.
  Used by: Tier 2 (system/webhooks), Tier 3 (admin), and provisioning in Tier 1.

- user_client(jwt): anon key + postgrest.auth(jwt), RLS enforced.
  Used by: Tier 1 (tenant endpoints) ONLY.
"""

from functools import lru_cache

from supabase import Client, create_client

from ai_platform_api.config import settings


@lru_cache(maxsize=1)
def get_admin_client() -> Client:
    """Service role client — bypasses RLS.

    Used by Tier 2 (webhooks), Tier 3 (admin), and workspace provisioning.
    NEVER expose this to Tier 1 tenant endpoint handlers.
    """
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def get_user_client(access_token: str) -> Client:
    """Per-request client scoped to user JWT — RLS enforced.

    Creates a client with the publishable (anon) key, then sets the user's
    access token via postgrest.auth(). PostgREST sends this JWT in the
    Authorization header, and RLS evaluates auth.uid() from it.

    This is the ONLY client type that Tier 1 endpoint handlers receive.
    Even if handler code forgets .eq("workspace_id", ...), the DB still
    blocks cross-tenant access via RLS policies.
    """
    client = create_client(settings.supabase_url, settings.supabase_publishable_key)
    client.postgrest.auth(access_token)
    return client
```

#### [NEW] `apps/api/src/ai_platform_api/security/jwt.py`

Shared JWT verification used by both Tier 1 and Tier 3:

```python
"""Offline JWT verification — shared by Tier 1 (tenant) and Tier 3 (admin).

Verifies Supabase JWTs using PyJWT with the project's JWT secret.
No network call — fast and stateless.
"""

from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ai_platform_api.config import settings

security = HTTPBearer()


class AuthenticatedUser:
    """Verified user identity extracted from a Supabase JWT.

    Attributes:
        user_id: The `sub` claim — maps to auth.users.id.
        email: The user's email from the JWT.
        access_token: The raw JWT string (needed for user-scoped Supabase client).
        app_metadata: The `app_metadata` claim (contains platform_role if set).
    """

    __slots__ = ("user_id", "email", "access_token", "app_metadata")

    def __init__(
        self,
        user_id: str,
        email: str,
        access_token: str,
        app_metadata: dict[str, Any],
    ) -> None:
        self.user_id = user_id
        self.email = email
        self.access_token = access_token
        self.app_metadata = app_metadata


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(security)],
) -> AuthenticatedUser:
    """Verify Supabase JWT offline. No network call.

    Returns an AuthenticatedUser with the verified claims.
    Used as the foundation for both Tier 1 and Tier 3 dependencies.
    """
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expired",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or malformed token",
        ) from exc

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing sub claim",
        )

    return AuthenticatedUser(
        user_id=user_id,
        email=payload.get("email", ""),
        access_token=credentials.credentials,
        app_metadata=payload.get("app_metadata", {}),
    )
```

#### [NEW] `apps/api/src/ai_platform_api/security/dependencies.py` — Tier 1

```python
"""Tier 1 — Tenant Context (RLS enforced).

This is the dependency for ALL user-facing endpoints.
The db client in TenantContext uses the user's JWT via postgrest.auth(),
so RLS policies are the FINAL security barrier. Even buggy Python code
cannot leak cross-tenant data.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status

from ai_platform_api.clients.supabase import get_admin_client, get_user_client
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user


class TenantContext:
    """Request-scoped context for tenant endpoints.

    Attributes:
        workspace_id: The resolved workspace UUID.
        workspace_name: Human-readable workspace name.
        role: User's role in the workspace (owner/admin/member).
        user: The authenticated user identity.
        db: Supabase client with user JWT — RLS ENFORCED.
             This is the ONLY way Tier 1 handlers access data.
    """

    __slots__ = ("workspace_id", "workspace_name", "role", "user", "db")

    def __init__(
        self,
        workspace_id: str,
        workspace_name: str,
        role: str,
        user: AuthenticatedUser,
        db: object,
    ) -> None:
        self.workspace_id = workspace_id
        self.workspace_name = workspace_name
        self.role = role
        self.user = user
        self.db = db


async def get_tenant_context(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> TenantContext:
    """Resolve workspace membership and return a tenant-scoped context.

    1. Looks up workspace_members for the user (service role — provisioning).
    2. If no membership exists, auto-provisions a new workspace.
    3. Returns TenantContext with a USER-SCOPED Supabase client (RLS enforced).

    The admin client is used ONLY for the membership lookup and provisioning.
    The TenantContext.db is ALWAYS a user-scoped client.
    """
    admin = get_admin_client()

    # Lookup membership (service role for provisioning check)
    result = (
        admin.table("workspace_members")
        .select("workspace_id, role, workspaces(id, name, plan, is_active)")
        .eq("user_id", user.user_id)
        .limit(1)
        .execute()
    )

    if result.data:
        membership = result.data[0]
        ws = membership["workspaces"]

        if not ws.get("is_active", True):
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Workspace subscription is inactive",
            )

        return TenantContext(
            workspace_id=ws["id"],
            workspace_name=ws["name"],
            role=membership["role"],
            user=user,
            db=get_user_client(user.access_token),  # ← RLS enforced
        )

    # Auto-provision: new workspace + owner membership
    ws_result = (
        admin.table("workspaces")
        .insert({"name": f"{user.email}'s workspace"})
        .execute()
    )
    new_ws = ws_result.data[0]

    admin.table("workspace_members").insert({
        "workspace_id": new_ws["id"],
        "user_id": user.user_id,
        "role": "owner",
    }).execute()

    return TenantContext(
        workspace_id=new_ws["id"],
        workspace_name=new_ws["name"],
        role="owner",
        user=user,
        db=get_user_client(user.access_token),  # ← RLS enforced
    )
```

#### [NEW] `apps/api/src/ai_platform_api/security/admin.py` — Tier 3

```python
"""Tier 3 — Admin Context (triple-gated).

Gate 1: Valid Supabase JWT (PyJWT offline verification).
Gate 2: app_metadata.platform_role == "platform_admin" (user-uneditable claim).
Gate 3: Service role client (bypasses RLS for cross-tenant access).

A regular user who tampers with their JWT will fail Gate 1 (signature invalid).
A user who somehow gets a valid JWT will fail Gate 2 (no platform_role claim).
Only a user whose app_metadata was set via service role / direct DB update passes.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from supabase import Client

from ai_platform_api.clients.supabase import get_admin_client
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user

PLATFORM_ADMIN_ROLE = "platform_admin"


class AdminContext:
    """Request-scoped context for admin endpoints.

    Attributes:
        user: The authenticated platform admin.
        db: Service role Supabase client — bypasses RLS for cross-tenant access.
    """

    __slots__ = ("user", "db")

    def __init__(self, user: AuthenticatedUser, db: Client) -> None:
        self.user = user
        self.db = db


async def get_admin_context(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AdminContext:
    """Triple-gated admin access.

    This dependency CANNOT be bypassed:
    1. JWT must be valid and signed by Supabase (Gate 1 — in get_current_user).
    2. JWT must contain app_metadata.platform_role = "platform_admin" (Gate 2).
    3. Only then is the service role client provided (Gate 3).

    app_metadata is stored in auth.users.raw_app_meta_data and can ONLY be
    modified via the service role key or direct database access. Users cannot
    set it on themselves — this is a Supabase security guarantee.
    """
    platform_role = user.app_metadata.get("platform_role")

    if platform_role != PLATFORM_ADMIN_ROLE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient privileges: platform admin role required",
        )

    return AdminContext(
        user=user,
        db=get_admin_client(),  # ← bypasses RLS
    )
```

#### [NEW] `apps/api/src/ai_platform_api/security/webhooks.py` — Tier 2

```python
"""Tier 2 — Webhook/System Authentication (HMAC).

No user context — webhooks are system-level operations.
Authenticated via X-Webhook-Secret header with constant-time comparison.
Uses service role client (bypasses RLS) targeting a specific tenant.
"""

import hmac

from fastapi import Header, HTTPException, status

from ai_platform_api.config import settings


async def verify_webhook_secret(
    x_webhook_secret: str = Header(..., alias="X-Webhook-Secret"),
) -> None:
    """Validate webhook HMAC secret. Constant-time comparison prevents timing attacks."""
    if not hmac.compare_digest(
        x_webhook_secret.encode(),
        settings.webhook_secret.encode(),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook secret",
        )
```

---

### Response Envelope

#### [NEW] `apps/api/src/ai_platform_api/envelope.py`

```python
"""Structured response envelope matching the FE's ApiResponse<T>.

FE contract (from apps/web/AGENTS.md Pillar 3):
  type ApiResponse<T> = {
    ok: boolean;
    data?: T;
    error?: string;
    meta?: Record<string, unknown>;
  };
"""

from pydantic import BaseModel, ConfigDict


class ApiMeta(BaseModel):
    """Optional metadata for list responses."""

    model_config = ConfigDict(extra="allow")

    count: int | None = None
    workspace_id: str | None = None


class ApiResponse[T](BaseModel):
    """Structured API envelope — all endpoints return this shape."""

    ok: bool = True
    data: T | None = None
    error: str | None = None
    meta: ApiMeta | None = None


class ApiErrorResponse(BaseModel):
    """Error envelope for OpenAPI error schema declarations."""

    ok: bool = False
    error: str
    data: None = None
```

---

### Router Examples (One Per Tier)

#### Tier 1 Example: `apps/api/src/ai_platform_api/routers/bookings.py`

```python
"""Tier 1 — Tenant bookings. RLS enforced via TenantContext.db."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.booking import BookingCreate, BookingResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get(
    "/",
    response_model=ApiResponse[list[BookingResponse]],
    summary="List workspace bookings",
)
async def list_bookings(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[BookingResponse]]:
    # ctx.db is user-scoped — RLS filters automatically.
    # The .eq("workspace_id", ...) is defense-in-depth at the Python level,
    # but even WITHOUT it, RLS would still block cross-tenant access.
    result = (
        ctx.db.table("bookings")
        .select("id, workspace_id, client_id, title, date, status, notes, created_at, clients(name)")
        .eq("workspace_id", ctx.workspace_id)
        .order("created_at", desc=True)
        .execute()
    )

    bookings = [BookingResponse.model_validate(row) for row in result.data]
    return ApiResponse(
        data=bookings,
        meta=ApiMeta(count=len(bookings), workspace_id=ctx.workspace_id),
    )


@router.post(
    "/",
    response_model=ApiResponse[BookingResponse],
    status_code=201,
    summary="Create a booking",
)
async def create_booking(
    body: BookingCreate,
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[BookingResponse]:
    result = (
        ctx.db.table("bookings")
        .insert({
            "workspace_id": ctx.workspace_id,
            "client_id": body.client_id,
            "title": body.title,
            "date": body.date.isoformat(),
            "status": body.status,
            "notes": body.notes,
        })
        .execute()
    )

    return ApiResponse(data=BookingResponse.model_validate(result.data[0]))
```

#### Tier 2 Example: `apps/api/src/ai_platform_api/routers/webhooks.py`

```python
"""Tier 2 — System webhooks. Service role client, HMAC auth."""

from fastapi import APIRouter, Depends

from ai_platform_api.clients.supabase import get_admin_client
from ai_platform_api.schemas.webhook import N8NWebhookPayload
from ai_platform_api.security.webhooks import verify_webhook_secret

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


@router.post(
    "/n8n",
    status_code=202,
    summary="Receive n8n webhook event",
    dependencies=[Depends(verify_webhook_secret)],
)
async def receive_n8n_event(
    payload: N8NWebhookPayload,
) -> dict[str, bool]:
    # Service role — bypasses RLS (system operation, no user context)
    db = get_admin_client()

    db.table("ai_events").insert({
        "workspace_id": payload.tenant_id,
        "type": "webhook.received",
        "message": f"[{payload.source}] {payload.event}",
        "metadata": {
            "source": payload.source,
            "event": payload.event,
            "raw": payload.payload,
        },
    }).execute()

    return {"accepted": True}
```

#### Tier 3 Example: `apps/api/src/ai_platform_api/routers/admin.py`

```python
"""Tier 3 — Admin endpoints. Triple-gated: JWT + platform_role + service role."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.admin import PlatformAnalytics
from ai_platform_api.security.admin import AdminContext, get_admin_context

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get(
    "/analytics",
    response_model=ApiResponse[PlatformAnalytics],
    summary="Platform-wide analytics (admin only)",
)
async def get_platform_analytics(
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[PlatformAnalytics]:
    # Service role — bypasses RLS (admin has cross-tenant access)
    db = ctx.db

    workspaces = db.table("workspaces").select("id", count="exact").execute()
    bookings = db.table("bookings").select("id", count="exact").execute()
    clients = db.table("clients").select("id", count="exact").execute()

    return ApiResponse(
        data=PlatformAnalytics(
            total_workspaces=workspaces.count or 0,
            total_bookings=bookings.count or 0,
            total_clients=clients.count or 0,
        ),
    )


@router.get(
    "/workspaces",
    response_model=ApiResponse[list[dict]],
    summary="List all workspaces (admin only)",
)
async def list_all_workspaces(
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[list[dict]]:
    result = (
        ctx.db.table("workspaces")
        .select("id, name, plan, is_active, ai_interactions_used, created_at")
        .order("created_at", desc=True)
        .execute()
    )

    return ApiResponse(data=result.data)
```

---

### Security Guarantee Matrix

| Attack vector | Tier 1 (Tenant) | Tier 2 (System) | Tier 3 (Admin) |
| :--- | :--- | :--- | :--- |
| No token | ❌ 401 (HTTPBearer) | ❌ 401 (missing header) | ❌ 401 (HTTPBearer) |
| Forged/tampered JWT | ❌ 401 (signature invalid) | N/A | ❌ 401 (signature invalid) |
| Expired JWT | ❌ 401 (expired) | N/A | ❌ 401 (expired) |
| Valid JWT, no workspace | ✅ Auto-provisions | N/A | N/A |
| Valid JWT, wrong workspace | ❌ **RLS blocks at DB** | N/A | N/A |
| Valid JWT, no platform_role | ✅ Works (normal user) | N/A | ❌ 403 (role check) |
| Valid JWT, user sets user_metadata.platform_role | ✅ Works (ignored) | N/A | ❌ 403 (reads app_metadata, not user_metadata) |
| Wrong webhook secret | N/A | ❌ 401 (HMAC) | N/A |
| Python bug: forgot `.eq("workspace_id")` | ❌ **RLS still blocks** | ⚠️ Would leak (but no user data exposure — system context) | ⚠️ Would show all (but admin already has access) |
| Developer changes Tier 1 to use admin client | ⚠️ Code review catch — Tier 1 handlers receive `TenantContext` which only has user client | N/A | N/A |

> [!IMPORTANT]
> The row **"Python bug: forgot `.eq("workspace_id")`"** is the KEY differentiator. In Tier 1, RLS catches the bug at the DB level. This is why tenant endpoints MUST use the user-scoped client — it's a safety net that code bugs cannot bypass.

---

### `main.py` (Updated)

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ai_platform_api.config import settings
from ai_platform_api.routers import admin, bookings, health, webhooks, workspaces

app = FastAPI(
    title="ai-platform API",
    version="0.1.0",
    docs_url="/docs" if settings.app_env == "development" else None,
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Tier 0: No auth
app.include_router(health.router)

# Tier 1: Tenant (RLS enforced)
app.include_router(workspaces.router)
app.include_router(bookings.router)
# ... clients, payments, ai_events, integrations

# Tier 2: System (HMAC)
app.include_router(webhooks.router)

# Tier 3: Admin (triple-gated)
app.include_router(admin.router)
```

---

## Implementation Phases

### Phase 1 — Foundation (Schema + Backend Auth)
1. Supabase migration: `workspace_members` table, evolve `workspaces`, RLS policies
2. Backend deps: `uv add pyjwt[crypto] pydantic-settings supabase httpx`
3. Config, Supabase clients, JWT verification
4. Three security dependencies (Tier 1, 2, 3)
5. Health endpoint + workspace endpoint
6. Set `platform_admin` role on your Supabase user

### Phase 2 — Core Data Endpoints (Incremental)
1. Bookings CRUD (Tier 1)
2. Clients CRUD (Tier 1)
3. AI Events read (Tier 1)
4. Payments read (Tier 1)
5. Integrations read (Tier 1)
6. OpenAPI codegen → FE types
7. FE API client migration (one resource at a time)

### Phase 3 — Auth UI + Protected Routes
1. Login page (Google OAuth + Magic Link)
2. Auth callback route
3. Protected route middleware (redirect to `/login`)
4. Remove `demoWorkspaceId` from FE

### Phase 4 — Operational
1. Webhook endpoint (Tier 2)
2. Admin analytics (Tier 3)
3. Usage tracking service
4. Test suite (≥ 70% coverage)
5. Docker verification

---

## Verification Plan

### Automated Tests

```bash
cd apps/api && uv run pytest --cov=ai_platform_api --cov-report=term-missing tests/
```

Key test scenarios:

| Test | Validates |
| :--- | :--- |
| Tier 1 with User A's JWT → sees only User A's data | RLS enforcement |
| Tier 1 with User A's JWT → cannot see User B's data | Cross-tenant isolation |
| Tier 3 with regular user JWT → 403 | Admin gate blocks non-admins |
| Tier 3 with `user_metadata.platform_role` → 403 | Only `app_metadata` is trusted |
| Tier 3 with `app_metadata.platform_role = "platform_admin"` → 200 | Admin access works |
| Tier 2 with wrong secret → 401 | HMAC validation |
| Tier 2 with correct secret → 202 | Webhook acceptance |
| No token on any protected endpoint → 401 | Auth required |

### Manual Verification

1. **Cross-tenant isolation**: Create 2 users, each with their own workspace. User A calls `GET /bookings` → sees only their bookings. User B calls same endpoint → sees only theirs.
2. **Admin access**: Your user (with `platform_admin` role) calls `GET /admin/analytics` → sees cross-tenant totals. A regular user calls same endpoint → 403.
3. **RLS safety net**: Temporarily remove `.eq("workspace_id", ...)` from a Tier 1 handler. Call the endpoint → still only returns current tenant's data (RLS catches the bug).
4. **Webhook**: `curl -X POST -H "X-Webhook-Secret: wrong" http://localhost:8000/webhooks/n8n` → 401. With correct secret → 202.
