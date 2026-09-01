"""AI Event domain schemas."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class AIEventCreate(BaseModel):
    type: str = Field(description="Event type (e.g. chat.message, booking.suggested)")
    message: str = Field(description="Summary message or content")
    metadata: dict[str, Any] = Field(
        default_factory=dict, description="Arbitrary event metadata payload"
    )


class AIEventResponse(BaseModel):
    id: str = Field(description="AI event UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    type: str = Field(description="Event type")
    message: str = Field(description="Summary message")
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | str | None = None
