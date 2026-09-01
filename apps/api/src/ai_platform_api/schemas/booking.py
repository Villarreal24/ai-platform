"""Booking domain schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class BookingCreate(BaseModel):
    client_id: str = Field(description="Associated client UUID")
    title: str = Field(description="Booking title or service name")
    date: datetime = Field(description="Scheduled date and time")
    status: str = Field(
        default="pending",
        description="Status (pending, confirmed, completed, cancelled)",
    )
    notes: str | None = Field(default=None, description="Optional booking notes")


class BookingUpdate(BaseModel):
    title: str | None = Field(default=None, description="Updated booking title")
    date: datetime | None = Field(default=None, description="Updated date and time")
    status: str | None = Field(default=None, description="Updated status")
    notes: str | None = Field(default=None, description="Updated notes")


class BookingResponse(BaseModel):
    id: str = Field(description="Booking UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    client_id: str = Field(description="Associated client UUID")
    title: str = Field(description="Booking title")
    date: datetime | str = Field(description="Scheduled datetime")
    status: str = Field(description="Current status")
    notes: str | None = None
    created_at: datetime | str | None = None
    client_name: str | None = Field(
        default=None, description="Joined client name if populated"
    )
