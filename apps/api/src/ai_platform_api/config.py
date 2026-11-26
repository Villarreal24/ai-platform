"""Application configuration and settings using Pydantic Settings."""

import ipaddress
from typing import Literal, Self
from urllib.parse import urlparse

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PLACEHOLDER_PUBLISHABLE_KEY = "placeholder-anon-key"
_PLACEHOLDER_SERVICE_ROLE_KEY = "placeholder-service-role-key"
_PLACEHOLDER_JWT_SECRET = "super-secret-jwt-token-with-at-least-32-bytes-long"
_PLACEHOLDER_WEBHOOK_SECRET = "webhook-secret-key"


def _is_local_or_unspecified_host(hostname: str) -> bool:
    normalized = hostname.strip().lower().rstrip(".")
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(normalized)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_unspecified


def _validate_production_origin(raw_origin: str) -> str:
    origin = raw_origin.strip()
    if not origin or origin == "*" or origin.lower() == "null" or "*" in origin:
        raise ValueError(f"Invalid production CORS origin: {raw_origin!r}")

    try:
        parsed = urlparse(origin)
        port = parsed.port
    except ValueError as exc:
        raise ValueError(f"Invalid production CORS origin: {raw_origin!r}") from exc

    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or (port is not None and port < 1)
        or _is_local_or_unspecified_host(parsed.hostname)
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path
        or parsed.params
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError(
            "ALLOWED_ORIGINS entries in production must be exact non-loopback https origins without paths"
        )
    return origin


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase credentials
    supabase_url: str = "http://localhost:54321"
    supabase_publishable_key: str = _PLACEHOLDER_PUBLISHABLE_KEY
    supabase_service_role_key: str = _PLACEHOLDER_SERVICE_ROLE_KEY
    supabase_jwt_secret: str = _PLACEHOLDER_JWT_SECRET

    # Application settings
    app_env: Literal["development", "production", "test"] = "development"
    allowed_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Webhooks (Tier 2)
    webhook_secret: str = _PLACEHOLDER_WEBHOOK_SECRET

    # Feature flags
    allow_auto_provisioning: bool = False

    @model_validator(mode="after")
    def validate_production_security(self) -> Self:
        """Fail fast when production boots with placeholder secrets, loopback URLs, or unsafe CORS."""
        if self.app_env != "production":
            return self

        try:
            parsed_url = urlparse(self.supabase_url.strip())
            supabase_port = parsed_url.port
        except ValueError as exc:
            raise ValueError("SUPABASE_URL must be a non-loopback https URL in production") from exc

        if (
            parsed_url.scheme != "https"
            or not parsed_url.hostname
            or (supabase_port is not None and supabase_port < 1)
            or _is_local_or_unspecified_host(parsed_url.hostname)
        ):
            raise ValueError("SUPABASE_URL must be a non-loopback https URL in production")

        publishable_key = self.supabase_publishable_key.strip()
        if not publishable_key or publishable_key == _PLACEHOLDER_PUBLISHABLE_KEY:
            raise ValueError("SUPABASE_PUBLISHABLE_KEY must be set to a real key in production")

        service_role_key = self.supabase_service_role_key.strip()
        if not service_role_key or service_role_key == _PLACEHOLDER_SERVICE_ROLE_KEY:
            raise ValueError("SUPABASE_SERVICE_ROLE_KEY must be set to a real key in production")

        jwt_secret = self.supabase_jwt_secret.strip()
        if not jwt_secret or jwt_secret == _PLACEHOLDER_JWT_SECRET or len(jwt_secret) < 32:
            raise ValueError("SUPABASE_JWT_SECRET must be a real secret (>= 32 chars) in production")

        webhook_secret = self.webhook_secret.strip()
        if not webhook_secret or webhook_secret == _PLACEHOLDER_WEBHOOK_SECRET or len(webhook_secret) < 16:
            raise ValueError("WEBHOOK_SECRET must be a real secret (>= 16 chars) in production")

        if not self.allowed_origins:
            raise ValueError("ALLOWED_ORIGINS must list at least one explicit https origin in production")

        self.allowed_origins = [_validate_production_origin(origin) for origin in self.allowed_origins]
        return self

    def get_cors_origins(self) -> list[str]:
        """Return explicit non-wildcard CORS origins safe for allow_credentials=True."""
        return [
            origin.strip()
            for origin in self.allowed_origins
            if origin.strip() and origin.strip() != "*" and origin.strip().lower() != "null"
        ]


settings = Settings()
