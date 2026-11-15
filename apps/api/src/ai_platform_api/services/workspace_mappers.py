"""Shared workspace row mappers and audit helpers."""

from typing import Any

from supabase import Client

from ai_platform_api.schemas.admin import AdminWorkspaceSummary
from ai_platform_api.schemas.workspace import WorkspaceResponse

WORKSPACE_SELECT_COLUMNS = (
    "id, slug, name, plan, is_active, timezone, currency, locale, "
    "ai_interactions_used, ai_interactions_limit, suspended_at, suspended_reason, created_at"
)


def row_to_admin_workspace(row: dict[str, Any]) -> AdminWorkspaceSummary:
    """Map a database workspace row to `AdminWorkspaceSummary`."""
    return AdminWorkspaceSummary(
        id=str(row["id"]),
        slug=row.get("slug"),
        name=str(row.get("name", "")),
        plan=str(row.get("plan") or "starter"),
        is_active=bool(row.get("is_active", True)),
        timezone=str(row.get("timezone") or "America/Mexico_City"),
        currency=str(row.get("currency") or "MXN"),
        locale=str(row.get("locale") or "es-MX"),
        ai_interactions_used=int(row.get("ai_interactions_used") or 0),
        ai_interactions_limit=int(row.get("ai_interactions_limit") or 400),
        suspended_at=row.get("suspended_at"),
        suspended_reason=row.get("suspended_reason"),
        created_at=row.get("created_at"),
    )


def row_to_workspace_response(row: dict[str, Any], role: str) -> WorkspaceResponse:
    """Map a database workspace row to `WorkspaceResponse`."""
    return WorkspaceResponse(
        id=str(row["id"]),
        slug=row.get("slug"),
        name=str(row.get("name", "")),
        plan=str(row.get("plan") or "starter"),
        role=role,
        is_active=bool(row.get("is_active", True)),
        timezone=str(row.get("timezone") or "America/Mexico_City"),
        currency=str(row.get("currency") or "MXN"),
        locale=str(row.get("locale") or "es-MX"),
        ai_interactions_used=int(row.get("ai_interactions_used") or 0),
        ai_interactions_limit=int(row.get("ai_interactions_limit") or 400),
        suspended_at=row.get("suspended_at"),
        suspended_reason=row.get("suspended_reason"),
        created_at=row.get("created_at"),
    )


def mask_email(email: str) -> str:
    """Mask local part of an email before recording audit telemetry."""
    local, _, domain = email.partition("@")
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}" if domain else "***"


def extract_scalar_uuid(data: Any) -> str | None:
    """Normalize scalar UUID output from PostgREST RPC calls."""
    if isinstance(data, str) and data:
        return data
    if isinstance(data, list) and data:
        first = data[0]
        if isinstance(first, str) and first:
            return first
        if isinstance(first, dict):
            val = next(iter(first.values()), None)
            return str(val) if val else None
    return None


def record_admin_audit(
    admin: Client,
    workspace_id: str,
    event_type: str,
    message: str,
    metadata: dict[str, str | bool | None],
) -> None:
    """Persist a versioned (`schema_version=1.0`) admin audit event."""
    admin.table("ai_events").insert(
        {
            "workspace_id": workspace_id,
            "type": event_type,
            "message": message,
            "metadata": {"schema_version": "1.0", **metadata},
        }
    ).execute()
