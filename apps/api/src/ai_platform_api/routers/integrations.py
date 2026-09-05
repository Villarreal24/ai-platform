"""Integrations router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.integration import IntegrationResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/integrations", tags=["integrations"])


@router.get(
    "/",
    response_model=ApiResponse[list[IntegrationResponse]],
    summary="List workspace integrations",
)
async def list_integrations(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[IntegrationResponse]]:
    """List active third-party integrations for the tenant workspace."""
    result = (
        ctx.db.table("integrations")
        .select("id, workspace_id, type, status, created_at")
        .eq("workspace_id", ctx.workspace_id)
        .execute()
    )

    items = [
        IntegrationResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            type=str(row.get("type", "custom")),
            status=str(row.get("status", "pending")),
            created_at=row.get("created_at"),
        )
        for row in result.data or []
    ]

    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )
