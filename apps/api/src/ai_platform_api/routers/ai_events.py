"""AI Events router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.ai_event import AIEventCreate, AIEventResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/ai-events", tags=["ai_events"])


@router.get(
    "/",
    response_model=ApiResponse[list[AIEventResponse]],
    summary="List workspace AI events",
)
async def list_ai_events(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[AIEventResponse]]:
    """List AI activity events for the tenant workspace."""
    result = (
        ctx.db.table("ai_events")
        .select("id, workspace_id, type, message, metadata, created_at")
        .eq("workspace_id", ctx.workspace_id)
        .order("created_at", desc=True)
        .execute()
    )

    items = [
        AIEventResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            type=str(row.get("type", "event")),
            message=str(row.get("message", "")),
            metadata=row.get("metadata") or {},
            created_at=row.get("created_at"),
        )
        for row in result.data or []
    ]

    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )


@router.post(
    "/",
    response_model=ApiResponse[AIEventResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Record an AI event",
)
async def create_ai_event(
    payload: AIEventCreate,
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[AIEventResponse]:
    """Record an AI event under the tenant workspace."""
    result = (
        ctx.db.table("ai_events")
        .insert(
            {
                "workspace_id": ctx.workspace_id,
                "type": payload.type,
                "message": payload.message,
                "metadata": payload.metadata,
            }
        )
        .execute()
    )

    row = result.data[0]
    return ApiResponse(
        data=AIEventResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            type=str(row.get("type", "event")),
            message=str(row.get("message", "")),
            metadata=row.get("metadata") or {},
            created_at=row.get("created_at"),
        )
    )
