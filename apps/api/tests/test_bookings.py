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


@pytest.mark.asyncio
async def test_create_booking_with_service_captures_immutable_snapshot(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.limit.return_value = mock_query
    service_id = "11111111-1111-4111-8111-111111111111"
    mock_query.execute.side_effect = [
        MagicMock(
            data=[
                {
                    "id": service_id,
                    "workspace_id": "ws-test-1",
                    "name": "Corte + Barba",
                    "description": "Servicio completo",
                    "price": 350.0,
                    "currency": "MXN",
                    "duration_minutes": 45,
                    "is_active": True,
                    "deleted_at": None,
                }
            ]
        ),
        MagicMock(
            data=[
                {
                    "id": "b-snap-1",
                    "workspace_id": "ws-test-1",
                    "client_id": "c-1",
                    "service_id": service_id,
                    "title": "Corte + Barba",
                    "service_name_snapshot": "Corte + Barba",
                    "service_price_snapshot": 350.0,
                    "service_currency_snapshot": "MXN",
                    "service_duration_minutes_snapshot": 45,
                    "date": "2026-11-16T15:00:00Z",
                    "status": "confirmed",
                    "notes": None,
                    "created_at": "2026-11-15T12:00:00Z",
                }
            ]
        ),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            response = await ac.post(
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "service_id": service_id,
                    "date": "2026-11-16T15:00:00Z",
                    "status": "confirmed",
                },
            )

        assert response.status_code == 201
        data = response.json()["data"]
        assert data["service_id"] == service_id
        assert data["service_name_snapshot"] == "Corte + Barba"
        assert data["service_price_snapshot"] == 350.0
        assert data["service_currency_snapshot"] == "MXN"
        assert data["service_duration_minutes_snapshot"] == 45
        inserted = mock_query.insert.call_args.args[0]
        assert inserted["service_price_snapshot"] == 350.0
        assert inserted["service_duration_minutes_snapshot"] == 45
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_rejects_retired_or_cross_business_service(tenant_fixture):
    ctx, mock_query = tenant_fixture
    mock_query.limit.return_value = mock_query
    retired_id = "22222222-2222-4222-8222-222222222222"
    other_ws_id = "33333333-3333-4333-8333-333333333333"
    mock_query.execute.side_effect = [
        MagicMock(
            data=[
                {
                    "id": retired_id,
                    "workspace_id": "ws-test-1",
                    "name": "Paquete Retirado",
                    "description": None,
                    "price": 200.0,
                    "currency": "MXN",
                    "duration_minutes": 30,
                    "is_active": False,
                    "deleted_at": "2026-11-14T10:00:00Z",
                }
            ]
        ),
        MagicMock(data=[]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r_retired = await ac.post(
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "service_id": retired_id,
                    "date": "2026-11-16T15:00:00Z",
                },
            )
            r_other = await ac.post(
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "service_id": other_ws_id,
                    "date": "2026-11-16T15:00:00Z",
                },
            )

        assert r_retired.status_code == 409
        assert r_retired.json()["error"]["code"] == "service_unavailable"
        assert r_other.status_code == 404
        assert r_other.json()["error"]["code"] == "service_not_found"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_bookings_preserve_snapshot_after_catalog_price_edit_and_retire(
    tenant_fixture,
):
    ctx, _mock_query = tenant_fixture
    service_id = "11111111-1111-4111-8111-111111111111"

    services_query = MagicMock()
    bookings_query = MagicMock()
    for query in (services_query, bookings_query):
        query.select.return_value = query
        query.insert.return_value = query
        query.update.return_value = query
        query.delete.return_value = query
        query.eq.return_value = query
        query.is_.return_value = query
        query.order.return_value = query
        query.limit.return_value = query

    initial_service_row = {
        "id": service_id,
        "workspace_id": "ws-test-1",
        "name": "Corte Clasico",
        "description": None,
        "price": 250.0,
        "currency": "MXN",
        "duration_minutes": 30,
        "is_active": True,
        "deleted_at": None,
        "created_at": "2026-11-15T10:00:00Z",
        "updated_at": "2026-11-15T10:00:00Z",
    }
    edited_service_row = {**initial_service_row, "name": "Corte Premium", "price": 999.0}
    retired_service_row = {
        **edited_service_row,
        "is_active": False,
        "deleted_at": "2026-11-15T11:30:00Z",
    }
    services_query.execute.side_effect = [
        MagicMock(data=[initial_service_row]),
        MagicMock(data=[edited_service_row]),
        MagicMock(data=[edited_service_row]),
        MagicMock(data=[retired_service_row]),
    ]
    bookings_query.execute.return_value = MagicMock(
        data=[
            {
                "id": "b-hist-1",
                "workspace_id": "ws-test-1",
                "client_id": "c-1",
                "service_id": service_id,
                "title": "Corte Clasico",
                "service_name_snapshot": "Corte Clasico",
                "service_price_snapshot": 250.0,
                "service_currency_snapshot": "MXN",
                "service_duration_minutes_snapshot": 30,
                "date": "2026-11-16T15:00:00Z",
                "status": "completed",
                "notes": None,
                "created_at": "2026-11-15T10:00:00Z",
                "clients": {"name": "Luis"},
            }
        ]
    )
    ctx.db.table.side_effect = (
        lambda name: services_query if name == "services" else bookings_query
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            edit_res = await ac.patch(
                f"/services/{service_id}",
                json={"name": "Corte Premium", "price": 999.0},
            )
            retire_res = await ac.post(f"/services/{service_id}/retire")
            res = await ac.get("/bookings/")

        assert edit_res.status_code == 200
        assert retire_res.status_code == 200
        assert retire_res.json()["data"]["deleted_at"] is not None
        bookings_query.update.assert_not_called()
        bookings_query.delete.assert_not_called()

        assert res.status_code == 200
        booking = res.json()["data"][0]
        assert booking["service_name_snapshot"] == "Corte Clasico"
        assert booking["service_price_snapshot"] == 250.0
        assert booking["service_currency_snapshot"] == "MXN"
        assert booking["service_duration_minutes_snapshot"] == 30
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_requires_service_id_or_title(tenant_fixture):
    ctx, _mock_query = tenant_fixture
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "title": "   ",
                    "date": "2026-11-16T15:00:00Z",
                },
            )

        assert res.status_code == 422
        assert res.json()["error"]["code"] == "validation_error"
    finally:
        app.dependency_overrides.clear()
