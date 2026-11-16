---
name: fastapi-owasp-security
description: "Trigger: fastapi security, owasp, mass assignment, BOLA, BFLA, extra forbid, event loop, async blocking, pydantic security, idempotency. Enforce FastAPI best practices and OWASP API Security Top 10 rules in apps/api."
license: Apache-2.0
metadata:
  author: "ai-platform"
  version: "1.0"
---

## Activation Contract

Load whenever authoring, refactoring, or reviewing FastAPI routers, Pydantic v2 models, auth dependencies, or domain services under `apps/api/`.

## Hard Rules

1. **Anti-Mass Assignment & Strict Input Schemas (OWASP API3 — P1/P2):**
   - Every request input Pydantic model (`*Create`, `*Update`, `*Request`) must enforce `model_config = ConfigDict(extra="forbid")` to reject undeclared properties.
   - Constrain all string, numeric, and collection inputs with explicit `Field(...)` bounds (`min_length`, `max_length`, `ge`, `le`, `pattern`).
   - Never reuse a single Pydantic class for both untrusted client input and database persistence/response output; separate `*Create` / `*Update` from `*Response`.
2. **Declarative AuthN/AuthZ & Multi-Tenant Isolation (OWASP API1/API5 BOLA & BFLA — P1):**
   - Enforce authentication and role checks (`owner`, `admin`, `member`) via FastAPI `Annotated[T, Depends(...)]` dependency chains—never ad-hoc inside route bodies.
   - Every query or mutation on tenant resources (`services`, `bookings`, `workspaces`) must scope by the verified `workspace_id` and validate caller membership to prevent Broken Object Level Authorization (BOLA).
3. **Protect the Event Loop — The Async Trap (P3/P4):**
   - Never run synchronous blocking I/O (blocking HTTP clients, synchronous DB calls, `time.sleep`, blocking file I/O) inside `async def` endpoints or services.
   - Use `async def` only with non-blocking async I/O (`httpx.AsyncClient`, async drivers) or declare pure compute / synchronous handlers with `def` so FastAPI dispatches them safely.
4. **Lifespan Resource Management (P3/P4):**
   - Manage startup/shutdown resources using `@asynccontextmanager async def lifespan(app: FastAPI)`—never deprecated `@app.on_event("startup")`.
5. **Tenant-Scoped Idempotency & Structured Error Envelopes (P3):**
   - Mutating `POST` endpoints that create records (`POST /bookings/`) must support `Idempotency-Key` replay and return `409 Conflict` when the same key is reused with a different payload.
   - Every endpoint and exception handler must return `ApiResponse[T]` with a stable machine-readable `ErrorPayload.code`.
