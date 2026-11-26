"""Webhook payload schemas."""

import json
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

_MAX_PAYLOAD_DEPTH = 8
_MAX_PAYLOAD_NODES = 1_000
_MAX_PAYLOAD_BYTES = 65_536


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
        description="Raw event payload (bounded in depth and serialized size)",
    )

    @field_validator("payload")
    @classmethod
    def validate_payload_bounds(cls, value: dict[str, Any]) -> dict[str, Any]:
        """Bound nesting depth, node count, and serialized byte size to prevent CPU/memory exhaustion."""
        stack: list[tuple[object, int]] = [(value, 1)]
        seen_nodes = 0
        while stack:
            current, depth = stack.pop()
            if depth > _MAX_PAYLOAD_DEPTH:
                raise ValueError(f"payload nesting exceeds maximum depth of {_MAX_PAYLOAD_DEPTH}")
            seen_nodes += 1
            if seen_nodes > _MAX_PAYLOAD_NODES:
                raise ValueError(f"payload exceeds maximum of {_MAX_PAYLOAD_NODES} JSON nodes")

            if isinstance(current, dict):
                for child in current.values():
                    stack.append((child, depth + 1))
            elif isinstance(current, list):
                for item in current:
                    stack.append((item, depth + 1))

        encoded_size = len(
            json.dumps(value, separators=(",", ":"), default=str).encode("utf-8")
        )
        if encoded_size > _MAX_PAYLOAD_BYTES:
            raise ValueError(f"payload exceeds maximum serialized size of {_MAX_PAYLOAD_BYTES} bytes")
        return value


class WebhookAcceptedResponse(BaseModel):
    accepted: bool = Field(
        default=True,
        description="Whether the webhook event was accepted for processing",
        examples=[True],
    )
