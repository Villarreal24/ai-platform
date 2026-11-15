# ODD Tracker: B01 — Provision and Authorize the Pilot Barber Shop
Notion: https://app.notion.com/p/41105bf5ae9a81318503fe604b6e9a92 | Branch: `B01-provision-pilot`
Status: Complete (local branch `B01-provision-pilot` + live Supabase migration + Notion report) | Risk: items 1, 2, 3 (DB migration, auth/RLS/membership security, shared TenantContext/API contracts)

## Specs

- **S1 (AC 1)**: "Create/configure business and owner membership using a controlled, repeat-safe operation."
- **S2 (AC 2)**: "Define existing-user/invitation handling and reconcile current auto-provisioning without orphan/duplicate workspaces."
- **S3 (AC 2 FF)**: "cerrado por defecto con un FF para poder cambiarlo en un futuro si es requerido y que se haga ese switch entre las logicas." / "de momento en MVP y hasta que no se cambie ese FF, debe de ser unicamente por invitacion ligado a ese correo electronico del owner."
- **S4 (AC 3)**: "Owner can access only their business; unauthorized operations fail and are tested."
- **S5 (AC 4)**: "Support business activation/suspension and minimum settings needed by downstream modules."
- **S6 (Scope & Reporting)**: "Administrative charts and broad CRUD UI are not pilot prerequisites." / "poner en el ticket de Notion un reporte con la conclusion y resultado" / "documentar las fases y la implementacion mas resultado final en engram".

## Tasks

- [x] **T1 (Phase 1 — DB & RLS)** (`S1, S2, S3, S4, S5`, route: `inline`, commit: `f80565b`): Created `supabase/migrations/003_b01_pilot_provisioning.sql` and executed manually in Supabase; live validation confirmed `workspaces` columns/CHECKs, `workspace_invitations`, partial unique indexes (`idx_workspaces_slug_unique`, `idx_workspace_invitations_pending_email`), RLS enabled + qualified `workspace_members_insert`, active `trg_guard_workspaces_admin_columns`, and `service_role`-only `SECURITY DEFINER` RPCs (non-blocking Advisor notes recorded).
- [x] **T2 (Phase 2 — Config, Schemas & Service)** (`S1, S2, S3, S5`, route: `inline`, commit: `a6bd53e, b430a28`): Added `allow_auto_provisioning` FF (`False` default), typed Pydantic v2 schemas (`WorkspaceSettingsUpdate`, `AdminWorkspaceSummary`, `WorkspaceProvisionRequest/Response`, `WorkspaceStatusUpdateRequest`), `ConflictException`, `services/tenant_resolution.py`, `services/workspace_mappers.py`, `services/provisioning.py`, and `services/workspace_lifecycle.py`.
- [x] **T3 (Phase 3 — Security Switch, Routers & BE Tests)** (`S1, S2, S3, S4, S5`, route: `inline`, commit: `a6bd53e, b430a28`): Wired `dependencies.py` (with `require_workspace_owner_or_admin`), `routers/admin.py` (`POST /admin/workspaces/provision`, `PATCH /admin/workspaces/{id}/status` with `UUID` path validation, typed `GET /admin/workspaces`), `routers/workspaces.py` (`PATCH /workspaces/me/settings`), fixed `jsonable_encoder` in `errors.py`, passed 56/56 pytest tests (98.01% coverage) + ruff clean on changed files.
- [x] **T4 (Phase 4 — FE OpenAPI Types & Minimal Settings)** (`S5, S6`, route: `inline`, commit: `33c8d30`): Regenerated `apps/web/src/shared/api/types.ts`, added `WorkspaceSettings` + `mapApiWorkspaceToSettings` + `getWorkspaceSettings()`, wired read-only Settings RSC (`apps/web/src/app/dashboard/settings/page.tsx`) with fail-closed banners, and passed Vitest (60/60, 96.9% stmt coverage), ESLint (0 errors), and `next build`.
- [x] **T5 (Phase 5 — Verification, Engram & Notion Report)** (`S1, S2, S3, S4, S5, S6`, route: `inline`, commit: `257f15e`): Verified via `jd-judge-b` (`0 blocking findings`), live Supabase metadata/advisors audit, Notion B01 report appended (`41105bf5ae9a81318503fe604b6e9a92`), and Engram documentation updated.

## Log

- **L1 (Original Request)**: "/notion-ticket-engineering-lead Este ticket de Notion: https://app.notion.com/p/B01-Provision-and-authorize-the-pilot-barber-shop-41105bf5ae9a81318503fe604b6e9a92?v=a83860e5a8354baaa85eaab6811c11da&source=copy_link — Agrega al plan tambien al final poner en el ticket de Notion un reporte con la conclusion y resultado"
- **L2 (Decision — Closed Pilot Default + FF)**: "Prefiero ir por la opcion recomendada, cerrado por defecto con un FF para poder cambiarlo en un futuro si es requerido y que se haga ese switch entre las logicas. A futuro la idea es poder tener un SaaS completo que me permita poder aceptar a nuevos usuarios de cualquier parte, pero de momento en MVP y hasta que no se cambie ese FF, debe de ser unicamente por invitacion ligado a ese correo electronico del owner."
- **L3 (Plan & Engram Requirement)**: "recuerda tambien agregar al plan de documentar las fases y la implementacion mas resultado final en engram" → Approved: "Procede con el plan".
- **L4 (High-Risk Verification & Blockers)**: `jd-judge-a` surfaced critical pre-flight workspace write before 409 check -> fixed & re-verified by `jd-judge-b` (`0 blocking findings`, 56/56 API tests 98.01% cov, 60/60 Web tests 96.9% stmt cov, `next build` clean).
- **L5 (Live DB Validation & Notion Update)**: User ran `003_b01_pilot_provisioning.sql` and re-authenticated Notion MCP. Live Supabase `list_tables`, `execute_sql`, and `get_advisors` confirmed all schema/indexes/policies/triggers/RPCs exist with least privilege (`service_role` only for RPCs; 2 non-blocking Advisor warnings: mutable `search_path` on `guard_workspaces_admin_columns`, `auth.jwt()` initplan on `workspace_invitations_select`, plus unindexed FK `accepted_by`). Appended Conclusion & Results Report to Notion ticket B01.
