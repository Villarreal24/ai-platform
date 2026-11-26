"""Webhooks router (Tier 2 — System / HMAC)."""

import hashlib
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, status

from ai_platform_api.clients.supabase import get_admin_client
from ai_platform_api.envelope import ApiResponse
from ai_platform_api.errors import AppException, ConflictException
from ai_platform_api.schemas.webhook import N8NWebhookPayload, WebhookAcceptedResponse
from ai_platform_api.security.webhooks import verify_webhook_secret

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


def _compute_webhook_hash(payload: N8NWebhookPayload) -> str:
    canonical = json.dumps(
        {
            "tenant_id": str(payload.tenant_id),
            "source": payload.source,
            "event": payload.event,
            "payload": payload.payload,
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _is_unique_violation(exc: Exception) -> bool:
    code = getattr(exc, "code", None)
    return str(code) == "23505" or "23505" in str(exc) or "uq_ai_events_workspace_idempotency_key" in str(exc)


def _lookup_idempotent_replay(
    admin_db: Any,
    workspace_id: str,
    idempotency_key: str,
    request_hash: str,
) -> bool:
    existing_res = (
        admin_db.table("ai_events")
        .select("id, metadata")
        .eq("workspace_id", workspace_id)
        .eq("idempotency_key", idempotency_key)
        .limit(1)
        .execute()
    )
    if not existing_res.data:
        return False

    row = existing_res.data[0]
    existing_meta = row.get("metadata") if isinstance(row, dict) else None
    if (
        not isinstance(existing_meta, dict)
        or existing_meta.get("idempotency_request_hash") != request_hash
    ):
        raise ConflictException(
            code="idempotency_key_conflict",
            message="Idempotency-Key was already used with a different webhook payload",
        )
    return True


@router.post(
    "/n8n",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ApiResponse[WebhookAcceptedResponse],
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ApiResponse[None],
            "description": "Missing or invalid X-Webhook-Secret header",
        },
        status.HTTP_409_CONFLICT: {
            "model": ApiResponse[None],
            "description": "Idempotency-Key reused with a different webhook payload",
        },
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ApiResponse[None],
            "description": "Invalid webhook request payload or Idempotency-Key header",
        },
        status.HTTP_500_INTERNAL_SERVER_ERROR: {
            "model": ApiResponse[None],
            "description": "Webhook secret not configured on server",
        },
    },
    summary="Receive external n8n automation event",
    dependencies=[Depends(verify_webhook_secret)],
)
def receive_n8n_event(
    payload: N8NWebhookPayload,
    idempotency_key: Annotated[
        str | None,
        Header(
            alias="Idempotency-Key",
            max_length=256,
            description=(
                "Optional tenant-scoped idempotency key to prevent duplicate event ingestion "
                "on retries (1 to 128 characters after trimming)"
            ),
        ),
    ] = None,
) -> ApiResponse[WebhookAcceptedResponse]:
    """Ingest webhook event from n8n into ai_events using service role (bypasses RLS).

    Tier 2 shared n8n integration routes multi-tenant events using the trusted system
    X-Webhook-Secret credential verified by `verify_webhook_secret`, so tenant_id is
    supplied by the internal automation pipeline rather than a per-tenant JWT.
    """
    admin_db = get_admin_client()
    workspace_id = str(payload.tenant_id)
    cleaned_key: str | None = None
    if idempotency_key is not None:
        cleaned_key = idempotency_key.strip()
        if not cleaned_key or len(cleaned_key) > 128:
            raise AppException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                code="invalid_idempotency_key",
                message="Idempotency-Key header must be 1 to 128 non-whitespace characters",
            )
    request_hash = _compute_webhook_hash(payload) if cleaned_key else None

    if (
        cleaned_key
        and request_hash
        and _lookup_idempotent_replay(admin_db, workspace_id, cleaned_key, request_hash)
    ):
        return ApiResponse(ok=True, data=WebhookAcceptedResponse(accepted=True))

    metadata: dict[str, object] = {
        "source": payload.source,
        "event": payload.event,
        "raw": payload.payload,
    }
    row: dict[str, object] = {
        "workspace_id": workspace_id,
        "type": "webhook.received",
        "message": f"[{payload.source}] {payload.event}",
        "metadata": metadata,
    }
    if cleaned_key and request_hash:
        metadata["idempotency_request_hash"] = request_hash
        row["idempotency_key"] = cleaned_key

    try:
        admin_db.table("ai_events").insert(row).execute()
    except Exception as exc:
        if (
            cleaned_key
            and request_hash
            and _is_unique_violation(exc)
            and _lookup_idempotent_replay(admin_db, workspace_id, cleaned_key, request_hash)
        ):
            return ApiResponse(ok=True, data=WebhookAcceptedResponse(accepted=True))
        raise

    return ApiResponse(ok=True, data=WebhookAcceptedResponse(accepted=True))
