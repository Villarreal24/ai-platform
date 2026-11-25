"""Tier 2 — Webhook / System Authentication (HMAC secret).

Used by external workflow engines (e.g. n8n). No user context is present;
requests target specific tenant workspaces via workspace ID in payload.
"""

import hmac
from typing import Annotated

from fastapi import Header, status

from ai_platform_api.config import settings
from ai_platform_api.errors import AppException, UnauthorizedException


def verify_webhook_secret(
    x_webhook_secret: Annotated[str | None, Header(alias="X-Webhook-Secret")] = None,
) -> None:
    """Validate webhook shared secret via constant-time comparison.

    Prevents timing attacks when comparing shared webhook secrets.
    """
    if not settings.webhook_secret:
        raise AppException(
            code="webhook_secret_not_configured",
            message="Webhook secret not configured on server",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    if not x_webhook_secret:
        raise UnauthorizedException(
            code="missing_webhook_secret",
            message="Missing X-Webhook-Secret header",
        )

    if not hmac.compare_digest(
        x_webhook_secret.encode("utf-8"),
        settings.webhook_secret.encode("utf-8"),
    ):
        raise UnauthorizedException(
            code="invalid_webhook_secret",
            message="Invalid webhook secret",
        )
