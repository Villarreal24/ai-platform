"""Workspace schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class WorkspaceResponse(BaseModel):
    id: str = Field(description="Workspace unique identifier")
    name: str = Field(description="Workspace human-readable name")
    plan: str = Field(default="starter", description="Subscription plan (starter/pro)")
    role: str = Field(default="owner", description="Current user role in the workspace")
    is_active: bool = Field(default=True, description="Active subscription flag")
    ai_interactions_used: int = Field(
        default=0, description="Count of AI interactions consumed"
    )
    ai_interactions_limit: int = Field(
        default=400, description="Monthly AI interactions limit"
    )
    created_at: datetime | str | None = None
