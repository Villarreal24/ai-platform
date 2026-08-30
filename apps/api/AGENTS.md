> **STACK OVERRIDES ONLY** — The 5 GGA pillars (the "4R" framework) are defined authoritatively in [`/AGENTS.md`](../../AGENTS.md). This file does NOT redefine the pillars; it adds only rules specific to the Python 3.14 + FastAPI + Pydantic v2 + uv stack used by `apps/api/`.

# apps/api — Stack Overrides for the 4R Pillars

These overrides supplement, not replace, the 5 pillars in [`/AGENTS.md`](../../AGENTS.md). When a reviewer says "this violates a pillar", they cite the pillar from the root file and the specific rule from this file.

---

## Stack context

- **Language:** Python 3.14 (t-strings, deferred annotations, free-threading-ready, JIT-ready)
- **Framework:** FastAPI (async-first for I/O, sync for pure compute)
- **Validation:** Pydantic v2 (request/response models at every boundary)
- **Package manager:** uv (workspace member of the monorepo)
- **API contract:** OpenAPI 3.x exposed at `GET /openapi.json`. Source of truth for the FE generated types.
- **Entry point:** `apps/api/main.py` (single FastAPI app instance; routers are imported into it).

---

## Pillar 2 (Readability) — Python-specific

- **Type hints on every public signature.** Functions, methods, and class attributes that are part of the public surface carry explicit annotations. Pydantic models satisfy this for request/response bodies.
- **No `dict` in handler signatures.** Use a Pydantic v2 model. `dict[str, Any]` in a handler signature is a Pillar 2 violation.
- **Pydantic models, not raw dicts, for every request and response body.** If you find yourself writing `model.model_dump()` and stuffing the result into a JSON response, you skipped a model.
- **`Annotated[T, ...]` for `Depends()` and `Body()`.** The legacy `param: T = Depends(...)` form is deprecated in this codebase.
- **File size target:** under 250 lines for production source. Routers with many small endpoints are fine; services with branching logic are not.

## Pillar 1 (Risk) — Auth and credential boundaries

- **No secrets in code.** Read everything from environment variables (`os.environ[...]`, `pydantic-settings.BaseSettings`). Never hardcode API keys, DB URLs, or signing secrets.
- **AuthZ on every protected endpoint.** Use FastAPI dependencies (`Depends(require_user)`, `Depends(require_role("admin"))`) — do not check auth inside handler bodies.
- **CORS allowlist.** Production CORS lists exact origins; `*` is acceptable only in local dev (`ENV=development`). Documented in `main.py`.
- **No raw SQL.** If you need to query, use SQLAlchemy 2.x with the ORM or `select()` builder. If you must drop to raw SQL (`text(...)`), wrap in a service that takes a Pydantic-validated identifier list.

## Pillar 3 (Resilience) — API response shape

All endpoints return the standard envelope from the root 4R pillars:

```python
class ApiResponse(BaseModel, Generic[T]):
    ok: bool
    data: T | None = None
    error: ErrorPayload | None = None
    meta: dict[str, Unknown] = Field(default_factory=dict)

class ErrorPayload(BaseModel):
    code: str          # stable, machine-readable (e.g. "booking_not_found")
    message: str       # human-readable, may include locale later
    details: Unknown = None
```

Rules:
- **Never return a bare list or a bare dict.** Wrap in `ApiResponse[T]`.
- **Every error has a stable `code`.** The FE switches on `code`, not on `message` or HTTP status.
- **No `HTTPException` with a generic message.** `raise HTTPException(status_code=404, detail="not found")` is a Pillar 3 violation. Use `raise HTTPException(status_code=404, detail={"code": "resource_not_found", "message": "..."})` or a registered exception handler.
- **Registered exception handlers.** Map domain exceptions (e.g. `BookingNotFoundError`) to envelope responses via `@app.exception_handler(...)`. Do not catch-and-rethrow inside every handler.
- **Idempotency keys** for any mutating endpoint that may be retried (POST, PUT, DELETE). Store the key + response for a configurable window; return the original response on replay.

## Pillar 4 (Architecture) — Layered structure

- **`main.py`** is the FastAPI app entrypoint. It stays at `apps/api/main.py` and is the single thing `fastapi dev` runs. Routers and lifecycle are wired here.
- **Routers live in `src/ai_platform_api/routers/<domain>.py`.** One router per domain (bookings, clients, ai_events, ...). Imported into `main.py` and mounted with a tag prefix.
- **Services live in `src/ai_platform_api/services/<domain>.py`.** Routers orchestrate; services compute. Handlers do not contain business logic.
- **Domain models live in `src/ai_platform_api/models/`.** Re-exported by routers via `response_model=...` so OpenAPI is faithful.
- **No cross-app imports.** Do not `from apps.web...` import anything. The FE regenerates TS types from `openapi.json`; that is the only allowed contract surface.
- **Async discipline.** `async def` for endpoints with I/O (DB, network, file). `def` (sync) for pure compute. Mixing them carelessly breaks the event loop.

## Pillar 5 (Reliability) — Tests

- **Unit tests** for every new service in `src/ai_platform_api/services/`. Pattern: `tests/unit/<service>_test.py` next to source (or mirrored under `tests/`).
- **Integration tests** for every new router. Spin up the FastAPI app via `httpx.AsyncClient(app=app)`; mock external dependencies at the boundary.
- **Coverage threshold: 70%** for statements, branches, functions, and lines. Enforced via `pytest-cov` in CI.
- **Test behavior, not implementation.** A test that mocks `_calculate_total` and asserts `_calculate_total` was called is testing internals. Test the HTTP response shape and the observable side effects.

## Pillar 6 (Commit hygiene) — uv / workspace

- **Conventional Commits.** Same rules as the root file.
- **No AI attribution** in commit messages or PR bodies.
- **Lockfile discipline.** When changing dependencies in `apps/api/pyproject.toml`, regenerate `apps/api/uv.lock` (committed) and verify the root `uv.lock` (if affected) is regenerated too. Do not hand-edit lockfiles.

---

## OpenAPI authoring

The OpenAPI schema is the contract the FE consumes. Author it well.

- **`response_model=...`** on every handler, including error paths (use a union of success/error models or a single `ApiResponse[T]` model).
- **`status_code=...`** explicit on every handler. Do not rely on the default 200 for POST that creates a resource.
- **`tags=[...]`** to group endpoints by domain in `/docs`.
- **`description=...`** for non-obvious endpoints. The FE engineer reading `/docs` to write a typed client should not need to read the source.
- **`Field(..., description=..., examples=[...])`** on Pydantic fields. The examples show up in `/docs` and in the generated TS types.

---

## Monorepo boundaries

- **Owned by this app**: `apps/api/`, including `apps/api/.agents/` (BE skills), `apps/api/src/`, `apps/api/tests/`.
- **Owned by the FE**: `apps/web/`. The BE does NOT import frontend code.
- **Owned by the monorepo root**: `pyproject.toml` (uv workspace), `package.json` (bun workspaces), `.gitignore`, `README.md`, `AGENTS.md`, `.gga`, `.github/workflows/`.
- **API contract is the only cross-app surface.** FE regenerates TS types via `bun run generate:api-types` against `apps/api/openapi.json`. Anything else that crosses the boundary is a violation.
