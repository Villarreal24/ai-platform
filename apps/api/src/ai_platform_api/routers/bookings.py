"""Bookings router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.booking import (
    BookingCreate,
    BookingResponse,
)
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get(
    "/",
    response_model=ApiResponse[list[BookingResponse]],
    summary="List workspace bookings",
)
async def list_bookings(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[BookingResponse]]:
    """List bookings for the authenticated tenant workspace."""
    result = (
        ctx.db.table("bookings")
        .select(
            "id, workspace_id, client_id, title, date, status, notes, created_at, clients(name)"
        )
        .eq("workspace_id", ctx.workspace_id)
        .order("date", desc=True)
        .execute()
    )

    items: list[BookingResponse] = []
    for row in result.data or []:
        client_info = row.get("clients")
        client_name = client_info.get("name") if isinstance(client_info, dict) else None
        items.append(
            BookingResponse(
                id=str(row["id"]),
                workspace_id=str(row["workspace_id"]),
                client_id=str(row["client_id"]),
                title=str(row["title"]),
                date=row["date"],
                status=str(row.get("status", "pending")),
                notes=row.get("notes"),
                created_at=row.get("created_at"),
                client_name=client_name,
            )
        )

    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )


@router.post(
    "/",
    response_model=ApiResponse[BookingResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new booking",
)
async def create_booking(
    payload: BookingCreate,
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[BookingResponse]:
    """Create a new booking in the tenant workspace."""
    result = (
        ctx.db.table("bookings")
        .insert(
            {
                "workspace_id": ctx.workspace_id,
                "client_id": payload.client_id,
                "title": payload.title,
                "date": payload.date.isoformat()
                if hasattr(payload.date, "isoformat")
                else str(payload.date),
                "status": payload.status,
                "notes": payload.notes,
            }
        )
        .execute()
    )

    row = result.data[0]
    return ApiResponse(
        data=BookingResponse(
            id=str(row["id"]),
            workspace_id=str(row["workspace_id"]),
            client_id=str(row["client_id"]),
            title=str(row["title"]),
            date=row["date"],
            status=str(row.get("status", "pending")),
            notes=row.get("notes"),
            created_at=row.get("created_at"),
        )
    )
