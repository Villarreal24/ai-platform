"""Webhooks router (Tier 2 — System / HMAC)."""

from fastapi import APIRouter, Depends, status

from ai_platform_api.clients.supabase import get_admin_client
from ai_platform_api.envelope import ApiResponse
from ai_platform_api.schemas.webhook import N8NWebhookPayload, WebhookAcceptedResponse
from ai_platform_api.security.webhooks import verify_webhook_secret

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


@router.post(
    "/n8n",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ApiResponse[WebhookAcceptedResponse],
    summary="Receive external n8n automation event",
    dependencies=[Depends(verify_webhook_secret)],
)
def receive_n8n_event(
    payload: N8NWebhookPayload,
) -> ApiResponse[WebhookAcceptedResponse]:
    """Ingest webhook event from n8n into ai_events using service role (bypasses RLS)."""
    admin_db = get_admin_client()

    admin_db.table("ai_events").insert(
        {
            "workspace_id": str(payload.tenant_id),
            "type": "webhook.received",
            "message": f"[{payload.source}] {payload.event}",
            "metadata": {
                "source": payload.source,
                "event": payload.event,
                "raw": payload.payload,
            },
        }
    ).execute()

    return ApiResponse(ok=True, data=WebhookAcceptedResponse(accepted=True))
