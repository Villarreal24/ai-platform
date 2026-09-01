"""Unit and integration tests for Tier 1 TenantContext dependency in ai_platform_api.security.dependencies."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException, status

from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser


@pytest.fixture
def mock_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        user_id="user-uuid-1",
        email="test@example.com",
        access_token="fake-jwt-token",
        app_metadata={},
    )


@pytest.mark.asyncio
async def test_get_tenant_context_existing_active_membership(
    mock_user: AuthenticatedUser,
):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-123",
                "role": "admin",
                "workspaces": {
                    "id": "ws-123",
                    "name": "Sonora Tech",
                    "plan": "starter",
                    "is_active": True,
                },
            }
        ]
    )

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch(
            "ai_platform_api.security.dependencies.get_user_client"
        ) as mock_user_client_factory,
    ):
        mock_user_client = MagicMock()
        mock_user_client_factory.return_value = mock_user_client

        ctx: TenantContext = await get_tenant_context(mock_user)

        assert ctx.workspace_id == "ws-123"
        assert ctx.workspace_name == "Sonora Tech"
        assert ctx.role == "admin"
        assert ctx.user.user_id == "user-uuid-1"
        assert ctx.db == mock_user_client
        mock_user_client_factory.assert_called_once_with("fake-jwt-token")


@pytest.mark.asyncio
async def test_get_tenant_context_inactive_workspace(mock_user: AuthenticatedUser):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-123",
                "role": "owner",
                "workspaces": {
                    "id": "ws-123",
                    "name": "Sonora Tech",
                    "plan": "starter",
                    "is_active": False,
                },
            }
        ]
    )

    with patch(
        "ai_platform_api.security.dependencies.get_admin_client",
        return_value=mock_admin,
    ):
        with pytest.raises(HTTPException) as exc_info:
            await get_tenant_context(mock_user)

        assert exc_info.value.status_code == status.HTTP_402_PAYMENT_REQUIRED


@pytest.mark.asyncio
async def test_get_tenant_context_auto_provisioning(mock_user: AuthenticatedUser):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.limit.return_value = mock_query
    # First select returns empty (no membership)
    mock_query.execute.side_effect = [
        MagicMock(data=[]),  # Lookup
        MagicMock(
            data=[{"id": "new-ws-uuid", "name": "test@example.com's workspace"}]
        ),  # Insert workspace
        MagicMock(data=[{"id": "member-uuid"}]),  # Insert member
    ]
    mock_query.insert.return_value = mock_query

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch(
            "ai_platform_api.security.dependencies.get_user_client"
        ) as mock_user_client_factory,
    ):
        mock_user_client = MagicMock()
        mock_user_client_factory.return_value = mock_user_client

        ctx: TenantContext = await get_tenant_context(mock_user)

        assert ctx.workspace_id == "new-ws-uuid"
        assert ctx.workspace_name == "test@example.com's workspace"
        assert ctx.role == "owner"
        assert ctx.user.user_id == "user-uuid-1"
        assert ctx.db == mock_user_client
