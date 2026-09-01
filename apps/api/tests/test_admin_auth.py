"""Unit tests for Tier 3 AdminContext dependency in ai_platform_api.security.admin."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException, status

from ai_platform_api.security.admin import AdminContext, get_admin_context
from ai_platform_api.security.jwt import AuthenticatedUser


@pytest.mark.asyncio
async def test_get_admin_context_success():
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
        ctx: AdminContext = await get_admin_context(user)

        assert ctx.user.user_id == "admin-123"
        assert ctx.db == mock_admin_client


@pytest.mark.asyncio
async def test_get_admin_context_forbidden_regular_user():
    user = AuthenticatedUser(
        user_id="regular-123",
        email="user@aiplatform.com",
        access_token="user-token",
        app_metadata={},
    )

    with pytest.raises(HTTPException) as exc_info:
        await get_admin_context(user)

    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.asyncio
async def test_get_admin_context_rejects_user_metadata_spoof():
    user = AuthenticatedUser(
        user_id="attacker-123",
        email="attacker@aiplatform.com",
        access_token="attacker-token",
        app_metadata={},  # app_metadata is empty
        user_metadata={
            "platform_role": "platform_admin"
        },  # attacker tried to set in user_metadata
    )

    with pytest.raises(HTTPException) as exc_info:
        await get_admin_context(user)

    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
