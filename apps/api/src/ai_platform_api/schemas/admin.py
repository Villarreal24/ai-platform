"""Admin platform analytics, provisioning, and workspace lifecycle schemas."""

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from ai_platform_api.schemas.workspace import (
    normalize_currency_code,
    validate_iana_timezone,
    validate_locale_code,
)

SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$")


class PlatformAnalytics(BaseModel):
    total_workspaces: int = Field(default=0, description="Total workspaces registered")
    total_bookings: int = Field(
        default=0, description="Total platform bookings across all tenants"
    )
    total_clients: int = Field(
        default=0, description="Total platform clients across all tenants"
    )
    total_ai_interactions: int = Field(
        default=0, description="Total AI interactions consumed"
    )


class AdminWorkspaceSummary(BaseModel):
    """Typed workspace representation returned by Tier 3 admin endpoints."""

    id: str = Field(description="Workspace UUID")
    slug: str | None = Field(default=None, description="Unique business slug")
    name: str = Field(description="Business name")
    plan: str = Field(default="starter", description="Subscription plan")
    is_active: bool = Field(default=True, description="Whether business is active")
    timezone: str = Field(
        default="America/Mexico_City", description="IANA business timezone"
    )
    currency: str = Field(default="MXN", description="ISO 4217 currency code")
    locale: str = Field(default="es-MX", description="Business locale")
    ai_interactions_used: int = Field(default=0, description="Monthly usage counter")
    ai_interactions_limit: int = Field(default=400, description="Monthly usage limit")
    suspended_at: datetime | str | None = Field(
        default=None, description="Suspension timestamp if suspended"
    )
    suspended_reason: str | None = Field(
        default=None, description="Suspension reason if suspended"
    )
    created_at: datetime | str | None = None


class WorkspaceProvisionRequest(BaseModel):
    """Repeat-safe request to provision/configure a pilot business and its owner."""

    model_config = ConfigDict(extra="forbid")

    slug: str = Field(
        description="Natural idempotency key for the business (lowercase alphanumeric + hyphens)",
        examples=["barberia-piloto-cdmx"],
    )
    name: str = Field(
        min_length=2,
        max_length=120,
        description="Business display name",
        examples=["Barberia Piloto CDMX"],
    )
    owner_email: EmailStr = Field(
        description="Email address of the business owner",
        examples=["owner@barberia.mx"],
    )
    plan: Literal["starter", "pro"] = Field(
        default="starter", description="Workspace subscription tier"
    )
    ai_interactions_limit: int = Field(
        default=400, ge=0, le=1_000_000, description="Monthly AI interaction cap"
    )
    timezone: str = Field(
        default="America/Mexico_City",
        description="IANA timezone required by scheduling and assistant modules",
        examples=["America/Mexico_City"],
    )
    currency: str = Field(
        default="MXN",
        min_length=3,
        max_length=3,
        description="ISO 4217 3-letter currency code",
        examples=["MXN"],
    )
    locale: str = Field(
        default="es-MX",
        description="Business locale code",
        examples=["es-MX"],
    )
    is_active: bool = Field(
        default=True, description="Initial active state of the provisioned workspace"
    )
    send_invite_email: bool = Field(
        default=False,
        description="When true and owner has no auth.users record, trigger Supabase Auth email invite",
    )
    reconcile_empty_personal_workspace: bool = Field(
        default=True,
        description="Cleanly remove an owner's empty legacy auto-provisioned workspace on attachment",
    )

    @field_validator("slug")
    @classmethod
    def _validate_slug(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not SLUG_PATTERN.match(cleaned):
            raise ValueError(
                "Slug must be 3-64 chars, lowercase alphanumeric or hyphens, starting/ending with alphanumeric"
            )
        return cleaned

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 non-whitespace characters")
        return cleaned

    @field_validator("owner_email")
    @classmethod
    def _normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("timezone")
    @classmethod
    def _validate_tz(cls, value: str) -> str:
        return validate_iana_timezone(value)

    @field_validator("currency")
    @classmethod
    def _validate_currency(cls, value: str) -> str:
        return normalize_currency_code(value)

    @field_validator("locale")
    @classmethod
    def _validate_locale(cls, value: str) -> str:
        return validate_locale_code(value)


class WorkspaceProvisionResponse(BaseModel):
    """Result of an idempotent business provisioning operation."""

    workspace: AdminWorkspaceSummary
    created: bool = Field(
        description="True when a new workspace was created; False when an existing slug was updated"
    )
    owner_email: str = Field(description="Normalized email bound as workspace owner")
    owner_user_id: str | None = Field(
        default=None, description="Resolved auth.users UUID if owner account already exists"
    )
    invitation_status: Literal[
        "active_member", "pending_invitation", "invited_via_email"
    ] = Field(description="Outcome of owner membership / invitation binding")
    reconciled_orphan_workspace_id: str | None = Field(
        default=None,
        description="ID of empty legacy auto-provisioned workspace removed during reconciliation",
    )


class WorkspaceStatusUpdateRequest(BaseModel):
    """Request to activate or suspend a business workspace."""

    model_config = ConfigDict(extra="forbid")

    is_active: bool = Field(description="Target active status")
    reason: str | None = Field(
        default=None,
        max_length=500,
        description="Optional operational reason for suspension or reactivation",
        examples=["Pilot paused by founder"],
    )

    @field_validator("reason")
    @classmethod
    def _clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None
