"""Application configuration and settings using Pydantic Settings."""

from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase credentials
    supabase_url: str = "http://localhost:54321"
    supabase_publishable_key: str = "placeholder-anon-key"
    supabase_service_role_key: str = "placeholder-service-role-key"
    supabase_jwt_secret: str = "super-secret-jwt-token-with-at-least-32-bytes-long"

    # Application settings
    app_env: Literal["development", "production", "test"] = "development"
    allowed_origins: list[str] = ["http://localhost:3000"]

    # Webhooks (Tier 2)
    webhook_secret: str = "webhook-secret-key"

    # Feature flags
    allow_auto_provisioning: bool = False


settings = Settings()
