"""Bookings router (Tier 1 — Tenant)."""

import hashlib
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, status
from pydantic import StringConstraints

from ai_platform_api.envelope import ApiMeta, ApiResponse
from ai_platform_api.errors import ConflictException, NotFoundException
from ai_platform_api.schemas.booking import (
    BookingCreate,
    BookingResponse,
)
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context

IdempotencyKey = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=128),
]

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
def list_bookings(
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


def _compute_booking_request_hash(payload: BookingCreate, date_str: str) -> str:
    canonical_payload = {
        "client_id": payload.client_id,
        "service_id": str(payload.service_id) if payload.service_id is not None else None,
        "title": payload.title,
        "date": date_str,
        "status": payload.status,
        "notes": payload.notes,
    }
    encoded = json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _idempotency_conflict_error(key: str | None) -> ConflictException:
    return ConflictException(
        code="idempotency_key_conflict",
        message=f"Idempotency-Key '{key or ''}' was already used with a different booking payload",
    )


def _find_existing_idempotent_booking(
    ctx: TenantContext, key: str
) -> dict[str, Any] | None:
    result = (
        ctx.db.table("bookings")
        .select(f"{BOOKING_SELECT_COLUMNS}, idempotency_request_hash")
        .eq("workspace_id", ctx.workspace_id)
        .eq("idempotency_key", key)
        .execute()
    )
    rows = result.data or []
    return rows[0] if rows else None


def _resolve_idempotent_replay(
    row: dict[str, Any], expected_hash: str, key: str
) -> ApiResponse[BookingResponse]:
    if row.get("idempotency_request_hash") != expected_hash:
        raise _idempotency_conflict_error(key)
    return ApiResponse(data=_row_to_booking_response(row))


def _create_service_backed_booking(
    ctx: TenantContext,
    payload: BookingCreate,
    date_str: str,
    *,
    idempotency_key: str | None,
    request_hash: str | None,
) -> ApiResponse[BookingResponse]:
    rpc_params: dict[str, Any] = {
        "p_workspace_id": ctx.workspace_id,
        "p_client_id": payload.client_id,
        "p_service_id": str(payload.service_id),
        "p_title": payload.title,
        "p_date": date_str,
        "p_status": payload.status,
        "p_notes": payload.notes,
    }
    if idempotency_key is not None and request_hash is not None:
        rpc_params["p_idempotency_key"] = idempotency_key
        rpc_params["p_request_hash"] = request_hash

    try:
        result = ctx.db.rpc("create_booking_from_service", rpc_params).execute()
    except Exception as exc:
        err_text = str(exc)
        if "idempotency_key_conflict" in err_text:
            raise _idempotency_conflict_error(idempotency_key) from exc
        if "service_not_found" in err_text or "P0002" in err_text:
            raise NotFoundException(
                code="service_not_found",
                message=f"Service {payload.service_id} not found",
            ) from exc
        if "service_unavailable" in err_text or "P0001" in err_text:
            raise ConflictException(
                code="service_unavailable",
                message="Cannot create a booking for a retired or inactive service",
            ) from exc
        raise

    created_row = result.data[0] if isinstance(result.data, list) else result.data
    return ApiResponse(data=_row_to_booking_response(created_row))


def _create_legacy_booking(
    ctx: TenantContext,
    payload: BookingCreate,
    date_str: str,
    *,
    idempotency_key: str | None,
    request_hash: str | None,
) -> ApiResponse[BookingResponse]:
    if idempotency_key is not None and request_hash is not None:
        existing = _find_existing_idempotent_booking(ctx, idempotency_key)
        if existing is not None:
            return _resolve_idempotent_replay(existing, request_hash, idempotency_key)

    record: dict[str, Any] = {
        "workspace_id": ctx.workspace_id,
        "client_id": payload.client_id,
        "title": payload.title,
        "date": date_str,
        "status": payload.status,
        "notes": payload.notes,
    }
    if idempotency_key is not None and request_hash is not None:
        record["idempotency_key"] = idempotency_key
        record["idempotency_request_hash"] = request_hash

    try:
        result = ctx.db.table("bookings").insert(record).execute()
    except Exception as exc:
        if idempotency_key is not None and request_hash is not None and (
            "23505" in str(exc) or "uq_bookings_workspace_idempotency_key" in str(exc)
        ):
            winner = _find_existing_idempotent_booking(ctx, idempotency_key)
            if winner is not None:
                return _resolve_idempotent_replay(winner, request_hash, idempotency_key)
        raise

    return ApiResponse(data=_row_to_booking_response(result.data[0]))


@router.post(
    "/",
    response_model=ApiResponse[BookingResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new booking",
)
def create_booking(
    payload: BookingCreate,
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
    idempotency_key: Annotated[IdempotencyKey | None, Header(alias="Idempotency-Key")] = None,
) -> ApiResponse[BookingResponse]:
    """Create a new booking in the tenant workspace, atomically freezing service snapshots."""
    date_str = (
        payload.date.isoformat()
        if hasattr(payload.date, "isoformat")
        else str(payload.date)
    )
    request_hash = (
        _compute_booking_request_hash(payload, date_str)
        if idempotency_key is not None
        else None
    )

    if payload.service_id is not None:
        return _create_service_backed_booking(
            ctx,
            payload,
            date_str,
            idempotency_key=idempotency_key,
            request_hash=request_hash,
        )

    return _create_legacy_booking(
        ctx,
        payload,
        date_str,
        idempotency_key=idempotency_key,
        request_hash=request_hash,
    )
