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

See `apps/api/.agents/skills/` (when populated) for backend-specific guidance on FastAPI, uv workspaces, and OpenAPI authoring.
