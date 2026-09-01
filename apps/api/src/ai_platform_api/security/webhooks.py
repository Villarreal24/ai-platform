"""Tier 2 — Webhook / System Authentication (HMAC secret).

Used by external workflow engines (e.g. n8n). No user context is present;
requests target specific tenant workspaces via workspace ID in payload.
"""

import hmac

from fastapi import Header, HTTPException, status

from ai_platform_api.config import settings


async def verify_webhook_secret(
    x_webhook_secret: str = Header(..., alias="X-Webhook-Secret"),
) -> None:
    """Validate webhook HMAC secret via constant-time comparison.

    Prevents timing attacks when comparing shared webhook secrets.
    """
    if not settings.webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Webhook secret not configured on server",
        )

    if not x_webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-Webhook-Secret header",
        )

    if not hmac.compare_digest(
        x_webhook_secret.encode("utf-8"),
        settings.webhook_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook secret",
        )
