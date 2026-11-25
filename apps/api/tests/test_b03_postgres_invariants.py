"""B03 product policies verified against disposable local PostgreSQL."""

import shutil
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

import test_postgres_invariants as postgres_runner
from test_postgres_invariants import (
    MIGRATIONS_DIR,
    REPO_ROOT,
    SUPABASE_COMPAT_SHIM,
    _run_with_docker_postgres,
)

# Supabase grants anon directly, not merely through PUBLIC. Apply these defaults
# before B03 so revoking PUBLIC alone cannot make the ACL regression pass.
SUPABASE_DEFAULT_ACLS = """
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
"""


@pytest.mark.parametrize("case", ["whitespace", "acl", "concurrent", "search_path_upgrade"])
def test_product_invariants_on_local_postgres(
    case: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    if not shutil.which("docker"):
        pytest.skip("Docker unavailable; no database connection attempted")
    image = subprocess.run(
        ["docker", "image", "inspect", "postgres:16-alpine"],
        capture_output=True,
        check=False,
    )
    if image.returncode != 0:
        pytest.skip(
            "Local postgres:16-alpine image unavailable; no image pull attempted"
        )
    scripts = [("shim", SUPABASE_COMPAT_SHIM)]
    upgrade_case = case == "search_path_upgrade"
    if upgrade_case:
        upgrade_sql = (REPO_ROOT / "supabase/tests/b03_search_path_upgrade.sql").read_text(
            encoding="utf-8"
        )
        before_upgrade, after_upgrade = upgrade_sql.split("-- AFTER 010\n")
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if path.name.startswith("007_"):
            scripts.append(("supabase_default_acls", SUPABASE_DEFAULT_ACLS))
        scripts.append((path.name, path.read_text(encoding="utf-8")))
        if upgrade_case and path.name.startswith("009_"):
            scripts.append(("b03_before_010", before_upgrade))
    if upgrade_case:
        scripts.append(("b03_after_010", after_upgrade))
        output = _run_with_docker_postgres(scripts)
        assert "ALL B02 POSTGRESQL INTEGRATION ASSERTIONS PASSED" in output
        return
    assertions = (REPO_ROOT / "supabase/tests/b03_invariants.sql").read_text(
        encoding="utf-8"
    )
    baseline, focused = assertions.split("-- B03 FOCUSED CASES\n")
    cases = dict(
        section.split("\n", 1) for section in focused.split("-- B03 CASE: ")[1:]
    )
    scripts.append(("b03_invariants", baseline))
    if case == "concurrent":
        original_sequence = postgres_runner._run_psql_sequence

        def run_with_concurrency(
            base_cmd: list[str], sql_scripts: list[tuple[str, str]]
        ) -> str:
            output = original_sequence(base_cmd, sql_scripts)
            _assert_concurrent_same_key(base_cmd)
            return output

        # Reuse the shared container lifecycle unchanged; the hook only adds
        # local sessions while that specifically owned container is alive.
        monkeypatch.setattr(postgres_runner, "_run_psql_sequence", run_with_concurrency)
    else:
        scripts.append((f"b03_{case}", cases[case]))
    output = _run_with_docker_postgres(scripts)
    assert "ALL B02 POSTGRESQL INTEGRATION ASSERTIONS PASSED" in output


def _assert_concurrent_same_key(base_cmd: list[str]) -> None:
    command = [*base_cmd, "-Atq"]

    def invoke(sql: str) -> str:
        result = subprocess.run(
            command, input=sql, capture_output=True, text=True, check=False, timeout=20
        )
        assert result.returncode == 0, result.stderr
        return result.stdout.strip()

    def wait_until(sql: str) -> None:
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            if invoke(sql) == "t":
                return
            time.sleep(0.02)
        pytest.fail(f"Concurrent PostgreSQL sessions did not reach barrier: {sql}")

    def create(application_name: str) -> str:
        return invoke(f"""
            SET application_name = '{application_name}';
            SET statement_timeout = '15s';
            BEGIN;
            SET LOCAL request.jwt.claims =
              '{{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}}';
            SET LOCAL ROLE authenticated;
            SELECT public.create_product_idempotent(
              'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'concurrent-same-key',
              '{{"name":"Concurrent same key","description":null,"price":1,"currency":"MXN","is_active":true}}'
            );
            COMMIT;
        """)

    # Hold writes until BOTH independent RPC sessions are in flight. Inspect
    # server lock waits instead of relying on sleeps to manufacture a race.
    with subprocess.Popen(
        command,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    ) as blocker:
        assert blocker.stdin is not None
        blocker.stdin.write("""
            SET application_name = 'b03-write-barrier';
            BEGIN;
            LOCK TABLE public.products IN SHARE MODE;
        """)
        blocker.stdin.flush()
        try:
            wait_until("""
                SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                  WHERE application_name = 'b03-write-barrier'
                    AND state = 'idle in transaction');
            """)
            with ThreadPoolExecutor(max_workers=2) as executor:
                futures = [
                    executor.submit(create, f"b03-create-{index}") for index in range(2)
                ]
                try:
                    wait_until("""
                        SELECT count(*) = 2 FROM pg_stat_activity
                        WHERE application_name IN ('b03-create-0', 'b03-create-1')
                          AND wait_event_type = 'Lock';
                    """)
                finally:
                    _, error = blocker.communicate(input="ROLLBACK;\n", timeout=20)
                    assert blocker.returncode == 0, error
                responses = [future.result(timeout=20) for future in futures]
        finally:
            if blocker.poll() is None:
                blocker.communicate(input="ROLLBACK;\n", timeout=20)
    assert responses[0]
    assert responses[0] == responses[1]
    assert (
        invoke("""
        SELECT
          (SELECT count(*) FROM public.products WHERE name = 'Concurrent same key'),
          (SELECT count(*) FROM public.product_create_receipts
           WHERE workspace_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
             AND idempotency_key = 'concurrent-same-key');
    """)
        == "1|1"
    )
