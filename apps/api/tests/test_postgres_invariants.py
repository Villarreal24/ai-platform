"""Real PostgreSQL integration tests verifying Supabase migrations 001..006 and B02 invariants."""

import os
import shutil
import subprocess
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"
INVARIANTS_SQL_PATH = REPO_ROOT / "supabase" / "tests" / "b02_invariants.sql"

SUPABASE_COMPAT_SHIM = """
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
$$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS JSONB
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);

GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
"""


def _run_psql_sequence(
    base_cmd: list[str], sql_scripts: list[tuple[str, str]]
) -> str:
    def invoke(sql_text: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            base_cmd,
            input=sql_text,
            capture_output=True,
            text=True,
            check=False,
        )

    for label, sql_text in sql_scripts:
        result = invoke(sql_text)
        assert result.returncode == 0, (
            f"SQL step '{label}' failed (exit {result.returncode}):\n"
            f"STDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
        )

    final = invoke(INVARIANTS_SQL_PATH.read_text(encoding="utf-8"))
    assert final.returncode == 0, (
        f"b02_invariants.sql failed:\nSTDOUT:\n{final.stdout}\nSTDERR:\n{final.stderr}"
    )
    return f"{final.stdout}\n{final.stderr}"


def _run_with_docker_postgres(sql_scripts: list[tuple[str, str]]) -> str:
    container_name = f"b02-pg-invariants-{os.getpid()}"
    subprocess.run(
        [
            "docker",
            "run",
            "-d",
            "--rm",
            "--name",
            container_name,
            "-e",
            "POSTGRES_PASSWORD=postgres",
            "-e",
            "POSTGRES_DB=postgres",
            "postgres:16-alpine",
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    try:
        for _ in range(40):
            ready = subprocess.run(
                [
                    "docker",
                    "exec",
                    "-e",
                    "PGPASSWORD=postgres",
                    container_name,
                    "psql",
                    "-h",
                    "127.0.0.1",
                    "-U",
                    "postgres",
                    "-d",
                    "postgres",
                    "-c",
                    "SELECT 1",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            if ready.returncode == 0:
                break
            time.sleep(0.5)
        else:
            pytest.fail("Ephemeral postgres:16-alpine container did not become ready in time")

        return _run_psql_sequence(
            [
                "docker",
                "exec",
                "-i",
                "-e",
                "PGPASSWORD=postgres",
                container_name,
                "psql",
                "-h",
                "127.0.0.1",
                "-U",
                "postgres",
                "-d",
                "postgres",
                "-v",
                "ON_ERROR_STOP=1",
            ],
            sql_scripts,
        )
    finally:
        subprocess.run(
            ["docker", "rm", "-f", container_name],
            capture_output=True,
            text=True,
            check=False,
        )


def _run_with_disposable_database(
    psql_bin: str, test_db_url: str, sql_scripts: list[tuple[str, str]]
) -> str:
    parts = urlsplit(test_db_url)
    assert parts.scheme in {"postgres", "postgresql"}, (
        "TEST_DATABASE_URL must use postgres:// or postgresql:// URI so tests run "
        "in an isolated disposable database"
    )
    temp_db = f"b02_invariants_{os.getpid()}_{time.monotonic_ns()}"
    isolated_url = urlunsplit(
        (parts.scheme, parts.netloc, f"/{temp_db}", parts.query, parts.fragment)
    )

    subprocess.run(
        [psql_bin, test_db_url, "-v", "ON_ERROR_STOP=1", "-c", f'CREATE DATABASE "{temp_db}";'],
        check=True,
        capture_output=True,
        text=True,
    )
    try:
        return _run_psql_sequence(
            [psql_bin, isolated_url, "-v", "ON_ERROR_STOP=1"],
            sql_scripts,
        )
    finally:
        subprocess.run(
            [
                psql_bin,
                test_db_url,
                "-v",
                "ON_ERROR_STOP=1",
                "-c",
                (
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    f"WHERE datname = '{temp_db}' AND pid <> pg_backend_pid();"
                ),
                "-c",
                f'DROP DATABASE IF EXISTS "{temp_db}";',
            ],
            capture_output=True,
            text=True,
            check=False,
        )


def test_migrations_and_b02_invariants_pass_on_real_postgres():
    """Verify migrations 001..006, RLS policies, triggers, RPC snapshots, and idempotency."""
    migration_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    assert len(migration_files) >= 6, f"Expected >= 6 migrations in {MIGRATIONS_DIR}"
    assert INVARIANTS_SQL_PATH.is_file(), f"Missing {INVARIANTS_SQL_PATH}"

    sql_scripts: list[tuple[str, str]] = [("00_supabase_shim.sql", SUPABASE_COMPAT_SHIM)]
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

    assert "ALL B02 POSTGRESQL INTEGRATION ASSERTIONS PASSED" in combined_output
