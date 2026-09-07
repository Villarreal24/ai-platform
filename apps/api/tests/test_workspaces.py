"""Integration tests for /workspaces router."""

from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser
from main import app


@pytest.fixture
def workspace_context():
    mock_user = AuthenticatedUser(
        user_id="user-w1", email="owner@test.com", access_token="mock-token"
    )
    mock_db = MagicMock()
    mock_query = MagicMock()
    mock_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.limit.return_value = mock_query

    ctx = TenantContext(
        workspace_id="ws-uuid-1",
        workspace_name="Acme Inc",
        role="owner",
        user=mock_user,
        db=mock_db,
    )
    return ctx, mock_query


@pytest.mark.asyncio
async def test_get_my_workspace_from_db(workspace_context):
    ctx, mock_query = workspace_context
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "ws-uuid-1",
                "name": "Acme Inc Database",
                "plan": "pro",
                "is_active": True,
                "ai_interactions_used": 50,
                "ai_interactions_limit": 1000,
                "created_at": "2026-09-01T00:00:00Z",
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.get("/workspaces/me")

        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        data = body["data"]
        assert data["id"] == "ws-uuid-1"
        assert data["name"] == "Acme Inc Database"
        assert data["plan"] == "pro"
        assert data["role"] == "owner"
        assert data["ai_interactions_used"] == 50
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_my_workspace_fallback_to_context(workspace_context):
    ctx, mock_query = workspace_context
    mock_query.execute.return_value = MagicMock(data=[])

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.get("/workspaces/me")

        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        data = body["data"]
        assert data["id"] == "ws-uuid-1"
        assert data["name"] == "Acme Inc"
        assert data["role"] == "owner"
    finally:
        app.dependency_overrides.clear()
