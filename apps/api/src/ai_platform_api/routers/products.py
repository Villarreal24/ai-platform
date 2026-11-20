"""Tenant endpoints for consultation-only product facts."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, status

from ai_platform_api.envelope import ApiErrorResponse, ApiMeta, ApiResponse
from ai_platform_api.schemas.product import (
    ProductCreate,
    ProductResponse,
    ProductUpdate,
)
from ai_platform_api.security.dependencies import (
    TenantContext,
    get_tenant_context,
    require_workspace_owner_or_admin,
)
from ai_platform_api.services.product_catalog import (
    create_product,
    list_products,
    update_product,
)

router = APIRouter(prefix="/products", tags=["products"])


@router.get(
    "/",
    response_model=ApiResponse[list[ProductResponse]],
    responses={code: {"model": ApiErrorResponse} for code in (401, 403, 422)},
)
def list_workspace_products(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
    active_only: Annotated[
        bool, Query(description="Only return active product facts")
    ] = False,
) -> ApiResponse[list[ProductResponse]]:
    """List workspace product facts, including inactive products for management."""
    products = list_products(ctx, active_only=active_only)
    return ApiResponse(
        data=products, meta=ApiMeta(count=len(products), workspace_id=ctx.workspace_id)
    )


@router.post(
    "/",
    response_model=ApiResponse[ProductResponse],
    responses={code: {"model": ApiErrorResponse} for code in (401, 403, 409, 422)},
    status_code=status.HTTP_201_CREATED,
)
def create_workspace_product(
    payload: ProductCreate,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
    idempotency_key: Annotated[
        str,
        Header(alias="Idempotency-Key", min_length=1, max_length=128, pattern=r"^\S+$"),
    ],
) -> ApiResponse[ProductResponse]:
    """Create an informational product."""
    return ApiResponse(data=create_product(ctx, payload, idempotency_key))


@router.patch(
    "/{product_id}",
    response_model=ApiResponse[ProductResponse],
    responses={code: {"model": ApiErrorResponse} for code in (401, 403, 404, 422)},
)
def update_workspace_product(
    product_id: UUID,
    payload: ProductUpdate,
    ctx: Annotated[TenantContext, Depends(require_workspace_owner_or_admin)],
) -> ApiResponse[ProductResponse]:
    """Edit or deactivate a product without deleting it."""
    return ApiResponse(data=update_product(ctx, str(product_id), payload))
