"""Integration tests covering all Tier 1, 2, and 3 routers."""

from unittest.mock import MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from main import app

from ai_platform_api.security.admin import AdminContext, get_admin_context
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser
from ai_platform_api.security.webhooks import verify_webhook_secret


@pytest.fixture
def mock_tenant_ctx():
    user = AuthenticatedUser(user_id="u-1", email="u@example.com", access_token="jwt")
    mock_db = MagicMock()
    mock_query = MagicMock()
    mock_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    return TenantContext(
        workspace_id="ws-1",
        workspace_name="Tenant 1",
        role="owner",
        user=user,
        db=mock_db,
    )


@pytest.mark.asyncio
async def test_ai_events_endpoints(mock_tenant_ctx):
    mock_tenant_ctx.db.table().execute.side_effect = [
        MagicMock(
            data=[
                {
                    "id": "ev-1",
                    "workspace_id": "ws-1",
                    "type": "chat.message",
                    "message": "hello",
                    "metadata": {},
                }
            ]
        ),
        MagicMock(
            data=[
                {
                    "id": "ev-2",
                    "workspace_id": "ws-1",
                    "type": "chat.message",
                    "message": "created",
                    "metadata": {},
                }
            ]
        ),
    ]
    app.dependency_overrides[get_tenant_context] = lambda: mock_tenant_ctx

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res_get = await ac.get("/ai-events/")
            assert res_get.status_code == 200
            assert res_get.json()["ok"] is True

            res_post = await ac.post(
                "/ai-events/",
                json={"type": "chat.message", "message": "created", "metadata": {}},
            )
            assert res_post.status_code == 201
            assert res_post.json()["ok"] is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_payments_endpoint(mock_tenant_ctx):
    mock_tenant_ctx.db.table().execute.return_value = MagicMock(
        data=[
            {
                "id": "p-1",
                "workspace_id": "ws-1",
                "booking_id": "b-1",
                "amount": 250.0,
                "status": "completed",
            }
        ]
    )
    app.dependency_overrides[get_tenant_context] = lambda: mock_tenant_ctx

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.get("/payments/")
            assert res.status_code == 200
            assert res.json()["data"][0]["amount"] == 250.0
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_integrations_endpoint(mock_tenant_ctx):
    mock_tenant_ctx.db.table().execute.return_value = MagicMock(
        data=[
            {
                "id": "i-1",
                "workspace_id": "ws-1",
                "type": "whatsapp",
                "status": "active",
            }
        ]
    )
    app.dependency_overrides[get_tenant_context] = lambda: mock_tenant_ctx

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.get("/integrations/")
            assert res.status_code == 200
            assert res.json()["data"][0]["type"] == "whatsapp"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_webhook_endpoint():
    mock_admin_db = MagicMock()
    mock_query = MagicMock()
    mock_admin_db.table.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    app.dependency_overrides[verify_webhook_secret] = lambda: None

    try:
        with patch(
            "ai_platform_api.routers.webhooks.get_admin_client",
            return_value=mock_admin_db,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                res = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "source": "n8n",
                        "event": "booking.synced",
                        "payload": {"id": 123},
                    },
                )
                assert res.status_code == 202
                assert res.json() == {
                    "ok": True,
                    "data": {"accepted": True},
                    "error": None,
                    "meta": None,
                }
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_admin_endpoints():
    user = AuthenticatedUser(
        user_id="adm-1",
        email="adm@example.com",
        access_token="token",
        app_metadata={"platform_role": "platform_admin"},
    )
    mock_admin_db = MagicMock()
    mock_query = MagicMock()
    mock_admin_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.execute.side_effect = [
        MagicMock(count=5, data=[]),  # workspaces count
        MagicMock(count=20, data=[]),  # bookings count
        MagicMock(count=15, data=[]),  # clients count
        MagicMock(
            data=[{"id": "ws-1", "name": "WS 1", "plan": "starter", "is_active": True}]
        ),  # workspaces list
    ]

    mock_admin_ctx = AdminContext(user=user, db=mock_admin_db)
    app.dependency_overrides[get_admin_context] = lambda: mock_admin_ctx

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res_analytics = await ac.get("/admin/analytics")
            assert res_analytics.status_code == 200
            assert res_analytics.json()["data"]["total_workspaces"] == 5

            res_ws = await ac.get("/admin/workspaces")
            assert res_ws.status_code == 200
            assert len(res_ws.json()["data"]) == 1
    finally:
        app.dependency_overrides.clear()
