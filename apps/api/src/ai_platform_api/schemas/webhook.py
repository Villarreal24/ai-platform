"""Webhook payload schemas."""

from typing import Any

from pydantic import BaseModel, Field


class N8NWebhookPayload(BaseModel):
    tenant_id: str = Field(description="Target workspace UUID")
    source: str = Field(
        default="n8n", description="Source of the event (e.g. n8n, whatsapp)"
    )
    event: str = Field(description="Event name or action type")
    payload: dict[str, Any] = Field(
        default_factory=dict, description="Raw event payload"
    )
