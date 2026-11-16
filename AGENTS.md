# 4R Code Review — 5 GGA Pillars (ai-platform)

This document is the **single source of truth** for code review rules across the `ai-platform` monorepo. It applies to **every** app under `apps/*`, every package under `packages/*`, and every commit pushed to this repository.

App-specific overrides live in `apps/<app>/AGENTS.md` (e.g. `apps/web/AGENTS.md`, `apps/api/AGENTS.md`). Those files **only add** stack-specific rules — they never redefine the 5 pillars.

---

## The 5 Pillars (the "4R" framework)

The framework is nicknamed **4R** because four of the five pillars start with "R". Architecture is the fifth pillar and starts with "A". All five must pass on every PR.

### Pillar 1 — Risk & Security (R1)

- **No secrets in code.** Never commit API keys, service-role tokens, database connection strings, OAuth client secrets, or private keys. Use environment variables (e.g. `process.env.*`, `os.environ`, `${ENV_VAR}`).
- **Input sanitization.** Every value that crosses a trust boundary (HTTP request, query param, environment variable read from user-controlled config, file path from user input) must be validated and sanitized before reaching domain logic.
- **Privilege boundaries.** Server-only credentials (admin clients, service-role keys, root DB connections) must never be reachable from public-facing code paths. Use language/framework boundaries (`server-only`, `process.env` access only on the server, etc.) to enforce this.
- **Dependency risk.** New dependencies are evaluated for license, maintenance status, and known CVEs. Prefer established libraries with active maintenance over novel alternatives.
- **AuthZ over AuthN.** Authentication proves *who*. Authorization decides *what they can do*. Every protected operation must check authorization, not just authentication.
- **Supabase PostgreSQL Multi-Tenant RLS (`supabase/migrations/*.sql`).**
  - Wrap `auth.uid()` and `auth.jwt()` inside `(SELECT auth.uid())` in every RLS policy so PostgreSQL evaluates the function once per statement (`InitPlan`) instead of once per scanned row.
  - Every column referenced in an RLS `USING` or `WITH CHECK` predicate (`workspace_id`, `user_id`, etc.) must have a dedicated B-tree index.
  - Every `CREATE POLICY` must specify an explicit target role (`TO authenticated` or `TO service_role`), never defaulting to `PUBLIC`.
  - Membership/junction lookups used by RLS policies must use `SECURITY DEFINER` helper functions with `SET search_path = ''` to avoid recursive policy evaluation.

### Pillar 2 — Readability & Clean Code (R2)

- **Intent-revealing names.** Names describe *what*, not *how*. Avoid cryptic abbreviations, single-letter variables outside tight loops or `map`/`filter` callbacks, and names that require a comment to interpret.
- **Single responsibility.** Functions, components, classes, and modules do one thing. Keep files focused (target: under ~250 lines for production source; longer is allowed only with strong justification).
- **No silent type erasure.**
  - **TypeScript**: zero `any`. Use `unknown` with type guards, generics, or discriminated unions. Explicit return types on public services, utilities, and route handlers.
  - **Python**: no untyped public API surfaces. Pydantic models at every boundary. Type hints on every public function and method signature.
  - **Other languages**: equivalent — explicit types on the surface, narrow types internally.
- **Centralized domain models.** Core entities (User, Booking, Client, Order, etc.) are defined once and reused. No copy-paste of structural types across modules.
- **Comments explain WHY, not WHAT.** The code shows what it does. Comments explain non-obvious decisions, tradeoffs, and constraints.

### Pillar 3 — Resilience & Error Handling (R3)

- **No silent failures.** Empty `catch` blocks, swallowed exceptions, and "log and continue" without a real handler are bugs, not features. If you catch, decide what to do: retry, surface, fall back, or fail loudly.
- **Structured error envelopes** at every API boundary. The wire format is consistent and includes a stable error code the client can switch on:
  ```ts
  type ApiResponse<T> = {
    ok: boolean;
    data?: T;
    error?: { code: string; message: string; details?: unknown };
    meta?: Record<string, unknown>;
  };
  ```
  Python/FastAPI equivalents: `code` (string), `message` (string), `details` (optional).
- **Graceful degradation.** UI components, services, and background jobs handle missing data, offline states, timeouts, and partial failures without crashing the render or worker tree.
- **Fallbacks are logged.** If a service falls back to a mock, cache, or default, the underlying cause is logged at warn level so it is observable.
- **Idempotency.** Side-effecting operations that may be retried (writes, webhooks, payment intents) are designed to be idempotent. Use idempotency keys, dedupe windows, or upserts.

### Pillar 4 — Architecture (A)

- **Layered boundaries.** The codebase has clear layers (presentation, application, domain, infrastructure). Dependencies flow inward. Outer layers depend on inner layers; inner layers never depend on outer layers.
- **Container / Presentational separation** (or the framework equivalent).
  - **Presentational** modules receive data via props/parameters and render. No data fetching, no business logic, no side effects.
  - **Data / Services** own data fetching, business mutations, and orchestration.
- **Default to the framework's lightest render mode.**
  - **Next.js / App Router**: default to React Server Components. Add `"use client"` only at the leaf that needs browser APIs, hooks, or event handlers.
  - **FastAPI**: default to sync handlers for pure compute; async only when there is real I/O.
- **System primitives, not hacks.** Use the design system tokens, theme primitives, and framework components when they exist. Inline style hacks and raw hex codes are placeholders for missing tokens, not a final form.
- **Cross-app boundaries are physical, not logical.** Apps in a monorepo communicate through versioned contracts (OpenAPI, generated types, message schemas), not through direct imports across the app boundary.

### Pillar 5 — Reliability & Testing (R4)

- **Tests verify behavior and contracts, not implementation details.** A test that breaks on every refactor of unchanged behavior is wrong.
- **Unit tests accompany new domain logic.** Every new service, helper, calculation, or domain rule ships with a test in the same PR.
- **Coverage thresholds are enforced.** Minimum **90%+** on statements, branches, functions, and lines across every app in the monorepo (`apps/web/vitest.config.mts`, `apps/api/pyproject.toml`, `apps/web/openspec/config.yaml`).
- **Critical paths have E2E and real-runtime coverage.** Smoke tests cover the top user flows and the deploy/health endpoints. Database/RLS invariants require real PostgreSQL verification alongside unit tests.
- **Test determinism & negative controls.** Tests are hermetic and verify both positive paths and explicit negative controls (unauthorized roles, cross-tenant access, invalid inputs, idempotency conflicts). Mock at the boundary; do not couple tests to internals.

---

## 6. Commit & Workflow Hygiene

This pillar is process-level, not code-level, but it is enforced the same way as the five code pillars.

- **Conventional Commits only.** Commit messages match the regex:
  ```
  ^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([a-z0-9._-]+\))?!?: .+
  ```
- **No AI attribution.** No `Co-Authored-By` trailers, no "Generated by" footers, no AI watermarks in commit messages or PR bodies. The commit author is the human who owns the change.
- **PR linking (optional).** Linking a GitHub issue (`Closes #N`, `Fixes #N`, or `Resolves #N`) is optional in this single-developer repository. When no GitHub issue exists, reference the external ticket (e.g., Notion) or state the objective, scope, and problem solved in the PR description.
- **PR labels.** Every PR has exactly one `type:*` label (`type:bug`, `type:feature`, `type:docs`, `type:refactor`, `type:chore`, `type:breaking-change`).
- **Branch naming.** Branch names match `^(feat|fix|chore|docs|style|refactor|perf|test|build|ci|revert)/[a-z0-9._-]+$`.
- **Diff-only review mode (`gga run --pr-mode --diff-only`).** When GGA runs in `--diff-only` mode (which supplies only the file diff without commit logs or PR labels/metadata, and runs in a read-only sandbox where git metadata commands may be restricted), Pillar 6 (Commit & Workflow Hygiene) and test-runner execution checks must be marked `PASS` unless the diff itself introduces a direct violation in a tracked file.

---

## 7. RDD (Receipt-Driven Development) & Mandatory Skill Execution Gate

Every code review and defect/feature verification (both via GGA and Gentle AI RDD using `codex` / `gpt-6-luna`) enforces the following gates:

1. **Causal Invariant & Rollback Discipline:** Every change targets a well-defined invariant with clear rollback safety. (No 400-line cap or mandatory stacked-PR split is enforced in pre-push).
2. **Behavior-First Proof & Negative Controls:** Changes must ship with behavior-first unit/integration tests (>= 90% coverage across statements, branches, functions, and lines) and explicit negative controls.
3. **Mandatory Skill Execution:**
   - Automated GGA runs (`scripts/4r-prepush.sh` and `.github/workflows/4r-review.yml`) compile `/AGENTS.md`, `apps/*/AGENTS.md`, and all active `.agents/skills/**` into `.gga-rules.md` via `scripts/build-gga-rules.sh` before invoking `gga run`.
   - Interactive agents (Codex `gpt-6-luna`, Antigravity, OpenCode, Claude Code) must load and apply all matching skills under `.agents/skills/`, `apps/web/.agents/skills/`, and `apps/api/.agents/skills/`.

---

## How the 4R framework is enforced

| Layer | Tool | When | Provider |
| --- | --- | --- | --- |
| Local pre-push | GGA hook (`scripts/4r-prepush.sh` + `scripts/build-gga-rules.sh`) | `git push` to `origin` on a conventional branch | `codex` (`gpt-6-luna`, configurable via `GGA_PROVIDER`) |
| CI / PR | GitHub Actions workflow `.github/workflows/4r-review.yml` | `pull_request: [opened, synchronize, reopened]` | `codex` (`gpt-6-luna` default) |
| Manual / RDD review | `make review-4r` or `gentle-ai review` (4 reviewer lenses R1-R4 + RDD) | On demand | `codex` (`gpt-6-luna`) |

### Provider resolution (priority order)

1. `GGA_PROVIDER` env var (set per-shell or per-CI-job)
2. GitHub repo variable `vars.GGA_PROVIDER`
3. `PROVIDER=` line in the root `.gga` config (default: `codex` running `gpt-6-luna` via `~/.codex/config.toml`)

### Supported providers

The canonical default `PROVIDER="codex"` uses **OpenAI Codex CLI** configured with `model = "gpt-6-luna"` in `~/.codex/config.toml`. GitHub Models (`github:gpt-4o-mini`) is also supported as a zero-secret fallback using `GITHUB_TOKEN`.

| `GGA_PROVIDER=` | Wire target | Model | Cost |
| --- | --- | --- | --- |
| `codex` (**default**) | `PROVIDER="codex"` | `gpt-6-luna` (`~/.codex/config.toml`) | OpenAI Codex / `OPENAI_API_KEY` |
| `github:gpt-4o-mini` | `PROVIDER="github:gpt-4o-mini"` | GPT-4o mini | **Free** (GitHub Models) |
| `github:gpt-4o` | `PROVIDER="github:gpt-4o"` | GPT-4o | Free / paid (rate limits) |
| `github:Phi-3-medium` | `PROVIDER="github:Phi-3-medium"` | Phi-3 medium | Free |
| `github:deepseek-r1` | `PROVIDER="github:deepseek-r1"` | DeepSeek R1 | Free |
| `claude` | `PROVIDER="claude"` | Claude (Anthropic) | Paid — `ANTHROPIC_API_KEY` |
| `gpt` | `PROVIDER="codex"` | OpenAI direct | Paid — `OPENAI_API_KEY` |
| `kimi-k` | `PROVIDER="opencode:moonshot/kimi-k3"` | Kimi K3 | Paid — `MOONSHOT_API_KEY` |

> **Switching providers**: set `vars.GGA_PROVIDER` in GitHub repo Settings → Variables and secrets, or `GGA_PROVIDER=<value>` in your local shell before `git push`. Paid providers additionally need their matching API key added as a repo secret.

---

## Discovery by AI tool

Different tools load different files. This repo provides all of them so the rules load regardless of which AI tool is reviewing.

| Tool | File the tool reads | What this repo provides |
| --- | --- | --- |
| opencode | `AGENTS.md`, `.agents/` | This file + `.agents/skills/4r-review/` |
| Claude Code | `CLAUDE.md` | `CLAUDE.md` (single line: `@AGENTS.md`) |
| Gemini CLI | `GEMINI.md` | `GEMINI.md` (single line: `@AGENTS.md`) |
| Cursor | `.cursorrules`, `.cursor/rules` | `.cursorrules` (pointer to this file) |
| GitHub Copilot | `.github/copilot-instructions.md` | `.github/copilot-instructions.md` (pointer) |

---

## Hierarchy of rules

1. **`/AGENTS.md`** (this file) — canonical 4R pillars. Authoritative for the framework itself.
2. **`apps/<app>/AGENTS.md`** — stack-specific overrides. Adds rules for TypeScript/Python/etc. Never redefines the pillars. When in doubt, this root file wins.
3. **`apps/<app>/.agents/skills/<skill>/SKILL.md`** — procedural skills (how to apply the framework). Loaded by the agent on demand.
4. **`.gga` and CI config** — how the framework is *enforced* mechanically, not what the framework *says*.

If a stack override appears to contradict a pillar, the contradiction is a bug — fix the override, do not silently bypass the pillar.
