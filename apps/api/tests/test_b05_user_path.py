"""HTTP regression: synthetic JWTs, with PostgREST network responses stubbed.

The stub models membership lookup and workspace filtering, not PostgreSQL RLS.
No real Supabase, login service, provider, or credentials are contacted.
"""

from unittest.mock import patch

import httpx
import jwt
import pytest
from httpx import ASGITransport, AsyncClient
from main import app

from ai_platform_api.config import settings


@pytest.mark.asyncio
async def test_integrations_user_path_two_tenants() -> None:
    key = "synthetic-signing-key-for-test-only-12345"
    tokens = {
        user: jwt.encode({"sub": user, "aud": "authenticated"}, key, algorithm="HS256")
        for user in ("user-a", "user-b")
    }
    records = {
        "ws-a": {
            "id": "integration-a", "workspace_id": "ws-a", "type": "calendar", "status": "active",
            "created_at": None, "provider_secret": "synthetic-provider-secret-a",
        },
        "ws-b": {
            "id": "integration-b", "workspace_id": "ws-b", "type": "whatsapp", "status": "disconnected",
            "created_at": None, "credential": "synthetic-credential-b",
        },
    }
    requests: list[tuple[str, str]] = []

    def postgrest(request: httpx.Request, **kwargs: object) -> httpx.Response:
        params = request.url.params
        if request.url.path.endswith("/workspace_members"):
            user = params.get("user_id", "").removeprefix("eq.")
            workspace = {"user-a": "ws-a", "user-b": "ws-b"}[user]
            data = [{
                "workspace_id": workspace, "role": "owner",
                "workspaces": {"id": workspace, "name": workspace, "is_active": True},
            }]
        elif request.url.path.endswith("/integrations"):
            workspace = params.get("workspace_id", "").removeprefix("eq.")
            token = request.headers.get("authorization", "").removeprefix("Bearer ")
            requests.append((workspace, token))
            # Deliberately return extra secret fields to exercise response serialization.
            data = [records[workspace]]
        else:
            raise AssertionError(f"Unexpected PostgREST path: {request.url.path}")
        return httpx.Response(200, json=data, request=request)

    with (
        patch.object(settings, "supabase_jwt_secret", key),
        patch.object(settings, "supabase_url", "http://synthetic.invalid"),
        patch.object(settings, "supabase_publishable_key", "synthetic-anon"),
        patch.object(settings, "supabase_service_role_key", "synthetic-admin"),
        patch("httpx.Client.send", side_effect=postgrest),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            unauthenticated = await client.get("/integrations/")
            assert unauthenticated.status_code in (401, 403)
            for user, workspace in (("user-a", "ws-a"), ("user-b", "ws-b")):
                response = await client.get("/integrations/", headers={"Authorization": f"Bearer {tokens[user]}"})
                assert response.status_code == 200
                body = response.json()
                expected = {
                    name: records[workspace][name]
                    for name in ("id", "workspace_id", "type", "status", "created_at")
                }
                assert body == {
                    "ok": True, "data": [expected], "error": None,
                    "meta": {"count": 1, "workspace_id": workspace},
                }
                assert "secret" not in response.text
                assert "credential" not in response.text
    assert requests == [("ws-a", tokens["user-a"]), ("ws-b", tokens["user-b"])]
