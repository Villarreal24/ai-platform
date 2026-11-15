"""Tier 1 — Tenant Context (PostgreSQL RLS enforced).

Dependency for user-facing tenant endpoints. The db client in TenantContext
uses the user's JWT via postgrest.auth(jwt), ensuring PostgreSQL RLS policies
are the definitive security barrier.
"""

from typing import Annotated, Any

from fastapi import Depends

from ai_platform_api.clients.supabase import get_admin_client, get_user_client
from ai_platform_api.config import settings
from ai_platform_api.errors import ForbiddenException
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user
from ai_platform_api.services.tenant_resolution import resolve_tenant_membership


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

    Uses `settings.allow_auto_provisioning` to switch between closed invite-only
    pilot resolution (default) and race-safe JIT auto-provisioning.
    """
    admin = get_admin_client()
    workspace_id, workspace_name, role = resolve_tenant_membership(
        admin,
        user,
        allow_auto_provisioning=settings.allow_auto_provisioning,
    )

    return TenantContext(
        workspace_id=workspace_id,
        workspace_name=workspace_name,
        role=role,
        user=user,
        db=get_user_client(user.access_token),
    )


async def require_workspace_owner_or_admin(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> TenantContext:
    """Enforce owner/admin workspace role before mutating business settings."""
    if ctx.role not in ("owner", "admin"):
        raise ForbiddenException(
            code="insufficient_workspace_role",
            message="Only workspace owner or admin can perform this operation",
        )
    return ctx
