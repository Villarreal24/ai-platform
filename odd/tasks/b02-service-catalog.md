# ODD Tracker: B02 — Manage the Service Catalog
Notion: https://app.notion.com/p/41105bf5ae9a81778197d7bda4656c85 | Branch: `feat/b02-service-catalog`
Status: Complete | Risk: items 1, 2, 3 (DB migration + RLS, owner/admin RBAC + cross-tenant isolation, shared bookings contract)

## Specs

- **S1 (AC 1)**: "Store name, description, price/currency, positive duration and active status per business." (User approved `price >= 0`.)
- **S2 (AC 2)**: "Validate inputs and authorize mutations; cross-business access is rejected."
- **S3 (AC 3)**: "Retire referenced services without deleting appointment history." (Soft-retire via `is_active = false` + `deleted_at` timestamp; no SQL `DELETE`; `bookings.service_id ON DELETE RESTRICT`.)
- **S4 (AC 4)**: "Preserve agreed service/price/duration snapshots on bookings when the catalog changes."
- **S5 (AC 5)**: "Cover create/edit/retire behavior and invalid duration/price cases with tests."
- **S6 (Outcome & Closure)**: "Business owner can create, edit and retire services from the dashboard." / "Y al final documentar un resultado en el ticket de Notion sobre como se resolvieron los AC."

## Tasks

- [x] **T1 (Phase 1 — DB Migration & RLS)** (`S1, S2, S3, S4`, route: `inline`, commit: `f706b4f`): Create `supabase/migrations/004_b02_service_catalog.sql` (`public.services` with `is_active` + `deleted_at`, RLS policies without `DELETE`, `public.bookings` `service_id` `ON DELETE RESTRICT` + snapshot columns, locked-`search_path` trigger).
- [x] **T2 (Phase 2 — Backend API & Tests)** (`S1, S2, S3, S4, S5`, route: `inline`, commit: `ed966cd`): Implement `schemas/service.py`, `services/service_catalog.py`, `routers/services.py`, update `schemas/booking.py`, `routers/bookings.py`, and `main.py`, with RED→GREEN `pytest` (≥90% cov) and `ruff` clean.
- [x] **T3 (Phase 3 — OpenAPI Codegen & Frontend Dashboard)** (`S1, S2, S3, S4, S5, S6`, route: `inline`, commit: `9470671`): Regenerate `apps/web/src/shared/api/types.ts`, add `Service` types/mappers/data-service, `/api/services/*` BFF routes, `/dashboard/services` RSC + `ServiceCatalogClient`, sidebar link, `bookings/page.tsx` snapshot display, and Vitest (≥90% cov)/ESLint/Next build verification.
- [x] **T4 (Phase 4 — Verification, Notion Report & Engram Closure)** (`S1, S2, S3, S4, S5, S6`, route: `inline`, commit: `793479a`): Run `judgment-day` dual blind adversarial review (Round 1 identified 7 confirmed findings across `ServiceUpdate` explicit `null` checks, concurrent retirement race guard, BFF upstream error handling, blank price coercion, file split `<250` lines, `BookingsPage` return type, `bookings` snapshot mutation test, and `e2e/services.spec.ts`), apply all fixes (`793479a`), pass Round 2 scoped re-judgment (`APPROVED`, A=`PASS`, B=`PASS`) + fresh checks (`pytest` 81/81, 97.05% cov; `ruff` clean; `vitest` 9/9 files, 73/73 tests, 98.04% stmts; `eslint` 0 errors; `next build` exit 0), document AC results on Notion B02, and save Engram closure.

## Log

- **L1 (Original Request)**: `/notion-ticket-engineering-lead Este ticket de Notion: https://app.notion.com/p/4edd912d1e34416f9954813d416629bb?v=a83860e5a8354baaa85eaab6811c11da&p=41105bf5ae9a81778197d7bda4656c85&pm=s` / `Y al final documentar un resultado en el ticket de Notion sobre como se resolvieron los AC.`
- **L2 (Plan Approved & Constraints)**: `/plan Si procede permitir price >= 0. Sobre este plan antes de proceder, confirmame que al retirar un servicio sea simplemente el agregar a una columna de deleted_At o similar, que se le ponga la fecha o timestamp de cuando se "Elimino" o "Retiro" para no estarlo borrando permanentemente del sistema y asi en caso de alguna falla o depuracion tener ese registro en la BD.` → `[Approved] b02-service-catalog-plan.md` (SQL file versioned in repo; live Supabase `apply_migration` not explicitly authorized yet).
- **L3 (Verification & Closure Evidence)**: Commits on `B02-service-catalog`: `f706b4f` (T1 migration + RLS), `ed966cd` (T2 FastAPI API + pytest), `9470671` (T3 OpenAPI + Next.js BFF/UI + Vitest), `793479a` (T4 Judgment Day Round 1 fixes + Round 2 `APPROVED`). Pending manual environment steps: applying `supabase/migrations/004_b02_service_catalog.sql` to live Supabase and executing live Playwright `e2e/services.spec.ts` against running servers.
- **L4 (Live Migration Confirmation & GGA Hardening)**: User confirmed `004_b02_service_catalog.sql` succeeded in live Supabase. Subsequent `gga run --pr-mode --diff-only --no-cache` and migration advisor audit identified 4 hardening items: (1) DB-level booking snapshot immutability trigger + unpartial `idx_services_workspace_id` FK index, (2) atomic `create_booking_from_service` `SECURITY INVOKER` RPC with `FOR SHARE` lock replacing two-step service lookup/insert in `bookings.py`, (3) `getServices` error propagation (`ServicesCatalogResult` + outage banner instead of false empty state), and (4) authenticated end-to-end Playwright CRUD/retire test in `apps/web/e2e/services.spec.ts`. Added incremental migration `supabase/migrations/005_b02_snapshot_immutability_and_rpc.sql` (do not mutate `004`) awaiting live Supabase execution.
