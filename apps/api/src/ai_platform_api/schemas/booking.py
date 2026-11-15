"""Booking domain schemas."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class BookingCreate(BaseModel):
    client_id: str = Field(description="Associated client UUID")
    service_id: UUID | None = Field(
        default=None,
        description="Optional catalog service UUID; captures immutable service snapshot on creation",
    )
    title: str | None = Field(
        default=None,
        description="Booking title or service name (auto-populated from service when omitted)",
    )
    date: datetime = Field(description="Scheduled date and time")
    status: str = Field(
        default="pending",
        description="Status (pending, confirmed, completed, cancelled)",
    )
    notes: str | None = Field(default=None, description="Optional booking notes")

    @model_validator(mode="after")
    def _require_service_or_title(self) -> BookingCreate:
        clean_title = self.title.strip() if self.title is not None else ""
        if self.service_id is None and not clean_title:
            raise ValueError("Either service_id or a non-empty title must be provided")
        if self.title is not None:
            self.title = clean_title or None
        return self


class BookingUpdate(BaseModel):
    title: str | None = Field(default=None, description="Updated booking title")
    date: datetime | None = Field(default=None, description="Updated date and time")
    status: str | None = Field(default=None, description="Updated status")
    notes: str | None = Field(default=None, description="Updated notes")


class BookingResponse(BaseModel):
    id: str = Field(description="Booking UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    client_id: str = Field(description="Associated client UUID")
    service_id: str | None = Field(
        default=None, description="Referenced catalog service UUID if linked"
    )
    title: str = Field(description="Booking title")
    service_name_snapshot: str | None = Field(
        default=None, description="Frozen service name agreed at booking time"
    )
    service_price_snapshot: float | None = Field(
        default=None, description="Frozen service price agreed at booking time"
    )
    service_currency_snapshot: str | None = Field(
        default=None, description="Frozen ISO currency agreed at booking time"
    )
    service_duration_minutes_snapshot: int | None = Field(
        default=None, description="Frozen duration in minutes agreed at booking time"
    )
    date: datetime | str = Field(description="Scheduled datetime")
    status: str = Field(description="Current status")
    notes: str | None = None
    created_at: datetime | str | None = None
    client_name: str | None = Field(
        default=None, description="Joined client name if populated"
    )
