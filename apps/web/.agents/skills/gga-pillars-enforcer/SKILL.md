---
name: gga-pillars-enforcer
description: "Trigger: gga, gentleman guardian angel, code review, pillar check, risk security, readability, resilience, architecture, reliability, tdd. Enforce the 5 GGA pillars in apps/web reviews and changes."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when reviewing or writing code in `apps/web/` and you need a quick, opinionated check against the 5 GGA pillars defined in `apps/web/AGENTS.md`.

Activate when the task is one of:
- Reviewing a PR or a set of staged changes in `apps/web/`
- Writing a new file and want a pre-commit sanity check
- Triaging a GGA failure message
- Onboarding a new contributor who needs the pillars in actionable form

## Hard Rules

- The 5 pillars are defined authoritatively in `apps/web/AGENTS.md` (`§1 Risk & Security`, `§2 Readability`, `§3 Resilience`, `§4 Architecture`, `§5 Reliability`, `§6 Commit & Workflow Hygiene`). This skill is a compressed reminder, not a replacement.
- **Skills and vendored documentation are out of scope** of the pillars (third-party content, not app code). The pillars govern TypeScript, React, services, tests, and config.
- **Pillar 6 governs commit messages, not CHANGELOG entries.** A CHANGELOG in release-please format is not a violation.

## Decision Gates (Pillar → Action)

### Pillar 1 — Risk & Security

- No hardcoded secrets, API keys, service-role tokens, or DB connection strings. Use `process.env.*`.
- Supabase access boundaries: `createAdminClient` only in Server Components / Route Handlers behind `server-only`. `createClient()` (server) for cookie-aware calls. `createClient()` (client) only with the public anon key.
- Sanitize all external query parameters and request bodies before domain processing.

### Pillar 2 — Readability

- Intent-revealing names. No cryptic abbreviations. No single-letter variables outside tight loops or `map`/`filter` callbacks.
- Functions and components do one thing. Keep files under ~250 lines.
- Zero `any`. Use `unknown` with type guards.
- Explicit return types on public services, utilities, and Route Handlers.
- Centralized domain models in `src/shared/types/`.

### Pillar 3 — Resilience

- No empty `catch` blocks. No silent exception swallowing. If you swallow, log and surface.
- API route handlers return the `ApiResponse<T>` envelope.
- UI components handle missing data, offline states, and timeouts without crashing the render tree.
- Data services return safe fallbacks (e.g., `[]` on error) but log the underlying cause.

### Pillar 4 — Architecture

- `src/components/ui/` and `src/components/layout/` are presentational. No data fetching, no business logic.
- Data and mutations live in `src/shared/services/` or Route Handlers.
- Default to RSC. Add `"use client"` only at the leaf that needs it.
- No cascading `useEffect` mounting logic. Use `useSyncExternalStore` for client-only state.
- Chakra v3 system and theme tokens. No raw hex or inline style hacks when a token exists.

### Pillar 5 — Reliability (Strict TDD)

- New domain services, helper utilities, and calculations in `src/shared/` ship with unit tests (`*.test.ts`).
- Tests verify behavior and domain contracts, not implementation details.
- Coverage stays above **70%** for statements, branches, functions, and lines.
- Critical user flows have smoke coverage in `e2e/*.spec.ts`.

### Pillar 6 — Commit & Workflow Hygiene

- Conventional Commits only. The 6 prefixes: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
- No `Co-authored-by`, AI watermarks, or tool signatures in commit messages.

## Execution Steps

1. Open the diff and walk it pillar by pillar. Note any violation with a file:line and a one-line fix suggestion.
2. For Pillar 1, do a grep for `process.env`, `service_role`, and the Supabase client import paths to catch boundary violations.
3. For Pillar 2, scan new files over 250 lines and any `any` usage.
4. For Pillar 3, scan for `catch {}` and `catch { }` (empty blocks).
5. For Pillar 4, scan for `"use client"` outside `components/ui/`, `components/layout/`, or other clearly client-needed folders. Check for raw hex colors in new code.
6. For Pillar 5, check that new files in `src/shared/` are paired with `*.test.ts`. Check the coverage report delta if available.
7. For Pillar 6, look at the commit message. Reject anything that does not match the conventional format or includes AI attribution.
8. Produce a per-pillar PASS/FAIL summary. For each FAIL, name the file and the rule.

## Output Contract

Return:
- A per-pillar PASS/FAIL table.
- For each FAIL: file:line, the rule, and a one-line fix.
- An overall verdict: APPROVE / REQUEST CHANGES.
- If the diff has no `apps/web/src/` changes, return `n/a` and stop (pillars do not apply to docs, configs, or skills).

## References

- `apps/web/AGENTS.md` — authoritative pillar definitions.
- `apps/web/openspec/config.yaml` — coverage thresholds and test commands.
- GGA hook (`.gga`) — runs this kind of review on staged commits.
