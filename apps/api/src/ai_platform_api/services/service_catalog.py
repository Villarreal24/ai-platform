"""Domain service for per-business service catalog CRUD and soft-retirement."""

import logging
from datetime import UTC, datetime
from typing import Any, Protocol

from ai_platform_api.errors import ConflictException, NotFoundException
from ai_platform_api.schemas.service import (
    ServiceCreate,
    ServiceResponse,
    ServiceUpdate,
)

logger = logging.getLogger(__name__)


class CatalogTenantContext(Protocol):
    """Inward tenant/database interface required by catalog domain operations."""

    @property
    def workspace_id(self) -> str: ...

    @property
    def db(self) -> Any: ...

SERVICE_SELECT_COLUMNS = (
    "id, workspace_id, name, description, price, currency, "
    "duration_minutes, is_active, deleted_at, created_at, updated_at"
)


def row_to_service_response(row: dict[str, Any]) -> ServiceResponse:
    """Map a database service row into `ServiceResponse`."""
    raw_currency = row.get("currency")
    if isinstance(raw_currency, str) and raw_currency.strip():
        currency = raw_currency.strip().upper()
    else:
        logger.warning(
            "Service %s missing valid currency; falling back to MXN",
            row.get("id"),
        )
        currency = "MXN"

    return ServiceResponse(
        id=str(row["id"]),
        workspace_id=str(row["workspace_id"]),
        name=str(row["name"]),
        description=row.get("description"),
        price=float(row["price"]),
        currency=currency,
        duration_minutes=int(row["duration_minutes"]),
        is_active=bool(row.get("is_active", True)),
        deleted_at=row.get("deleted_at"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _get_workspace_default_currency(ctx: CatalogTenantContext) -> str:
    res = (
        ctx.db.table("workspaces")
        .select("currency")
        .eq("id", ctx.workspace_id)
        .limit(1)
        .execute()
    )
    if res.data and len(res.data) > 0:
        currency = res.data[0].get("currency")
        if isinstance(currency, str) and len(currency.strip()) == 3:
            return currency.strip().upper()
    logger.warning(
        "Workspace %s missing valid default currency; falling back to MXN",
        ctx.workspace_id,
    )
    return "MXN"


def _get_service_row_in_workspace(
    ctx: CatalogTenantContext,
    service_id: str,
) -> dict[str, Any]:
    res = (
        ctx.db.table("services")
        .select(SERVICE_SELECT_COLUMNS)
        .eq("id", service_id)
        .eq("workspace_id", ctx.workspace_id)
        .limit(1)
        .execute()
    )
    if not res.data or len(res.data) == 0:
        raise NotFoundException(
            code="service_not_found",
            message=f"Service {service_id} not found",
        )
    return res.data[0]


def _is_unique_name_conflict(exc: Exception) -> bool:
    text = str(exc).lower()
    return "23505" in text or "duplicate key" in text or "idx_services_workspace_active_name" in text


def list_services(
    ctx: CatalogTenantContext,
    *,
    include_retired: bool = False,
) -> list[ServiceResponse]:
    """List services for the authenticated tenant workspace."""
    query = (
        ctx.db.table("services")
        .select(SERVICE_SELECT_COLUMNS)
        .eq("workspace_id", ctx.workspace_id)
    )
    if not include_retired:
        query = query.is_("deleted_at", "null")
    res = query.order("name").execute()
    return [row_to_service_response(row) for row in (res.data or [])]


def create_service(ctx: CatalogTenantContext, payload: ServiceCreate) -> ServiceResponse:
    """Create a catalog service owned by the active workspace."""
    currency = payload.currency or _get_workspace_default_currency(ctx)
    record = {
        "workspace_id": ctx.workspace_id,
        "name": payload.name,
        "description": payload.description,
        "price": payload.price,
        "currency": currency,
        "duration_minutes": payload.duration_minutes,
        "is_active": payload.is_active,
    }
    try:
        res = ctx.db.table("services").insert(record).execute()
    except Exception as exc:
        if _is_unique_name_conflict(exc):
            raise ConflictException(
                code="service_name_conflict",
                message=f"An active service named '{payload.name}' already exists",
            ) from exc
        raise

    return row_to_service_response(res.data[0])


def update_service(
    ctx: CatalogTenantContext,
    service_id: str,
    payload: ServiceUpdate,
) -> ServiceResponse:
    """Update a non-retired catalog service in the active workspace."""
    existing = _get_service_row_in_workspace(ctx, service_id)
    if existing.get("deleted_at") is not None:
        raise ConflictException(
            code="service_retired",
            message="Cannot edit a retired service; reactivate it first",
        )

    updates: dict[str, Any] = payload.model_dump(exclude_unset=True)
    try:
        res = (
            ctx.db.table("services")
            .update(updates)
            .eq("id", service_id)
            .eq("workspace_id", ctx.workspace_id)
            .is_("deleted_at", "null")
            .execute()
        )
    except Exception as exc:
        if _is_unique_name_conflict(exc):
            raise ConflictException(
                code="service_name_conflict",
                message="Another non-retired service with this name already exists",
            ) from exc
        raise

    if not res.data:
        raise ConflictException(
            code="service_retired",
            message="Cannot edit a retired service; reactivate it first",
        )
    return row_to_service_response(res.data[0])


def retire_service(ctx: CatalogTenantContext, service_id: str) -> ServiceResponse:
    """Soft-retire a service by setting is_active=false and deleted_at timestamp."""
    existing = _get_service_row_in_workspace(ctx, service_id)
    if existing.get("deleted_at") is not None and not existing.get("is_active", False):
        return row_to_service_response(existing)

    now_iso = datetime.now(UTC).isoformat()
    res = (
        ctx.db.table("services")
        .update({"is_active": False, "deleted_at": now_iso})
        .eq("id", service_id)
        .eq("workspace_id", ctx.workspace_id)
        .is_("deleted_at", "null")
        .execute()
    )
    if not res.data:
        # Another request retired the row concurrently; return persisted original deleted_at.
        return row_to_service_response(_get_service_row_in_workspace(ctx, service_id))
    return row_to_service_response(res.data[0])


def reactivate_service(ctx: CatalogTenantContext, service_id: str) -> ServiceResponse:
    """Restore a soft-retired service by clearing deleted_at and setting is_active=true."""
    existing = _get_service_row_in_workspace(ctx, service_id)
    if existing.get("deleted_at") is None and existing.get("is_active", False):
        return row_to_service_response(existing)

    try:
        res = (
            ctx.db.table("services")
            .update({"is_active": True, "deleted_at": None})
            .eq("id", service_id)
            .eq("workspace_id", ctx.workspace_id)
            .execute()
        )
    except Exception as exc:
        if _is_unique_name_conflict(exc):
            raise ConflictException(
                code="service_name_conflict",
                message="Another non-retired service with this name already exists",
            ) from exc
        raise

    if not res.data:
        raise NotFoundException(
            code="service_not_found",
            message=f"Service {service_id} not found",
        )
    return row_to_service_response(res.data[0])
