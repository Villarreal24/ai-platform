"""Workspace schemas and shared business-setting validators."""

import re
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CURRENCY_PATTERN = re.compile(r"^[A-Z]{3}$")
LOCALE_PATTERN = re.compile(r"^[a-z]{2}(?:-[A-Z]{2})?$")


def validate_iana_timezone(value: str) -> str:
    """Validate that a timezone string is a known IANA timezone."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Timezone must not be empty")
    try:
        ZoneInfo(cleaned)
    except ZoneInfoNotFoundError as exc:
        raise ValueError(f"Invalid IANA timezone: {cleaned}") from exc
    return cleaned


def normalize_currency_code(value: str) -> str:
    """Normalize and validate an ISO 4217 3-letter currency code."""
    cleaned = value.strip().upper()
    if not CURRENCY_PATTERN.match(cleaned):
        raise ValueError("Currency must be a 3-letter uppercase ISO 4217 code")
    return cleaned


def validate_locale_code(value: str) -> str:
    """Normalize and validate a BCP-47 short locale string (e.g., es-MX, en)."""
    cleaned = value.strip()
    if "-" in cleaned:
        lang, region = cleaned.split("-", 1)
        cleaned = f"{lang.lower()}-{region.upper()}"
    else:
        cleaned = cleaned.lower()
    if not LOCALE_PATTERN.match(cleaned):
        raise ValueError("Locale must match 'll' or 'll-RR' (e.g., es-MX)")
    return cleaned


class WorkspaceResponse(BaseModel):
    """Tenant workspace details returned to authenticated members."""

    id: str = Field(description="Workspace unique identifier", examples=["ws-uuid-1"])
    slug: str | None = Field(
        default=None,
        description="Unique URL-safe business identifier",
        examples=["barberia-piloto"],
    )
    name: str = Field(description="Workspace human-readable name", examples=["Barberia Centro"])
    plan: str = Field(default="starter", description="Subscription plan (starter/pro)")
    role: str = Field(default="owner", description="Current user role in the workspace")
    is_active: bool = Field(default=True, description="Active subscription flag")
    timezone: str = Field(
        default="America/Mexico_City",
        description="IANA timezone for scheduling and assistant replies",
        examples=["America/Mexico_City"],
    )
    currency: str = Field(
        default="MXN",
        description="ISO 4217 3-letter currency code",
        examples=["MXN"],
    )
    locale: str = Field(
        default="es-MX",
        description="Default business language/locale",
        examples=["es-MX"],
    )
    ai_interactions_used: int = Field(
        default=0, description="Count of AI interactions consumed"
    )
    ai_interactions_limit: int = Field(
        default=400, description="Monthly AI interactions limit"
    )
    suspended_at: datetime | str | None = Field(
        default=None, description="Timestamp when workspace was suspended"
    )
    suspended_reason: str | None = Field(
        default=None, description="Administrative reason for suspension"
    )
    created_at: datetime | str | None = None


class WorkspaceSettingsUpdate(BaseModel):
    """Minimum business settings editable by workspace owner or admin."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(
        default=None,
        min_length=2,
        max_length=120,
        description="Business display name",
        examples=["Barberia El Catrin"],
    )
    timezone: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        description="IANA timezone identifier",
        examples=["America/Mexico_City"],
    )
    currency: str | None = Field(
        default=None,
        min_length=3,
        max_length=3,
        description="ISO 4217 3-letter currency code",
        examples=["MXN"],
    )
    locale: str | None = Field(
        default=None,
        min_length=2,
        max_length=16,
        description="Language/locale code (ll or ll-RR)",
        examples=["es-MX"],
    )

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 non-whitespace characters")
        return cleaned

    @field_validator("timezone")
    @classmethod
    def _validate_tz(cls, value: str | None) -> str | None:
        return validate_iana_timezone(value) if value is not None else None

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str | None) -> str | None:
        return normalize_currency_code(value) if value is not None else None

    @field_validator("locale")
    @classmethod
    def _validate_locale(cls, value: str | None) -> str | None:
        return validate_locale_code(value) if value is not None else None

    @model_validator(mode="after")
    def _require_at_least_one_field(self) -> WorkspaceSettingsUpdate:
        if all(
            v is None for v in (self.name, self.timezone, self.currency, self.locale)
        ):
            raise ValueError("At least one setting field must be provided")
        return self
