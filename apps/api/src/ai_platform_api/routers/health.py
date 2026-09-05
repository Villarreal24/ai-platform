"""Health check router (Tier 0 — Public)."""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ai_platform_api.envelope import ApiResponse

router = APIRouter(prefix="/health", tags=["health"])


class HealthData(BaseModel):
    status: str = Field(default="ok", description="Service health status")
    version: str = Field(default="0.1.0", description="API version")


@router.get(
    "/",
    response_model=ApiResponse[HealthData],
    summary="Health check endpoint",
)
async def health_check() -> ApiResponse[HealthData]:
    """Check API operational health."""
    return ApiResponse(data=HealthData())
