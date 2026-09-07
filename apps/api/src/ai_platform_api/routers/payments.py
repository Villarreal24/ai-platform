"""Payments router (Tier 1 — Tenant)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.schemas.payment import PaymentResponse
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

router = APIRouter(prefix="/payments", tags=["payments"])


@router.get(
    "/",
    response_model=ApiResponse[list[PaymentResponse]],
    summary="List workspace payments",
)
async def list_payments(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[PaymentResponse]]:
    """List payment transactions for the authenticated tenant workspace."""
    result = (
        ctx.db.table("payments")
        .select(
            "id, workspace_id, booking_id, amount, status, currency, method, created_at, bookings(clients(name))"
        )
        .eq("workspace_id", ctx.workspace_id)
        .order("created_at", desc=True)
        .execute()
    )

    items: list[PaymentResponse] = []
    for row in result.data or []:
        booking = row.get("bookings")
        client_info = booking.get("clients") if isinstance(booking, dict) else None
        client_name = client_info.get("name") if isinstance(client_info, dict) else None

        items.append(
            PaymentResponse(
                id=str(row["id"]),
                workspace_id=str(row["workspace_id"]),
                booking_id=str(row["booking_id"]) if row.get("booking_id") else None,
                amount=float(row.get("amount", 0.0)),
                status=str(row.get("status", "pending")),
                currency=str(row.get("currency", "MXN")),
                method=row.get("method") or "Card",
                client_name=client_name,
                created_at=row.get("created_at"),
            )
        )

    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )
