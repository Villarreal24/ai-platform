"""Integration tests for /workspaces router (GET /me & PATCH /me/settings)."""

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
    mock_query.update.return_value = mock_query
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
                "slug": "barberia-acme",
                "name": "Acme Inc Database",
                "plan": "pro",
                "is_active": True,
                "timezone": "America/Monterrey",
                "currency": "MXN",
                "locale": "es-MX",
                "ai_interactions_used": 50,
                "ai_interactions_limit": 1000,
                "created_at": "2026-09-01T00:00:00Z",
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.get("/workspaces/me")

        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        data = body["data"]
        assert data["id"] == "ws-uuid-1"
        assert data["slug"] == "barberia-acme"
        assert data["name"] == "Acme Inc Database"
        assert data["timezone"] == "America/Monterrey"
        assert data["currency"] == "MXN"
        assert data["locale"] == "es-MX"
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
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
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


@pytest.mark.asyncio
async def test_patch_my_workspace_settings_success(workspace_context):
    ctx, mock_query = workspace_context
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "ws-uuid-1",
                "slug": "barberia-piloto",
                "name": "Barberia El Catrin",
                "plan": "starter",
                "is_active": True,
                "timezone": "America/Mexico_City",
                "currency": "USD",
                "locale": "en-US",
                "ai_interactions_used": 0,
                "ai_interactions_limit": 400,
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.patch(
                "/workspaces/me/settings",
                json={
                    "name": "Barberia El Catrin",
                    "timezone": "America/Mexico_City",
                    "currency": "usd",
                    "locale": "en-us",
                },
            )

        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        assert body["data"]["name"] == "Barberia El Catrin"
        assert body["data"]["currency"] == "USD"
        assert body["data"]["locale"] == "en-US"
        mock_query.update.assert_called_once_with(
            {
                "name": "Barberia El Catrin",
                "timezone": "America/Mexico_City",
                "currency": "USD",
                "locale": "en-US",
            }
        )
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_patch_my_workspace_settings_rejects_member_role(workspace_context):
    ctx, _ = workspace_context
    member_ctx = TenantContext(
        workspace_id=ctx.workspace_id,
        workspace_name=ctx.workspace_name,
        role="member",
        user=ctx.user,
        db=ctx.db,
    )

    app.dependency_overrides[get_tenant_context] = lambda: member_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.patch(
                "/workspaces/me/settings",
                json={"timezone": "America/Mexico_City"},
            )

        assert res.status_code == 403
        assert res.json()["error"]["code"] == "insufficient_workspace_role"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_patch_my_workspace_settings_rejects_invalid_inputs(workspace_context):
    ctx, _ = workspace_context
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            bad_tz = await ac.patch(
                "/workspaces/me/settings",
                json={"timezone": "Mars/Olympus"},
            )
            assert bad_tz.status_code == 422

            empty_payload = await ac.patch("/workspaces/me/settings", json={})
            assert empty_payload.status_code == 422

            extra_field = await ac.patch(
                "/workspaces/me/settings",
                json={"is_active": False},
            )
            assert extra_field.status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_patch_my_workspace_settings_not_found_returns_404(workspace_context):
    ctx, mock_query = workspace_context
    mock_query.execute.return_value = MagicMock(data=[])

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.patch(
                "/workspaces/me/settings",
                json={"name": "Barberia Norte"},
            )

        assert res.status_code == 404
        assert res.json()["error"]["code"] == "not_found"
    finally:
        app.dependency_overrides.clear()
