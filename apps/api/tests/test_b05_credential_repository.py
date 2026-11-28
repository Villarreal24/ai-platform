"""Synthetic repository proofs on an isolated PostgreSQL 17 container."""

import os
import shutil
import subprocess
import time
import traceback
from collections.abc import Iterator
from dataclasses import dataclass, replace
from typing import cast
from unittest.mock import Mock
from uuid import uuid4

import psycopg
import pytest
from psycopg.conninfo import make_conninfo
from psycopg.pq import TransactionStatus

from ai_platform_api.clients import b05_credentials as module
from ai_platform_api.clients.b05_credentials import CredentialRepository, RepositoryError
from ai_platform_api.security.b05_credentials import CredentialContext, KeyRing, Provider
from test_postgres_invariants import MIGRATIONS_DIR, SUPABASE_COMPAT_SHIM

OLD, NEW = bytes(range(32)), bytes(range(32, 64))
PASSWORD = "synthetic-b05-password"
SECRET = b"synthetic-b05-plaintext"
ERROR = "Credential operation failed"
CONNECT = psycopg.connect


def _launch_postgres() -> str:
    if shutil.which("docker") is None:
        pytest.skip("Docker CLI is required for the isolated B05 repository proof")
    if subprocess.run(["docker", "info"], capture_output=True, check=False).returncode != 0:
        pytest.skip("Docker daemon is unavailable for the isolated B05 repository proof")
    # Let Docker provision the image if it is not already cached.
    result = subprocess.run(
        ["docker", "run", "-d", "--rm", "-e", f"POSTGRES_PASSWORD={PASSWORD}",
         "-p", "127.0.0.1::5432", "postgres:17-alpine"],
        check=True, capture_output=True, text=True,
    )
    return result.stdout.strip()


def test_repository_postgres_can_provision_an_uncached_image(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[list[str]] = []

    def docker(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append(command)
        if command[1:3] == ["image", "inspect"]:
            raise subprocess.CalledProcessError(1, command, stderr="No such image")
        if command[1] == "info":
            return subprocess.CompletedProcess(command, 0, "", "")
        assert command[1] == "run"
        assert command[-1] == "postgres:17-alpine"
        assert "127.0.0.1::5432" in command
        assert not any(argument.startswith("--pull") for argument in command)
        return subprocess.CompletedProcess(command, 0, "synthetic-container-id\n", "")

    monkeypatch.setattr(shutil, "which", lambda _command: "docker")
    monkeypatch.setattr(subprocess, "run", docker)
    assert _launch_postgres() == "synthetic-container-id"
    assert [command[1] for command in calls] == ["info", "run"]


@pytest.mark.parametrize(("docker_cli", "message"), [
    (None, "Docker CLI is required"),
    ("docker", "Docker daemon is unavailable"),
])
def test_repository_postgres_reports_unavailable_docker(
    monkeypatch: pytest.MonkeyPatch, docker_cli: str | None, message: str
) -> None:
    def docker(command: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
        assert docker_cli is not None
        assert command == ["docker", "info"]
        return subprocess.CompletedProcess(command, 1, "", "Docker daemon not running")

    monkeypatch.setattr(shutil, "which", lambda _command: docker_cli)
    monkeypatch.setattr(subprocess, "run", docker)
    with pytest.raises(pytest.skip.Exception, match=message):
        _launch_postgres()


@pytest.fixture(scope="module")
def server() -> Iterator[tuple[str, str]]:
    assert "TEST_DATABASE_URL" not in os.environ
    container = _launch_postgres()
    try:
        port = subprocess.run(["docker", "port", container, "5432/tcp"], check=True,
                              capture_output=True, text=True).stdout.strip().rsplit(":", 1)[1]
        admin = make_conninfo(host="127.0.0.1", port=port, dbname="postgres", user="postgres", password=PASSWORD)
        backend = make_conninfo(admin, user="b05_test")
        for _ in range(60):
            try:
                initial = CONNECT(admin, autocommit=True, connect_timeout=1)
                break
            except psycopg.OperationalError:
                time.sleep(0.5)
        else:
            pytest.fail("isolated PostgreSQL TCP listener unavailable")
        with initial as conn:
            conn.execute(SUPABASE_COMPAT_SHIM)
            for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
                if path.name <= "015_b05_rotation_receipts.sql":
                    conn.execute(path.read_text(encoding="utf-8"))
            conn.execute("CREATE ROLE b05_test LOGIN PASSWORD 'synthetic-b05-password' IN ROLE b05_backend")
            conn.execute("CREATE ROLE b05_other LOGIN PASSWORD 'synthetic-b05-password'")
            conn.execute("CREATE ROLE b05_noinherit LOGIN NOINHERIT PASSWORD 'synthetic-b05-password' "
                         "IN ROLE b05_backend")
            conn.execute("CREATE ROLE b05_bypass LOGIN BYPASSRLS PASSWORD 'synthetic-b05-password' IN ROLE b05_backend")
            conn.execute("CREATE ROLE b05_owner NOLOGIN")
        yield admin, backend
    finally:
        subprocess.run(["docker", "stop", container], check=True, capture_output=True)


@dataclass(frozen=True)
class Case:
    admin: str
    dsn: str
    first: CredentialContext
    second: CredentialContext

    def repo(self, ring: KeyRing | None = None) -> CredentialRepository:
        return CredentialRepository(self.dsn, ring or KeyRing({1: OLD}, active_version=1))

    def state(self) -> tuple[object, object, object, list[tuple[object, ...]]]:
        with CONNECT(self.admin) as conn:
            generations = conn.execute(
                "SELECT integration_id, generation, status FROM b05_private.connections "
                "WHERE workspace_id IN (%s,%s) ORDER BY integration_id",
                (self.first.workspace_id, self.second.workspace_id),
            ).fetchall()
            envelopes = conn.execute(
                "SELECT integration_id,key_version,nonce,ciphertext FROM b05_private.connection_credentials "
                "WHERE workspace_id IN (%s,%s) ORDER BY integration_id",
                (self.first.workspace_id, self.second.workspace_id),
            ).fetchall()
            audits = conn.execute(
                "SELECT integration_id,event_type,connection_generation FROM b05_private.connection_audit "
                "WHERE workspace_id IN (%s,%s) ORDER BY integration_id,connection_generation",
                (self.first.workspace_id, self.second.workspace_id),
            ).fetchall()
            receipts = conn.execute(
                "SELECT integration_id,expected_generation,key_version,request_tag FROM b05_private.rotation_receipts "
                "WHERE workspace_id IN (%s,%s) ORDER BY integration_id,expected_generation",
                (self.first.workspace_id, self.second.workspace_id),
            ).fetchall()
        return generations, envelopes, audits, receipts


@pytest.fixture
def case(server: tuple[str, str]) -> Case:
    first = CredentialContext(uuid4(), uuid4(), Provider.WHATSAPP_CLOUD)
    second = CredentialContext(uuid4(), uuid4(), Provider.GOOGLE_CALENDAR)
    with CONNECT(server[0], autocommit=True) as conn:
        for context in (first, second):
            conn.execute("INSERT INTO public.workspaces(id,name) VALUES (%s,'synthetic')", (context.workspace_id,))
            conn.execute("INSERT INTO public.integrations(id,workspace_id,type) VALUES (%s,%s,%s)",
                         (context.integration_id, context.workspace_id, context.provider.value))
            conn.execute("INSERT INTO b05_private.connections(workspace_id,integration_id,provider,"
                         "external_account_id,status) VALUES (%s,%s,%s,'synthetic','connected')",
                         (context.workspace_id, context.integration_id, context.provider.value))
    return Case(*server, first, second)


def test_rotation_recovers_lost_commit_acknowledgement(case: Case, monkeypatch: pytest.MonkeyPatch) -> None:
    class LostAcknowledgement(psycopg.Connection):
        commit_count = 0

        def commit(self) -> None:
            self.commit_count += 1
            super().commit()
            if self.commit_count == 2:
                raise psycopg.OperationalError(f"lost acknowledgement for {PASSWORD}")

    monkeypatch.setattr(module.psycopg, "connect", LostAcknowledgement.connect)
    repo = case.repo()
    with pytest.raises(RepositoryError) as caught:
        repo.write(case.first, SECRET, expected_generation=1)
    assert_safe_error(caught, case.dsn)
    assert repo.read(case.first) == SECRET
    committed_state = case.state()
    assert len(committed_state[3]) == 1
    with CONNECT(case.admin) as conn:
        allocation = conn.execute("SELECT last_value FROM b05_private.credential_nonce_counter").fetchone()

    seal = Mock(wraps=module._seal)
    monkeypatch.setattr(module, "_seal", seal)
    assert repo.write(case.first, SECRET, expected_generation=1) is None
    with pytest.raises(RepositoryError) as conflict:
        repo.write(case.first, b"different synthetic credential", expected_generation=1)
    assert_safe_error(conflict, case.dsn)
    seal.assert_not_called()
    assert case.state() == committed_state
    with CONNECT(case.admin) as conn:
        assert conn.execute("SELECT last_value FROM b05_private.credential_nonce_counter").fetchone() == allocation


def test_competing_rotation_rechecks_receipt_before_sealing(case: Case, monkeypatch: pytest.MonkeyPatch) -> None:
    repo = case.repo()
    seal = Mock(wraps=module._seal)

    class InterleavedWrite(psycopg.Connection):
        def commit(self) -> None:
            super().commit()
            with monkeypatch.context() as competing:
                competing.setattr(module.psycopg, "connect", CONNECT)
                repo.write(case.first, SECRET, expected_generation=1)

    monkeypatch.setattr(module, "_seal", seal)
    monkeypatch.setattr(module.psycopg, "connect", InterleavedWrite.connect)
    assert repo.write(case.first, SECRET, expected_generation=1) is None
    seal.assert_called_once()
    assert case.state()[2] == [(case.first.integration_id, "connected", 2)]
    assert len(case.state()[3]) == 1
    assert repo.read(case.first) == SECRET


def test_rotation_receipts_are_private_and_tenant_scoped(case: Case) -> None:
    case.repo().write(case.first, SECRET, expected_generation=1)
    with CONNECT(case.dsn) as conn:
        for workspace_id, expected_count in ((case.second.workspace_id, 0), (case.first.workspace_id, 1)):
            conn.execute("SELECT set_config('app.b05_workspace_id', %s, true)", (str(workspace_id),))
            assert conn.execute("SELECT count(*) FROM b05_private.rotation_receipts").fetchone() == (expected_count,)
    with CONNECT(case.admin) as conn:
        for role in ("anon", "authenticated", "service_role"):
            assert conn.execute(
                "SELECT has_table_privilege(%s, 'b05_private.rotation_receipts', 'SELECT')", (role,),
            ).fetchone() == (False,)
        assert conn.execute(
            "SELECT has_table_privilege('b05_backend', 'b05_private.rotation_receipts', 'UPDATE,DELETE')"
        ).fetchone() == (False,)


def test_assisted_lifecycle_keeps_identity_and_revokes_local_credential(case: Case) -> None:
    repo = case.repo()
    context = replace(case.second, integration_id=uuid4())
    identity = module.ProviderIdentity("synthetic-account", calendar_id="synthetic-calendar")
    assert repo.connect(context, identity, SECRET) == 1
    assert repo.read(context) == SECRET

    assert repo.report_failure(context, expected_generation=1, reauth_required=False) == 2
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.read(context)
    assert repo.report_failure(context, expected_generation=2, reauth_required=True) == 3
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.reconnect(context, replace(identity, calendar_id="another-calendar"), SECRET, expected_generation=3)
    assert repo.reconnect(context, identity, b"reconnected", expected_generation=3) == 4
    assert repo.read(context) == b"reconnected"

    assert repo.disconnect(context, expected_generation=4) == 5
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.read(context)
    with CONNECT(case.admin) as conn:
        assert conn.execute("SELECT status FROM public.integrations WHERE id=%s",
                            (context.integration_id,)).fetchone() == ("disconnected",)
        assert conn.execute("SELECT 1 FROM b05_private.connection_credentials WHERE integration_id=%s",
                            (context.integration_id,)).fetchone() is None
        assert conn.execute(
            "SELECT connection_generation, array_agg(event_type ORDER BY event_type) "
            "FROM b05_private.connection_audit WHERE integration_id=%s "
            "GROUP BY connection_generation ORDER BY connection_generation", (context.integration_id,),
        ).fetchall() == [
            (1, ["connected"]), (2, ["error"]), (3, ["reauth_required"]), (4, ["connected"]),
            (5, ["credential_revoked", "disconnected"]),
        ]
    assert repo.reconnect(context, identity, b"fresh", expected_generation=5) == 6
    assert repo.read(context) == b"fresh"


def test_lifecycle_rejects_cross_tenant_and_stale_transitions(case: Case) -> None:
    repo = case.repo()
    wrong_tenant = replace(case.first, workspace_id=case.second.workspace_id)
    before = case.state()
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.disconnect(wrong_tenant, expected_generation=1)
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.report_failure(case.first, expected_generation=2, reauth_required=True)
    assert case.state() == before


def test_whatsapp_number_conflict_leaves_no_integration(case: Case) -> None:
    repo = case.repo()
    first = replace(case.first, integration_id=uuid4())
    second = CredentialContext(case.second.workspace_id, uuid4(), first.provider)
    identity = module.ProviderIdentity("synthetic-account", phone_number_id="synthetic-number")
    assert repo.connect(first, identity, SECRET) == 1
    before = case.state()
    with pytest.raises(RepositoryError) as caught:
        repo.connect(second, identity, SECRET)
    assert_safe_error(caught, case.dsn)
    assert case.state() == before
    with CONNECT(case.admin) as conn:
        public_row = conn.execute(
            "SELECT 1 FROM public.integrations WHERE id=%s", (second.integration_id,),
        ).fetchone()
        assert public_row is None
    assert repo.disconnect(first, expected_generation=1) == 2
    assert repo.connect(second, identity, SECRET) == 1


@pytest.mark.parametrize("identity", [
    module.ProviderIdentity("account", phone_number_id="not-a-calendar"),
    module.ProviderIdentity("account"),
    module.ProviderIdentity(" account", calendar_id="calendar"),
])
def test_invalid_provider_identity_does_not_open_connection(
    identity: module.ProviderIdentity, monkeypatch: pytest.MonkeyPatch
) -> None:
    connect = Mock()
    monkeypatch.setattr(module.psycopg, "connect", connect)
    repo = CredentialRepository("synthetic", KeyRing({1: OLD}, active_version=1))
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        repo.connect(CredentialContext(uuid4(), uuid4(), Provider.GOOGLE_CALENDAR), identity, SECRET)
    connect.assert_not_called()


def assert_safe_error(caught: pytest.ExceptionInfo[RepositoryError], dsn: str) -> None:
    assert str(caught.value) == ERROR
    rendered = "".join(traceback.format_exception(caught.value))
    assert PASSWORD not in rendered
    assert dsn not in rendered
    assert SECRET.decode() not in rendered
    assert repr(OLD) not in rendered


def test_distinct_fresh_owned_connections_and_order(case: Case, monkeypatch: pytest.MonkeyPatch) -> None:
    events = []
    handles = []
    original_seal = module._seal

    class TrackingConnection(psycopg.Connection):
        def commit(self) -> None:
            super().commit()
            events.append("commit")

    def connect(*args: object, **kwargs: object) -> psycopg.Connection:
        conn = TrackingConnection.connect(*args, **kwargs)
        handles.append(conn)
        return conn

    def seal(*args: object, **kwargs: object) -> object:
        events.append("seal")
        return original_seal(*args, **kwargs)

    monkeypatch.setattr(module.psycopg, "connect", connect)
    monkeypatch.setattr(module, "_seal", seal)
    repo = case.repo()
    repo.write(case.first, SECRET, expected_generation=1)
    assert repo.read(case.first) == SECRET
    assert events == ["commit", "seal", "commit"]
    assert len(handles) == 2
    assert handles[0] is not handles[1]
    assert all(conn.closed for conn in handles)
    assert case.state()[2] == [(case.first.integration_id, "connected", 2)]
    repo.write(case.first, b"rotated", expected_generation=2)
    assert case.state()[2] == [(case.first.integration_id, "connected", 2),
                                (case.first.integration_id, "credential_rotated", 3)]


def test_commit_failure_does_not_seal(case: Case, monkeypatch: pytest.MonkeyPatch) -> None:
    events = []

    class FailedCommit(psycopg.Connection):
        def commit(self) -> None:
            raise psycopg.OperationalError(f"{PASSWORD} {SECRET.decode()}")

    def connect(*args: object, **kwargs: object) -> psycopg.Connection:
        return FailedCommit.connect(*args, **kwargs)

    def seal(*args: object, **kwargs: object) -> None:
        events.append("seal")

    monkeypatch.setattr(module.psycopg, "connect", connect)
    monkeypatch.setattr(module, "_seal", seal)
    before = case.state()
    with pytest.raises(RepositoryError) as caught:
        case.repo().write(case.first, SECRET, expected_generation=1)
    assert_safe_error(caught, case.dsn)
    assert events == []
    assert case.state() == before


@pytest.mark.parametrize("role", ["postgres", "b05_other", "b05_noinherit", "b05_bypass"])
def test_unexpected_or_privileged_login_rejected(case: Case, role: str) -> None:
    before = case.state()
    dsn = make_conninfo(case.admin, user=role)
    with pytest.raises(RepositoryError) as caught:
        CredentialRepository(dsn, KeyRing({1: OLD}, active_version=1)).write(case.first, SECRET, expected_generation=1)
    assert_safe_error(caught, dsn)
    assert case.state() == before


def test_changed_session_role_and_allocator_owner_rejected(case: Case) -> None:
    before = case.state()
    changed = make_conninfo(case.dsn, options="-c role=b05_backend")
    with pytest.raises(RepositoryError) as caught:
        CredentialRepository(changed, KeyRing({1: OLD}, active_version=1)).write(
            case.first, SECRET, expected_generation=1
        )
    assert_safe_error(caught, changed)
    with CONNECT(case.admin, autocommit=True) as conn:
        conn.execute("ALTER SEQUENCE b05_private.credential_nonce_counter OWNER TO b05_owner")
        conn.execute("GRANT b05_owner TO b05_test")
    try:
        with pytest.raises(RepositoryError) as caught:
            case.repo().write(case.first, SECRET, expected_generation=1)
        assert_safe_error(caught, case.dsn)
        assert case.state() == before
    finally:
        with CONNECT(case.admin, autocommit=True) as conn:
            conn.execute("REVOKE b05_owner FROM b05_test")
            conn.execute("ALTER SEQUENCE b05_private.credential_nonce_counter OWNER TO postgres")


def test_rejected_writes_leave_all_logical_state_unchanged(case: Case) -> None:
    repo = case.repo()
    repo.write(case.first, SECRET, expected_generation=1)
    repo.write(case.second, b"other", expected_generation=1)
    wrong_tenant = replace(case.first, workspace_id=case.second.workspace_id)
    wrong_provider = replace(case.first, provider=Provider.GOOGLE_CALENDAR)
    for context, payload in [(wrong_tenant, SECRET), (wrong_provider, SECRET), (case.first, b"stale rotation")]:
        before = case.state()
        with pytest.raises(RepositoryError) as caught:
            repo.write(context, payload, expected_generation=1)
        assert_safe_error(caught, case.dsn)
        assert case.state() == before
    for context in (wrong_tenant, wrong_provider):
        before = case.state()
        with pytest.raises(RepositoryError) as caught:
            repo.read(context)
        assert_safe_error(caught, case.dsn)
        assert case.state() == before
    with CONNECT(case.admin, autocommit=True) as conn:
        conn.execute("UPDATE b05_private.connections SET status='disconnected' WHERE integration_id=%s",
                     (case.first.integration_id,))
    before = case.state()
    for operation in (lambda: repo.read(case.first), lambda: repo.write(case.first, SECRET, expected_generation=2)):
        with pytest.raises(RepositoryError) as caught:
            operation()
        assert_safe_error(caught, case.dsn)
        assert case.state() == before
    assert repo.read(case.second) == b"other"


def test_late_audit_failure_rolls_back_and_burns_counter(case: Case) -> None:
    repo = case.repo()
    repo.write(case.first, SECRET, expected_generation=1)
    before = case.state()
    with CONNECT(case.admin, autocommit=True) as conn:
        conn.execute("CREATE OR REPLACE FUNCTION b05_private.fail_audit() RETURNS trigger LANGUAGE plpgsql "
                     "AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END $$")
        conn.execute("CREATE TRIGGER fail_audit BEFORE INSERT ON b05_private.connection_audit "
                     "FOR EACH ROW EXECUTE FUNCTION b05_private.fail_audit()")
    try:
        with pytest.raises(RepositoryError) as caught:
            repo.write(case.first, b"never committed", expected_generation=2)
        assert_safe_error(caught, case.dsn)
        assert case.state() == before
        with CONNECT(case.admin) as conn:
            burned = conn.execute("SELECT last_value FROM b05_private.credential_nonce_counter").fetchone()[0]
    finally:
        with CONNECT(case.admin, autocommit=True) as conn:
            conn.execute("DROP TRIGGER fail_audit ON b05_private.connection_audit")
    repo.write(case.first, b"retry", expected_generation=2)
    assert int.from_bytes(case.state()[1][0][2], "big") > burned
    assert repo.read(case.first) == b"retry"


def test_restore_old_read_only_and_distinct_new_key(case: Case) -> None:
    repo = case.repo()
    repo.write(case.first, SECRET, expected_generation=1)
    repo.write(case.second, b"old-second", expected_generation=1)
    old = case.repo(KeyRing({1: OLD}, active_version=None))
    assert old.read(case.first) == SECRET
    before = case.state()
    with pytest.raises(RepositoryError) as caught:
        old.write(case.first, SECRET, expected_generation=2)
    assert_safe_error(caught, case.dsn)
    assert case.state() == before
    with CONNECT(case.admin, autocommit=True) as conn:
        conn.execute("ALTER SEQUENCE b05_private.credential_nonce_counter RESTART WITH 1")
    rotated = case.repo(KeyRing({1: OLD, 2: NEW}, active_version=2))
    assert rotated.read(case.first) == SECRET
    rotated.write(case.first, b"new-key", expected_generation=2)
    assert rotated.read(case.first) == b"new-key"
    assert rotated.read(case.second) == b"old-second"
    with pytest.raises(RepositoryError):
        old.read(case.first)


@pytest.mark.parametrize("operation", ["read", "write"])
def test_connection_timeout_is_bounded_and_redacted(operation: str, monkeypatch: pytest.MonkeyPatch) -> None:
    dsn = make_conninfo(host="synthetic.invalid", password=PASSWORD, connect_timeout=0)
    context = CredentialContext(uuid4(), uuid4(), Provider.GOOGLE_CALENDAR)
    repository = CredentialRepository(dsn, KeyRing({1: OLD}, active_version=1))
    attempts: list[tuple[str, object]] = []

    def fail(conninfo: str, **kwargs: object) -> psycopg.Connection:
        attempts.append((conninfo, kwargs.get("connect_timeout")))
        raise psycopg.errors.ConnectionTimeout(f"{dsn} {SECRET.decode()} {OLD!r}")

    def invoke() -> None:
        if operation == "read":
            repository.read(context)
        else:
            repository.write(context, SECRET, expected_generation=1)

    monkeypatch.setattr(module.psycopg, "connect", fail)
    with pytest.raises(RepositoryError) as caught:
        invoke()
    assert_safe_error(caught, dsn)
    assert attempts == [(dsn, 5)]


@pytest.mark.parametrize("invalid_dsn", [pytest.param("", id="empty"), pytest.param(None, id="non-string")])
def test_invalid_dsn_is_rejected_without_connecting(invalid_dsn: object, monkeypatch: pytest.MonkeyPatch) -> None:
    connect = Mock()
    monkeypatch.setattr(module.psycopg, "connect", connect)
    with pytest.raises(RepositoryError, match=f"^{ERROR}$"):
        CredentialRepository(cast("str", invalid_dsn), KeyRing({1: OLD}, active_version=1))
    connect.assert_not_called()


@pytest.mark.parametrize(("closed", "autocommit", "status"), [
    pytest.param(True, False, TransactionStatus.IDLE, id="closed"),
    pytest.param(False, True, TransactionStatus.IDLE, id="autocommit"),
    pytest.param(False, False, TransactionStatus.INTRANS, id="non-idle"),
])
def test_unsuitable_connection_is_rejected_before_any_sql(
    closed: bool, autocommit: bool, status: TransactionStatus, monkeypatch: pytest.MonkeyPatch
) -> None:
    dsn = make_conninfo(host="synthetic.invalid", password=PASSWORD)
    context = CredentialContext(uuid4(), uuid4(), Provider.GOOGLE_CALENDAR)
    repository = CredentialRepository(dsn, KeyRing({1: OLD}, active_version=1))
    connection = Mock(spec=psycopg.Connection, closed=closed, autocommit=autocommit)
    connection.info.transaction_status = status
    monkeypatch.setattr(module.psycopg, "connect", Mock(return_value=connection))

    with pytest.raises(RepositoryError) as caught:
        repository.write(context, SECRET, expected_generation=1)
    assert_safe_error(caught, dsn)
    connection.execute.assert_not_called()
    connection.commit.assert_not_called()
    connection.close.assert_called_once_with()
