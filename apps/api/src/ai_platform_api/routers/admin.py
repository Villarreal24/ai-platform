"""Admin router (Tier 3 — Platform Owner / Triple-gated)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.admin import (
    AdminWorkspaceSummary,
    PlatformAnalytics,
    WorkspaceProvisionRequest,
    WorkspaceProvisionResponse,
    WorkspaceStatusUpdateRequest,
)
from ai_platform_api.security.admin import AdminContext, get_admin_context
from ai_platform_api.services.provisioning import provision_workspace
from ai_platform_api.services.workspace_lifecycle import update_workspace_status
from ai_platform_api.services.workspace_mappers import (
    WORKSPACE_SELECT_COLUMNS,
    row_to_admin_workspace,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get(
    "/analytics",
    response_model=ApiResponse[PlatformAnalytics],
    summary="Platform-wide analytics (Admin only)",
)
async def get_platform_analytics(
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[PlatformAnalytics]:
    """Retrieve aggregate counts across all tenant workspaces (bypasses RLS)."""
    db = ctx.db

    ws_res = db.table("workspaces").select("id", count="exact").execute()
    bookings_res = db.table("bookings").select("id", count="exact").execute()
    clients_res = db.table("clients").select("id", count="exact").execute()

    return ApiResponse(
        data=PlatformAnalytics(
            total_workspaces=ws_res.count or len(ws_res.data or []),
            total_bookings=bookings_res.count or len(bookings_res.data or []),
            total_clients=clients_res.count or len(clients_res.data or []),
        )
    )


@router.get(
    "/workspaces",
    response_model=ApiResponse[list[AdminWorkspaceSummary]],
    summary="List all platform workspaces (Admin only)",
)
async def list_all_workspaces(
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[list[AdminWorkspaceSummary]]:
    """List all registered workspaces for platform management."""
    result = (
        ctx.db.table("workspaces")
        .select(WORKSPACE_SELECT_COLUMNS)
        .order("created_at", desc=True)
        .execute()
    )

    items = [row_to_admin_workspace(row) for row in (result.data or [])]
    return ApiResponse(data=items)


@router.post(
    "/workspaces/provision",
    response_model=ApiResponse[WorkspaceProvisionResponse],
    status_code=status.HTTP_200_OK,
    summary="Provision or configure a pilot business and its owner (Admin only)",
    description=(
        "Repeat-safe operation keyed by `slug`. Creates or updates the workspace "
        "with minimum downstream settings, reconciles any empty legacy personal "
        "workspace for an existing user, or binds a pending email-scoped owner invitation."
    ),
)
async def provision_pilot_workspace(
    payload: WorkspaceProvisionRequest,
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[WorkspaceProvisionResponse]:
    """Create or update a business workspace and attach/invite its owner."""
    result = provision_workspace(ctx.db, payload, actor_user_id=ctx.user.user_id)
    return ApiResponse(data=result)


@router.patch(
    "/workspaces/{workspace_id}/status",
    response_model=ApiResponse[AdminWorkspaceSummary],
    status_code=status.HTTP_200_OK,
    summary="Activate or suspend a business workspace (Admin only)",
)
async def set_workspace_status(
    workspace_id: UUID,
    payload: WorkspaceStatusUpdateRequest,
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[AdminWorkspaceSummary]:
    """Toggle workspace active/suspended status and record audit metadata."""
    updated = update_workspace_status(
        ctx.db,
        workspace_id=str(workspace_id),
        payload=payload,
        actor_user_id=ctx.user.user_id,
    )
    return ApiResponse(data=updated)
