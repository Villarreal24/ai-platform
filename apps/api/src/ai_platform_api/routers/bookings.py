"""Bookings router (Tier 1 — Tenant)."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, status

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.booking import (
    BookingCreate,
    BookingResponse,
)
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.services.service_catalog import resolve_active_service_for_booking

router = APIRouter(prefix="/bookings", tags=["bookings"])

BOOKING_SELECT_COLUMNS = (
    "id, workspace_id, client_id, service_id, title, "
    "service_name_snapshot, service_price_snapshot, "
    "service_currency_snapshot, service_duration_minutes_snapshot, "
    "date, status, notes, created_at"
)


def _row_to_booking_response(
    row: dict[str, Any], *, client_name: str | None = None
) -> BookingResponse:
    raw_price = row.get("service_price_snapshot")
    raw_duration = row.get("service_duration_minutes_snapshot")
    return BookingResponse(
        id=str(row["id"]),
        workspace_id=str(row["workspace_id"]),
        client_id=str(row["client_id"]),
        service_id=str(row["service_id"]) if row.get("service_id") is not None else None,
        title=str(row["title"]),
        service_name_snapshot=row.get("service_name_snapshot"),
        service_price_snapshot=float(raw_price) if raw_price is not None else None,
        service_currency_snapshot=row.get("service_currency_snapshot"),
        service_duration_minutes_snapshot=(
            int(raw_duration) if raw_duration is not None else None
        ),
        date=row["date"],
        status=str(row.get("status", "pending")),
        notes=row.get("notes"),
        created_at=row.get("created_at"),
        client_name=client_name,
    )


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
        .select(f"{BOOKING_SELECT_COLUMNS}, clients(name)")
        .eq("workspace_id", ctx.workspace_id)
        .order("date", desc=True)
        .execute()
    )

    items: list[BookingResponse] = []
    for row in result.data or []:
        client_info = row.get("clients")
        client_name = client_info.get("name") if isinstance(client_info, dict) else None
        items.append(_row_to_booking_response(row, client_name=client_name))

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
    """Create a new booking in the tenant workspace, freezing any linked service snapshot."""
    record: dict[str, Any] = {
        "workspace_id": ctx.workspace_id,
        "client_id": payload.client_id,
        "title": payload.title,
        "date": payload.date.isoformat()
        if hasattr(payload.date, "isoformat")
        else str(payload.date),
        "status": payload.status,
        "notes": payload.notes,
    }

    if payload.service_id is not None:
        service = resolve_active_service_for_booking(ctx, str(payload.service_id))
        record["service_id"] = service.id
        record["title"] = payload.title or service.name
        record["service_name_snapshot"] = service.name
        record["service_price_snapshot"] = service.price
        record["service_currency_snapshot"] = service.currency
        record["service_duration_minutes_snapshot"] = service.duration_minutes

    result = ctx.db.table("bookings").insert(record).execute()
    return ApiResponse(data=_row_to_booking_response(result.data[0]))
