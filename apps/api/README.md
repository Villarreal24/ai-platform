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

- `GET /docs` — Swagger UI (disabled in production)
- `GET /openapi.json` — OpenAPI schema (source of truth for the frontend's generated TS types)
- `GET /` — returns `200` with `{"service":"ai-platform-api"}` in production;
  redirects to `/docs` with `307` elsewhere
- `GET /health/` — health check
- `GET /items/{item_id}` — example endpoint
- `GET /products/` — workspace product catalog; use `?active_only=true` for active facts
- `POST /products/` and `PATCH /products/{product_id}` — owner/admin catalog management

Product creation requires an `Idempotency-Key` header (1–128 non-whitespace characters).
Within a workspace, retrying the same normalized payload with the same key
returns the original creation response, even after later product edits.
Reusing the key with a different payload returns `409 idempotency_key_conflict`.
The retry window defaults to 30 days and is configurable by a database
administrator in `product_idempotency_settings`; an expired key can create a
new product. Expired receipts are removed when that key is next used, or when
the workspace is deleted. This guarantee covers API/RPC creation, not privileged
or explicitly authorized direct table writes. Product text normalization matches
Python's whitespace set; direct table writes must already contain normalized
names/descriptions.

Apply the catalog migrations in order:

1. `007_b03_product_catalog.sql` creates the catalog with workspace RLS and
   explicit table privileges.
2. `008_b03_product_idempotency.sql` adds the create RPC and its idempotency
   receipts, and denies anonymous RPC execution.
3. `009_b03_harden_product_access.sql` hardens the catalog's SELECT, INSERT,
   and UPDATE RLS policies by moving membership checks into the
   `b03_has_product_access` helper. The policies still limit reads to workspace
   members and writes to members with the `owner` or `admin` role.
4. `010_b03_pin_product_rpc_search_path.sql` pins the create RPC to an empty
   `search_path` without changing its signature, grants, or existing receipts.
5. `011_b03_index_product_workspace.sql` adds a dedicated B-tree index on
   `products.workspace_id` for the RLS workspace predicate and keeps the existing
   composite index. Plan for writes to wait while PostgreSQL builds the index.

Products are informational only. Deactivation preserves their identity; the
catalog does not implement product sales, reservations, or stock guarantees.
Conversational integration is tracked separately as D04.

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
