"""Payment domain schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class PaymentResponse(BaseModel):
    id: str = Field(description="Payment record UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    booking_id: str | None = Field(default=None, description="Linked booking UUID")
    amount: float = Field(description="Transaction amount")
    status: str = Field(description="Payment status (completed, pending, failed, refunded)")
    currency: str = Field(default="MXN", description="Currency code (e.g. MXN, USD)")
    method: str | None = Field(default="Card", description="Payment method (Card, Transfer, etc.)")
    client_name: str | None = Field(default=None, description="Joined client name if available")
    created_at: datetime | str | None = None
