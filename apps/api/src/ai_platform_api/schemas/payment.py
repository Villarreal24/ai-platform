"""Payment domain schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class PaymentResponse(BaseModel):
    id: str = Field(description="Payment record UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    booking_id: str | None = Field(default=None, description="Linked booking UUID")
    amount: float = Field(description="Transaction amount in MXN")
    status: str = Field(description="Payment status (completed, pending, failed)")
    created_at: datetime | str | None = None
