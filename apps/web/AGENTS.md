<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Engineering Standards & Code Review Rules (NexusAI)

This document defines the engineering standards, architecture guardrails, and quality gates enforced by **Gentleman Guardian Angel (GGA)** and AI pair-programmers across the codebase.

---

## 1. Risk & Security (Pillar 1)
- **Secrets & Credentials:** NEVER commit secrets, API keys, service role tokens, or hardcoded database connection strings. Use environment variables (`process.env.*`).
- **Supabase Access Boundaries:**
  - **Server/Admin:** Use `createAdminClient()` from `@/utils/supabase/admin` only inside Server Components or Route Handlers (protected by `server-only`).
  - **Server Context:** Use `createClient()` from `@/utils/supabase/server` for cookie-aware server calls.
  - **Client Context:** Use `createClient()` from `@/utils/supabase/client` only with public anon keys.
- **Input Sanitization:** Validate and sanitize all external query parameters and request bodies before domain processing.

---

## 2. Readability & Clean Code (Pillar 2)
- **Expressive Naming:** Use clear, intent-revealing names for functions, variables, and components. Avoid cryptic abbreviations.
- **Single Responsibility (SRP):** Functions and components should do one thing and do it well. Keep files focused (typically under 250 lines).
- **TypeScript Discipline:**
  - **Zero `any`:** NEVER use `any`. Use `unknown` with type guards, generics, or discriminated unions.
  - **Explicit Return Types:** Required on public services, utilities, and Route Handlers.
  - **Centralized Domain Models:** Define core domain entities in `src/shared/types/`.

---

## 3. Resilience & Error Handling (Pillar 3)
- **No Silent Failures:** Never write empty `catch` blocks or swallow exceptions silently.
- **Structured API Contracts:** All API route handlers must return standard JSON envelopes:
  ```ts
  type ApiResponse<T> = {
    ok: boolean;
    data?: T;
    error?: string;
    meta?: Record<string, unknown>;
  };
  ```
- **Fallback Data Resilience:** UI components and services must gracefully handle missing data, offline states, or API timeouts without crashing the render tree.

---

## 4. Architecture & Frontend Guardrails (Pillar 4)
- **Container / Presentational Pattern:**
  - **Presentational:** Components in `src/components/ui/` and `src/components/layout/` must remain pure, declarative, and focused solely on rendering props.
  - **Data / Services:** Data fetching and business mutations belong in `src/shared/services/` or Next.js Route Handlers.
- **Next.js 16 & React 19 Boundaries:**
  - Default to React Server Components (RSC).
  - Add `"use client"` only at leaf boundaries where browser hooks (`useState`, `useEffect`), event handlers, or Chakra interactive primitives are strictly required.
  - **Hydration Safety:** Avoid cascading renders or direct `setState` calls in `useEffect` for mounting states; use `useSyncExternalStore` or SSR-stable formatters.
- **Chakra UI v3 & Styling:**
  - Use Chakra theme tokens and system components (`@chakra-ui/react`, `@/theme`).
  - Avoid inline style hacks or raw hex colors when theme palette tokens exist.

---

## 5. Reliability & Strict TDD (Pillar 5)
- **Strict TDD Policy:** Every new domain service, helper utility, or calculation in `src/shared/` must be accompanied by unit tests (`*.test.ts`).
- **Test Quality:**
  - Tests must verify behavior and domain contracts, not implementation details.
  - Maintain global coverage above the **70% threshold** for statements, branches, functions, and lines.
- **E2E Testing:** Critical user flows and navigation trees must have smoke test coverage in `e2e/*.spec.ts`.
- **Tooling:** Use `bun run test` (Vitest) and `bun run test:e2e` (Playwright).

---

## 6. Commit & Workflow Hygiene
- **Conventional Commits:** All commit messages must strictly follow the conventional commit format:
  - `feat: <description>` (new feature)
  - `fix: <description>` (bug fix)
  - `refactor: <description>` (code refactoring without behavior change)
  - `test: <description>` (adding or modifying tests)
  - `docs: <description>` (documentation updates)
  - `chore: <description>` (tooling, dependencies, or maintenance)
- **No AI Attribution:** Never add "Co-Authored-By", AI watermarks, or tool signatures to commit messages.
