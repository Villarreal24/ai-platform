"""Unit and integration tests for Tier 1 TenantContext resolution and FF switch."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException, status

from ai_platform_api.errors import AppException, ForbiddenException
from ai_platform_api.security.dependencies import (
    TenantContext,
    get_tenant_context,
    require_workspace_owner_or_admin,
)
from ai_platform_api.security.jwt import AuthenticatedUser


@pytest.fixture
def mock_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        user_id="user-uuid-1",
        email="owner@barberia.mx",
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
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-123",
                "role": "admin",
                "workspaces": {
                    "id": "ws-123",
                    "name": "Barberia Centro",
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
        assert ctx.workspace_name == "Barberia Centro"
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
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-123",
                "role": "owner",
                "workspaces": {
                    "id": "ws-123",
                    "name": "Barberia Centro",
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
async def test_get_tenant_context_claims_pending_invitation_in_closed_mode(
    mock_user: AuthenticatedUser,
):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    mock_rpc = MagicMock()
    mock_admin.rpc.return_value = mock_rpc
    mock_rpc.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-pilot-1",
                "workspace_name": "Barberia Piloto",
                "role": "owner",
                "is_active": True,
                "plan": "starter",
            }
        ]
    )

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch(
            "ai_platform_api.security.dependencies.get_user_client",
            return_value=MagicMock(),
        ),
        patch("ai_platform_api.security.dependencies.settings") as mock_settings,
    ):
        mock_settings.allow_auto_provisioning = False
        ctx: TenantContext = await get_tenant_context(mock_user)

    assert ctx.workspace_id == "ws-pilot-1"
    assert ctx.workspace_name == "Barberia Piloto"
    assert ctx.role == "owner"
    mock_admin.rpc.assert_called_once_with(
        "claim_workspace_invitation",
        {"p_user_id": "user-uuid-1", "p_email": "owner@barberia.mx"},
    )


@pytest.mark.asyncio
async def test_get_tenant_context_rejects_uninvited_user_when_ff_disabled(
    mock_user: AuthenticatedUser,
):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    mock_rpc = MagicMock()
    mock_admin.rpc.return_value = mock_rpc
    mock_rpc.execute.return_value = MagicMock(data=[])

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch("ai_platform_api.security.dependencies.settings") as mock_settings,
    ):
        mock_settings.allow_auto_provisioning = False
        with pytest.raises(ForbiddenException) as exc_info:
            await get_tenant_context(mock_user)

    assert exc_info.value.code == "workspace_not_provisioned"
    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.asyncio
async def test_get_tenant_context_auto_provisioning_when_ff_enabled(
    mock_user: AuthenticatedUser,
):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    mock_claim_rpc = MagicMock()
    mock_claim_rpc.execute.return_value = MagicMock(data=[])
    mock_auto_rpc = MagicMock()
    mock_auto_rpc.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "new-ws-uuid",
                "workspace_name": "owner@barberia.mx's workspace",
                "role": "owner",
                "is_active": True,
                "plan": "starter",
            }
        ]
    )
    mock_admin.rpc.side_effect = [mock_claim_rpc, mock_auto_rpc]

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch(
            "ai_platform_api.security.dependencies.get_user_client"
        ) as mock_user_client_factory,
        patch("ai_platform_api.security.dependencies.settings") as mock_settings,
    ):
        mock_settings.allow_auto_provisioning = True
        mock_user_client = MagicMock()
        mock_user_client_factory.return_value = mock_user_client

        ctx: TenantContext = await get_tenant_context(mock_user)

    assert ctx.workspace_id == "new-ws-uuid"
    assert ctx.workspace_name == "owner@barberia.mx's workspace"
    assert ctx.role == "owner"
    assert ctx.db == mock_user_client


@pytest.mark.asyncio
async def test_get_tenant_context_auto_provisioning_rpc_empty_raises_500(
    mock_user: AuthenticatedUser,
):
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    mock_rpc = MagicMock()
    mock_rpc.execute.return_value = MagicMock(data=[])
    mock_admin.rpc.return_value = mock_rpc

    with (
        patch(
            "ai_platform_api.security.dependencies.get_admin_client",
            return_value=mock_admin,
        ),
        patch("ai_platform_api.security.dependencies.settings") as mock_settings,
    ):
        mock_settings.allow_auto_provisioning = True
        with pytest.raises(AppException) as exc_info:
            await get_tenant_context(mock_user)

    assert exc_info.value.code == "auto_provisioning_failed"
    assert exc_info.value.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR


@pytest.mark.asyncio
async def test_require_workspace_owner_or_admin_rejects_member(
    mock_user: AuthenticatedUser,
):
    member_ctx = TenantContext(
        workspace_id="ws-1",
        workspace_name="Barberia",
        role="member",
        user=mock_user,
        db=MagicMock(),
    )
    with pytest.raises(ForbiddenException) as exc_info:
        await require_workspace_owner_or_admin(member_ctx)

    assert exc_info.value.code == "insufficient_workspace_role"
    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
