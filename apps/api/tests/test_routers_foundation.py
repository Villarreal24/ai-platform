"""Integration tests for foundation routers (health, workspaces)."""

from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser
from main import app


@pytest.mark.asyncio
async def test_health_endpoint():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        response = await ac.get("/health/")

    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert body["data"]["status"] == "ok"
    assert body["data"]["version"] == "0.1.0"


@pytest.mark.asyncio
async def test_workspaces_me_endpoint_with_tenant_context():
    mock_user = AuthenticatedUser(
        user_id="u-1", email="test@example.com", access_token="token"
    )
    mock_db = MagicMock()
    mock_query = MagicMock()
    mock_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "ws-1",
                "name": "Sonora Workspace",
                "plan": "starter",
                "is_active": True,
                "ai_interactions_used": 15,
                "ai_interactions_limit": 400,
            }
        ]
    )

    mock_ctx = TenantContext(
        workspace_id="ws-1",
        workspace_name="Sonora Workspace",
        role="owner",
        user=mock_user,
        db=mock_db,
    )

    app.dependency_overrides[get_tenant_context] = lambda: mock_ctx

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.get("/workspaces/me")

        assert response.status_code == 200
        body = response.json()
        assert body["ok"] is True
        assert body["data"]["id"] == "ws-1"
        assert body["data"]["name"] == "Sonora Workspace"
        assert body["data"]["role"] == "owner"
        assert body["data"]["ai_interactions_used"] == 15
    finally:
        app.dependency_overrides.clear()
