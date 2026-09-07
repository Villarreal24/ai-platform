"""Integration tests for Tier 1 Payments router."""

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
async def test_list_payments_includes_currency_method_client(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "pay-1",
                "workspace_id": "ws-test-1",
                "booking_id": "b-1",
                "amount": 1500.0,
                "status": "completed",
                "currency": "MXN",
                "method": "Card",
                "created_at": "2026-09-01T10:00:00Z",
                "bookings": {
                    "clients": {"name": "Maria Lopez"}
                },
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.get("/payments/")

        assert response.status_code == 200
        body = response.json()
        assert body["ok"] is True
        assert len(body["data"]) == 1
        item = body["data"][0]
        assert item["id"] == "pay-1"
        assert item["amount"] == 1500.0
        assert item["currency"] == "MXN"
        assert item["method"] == "Card"
        assert item["client_name"] == "Maria Lopez"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_list_payments_without_booking(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "pay-direct",
                "workspace_id": "ws-test-1",
                "booking_id": None,
                "amount": 500.0,
                "status": "completed",
                "currency": "MXN",
                "method": "Transfer",
                "created_at": "2026-09-02T10:00:00Z",
                "bookings": None,
            }
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.get("/payments/")

        assert response.status_code == 200
        body = response.json()
        assert body["ok"] is True
        item = body["data"][0]
        assert item["booking_id"] is None
        assert item["client_name"] is None
        assert item["method"] == "Transfer"
    finally:
        app.dependency_overrides.clear()
