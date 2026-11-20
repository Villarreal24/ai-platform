import pytest
from pydantic import ValidationError

from ai_platform_api.schemas.product import ProductUpdate
from main import app


def test_update_openapi_nullability_matches_runtime() -> None:
    properties = app.openapi()["components"]["schemas"]["ProductUpdate"]["properties"]
    for field in ("name", "price", "currency", "is_active"):
        assert not any(
            branch.get("type") == "null"
            for branch in properties[field].get("anyOf", [])
        )
        with pytest.raises(ValidationError):
            ProductUpdate(**{field: None})
    assert any(
        branch.get("type") == "null" for branch in properties["description"]["anyOf"]
    )
    assert ProductUpdate(description=None).description is None


@pytest.mark.parametrize("character", ["\u180e", "\u200b", "\ufeff"])
def test_product_update_preserves_non_python_whitespace(character: str) -> None:
    value = character + "Oil" + character
    product = ProductUpdate(name=value, description=value)
    assert product.name == value
    assert product.description == value
