# ai-platform

Monorepo for the **ai-platform** multi-tenant SaaS business automation platform (AI chatbots, booking management, client follow-ups, and automated workflows) designed for small and medium businesses (PyMEs).

---

## 1. Monorepo Architecture

```
ai-platform/
├── apps/
│   ├── web/                     # Next.js 16 (App Router) + React 19 + Tailwind v4 + Bun
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (auth)/login/ # Login UI (Google OAuth & Magic Link form)
│   │   │   │   ├── auth/callback/# OAuth & Magic Link PKCE code exchange
│   │   │   │   └── dashboard/    # Protected business management dashboard
│   │   │   ├── shared/api/      # Auto-generated TypeScript types from OpenAPI
│   │   │   ├── shared/services/ # Dynamic tenant-scoped data services
│   │   │   └── utils/supabase/  # SSR browser, server, and middleware clients
│   │   └── package.json
│   │
│   └── api/                     # Python 3.14 + FastAPI + uv
│       ├── src/ai_platform_api/
│       │   ├── config.py        # Pydantic BaseSettings (Supabase, JWT, Webhooks)
│       │   ├── envelope.py      # ApiResponse[T] structured envelope format
│       │   ├── errors.py        # Centralized domain exception handlers
│       │   ├── clients/         # Supabase admin vs user-scoped client factory
│       │   ├── security/        # Tier 1, 2, and 3 security dependencies
│       │   ├── schemas/         # Pydantic v2 domain models
│       │   └── routers/         # Health, Workspaces, Bookings, Clients, etc.
│       ├── tests/               # 24 pytest unit & integration suites (91% cov)
│       ├── Dockerfile           # Multi-stage production container
│       └── pyproject.toml
│
├── supabase/
│   └── migrations/
│       └── 001_multi_tenant_auth.sql # Multi-tenant schema, workspace_members & RLS
│
├── openspec/                    # Spec-Driven Development (SDD) artifacts & specs
│   ├── specs/                   # Canonical capability specifications
│   └── changes/archive/         # Archived and verified changes audit trail
│
├── docs/
│   └── auth-workflow.md         # Full sequence diagrams and identity architecture
│
├── docker-compose.yml           # Local dev orchestration (FE :3000, BE :8000)
├── Makefile                     # Developer targets (make run, test, codegen, etc.)
└── AGENTS.md                    # 4R code review standards (5 GGA pillars)
```

---

## 2. Three-Tier Security Architecture

The platform enforces a strict three-tier authorization model:

| Tier | Name | Target | Authentication & Barrier | Client Mechanics |
|---|---|---|---|---|
| **Tier 1** | **Tenant Operations** | Multi-tenant CRUD (`/workspaces/me`, `/bookings/`, `/clients/`, etc.) | User JWT (HS256) verified offline via PyJWT. **PostgreSQL RLS** is the definitive security barrier evaluating `auth.uid()`. | User-scoped PostgREST client (`postgrest.auth(jwt)`). |
| **Tier 2** | **System Integrations** | Webhooks (`POST /webhooks/n8n`) | Constant-time HMAC comparison on header `X-Webhook-Secret`. Scoped strictly to `tenant_id`. | Service-role client with explicit tenant isolation. |
| **Tier 3** | **Platform Admin** | Superuser management (`/admin/analytics`, `/admin/workspaces`) | **Triple-Gated**: Valid JWT + immutable `app_metadata.platform_role == "platform_admin"` + admin service-role client. | Admin service-role client bypassing RLS. |

---

## 3. Authentication & Identity Workflow

The platform supports both **Google OAuth (PKCE)** and **Magic Link (Email OTP)** with automatic account linking in Supabase GoTrue:

```
┌───────────┐         ┌───────────────┐         ┌──────────────┐         ┌─────────────┐
│ Browser   │         │ Next.js (FE)  │         │   Supabase   │         │ Google/Mail │
└─────┬─────┘         └───────┬───────┘         └──────┬───────┘         └──────┬──────┘
      │                       │                        │                        │
  1. Click "Login Google"     │                        │                        │
      ├───────────────────────┴───────────────────────>│                        │
      │                                                ├───────────────────────>│ (Consent Screen)
      │                                                │<───────────────────────┤
      │ 2. Redirect with ?code=XXX                     │                        │
      ├──────────────────────>│                        │                        │
      │                       │ 3. exchangeCodeForSession(code)                 │
      │                       ├───────────────────────>│                        │
      │                       │<───────────────────────┤ (Returns JWT + Refresh)
      │                       │                        │                        │
      │ 4. Set HttpOnly Cookies & Redirect /dashboard  │                        │
      │<──────────────────────┤                        │                        │
      │                       │                        │                        │
      │ 5. GET /dashboard (with cookies)               │                        │
      ├──────────────────────>│ (Middleware validates session with getUser())   │
      │                       ├───────────────────────> FastAPI (BE with Bearer JWT)
```

### Key Auth Features & Gotchas Solved:
1. **Cookie Chunking Support**: Large OAuth sessions containing user profile metadata (avatars, identities) exceed 3KB and are chunked by `@supabase/ssr` (`sb-<ref>-auth-token.0`, `.1`). The middleware matches both unchunked and chunked cookies seamlessly.
2. **Next.js Static Variable Inlining**: Public environment variables are accessed with static dot notation (`process.env.NEXT_PUBLIC_SUPABASE_URL`) to allow Turbopack to inline them into browser bundles.
3. **Multi-Provider Account Linking**: Logging in with Magic Link and later with Google OAuth (using the same email) maps to the **same immutable `auth.uid()` (UUID)**, preserving identical workspace and business data.
4. **Auto-Provisioning**: On a user's first login, the backend automatically creates a default personal workspace and attaches the user as owner in `workspace_members`.

---

## 4. Structured API Envelope (Pillar 3)

All FastAPI endpoints return a uniform response envelope:

```ts
type ApiResponse<T> = {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    workspace_id?: string;
    count?: number;
  };
};
```

---

## 5. Quickstart with Docker (Recommended)

Both services run in isolated Docker containers with full environment parity (Python 3.14 and Bun 1.3.14):

```bash
# 1. First-time setup (builds images & installs pre-push hook)
make setup

# 2. Start services in background
make run         # Frontend :3000, Backend :8000

# 3. View live logs
make logs        # Both services
make logs-api    # Backend only
make logs-web    # Frontend only

# 4. Stop services
make down
```

### Endpoints Available:
- **Frontend App**: [http://localhost:3000](http://localhost:3000) (guards `/dashboard` and redirects to `/login`)
- **Backend API (Swagger Docs)**: [http://localhost:8000/docs](http://localhost:8000/docs) (or [http://localhost:8000/](http://localhost:8000/))
- **Backend Health Check**: [http://localhost:8000/health/](http://localhost:8000/health/)

---

## 6. Local Setup (Without Docker)

### Step 1: Database Migration
In the **SQL Editor** of your Supabase project, execute:
[`supabase/migrations/001_multi_tenant_auth.sql`](./supabase/migrations/001_multi_tenant_auth.sql)

### Step 2: Frontend (`apps/web`)
```bash
cd apps/web
bun install
bun run dev
```

### Step 3: Backend (`apps/api`)
```bash
cd apps/api
uv sync
uv run fastapi dev main.py
```

### Step 4: Regenerate API Types
When backend endpoints or schemas change, update frontend TypeScript definitions from the live OpenAPI schema:
```bash
make codegen
# or: bun --cwd apps/web run generate:api-types
```

---

## 7. Testing & Quality Assurance

The codebase enforces strict testing standards with high coverage:

| Target | Framework | Command | Scope & Status |
|---|---|---|---|
| **Backend Unit & Integration** | Pytest + pytest-cov | `uv run --directory apps/api pytest --cov=ai_platform_api` | **24 passed, 91% coverage** |
| **Backend Linting** | Ruff | `uv run --directory apps/api ruff check` | Clean, 0 errors |
| **Frontend Unit Tests** | Vitest | `bun --cwd apps/web test` | **32 passed across 4 suites** |
| **Frontend Type Checking** | TypeScript Compiler | `bun --cwd apps/web x tsc --noEmit` | Clean, 0 type errors |
| **Frontend E2E Tests** | Playwright | `bun --cwd apps/web run test:e2e` | Full user journeys |
| **4R Code Review** | GGA Pillars Hook | `make review-4r` | 5 GGA pillars compliance |

---

## 8. Useful Makefile Targets

| Command | Description |
|---|---|
| `make help` | Show all available Makefile commands |
| `make setup` | Build Docker images and install Git pre-push hooks |
| `make run` / `make up` | Start all services in Docker (`:3000` & `:8000`) |
| `make down` | Stop and remove running containers |
| `make logs` | Tail logs for both services |
| `make logs-api` / `make logs-web` | Tail logs for API or Web specifically |
| `make test` | Run all unit tests (FE Vitest + BE Pytest) |
| `make test-web` | Run frontend Vitest test suite |
| `make test-api` | Run backend Pytest test suite |
| `make lint` | Run linters across the monorepo |
| `make codegen` | Regenerate TypeScript types from backend OpenAPI contract |
| `make clean` | Stop services, clear volumes, and remove build artifacts |

---

## 9. Production Deployment

### Frontend ➔ Vercel
- Monorepo configured via `vercel.json`:
  - `Root Directory: apps/web`
  - `Install Command: bun install --frozen-lockfile`
  - `Build Command: bun run build:web`
- Required Environment Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY`.

### Backend ➔ Railway
- Uses production-ready `apps/api/Dockerfile`:
  - Multi-stage build with non-root security UID (10001).
  - Tini PID 1 signal forwarding.
  - Multi-core workers: `fastapi run --workers 4 --proxy-headers`.
- Required Environment Variables: `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `WEBHOOK_SECRET`.

---

## 10. Specs & Persistent Memory

- **OpenSpec (SDD)**: Active capability specifications are preserved under [`openspec/specs/`](./openspec/specs/) (`multi-tenant-security`, `workspace-management`, `tenant-data-api`, `auth-ui-session`). Historical implementation records are archived in [`openspec/changes/archive/2026-08-30-three-tier-auth/`](./openspec/changes/archive/2026-08-30-three-tier-auth/).
- **Engram Persistent Memory**: Architectural decisions and bug fixes are indexed under project `ai-platform` (Observations #51, #52, #53).
