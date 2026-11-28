"""Disposable PostgreSQL proof for the B05 nonce allocator."""

import os
import subprocess
from unittest.mock import patch

import pytest

from test_postgres_invariants import MIGRATIONS_DIR, REPO_ROOT, SUPABASE_COMPAT_SHIM


def test_allocator_runner_allows_docker_default_pull_on_cache_miss() -> None:
    """Model Docker's cache-miss boundary without pulling an image."""
    def docker_run(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
        assert "--pull=never" not in command
        assert not any(arg.startswith("--pull=") for arg in command)
        assert command[0:2] == ["docker", "run"]
        return subprocess.CompletedProcess(command, 0, "ALL B05 NONCE ALLOCATOR ASSERTIONS PASSED", "")

    with patch.dict(os.environ, clear=True), patch.object(subprocess, "run", side_effect=docker_run):
        test_nonce_allocator_on_postgres_17()


def test_owner_membership_negative_control() -> None:
    """Grant owner membership only in an isolated container and expect rejection."""
    run = subprocess.run

    def misconfigured_run(command: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
        sql = str(kwargs["input"])
        marker = "\\set ON_ERROR_STOP on"
        assert marker in sql
        kwargs["input"] = sql.replace(marker, "GRANT postgres TO b05_backend;\n" + marker, 1)
        return run(command, **kwargs)

    with (
        patch.object(subprocess, "run", side_effect=misconfigured_run),
        pytest.raises(AssertionError, match="backend must not own or belong to sequence owner"),
    ):
        test_nonce_allocator_on_postgres_17()


def test_nonce_allocator_on_postgres_17() -> None:
    """Exercise committed and rolled-back allocations and effective privileges."""
    assert "TEST_DATABASE_URL" not in os.environ
    allocator = MIGRATIONS_DIR / "014_b05_nonce_allocator.sql"
    migrations = sorted(path for path in MIGRATIONS_DIR.glob("*.sql") if path.name < allocator.name)
    scripts = [SUPABASE_COMPAT_SHIM, *(path.read_text(encoding="utf-8") for path in migrations)]
    scripts.append("""
        ALTER DEFAULT PRIVILEGES IN SCHEMA b05_private
          GRANT ALL ON SEQUENCES TO PUBLIC, anon, authenticated, service_role;
    """)
    scripts.append(allocator.read_text(encoding="utf-8"))
    scripts.append((REPO_ROOT / "supabase/tests/b05_nonce_allocator.sql").read_text(encoding="utf-8"))
    result = subprocess.run(
        [
            "docker", "run", "--rm", "-i", "--network=none",
            "--user", "postgres", "postgres:17-alpine", "sh", "-c",
            "initdb -D /tmp/pgdata -A trust >/dev/null && "
            "pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp' -w start >/dev/null && "
            "psql -h /tmp -U postgres -d postgres -X -v ON_ERROR_STOP=1",
        ],
        input="\n".join(scripts),
        text=True,
        capture_output=True,
        check=False,
    )
    assert result.returncode == 0, (
        f"SQL failed (exit {result.returncode}):\nSTDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
    )
    assert "ALL B05 NONCE ALLOCATOR ASSERTIONS PASSED" in result.stdout
