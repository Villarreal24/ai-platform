"""Clients router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.client import ClientCreate, ClientResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/clients", tags=["clients"])


@router.get(
    "/",
    response_model=ApiResponse[list[ClientResponse]],
    summary="List workspace clients",
)
async def list_clients(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[ClientResponse]]:
    """List clients for the authenticated tenant workspace."""
    result = (
        ctx.db.table("clients")
        .select("id, workspace_id, name, email, phone, created_at")
        .eq("workspace_id", ctx.workspace_id)
        .order("name")
        .execute()
    )

    items = [
        ClientResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            name=str(row["name"]),
            email=row.get("email"),
            phone=row.get("phone"),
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
    response_model=ApiResponse[ClientResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new client",
)
async def create_client(
    payload: ClientCreate,
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[ClientResponse]:
    """Create a client record under the active tenant workspace."""
    result = (
        ctx.db.table("clients")
        .insert(
            {
                "workspace_id": ctx.workspace_id,
                "name": payload.name,
                "email": payload.email,
                "phone": payload.phone,
            }
        )
        .execute()
    )

    row = result.data[0]
    return ApiResponse(
        data=ClientResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            name=str(row["name"]),
            email=row.get("email"),
            phone=row.get("phone"),
            created_at=row.get("created_at"),
        )
    )
