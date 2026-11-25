"""Input and output models for informational product facts."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic.json_schema import SkipJsonSchema

from ai_platform_api.schemas.service import (
    _clean_description,
    _validate_non_negative_price,
)
from ai_platform_api.schemas.workspace import normalize_currency_code


def _strip_product_text(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


def clean_name(value: str) -> str:
    """Normalize a product's display name."""
    value = value.strip()
    if not 2 <= len(value) <= 120:
        raise ValueError("Product name must contain 2 to 120 characters")
    return value


class ProductCreate(BaseModel):
    """New workspace-owned informational product."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(
        min_length=2,
        max_length=120,
        description="Product display name",
        examples=["Hair oil"],
    )
    description: str | None = Field(
        default=None,
        max_length=1000,
        description="Optional product description",
        examples=["Nourishing hair oil"],
    )
    price: float = Field(
        ge=0,
        le=99_999_999.99,
        description="Non-negative product price",
        examples=[25.0],
    )
    currency: str = Field(
        min_length=3,
        max_length=3,
        description="Three-letter currency code",
        examples=["MXN"],
    )
    is_active: bool = Field(
        default=True, description="Whether the product is active", examples=[True]
    )

    _strip_text = field_validator("name", "description", "currency", mode="before")(
        _strip_product_text
    )
    _name = field_validator("name")(clean_name)
    _description = field_validator("description")(_clean_description)
    _price = field_validator("price", mode="before")(_validate_non_negative_price)
    _currency = field_validator("currency")(normalize_currency_code)


class ProductUpdate(BaseModel):
    """Partial product edit; explicit null only clears the description."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def reject_null_fields(cls, value: object) -> object:
        if isinstance(value, dict):
            for name in ("name", "price", "currency", "is_active"):
                if name in value and value[name] is None:
                    raise ValueError(f"{name} cannot be null")
        return value

    name: str | SkipJsonSchema[None] = Field(
        default=None,
        min_length=2,
        max_length=120,
        description="Updated product display name",
        examples=["Hair oil"],
    )
    description: str | None = Field(
        default=None,
        max_length=1000,
        description="Updated description; null clears it",
        examples=["Nourishing hair oil"],
    )
    price: float | SkipJsonSchema[None] = Field(
        default=None,
        ge=0,
        le=99_999_999.99,
        description="Updated non-negative product price",
        examples=[25.0],
    )
    currency: str | SkipJsonSchema[None] = Field(
        default=None,
        min_length=3,
        max_length=3,
        description="Updated three-letter currency code",
        examples=["MXN"],
    )
    is_active: bool | SkipJsonSchema[None] = Field(
        default=None, description="Updated product activity status", examples=[True]
    )

    _strip_text = field_validator("name", "description", "currency", mode="before")(
        _strip_product_text
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return clean_name(value) if value is not None else None

    _description = field_validator("description")(_clean_description)

    @field_validator("price", mode="before")
    @classmethod
    def validate_price(cls, value: object) -> float | None:
        return _validate_non_negative_price(value) if value is not None else None

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str | None) -> str | None:
        return normalize_currency_code(value) if value is not None else None

    @model_validator(mode="after")
    def validate_patch(self) -> ProductUpdate:
        if not self.model_fields_set:
            raise ValueError("At least one product field is required")
        for name in ("name", "price", "currency", "is_active"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class ProductResponse(BaseModel):
    """Informational product belonging to a workspace."""

    id: str
    workspace_id: str
    name: str
    description: str | None
    price: float
    currency: str
    is_active: bool
    created_at: datetime | str | None = None
    updated_at: datetime | str | None = None
