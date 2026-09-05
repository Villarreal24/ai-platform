"""Tier 1 — Tenant Context (PostgreSQL RLS enforced).

Dependency for user-facing tenant endpoints. The db client in TenantContext
uses the user's JWT via postgrest.auth(jwt), ensuring PostgreSQL RLS policies
are the definitive security barrier.
"""

from typing import Annotated, Any

from fastapi import Depends, HTTPException, status

from ai_platform_api.clients.supabase import get_admin_client, get_user_client
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user


class TenantContext:
    """Request-scoped context for Tier 1 tenant endpoints.

    Attributes:
        workspace_id: The resolved workspace UUID.
        workspace_name: Human-readable workspace name.
        role: User's role in the workspace (owner/admin/member).
        user: The authenticated user identity.
        db: PostgREST Supabase client authenticated with user JWT (RLS enforced).
    """

    __slots__ = ("db", "role", "user", "workspace_id", "workspace_name")

    def __init__(
        self,
        workspace_id: str,
        workspace_name: str,
        role: str,
        user: AuthenticatedUser,
        db: Any,
    ) -> None:
        self.workspace_id = workspace_id
        self.workspace_name = workspace_name
        self.role = role
        self.user = user
        self.db = db


async def get_tenant_context(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> TenantContext:
    """Resolve workspace membership and return a tenant-scoped context.

    1. Looks up workspace_members for the user using the admin client.
    2. If no membership exists, auto-provisions a new workspace + owner member.
    3. Returns TenantContext with a USER-SCOPED Supabase client (RLS enforced).
    """
    admin = get_admin_client()

    # Lookup membership
    result = (
        admin.table("workspace_members")
        .select("workspace_id, role, workspaces(id, name, plan, is_active)")
        .eq("user_id", user.user_id)
        .limit(1)
        .execute()
    )

    if result.data and len(result.data) > 0:
        membership = result.data[0]
        ws = membership.get("workspaces") or {}

        if not ws.get("is_active", True):
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Workspace subscription is inactive",
            )

        return TenantContext(
            workspace_id=str(ws.get("id", membership.get("workspace_id", ""))),
            workspace_name=str(ws.get("name", "Workspace")),
            role=str(membership.get("role", "member")),
            user=user,
            db=get_user_client(user.access_token),  # RLS enforced
        )

    # Auto-provisioning flow for first-time login
    ws_name = f"{user.email}'s workspace" if user.email else "My Workspace"
    ws_result = admin.table("workspaces").insert({"name": ws_name}).execute()
    new_ws = ws_result.data[0]
    new_ws_id = str(new_ws["id"])

    admin.table("workspace_members").insert(
        {
            "workspace_id": new_ws_id,
            "user_id": user.user_id,
            "role": "owner",
        }
    ).execute()

    return TenantContext(
        workspace_id=new_ws_id,
        workspace_name=str(new_ws.get("name", ws_name)),
        role="owner",
        user=user,
        db=get_user_client(user.access_token),  # RLS enforced
    )
