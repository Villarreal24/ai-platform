"""JWT verification for Supabase Auth — supporting JWKS (ES256/RS256) & HS256."""

import logging
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient, PyJWKClientError

from ai_platform_api.config import settings
from ai_platform_api.errors import UnauthorizedException

logger = logging.getLogger("ai_platform_api.security.jwt")
security = HTTPBearer()
JWT_CLOCK_SKEW_LEEWAY_SECONDS = 10


@lru_cache(maxsize=1)
def get_jwks_client() -> PyJWKClient:
    """Return cached PyJWKClient for Supabase OpenID JWKS keys."""
    jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    return PyJWKClient(
        jwks_url,
        cache_keys=True,
        max_cached_keys=16,
        lifespan=3600,
    )


class AuthenticatedUser:
    """Verified user identity extracted from a Supabase JWT.

    Attributes:
        user_id: The `sub` claim — maps to auth.users.id.
        email: The user's email from the JWT.
        access_token: The raw JWT string (needed for user-scoped Supabase client).
        app_metadata: The `app_metadata` claim (contains platform_role if set).
        user_metadata: The `user_metadata` claim.
        email_verified: Top-level JWT `email_verified` claim when present (never from user_metadata).
    """

    __slots__ = (
        "access_token",
        "app_metadata",
        "email",
        "email_verified",
        "user_id",
        "user_metadata",
    )

    def __init__(
        self,
        user_id: str,
        email: str,
        access_token: str,
        app_metadata: dict[str, Any] | None = None,
        user_metadata: dict[str, Any] | None = None,
        email_verified: bool | None = None,
    ) -> None:
        self.user_id = user_id
        self.email = email
        self.access_token = access_token
        self.app_metadata = app_metadata or {}
        self.user_metadata = user_metadata or {}
        self.email_verified = email_verified


def decode_supabase_jwt(token: str) -> dict[str, Any]:
    """Decode and verify Supabase JWT supporting both JWKS (ES256/RS256) and HS256."""
    try:
        header = jwt.get_unverified_header(token)
    except Exception as exc:
        logger.warning("Failed to parse JWT header: %s", exc)
        raise UnauthorizedException(
            code="invalid_token_header",
            message="Invalid or malformed token header",
        ) from exc

    alg = header.get("alg", "HS256")
    expected_issuer = f"{settings.supabase_url.rstrip('/')}/auth/v1"

    try:
        if alg in ("ES256", "RS256"):
            jwks_client = get_jwks_client()
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
                options={"require": ["exp", "iss", "aud"]},
            )
        if alg == "HS256":
            return jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
                options={"require": ["exp", "iss", "aud"]},
            )

        logger.warning("Unsupported JWT algorithm: %s", alg)
        raise UnauthorizedException(
            code="unsupported_token_algorithm",
            message=f"Unsupported token algorithm: {alg}",
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedException(
            code="token_expired",
            message="Token has expired",
        ) from exc
    except (jwt.InvalidTokenError, PyJWKClientError) as exc:
        logger.warning("JWT verification failed for alg %s: %s", alg, exc)
        raise UnauthorizedException(
            code="invalid_token",
            message="Invalid or malformed token",
        ) from exc


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(security)],
) -> AuthenticatedUser:
    """Verify Supabase JWT and return an AuthenticatedUser with verified claims."""
    token = credentials.credentials
    payload = decode_supabase_jwt(token)

    user_id = payload.get("sub")
    if not user_id:
        raise UnauthorizedException(
            code="missing_token_subject",
            message="Token missing sub claim",
        )

    if "email_verified" in payload:
        raw_email_verified = payload["email_verified"]
        email_verified: bool | None = raw_email_verified if isinstance(raw_email_verified, bool) else False
    else:
        email_verified = None

    return AuthenticatedUser(
        user_id=str(user_id),
        email=str(payload.get("email", "")),
        access_token=token,
        app_metadata=payload.get("app_metadata", {}),
        user_metadata=payload.get("user_metadata", {}),
        email_verified=email_verified,
    )
