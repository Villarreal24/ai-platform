---
name: 4r-be-pillars
description: "Trigger: fastapi endpoint, pydantic model, python async, structured envelope, error code, uv workspace, BE review. Apply 4R (5 GGA pillars) BE-specific checks against apps/api code."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when working in `apps/api/` and the task involves reviewing or implementing endpoints, request/response models, dependency injection, error handling, async I/O, or uv workspace boundaries.

The framework (5 GGA pillars + commit hygiene) is defined authoritatively in `/AGENTS.md`. This skill adds **only** the BE-specific decision gates that refine Pillar 2, Pillar 3, and Pillar 4 for the Python 3.14 + FastAPI + Pydantic v2 + uv stack. It never redefines the pillars.

Activate when the task is one of:

- Adding or editing a route handler in `apps/api/`
- Defining or reviewing Pydantic models for request/response
- Wiring dependencies (auth, db session, settings) into handlers
- Mapping domain exceptions to API envelopes
- Refactoring an endpoint for clarity, performance, or resilience
- Debugging a 4xx/5xx response or a schema mismatch with the FE

## Hard Rules

- **Type every request and response with Pydantic v2 models.** No `dict` in handler signatures, no untyped return values.
- **`Annotated[T, ...]` for `Depends()` and `Body()`** — not the legacy `param: T = Depends(...)` form.
- **Use async handlers for I/O, sync for pure compute.** Mixing them carelessly breaks the event loop.
- **Never raise `HTTPException` with a generic message.** Include a stable `code` the FE can switch on, plus a human-readable detail.
- **All responses from API endpoints use the structured envelope** defined in `/AGENTS.md §Pillar 3` and refined below. Unstructured responses break the FE's typed client parsing.
- **No business logic in route handlers.** Handlers orchestrate; services compute. The route maps HTTP to a service call and back.
- **`main.py` is the FastAPI app entrypoint.** It stays at `apps/api/main.py` and is the single thing `fastapi dev` runs. Do not move the app into a subpackage.

## Decision Gates

| Need | Action |
| --- | --- |
| Add a new endpoint | Define a Pydantic request model AND a response model in a sibling module; import both into `main.py` (or the router module); declare the handler with explicit `response_model`, `status_code`, and `tags`. |
| Add a shared dependency (db session, current user) | Create a `dependencies.py` (or per-domain) module; use `Annotated[Session, Depends(get_session)]`. |
| Validate a complex body | Use a Pydantic model with field validators. Do not validate by hand inside the handler. |
| Return a list | Wrap in a typed envelope `ApiResponse[T]` with `data: list[T]`, `meta: { count, ... }`. Never return a bare list. |
| Handle a known error class | Map the exception to a stable `code` in the envelope; let the global handler turn it into HTTP. Do not catch and re-raise in every handler. |
| Stream or background work | Use FastAPI's `BackgroundTasks` for fire-and-forget, or a proper queue for durable work. Do not block the handler on long tasks. |
| Configure CORS for the FE | Use `fastapi.middleware.cors.CORSMiddleware`; allow only the FE origin(s) in non-dev environments. |
| Add a new package dependency | Update `apps/api/pyproject.toml`, regenerate `apps/api/uv.lock`. Never hand-edit a lockfile. |

## Structured envelope (BE refinement)

```python
from typing import Generic, TypeVar
from pydantic import BaseModel, Field

T = TypeVar("T")

class ErrorPayload(BaseModel):
    code: str                # stable, machine-readable (e.g. "booking_not_found")
    message: str             # human-readable
    details: dict | None = None

class ApiResponse(BaseModel, Generic[T]):
    ok: bool
    data: T | None = None
    error: ErrorPayload | None = None
    meta: dict[str, object] = Field(default_factory=dict)
```

Rules:

- `ok=True` ⇒ `data` is set, `error` is None.
- `ok=False` ⇒ `error` is set with a stable `code`, `data` is None.
- `meta` is for pagination, request IDs, server timing — never for the payload.

## Pillar mapping for the BE

| Pillar | BE-specific check |
| --- | --- |
| **P1 Risk** | No raw SQL outside an explicit service; no `os.environ["SECRET"]` direct access at request time (use `Settings`); no `*` in CORS allowlist outside `ENV=development`. |
| **P2 Readability** | Pydantic models at every boundary; `Annotated` for Depends; type hints on every public signature; no `dict[str, Any]` in handler signatures. |
| **P3 Resilience** | Every error has a stable `code`; every list is wrapped in `ApiResponse`; every external call has a timeout; every mutating endpoint accepts an `Idempotency-Key` header (or has a documented reason it does not need one). |
| **P4 Architecture** | `main.py` is the entrypoint; routers in `routers/`; services in `services/`; handlers do not contain business logic; no cross-app imports. |
| **P5 Reliability** | New services ship with `tests/unit/<service>_test.py`; new routers ship with `tests/integration/<router>_test.py`; coverage thresholds from `openspec/config.yaml` (when present) or 70% default. |
| **P6 Commit** | Conventional Commits; uv lockfile committed when `pyproject.toml` changes. |

## Execution Steps

1. Open the diff and walk it pillar by pillar (P1→P6). For each FAIL, name file:line and cite the relevant section of `/AGENTS.md` or this skill.
2. For Pillar 1, grep for `os.environ["..."]`, raw `text(...)` calls, `allow_origins=["*"]` outside dev config.
3. For Pillar 2, scan new files > 250 lines, `dict` in handler signatures, missing return type annotations on `async def`/`def` public functions.
4. For Pillar 3, scan for `except:`, `except Exception: pass`, `raise HTTPException(status_code=..., detail="...")` with no `code`, bare list returns.
5. For Pillar 4, scan for `from apps.web`, business logic in route handlers (handlers should be < ~30 lines of body).
6. For Pillar 5, scan for new files in `services/` or `routers/` without a paired `*_test.py` file.
7. Produce a per-pillar PASS/FAIL table.

## Output Contract

Return:

- Per-pillar PASS/FAIL table (P1→P6).
- For each FAIL: file:line, the rule (cited to `/AGENTS.md` or this skill), and a one-line fix.
- Overall verdict: `APPROVE` / `REQUEST CHANGES`.
- If the diff has no `apps/api/` source changes, return `n/a` and stop.

## References

- `/AGENTS.md` — canonical 4R framework.
- `apps/api/AGENTS.md` — BE stack overrides (this skill's source of truth for stack rules).
- `.agents/skills/4r-review/SKILL.md` — global procedural wrapper; load it first if not already loaded.
- `apps/api/.gga` — GGA scope (FILE_PATTERNS=`*.py`).
- FastAPI docs: read `apps/api/pyproject.toml` for the pinned version; do not rely on training data for syntax.
