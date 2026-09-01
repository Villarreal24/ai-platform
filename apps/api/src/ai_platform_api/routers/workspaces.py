"""Workspaces router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.workspace import WorkspaceResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get(
    "/me",
    response_model=ApiResponse[WorkspaceResponse],
    summary="Get current user workspace",
)
async def get_my_workspace(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[WorkspaceResponse]:
    """Retrieve workspace details and role for the authenticated user."""
    # Query workspace row using user-scoped client (RLS enforced)
    result = (
        ctx.db.table("workspaces")
        .select(
            "id, name, plan, is_active, ai_interactions_used, ai_interactions_limit, created_at"
        )
        .eq("id", ctx.workspace_id)
        .limit(1)
        .execute()
    )

    if not result.data or len(result.data) == 0:
        # Fallback to context info if table query is mocked / new
        data = WorkspaceResponse(
            id=ctx.workspace_id,
            name=ctx.workspace_name,
            role=ctx.role,
        )
    else:
        row = result.data[0]
        data = WorkspaceResponse(
            id=str(row.get("id", ctx.workspace_id)),
            name=str(row.get("name", ctx.workspace_name)),
            plan=str(row.get("plan", "starter")),
            role=ctx.role,
            is_active=bool(row.get("is_active", True)),
            ai_interactions_used=int(row.get("ai_interactions_used", 0)),
            ai_interactions_limit=int(row.get("ai_interactions_limit", 400)),
            created_at=row.get("created_at"),
        )

    return ApiResponse(data=data)
