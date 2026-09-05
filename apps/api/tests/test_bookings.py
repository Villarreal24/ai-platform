"""Integration tests for Tier 1 Bookings router."""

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
async def test_list_bookings(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "b-1",
                "workspace_id": "ws-test-1",
                "client_id": "c-1",
                "title": "Haircut appointment",
                "date": "2026-09-01T10:00:00Z",
                "status": "confirmed",
                "notes": None,
                "created_at": "2026-08-30T10:00:00Z",
                "clients": {"name": "Carlos Gomez"},
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.get("/bookings/")

        assert response.status_code == 200
        body = response.json()
        assert body["ok"] is True
        assert len(body["data"]) == 1
        assert body["data"][0]["title"] == "Haircut appointment"
        assert body["data"][0]["client_name"] == "Carlos Gomez"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "b-new",
                "workspace_id": "ws-test-1",
                "client_id": "c-1",
                "title": "Dental checkup",
                "date": "2026-09-02T15:00:00Z",
                "status": "pending",
                "notes": "First visit",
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
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "title": "Dental checkup",
                    "date": "2026-09-02T15:00:00Z",
                    "status": "pending",
                    "notes": "First visit",
                },
            )

        assert response.status_code == 201
        body = response.json()
        assert body["ok"] is True
        assert body["data"]["id"] == "b-new"
        assert body["data"]["title"] == "Dental checkup"
    finally:
        app.dependency_overrides.clear()
