"""Workspace activation/suspension and tenant settings update services."""

from datetime import UTC, datetime
from typing import Any

from supabase import Client

from ai_platform_api.errors import ForbiddenException, NotFoundException
from ai_platform_api.schemas.admin import (
    AdminWorkspaceSummary,
    WorkspaceStatusUpdateRequest,
)
from ai_platform_api.schemas.workspace import WorkspaceResponse, WorkspaceSettingsUpdate
from ai_platform_api.security.dependencies import TenantContext
from ai_platform_api.services.workspace_mappers import (
    WORKSPACE_SELECT_COLUMNS,
    record_admin_audit,
    row_to_admin_workspace,
    row_to_workspace_response,
)


def update_workspace_status(
    admin: Client,
    workspace_id: str,
    payload: WorkspaceStatusUpdateRequest,
    actor_user_id: str,
) -> AdminWorkspaceSummary:
    """Activate or suspend a workspace and emit an audit event."""
    existing = (
        admin.table("workspaces")
        .select(WORKSPACE_SELECT_COLUMNS)
        .eq("id", workspace_id)
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise NotFoundException(message=f"Workspace {workspace_id} not found")

    now_iso = datetime.now(UTC).isoformat()
    res = (
        admin.table("workspaces")
        .update(
            {
                "is_active": payload.is_active,
                "suspended_at": None if payload.is_active else now_iso,
                "suspended_reason": None if payload.is_active else payload.reason,
            }
        )
        .eq("id", workspace_id)
        .execute()
    )
    event_type = (
        "admin.workspace_activated" if payload.is_active else "admin.workspace_suspended"
    )
    record_admin_audit(
        admin,
        workspace_id=workspace_id,
        event_type=event_type,
        message=f"Workspace active status set to {payload.is_active}",
        metadata={
            "actor_user_id": actor_user_id,
            "is_active": payload.is_active,
            "reason": payload.reason,
        },
    )
    return row_to_admin_workspace(res.data[0])


def update_workspace_settings(
    ctx: TenantContext,
    payload: WorkspaceSettingsUpdate,
) -> WorkspaceResponse:
    """Update minimum business settings for the authenticated tenant workspace."""
    if ctx.role not in ("owner", "admin"):
        raise ForbiddenException(
            code="insufficient_workspace_role",
            message="Only workspace owner or admin can update business settings",
        )

    updates: dict[str, Any] = payload.model_dump(exclude_none=True)
    res = (
        ctx.db.table("workspaces")
        .update(updates)
        .eq("id", ctx.workspace_id)
        .execute()
    )
    if not res.data:
        raise NotFoundException(message="Workspace not found or not accessible")

    return row_to_workspace_response(res.data[0], ctx.role)
