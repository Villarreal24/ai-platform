"""Client domain schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class ClientCreate(BaseModel):
    name: str = Field(description="Client full name")
    email: str | None = Field(default=None, description="Client email address")
    phone: str | None = Field(default=None, description="Client phone number")


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, description="Updated client name")
    email: str | None = Field(default=None, description="Updated client email")
    phone: str | None = Field(default=None, description="Updated client phone")


class ClientResponse(BaseModel):
    id: str = Field(description="Client UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    name: str = Field(description="Client name")
    email: str | None = None
    phone: str | None = None
    created_at: datetime | str | None = None
