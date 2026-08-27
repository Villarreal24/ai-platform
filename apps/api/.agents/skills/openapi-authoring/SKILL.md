---
name: openapi-authoring
description: "Trigger: openapi, openapi.json, /docs, swagger, response model, tags, response_description, schema. Author FastAPI endpoints that produce a good OpenAPI schema."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when adding or reviewing endpoints in `apps/api/` and the goal is to make the generated OpenAPI schema clear, stable, and FE-friendly.

Activate when the task is one of:
- Adding a new endpoint that the FE will consume
- Reviewing an endpoint's OpenAPI output
- Improving the FE's developer experience via the contract (clearer names, examples, error shapes)
- Diagnosing why the FE's generated types look wrong

## Hard Rules

- **Every endpoint declares `response_model`.** The FE's generated types depend on it. A missing `response_model` collapses the schema to `null` in TypeScript.
- **Every endpoint declares explicit `status_code`.** Defaults to 200, but a 201 for creates is a contract, not an implementation detail.
- **Errors are part of the contract.** Use `responses={...}` to declare the error envelope shape for 4xx and 5xx. Do not let the global error handler be the only place errors are described.
- **Pydantic field names are the public API.** `field_name` → `fieldName` in the generated TS via openapi-typescript's default transformation. Choose names that read well in both Python and TS.
- **Use `Field(description=...)` liberally.** It surfaces in `/docs` and is the only place you can give the FE a hint about a field's intent.
- **Tags are the FE's grouping mechanism.** Tag by domain, not by file path. Examples: `clients`, `bookings`, `auth`, `ai-events`. Consistent tags make the generated client readable.
- **Do not leak internal types in `response_model`.** If a service returns a SQLAlchemy model or a DB row, build a Pydantic response model. Never return ORM objects.
- **No `additionalProperties: true` surprises.** Be explicit about which fields are optional and which are required.

## Decision Gates

| Need | Action |
|------|--------|
| Add an endpoint the FE will call | Declare `response_model`, `status_code`, `tags`, and `responses` for known errors. Add `summary` and `description` for `/docs`. |
| Field is an enum | Use a Python `Enum` (Pydantic v2 friendly). It serializes to a string in the schema, which the FE can narrow. |
| Field is optional | Mark it `Optional[T] = None` in the model; it becomes `T \| null` in the generated TS, not `T \| undefined`. |
| Field has a default the FE should know | Use `Field(default=..., description="...")`. The default flows into the schema and into the FE's types. |
| Endpoint returns a list | Wrap in a typed envelope with `data: list[T]` and `meta: { count, ... }`. The FE expects the envelope (per `apps/web/AGENTS.md` Pillar 3). |
| Endpoint can fail with a known error | Add `responses={404: {"model": ErrorEnvelope}, 422: {"model": ErrorEnvelope}}` so the FE knows the error shape. |
| An endpoint exists but is not for the FE | Still declare `tags` (e.g., `internal`) so the FE codegen can filter or ignore it. |
| Need a stable error code | Use a string literal class (`ErrorCode.NOT_FOUND = "NOT_FOUND"`) so the FE can switch on it. Document the codes in `apps/api/README.md`. |

## Execution Steps

1. Before writing the handler, sketch the request and response Pydantic models. Names and types are the contract.
2. Declare the handler with `response_model=ResponseModel`, `status_code=201` (or appropriate), `tags=[domain]`, and `summary="..."`.
3. Add `responses={...}` for the expected error shapes. The FE will pick these up.
4. For each field in the models, add a `Field(description=...)` if the intent is not self-evident.
5. Run the BE, open `/docs`, and confirm the endpoint looks right. Check that the `Schema` tab shows the expected fields and types.
6. Run `curl -fsS http://localhost:8000/openapi.json | jq '.paths."/your-endpoint"'` to see the raw schema. If the response model is missing, fix it before regenerating FE types.
7. Tell the FE side to regenerate types (`api-contract-codegen` skill).

## Output Contract

Return:
- The endpoint summary (method, path, tags).
- The `response_model` and its key fields.
- The error responses declared.
- A `curl` snippet that hits `/openapi.json` and shows the new path is present.
- A note on whether the FE needs to regenerate types.

## References

- `apps/web/.agents/skills/api-contract-codegen/` (root) — the FE side of the contract.
- `apps/web/AGENTS.md` Pillar 3 — the `ApiResponse<T>` envelope contract.
- `apps/api/main.py` — current endpoints.
- FastAPI docs on `response_model`, `responses`, and OpenAPI extras.
