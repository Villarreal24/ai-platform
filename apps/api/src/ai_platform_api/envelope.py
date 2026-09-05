"""Standard structured response envelopes for ai-platform API (Pillar 3)."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ErrorPayload(BaseModel):
    """Machine-readable error payload matching the frontend contract."""

    code: str = Field(description="Stable error code for programmatic client switching")
    message: str = Field(description="Human-readable error description")
    details: Any = Field(
        default=None, description="Optional diagnostic details or validation errors"
    )


class ApiMeta(BaseModel):
    """Optional metadata envelope for list and paginated responses."""

    model_config = ConfigDict(extra="allow")

    count: int | None = None
    workspace_id: str | None = None


class ApiResponse[T](BaseModel):
    """Uniform structured envelope returned by all endpoints."""

    ok: bool = True
    data: T | None = None
    error: ErrorPayload | None = None
    meta: ApiMeta | None = None


class ApiErrorResponse(BaseModel):
    """Uniform error response for OpenAPI schema documentation."""

    ok: bool = False
    data: None = None
    error: ErrorPayload
    meta: ApiMeta | None = None
