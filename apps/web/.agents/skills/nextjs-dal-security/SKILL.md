---
name: nextjs-dal-security
description: "Trigger: DAL, data access layer, server action security, server-only, DTO, taint, redirect try catch, IDOR, multi-tenant web security. Enforce Next.js 16 Data Access Layer and Server Action security rules."
license: Apache-2.0
metadata:
  author: "ai-platform"
  version: "1.0"
---

## Activation Contract

Load whenever authoring or reviewing Next.js 16 Server Actions (`"use server"`), Route Handlers (`src/app/api/**/route.ts`), Supabase server/admin clients, or data-fetching services in `apps/web/`.

## Hard Rules

1. **Data Access Layer Isolation (`'server-only'` — P1):**
   - Every module that imports `createAdminClient()` (`@/utils/supabase/admin`), service-role credentials, or privileged server-side persistence must include `import "server-only";` at the top of the file.
2. **Independent AuthN & Multi-Tenant AuthZ (Anti-IDOR/BOLA — P1):**
   - Treat every `'use server'` Server Action and every `src/app/api/**/route.ts` handler as a public HTTP endpoint.
   - Never rely solely on middleware, layout guards, or client-hidden UI buttons for authorization. Every mutating or protected read operation must independently verify the authenticated user session AND validate membership/role (`owner`/`admin`/`member`) for the target `workspace_id`.
3. **Strict Boundary Input Validation (P1/P2):**
   - Validate all `FormData`, URL search params, route params, and JSON request bodies at the entry boundary before passing data into domain services.
4. **Minimal DTO Serialization (P1/P4):**
   - Never pass raw database records containing internal secrets, service metadata, or unrequested sensitive columns across the RSC -> Client Component serialization boundary. Return narrow typed DTOs.
5. **Expected Errors vs. `redirect()` Control-Flow Safety (P3):**
   - Model expected validation and domain rejections as structured return values (`ApiResponse<T> = { ok: false, error: { code, message, details } }`) consumed via `useActionState`.
   - Never swallow Next.js `redirect()` or `notFound()` calls inside a broad `try/catch` block (either invoke `redirect()` outside `try/catch` or rethrow control-flow errors).
