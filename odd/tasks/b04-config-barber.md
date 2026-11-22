# B04 — Configure one barber, timezone and business hours
Notion: https://app.notion.com/p/41105bf5ae9a81168844dba031ab8a64
Current slice: pure weekly schedule domain; no database or API changes.

## Specs

- S1: “Represent one explicit professional and associate new bookings with that professional.”
- S2: “Configure IANA timezone, weekly opening periods and regular breaks with validation.”
- S3: “Publish business facts needed by the secretary and define timezone conversion behavior.”
- S4: “Handle closed days, boundaries and invalid/overlapping schedule configuration in tests.”

## Tasks

- T1 — S1–S4 — parent, read-only: compare Supabase live metadata with migration history and B03 PR/base; blocked on B03 PR for final comparison. Commit: n/a.
- T2 — S2, S4 (partial) — parent, RED/GREEN: pure same-day ISO-weekday periods and breaks; focused checks passed. Commit: pending.
- T3 — S2, S4 — parent: GGA rejected original candidate; round 1 architecture correction verified functionally, with fresh RDD/GGA pending. Commit: pending.

## Log

- L1: “Aun no hay PR de B03, usa el mcp de supabase para verificar e; schema actual y las 4 migraciones que se corrieron a supabase las 007, 008, 009, 010.
  Y ya con eso podemos comenzar y sobre las reglas semanales, si podemso comenzar con esto y buscar validar lo que podamos por medio de la data que tenemos en engram.”
- L2: Engram #294 (B04 map), #224 (active-only product consumer) and #280 (historical remote audit). Fresh Supabase MCP history lists only 001/002. Live metadata includes B03 product table, receipt/settings tables, access/normalization helpers and an idempotency RPC with pinned empty search path. These match expected effects of 007–010, not proof of exact applied files. Live bookings have service snapshots but no professional, no booking idempotency column and no `create_booking_from_service` routine. No row data read and no DDL run.
- L3: Scope of T2 is validation of configured weekly hours only. Disjoint opening periods may be adjacent; each regular break must be contained in a single opening period; overnight periods are excluded. An empty configured schedule is closed; absence of configuration is a future persistence/API concern. Timezone conversion, booking association, persistent settings and the secretary facts projection remain outside this slice. No migration numbers assigned.
- L4: At most five correction rounds for medium-or-higher candidate findings, subject to native limits. Stop on consequential product or plan changes.
- L5: RED: focused pytest exit 2, missing `weekly_schedule` module. Initial Ruff exit 1 for two style findings, corrected before candidate freeze. GREEN after formatting: Ruff passed, 18 focused and 107 API tests passed, total line coverage 97.12%, new module 100% line coverage. Existing Starlette deprecation and coverage source warnings were reported.
- L6: Native RDD closed and acknowledged lineage `review-186133d231e8ab95` on staged work. `gga run --help` unexpectedly started a staged review with OpenCode and hit the foreground 10s timeout; no GGA verdict. No automatic retry. No review-driven corrections used (0/5); no commit. This ledger update is unstaged, leaving the reviewed staged candidate intact.
- L7: “Si procede con correr de nuevo GGA y tambien revisa engram, para asegurar de que quede el espejo de lo trabajo y los odd en engram.”
- L8: Started authorized `gga run --no-cache` in background (`job-3`), guarded by exact equality with the staged RDD tree `f7fb2eccef246833e759628ec6a3deb104f37295`. Engram #294 is readable under `ai-platform`; the standalone `odd/b04-config-barber/tasks` registration still fails with an existing runtime-bound session error. No duplicate was created in the worktree project.
- L9: GGA `job-3` exit 1, `REQUEST CHANGES` (Architecture; `apps/api/AGENTS.md:65`, domain models belong in `models/`). Correction round 1/5: moved models to `ai_platform_api.models.weekly_schedule` and updated the test import; scheduling behavior unchanged. RED exit 2 (missing model package before move); GREEN Ruff lint/format, 18 focused and 107 API tests, 97.12% overall line coverage.
