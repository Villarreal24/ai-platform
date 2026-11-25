> **STACK OVERRIDES ONLY** — The 5 GGA pillars (the "4R" framework) are defined authoritatively in [`/AGENTS.md`](../../AGENTS.md). This file does NOT redefine the pillars; it adds only rules specific to the Next.js / React / TypeScript stack used by `apps/web/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# apps/web — Stack Overrides for the 4R Pillars

These overrides supplement, not replace, the 5 pillars in [`/AGENTS.md`](../../AGENTS.md). When a reviewer says "this violates a pillar", they cite the pillar from the root file and the specific rule from this file.

---

## Stack context

- **Framework:** Next.js 16 (App Router with React Server Components)
- **UI & Design System:** React 19 + Tailwind CSS v4 (`@theme inline` design tokens in `src/app/globals.css`) + Radix UI primitives (`@radix-ui/*`) + `clsx` / `tailwind-merge` + `lucide-react`
- **Language:** TypeScript 5, strict mode, zero `any`
- **Package manager:** Bun (workspace member)
- **Database / Auth:** Supabase (`@supabase/ssr`, `@supabase/supabase-js`)
- **Tests:** Vitest (unit, >= 90% coverage), Playwright (E2E)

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

- **Data Access Layer (DAL) & Server Action Security (`nextjs-dal-security`).**
  - Every module touching `createAdminClient()` or privileged persistence must include `import "server-only";`.
  - Treat every `'use server'` Server Action and `src/app/api/**/route.ts` Route Handler as a public HTTP endpoint: independently verify user session AND `workspace_id` tenant membership/role (`owner`/`admin`/`member`) before reading or mutating data (never rely solely on layout/middleware guards).
  - Validate all `FormData`, search params, and JSON payloads at the boundary before calling domain services.
  - Never pass raw database records containing internal metadata or tokens to Client Components; serialize minimal typed DTOs.
  - Never swallow Next.js `redirect()` or `notFound()` inside a broad `try/catch` block.

## Pillar 4 (Architecture) — Next.js 16 & React 19 boundaries

- **Default to React Server Components.** Add `"use client"` only at the leaf that needs browser hooks (`useState`, `useEffect`, `useRef`, `useActionState`, `useOptimistic`), event handlers, or interactive Radix UI primitives.
- **Eliminate Async Waterfalls (`vercel-react-best-practices`).** Execute independent promises concurrently via `Promise.all([...])`. Wrap shared server-side read functions in `React.cache()` or Next.js `'use cache'` with explicit `cacheTag` / `cacheLife`, and never cache tenant-scoped or user-session data in shared public caches.
- **Container / Presentational split.**
  - **Presentational:** `src/components/ui/`, `src/components/layout/`. Pure, declarative, props-driven. No data fetching or domain service imports.
  - **Container / Data:** `src/shared/services/`, Route Handlers in `src/app/api/**/route.ts`, server actions.
- **Hydration & Re-render safety.** Avoid cascading `useEffect` mounting logic and never compute derived state inside `useEffect` (derive values inline during render). Prefer `useSyncExternalStore` for client-only browser state. Date/number formatters used in both server and client renders must be SSR-stable.
- **Tailwind CSS v4 `@theme inline` Design System (`tailwind-v4-design-system`).** Use the tokens defined in `src/app/globals.css` (`bg-surface-*`, `text-text-*`, `border-surface-border`, `brand-*`, `success-*`, `warning-*`, `error-*`, and semantic aliases `bg-background`, `text-foreground`, `bg-card`, `bg-primary`, `bg-destructive`), compose classes via `clsx` / `tailwind-merge`, and preserve Radix UI accessibility attributes (`aria-*`, keyboard focus). Never hardcode raw hex codes (`#xxxxxx`) or inline color styles when a token exists.
- **No cross-app imports.** Do not `import` anything from `apps/api/`. The API contract is consumed via generated types (`bun run generate:api-types` writes to `src/shared/api/types.ts`).

## Pillar 5 (Reliability) — Tests and coverage

- **Unit tests** for every new file in `src/shared/services/`, `src/shared/utils/`, and any calculation/derivation logic. Pattern: `src/**/*.test.ts` next to source.
- **E2E smoke tests** for new top-level routes under `src/app/**/page.tsx`. Pattern: `e2e/<route>.spec.ts`.
- **Coverage threshold: 90%** for statements, branches, functions, and lines. Enforced in CI (see `apps/web/vitest.config.mts`).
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

---

## Active Frontend Skills (`apps/web/.agents/skills/`)

Both interactive agents and GGA (via `scripts/build-gga-rules.sh`) load and enforce these skills for `apps/web/`:

| Skill | Path | Purpose |
| --- | --- | --- |
| `vercel-react-best-practices` | `apps/web/.agents/skills/vercel-react-best-practices/SKILL.md` | Async waterfall elimination (`Promise.all`), `React.cache()`, render-time derived state, bundle hygiene |
| `nextjs-dal-security` | `apps/web/.agents/skills/nextjs-dal-security/SKILL.md` | `'server-only'` DAL isolation, Server Action/Route Handler tenant AuthZ, DTO minimization, safe `redirect()` |
| `tailwind-v4-design-system` | `apps/web/.agents/skills/tailwind-v4-design-system/SKILL.md` | Tailwind CSS v4 `@theme inline` tokens (`globals.css`), `clsx`/`tailwind-merge`, Radix UI accessibility |
| `nextjs-16-react-19` | `apps/web/.agents/skills/nextjs-16-react-19/SKILL.md` | Next.js 16 App Router RSC boundaries, hydration safety |
| `gga-pillars-enforcer` | `apps/web/.agents/skills/gga-pillars-enforcer/SKILL.md` | FE-specific P1–P6 decision gates and 90%+ coverage verification |
| `supabase` & `supabase-postgres-best-practices` | `apps/web/.agents/skills/supabase*/SKILL.md` | Supabase Auth, SSR client boundaries, and PostgreSQL RLS performance |
