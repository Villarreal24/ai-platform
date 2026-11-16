"""Integration and unit tests for B01 pilot provisioning, reconciliation, and authorization."""

from typing import Any
from unittest.mock import MagicMock, patch
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient
from main import app

from ai_platform_api.security.admin import AdminContext, get_admin_context
from ai_platform_api.security.jwt import AuthenticatedUser, get_current_user


class FakeTableQuery:
    """Minimal fluent PostgREST query mock backed by an injectable execute handler."""

    def __init__(self, handler: Any) -> None:
        self._handler = handler
        self._op = "select"
        self._payload: Any = None
        self._filters: dict[str, Any] = {}

    def select(self, *_args: Any, **_kwargs: Any) -> FakeTableQuery:
        self._op = "select"
        return self

    def insert(self, payload: Any) -> FakeTableQuery:
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: Any) -> FakeTableQuery:
        self._op = "update"
        self._payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> FakeTableQuery:
        self._op = "upsert"
        self._payload = payload
        return self

    def delete(self) -> FakeTableQuery:
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any) -> FakeTableQuery:
        self._filters[col] = val
        return self

    def limit(self, *_args: Any) -> FakeTableQuery:
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> FakeTableQuery:
        return self

    def execute(self) -> MagicMock:
        return self._handler(self._op, self._payload, self._filters)


class InMemoryPilotDB:
    """In-memory state machine simulating Supabase tables + RPCs for B01 tests."""

    def __init__(self) -> None:
        self.workspaces: dict[str, dict[str, Any]] = {}
        self.members: list[dict[str, Any]] = []
        self.invitations: list[dict[str, Any]] = []
        self.auth_users: dict[str, str] = {}
        self.ai_events: list[dict[str, Any]] = []
        self.domain_rows: dict[str, set[str]] = {
            t: set()
            for t in ("clients", "bookings", "payments", "ai_events", "integrations")
        }
        self._ws_seq = 0
        self._inv_seq = 0
        self.auth = MagicMock()

    def table(self, name: str) -> FakeTableQuery:
        return FakeTableQuery(lambda op, payload, flt: self._exec(name, op, payload, flt))

    def rpc(self, fn: str, params: dict[str, Any]) -> MagicMock:
        mock_exec = MagicMock()
        if fn == "get_auth_user_id_by_email":
            uid = self.auth_users.get(params["p_email"].lower())
            mock_exec.execute.return_value = MagicMock(data=uid)
            return mock_exec
        if fn == "claim_workspace_invitation":
            email = params["p_email"].lower()
            user_id = params["p_user_id"]
            for m in self.members:
                if m["user_id"] == user_id:
                    ws = self.workspaces[m["workspace_id"]]
                    mock_exec.execute.return_value = MagicMock(
                        data=[
                            {
                                "workspace_id": ws["id"],
                                "workspace_name": ws["name"],
                                "role": m["role"],
                                "is_active": ws["is_active"],
                                "plan": ws["plan"],
                            }
                        ]
                    )
                    return mock_exec
            for inv in self.invitations:
                if inv["email"] == email and inv["status"] == "pending":
                    inv["status"] = "accepted"
                    inv["accepted_by"] = user_id
                    self.members.append(
                        {
                            "id": f"m-{len(self.members)+1}",
                            "workspace_id": inv["workspace_id"],
                            "user_id": user_id,
                            "role": inv["role"],
                        }
                    )
                    ws = self.workspaces[inv["workspace_id"]]
                    mock_exec.execute.return_value = MagicMock(
                        data=[
                            {
                                "workspace_id": ws["id"],
                                "workspace_name": ws["name"],
                                "role": inv["role"],
                                "is_active": ws["is_active"],
                                "plan": ws["plan"],
                            }
                        ]
                    )
                    return mock_exec
            mock_exec.execute.return_value = MagicMock(data=[])
            return mock_exec
        mock_exec.execute.return_value = MagicMock(data=[])
        return mock_exec

    def _exec(
        self, name: str, op: str, payload: Any, flt: dict[str, Any]
    ) -> MagicMock:
        if name == "workspaces":
            return self._exec_workspaces(op, payload, flt)
        if name == "workspace_members":
            return self._exec_members(op, payload, flt)
        if name == "workspace_invitations":
            return self._exec_invitations(op, payload, flt)
        if name == "ai_events" and op == "insert":
            self.ai_events.append(payload)
            return MagicMock(data=[payload])
        if name in self.domain_rows and op == "select":
            ws_id = flt.get("workspace_id")
            has_row = ws_id in self.domain_rows[name]
            return MagicMock(data=[{"id": "row-1"}] if has_row else [])
        return MagicMock(data=[])

    def _exec_workspaces(self, op: str, payload: Any, flt: dict[str, Any]) -> MagicMock:
        if op == "select":
            rows = [
                ws
                for ws in self.workspaces.values()
                if all(ws.get(k) == v for k, v in flt.items())
            ]
            return MagicMock(data=rows)
        if op == "insert":
            self._ws_seq += 1
            ws_id = str(UUID(int=self._ws_seq))
            row = {"id": ws_id, "ai_interactions_used": 0, **payload}
            self.workspaces[ws_id] = row
            return MagicMock(data=[row])
        if op == "update":
            ws_id = flt["id"]
            self.workspaces[ws_id].update(payload)
            return MagicMock(data=[self.workspaces[ws_id]])
        if op == "delete":
            ws_id = flt["id"]
            self.workspaces.pop(ws_id, None)
            self.members = [m for m in self.members if m["workspace_id"] != ws_id]
            return MagicMock(data=[])
        return MagicMock(data=[])

    def _exec_members(self, op: str, payload: Any, flt: dict[str, Any]) -> MagicMock:
        if op == "select":
            rows = []
            for m in self.members:
                if all(m.get(k) == v for k, v in flt.items()):
                    ws = self.workspaces.get(m["workspace_id"])
                    rows.append({**m, "workspaces": ws})
            return MagicMock(data=rows)
        if op == "upsert":
            for m in self.members:
                if (
                    m["workspace_id"] == payload["workspace_id"]
                    and m["user_id"] == payload["user_id"]
                ):
                    m["role"] = payload["role"]
                    return MagicMock(data=[m])
            row = {"id": f"m-{len(self.members)+1}", **payload}
            self.members.append(row)
            return MagicMock(data=[row])
        return MagicMock(data=[])

    def _exec_invitations(self, op: str, payload: Any, flt: dict[str, Any]) -> MagicMock:
        if op == "select":
            rows = [
                inv
                for inv in self.invitations
                if all(inv.get(k) == v for k, v in flt.items())
            ]
            return MagicMock(data=rows)
        if op == "insert":
            self._inv_seq += 1
            row = {"id": f"inv-{self._inv_seq}", **payload}
            self.invitations.append(row)
            return MagicMock(data=[row])
        if op == "update":
            updated = []
            for inv in self.invitations:
                if all(inv.get(k) == v for k, v in flt.items()):
                    inv.update(payload)
                    updated.append(inv)
            return MagicMock(data=updated)
        return MagicMock(data=[])


@pytest.fixture
def admin_ctx_and_db():
    db = InMemoryPilotDB()
    admin_user = AuthenticatedUser(
        user_id="founder-1",
        email="founder@aiplatform.com",
        access_token="admin-jwt",
        app_metadata={"platform_role": "platform_admin"},
    )
    return AdminContext(user=admin_user, db=db), db


@pytest.mark.asyncio
async def test_provision_repeat_safe_and_pending_invitation_claim(admin_ctx_and_db):
    admin_ctx, db = admin_ctx_and_db
    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    payload = {
        "slug": "barberia-el-patron",
        "name": "Barberia El Patron",
        "owner_email": "Patron@Barberia.mx",
        "timezone": "America/Mexico_City",
        "currency": "mxn",
        "locale": "es-mx",
    }

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            first = await ac.post("/admin/workspaces/provision", json=payload)
            assert first.status_code == 200
            body1 = first.json()["data"]
            assert body1["created"] is True
            assert body1["invitation_status"] == "pending_invitation"
            assert body1["owner_email"] == "patron@barberia.mx"
            assert body1["workspace"]["currency"] == "MXN"
            assert body1["workspace"]["locale"] == "es-MX"
            ws_id = body1["workspace"]["id"]

            # Repeat call with updated name must update in-place without creating duplicate
            second = await ac.post(
                "/admin/workspaces/provision",
                json={**payload, "name": "Barberia El Patron Centro"},
            )
            assert second.status_code == 200
            body2 = second.json()["data"]
            assert body2["created"] is False
            assert body2["workspace"]["id"] == ws_id
            assert body2["workspace"]["name"] == "Barberia El Patron Centro"
            assert len(db.workspaces) == 1
            assert len(db.invitations) == 1
    finally:
        app.dependency_overrides.clear()

    # Now simulate owner's first login claiming the pending invitation
    owner_user = AuthenticatedUser(
        user_id="owner-uid-1",
        email="patron@barberia.mx",
        access_token="owner-jwt",
    )
    app.dependency_overrides[get_current_user] = lambda: owner_user
    try:
        with (
            patch(
                "ai_platform_api.security.dependencies.get_admin_client",
                return_value=db,
            ),
            patch(
                "ai_platform_api.security.dependencies.get_user_client",
                return_value=db,
            ),
            patch("ai_platform_api.security.dependencies.settings") as mock_settings,
        ):
            mock_settings.allow_auto_provisioning = False
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                me_res = await ac.get("/workspaces/me")
                assert me_res.status_code == 200
                assert me_res.json()["data"]["id"] == ws_id
                assert me_res.json()["data"]["role"] == "owner"
                assert db.invitations[0]["status"] == "accepted"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_provision_reconciles_empty_legacy_orphan_workspace(admin_ctx_and_db):
    admin_ctx, db = admin_ctx_and_db
    db.auth_users["existing@barberia.mx"] = "existing-uid-1"
    db.workspaces["ws-orphan"] = {
        "id": "ws-orphan",
        "slug": None,
        "name": "existing@barberia.mx's workspace",
        "plan": "starter",
        "is_active": True,
        "timezone": "America/Mexico_City",
        "currency": "MXN",
        "locale": "es-MX",
        "ai_interactions_used": 0,
        "ai_interactions_limit": 400,
    }
    db.members.append(
        {"id": "m-old", "workspace_id": "ws-orphan", "user_id": "existing-uid-1", "role": "owner"}
    )

    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "barberia-norte",
                    "name": "Barberia Norte",
                    "owner_email": "existing@barberia.mx",
                },
            )

        assert res.status_code == 200
        data = res.json()["data"]
        assert data["invitation_status"] == "active_member"
        assert data["owner_user_id"] == "existing-uid-1"
        assert data["reconciled_orphan_workspace_id"] == "ws-orphan"
        assert "ws-orphan" not in db.workspaces
        assert len(db.members) == 1
        assert db.members[0]["workspace_id"] == data["workspace"]["id"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_provision_blocks_overwrite_of_non_empty_existing_workspace(
    admin_ctx_and_db,
):
    admin_ctx, db = admin_ctx_and_db
    db.auth_users["busy@barberia.mx"] = "busy-uid-1"
    db.workspaces["ws-active"] = {
        "id": "ws-active",
        "slug": None,
        "name": "busy@barberia.mx's workspace",
        "plan": "starter",
        "is_active": True,
    }
    db.members.append(
        {"id": "m-busy", "workspace_id": "ws-active", "user_id": "busy-uid-1", "role": "owner"}
    )
    db.domain_rows["bookings"].add("ws-active")

    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "barberia-conflict",
                    "name": "Barberia Conflict",
                    "owner_email": "busy@barberia.mx",
                },
            )

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "owner_has_non_empty_workspace"
        assert "ws-active" in db.workspaces
        assert not any(ws.get("slug") == "barberia-conflict" for ws in db.workspaces.values())
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_provision_invitation_conflict_and_email_delivery_paths(
    admin_ctx_and_db,
):
    admin_ctx, db = admin_ctx_and_db
    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            r1 = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "shop-one",
                    "name": "Shop One",
                    "owner_email": "shared@barberia.mx",
                    "send_invite_email": True,
                },
            )
            assert r1.status_code == 200
            assert r1.json()["data"]["invitation_status"] == "invited_via_email"
            db.auth.admin.invite_user_by_email.assert_called_once_with("shared@barberia.mx")

            r2 = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "shop-two",
                    "name": "Shop Two",
                    "owner_email": "shared@barberia.mx",
                },
            )
            assert r2.status_code == 409
            assert r2.json()["error"]["code"] == "owner_invitation_conflict"
            assert not any(ws.get("slug") == "shop-two" for ws in db.workspaces.values())

            db.auth.admin.invite_user_by_email.side_effect = RuntimeError("SMTP down")
            r3 = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "shop-three",
                    "name": "Shop Three",
                    "owner_email": "third@barberia.mx",
                    "send_invite_email": True,
                },
            )
            assert r3.status_code == 502
            assert r3.json()["error"]["code"] == "invite_delivery_failed"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_suspend_and_reactivate_blocks_and_restores_owner_access(
    admin_ctx_and_db,
):
    admin_ctx, db = admin_ctx_and_db
    db.auth_users["owner@barberia.mx"] = "owner-1"
    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            prov = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "barberia-suspend",
                    "name": "Barberia Suspend",
                    "owner_email": "owner@barberia.mx",
                },
            )
            ws_id = prov.json()["data"]["workspace"]["id"]

            susp = await ac.patch(
                f"/admin/workspaces/{ws_id}/status",
                json={"is_active": False, "reason": "Pilot paused"},
            )
            assert susp.status_code == 200
            assert susp.json()["data"]["is_active"] is False
            assert susp.json()["data"]["suspended_reason"] == "Pilot paused"

            malformed = await ac.patch(
                "/admin/workspaces/does-not-exist/status",
                json={"is_active": False},
            )
            assert malformed.status_code == 422

            missing = await ac.patch(
                "/admin/workspaces/00000000-0000-0000-0000-000000000999/status",
                json={"is_active": False},
            )
            assert missing.status_code == 404
    finally:
        app.dependency_overrides.clear()

    owner_user = AuthenticatedUser(
        user_id="owner-1",
        email="owner@barberia.mx",
        access_token="owner-jwt",
    )
    app.dependency_overrides[get_current_user] = lambda: owner_user
    try:
        with (
            patch("ai_platform_api.security.dependencies.get_admin_client", return_value=db),
            patch("ai_platform_api.security.dependencies.get_user_client", return_value=db),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                blocked = await ac.get("/workspaces/me")
                assert blocked.status_code == 402
                assert blocked.json()["error"]["code"] == "workspace_inactive"
    finally:
        app.dependency_overrides.clear()

    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            reactivated = await ac.patch(
                f"/admin/workspaces/{ws_id}/status",
                json={"is_active": True},
            )
            assert reactivated.status_code == 200
            assert reactivated.json()["data"]["is_active"] is True
            assert reactivated.json()["data"]["suspended_at"] is None
    finally:
        app.dependency_overrides.clear()

    app.dependency_overrides[get_current_user] = lambda: owner_user
    try:
        with (
            patch("ai_platform_api.security.dependencies.get_admin_client", return_value=db),
            patch("ai_platform_api.security.dependencies.get_user_client", return_value=db),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                restored = await ac.get("/workspaces/me")
                assert restored.status_code == 200
                assert restored.json()["data"]["is_active"] is True
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_unauthorized_admin_and_unauthenticated_requests_fail():
    regular_user = AuthenticatedUser(
        user_id="regular-1",
        email="regular@barberia.mx",
        access_token="regular-jwt",
        app_metadata={},
    )
    app.dependency_overrides[get_current_user] = lambda: regular_user
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            prov = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "unauth-shop",
                    "name": "Unauth Shop",
                    "owner_email": "regular@barberia.mx",
                },
            )
            assert prov.status_code == 403

            stat = await ac.patch(
                "/admin/workspaces/ws-1/status",
                json={"is_active": False},
            )
            assert stat.status_code == 403
    finally:
        app.dependency_overrides.clear()

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        no_auth = await ac.get("/workspaces/me")
        assert no_auth.status_code == 401


@pytest.mark.asyncio
async def test_provision_rejects_invalid_slug_currency_locale_and_name(admin_ctx_and_db):
    admin_ctx, _ = admin_ctx_and_db
    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            bad_slug = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "-bad slug!",
                    "name": "Valid Name",
                    "owner_email": "a@b.mx",
                },
            )
            assert bad_slug.status_code == 422

            bad_name = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "valid-slug",
                    "name": "   ",
                    "owner_email": "a@b.mx",
                },
            )
            assert bad_name.status_code == 422

            bad_currency = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "valid-slug",
                    "name": "Valid Name",
                    "owner_email": "a@b.mx",
                    "currency": "12A",
                },
            )
            assert bad_currency.status_code == 422

            bad_locale = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "valid-slug",
                    "name": "Valid Name",
                    "owner_email": "a@b.mx",
                    "locale": "invalid_locale_string",
                },
            )
            assert bad_locale.status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_cross_tenant_isolation_scopes_owner_to_own_workspace(admin_ctx_and_db):
    admin_ctx, db = admin_ctx_and_db
    db.auth_users["owner-a@barberia.mx"] = "uid-a"
    db.auth_users["owner-b@barberia.mx"] = "uid-b"
    app.dependency_overrides[get_admin_context] = lambda: admin_ctx
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as ac:
            res_a = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "barberia-alpha",
                    "name": "Barberia Alpha",
                    "owner_email": "owner-a@barberia.mx",
                },
            )
            res_b = await ac.post(
                "/admin/workspaces/provision",
                json={
                    "slug": "barberia-beta",
                    "name": "Barberia Beta",
                    "owner_email": "owner-b@barberia.mx",
                },
            )
            ws_a = res_a.json()["data"]["workspace"]["id"]
            ws_b = res_b.json()["data"]["workspace"]["id"]
            assert ws_a != ws_b
    finally:
        app.dependency_overrides.clear()

    owner_a = AuthenticatedUser(
        user_id="uid-a", email="owner-a@barberia.mx", access_token="jwt-a"
    )
    app.dependency_overrides[get_current_user] = lambda: owner_a
    try:
        with (
            patch("ai_platform_api.security.dependencies.get_admin_client", return_value=db),
            patch(
                "ai_platform_api.security.dependencies.get_user_client",
                return_value=db,
            ) as mock_user_client,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as ac:
                me_a = await ac.get("/workspaces/me")
                assert me_a.status_code == 200
                assert me_a.json()["data"]["id"] == ws_a
                assert me_a.json()["data"]["id"] != ws_b
                mock_user_client.assert_called_with("jwt-a")
    finally:
        app.dependency_overrides.clear()
