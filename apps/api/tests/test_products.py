"""Public contract tests for the consultation-only product catalog."""

from collections.abc import Iterator
from runpy import run_module
from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient
from main import app
from postgrest.exceptions import APIError

from ai_platform_api.config import settings
from ai_platform_api.schemas.product import ProductCreate
from ai_platform_api.security.dependencies import TenantContext, get_tenant_context
from ai_platform_api.security.jwt import AuthenticatedUser
from ai_platform_api.services.product_catalog import create_product


def test_product_openapi_documents_error_envelopes() -> None:
    operations = app.openapi()["paths"]["/products/"]
    for operation, codes in (
        ("get", ("401", "403", "422")),
        ("post", ("401", "403", "409", "422")),
    ):
        for code in codes:
            schema = operations[operation]["responses"][code]["content"][
                "application/json"
            ]["schema"]
            assert schema["$ref"].endswith("/ApiErrorResponse")


CatalogContext = tuple[TenantContext, MagicMock]
PYTHON_WHITESPACE = tuple(
    chr(codepoint) for codepoint in range(0x3001) if chr(codepoint).isspace()
)


@pytest.fixture
def catalog_context() -> Iterator[CatalogContext]:
    db = MagicMock()
    query = db.table.return_value
    for method in ("select", "insert", "update", "eq", "is_", "order", "limit"):
        getattr(query, method).return_value = query
    query.execute.return_value = MagicMock(data=[])
    ctx = TenantContext(
        workspace_id="workspace-1",
        workspace_name="Test business",
        role="owner",
        user=AuthenticatedUser(
            user_id="user-1", email="owner@example.com", access_token="token"
        ),
        db=db,
    )
    app.dependency_overrides[get_tenant_context] = lambda: ctx
    yield ctx, query
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_product_facts_only_offer_active_products(
    catalog_context: CatalogContext,
) -> None:
    _, query = catalog_context
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/products/", params={"active_only": "true"})
    assert response.status_code == 200
    assert response.json()["data"] == []
    query.eq.assert_any_call("workspace_id", "workspace-1")
    query.eq.assert_any_call("is_active", True)


@pytest.mark.asyncio
async def test_product_create_requires_idempotency_key(
    catalog_context: CatalogContext,
) -> None:
    ctx, query = catalog_context
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/products/", json={"name": "Shampoo", "price": 20, "currency": "MXN"}
        )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert response.json()["error"]["message"] == "Request validation failed"
    query.insert.assert_not_called()
    ctx.db.rpc.assert_not_called()


@pytest.mark.asyncio
async def test_root_redirect_contract() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "/docs"
    assert response.content == b""


@pytest.mark.asyncio
async def test_root_returns_service_info_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    production_app = run_module("main")["app"]
    async with AsyncClient(
        transport=ASGITransport(app=production_app), base_url="http://test"
    ) as client:
        response = await client.get("/", follow_redirects=False)
        docs = await client.get("/docs")
    assert response.status_code == 200
    assert response.json() == {"service": "ai-platform-api"}
    assert "location" not in response.headers
    assert docs.status_code == 404


def test_product_openapi_fields_have_descriptions_and_examples() -> None:
    schemas = app.openapi()["components"]["schemas"]
    for model in ("ProductCreate", "ProductUpdate"):
        for name in ("name", "description", "price", "currency", "is_active"):
            field = schemas[model]["properties"][name]
            assert field.get("description"), f"{model}.{name} missing description"
            assert field.get("examples"), f"{model}.{name} missing examples"


@pytest.mark.asyncio
async def test_product_create_passes_key_and_normalized_payload_to_atomic_operation(
    catalog_context: CatalogContext,
) -> None:
    ctx, _ = catalog_context
    row = {
        "id": "11111111-1111-4111-8111-111111111111",
        "workspace_id": "workspace-1",
        "name": "Shampoo",
        "description": None,
        "price": 20,
        "currency": "MXN",
        "is_active": True,
    }
    ctx.db.rpc.return_value.execute.return_value.data = row
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/products/",
            headers={"Idempotency-Key": "create-1"},
            json={"name": "  Shampoo  ", "price": 20, "currency": "mxn"},
        )
    assert response.status_code == 201
    params = ctx.db.rpc.call_args.args[1]
    assert params["p_key"] == "create-1"
    assert params["p_workspace_id"] == "workspace-1"
    assert params["p_payload"]["name"] == "Shampoo"
    assert params["p_payload"]["currency"] == "MXN"


@pytest.mark.asyncio
async def test_product_create_and_patch_validate_normalized_lengths(
    catalog_context: CatalogContext,
) -> None:
    ctx, query = catalog_context
    canonical = {"name": "n" * 120, "description": "d" * 1000, "currency": "MXN"}
    padded = {field: f" {value} " for field, value in canonical.items()}
    product_id = "11111111-1111-4111-8111-111111111111"
    row = {
        "id": product_id,
        "workspace_id": ctx.workspace_id,
        **canonical,
        "price": 1,
        "is_active": True,
    }
    ctx.db.rpc.return_value.execute.return_value.data = row
    query.execute.return_value.data = [row]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        created = await client.post(
            "/products/",
            headers={"Idempotency-Key": "padded-boundary"},
            json={**padded, "price": 1},
        )
        updated = await client.patch(f"/products/{product_id}", json=padded)
    assert (created.status_code, updated.status_code) == (201, 200)
    for response in (created, updated):
        assert response.json()["ok"] is True
        assert {field: response.json()["data"][field] for field in canonical} == canonical
    ctx.db.rpc.assert_called_once_with(
        "create_product_idempotent",
        {
            "p_workspace_id": ctx.workspace_id,
            "p_key": "padded-boundary",
            "p_payload": {**canonical, "price": 1, "is_active": True},
        },
    )
    query.update.assert_called_once_with(canonical)


@pytest.mark.asyncio
async def test_product_create_rejects_reused_key_with_different_payload(
    catalog_context: CatalogContext,
) -> None:
    ctx, _ = catalog_context
    ctx.db.rpc.return_value.execute.side_effect = APIError(
        {"message": "product_idempotency_conflict", "code": "P0001"}
    )
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/products/",
            headers={"Idempotency-Key": "create-1"},
            json={"name": "Different", "price": 20, "currency": "MXN"},
        )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "idempotency_key_conflict"


@pytest.mark.parametrize(
    ("sqlstate", "rpc_message", "expected_status"),
    [
        ("42501", "insufficient_workspace_role", 403),
        ("42501", "unrelated_permission_denied", 500),
        ("P0001", "insufficient_workspace_role", 500),
    ],
)
@pytest.mark.asyncio
async def test_product_create_maps_only_exact_rpc_role_denial(
    catalog_context: CatalogContext,
    sqlstate: str,
    rpc_message: str,
    expected_status: int,
) -> None:
    ctx, _ = catalog_context
    ctx.db.rpc.return_value.execute.side_effect = APIError(
        {"message": rpc_message, "code": sqlstate}
    )
    async with AsyncClient(
        transport=ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        response = await client.post(
            "/products/",
            headers={"Idempotency-Key": "role-denial"},
            json={"name": "Shampoo", "price": 20, "currency": "MXN"},
        )
    assert response.status_code == expected_status
    if expected_status == 403:
        assert response.json() == {
            "ok": False,
            "data": None,
            "error": {
                "code": "insufficient_workspace_role",
                "message": "Only workspace owner or admin can perform this operation",
                "details": None,
            },
            "meta": None,
        }
    else:
        assert response.text == "Internal Server Error"
    ctx.db.rpc.return_value.execute.assert_called_once_with()


@pytest.mark.asyncio
async def test_product_create_rejects_invalid_price(
    catalog_context: CatalogContext,
) -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/products/",
            headers={"Idempotency-Key": "invalid"},
            json={"name": "Shampoo", "price": -1, "currency": "MXN"},
        )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


@pytest.mark.asyncio
async def test_product_create_requires_owner_or_admin(
    catalog_context: CatalogContext,
) -> None:
    ctx, _ = catalog_context
    ctx.role = "member"
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/products/",
            headers={"Idempotency-Key": "forbidden"},
            json={"name": "Shampoo", "price": 20, "currency": "MXN"},
        )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_create_and_deactivate_preserve_product_identity(
    catalog_context: CatalogContext,
) -> None:
    ctx, query = catalog_context
    product_id = "11111111-1111-4111-8111-111111111111"
    row = {
        "id": product_id,
        "workspace_id": "workspace-1",
        "name": "Shampoo",
        "description": None,
        "price": 20,
        "currency": "MXN",
        "is_active": True,
    }
    ctx.db.rpc.return_value.execute.return_value.data = row
    query.execute.return_value = MagicMock(data=[{**row, "is_active": False}])
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        created = await client.post(
            "/products/",
            headers={"Idempotency-Key": "create-and-retire"},
            json={"name": "  Shampoo  ", "price": 20, "currency": "mxn"},
        )
        retired = await client.patch(
            f"/products/{product_id}", json={"is_active": False}
        )
    assert created.status_code == 201
    assert created.json()["data"]["name"] == "Shampoo"
    assert created.json()["data"]["currency"] == "MXN"
    assert ctx.db.rpc.call_args.args[1]["p_workspace_id"] == "workspace-1"
    assert retired.status_code == 200
    assert retired.json()["data"]["id"] == product_id
    assert retired.json()["data"]["is_active"] is False
    assert query.update.call_args.args[0] == {"is_active": False}
    query.eq.assert_any_call("workspace_id", "workspace-1")


@pytest.mark.asyncio
@pytest.mark.parametrize("field", ["name", "price", "currency", "is_active"])
async def test_update_rejects_explicit_null_for_required_fields(
    catalog_context: CatalogContext, field: str
) -> None:
    _, query = catalog_context
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.patch(
            "/products/11111111-1111-4111-8111-111111111111", json={field: None}
        )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    query.update.assert_not_called()


@pytest.mark.asyncio
async def test_patch_allows_clearing_description(
    catalog_context: CatalogContext,
) -> None:
    _, query = catalog_context
    row = {
        "id": "11111111-1111-4111-8111-111111111111",
        "workspace_id": "workspace-1",
        "name": "Oil",
        "description": None,
        "price": 3,
        "currency": "MXN",
        "is_active": True,
    }
    query.execute.return_value = MagicMock(data=[row])
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.patch(
            f"/products/{row['id']}", json={"description": None}
        )
    assert response.status_code == 200
    assert response.json()["data"]["description"] is None
    assert query.update.call_args.args[0] == {"description": None}


@pytest.mark.asyncio
async def test_cross_workspace_or_unknown_product_returns_not_found(
    catalog_context: CatalogContext,
) -> None:
    _, query = catalog_context
    other_product = {
        "id": "11111111-1111-4111-8111-111111111111",
        "workspace_id": "workspace-2",
        "name": "Other workspace",
    }
    before = dict(other_product)
    filters: dict[str, object] = {}

    def apply_filter(field: str, value: object) -> MagicMock:
        filters[field] = value
        return query

    def execute_update() -> MagicMock:
        matches = all(
            other_product.get(field) == value for field, value in filters.items()
        )
        if matches:
            other_product.update(query.update.call_args.args[0])
        return MagicMock(data=[other_product] if matches else [])

    query.eq.side_effect = apply_filter
    query.execute.side_effect = execute_update
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.patch(
            "/products/11111111-1111-4111-8111-111111111111", json={"name": "New name"}
        )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "product_not_found"
    assert other_product == before


@pytest.mark.asyncio
async def test_product_management_list_includes_inactive_products(
    catalog_context: CatalogContext,
) -> None:
    _, query = catalog_context
    row = {
        "id": "11111111-1111-4111-8111-111111111111",
        "workspace_id": "workspace-1",
        "name": "Retired oil",
        "description": None,
        "price": 1,
        "currency": "MXN",
        "is_active": False,
    }
    query.execute.return_value.data = [row]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/products/")
    assert response.status_code == 200
    assert response.json()["data"][0]["is_active"] is False
    assert ("is_active", True) not in [call.args for call in query.eq.call_args_list]


@pytest.mark.asyncio
@pytest.mark.parametrize("body", [{}, []])
async def test_patch_rejects_empty_or_non_object_body(
    catalog_context: CatalogContext,
    body: dict[str, object] | list[object],
) -> None:
    _, query = catalog_context
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.patch(
            "/products/11111111-1111-4111-8111-111111111111",
            json=body,
        )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    query.update.assert_not_called()


def test_rpc_transport_failure_is_not_misreported_as_idempotency_conflict(
    catalog_context: CatalogContext,
) -> None:
    ctx, _ = catalog_context
    ctx.db.rpc.return_value.execute.side_effect = RuntimeError("database unavailable")
    with pytest.raises(RuntimeError, match="database unavailable"):
        create_product(
            ctx, ProductCreate(name="Oil", price=1, currency="MXN"), "transport-failure"
        )


@pytest.mark.parametrize(
    "error",
    [
        RuntimeError("product_idempotency_conflict"),
        APIError({"message": "product_idempotency_conflict", "code": "23505"}),
        APIError({"message": "prefix product_idempotency_conflict", "code": "P0001"}),
        APIError(
            {
                "message": "other",
                "code": "P0001",
                "details": "product_idempotency_conflict",
            }
        ),
    ],
)
def test_unexpected_rpc_errors_propagate_unchanged(
    catalog_context: CatalogContext, error: Exception
) -> None:
    ctx, _ = catalog_context
    ctx.db.rpc.return_value.execute.side_effect = error
    with pytest.raises(type(error)) as caught:
        create_product(ctx, ProductCreate(name="Oil", price=1, currency="MXN"), "key")
    assert caught.value is error


@pytest.mark.asyncio
@pytest.mark.parametrize("whitespace", PYTHON_WHITESPACE, ids=ascii)
async def test_product_content_python_strip_parity(
    catalog_context: CatalogContext, whitespace: str
) -> None:
    ctx, query = catalog_context
    product_id = "11111111-1111-4111-8111-111111111111"
    row = {
        "id": product_id,
        "workspace_id": "workspace-1",
        "name": "Oil",
        "description": None,
        "price": 1,
        "currency": "MXN",
        "is_active": True,
    }
    ctx.db.rpc.return_value.execute.return_value.data = row
    query.execute.return_value.data = [row]
    padding = whitespace * 2
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        for method, path in (
            ("POST", "/products/"),
            ("PATCH", f"/products/{product_id}"),
        ):
            invalid = await client.request(
                method,
                path,
                headers={"Idempotency-Key": "blank"},
                json={"name": padding, "price": 1, "currency": "MXN"},
            )
            assert invalid.status_code == 422
            assert invalid.json()["error"]["code"] == "validation_error"
        ctx.db.rpc.assert_not_called()
        query.update.assert_not_called()
        for description, expected in (
            (padding, None),
            (padding + "soft" + padding, "soft"),
        ):
            body = {
                "name": padding + "Oil" + padding,
                "description": description,
                "price": 1,
                "currency": "MXN",
            }
            created = await client.post(
                "/products/", headers={"Idempotency-Key": "normalized"}, json=body
            )
            assert created.status_code == 201
            payload = ctx.db.rpc.call_args.args[1]["p_payload"]
            assert payload["name"] == "Oil"
            assert payload["description"] == expected
            updated = await client.patch(f"/products/{product_id}", json=body)
            assert updated.status_code == 200
            assert query.update.call_args.args[0]["name"] == "Oil"
            assert query.update.call_args.args[0]["description"] == expected
