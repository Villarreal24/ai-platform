---
name: fastapi-patterns
description: "Trigger: fastapi, endpoint, route, pydantic, async, dependency injection, request body, response model. Apply FastAPI conventions to apps/api."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when working on the BE app (`apps/api/`) and the task touches endpoints, request/response models, dependency injection, error handling, or async I/O.

Activate when the task is one of:
- Adding or editing a route, endpoint, or path operation
- Defining or reviewing Pydantic models for request/response
- Wiring dependencies (auth, db session, settings) into handlers
- Refactoring an endpoint for clarity, performance, or resilience
- Debugging a 4xx/5xx response or a schema mismatch with the FE

## Hard Rules

- **Type every request and response with Pydantic v2 models.** No `dict` in handler signatures, no `Any` in response models.
- **Use `Annotated[Type, ...]` for `Depends()` and `Body()`**, not the legacy `=Depends(...)` default-value form.
- **Use async handlers for I/O, sync for pure compute.** Mixing them carelessly breaks the event loop.
- **Never raise `HTTPException` with a generic message.** Include a stable error code the FE can switch on, plus a human-readable detail.
- **All responses from API endpoints use a structured envelope** (see Decision Gates). Unstructured responses break the FE's `ApiResponse<T>` parsing.
- **No business logic in route handlers.** Handlers orchestrate; services compute. The route maps HTTP to a service call and back.
- **`main.py` is the FastAPI app entrypoint.** It stays at `apps/api/main.py` and is the single thing `fastapi dev` runs. Do not move the app into a subpackage.

## Decision Gates

| Need | Action |
|------|--------|
| Add a new endpoint | Define a Pydantic request model and a response model in a sibling module; import both into `main.py` (or the router module); declare the handler with explicit `response_model`, `status_code`, and tags. |
| Add a shared dependency (db session, current user) | Create a `dependencies.py` (or per-domain) module; use `Annotated[Session, Depends(get_session)]`. |
| Validate a complex body | Use a Pydantic model with field validators. Do not validate by hand inside the handler. |
| Return a list | Always wrap in a typed envelope with `data: list[T]`, `meta: { count, ... }`. Never return a bare list. |
| Handle a known error class | Map the exception to a stable `code` in the envelope; let the global handler turn it into HTTP. Do not catch and re-raise in every handler. |
| Stream or background work | Use FastAPI's `BackgroundTasks` for fire-and-forget, or a proper queue for durable work. Do not block the handler on long tasks. |
| Configure CORS for the FE | Use `fastapi.middleware.cors.CORSMiddleware`; allow only the FE origin(s) in non-dev environments. |

## Execution Steps

1. Read `apps/api/main.py` to confirm the current routing structure (single file vs APIRouter modules).
2. Define Pydantic v2 models with explicit fields, `Field(...)` constraints, and `model_config` if needed.
3. Wire the handler with `response_model`, `status_code`, and tags. The tags flow into the OpenAPI schema and group endpoints in `/docs`.
4. If the handler needs a dependency, declare it as `Annotated[X, Depends(dep)]` and put `dep` in a `dependencies.py` module.
5. For business logic, call a service from `apps/api/src/ai_platform_api/services/` (create the package if absent). Do not inline the logic in the handler.
6. Run the BE locally (`uv run fastapi dev apps/api/main.py`), open `http://localhost:8000/docs`, and verify the new endpoint shows up with the right shape.
7. Regenerate the FE types (the FE workflow is in `api-contract-codegen`).

## Output Contract

Return:
- The new or changed endpoint(s) with method, path, and response model.
- The Pydantic models added (with field count summary).
- Whether a new service or dependency was added (and where).
- A note on the OpenAPI impact (any FE codegen needed).
- The `uv run fastapi dev` output confirming `/docs` reflects the change.

## References

- `apps/api/main.py` — the FastAPI app entrypoint.
- `apps/api/pyproject.toml` — dependencies (FastAPI, Pydantic v2).
- `apps/web/.agents/skills/api-contract-codegen/` (root) — the FE side of the contract.
- FastAPI docs (read `node_modules` is not relevant here; use the upstream docs in the `fastapi[standard]` extras or the official site).
