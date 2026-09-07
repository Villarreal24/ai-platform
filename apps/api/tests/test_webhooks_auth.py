"""Unit tests for Tier 2 Webhook HMAC authentication in ai_platform_api.security.webhooks."""

import pytest
from fastapi import HTTPException, status

from ai_platform_api.config import settings
from ai_platform_api.security.webhooks import verify_webhook_secret


@pytest.mark.asyncio
async def test_verify_webhook_secret_success():
    # Should not raise exception
    await verify_webhook_secret(x_webhook_secret=settings.webhook_secret)


@pytest.mark.asyncio
async def test_verify_webhook_secret_invalid():
    with pytest.raises(HTTPException) as exc_info:
        await verify_webhook_secret(x_webhook_secret="invalid-secret")

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert "invalid" in str(exc_info.value.detail).lower()


@pytest.mark.asyncio
async def test_verify_webhook_secret_empty():
    with pytest.raises(HTTPException) as exc_info:
        await verify_webhook_secret(x_webhook_secret="")

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.asyncio
async def test_verify_webhook_secret_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "webhook_secret", "")
    with pytest.raises(HTTPException) as exc_info:
        await verify_webhook_secret(x_webhook_secret="any-secret")

    assert exc_info.value.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert "not configured" in str(exc_info.value.detail).lower()
