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
    ctx, _mock_query = tenant_fixture
    service_id = "11111111-1111-4111-8111-111111111111"
    rpc_query = MagicMock()
    rpc_query.execute.return_value = MagicMock(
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
    )
    ctx.db.rpc.return_value = rpc_query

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
        ctx.db.rpc.assert_called_once_with(
            "create_booking_from_service",
            {
                "p_workspace_id": "ws-test-1",
                "p_client_id": "c-1",
                "p_service_id": service_id,
                "p_title": None,
                "p_date": "2026-11-16T15:00:00+00:00",
                "p_status": "confirmed",
                "p_notes": None,
            },
        )
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_rejects_retired_or_cross_business_service(tenant_fixture):
    ctx, _mock_query = tenant_fixture
    retired_id = "22222222-2222-4222-8222-222222222222"
    other_ws_id = "33333333-3333-4333-8333-333333333333"
    rpc_query = MagicMock()
    rpc_query.execute.side_effect = [
        Exception("P0001: service_unavailable"),
        Exception("P0002: service_not_found"),
        RuntimeError("unexpected db failure"),
    ]
    ctx.db.rpc.return_value = rpc_query

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://test",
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
            r_err = await ac.post(
                "/bookings/",
                json={
                    "client_id": "c-1",
                    "service_id": retired_id,
                    "date": "2026-11-16T15:00:00Z",
                },
            )

        assert r_retired.status_code == 409
        assert r_retired.json()["error"]["code"] == "service_unavailable"
        assert r_other.status_code == 404
        assert r_other.json()["error"]["code"] == "service_not_found"
        assert r_err.status_code == 500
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


@pytest.mark.asyncio
async def test_create_booking_from_service_with_idempotency_key_and_replay(tenant_fixture):
    ctx, _mock_query = tenant_fixture
    service_id = "11111111-1111-4111-8111-111111111111"
    row = {
        "id": "b-idem-1",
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
        "notes": "VIP",
        "created_at": "2026-11-15T12:00:00Z",
    }
    rpc_query = MagicMock()
    rpc_query.execute.return_value = MagicMock(data=[row])
    ctx.db.rpc.return_value = rpc_query

    payload = {
        "client_id": "c-1",
        "service_id": service_id,
        "date": "2026-11-16T15:00:00Z",
        "status": "confirmed",
        "notes": "VIP",
    }
    different_payload = {
        **payload,
        "notes": "Different note",
    }

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r1 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "  idem-svc-1  "},
                json=payload,
            )
            r2 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "idem-svc-1"},
                json=payload,
            )
            r3 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "idem-svc-1"},
                json=different_payload,
            )

        assert r1.status_code == 201
        assert r2.status_code == 201
        assert r1.json()["data"]["id"] == "b-idem-1"
        assert r2.json()["data"]["id"] == "b-idem-1"
        assert r3.status_code == 201

        assert ctx.db.rpc.call_count == 3
        first_params = ctx.db.rpc.call_args_list[0].args[1]
        second_params = ctx.db.rpc.call_args_list[1].args[1]
        third_params = ctx.db.rpc.call_args_list[2].args[1]

        assert first_params["p_idempotency_key"] == "idem-svc-1"
        assert second_params["p_idempotency_key"] == "idem-svc-1"
        assert isinstance(first_params["p_request_hash"], str)
        assert len(first_params["p_request_hash"]) == 64
        assert first_params["p_request_hash"] == second_params["p_request_hash"]
        assert third_params["p_request_hash"] != first_params["p_request_hash"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_booking_from_service_idempotency_conflict_returns_409(tenant_fixture):
    ctx, _mock_query = tenant_fixture
    rpc_query = MagicMock()
    rpc_query.execute.side_effect = Exception("22023: idempotency_key_conflict")
    ctx.db.rpc.return_value = rpc_query

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "idem-conflict-1"},
                json={
                    "client_id": "c-1",
                    "service_id": "11111111-1111-4111-8111-111111111111",
                    "date": "2026-11-16T15:00:00Z",
                },
            )

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "idempotency_key_conflict"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_legacy_booking_with_idempotency_key_replays_and_detects_conflict(
    tenant_fixture,
):
    ctx, mock_query = tenant_fixture
    existing_row = {
        "id": "b-legacy-1",
        "workspace_id": "ws-test-1",
        "client_id": "c-1",
        "service_id": None,
        "title": "Custom appointment",
        "service_name_snapshot": None,
        "service_price_snapshot": None,
        "service_currency_snapshot": None,
        "service_duration_minutes_snapshot": None,
        "date": "2026-11-16T15:00:00+00:00",
        "status": "pending",
        "notes": None,
        "created_at": "2026-11-15T12:00:00Z",
        "idempotency_request_hash": None,  # filled dynamically below
    }
    captured_inserts: list[dict] = []

    def insert_side_effect(record: dict):
        captured_inserts.append(record)
        existing_row["idempotency_request_hash"] = record["idempotency_request_hash"]
        return mock_query

    mock_query.insert.side_effect = insert_side_effect
    mock_query.execute.side_effect = [
        MagicMock(data=[]),  # Req 1 lookup: miss
        MagicMock(data=[existing_row]),  # Req 1 insert
        MagicMock(data=[existing_row]),  # Req 2 lookup: hit (matching hash)
        MagicMock(data=[existing_row]),  # Req 3 lookup: hit (mismatched hash)
    ]

    payload = {
        "client_id": "c-1",
        "title": "Custom appointment",
        "date": "2026-11-16T15:00:00Z",
        "status": "pending",
    }

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r1 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "legacy-key-1"},
                json=payload,
            )
            r2 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "legacy-key-1"},
                json=payload,
            )
            r3 = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "legacy-key-1"},
                json={**payload, "title": "Changed title"},
            )

        assert r1.status_code == 201
        assert r2.status_code == 201
        assert r1.json()["data"]["id"] == "b-legacy-1"
        assert r2.json()["data"]["id"] == "b-legacy-1"
        assert len(captured_inserts) == 1
        assert captured_inserts[0]["idempotency_key"] == "legacy-key-1"
        assert len(captured_inserts[0]["idempotency_request_hash"]) == 64

        assert r3.status_code == 409
        assert r3.json()["error"]["code"] == "idempotency_key_conflict"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_legacy_booking_idempotency_race_23505_recovery(tenant_fixture):
    ctx, mock_query = tenant_fixture
    winning_row = {
        "id": "b-race-1",
        "workspace_id": "ws-test-1",
        "client_id": "c-1",
        "service_id": None,
        "title": "Race booking",
        "service_name_snapshot": None,
        "service_price_snapshot": None,
        "service_currency_snapshot": None,
        "service_duration_minutes_snapshot": None,
        "date": "2026-11-16T15:00:00+00:00",
        "status": "pending",
        "notes": None,
        "created_at": "2026-11-15T12:00:00Z",
        "idempotency_request_hash": None,
    }

    def insert_side_effect(record: dict):
        winning_row["idempotency_request_hash"] = record["idempotency_request_hash"]
        return mock_query

    mock_query.insert.side_effect = insert_side_effect
    mock_query.execute.side_effect = [
        MagicMock(data=[]),  # Initial lookup misses
        Exception("23505: duplicate key value violates unique constraint uq_bookings_workspace_idempotency_key"),
        MagicMock(data=[winning_row]),  # Post-23505 lookup succeeds with matching hash
        MagicMock(data=[]),  # Second scenario: initial lookup misses
        Exception("23505: duplicate key value violates unique constraint uq_bookings_workspace_idempotency_key"),
        MagicMock(data=[{**winning_row, "idempotency_request_hash": "0" * 64}]),  # Hash mismatch -> 409
    ]

    payload = {
        "client_id": "c-1",
        "title": "Race booking",
        "date": "2026-11-16T15:00:00Z",
        "status": "pending",
    }

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r_match = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "race-key-1"},
                json=payload,
            )
            r_conflict = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": "race-key-2"},
                json=payload,
            )

        assert r_match.status_code == 201
        assert r_match.json()["data"]["id"] == "b-race-1"
        assert r_conflict.status_code == 409
        assert r_conflict.json()["error"]["code"] == "idempotency_key_conflict"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("bad_key", ["   ", "k" * 129])
async def test_create_booking_rejects_invalid_idempotency_key(tenant_fixture, bad_key):
    ctx, _mock_query = tenant_fixture
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/bookings/",
                headers={"Idempotency-Key": bad_key},
                json={
                    "client_id": "c-1",
                    "title": "Valid title",
                    "date": "2026-11-16T15:00:00Z",
                },
            )

        assert res.status_code == 422
        assert res.json()["error"]["code"] == "validation_error"
    finally:
        app.dependency_overrides.clear()
