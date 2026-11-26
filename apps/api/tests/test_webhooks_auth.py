"""Unit tests for Tier 2 Webhook HMAC authentication in ai_platform_api.security.webhooks."""

import pytest
from fastapi import status

from ai_platform_api.config import settings
from ai_platform_api.errors import AppException, UnauthorizedException
from ai_platform_api.security.webhooks import verify_webhook_secret


def test_verify_webhook_secret_success() -> None:
    verify_webhook_secret(x_webhook_secret=settings.webhook_secret)


def test_verify_webhook_secret_invalid() -> None:
    with pytest.raises(UnauthorizedException) as exc_info:
        verify_webhook_secret(x_webhook_secret="invalid-secret")

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "invalid_webhook_secret"
    assert "invalid" in exc_info.value.message.lower()


def test_verify_webhook_secret_empty() -> None:
    with pytest.raises(UnauthorizedException) as exc_info:
        verify_webhook_secret(x_webhook_secret="")

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "missing_webhook_secret"


def test_verify_webhook_secret_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "webhook_secret", "")
    with pytest.raises(AppException) as exc_info:
        verify_webhook_secret(x_webhook_secret="any-secret")

    assert exc_info.value.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert exc_info.value.code == "webhook_secret_not_configured"
    assert "not configured" in exc_info.value.message.lower()
