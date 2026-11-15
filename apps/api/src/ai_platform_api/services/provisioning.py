"""Pilot workspace provisioning and existing-user/invitation reconciliation services."""

from datetime import UTC, datetime
from typing import Any, Literal

from supabase import Client

from ai_platform_api.errors import AppException, ConflictException
from ai_platform_api.schemas.admin import (
    WorkspaceProvisionRequest,
    WorkspaceProvisionResponse,
)
from ai_platform_api.services.workspace_mappers import (
    WORKSPACE_SELECT_COLUMNS,
    extract_scalar_uuid,
    mask_email,
    record_admin_audit,
    row_to_admin_workspace,
)

BUSINESS_DATA_TABLES = ("clients", "bookings", "payments", "ai_events", "integrations")


def _is_empty_orphan_workspace(admin: Client, workspace_id: str) -> bool:
    """Return True only when a workspace has a single member and zero domain records."""
    members_res = (
        admin.table("workspace_members")
        .select("id")
        .eq("workspace_id", workspace_id)
        .limit(2)
        .execute()
    )
    if len(members_res.data or []) > 1:
        return False

    for table in BUSINESS_DATA_TABLES:
        res = (
            admin.table(table)
            .select("id")
            .eq("workspace_id", workspace_id)
            .limit(1)
            .execute()
        )
        if res.data:
            return False
    return True


def _collect_reconcilable_orphans(
    admin: Client,
    owner_user_id: str,
    target_workspace_id: str | None,
    reconcile_empty: bool,
) -> list[str]:
    """Validate owner memberships before mutating workspaces; return orphan IDs to remove."""
    existing_memberships = (
        admin.table("workspace_members")
        .select("workspace_id, workspaces(id, slug, name)")
        .eq("user_id", owner_user_id)
        .execute()
    )
    orphan_ids: list[str] = []
    for row in existing_memberships.data or []:
        other_id = str(row["workspace_id"])
        if target_workspace_id is not None and other_id == target_workspace_id:
            continue

        ws_meta = row.get("workspaces") or {}
        is_legacy_personal = ws_meta.get("slug") is None
        if reconcile_empty and is_legacy_personal and _is_empty_orphan_workspace(admin, other_id):
            orphan_ids.append(other_id)
            continue

        raise ConflictException(
            code="owner_has_non_empty_workspace",
            message=f"Owner already belongs to active workspace {other_id}",
            details={"conflicting_workspace_id": other_id},
        )
    return orphan_ids


def _ensure_no_other_pending_invitation(
    admin: Client,
    target_workspace_id: str | None,
    owner_email: str,
) -> None:
    """Fail with HTTP 409 before workspace writes if email has a pending invite elsewhere."""
    other_pending = (
        admin.table("workspace_invitations")
        .select("id, workspace_id")
        .eq("email", owner_email)
        .eq("status", "pending")
        .limit(1)
        .execute()
    )
    for row in other_pending.data or []:
        other_ws_id = str(row["workspace_id"])
        if target_workspace_id is None or other_ws_id != target_workspace_id:
            raise ConflictException(
                code="owner_invitation_conflict",
                message="Owner email already has a pending invitation for another workspace",
                details={"conflicting_workspace_id": other_ws_id},
            )


def _upsert_pending_invitation(
    admin: Client,
    workspace_id: str,
    owner_email: str,
    actor_user_id: str,
) -> None:
    """Create or refresh a pending owner invitation for the target workspace."""
    existing = (
        admin.table("workspace_invitations")
        .select("id")
        .eq("workspace_id", workspace_id)
        .eq("email", owner_email)
        .limit(1)
        .execute()
    )
    if existing.data:
        admin.table("workspace_invitations").update(
            {"role": "owner", "status": "pending", "invited_by": actor_user_id}
        ).eq("id", str(existing.data[0]["id"])).execute()
    else:
        admin.table("workspace_invitations").insert(
            {
                "workspace_id": workspace_id,
                "email": owner_email,
                "role": "owner",
                "status": "pending",
                "invited_by": actor_user_id,
            }
        ).execute()


def provision_workspace(
    admin: Client,
    payload: WorkspaceProvisionRequest,
    actor_user_id: str,
) -> WorkspaceProvisionResponse:
    """Idempotently create or update a pilot business and bind its owner."""
    now_iso = datetime.now(UTC).isoformat()
    existing_ws = (
        admin.table("workspaces")
        .select(WORKSPACE_SELECT_COLUMNS)
        .eq("slug", payload.slug)
        .limit(1)
        .execute()
    )
    prev_row = existing_ws.data[0] if existing_ws.data else None
    target_workspace_id = str(prev_row["id"]) if prev_row else None

    user_lookup = admin.rpc(
        "get_auth_user_id_by_email", {"p_email": payload.owner_email}
    ).execute()
    owner_user_id = extract_scalar_uuid(user_lookup.data)

    # Pre-flight all conflict checks BEFORE mutating public.workspaces to prevent orphans on 409.
    orphan_ids_to_delete: list[str] = []
    if owner_user_id:
        orphan_ids_to_delete = _collect_reconcilable_orphans(
            admin,
            owner_user_id,
            target_workspace_id,
            payload.reconcile_empty_personal_workspace,
        )
    _ensure_no_other_pending_invitation(admin, target_workspace_id, payload.owner_email)

    ws_fields: dict[str, Any] = {
        "slug": payload.slug,
        "name": payload.name,
        "plan": payload.plan,
        "ai_interactions_limit": payload.ai_interactions_limit,
        "timezone": payload.timezone,
        "currency": payload.currency,
        "locale": payload.locale,
        "is_active": payload.is_active,
        "suspended_at": None
        if payload.is_active
        else (prev_row.get("suspended_at") if prev_row else None) or now_iso,
        "suspended_reason": None
        if payload.is_active
        else (prev_row.get("suspended_reason") if prev_row else None)
        or "Provisioned suspended",
    }

    if prev_row:
        ws_res = (
            admin.table("workspaces")
            .update(ws_fields)
            .eq("id", str(prev_row["id"]))
            .execute()
        )
        created = False
    else:
        ws_res = admin.table("workspaces").insert(ws_fields).execute()
        created = True

    ws_row = ws_res.data[0]
    workspace_id = str(ws_row["id"])
    reconciled_orphan_id: str | None = None
    invitation_status: Literal["active_member", "pending_invitation", "invited_via_email"]

    if owner_user_id:
        for orphan_id in orphan_ids_to_delete:
            admin.table("workspaces").delete().eq("id", orphan_id).execute()
            reconciled_orphan_id = orphan_id

        admin.table("workspace_members").upsert(
            {"workspace_id": workspace_id, "user_id": owner_user_id, "role": "owner"},
            on_conflict="workspace_id,user_id",
        ).execute()
        admin.table("workspace_invitations").update(
            {
                "status": "accepted",
                "accepted_by": owner_user_id,
                "accepted_at": now_iso,
            }
        ).eq("workspace_id", workspace_id).eq("email", payload.owner_email).eq(
            "status", "pending"
        ).execute()
        invitation_status = "active_member"
    else:
        _upsert_pending_invitation(admin, workspace_id, payload.owner_email, actor_user_id)
        invitation_status = "pending_invitation"
        if payload.send_invite_email:
            try:
                admin.auth.admin.invite_user_by_email(payload.owner_email)
                invitation_status = "invited_via_email"
            except Exception as exc:
                raise AppException(
                    code="invite_delivery_failed",
                    message="Workspace provisioned but sending Supabase invite email failed",
                    status_code=502,
                    details={"reason": str(exc)},
                ) from exc

    record_admin_audit(
        admin,
        workspace_id=workspace_id,
        event_type="admin.workspace_provisioned",
        message=f"Provisioned workspace '{payload.slug}'",
        metadata={
            "actor_user_id": actor_user_id,
            "slug": payload.slug,
            "created": created,
            "owner_email_masked": mask_email(payload.owner_email),
            "invitation_status": invitation_status,
            "reconciled_orphan_workspace_id": reconciled_orphan_id,
        },
    )

    return WorkspaceProvisionResponse(
        workspace=row_to_admin_workspace(ws_row),
        created=created,
        owner_email=payload.owner_email,
        owner_user_id=owner_user_id,
        invitation_status=invitation_status,
        reconciled_orphan_workspace_id=reconciled_orphan_id,
    )
