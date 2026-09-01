"""Unit tests for offline JWT verification in ai_platform_api.security.jwt."""

import time

import jwt
import pytest
from fastapi import HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials

from ai_platform_api.config import settings
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user


def create_test_jwt(
    sub: str = "user-123",
    email: str = "test@example.com",
    app_metadata: dict | None = None,
    user_metadata: dict | None = None,
    secret: str = settings.supabase_jwt_secret,
    expires_in: int = 3600,
    audience: str = "authenticated",
) -> str:
    """Helper to generate JWT tokens signed with test secret."""
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "aud": audience,
        "iat": now,
        "exp": now + expires_in,
        "app_metadata": app_metadata or {},
        "user_metadata": user_metadata or {},
    }
    return jwt.encode(payload, secret, algorithm="HS256")


@pytest.mark.asyncio
async def test_get_current_user_valid_token():
    token = create_test_jwt(
        sub="usr-456",
        email="developer@example.com",
        app_metadata={"platform_role": "platform_admin"},
    )
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    user: AuthenticatedUser = await get_current_user(credentials)

    assert user.user_id == "usr-456"
    assert user.email == "developer@example.com"
    assert user.access_token == token
    assert user.app_metadata.get("platform_role") == "platform_admin"


@pytest.mark.asyncio
async def test_get_current_user_expired_token():
    token = create_test_jwt(expires_in=-60)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(HTTPException) as exc_info:
        await get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert "expired" in str(exc_info.value.detail).lower()


@pytest.mark.asyncio
async def test_get_current_user_invalid_signature():
    token = create_test_jwt(secret="wrong-secret-key-that-does-not-match")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(HTTPException) as exc_info:
        await get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.asyncio
async def test_get_current_user_missing_sub():
    now = int(time.time())
    payload = {
        "email": "nosub@example.com",
        "aud": "authenticated",
        "iat": now,
        "exp": now + 3600,
    }
    token = jwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(HTTPException) as exc_info:
        await get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
