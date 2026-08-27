---
name: api-contract-codegen
description: "Trigger: openapi, codegen, generate api types, regenerate types, /openapi.json, api contract change. Regenerate FE TS types from BE OpenAPI schema."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when the FE needs to consume (or update consumption of) a BE endpoint. The BE is the single source of truth for the API surface; the FE regenerates typed clients from `apps/api/openapi.json` at build time.

Activate when the task is one of:
- Adding a new endpoint that the FE will call
- Changing the schema of an existing endpoint consumed by the FE
- Diagnosing a type error that mentions a generated `src/shared/api/types.ts` symbol
- Onboarding to the monorepo and wondering where the FE's API types come from

## Hard Rules

- **The BE owns the contract**: define types, schemas, and response shapes in `apps/api/`. The FE never authors types that the BE should provide.
- **Generated types are NOT hand-edited**. The output `apps/web/src/shared/api/types.ts` is regenerated, not patched.
- **Regenerate in the same PR as the BE change** that affects the contract, or in an immediate follow-up commit on the same branch.
- **Generated types ARE committed**. The diff is the review surface for the contract change.
- **Do not import from `apps/api/` at compile time** from the FE. The contract is delivered via HTTP, not via filesystem imports.

## Decision Gates

| Need | Action |
|------|--------|
| FE needs a new typed client for a BE endpoint | Add the endpoint in `apps/api/`, regenerate types, consume from generated file |
| BE changes an existing endpoint's shape | Update endpoint, regenerate types, fix FE call sites in same PR |
| FE wants a type that the BE doesn't expose | Add it in the BE first, then regenerate |
| The codegen script fails with "API not reachable" | Start the BE first: `bun run dev:api` (or `cd apps/api && uv run fastapi dev main.py`) |
| The generated types are empty or stale | Verify the BE is running and `/openapi.json` returns 200, then re-run |

## Execution Steps

1. Confirm the BE is running and exposes `/openapi.json`:
   - From the monorepo root: `curl -fsS http://localhost:8000/openapi.json | head`
   - Or open `http://localhost:8000/docs` in a browser.
2. From `apps/web/`, run `bun run generate:api-types`.
3. The script writes to `apps/web/src/shared/api/types.ts`. Review the diff.
4. If the diff is empty when the BE clearly changed, check that the BE is running the latest code (restart `fastapi dev` if needed).
5. If the script fails, read the error: it points to the API URL, the missing schema, or a network problem. Do not retry blindly.
6. Commit the regenerated `types.ts` alongside the BE change that caused it.

## Output Contract

Return:
- Whether the regeneration succeeded.
- The diff summary (which paths or schemas changed).
- Whether the FE call sites need updates.
- A reminder to commit `apps/web/src/shared/api/types.ts` in the same PR.

## References

- `apps/web/scripts/generate-api-types.ts` — the codegen script.
- `apps/api/main.py` — the FastAPI entrypoint that produces the OpenAPI schema.
- `apps/web/AGENTS.md` § "Monorepo Context" / "API contract" — the FE-side rules.
