# ai-platform-api

Backend API for the ai-platform monorepo. Python 3.14 + FastAPI + uv.

## Setup

```bash
# From the monorepo root
uv sync
```

## Run

```bash
# From the monorepo root
uv run --project apps/api fastapi dev apps/api/main.py

# Or from apps/api
cd apps/api
uv run fastapi dev main.py
```

## API

- `GET /docs` — Swagger UI
- `GET /openapi.json` — OpenAPI schema (source of truth for the frontend's generated TS types)
- `GET /` — health check
- `GET /items/{item_id}` — example endpoint

## Structure

```
apps/api/
├── main.py                       # FastAPI app entrypoint
├── src/ai_platform_api/          # Python package (cli scripts live here)
├── pyproject.toml                # uv project + workspace member
├── uv.lock                       # locked dependencies
└── .python-version               # Python 3.14
```

## Conventions

See `apps/api/.agents/skills/` for backend-specific guidance on FastAPI, uv workspaces, and OpenAPI authoring. The procedural skill for the 4R code review (5 GGA pillars) is at [`apps/api/.agents/skills/4r-be-pillars/SKILL.md`](./.agents/skills/4r-be-pillars/SKILL.md).

## Code Review (4R — 5 GGA Pillars)

This app follows the global 4R framework (5 GGA pillars). The canonical rules are at the monorepo root, and the BE-specific overrides are next to this README.

- **Canonical rules:** [`/AGENTS.md`](../../AGENTS.md) at the repo root
- **BE stack overrides:** [`apps/api/AGENTS.md`](./AGENTS.md)
- **Provider / hook config:** [`/.gga`](../../.gga) (root) + [`apps/api/.gga`](./.gga) (BE scope, `FILE_PATTERNS="*.py"`)
- **Pre-push hook:** installed by `make install-hooks` (runs `scripts/4r-prepush.sh` from the repo root)
- **CI workflow:** `.github/workflows/4r-review.yml` runs the same review on every PR

Manual trigger from the repo root:

```bash
make review-4r                                 # default provider (minimax)
GGA_PROVIDER=claude make review-4r             # swap provider per-run
```
