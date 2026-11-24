"""Integration tests for Tier 1 Service Catalog router and service layer."""

from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient
from main import app

from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser

SERVICE_UUID_1 = "11111111-1111-4111-8111-111111111111"
SERVICE_UUID_OTHER = "22222222-2222-4222-8222-222222222222"


def _make_tenant_ctx(role: str = "owner", workspace_id: str = "ws-test-1"):
    mock_user = AuthenticatedUser(
        user_id="user-1", email="owner@example.com", access_token="token"
    )
    mock_db = MagicMock()
    mock_query = MagicMock()
    mock_db.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.update.return_value = mock_query
    mock_query.delete.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.is_.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query

    ctx = TenantContext(
        workspace_id=workspace_id,
        workspace_name="Barberia Piloto",
        role=role,
        user=mock_user,
        db=mock_db,
    )
    return ctx, mock_db, mock_query


def _sample_service_row(**overrides):
    row = {
        "id": SERVICE_UUID_1,
        "workspace_id": "ws-test-1",
        "name": "Corte Clasico",
        "description": "Corte con tijera y maquina",
        "price": 250.0,
        "currency": "MXN",
        "duration_minutes": 30,
        "is_active": True,
        "deleted_at": None,
        "created_at": "2026-11-15T10:00:00Z",
        "updated_at": "2026-11-15T10:00:00Z",
    }
    row.update(overrides)
    return row


@pytest.mark.asyncio
async def test_list_services_filters_active_by_default():
    ctx, _db, mock_query = _make_tenant_ctx()
    mock_query.execute.return_value = MagicMock(data=[_sample_service_row()])

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.get("/services/")

        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        assert body["meta"]["count"] == 1
        assert body["data"][0]["name"] == "Corte Clasico"
        assert body["data"][0]["duration_minutes"] == 30
        mock_query.is_.assert_called_with("deleted_at", "null")
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_list_services_include_retired():
    ctx, _db, mock_query = _make_tenant_ctx(role="member")
    mock_query.execute.return_value = MagicMock(
        data=[
            _sample_service_row(),
            _sample_service_row(
                id=SERVICE_UUID_OTHER,
                name="Paquete Antiguo",
                is_active=False,
                deleted_at="2026-11-15T12:00:00Z",
            ),
        ]
    )

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.get("/services/?include_retired=true")

        assert res.status_code == 200
        body = res.json()
        assert len(body["data"]) == 2
        assert body["data"][1]["deleted_at"] == "2026-11-15T12:00:00Z"
        mock_query.is_.assert_not_called()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_service_inherits_workspace_currency_and_allows_zero_price():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    mock_query.execute.side_effect = [
        MagicMock(data=[{"currency": "USD"}]),
        MagicMock(
            data=[
                _sample_service_row(
                    name="Diagnostico Capilar",
                    price=0.0,
                    currency="USD",
                    duration_minutes=15,
                )
            ]
        ),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/services/",
                json={
                    "name": "  Diagnostico Capilar  ",
                    "description": "  Evaluacion inicial  ",
                    "price": 0,
                    "duration_minutes": 15,
                },
            )

        assert res.status_code == 201
        body = res.json()
        assert body["ok"] is True
        assert body["data"]["price"] == 0.0
        assert body["data"]["currency"] == "USD"
        inserted = mock_query.insert.call_args.args[0]
        assert inserted["workspace_id"] == "ws-test-1"
        assert inserted["currency"] == "USD"
        assert inserted["name"] == "Diagnostico Capilar"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload",
    [
        {"name": "Corte", "price": -1, "duration_minutes": 30},
        {"name": "Corte", "price": -0.01, "duration_minutes": 30},
        {"name": "Corte", "price": 10.123, "duration_minutes": 30},
        {"name": "Corte", "price": 100, "duration_minutes": 0},
        {"name": "Corte", "price": 100, "duration_minutes": -15},
        {"name": "Corte", "price": 100, "duration_minutes": 1441},
        {"name": "Corte", "price": 100, "duration_minutes": True},
        {"name": "Corte", "price": True, "duration_minutes": 30},
        {"name": "Corte", "price": 100, "currency": "MX", "duration_minutes": 30},
        {"name": " ", "price": 100, "duration_minutes": 30},
    ],
)
async def test_create_service_rejects_invalid_inputs(payload):
    ctx, _db, _mock_query = _make_tenant_ctx(role="owner")
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post("/services/", json=payload)

        assert res.status_code == 422
        body = res.json()
        assert body["ok"] is False
        assert body["error"]["code"] == "validation_error"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_member_role_cannot_mutate_services():
    ctx, _db, _mock_query = _make_tenant_ctx(role="member")
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r1 = await ac.post(
                "/services/",
                json={"name": "Barba", "price": 150, "duration_minutes": 20},
            )
            r2 = await ac.patch(f"/services/{SERVICE_UUID_1}", json={"price": 200})
            r3 = await ac.post(f"/services/{SERVICE_UUID_1}/retire")
            r4 = await ac.post(f"/services/{SERVICE_UUID_1}/reactivate")

        for res in (r1, r2, r3, r4):
            assert res.status_code == 403
            assert res.json()["error"]["code"] == "insufficient_workspace_role"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_edit_service_updates_fields_and_rejects_cross_business():
    ctx, _db, mock_query = _make_tenant_ctx(role="admin")
    mock_query.execute.side_effect = [
        MagicMock(data=[_sample_service_row()]),
        MagicMock(data=[_sample_service_row(price=300.0, duration_minutes=45)]),
        MagicMock(data=[]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            ok_res = await ac.patch(
                f"/services/{SERVICE_UUID_1}",
                json={"price": 300, "duration_minutes": 45},
            )
            missing_res = await ac.patch(
                f"/services/{SERVICE_UUID_OTHER}",
                json={"price": 300},
            )

        assert ok_res.status_code == 200
        assert ok_res.json()["data"]["price"] == 300.0
        assert ok_res.json()["data"]["duration_minutes"] == 45

        assert missing_res.status_code == 404
        assert missing_res.json()["error"]["code"] == "service_not_found"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_retire_service_sets_deleted_at_and_never_deletes_row():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    mock_query.execute.side_effect = [
        MagicMock(data=[_sample_service_row()]),
        MagicMock(
            data=[
                _sample_service_row(
                    is_active=False, deleted_at="2026-11-15T11:00:00Z"
                )
            ]
        ),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(f"/services/{SERVICE_UUID_1}/retire")

        assert res.status_code == 200
        data = res.json()["data"]
        assert data["is_active"] is False
        assert data["deleted_at"] == "2026-11-15T11:00:00Z"
        mock_query.delete.assert_not_called()
        update_payload = mock_query.update.call_args.args[0]
        assert update_payload["is_active"] is False
        assert update_payload["deleted_at"] is not None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_cannot_edit_retired_service_until_reactivated():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    retired_row = _sample_service_row(
        is_active=False, deleted_at="2026-11-15T11:00:00Z"
    )
    mock_query.execute.side_effect = [
        MagicMock(data=[retired_row]),
        MagicMock(data=[retired_row]),
        MagicMock(data=[_sample_service_row(is_active=True, deleted_at=None)]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            blocked = await ac.patch(
                f"/services/{SERVICE_UUID_1}", json={"price": 400}
            )
            reactivated = await ac.post(f"/services/{SERVICE_UUID_1}/reactivate")

        assert blocked.status_code == 409
        assert blocked.json()["error"]["code"] == "service_retired"

        assert reactivated.status_code == 200
        assert reactivated.json()["data"]["is_active"] is True
        assert reactivated.json()["data"]["deleted_at"] is None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_duplicate_name_conflicts_on_create_update_and_reactivate(caplog):
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    conflict_exc = Exception("duplicate key value violates unique constraint 23505")
    mock_query.execute.side_effect = [
        MagicMock(data=[]),  # workspace fallback -> MXN
        conflict_exc,  # create conflict
        MagicMock(data=[_sample_service_row()]),
        conflict_exc,  # update conflict
        MagicMock(
            data=[
                _sample_service_row(
                    is_active=False, deleted_at="2026-11-15T11:00:00Z"
                )
            ]
        ),
        conflict_exc,  # reactivate conflict
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r_create = await ac.post(
                "/services/",
                json={"name": "Corte Clasico", "price": 250, "duration_minutes": 30},
            )
            r_update = await ac.patch(
                f"/services/{SERVICE_UUID_1}",
                json={"name": "Corte Repetido", "description": "  "},
            )
            r_reactivate = await ac.post(f"/services/{SERVICE_UUID_1}/reactivate")

        assert r_create.status_code == 409
        assert r_create.json()["error"]["code"] == "service_name_conflict"
        assert "falling back to MXN" in caplog.text
        assert r_update.status_code == 409
        assert r_update.json()["error"]["code"] == "service_name_conflict"
        assert r_reactivate.status_code == 409
        assert r_reactivate.json()["error"]["code"] == "service_name_conflict"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_retire_and_reactivate_are_idempotent_and_empty_patch_fails():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    retired_row = _sample_service_row(
        is_active=False, deleted_at="2026-11-15T11:00:00Z"
    )
    active_row = _sample_service_row(is_active=True, deleted_at=None)
    mock_query.execute.side_effect = [
        MagicMock(data=[retired_row]),
        MagicMock(data=[active_row]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r_retire = await ac.post(f"/services/{SERVICE_UUID_1}/retire")
            r_reactivate = await ac.post(f"/services/{SERVICE_UUID_1}/reactivate")
            r_empty = await ac.patch(f"/services/{SERVICE_UUID_1}", json={})

        assert r_retire.status_code == 200
        assert r_retire.json()["data"]["deleted_at"] == "2026-11-15T11:00:00Z"
        assert r_reactivate.status_code == 200
        assert r_reactivate.json()["data"]["is_active"] is True
        assert r_empty.status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_patch_rejects_explicit_null_for_required_columns_and_allows_clearing_description():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    mock_query.execute.side_effect = [
        MagicMock(data=[_sample_service_row()]),
        MagicMock(data=[_sample_service_row(description=None)]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            for field in ("name", "price", "currency", "duration_minutes", "is_active"):
                null_res = await ac.patch(
                    f"/services/{SERVICE_UUID_1}", json={field: None}
                )
                assert null_res.status_code == 422, field
                assert null_res.json()["error"]["code"] == "validation_error"

            clear_desc_res = await ac.patch(
                f"/services/{SERVICE_UUID_1}", json={"description": None}
            )

        assert clear_desc_res.status_code == 200
        assert clear_desc_res.json()["data"]["description"] is None
        assert mock_query.update.call_args.args[0] == {"description": None}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_update_service_handles_concurrent_retirement_race():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    mock_query.execute.side_effect = [
        MagicMock(data=[_sample_service_row()]),
        MagicMock(data=[]),
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.patch(f"/services/{SERVICE_UUID_1}", json={"price": 275})

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "service_retired"
        mock_query.is_.assert_called_with("deleted_at", "null")
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_retire_service_preserves_original_deleted_at_under_concurrency():
    ctx, _db, mock_query = _make_tenant_ctx(role="owner")
    original_timestamp = "2026-11-15T10:00:00Z"
    retired_row = _sample_service_row(is_active=False, deleted_at=original_timestamp)
    mock_query.execute.side_effect = [
        MagicMock(data=[_sample_service_row()]),  # initial read sees active row
        MagicMock(data=[]),  # conditional update (.is_("deleted_at", "null")) loses race
        MagicMock(data=[retired_row]),  # refetch returns winning writer's row
    ]

    app.dependency_overrides[get_tenant_context] = lambda: ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(f"/services/{SERVICE_UUID_1}/retire")

        assert res.status_code == 200
        data = res.json()["data"]
        assert data["is_active"] is False
        assert data["deleted_at"] == original_timestamp
        mock_query.is_.assert_called_with("deleted_at", "null")
    finally:
        app.dependency_overrides.clear()
