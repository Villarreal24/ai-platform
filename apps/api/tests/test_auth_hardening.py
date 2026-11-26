"""Behavior-first tests for Phase 3 backend auth, config, CORS, JWT issuer, and webhook hardening."""

import inspect
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

import jwt
import pytest
from fastapi.security import HTTPAuthorizationCredentials
from httpx import ASGITransport, AsyncClient
from main import app
from pydantic import ValidationError

from ai_platform_api.config import Settings, settings
from ai_platform_api.errors import (
    AppException,
    ForbiddenException,
    PaymentRequiredException,
    UnauthorizedException,
)
from ai_platform_api.routers.webhooks import receive_n8n_event
from ai_platform_api.security.admin import get_admin_context
from ai_platform_api.security.dependencies import (
    get_tenant_context,
    require_workspace_owner_or_admin,
)
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user
from ai_platform_api.security.webhooks import verify_webhook_secret
from ai_platform_api.services.tenant_resolution import resolve_tenant_membership


def _make_jwt(
    *,
    issuer: str | None = None,
    include_issuer: bool = True,
    include_exp: bool = True,
    expires_in: int = 3600,
    email_verified: object | None = None,
) -> str:
    now = int(time.time())
    payload: dict[str, object] = {
        "sub": "user-123",
        "email": "owner@example.com",
        "aud": "authenticated",
        "iat": now,
        "app_metadata": {},
        "user_metadata": {},
    }
    if include_exp:
        payload["exp"] = now + expires_in
    if include_issuer:
        payload["iss"] = issuer or f"{settings.supabase_url.rstrip('/')}/auth/v1"
    if email_verified is not None:
        payload["email_verified"] = email_verified
    return jwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")


def test_dockerfile_sets_production_app_env() -> None:
    dockerfile = Path(__file__).resolve().parents[1] / "Dockerfile"
    text = dockerfile.read_text(encoding="utf-8")
    assert "APP_ENV=production" in text


def test_settings_rejects_placeholder_secrets_loopback_and_unsafe_cors_in_production() -> None:
    base_prod: dict[str, object] = {
        "app_env": "production",
        "supabase_url": "https://prod.supabase.co",
        "supabase_publishable_key": "sb_publishable_real_key",
        "supabase_service_role_key": "real-service-role-key",
        "supabase_jwt_secret": "real-jwt-secret-with-more-than-thirty-two-bytes",
        "webhook_secret": "real-webhook-secret-1234",
        "allowed_origins": ["https://app.example.com"],
    }

    with pytest.raises(ValidationError):
        Settings(app_env="production")

    # Omitting allowed_origins in production must fail closed (dev localhost defaults rejected)
    prod_without_origins = {k: v for k, v in base_prod.items() if k != "allowed_origins"}
    with pytest.raises(ValidationError):
        Settings(**prod_without_origins)

    for overrides in (
        {"supabase_url": "http://localhost:54321"},
        {"supabase_url": "https://localhost."},
        {"supabase_url": "https://sub.localhost"},
        {"supabase_url": "https://127.0.0.1"},
        {"supabase_url": "https://prod.supabase.co:bad"},
        {"supabase_url": "https://prod.supabase.co:0"},
        {"supabase_url": "https://user:pass@prod.supabase.co"},
        {"supabase_url": "https://prod.supabase.co/rest/v1"},
        {"supabase_url": "https://prod.supabase.co?foo=bar"},
        {"supabase_url": "https://prod.supabase.co#frag"},
        {"supabase_publishable_key": "  placeholder-anon-key  "},
        {"supabase_service_role_key": "  placeholder-service-role-key  "},
        {"supabase_jwt_secret": "  super-secret-jwt-token-with-at-least-32-bytes-long  "},
        {"supabase_jwt_secret": "short-secret"},
        {"webhook_secret": "  webhook-secret-key  "},
        {"webhook_secret": "short"},
        {"allowed_origins": ["*"]},
        {"allowed_origins": ["null"]},
        {"allowed_origins": ["http://app.example.com"]},
        {"allowed_origins": ["https://*.example.com"]},
        {"allowed_origins": ["https://app.example.com/"]},
        {"allowed_origins": ["https://localhost:3000"]},
        {"allowed_origins": ["https://app.example.com:bad"]},
        {"allowed_origins": ["https://app.example.com:99999"]},
        {"allowed_origins": ["https://app.example.com:0"]},
        {"allowed_origins": []},
    ):
        with pytest.raises(ValidationError):
            Settings(**{**base_prod, **overrides})

    valid = Settings(**base_prod)
    assert valid.get_cors_origins() == ["https://app.example.com"]


def test_dev_cors_uses_explicit_local_origins_never_wildcard() -> None:
    dev_settings = Settings(app_env="development")
    origins = dev_settings.get_cors_origins()
    assert "*" not in origins
    assert "null" not in origins
    assert "http://localhost:3000" in origins


def test_auth_dependencies_and_webhook_router_are_sync_def_to_protect_event_loop() -> None:
    assert not inspect.iscoroutinefunction(get_current_user)
    assert not inspect.iscoroutinefunction(get_tenant_context)
    assert not inspect.iscoroutinefunction(require_workspace_owner_or_admin)
    assert not inspect.iscoroutinefunction(get_admin_context)
    assert not inspect.iscoroutinefunction(verify_webhook_secret)
    assert not inspect.iscoroutinefunction(receive_n8n_event)


def test_jwt_requires_exp_and_valid_issuer_and_coerces_non_bool_email_verified() -> None:
    missing_exp = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(include_exp=False),
    )
    with pytest.raises(UnauthorizedException) as exc_exp:
        get_current_user(missing_exp)
    assert exc_exp.value.code == "invalid_token"

    missing_iss = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(include_issuer=False),
    )
    with pytest.raises(UnauthorizedException) as exc_missing:
        get_current_user(missing_iss)
    assert exc_missing.value.code == "invalid_token"

    wrong_iss = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(issuer="https://other-project.supabase.co/auth/v1"),
    )
    with pytest.raises(UnauthorizedException) as exc_wrong:
        get_current_user(wrong_iss)
    assert exc_wrong.value.code == "invalid_token"

    non_bool_verified = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(email_verified="false"),
    )
    user = get_current_user(non_bool_verified)
    assert user.email_verified is False


def test_jwt_accepts_minor_clock_skew_leeway_and_rejects_expired_with_token_expired_code() -> None:
    slight_skew = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(expires_in=-5),
    )
    user = get_current_user(slight_skew)
    assert user.user_id == "user-123"

    expired = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials=_make_jwt(expires_in=-60),
    )
    with pytest.raises(UnauthorizedException) as exc_expired:
        get_current_user(expired)
    assert exc_expired.value.code == "token_expired"


def test_tenant_resolution_blocks_unverified_email_invitation_claim_and_uses_payment_required_exception() -> None:
    mock_admin = MagicMock()
    mock_query = MagicMock()
    mock_admin.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.order.return_value = mock_query
    mock_query.limit.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    unverified_user = AuthenticatedUser(
        user_id="uid-1",
        email="victim@example.com",
        access_token="tok",
        email_verified=False,
    )
    with pytest.raises(ForbiddenException) as exc_info:
        resolve_tenant_membership(mock_admin, unverified_user, allow_auto_provisioning=False)
    assert exc_info.value.code == "workspace_not_provisioned"
    mock_admin.rpc.assert_not_called()

    mock_query.execute.return_value = MagicMock(
        data=[
            {
                "workspace_id": "ws-1",
                "role": "owner",
                "workspaces": {"id": "ws-1", "name": "WS", "is_active": False},
            }
        ]
    )
    with pytest.raises(PaymentRequiredException) as exc_inactive:
        resolve_tenant_membership(mock_admin, unverified_user, allow_auto_provisioning=False)
    assert exc_inactive.value.code == "workspace_inactive"


def test_admin_and_webhook_auth_raise_structured_app_exceptions(monkeypatch: pytest.MonkeyPatch) -> None:
    regular_user = AuthenticatedUser(user_id="u-1", email="u@example.com", access_token="tok")
    with pytest.raises(ForbiddenException) as exc_admin:
        get_admin_context(regular_user)
    assert exc_admin.value.code == "platform_admin_required"

    with pytest.raises(UnauthorizedException) as exc_missing_wh:
        verify_webhook_secret(None)
    assert exc_missing_wh.value.code == "missing_webhook_secret"

    with pytest.raises(UnauthorizedException) as exc_bad_wh:
        verify_webhook_secret("wrong-secret")
    assert exc_bad_wh.value.code == "invalid_webhook_secret"

    monkeypatch.setattr(settings, "webhook_secret", "")
    with pytest.raises(AppException) as exc_unconfigured:
        verify_webhook_secret("any")
    assert exc_unconfigured.value.code == "webhook_secret_not_configured"


@pytest.mark.asyncio
async def test_webhook_endpoint_returns_401_without_header_and_enforces_uuid_and_envelope() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        missing_hdr = await ac.post(
            "/webhooks/n8n",
            json={
                "tenant_id": "00000000-0000-0000-0000-000000000001",
                "event": "booking.synced",
            },
        )
        assert missing_hdr.status_code == 401
        assert missing_hdr.json()["error"]["code"] == "missing_webhook_secret"

    mock_admin_db = MagicMock()
    mock_query = MagicMock()
    mock_admin_db.table.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.execute.return_value = MagicMock(data=[])

    app.dependency_overrides[verify_webhook_secret] = lambda: None
    try:
        with patch(
            "ai_platform_api.routers.webhooks.get_admin_client",
            return_value=mock_admin_db,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                bad_uuid = await ac.post(
                    "/webhooks/n8n",
                    json={"tenant_id": "not-a-uuid", "event": "booking.synced"},
                )
                assert bad_uuid.status_code == 422

                extra_field = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "event": "booking.synced",
                        "unexpected": "boom",
                    },
                )
                assert extra_field.status_code == 422

                deep_payload: dict[str, object] = {"leaf": "x"}
                for _ in range(9):
                    deep_payload = {"nested": deep_payload}
                too_deep = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "event": "booking.synced",
                        "payload": deep_payload,
                    },
                )
                assert too_deep.status_code == 422

                too_many_nodes = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "event": "booking.synced",
                        "payload": {"items": list(range(1_005))},
                    },
                )
                assert too_many_nodes.status_code == 422

                oversized_payload = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "event": "booking.synced",
                        "payload": {"blob": "a" * 70_000},
                    },
                )
                assert oversized_payload.status_code == 422

                ok_res = await ac.post(
                    "/webhooks/n8n",
                    json={
                        "tenant_id": "00000000-0000-0000-0000-000000000001",
                        "source": "n8n",
                        "event": "booking.synced",
                        "payload": {"id": 123},
                    },
                )
                assert ok_res.status_code == 202
                assert ok_res.json() == {
                    "ok": True,
                    "data": {"accepted": True},
                    "error": None,
                    "meta": None,
                }
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_webhook_endpoint_supports_idempotency_replay_and_conflict() -> None:
    stored_rows: list[dict[str, object]] = []

    class FakeWebhookQuery:
        def __init__(self) -> None:
            self._op = "select"
            self._filters: dict[str, object] = {}
            self._row: dict[str, object] | None = None

        def select(self, *_args: object) -> FakeWebhookQuery:
            self._op = "select"
            return self

        def eq(self, col: str, val: object) -> FakeWebhookQuery:
            self._filters[col] = val
            return self

        def limit(self, *_args: object) -> FakeWebhookQuery:
            return self

        def insert(self, row: dict[str, object]) -> FakeWebhookQuery:
            self._op = "insert"
            self._row = row
            return self

        def execute(self) -> MagicMock:
            if self._op == "select":
                matches = [
                    row
                    for row in stored_rows
                    if all(row.get(k) == v for k, v in self._filters.items())
                ]
                return MagicMock(data=matches[:1])
            if self._row is not None:
                stored_rows.append(self._row)
            return MagicMock(data=[self._row])

    fake_db = MagicMock()
    fake_db.table.side_effect = lambda _name: FakeWebhookQuery()

    app.dependency_overrides[verify_webhook_secret] = lambda: None
    try:
        with patch(
            "ai_platform_api.routers.webhooks.get_admin_client",
            return_value=fake_db,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                payload = {
                    "tenant_id": "00000000-0000-0000-0000-000000000001",
                    "source": "n8n",
                    "event": "booking.synced",
                    "payload": {"id": 123},
                }
                first = await ac.post(
                    "/webhooks/n8n",
                    json=payload,
                    headers={"Idempotency-Key": "wh-key-1"},
                )
                assert first.status_code == 202
                assert len(stored_rows) == 1

                replay = await ac.post(
                    "/webhooks/n8n",
                    json=payload,
                    headers={"Idempotency-Key": "wh-key-1"},
                )
                assert replay.status_code == 202
                assert len(stored_rows) == 1

                conflict = await ac.post(
                    "/webhooks/n8n",
                    json={**payload, "event": "booking.cancelled"},
                    headers={"Idempotency-Key": "wh-key-1"},
                )
                assert conflict.status_code == 409
                assert conflict.json()["error"]["code"] == "idempotency_key_conflict"
                assert len(stored_rows) == 1

                # Padded key whose normalized length is <= 128 is stored trimmed and accepted cleanly
                padded_valid = await ac.post(
                    "/webhooks/n8n",
                    json=payload,
                    headers={"Idempotency-Key": f"  {'y' * 128}  "},
                )
                assert padded_valid.status_code == 202
                assert stored_rows[-1]["idempotency_key"] == "y" * 128
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_webhook_endpoint_handles_concurrent_unique_violation_race() -> None:
    winning_row: dict[str, object] = {}

    class UniqueRaceError(Exception):
        code = "23505"

    class RacingWebhookQuery:
        def __init__(self, state: dict[str, int]) -> None:
            self._state = state
            self._op = "select"

        def select(self, *_args: object) -> RacingWebhookQuery:
            self._op = "select"
            return self

        def eq(self, *_args: object) -> RacingWebhookQuery:
            return self

        def limit(self, *_args: object) -> RacingWebhookQuery:
            return self

        def insert(self, row: dict[str, object]) -> RacingWebhookQuery:
            self._op = "insert"
            if not winning_row:
                winning_row.update(row)
            return self

        def execute(self) -> MagicMock:
            if self._op == "select":
                self._state["selects"] += 1
                # First select sees empty (race window); post-23505 re-read sees the winner.
                if self._state["selects"] % 2 == 1:
                    return MagicMock(data=[])
                return MagicMock(data=[winning_row])
            raise UniqueRaceError("duplicate key value violates unique constraint")

    state = {"selects": 0}
    fake_db = MagicMock()
    fake_db.table.side_effect = lambda _name: RacingWebhookQuery(state)

    app.dependency_overrides[verify_webhook_secret] = lambda: None
    try:
        with patch(
            "ai_platform_api.routers.webhooks.get_admin_client",
            return_value=fake_db,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                payload = {
                    "tenant_id": "00000000-0000-0000-0000-000000000001",
                    "source": "n8n",
                    "event": "booking.synced",
                    "payload": {"id": 123},
                }
                raced_replay = await ac.post(
                    "/webhooks/n8n",
                    json=payload,
                    headers={"Idempotency-Key": "wh-race-1"},
                )
                assert raced_replay.status_code == 202
                assert raced_replay.json()["ok"] is True

                raced_conflict = await ac.post(
                    "/webhooks/n8n",
                    json={**payload, "event": "booking.different"},
                    headers={"Idempotency-Key": "wh-race-1"},
                )
                assert raced_conflict.status_code == 409
                assert raced_conflict.json()["error"]["code"] == "idempotency_key_conflict"

                # Malformed stored metadata (non-dict) must fail closed with 409 instead of AttributeError
                winning_row["metadata"] = "corrupted-non-dict"
                malformed_meta = await ac.post(
                    "/webhooks/n8n",
                    json=payload,
                    headers={"Idempotency-Key": "wh-race-1"},
                )
                assert malformed_meta.status_code == 409
                assert malformed_meta.json()["error"]["code"] == "idempotency_key_conflict"

                # Whitespace-only or overlong normalized Idempotency-Key must be rejected (422)
                for bad_key in ("", "   ", "x" * 129, f"  {'x' * 129}  "):
                    bad_key_res = await ac.post(
                        "/webhooks/n8n",
                        json=payload,
                        headers={"Idempotency-Key": bad_key},
                    )
                    assert bad_key_res.status_code == 422
                    assert bad_key_res.json()["error"]["code"] == "invalid_idempotency_key"
    finally:
        app.dependency_overrides.clear()
