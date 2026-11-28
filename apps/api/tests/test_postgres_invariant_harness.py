"""Provisioning-boundary regressions without a real database or Docker daemon."""

import subprocess

import pytest

import test_postgres_invariants as invariants


def test_b02_external_runner_receives_only_legacy_migrations(monkeypatch: pytest.MonkeyPatch) -> None:
    """The disposable database must not create cluster-global B05 roles."""
    monkeypatch.setenv("TEST_DATABASE_URL", "postgresql://synthetic.invalid/postgres")
    monkeypatch.setattr(invariants.shutil, "which", lambda name: f"/fake/{name}")
    calls = []

    def run_database(psql_bin: str, url: str, scripts: list[tuple[str, str]]) -> str:
        calls.append((psql_bin, url, scripts))
        return "ALL B02 POSTGRESQL INTEGRATION ASSERTIONS PASSED"

    monkeypatch.setattr(invariants, "_run_with_disposable_database", run_database)
    invariants.test_migrations_and_b02_invariants_pass_on_real_postgres()

    assert len(calls) == 1
    psql_bin, url, scripts = calls[0]
    assert psql_bin == "/fake/psql"
    assert url == "postgresql://synthetic.invalid/postgres"
    assert [label[:3] for label, _ in scripts] == ["00_", "001", "002", "003", "004", "005", "006"]
    assert all("CREATE ROLE b05_backend" not in sql for _, sql in scripts)


def test_b05_docker_provisions_cache_miss_with_default_pull(monkeypatch: pytest.MonkeyPatch) -> None:
    """A simulated uncached image is provisionable without touching Docker."""
    monkeypatch.setattr(invariants.shutil, "which", lambda name: f"/fake/{name}")
    calls = []
    scripts_seen = []

    def run(args: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
        calls.append(args)
        if args[1] == "run" and "--pull=never" in args:
            raise subprocess.CalledProcessError(125, args, stderr="image not found locally")
        output = "170012\n" if args[1] == "exec" else ""
        return subprocess.CompletedProcess(args, 0, stdout=output, stderr="")

    def run_sql(base_cmd: list[str], scripts: list[tuple[str, str]]) -> str:
        scripts_seen.extend(label for label, _ in scripts)
        return "ALL B05 POSTGRESQL INTEGRATION ASSERTIONS PASSED"

    monkeypatch.setattr(invariants.subprocess, "run", run)
    monkeypatch.setattr(invariants, "_run_psql_sequence", run_sql)
    invariants.test_b05_permissions_and_tenant_identity_on_real_postgres()

    run_args = next(args for args in calls if args[1] == "run")
    assert run_args[-1] == "postgres:17-alpine"
    assert not any(arg.startswith("--pull") for arg in run_args)
    auth_hardening = scripts_seen.index("012_auth_rls_hardening.sql")
    private_connections = scripts_seen.index("013_b05_private_connections.sql")
    assert auth_hardening < private_connections
    versions = [label.split("_", 1)[0] for label in scripts_seen if label[:3].isdigit()]
    assert len(versions) == len(set(versions))
    assert "b05_invariants.sql" in scripts_seen
    assert any(args[1] == "exec" and "SHOW server_version_num" in args for args in calls)
