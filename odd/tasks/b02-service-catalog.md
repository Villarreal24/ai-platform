# ODD Tracker: B02 — Manage the Service Catalog
Notion: https://app.notion.com/p/41105bf5ae9a81778197d7bda4656c85 | Branch: `B02-service-catalog`
Status: In Progress | Risk: items 1, 2, 3 (DB migration + RLS, owner/admin RBAC + cross-tenant isolation, shared bookings contract)

## Specs

- **S1 (AC 1)**: "Store name, description, price/currency, positive duration and active status per business." (User approved `price >= 0`.)
- **S2 (AC 2)**: "Validate inputs and authorize mutations; cross-business access is rejected."
- **S3 (AC 3)**: "Retire referenced services without deleting appointment history." (Soft-retire via `is_active = false` + `deleted_at` timestamp; no SQL `DELETE`; `bookings.service_id ON DELETE RESTRICT`.)
- **S4 (AC 4)**: "Preserve agreed service/price/duration snapshots on bookings when the catalog changes."
- **S5 (AC 5)**: "Cover create/edit/retire behavior and invalid duration/price cases with tests."
- **S6 (Outcome & Closure)**: "Business owner can create, edit and retire services from the dashboard." / "Y al final documentar un resultado en el ticket de Notion sobre como se resolvieron los AC."

## Tasks

- [x] **T1 (Phase 1 — DB Migration & RLS)** (`S1, S2, S3, S4`, route: `inline`, commit: `pending`): Create `supabase/migrations/004_b02_service_catalog.sql` (`public.services` with `is_active` + `deleted_at`, RLS policies without `DELETE`, `public.bookings` `service_id` `ON DELETE RESTRICT` + snapshot columns, locked-`search_path` trigger).
- [ ] **T2 (Phase 2 — Backend API & Tests)** (`S1, S2, S3, S4, S5`, route: `inline`, commit: `pending`): Implement `schemas/service.py`, `services/service_catalog.py`, `routers/services.py`, update `schemas/booking.py`, `routers/bookings.py`, and `main.py`, with RED→GREEN `pytest` (≥90% cov) and `ruff` clean.
- [ ] **T3 (Phase 3 — OpenAPI Codegen & Frontend Dashboard)** (`S1, S2, S3, S4, S5, S6`, route: `inline`, commit: `pending`): Regenerate `apps/web/src/shared/api/types.ts`, add `Service` types/mappers/data-service, `/api/services/*` BFF routes, `/dashboard/services` RSC + `ServiceCatalogClient`, sidebar link, `bookings/page.tsx` snapshot display, and Vitest (≥90% cov)/ESLint/Next build verification.
- [ ] **T4 (Phase 4 — Verification, Notion Report & Engram Closure)** (`S1, S2, S3, S4, S5, S6`, route: `inline`, commit: `pending`): Run `judgment-day` independent verification + 4R review, fix any confirmed candidate findings with fresh proof, append AC resolution report to Notion B02, and save closure to Engram.

## Log

- **L1 (Original Request)**: `/notion-ticket-engineering-lead Este ticket de Notion: https://app.notion.com/p/4edd912d1e34416f9954813d416629bb?v=a83860e5a8354baaa85eaab6811c11da&p=41105bf5ae9a81778197d7bda4656c85&pm=s` / `Y al final documentar un resultado en el ticket de Notion sobre como se resolvieron los AC.`
- **L2 (Plan Approved & Constraints)**: `/plan Si procede permitir price >= 0. Sobre este plan antes de proceder, confirmame que al retirar un servicio sea simplemente el agregar a una columna de deleted_At o similar, que se le ponga la fecha o timestamp de cuando se "Elimino" o "Retiro" para no estarlo borrando permanentemente del sistema y asi en caso de alguna falla o depuracion tener ese registro en la BD.` → `[Approved] b02-service-catalog-plan.md` (SQL file versioned in repo; live Supabase `apply_migration` not explicitly authorized yet).
