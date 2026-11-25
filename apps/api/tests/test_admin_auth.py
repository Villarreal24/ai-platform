"""Unit tests for Tier 3 AdminContext dependency in ai_platform_api.security.admin."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import status

from ai_platform_api.errors import ForbiddenException
from ai_platform_api.security.admin import AdminContext, get_admin_context
from ai_platform_api.security.jwt import AuthenticatedUser


def test_get_admin_context_success() -> None:
    user = AuthenticatedUser(
        user_id="admin-123",
        email="admin@aiplatform.com",
        access_token="admin-token",
        app_metadata={"platform_role": "platform_admin"},
    )
    mock_admin_client = MagicMock()

    with patch(
        "ai_platform_api.security.admin.get_admin_client",
        return_value=mock_admin_client,
    ):
        ctx: AdminContext = get_admin_context(user)

        assert ctx.user.user_id == "admin-123"
        assert ctx.db == mock_admin_client


def test_get_admin_context_forbidden_regular_user() -> None:
    user = AuthenticatedUser(
        user_id="regular-123",
        email="user@aiplatform.com",
        access_token="user-token",
        app_metadata={},
    )

    with pytest.raises(ForbiddenException) as exc_info:
        get_admin_context(user)

    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
    assert exc_info.value.code == "platform_admin_required"


def test_get_admin_context_rejects_user_metadata_spoof() -> None:
    user = AuthenticatedUser(
        user_id="attacker-123",
        email="attacker@aiplatform.com",
        access_token="attacker-token",
        app_metadata={},
        user_metadata={"platform_role": "platform_admin"},
    )

    with pytest.raises(ForbiddenException) as exc_info:
        get_admin_context(user)

    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
    assert exc_info.value.code == "platform_admin_required"
