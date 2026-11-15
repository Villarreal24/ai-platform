"""Workspaces router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.workspace import WorkspaceResponse, WorkspaceSettingsUpdate
from ai_platform_api.security.dependencies import (
    TenantContext,
    get_tenant_context,
    require_workspace_owner_or_admin,
)
from ai_platform_api.services.workspace_lifecycle import update_workspace_settings
from ai_platform_api.services.workspace_mappers import (
    WORKSPACE_SELECT_COLUMNS,
    row_to_workspace_response,
)

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get(
    "/me",
    response_model=ApiResponse[WorkspaceResponse],
    summary="Get current user workspace",
)
async def get_my_workspace(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[WorkspaceResponse]:
    """Retrieve workspace details, minimum settings, and role for the authenticated user."""
    result = (
        ctx.db.table("workspaces")
        .select(WORKSPACE_SELECT_COLUMNS)
        .eq("id", ctx.workspace_id)
        .limit(1)
        .execute()
    )

    if not result.data or len(result.data) == 0:
        data = WorkspaceResponse(
            id=ctx.workspace_id,
            name=ctx.workspace_name,
            role=ctx.role,
        )
    else:
        data = row_to_workspace_response(result.data[0], ctx.role)

    return ApiResponse(data=data)


@router.patch(
    "/me/settings",
    response_model=ApiResponse[WorkspaceResponse],
    status_code=status.HTTP_200_OK,
    summary="Update minimum business settings for the current workspace",
    description=(
        "Allows the workspace owner or admin to update display name, IANA timezone, "
        "ISO 4217 currency, and locale used by scheduling and assistant modules."
    ),
)
async def patch_my_workspace_settings(
    payload: WorkspaceSettingsUpdate,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[WorkspaceResponse]:
    """Update editable business settings for the current tenant workspace."""
    updated = update_workspace_settings(ctx, payload)
    return ApiResponse(data=updated)
