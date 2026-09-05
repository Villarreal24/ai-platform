"""Integration tests for Tier 1 Clients router."""

from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser
from main import app


@pytest.fixture
def tenant_fixture():
    mock_user = AuthenticatedUser(
        user_id="user-1", email="u@example.com", access_token="token"
    )
    mock_db = MagicMock()
    mock_query = MagicMock()
    mock_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.update.return_value = mock_query
    mock_query.delete.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query

    ctx = TenantContext(
        workspace_id="ws-test-1",
        workspace_name="Test WS",
        role="owner",
        user=mock_user,
        db=mock_db,
    )
    return ctx, mock_query


@pytest.mark.asyncio
async def test_list_clients(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "c-1",
                "workspace_id": "ws-test-1",
                "name": "Maria Lopez",
                "email": "maria@example.com",
                "phone": "+526621234567",
                "created_at": "2026-08-30T10:00:00Z",
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.get("/clients/")

        assert response.status_code == 200
        body = response.json()
        assert body["ok"] is True
        assert len(body["data"]) == 1
        assert body["data"][0]["name"] == "Maria Lopez"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_client(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "c-new",
                "workspace_id": "ws-test-1",
                "name": "Roberto Silva",
                "email": "roberto@example.com",
                "phone": "+526629876543",
                "created_at": "2026-08-30T12:00:00Z",
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.post(
                "/clients/",
                json={
                    "name": "Roberto Silva",
                    "email": "roberto@example.com",
                    "phone": "+526629876543",
                },
            )

        assert response.status_code == 201
        body = response.json()
        assert body["ok"] is True
        assert body["data"]["name"] == "Roberto Silva"
    finally:
        app.dependency_overrides.clear()
