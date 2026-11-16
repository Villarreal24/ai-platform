---
name: gga-pillars-enforcer
description: "Trigger: gga, FE pillar check, nextjs boundary, tailwind token, supabase client boundary, ts strict, vitest coverage, tdd FE. Apply FE-specific overrides for the 4R (5 GGA pillars) framework on apps/web code."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "2.1"
---

## Activation Contract

Use this skill when reviewing or writing code in `apps/web/` and you need an FE-specific check on top of the global 4R framework.

The 5 GGA pillars are defined authoritatively in `/AGENTS.md` at the repo root. The procedural wrapper is `.agents/skills/4r-review/SKILL.md`. This skill **adds only** the FE-specific decision gates for the Next.js 16 + React 19 + Tailwind CSS v4 + Radix UI + Supabase stack. It does NOT redefine the pillars.

Activate when the task is one of:

- Reviewing a PR or a set of staged changes in `apps/web/`
- Writing a new file and want a pre-commit sanity check
- Triaging a GGA failure message specific to the FE stack
- Onboarding a new contributor who needs the FE-specific overrides in actionable form

## Hard Rules

- The 5 pillars and commit hygiene live in `/AGENTS.md` (root). Load `.agents/skills/4r-review/SKILL.md` for the procedural wrapper. This skill is the FE refinement layer on top of both.
- **Skills, vendored documentation, and generated artifacts are out of scope.** The FE-specific overrides govern TypeScript, React, services, tests, and config under `apps/web/src/`. They do not govern `.agents/skills/`, `node_modules/`, or `src/shared/api/types.ts` (generated).

## Decision Gates (FE overrides per pillar)

### Pillar 1 — Risk & Security (FE refinement)

- **Supabase client boundaries are non-negotiable.** Misusing `createAdminClient` is a privilege escalation:
  - `createAdminClient()` from `@/utils/supabase/admin` — server-only, behind `server-only` import. Server Components and Route Handlers only.
  - `createClient()` from `@/utils/supabase/server` — cookie-aware server calls.
  - `createClient()` from `@/utils/supabase/client` — public anon key, client components only.
- No secrets in code. `process.env.NEXT_PUBLIC_*` is fine (inlined at build); everything else must come from `process.env.*` and never be logged.
- No raw SQL in the FE. If you need a complex query, ask the BE.

### Pillar 2 — Readability (FE refinement)

- **Zero `any`.** `unknown` with type guards, generics, or discriminated unions. The only escape hatch is `as const` for literal narrowing.
- **Explicit return types** required on:
  - Public service functions in `src/shared/services/`
  - Public utilities in `src/shared/utils/`
  - Next.js Route Handlers (`src/app/api/**/route.ts`)
  - React Server Component default exports
- **Domain models** in `src/shared/types/`. Do not redefine structural types inline.
- **Files < ~250 lines** for production source. Components with heavy JSX may exceed; services and utilities must not.

### Pillar 3 — Resilience (FE refinement)

- Route Handlers return the standard envelope from `/AGENTS.md §Pillar 3`:
  ```ts
  type ApiResponse<T> = {
    ok: boolean;
    data?: T;
    error?: { code: string; message: string; details?: unknown };
    meta?: Record<string, unknown>;
  };
  ```
- UI components handle missing data, offline states, and timeouts without crashing the render tree.
- Data services return safe fallbacks (`[]`, empty object) but log the underlying cause at warn level.

### Pillar 4 — Architecture (FE refinement)

- **Default to React Server Components.** Add `"use client"` only at the leaf that needs browser hooks, event handlers, or interactive Radix UI primitives.
- **Presentational vs Container split:**
  - `src/components/ui/` and `src/components/layout/` are presentational. No data fetching, no business logic.
  - Data and mutations live in `src/shared/services/` or Route Handlers.
- **No cascading `useEffect` mounting logic or derived state in `useEffect`.** Use `useSyncExternalStore` for client-only state, and compute derived values inline during render.
- **Tailwind CSS v4 `@theme inline` tokens (`tailwind-v4-design-system`).** Use tokens defined in `src/app/globals.css` (`bg-surface-*`, `text-text-*`, `brand-*`, `border-surface-border`, and semantic aliases) + `clsx`/`tailwind-merge`. No raw hex when a token exists.
- **No cross-app imports.** Never `import` anything from `apps/api/`. The API contract is consumed via generated types in `src/shared/api/types.ts`.

### Pillar 5 — Reliability (FE refinement)

- New domain services, helper utilities, and calculations in `src/shared/` ship with `*.test.ts`.
- E2E smoke coverage for new top-level routes in `src/app/**/page.tsx`. Pattern: `e2e/<route>.spec.ts`.
- **Coverage ≥ 90%** across statements, branches, functions, and lines (enforced by `apps/web/vitest.config.mts` and `apps/web/openspec/config.yaml`).
- Tests verify behavior and contracts, not implementation details.

### Pillar 6 — Commit & Workflow Hygiene

- Conventional Commits only. No AI attribution. Same rules as the root `/AGENTS.md`.

## Execution Steps

1. Load `.agents/skills/4r-review/SKILL.md` first if not already loaded (procedural wrapper).
2. Load `/AGENTS.md` (the 5 pillars).
3. Walk the diff pillar by pillar. For each FAIL, cite the relevant section of `/AGENTS.md` and the FE refinement from this skill.
4. For Pillar 1, grep for `process.env.SUPABASE_SERVICE_ROLE`, `createAdminClient` import paths, and `NEXT_PUBLIC_` usage outside the public surface.
5. For Pillar 2, scan new files > 250 lines and any `: any`, `as any`, `// @ts-ignore`.
6. For Pillar 3, scan for `catch {}`, `catch { }`, raw object returns in `src/app/api/**/route.ts`.
7. For Pillar 4, scan for `"use client"` outside `components/ui/`, `components/layout/`, or other clearly client-needed folders. Check for raw hex colors in new code.
8. For Pillar 5, check that new files in `src/shared/services/`, `src/shared/utils/`, or any calculation/derivation are paired with `*.test.ts`. Check the coverage report delta if available.
9. Produce a per-pillar PASS/FAIL summary.

## Output Contract

Return:

- A per-pillar PASS/FAIL table (P1→P6).
- For each FAIL: file:line, the rule (cited to `/AGENTS.md` and/or this skill), and a one-line fix.
- An overall verdict: `APPROVE` / `REQUEST CHANGES`.
- If the diff has no `apps/web/src/` changes, return `n/a` and stop.

## References

- `/AGENTS.md` — canonical 4R framework. Authoritative for the pillars.
- `apps/web/AGENTS.md` — FE stack overrides (the source of truth for stack rules).
- `.agents/skills/4r-review/SKILL.md` — global procedural wrapper.
- `apps/web/.gga` — FE scope (FILE_PATTERNS=`*.ts,*.tsx,*.js,*.jsx`).
- `apps/web/openspec/config.yaml` — coverage thresholds and test commands.
