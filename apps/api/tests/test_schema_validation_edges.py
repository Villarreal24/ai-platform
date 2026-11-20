"""Boundary cases for public catalog and workspace input schemas."""

import pytest
from pydantic import ValidationError

from ai_platform_api.schemas.product import ProductCreate
from ai_platform_api.schemas.service import ServiceCreate
from ai_platform_api.schemas.workspace import WorkspaceSettingsUpdate


@pytest.mark.parametrize(
    ("price", "message"),
    [(float("inf"), "Price must be finite"), (100_000_000, "Price must not exceed")],
)
def test_product_price_must_be_finite_and_fit_the_catalog_column(
    price: float,
    message: str,
) -> None:
    with pytest.raises(ValidationError, match=message) as exc:
        ProductCreate.model_validate({"name": "Oil", "price": price, "currency": "MXN"})
    assert [error["loc"] for error in exc.value.errors()] == [("price",)]


def test_service_name_must_not_be_only_whitespace() -> None:
    with pytest.raises(ValidationError, match="Service name must be at least 2") as exc:
        ServiceCreate.model_validate({"name": "  ", "price": 1, "duration_minutes": 15})
    assert [error["loc"] for error in exc.value.errors()] == [("name",)]


@pytest.mark.parametrize(
    ("payload", "field", "message"),
    [
        ({"timezone": "  "}, "timezone", "Timezone must not be empty"),
        ({"name": "  "}, "name", "Name must be at least 2 non-whitespace characters"),
    ],
)
def test_workspace_settings_reject_blank_values(
    payload: dict[str, str],
    field: str,
    message: str,
) -> None:
    with pytest.raises(ValidationError, match=message) as exc:
        WorkspaceSettingsUpdate.model_validate(payload)
    assert [error["loc"] for error in exc.value.errors()] == [(field,)]


def test_workspace_settings_allow_updating_currency_without_a_name() -> None:
    settings = WorkspaceSettingsUpdate.model_validate({"name": None, "currency": "mxn"})
    assert settings.model_dump(exclude_none=True) == {"currency": "MXN"}
