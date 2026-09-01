"""Offline JWT verification for Supabase Auth — shared across tiers.

Verifies Supabase JWTs using PyJWT with the project's JWT secret (HS256).
No network call — fast and stateless.
"""

from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ai_platform_api.config import settings

security = HTTPBearer()


class AuthenticatedUser:
    """Verified user identity extracted from a Supabase JWT.

    Attributes:
        user_id: The `sub` claim — maps to auth.users.id.
        email: The user's email from the JWT.
        access_token: The raw JWT string (needed for user-scoped Supabase client).
        app_metadata: The `app_metadata` claim (contains platform_role if set).
        user_metadata: The `user_metadata` claim.
    """

    __slots__ = ("access_token", "app_metadata", "email", "user_id", "user_metadata")

    def __init__(
        self,
        user_id: str,
        email: str,
        access_token: str,
        app_metadata: dict[str, Any] | None = None,
        user_metadata: dict[str, Any] | None = None,
    ) -> None:
        self.user_id = user_id
        self.email = email
        self.access_token = access_token
        self.app_metadata = app_metadata or {}
        self.user_metadata = user_metadata or {}


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(security)],
) -> AuthenticatedUser:
    """Verify Supabase JWT offline without network calls.

    Returns an AuthenticatedUser with verified claims.
    """
    token = credentials.credentials
    try:
        payload = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or malformed token",
        ) from exc

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing sub claim",
        )

    return AuthenticatedUser(
        user_id=str(user_id),
        email=str(payload.get("email", "")),
        access_token=token,
        app_metadata=payload.get("app_metadata", {}),
        user_metadata=payload.get("user_metadata", {}),
    )
