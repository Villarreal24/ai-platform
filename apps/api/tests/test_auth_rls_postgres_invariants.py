"""Real PostgreSQL integration tests verifying 012_auth_rls_hardening.sql invariants."""

import os
import shutil
import subprocess

import pytest

import test_postgres_invariants as postgres_runner
from test_postgres_invariants import (
    MIGRATIONS_DIR,
    REPO_ROOT,
    SUPABASE_COMPAT_SHIM,
    _run_with_disposable_database,
    _run_with_docker_postgres,
)

AUTH_RLS_INVARIANTS_SQL = REPO_ROOT / "supabase" / "tests" / "auth_rls_invariants.sql"
AUTH_USERS_CONFIRMED_SHIM = (
    "ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ;"
)


def test_auth_rls_hardening_migration_invariants_on_real_postgres(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Apply all migrations 001..012 and verify auth/RLS hardening invariants on real PostgreSQL."""
    auth_hardening = MIGRATIONS_DIR / "012_auth_rls_hardening.sql"
    assert auth_hardening.is_file()
    # This suite checks the exact policy inventory of the auth-hardening baseline.
    # The B05 invariants separately exercise the complete migration chain.
    migration_files = sorted(path for path in MIGRATIONS_DIR.glob("*.sql") if path <= auth_hardening)
    assert AUTH_RLS_INVARIANTS_SQL.is_file()

    monkeypatch.setattr(postgres_runner, "INVARIANTS_SQL_PATH", AUTH_RLS_INVARIANTS_SQL)

    sql_scripts: list[tuple[str, str]] = [
        ("00_supabase_shim.sql", SUPABASE_COMPAT_SHIM),
        ("00_auth_users_confirmed_shim.sql", AUTH_USERS_CONFIRMED_SHIM),
    ]
    for path in migration_files:
        sql_scripts.append((path.name, path.read_text(encoding="utf-8")))

    test_db_url = os.environ.get("TEST_DATABASE_URL")
    psql_bin = shutil.which("psql")
    if test_db_url and psql_bin:
        combined_output = _run_with_disposable_database(
            psql_bin, test_db_url, sql_scripts
        )
    else:
        docker_bin = shutil.which("docker")
        if not docker_bin:
            pytest.skip("Neither TEST_DATABASE_URL+psql nor docker CLI is available")
        docker_ok = subprocess.run(
            [docker_bin, "info"],
            capture_output=True,
            text=True,
            check=False,
        )
        if docker_ok.returncode != 0:
            pytest.skip(f"Docker daemon unavailable: {docker_ok.stderr.strip()}")
        combined_output = _run_with_docker_postgres(sql_scripts)

    assert "ALL AUTH RLS HARDENING INVARIANTS PASSED" in combined_output
