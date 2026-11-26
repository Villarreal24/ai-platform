"""Disposable PostgreSQL proof for the B05 nonce allocator."""

import os
import subprocess

from test_postgres_invariants import MIGRATIONS_DIR, REPO_ROOT, SUPABASE_COMPAT_SHIM


def test_nonce_allocator_on_postgres_17() -> None:
    """Exercise committed and rolled-back allocations and effective privileges."""
    assert "TEST_DATABASE_URL" not in os.environ
    migrations = sorted(path for path in MIGRATIONS_DIR.glob("*.sql") if path.name[:3] <= "012")
    allocator = MIGRATIONS_DIR / "013_b05_nonce_allocator.sql"
    scripts = [SUPABASE_COMPAT_SHIM, *(path.read_text(encoding="utf-8") for path in migrations)]
    scripts.append("""
        ALTER DEFAULT PRIVILEGES IN SCHEMA b05_private
          GRANT ALL ON SEQUENCES TO PUBLIC, anon, authenticated, service_role;
    """)
    if allocator.exists():
        scripts.append(allocator.read_text(encoding="utf-8"))
    scripts.append((REPO_ROOT / "supabase/tests/b05_nonce_allocator.sql").read_text(encoding="utf-8"))
    result = subprocess.run(
        [
            "docker", "run", "--rm", "-i", "--pull=never", "--network=none",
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
