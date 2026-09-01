# Multi-Tenant Auth System & Identity Workflow

## Overview
This document records the architectural design and workflow for the three-tier authentication system across Next.js 16 (frontend) and FastAPI (backend) using Supabase Auth (GoTrue) and PostgreSQL Row-Level Security (RLS).

---

## 1. Authentication Methods

| Provider | Flow Type | Mechanism | Redirect URI |
|---|---|---|---|
| **Google OAuth** | OAuth 2.0 + PKCE | `supabase.auth.signInWithOAuth({ provider: 'google' })` | `http://localhost:3000/auth/callback` |
| **Magic Link** | Email OTP | `supabase.auth.signInWithOtp({ email })` | `http://localhost:3000/auth/callback` |

---

## 2. Multi-Provider Account Linking

- **Single Identity (`auth.uid()`)**: When a user logs in via Magic Link, Supabase creates a record in `auth.users` with an immutable UUID. If the user subsequently signs in with Google OAuth using the same verified email, Supabase attaches the Google identity to the **same UUID** in `auth.identities`.
- **Multi-Tenant Data Isolation**: All tables (`workspaces`, `workspace_members`, `bookings`, `clients`, `ai_events`, `payments`, `integrations`) enforce PostgreSQL RLS referencing `auth.uid()`. As a consequence, logging in with either Google or Magic Link grants access to the **exact same workspace and tenant records**.

---

## 3. End-to-End Authentication Workflow

```mermaid
sequenceDiagram
    autonumber
    actor User as Browser / User
    participant NextClient as Next.js Client (LoginPage)
    participant SupaAuth as Supabase Auth (GoTrue)
    participant Google as Google OAuth / Email
    participant RouteHandler as Next.js Server (/auth/callback)
    participant Middleware as Next.js Middleware (updateSession)
    participant Dashboard as Next.js Dashboard (RSC)
    participant FastAPI as FastAPI Backend (api:8000)

    User->>NextClient: Click "Continue with Google" or "Send Magic Link"
    NextClient->>SupaAuth: signInWithOAuth / signInWithOtp
    SupaAuth-->>User: Redirect to Google Consent / Email with Link
    User->>Google: Complete Authentication
    Google->>RouteHandler: GET /auth/callback?code=AUTH_CODE
    RouteHandler->>SupaAuth: exchangeCodeForSession(AUTH_CODE)
    SupaAuth-->>RouteHandler: JWT Access Token + Refresh Token
    RouteHandler-->>User: Set-Cookie (sb-<ref>-auth-token[.N]) & Redirect /dashboard
    User->>Middleware: GET /dashboard (with auth cookies)
    Middleware->>Middleware: Detect cookie prefix & trigger getUser()
    Middleware->>Dashboard: Allow request to proceed
    Dashboard->>FastAPI: HTTP Request + Bearer JWT
    FastAPI->>FastAPI: PyJWT offline verification & RLS query with postgrest.auth(JWT)
    FastAPI-->>Dashboard: ApiResponse[T] JSON envelope
    Dashboard-->>User: Render Dashboard UI
```

---

## 4. Key Implementation Nuances & Gotchas

1. **Cookie Chunking**:
   - Because OAuth JWTs include profile metadata (avatar URL, full name, provider identities), the payload often exceeds 3KB.
   - `@supabase/ssr` automatically splits sessions into chunked cookies (`sb-<project-ref>-auth-token.0`, `sb-<project-ref>-auth-token.1`).
   - `apps/web/src/utils/supabase/middleware.ts` uses prefix matching (`c.name === prefix || c.name.startsWith(prefix + '.')`) to handle both unchunked and chunked cookies seamlessly.

2. **Next.js Static Variable Inlining**:
   - `NEXT_PUBLIC_*` variables must be accessed via static dot notation (`process.env.NEXT_PUBLIC_SUPABASE_URL`) to allow Turbopack/Webpack to inline the values into client-side JS bundles. Dynamic indexing (`process.env[name]`) evaluates to `undefined` in browser components.

3. **FastAPI Offline JWT Verification (Tier 1)**:
   - FastAPI verifies Supabase HS256 tokens offline using `SUPABASE_JWT_SECRET` via `PyJWT`. No external HTTP round-trip to Supabase is required per API request.
   - The user-scoped PostgREST client executes queries with `client.postgrest.auth(token)`, allowing PostgreSQL RLS policies to evaluate `auth.uid() = user_id`.
