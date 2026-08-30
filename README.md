# ai-platform

Monorepo for the ai-platform product. No official product name yet.

## Structure

| Path | Stack | Purpose |
| --- | --- | --- |
| `apps/web/` | Next.js 16 + React 19 + Chakra UI v3 + bun | Frontend ("NexusAI" internal name) |
| `apps/api/` | Python 3.14 + FastAPI + uv | Backend API |
| `packages/` | (reserved) | Shared libraries between apps |

## Tooling

- **Frontend**: bun workspaces, Vitest, Playwright
- **Backend**: uv workspaces, FastAPI, Pydantic v2
- **MCP**: codegraph (multi-language index), engram (persistent memory), context7 (docs)
- **AI agents**: `gentle-ai` skills and agents, hybrid scope (root + per-app)

## Engineering standards

- Commit messages: Conventional Commits, no AI attribution
- **4R code review (5 GGA pillars)** — see [`/AGENTS.md`](./AGENTS.md). This is the single source of truth for the framework. App-specific overrides live in [`apps/web/AGENTS.md`](./apps/web/AGENTS.md) and [`apps/api/AGENTS.md`](./apps/api/AGENTS.md).
- API contract: the backend owns the source of truth, the frontend regenerates TS types from `/openapi.json` at build time

### 4R (5 GGA pillars) at a glance

The framework is nicknamed **4R** because four of its five code-review pillars start with "R". Architecture is the fifth.

| Pillar | Nickname | Focus |
| --- | --- | --- |
| 1. Risk & Security | R1 | Secrets, auth/authz, input validation, dependency risk, privilege boundaries |
| 2. Readability & Clean Code | R2 | Naming, single responsibility, type discipline, centralized domain models |
| 3. Resilience & Error Handling | R3 | No silent failures, structured envelopes, graceful degradation, idempotency |
| 4. Architecture | A | Layered boundaries, container/presentational, framework-light render mode, cross-app boundaries |
| 5. Reliability & Testing | R4 | Tests verify behavior, ≥70% coverage, E2E on critical paths, deterministic tests |
| 6. Commit & Workflow Hygiene | — | Conventional Commits, no AI attribution, issue-linked PRs, branch naming |

### How the framework is enforced

| Layer | Tool | When | Provider |
| --- | --- | --- | --- |
| Local pre-push | `scripts/4r-prepush.sh` (installed by `make install-hooks`) | `git push` to `origin` on a conventional branch | One provider per push |
| CI / PR | `.github/workflows/4r-review.yml` | `pull_request: [opened, synchronize, reopened]` | One provider per repo (default `github:gpt-4o-mini`) |
| Manual | `make review-4r` or `gga run --pr-mode --diff-only --no-cache` | On demand | Configurable |

Provider resolution (priority order):

1. `GGA_PROVIDER` env var
2. GitHub repo variable `vars.GGA_PROVIDER`
3. `PROVIDER=` line in [`/.gga`](./.gga) (default `github:gpt-4o-mini`)

> **The default `github:gpt-4o-mini` uses GitHub Models free tier** — it authenticates with the auto-injected `GITHUB_TOKEN` and runs on the GitHub-hosted runner. **No additional secret is required** for the default to work; the runner minutes are already covered by GitHub's free tier for public repos (and the generous 2,000 min/month quota for private repos).

Supported providers and where their secrets come from:

| `GGA_PROVIDER=` | Wire target | Model | Cost |
| --- | --- | --- | --- |
| `github:gpt-4o-mini` (**default**) | `PROVIDER="github:gpt-4o-mini"` | GPT-4o mini | **Free** (GitHub Models) |
| `github:gpt-4o` | `PROVIDER="github:gpt-4o"` | GPT-4o | Free / paid (rate limits) |
| `github:Phi-3-medium` | `PROVIDER="github:Phi-3-medium"` | Phi-3 medium | Free |
| `github:deepseek-r1` | `PROVIDER="github:deepseek-r1"` | DeepSeek R1 | Free |
| `claude` | `PROVIDER="claude"` | Anthropic Claude | Paid — `ANTHROPIC_API_KEY` |
| `gpt` | `PROVIDER="codex"` | OpenAI direct | Paid — `OPENAI_API_KEY` |
| `minimax` | `PROVIDER="minimax:MiniMax-M3"` | MiniMax-M3 | Paid — `MINIMAX_API_KEY` |
| `kimi-k` | `PROVIDER="opencode:moonshot/kimi-k3"` | Kimi K3 | Paid — `MOONSHOT_API_KEY` |

> The GitHub Models family (`github:*`) is the recommended path for routine PR review. Switch to a paid provider when you need a specific model's reasoning, when GitHub Models rate limits are tight, or when the review needs to call a model you control.

### Discovery by AI tool

Different AI tools load different files. This repo provides all of them so the 4R rules load regardless of which tool is reviewing.

| Tool | File the tool reads | What this repo provides |
| --- | --- | --- |
| opencode | `AGENTS.md`, `.agents/` | This repo's root `AGENTS.md` + `.agents/skills/4r-review/` |
| Claude Code | `CLAUDE.md` | [`CLAUDE.md`](./CLAUDE.md) (`@AGENTS.md`) |
| Gemini CLI | `GEMINI.md` | [`GEMINI.md`](./GEMINI.md) (`@AGENTS.md`) |
| Cursor | `.cursorrules`, `.cursor/rules` | [`.cursorrules`](./.cursorrules) (pointer) |
| GitHub Copilot | `.github/copilot-instructions.md` | [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) (pointer) |

### First-time setup

```bash
git clone git@github.com:Villarreal24/ai-platform.git
cd ai-platform
make setup   # builds Docker images AND installs the 4R pre-push hook
```

## Quickstart (with Docker, recommended)

The whole monorepo runs in two containers with full env reproducibility — Python 3.14, bun 1.3.14, and Playwright browsers are all locked in the images.

```bash
# First time only
make setup       # builds the Docker images

# Start both services
make run         # FE on :3000, BE on :8000

# Tail logs
make logs        # both
make logs-api    # backend only
make logs-web    # frontend only

# Stop
make down
```

Open:
- Frontend: http://localhost:3000
- Backend (Swagger UI): http://localhost:8000/docs

### Useful targets

| Target | What it does |
| --- | --- |
| `make help` | List all targets with descriptions |
| `make build` / `make rebuild` | Build or rebuild Docker images |
| `make test` | Run all available tests (FE unit + e2e) |
| `make test-web` / `make test-e2e` | Run a specific test suite |
| `make lint` | Lint the frontend |
| `make codegen` | Regenerate FE TS types from BE OpenAPI |
| `make clean` | Stop services and remove artifacts |

## Setup (without Docker)

If you prefer to run things natively (faster iteration, less container overhead):

```bash
# Frontend
cd apps/web
bun install
bun run dev

# Backend
cd apps/api
uv sync
uv run fastapi dev main.py
```

You will need Python 3.14, bun 1.3+, and `npx playwright install` for the e2e tests. The Docker setup is recommended to avoid version drift across machines.

## Deployment

### Frontend → Vercel

The `vercel.json` at the repo root tells Vercel this is a monorepo:

- **Root Directory**: `apps/web` (read from `vercel.json`)
- **Framework**: Next.js (auto-detected)
- **Runtime**: Bun 1.4.x (`bunVersion` field)
- **Install command**: `bun install --frozen-lockfile` from the repo root
- **Build command**: `bun run build:web` (the root script)
- **Output directory**: `apps/web/.next`

To deploy:

1. Import `Villarreal24/ai-platform` from Vercel.
2. Vercel reads `vercel.json` and configures the build automatically.
3. Add environment variables from `apps/web/.env.example` in the Vercel dashboard.

Note: Vercel does NOT use `Dockerfile.web`. It has its own Next.js build pipeline.

### Backend → Railway

The Dockerfile at `apps/api/Dockerfile` is production-ready: multi-stage build, non-root user (UID 10001), tini as PID 1 for signal handling, healthcheck, and `fastapi run --workers 4 --proxy-headers`.

To deploy:

1. New Project in Railway → Deploy from GitHub → `Villarreal24/ai-platform`.
2. Railway detects `apps/api/Dockerfile` automatically (no override needed).
3. Set environment variables in the Railway dashboard.
4. The CMD in the Dockerfile runs `tini -- fastapi run ... --workers 4 --proxy-headers`. `--proxy-headers` is required because Railway terminates TLS at their edge.

Note: If you need to tune workers for your Railway plan (e.g., hobby plan with 512MB RAM may need `--workers 2`), override the start command in the Railway dashboard.

## API contract

- `GET /docs` — Swagger UI
- `GET /openapi.json` — OpenAPI schema, used by the frontend to generate typed clients

## Monorepo conventions

Skills and agents live in `.agents/` at the appropriate scope. Two layers exist, with different discovery mechanisms:

- **User-level skills** (the global toolchain) — listed in `.atl/skill-registry.md`. Auto-refreshed via `gentle-ai skill-registry refresh --force`.
- **Project-level skills and agents** (this repo) — listed below. They are not auto-discovered; load them by reading the `SKILL.md` or agent file directly.

### Project skills

| Scope | Skill | Purpose |
| --- | --- | --- |
| Root (`.agents/skills/`) | `monorepo-conventions` | Boundaries, workspace commands, MCP project name |
| Root (`.agents/skills/`) | `api-contract-codegen` | Regenerate FE TS types from BE OpenAPI |
| FE (`apps/web/.agents/skills/`) | `nextjs-16-react-19` | RSC vs `"use client"`, hydration, data fetching |
| FE (`apps/web/.agents/skills/`) | `chakra-ui-v3` | v3 primitives, theme tokens, presentational vs container |
| FE (`apps/web/.agents/skills/`) | `gga-pillars-enforcer` | Compressed reminder of the 5 GGA pillars for review |
| FE (`apps/web/.agents/skills/`) | `supabase` (vendored) | Supabase access patterns and 3 client boundaries |
| FE (`apps/web/.agents/skills/`) | `supabase-postgres-best-practices` (vendored) | SQL, RLS, and Postgres patterns |
| BE (`apps/api/.agents/skills/`) | `fastapi-patterns` | Endpoints, Pydantic v2, async, structured envelopes |
| BE (`apps/api/.agents/skills/`) | `uv-workspace` | uv workspace member patterns and lockfile |
| BE (`apps/api/.agents/skills/`) | `openapi-authoring` | Write endpoints that produce a good OpenAPI schema |
| BE (`apps/api/.agents/skills/`) | `python-3-14-modern` | T-strings, deferred annotations, free-threading, JIT |

### Project agents

| Agent | Scope | Loads |
| --- | --- | --- |
| `frontend-engineer` | FE | All FE skills + GGA pillars + api-contract-codegen |
| `nextjs-specialist` | FE | Focused on Next.js 16 / React 19 mechanics |
| `chakra-ui-specialist` | FE | Focused on v3 components and the design system |
| `supabase-engineer` | FE | Supabase boundaries, RLS, and SQL patterns |

The BE has an empty `apps/api/.agents/agents/` folder with a `.gitkeep` placeholder. Add BE agents as the BE work scales.
