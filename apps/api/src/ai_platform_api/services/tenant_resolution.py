"""Tenant membership resolution with closed-pilot invitation claim and FF switch."""

from typing import Any

from fastapi import HTTPException, status
from supabase import Client

from ai_platform_api.errors import AppException, ForbiddenException
from ai_platform_api.security.jwt import AuthenticatedUser


def _raise_if_inactive(is_active: bool) -> None:
    """Enforce active subscription gate (HTTP 402) for Tier 1 tenant access."""
    if not is_active:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Workspace subscription is inactive",
        )


def _extract_rpc_row(data: Any) -> dict[str, Any] | None:
    """Normalize PostgREST table-returning RPC output into a single row dict."""
    if isinstance(data, list) and len(data) > 0 and isinstance(data[0], dict):
        return data[0]
    if isinstance(data, dict):
        return data
    return None


def resolve_tenant_membership(
    admin: Client,
    user: AuthenticatedUser,
    *,
    allow_auto_provisioning: bool,
) -> tuple[str, str, str]:
    """Resolve `(workspace_id, workspace_name, role)` for an authenticated user.

    Resolution order:
    1. Existing row in `workspace_members` (with active workspace gate).
    2. Pending invitation in `workspace_invitations` matched by verified email.
    3. Feature-flagged fallback (`allow_auto_provisioning`):
       - False (default closed pilot): fail with 403 `workspace_not_provisioned`.
       - True (future open SaaS): race-safe JIT workspace provisioning via RPC.
    """
    result = (
        admin.table("workspace_members")
        .select("workspace_id, role, workspaces(id, name, plan, is_active)")
        .eq("user_id", user.user_id)
        .order("created_at")
        .limit(1)
        .execute()
    )

    if result.data and len(result.data) > 0:
        membership = result.data[0]
        ws = membership.get("workspaces") or {}
        _raise_if_inactive(bool(ws.get("is_active", True)))
        return (
            str(ws.get("id", membership.get("workspace_id", ""))),
            str(ws.get("name", "Workspace")),
            str(membership.get("role", "member")),
        )

    normalized_email = (user.email or "").strip().lower()
    if normalized_email:
        claim_res = admin.rpc(
            "claim_workspace_invitation",
            {"p_user_id": user.user_id, "p_email": normalized_email},
        ).execute()
        claimed = _extract_rpc_row(claim_res.data)
        if claimed:
            _raise_if_inactive(bool(claimed.get("is_active", True)))
            return (
                str(claimed.get("workspace_id", "")),
                str(claimed.get("workspace_name", "Workspace")),
                str(claimed.get("role", "owner")),
            )

    if not allow_auto_provisioning:
        raise ForbiddenException(
            code="workspace_not_provisioned",
            message="Access requires a workspace invitation for your email address",
        )

    provision_res = admin.rpc(
        "ensure_auto_provisioned_workspace",
        {"p_user_id": user.user_id, "p_email": normalized_email},
    ).execute()
    provisioned = _extract_rpc_row(provision_res.data)
    if not provisioned:
        raise AppException(
            code="auto_provisioning_failed",
            message="Failed to auto-provision workspace",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    _raise_if_inactive(bool(provisioned.get("is_active", True)))
    return (
        str(provisioned.get("workspace_id", "")),
        str(provisioned.get("workspace_name", "My Workspace")),
        str(provisioned.get("role", "owner")),
    )
