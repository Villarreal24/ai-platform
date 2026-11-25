"""Webhook payload schemas."""

from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class N8NWebhookPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tenant_id: UUID = Field(
        description="Target workspace UUID",
        examples=["00000000-0000-0000-0000-000000000001"],
    )
    source: str = Field(
        default="n8n",
        min_length=1,
        max_length=64,
        description="Source of the event (e.g. n8n, whatsapp)",
        examples=["n8n"],
    )
    event: str = Field(
        min_length=1,
        max_length=128,
        description="Event name or action type",
        examples=["booking.synced"],
    )
    payload: dict[str, Any] = Field(
        default_factory=dict,
        description="Raw event payload",
    )


class WebhookAcceptedResponse(BaseModel):
    accepted: bool = Field(
        default=True,
        description="Whether the webhook event was accepted for processing",
        examples=[True],
    )
