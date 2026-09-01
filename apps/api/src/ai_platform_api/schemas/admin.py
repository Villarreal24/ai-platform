"""Admin platform analytics schemas."""

from pydantic import BaseModel, Field


class PlatformAnalytics(BaseModel):
    total_workspaces: int = Field(default=0, description="Total workspaces registered")
    total_bookings: int = Field(
        default=0, description="Total platform bookings across all tenants"
    )
    total_clients: int = Field(
        default=0, description="Total platform clients across all tenants"
    )
    total_ai_interactions: int = Field(
        default=0, description="Total AI interactions consumed"
    )
