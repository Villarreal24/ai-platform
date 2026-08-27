---
name: nextjs-16-react-19
description: "Trigger: nextjs, next.js 16, react 19, server component, use client, hydration, server action, app router. Apply Next.js 16 + React 19 conventions to apps/web."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when working on the FE app (`apps/web/`) and the task touches React rendering, routing, data fetching, forms, or component boundaries.

Activate when the task is one of:
- Adding or editing a component, page, layout, route, or route handler
- Debugging hydration mismatches or "use client" boundary errors
- Wiring a new data source (Supabase, BE endpoint, third party)
- Adding or refactoring forms, mutations, or server actions
- Touching `next.config.ts`, `tsconfig.json`, or `playwright.config.ts`

## Hard Rules

- **This is NOT the Next.js you know.** APIs, conventions, and file structure may differ from training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
- **Default to React Server Components (RSC).** Add `"use client"` only at leaf boundaries where browser hooks, event handlers, or Chakra interactive primitives are strictly required.
- **No cascading renders from `useEffect` mounting state.** Use `useSyncExternalStore` or SSR-stable formatters for any value that depends on the client clock, locale, or window.
- **No `setState` in `useEffect` for "did I mount" checks.** This causes hydration mismatches. Compute SSR-stable values or gate with `useSyncExternalStore`.
- **TypeScript strict mode is on.** No `any`. Use `unknown` with type guards, generics, or discriminated unions.
- **Supabase access boundaries** (see `apps/web/AGENTS.md` Pillar 1):
  - `createAdminClient()` only in Server Components or Route Handlers, behind `server-only`.
  - `createClient()` (server) for cookie-aware calls.
  - `createClient()` (client) only with the public anon key.
- **Explicit return types** on public services, utilities, and Route Handlers.

## Decision Gates

| Need | Action |
|------|--------|
| Add a new page | `apps/web/src/app/<route>/page.tsx`. Default to RSC. |
| Add a layout | `apps/web/src/app/<route>/layout.tsx`. Co-locate route-specific components in the same folder. |
| Add an API route handler | `apps/web/src/app/api/<route>/route.ts`. Use the `ApiResponse<T>` envelope from AGENTS.md Pillar 3. |
| Fetch data on the server | Use a server-side data service in `src/shared/services/`, never call `fetch` from a client component for first paint. |
| Need state, effects, or browser APIs | Create a leaf component with `"use client"`. Pass server data as props. |
| Form with progressive enhancement | Server Action + `useActionState` (React 19) + `useFormStatus`. Avoid heavyweight form libraries for trivial cases. |
| Suspense or loading state | Use `loading.tsx` for route segments, `<Suspense>` for granular fallback, skeletons only when real layouts depend on data. |

## Execution Steps

1. Read `apps/web/AGENTS.md` to confirm Pillar rules have not changed since this skill was written.
2. If the task involves an unfamiliar Next.js 16 API, locate the relevant guide in `node_modules/next/dist/docs/` and skim it before guessing.
3. Decide RSC vs `"use client"` BEFORE writing the component. The decision tree is in the Decision Gates table above.
4. Wire data through `src/shared/services/` (server) and `src/components/<container>` (client). Never call Supabase or the BE directly from a leaf component.
5. If you add a new dependency, justify it in the same commit (`bun add <pkg>` writes to `package.json` and `bun.lock`).
6. Run the relevant tests before committing: `bun run test` for unit, `bun run test:e2e` for the smoke flow.

## Output Contract

Return:
- Whether the change is RSC or client. Justify the choice.
- Any new boundary files added (e.g., a new `route.ts`).
- Any new server-side data service files.
- Test coverage and verification commands run.

## References

- `apps/web/AGENTS.md` — the 5 GGA pillars (this skill encodes the React/Next subset).
- `apps/web/openspec/config.yaml` — testing thresholds and commands.
- `apps/web/next.config.ts`, `apps/web/tsconfig.json` — current project config.
- `node_modules/next/dist/docs/` — Next.js 16 guides (read on demand).
