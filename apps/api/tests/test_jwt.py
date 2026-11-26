"""Unit tests for JWT verification in ai_platform_api.security.jwt."""

import time
from unittest.mock import MagicMock, patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import status
from fastapi.security import HTTPAuthorizationCredentials

from ai_platform_api.config import settings
from ai_platform_api.errors import UnauthorizedException
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user

TEST_ISSUER = f"{settings.supabase_url.rstrip('/')}/auth/v1"


def create_test_jwt(
    sub: str = "user-123",
    email: str = "test@example.com",
    app_metadata: dict | None = None,
    user_metadata: dict | None = None,
    secret: str = settings.supabase_jwt_secret,
    expires_in: int = 3600,
    audience: str = "authenticated",
    issuer: str = TEST_ISSUER,
) -> str:
    """Helper to generate JWT tokens signed with test secret (HS256)."""
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "aud": audience,
        "iss": issuer,
        "iat": now,
        "exp": now + expires_in,
        "app_metadata": app_metadata or {},
        "user_metadata": user_metadata or {},
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def test_get_current_user_valid_token() -> None:
    token = create_test_jwt(
        sub="usr-456",
        email="developer@example.com",
        app_metadata={"platform_role": "platform_admin"},
    )
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    user: AuthenticatedUser = get_current_user(credentials)

    assert user.user_id == "usr-456"
    assert user.email == "developer@example.com"
    assert user.access_token == token
    assert user.app_metadata.get("platform_role") == "platform_admin"


def test_get_current_user_expired_token() -> None:
    token = create_test_jwt(expires_in=-60)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(UnauthorizedException) as exc_info:
        get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "token_expired"
    assert "expired" in exc_info.value.message.lower()


def test_get_current_user_invalid_signature() -> None:
    token = create_test_jwt(secret="wrong-secret-key-that-does-not-match")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(UnauthorizedException) as exc_info:
        get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "invalid_token"


def test_get_current_user_missing_sub() -> None:
    now = int(time.time())
    payload = {
        "email": "nosub@example.com",
        "aud": "authenticated",
        "iss": TEST_ISSUER,
        "iat": now,
        "exp": now + 3600,
    }
    token = jwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(UnauthorizedException) as exc_info:
        get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "missing_token_subject"


def test_get_current_user_unsupported_algorithm() -> None:
    now = int(time.time())
    payload = {
        "sub": "user-none",
        "email": "none@example.com",
        "aud": "authenticated",
        "iss": TEST_ISSUER,
        "iat": now,
        "exp": now + 3600,
    }
    token = jwt.encode(
        payload,
        "secret-key-that-is-sufficiently-long-for-hmac-sha512-test-case!!",
        algorithm="HS512",
    )
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    with pytest.raises(UnauthorizedException) as exc_info:
        get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "unsupported_token_algorithm"
    assert "unsupported" in exc_info.value.message.lower()


def test_get_current_user_valid_es256_token() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    now = int(time.time())
    payload = {
        "sub": "user-es256",
        "email": "es256@example.com",
        "aud": "authenticated",
        "iss": TEST_ISSUER,
        "iat": now,
        "exp": now + 3600,
        "app_metadata": {"role": "tenant_owner"},
        "user_metadata": {"full_name": "Tenant Owner"},
    }
    token = jwt.encode(
        payload, private_key, algorithm="ES256", headers={"kid": "mock-kid"}
    )
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    mock_signing_key = MagicMock()
    mock_signing_key.key = public_key

    mock_jwks_client = MagicMock()
    mock_jwks_client.get_signing_key_from_jwt.return_value = mock_signing_key

    with patch(
        "ai_platform_api.security.jwt.get_jwks_client", return_value=mock_jwks_client
    ):
        user = get_current_user(credentials)

    assert user.user_id == "user-es256"
    assert user.email == "es256@example.com"
    assert user.user_metadata.get("full_name") == "Tenant Owner"
    mock_jwks_client.get_signing_key_from_jwt.assert_called_once_with(token)


def test_get_current_user_malformed_token_header() -> None:
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="not-a-valid-jwt-token"
    )
    with pytest.raises(UnauthorizedException) as exc_info:
        get_current_user(credentials)

    assert exc_info.value.status_code == status.HTTP_401_UNAUTHORIZED
    assert exc_info.value.code == "invalid_token_header"
    assert "malformed token header" in exc_info.value.message.lower()


def test_get_jwks_client_configuration() -> None:
    from ai_platform_api.security.jwt import get_jwks_client

    get_jwks_client.cache_clear()
    client = get_jwks_client()
    assert "/auth/v1/.well-known/jwks.json" in client.uri
