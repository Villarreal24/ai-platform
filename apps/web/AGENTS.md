> **STACK OVERRIDES ONLY** — The 5 GGA pillars (the "4R" framework) are defined authoritatively in [`/AGENTS.md`](../../AGENTS.md). This file does NOT redefine the pillars; it adds only rules specific to the Next.js / React / TypeScript stack used by `apps/web/`.

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# apps/web — Stack Overrides for the 4R Pillars

These overrides supplement, not replace, the 5 pillars in [`/AGENTS.md`](../../AGENTS.md). When a reviewer says "this violates a pillar", they cite the pillar from the root file and the specific rule from this file.

---

## Stack context

- **Framework:** Next.js 16 (App Router with React Server Components)
- **UI:** React 19 + Chakra UI v3
- **Language:** TypeScript 5, strict mode, zero `any`
- **Package manager:** Bun (workspace member)
- **Database / Auth:** Supabase (`@supabase/ssr`, `@supabase/supabase-js`)
- **Tests:** Vitest (unit), Playwright (E2E)

---

## Pillar 2 (Readability) — TS-specific

- **Zero `any`.** Use `unknown` with type guards, generics, or discriminated unions. The only acceptable escape hatch is `as const` for literal narrowing.
- **Explicit return types** required on:
  - Public service functions in `src/shared/services/`
  - Public utility functions in `src/shared/utils/`
  - Next.js Route Handlers (`src/app/api/**/route.ts`)
  - React Server Component default exports
- **Domain models** live in `src/shared/types/`. Re-export from there; do not redefine structural types inline.
- **File size target:** under 250 lines for production source. Components with heavy JSX may exceed; services and utilities must not.

## Pillar 1 (Risk) — Supabase boundaries

Three client factories exist for a reason. Misusing them is a privilege escalation.

| Client | File | Use it from | Never use it from |
| --- | --- | --- | --- |
| `createAdminClient()` | `@/utils/supabase/admin` | Server Components, Route Handlers, server-side scripts | Anything in `src/components/**` with `"use client"`, client-side hooks |
| `createClient()` (server) | `@/utils/supabase/server` | Server Components, Route Handlers, middleware | Client components |
| `createClient()` (client) | `@/utils/supabase/client` | Client Components only, with the public anon key | Anything that touches service-role data |

`createAdminClient()` is protected by `server-only` — importing it from a `"use client"` file is a build-time error. Keep it that way.

## Pillar 4 (Architecture) — Next.js 16 & React 19 boundaries

- **Default to React Server Components.** Add `"use client"` only at the leaf that needs browser hooks (`useState`, `useEffect`, `useRef`), event handlers, or Chakra interactive primitives.
- **Container / Presentational split.**
  - **Presentational:** `src/components/ui/`, `src/components/layout/`. Pure, declarative, props-driven. No data fetching.
  - **Container / Data:** `src/shared/services/`, Route Handlers in `src/app/api/**/route.ts`, server actions.
- **Hydration safety.** Avoid cascading `useEffect` mounting logic. Prefer `useSyncExternalStore` for client-only state. Date/number formatters used in both server and client renders must be SSR-stable (no locale-dependent output).
- **Chakra UI v3.** Use system components (`@chakra-ui/react`) and theme tokens. No raw hex codes when a token exists. No inline `style={{ color: '#...' }}` when a `colorPalette` token fits.
- **No cross-app imports.** Do not `import` anything from `apps/api/`. The API contract is consumed via generated types (`bun run generate:api-types` writes to `src/shared/api/types.ts`).

## Pillar 5 (Reliability) — Tests and coverage

- **Unit tests** for every new file in `src/shared/services/`, `src/shared/utils/`, and any calculation/derivation logic. Pattern: `src/**/*.test.ts` next to source.
- **E2E smoke tests** for new top-level routes under `src/app/**/page.tsx`. Pattern: `e2e/<route>.spec.ts`.
- **Coverage threshold: 70%** for statements, branches, functions, and lines. Enforced in CI (see `apps/web/vitest.config.mts`).
- **Test behavior, not implementation.** Refactoring internals without changing behavior must not require touching tests.

## Pillar 3 (Resilience) — API response shape

All Route Handlers return the standard envelope from the root 4R pillars:

```ts
type ApiResponse<T> = {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
  meta?: Record<string, unknown>;
};
```

Routes never return raw objects, raw arrays, or raw error strings. The FE typed client (`src/shared/api/types.ts`) parses this shape.

---

## Monorepo boundaries

- **Owned by this app**: everything under `apps/web/`, including `apps/web/.agents/` (FE skills and agents), `apps/web/src/`, `apps/web/e2e/`, `apps/web/openspec/`.
- **Owned by the API**: `apps/api/`. The web app does NOT import backend code. The API contract is consumed via OpenAPI codegen (script: `apps/web/scripts/generate-api-types.ts` → `src/shared/api/types.ts`).
- **Owned by the monorepo root**: `package.json` (bun workspaces), `pyproject.toml` (uv workspaces), `.gitignore`, `README.md`, `AGENTS.md` (the root 4R canonical), `.gga` (GGA config), `.github/workflows/` (CI).
- **TypeScript `@/*` paths** resolve to `apps/web/src/*` (this app's `tsconfig.json` is the source of truth). Do not introduce imports that cross the app boundary at compile time.
