"""Admin router (Tier 3 — Platform Owner / Triple-gated)."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends

from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.admin import PlatformAnalytics
from ai_platform_api.security.admin import AdminContext, get_admin_context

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
    response_model=ApiResponse[list[dict[str, Any]]],
    summary="List all platform workspaces (Admin only)",
)
async def list_all_workspaces(
    ctx: Annotated[AdminContext, Depends(get_admin_context)],
) -> ApiResponse[list[dict[str, Any]]]:
    """List all registered workspaces for platform management."""
    result = (
        ctx.db.table("workspaces")
        .select(
            "id, name, plan, is_active, ai_interactions_used, ai_interactions_limit, created_at"
        )
        .order("created_at", desc=True)
        .execute()
    )

    return ApiResponse(data=result.data or [])
