"""Tenant-scoped informational product catalog."""

from postgrest.exceptions import APIError

from ai_platform_api.errors import ConflictException, ForbiddenException, NotFoundException
from ai_platform_api.schemas.product import (
    ProductCreate,
    ProductResponse,
    ProductUpdate,
)
from ai_platform_api.services.service_catalog import CatalogTenantContext

PRODUCT_COLUMNS = "id, workspace_id, name, description, price, currency, is_active, created_at, updated_at"


def list_products(
    ctx: CatalogTenantContext, *, active_only: bool
) -> list[ProductResponse]:
    """List products owned by the workspace, optionally excluding inactive facts."""
    query = (
        ctx.db.table("products")
        .select(PRODUCT_COLUMNS)
        .eq("workspace_id", ctx.workspace_id)
    )
    if active_only:
        query = query.eq("is_active", True)
    result = query.order("name").execute()
    return [ProductResponse.model_validate(row) for row in (result.data or [])]


def create_product(
    ctx: CatalogTenantContext, payload: ProductCreate, idempotency_key: str
) -> ProductResponse:
    """Create a product in the active workspace."""
    try:
        result = ctx.db.rpc(
            "create_product_idempotent",
            {
                "p_workspace_id": ctx.workspace_id,
                "p_key": idempotency_key,
                "p_payload": payload.model_dump(),
            },
        ).execute()
    except APIError as exc:
        if exc.code == "42501" and exc.message == "insufficient_workspace_role":
            raise ForbiddenException(
                code="insufficient_workspace_role",
                message="Only workspace owner or admin can perform this operation",
            ) from exc
        if exc.code == "P0001" and exc.message == "product_idempotency_conflict":
            raise ConflictException(
                code="idempotency_key_conflict",
                message="Idempotency key was already used with a different product.",
            ) from exc
        raise
    return ProductResponse.model_validate(result.data)


def update_product(
    ctx: CatalogTenantContext, product_id: str, payload: ProductUpdate
) -> ProductResponse:
    """Update a product without deleting its identity or references."""
    result = (
        ctx.db.table("products")
        .update(payload.model_dump(exclude_unset=True))
        .eq("workspace_id", ctx.workspace_id)
        .eq("id", product_id)
        .execute()
    )
    if not result.data:
        raise NotFoundException(code="product_not_found", message="Product not found")
    return ProductResponse.model_validate(result.data[0])
