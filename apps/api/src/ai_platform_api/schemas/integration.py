"""Integration domain schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class IntegrationResponse(BaseModel):
    id: str = Field(description="Integration record UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    type: str = Field(
        description="Integration type (e.g. whatsapp, google_calendar, n8n)"
    )
    status: str = Field(
        description="Integration status (active, disconnected, pending)"
    )
    created_at: datetime | str | None = None
