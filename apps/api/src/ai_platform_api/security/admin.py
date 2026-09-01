"""Tier 3 — Admin Context (Triple-gated).

Gate 1: Valid Supabase JWT (PyJWT offline verification via get_current_user).
Gate 2: app_metadata.platform_role == "platform_admin" (user-uneditable claim).
Gate 3: Service role client (bypasses RLS for platform-wide analytics/management).
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from supabase import Client

from ai_platform_api.clients.supabase import get_admin_client
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user

PLATFORM_ADMIN_ROLE = "platform_admin"


class AdminContext:
    """Request-scoped context for Tier 3 admin endpoints.

    Attributes:
        user: The authenticated platform admin identity.
        db: Service role Supabase client — bypasses RLS for cross-tenant operations.
    """

    __slots__ = ("db", "user")

    def __init__(self, user: AuthenticatedUser, db: Client) -> None:
        self.user = user
        self.db = db


async def get_admin_context(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AdminContext:
    """Triple-gated admin authorization.

    Ensures only users with platform_admin role in app_metadata can access
    the service role client for administrative operations.
    """
    platform_role = user.app_metadata.get("platform_role")

    if platform_role != PLATFORM_ADMIN_ROLE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient privileges: platform admin role required",
        )

    return AdminContext(
        user=user,
        db=get_admin_client(),  # Bypasses RLS
    )
