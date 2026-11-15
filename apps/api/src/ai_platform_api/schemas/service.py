"""Service catalog Pydantic v2 schemas and input validators."""

import math
from datetime import datetime
from decimal import Decimal, InvalidOperation

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ai_platform_api.schemas.workspace import normalize_currency_code

MAX_SERVICE_PRICE = 99_999_999.99
MAX_SERVICE_DURATION_MINUTES = 1440


def _validate_non_bool_int(value: object) -> object:
    if value is True or value is False:
        raise ValueError("Duration must be an integer, not a boolean")
    return value


def _validate_non_negative_price(value: object) -> float:
    if value is True or value is False:
        raise ValueError("Price must be a number, not a boolean")
    try:
        numeric = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError) as exc:
        raise ValueError("Price must be a valid number") from exc
    if not math.isfinite(numeric):
        raise ValueError("Price must be finite")
    if numeric < 0:
        raise ValueError("Price must be greater than or equal to 0")
    if numeric > MAX_SERVICE_PRICE:
        raise ValueError(f"Price must not exceed {MAX_SERVICE_PRICE}")
    try:
        dec = Decimal(str(numeric))
    except InvalidOperation as exc:
        raise ValueError("Price must be a valid decimal") from exc
    exponent = dec.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -2:
        raise ValueError("Price supports at most 2 decimal places")
    return float(dec.quantize(Decimal("0.01")))


def _clean_service_name(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < 2:
        raise ValueError("Service name must be at least 2 non-whitespace characters")
    if len(cleaned) > 120:
        raise ValueError("Service name must not exceed 120 characters")
    return cleaned


def _clean_description(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 1000:
        raise ValueError("Description must not exceed 1000 characters")
    return cleaned


class ServiceCreate(BaseModel):
    """Payload to create a new service in the current business catalog."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(
        min_length=2,
        max_length=120,
        description="Display name of the service",
        examples=["Corte Clasico"],
    )
    description: str | None = Field(
        default=None,
        max_length=1000,
        description="Optional customer-facing service description",
        examples=["Corte con tijera y maquina con lavado incluido"],
    )
    price: float = Field(
        ge=0,
        le=MAX_SERVICE_PRICE,
        description="Non-negative service price in the service currency",
        examples=[250.0],
    )
    currency: str | None = Field(
        default=None,
        min_length=3,
        max_length=3,
        description="ISO 4217 3-letter currency code; defaults to workspace currency when omitted",
        examples=["MXN"],
    )
    duration_minutes: int = Field(
        gt=0,
        le=MAX_SERVICE_DURATION_MINUTES,
        description="Positive service duration in minutes (1-1440)",
        examples=[30],
    )
    is_active: bool = Field(
        default=True,
        description="Whether the service is initially active for scheduling and AI answers",
    )

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        return _clean_service_name(value)

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        return _clean_description(value)

    @field_validator("price", mode="before")
    @classmethod
    def _validate_price(cls, value: object) -> float:
        return _validate_non_negative_price(value)

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str | None) -> str | None:
        return normalize_currency_code(value) if value is not None else None

    @field_validator("duration_minutes", mode="before")
    @classmethod
    def _validate_duration(cls, value: object) -> object:
        return _validate_non_bool_int(value)


class ServiceUpdate(BaseModel):
    """Partial update payload for an existing non-retired service."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(
        default=None,
        min_length=2,
        max_length=120,
        description="Updated display name of the service",
        examples=["Corte + Barba"],
    )
    description: str | None = Field(
        default=None,
        max_length=1000,
        description="Updated description (null clears the description)",
    )
    price: float | None = Field(
        default=None,
        ge=0,
        le=MAX_SERVICE_PRICE,
        description="Updated non-negative price",
        examples=[300.0],
    )
    currency: str | None = Field(
        default=None,
        min_length=3,
        max_length=3,
        description="Updated ISO 4217 3-letter currency code",
        examples=["MXN"],
    )
    duration_minutes: int | None = Field(
        default=None,
        gt=0,
        le=MAX_SERVICE_DURATION_MINUTES,
        description="Updated positive duration in minutes (1-1440)",
        examples=[45],
    )
    is_active: bool | None = Field(
        default=None,
        description="Toggle active availability without soft-retiring",
    )

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        return _clean_service_name(value) if value is not None else None

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        return _clean_description(value)

    @field_validator("price", mode="before")
    @classmethod
    def _validate_price(cls, value: object) -> float | None:
        return _validate_non_negative_price(value) if value is not None else None

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str | None) -> str | None:
        return normalize_currency_code(value) if value is not None else None

    @field_validator("duration_minutes", mode="before")
    @classmethod
    def _validate_duration(cls, value: object) -> object:
        return _validate_non_bool_int(value) if value is not None else None

    @model_validator(mode="after")
    def _validate_patch_payload(self) -> ServiceUpdate:
        if not self.model_fields_set:
            raise ValueError("At least one service field must be provided")
        for field_name in (
            "name",
            "price",
            "currency",
            "duration_minutes",
            "is_active",
        ):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class ServiceResponse(BaseModel):
    """Service catalog entry owned by a tenant workspace."""

    id: str = Field(description="Service UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    name: str = Field(description="Service name")
    description: str | None = Field(default=None, description="Optional description")
    price: float = Field(description="Service price")
    currency: str = Field(description="ISO 4217 3-letter currency code")
    duration_minutes: int = Field(description="Duration in minutes")
    is_active: bool = Field(description="Active status")
    deleted_at: datetime | str | None = Field(
        default=None,
        description="Soft-retirement timestamp when retired; null while non-retired",
    )
    created_at: datetime | str | None = None
    updated_at: datetime | str | None = None
