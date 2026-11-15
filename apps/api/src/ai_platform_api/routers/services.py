"""Service Catalog router (Tier 1 — Tenant)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from ai_platform_api.envelope import ApiErrorResponse, ApiMeta, ApiResponse
from ai_platform_api.schemas.service import (
    ServiceCreate,
    ServiceResponse,
    ServiceUpdate,
)
from ai_platform_api.security.dependencies import (
    TenantContext,
    get_tenant_context,
    require_workspace_owner_or_admin,
)
from ai_platform_api.services.service_catalog import (
    create_service,
    list_services,
    reactivate_service,
    retire_service,
    update_service,
)

router = APIRouter(prefix="/services", tags=["services"])


@router.get(
    "/",
    response_model=ApiResponse[list[ServiceResponse]],
    summary="List workspace services",
    description="List catalog services for the authenticated tenant workspace.",
)
async def list_workspace_services(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
    include_retired: Annotated[
        bool,
        Query(description="Include soft-retired services (deleted_at is not null)"),
    ] = False,
) -> ApiResponse[list[ServiceResponse]]:
    """List services for the authenticated tenant workspace."""
    items = list_services(ctx, include_retired=include_retired)
    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )


@router.post(
    "/",
    response_model=ApiResponse[ServiceResponse],
    responses={
        403: {"model": ApiErrorResponse},
        409: {"model": ApiErrorResponse},
        422: {"model": ApiErrorResponse},
    },
    status_code=status.HTTP_201_CREATED,
    summary="Create a catalog service",
    description="Create a service with name, price/currency, positive duration, and active status.",
)
async def create_workspace_service(
    payload: ServiceCreate,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[ServiceResponse]:
    """Create a catalog service under the active workspace."""
    created = create_service(ctx, payload)
    return ApiResponse(data=created)


@router.patch(
    "/{service_id}",
    response_model=ApiResponse[ServiceResponse],
    responses={
        403: {"model": ApiErrorResponse},
        404: {"model": ApiErrorResponse},
        409: {"model": ApiErrorResponse},
        422: {"model": ApiErrorResponse},
    },
    status_code=status.HTTP_200_OK,
    summary="Update a catalog service",
    description="Edit a non-retired service in the current workspace without altering existing booking snapshots.",
)
async def update_workspace_service(
    service_id: UUID,
    payload: ServiceUpdate,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[ServiceResponse]:
    """Update mutable attributes on an existing catalog service."""
    updated = update_service(ctx, str(service_id), payload)
    return ApiResponse(data=updated)


@router.post(
    "/{service_id}/retire",
    response_model=ApiResponse[ServiceResponse],
    responses={
        403: {"model": ApiErrorResponse},
        404: {"model": ApiErrorResponse},
    },
    status_code=status.HTTP_200_OK,
    summary="Soft-retire a catalog service",
    description="Retire a service by setting is_active=false and deleted_at without deleting appointment history.",
)
async def retire_workspace_service(
    service_id: UUID,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[ServiceResponse]:
    """Soft-retire a service while preserving all linked booking history."""
    retired = retire_service(ctx, str(service_id))
    return ApiResponse(data=retired)


@router.post(
    "/{service_id}/reactivate",
    response_model=ApiResponse[ServiceResponse],
    responses={
        403: {"model": ApiErrorResponse},
        404: {"model": ApiErrorResponse},
        409: {"model": ApiErrorResponse},
    },
    status_code=status.HTTP_200_OK,
    summary="Reactivate a soft-retired service",
    description="Restore a soft-retired service by clearing deleted_at and setting is_active=true.",
)
async def reactivate_workspace_service(
    service_id: UUID,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[ServiceResponse]:
    """Reactivate a soft-retired catalog service."""
    restored = reactivate_service(ctx, str(service_id))
    return ApiResponse(data=restored)
