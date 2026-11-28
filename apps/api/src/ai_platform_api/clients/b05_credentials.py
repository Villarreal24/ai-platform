"""Server-side credential custody using a dedicated backend login.

After a restore or allocator rewind, configure a distinct fresh active key and
retain prior versions for decryption only. Never share a write key across allocators.
"""

from contextlib import closing

import psycopg
from psycopg.pq import TransactionStatus

from ai_platform_api.clients.b05_rotation_receipts import record_rotation, replayed_rotation
from ai_platform_api.security.b05_credentials import (
    CredentialContext,
    CredentialEnvelope,
    KeyRing,
    _seal,
    open_credential,
)

_CONNECT_TIMEOUT_SECONDS = 5


class RepositoryError(Exception):
    """A static, secret-free credential repository failure."""


class CredentialRepository:
    def __init__(self, dsn: str, keyring: KeyRing) -> None:
        if not isinstance(dsn, str) or not dsn:
            raise RepositoryError("Credential operation failed")
        self._dsn = dsn
        self._keyring = keyring

    @staticmethod
    def _check_connection(conn: psycopg.Connection) -> None:
        if conn.closed or conn.autocommit or conn.info.transaction_status != TransactionStatus.IDLE:
            raise RepositoryError("Credential repository unavailable")
        role = conn.execute(
            "SELECT session_user = current_user AND r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolbypassrls "
            "AND pg_has_role(current_user, 'b05_backend', 'USAGE') "
            "AND NOT pg_has_role(r.oid, c.relowner, 'MEMBER') "
            "FROM pg_roles r JOIN pg_class c ON c.oid = 'b05_private.credential_nonce_counter'::regclass "
            "WHERE r.rolname = current_user AND c.relkind = 'S'"
        ).fetchone()
        if not role or not role[0]:
            raise RepositoryError("Credential repository unavailable")

    @staticmethod
    def _scope(conn: psycopg.Connection, context: CredentialContext) -> None:
        conn.execute("SELECT set_config('app.b05_workspace_id', %s, true)", (str(context.workspace_id),))

    def write(self, context: CredentialContext, plaintext: bytes, *, expected_generation: int) -> None:
        """Rotate once for this generation and exact payload; replay success without mutating."""
        try:
            if type(expected_generation) is not int or not 0 < expected_generation < 2**31:
                raise ValueError("Invalid credential generation")
            with closing(psycopg.connect(self._dsn, connect_timeout=_CONNECT_TIMEOUT_SECONDS)) as conn:
                self._check_connection(conn)
                self._scope(conn, context)
                if replayed_rotation(conn, self._keyring, context, plaintext, expected_generation):
                    return
                counter = conn.execute("SELECT nextval('b05_private.credential_nonce_counter')").fetchone()[0]
                conn.commit()
                self._scope(conn, context)
                row = conn.execute(
                    "SELECT generation, status FROM b05_private.connections "
                    "WHERE workspace_id=%s AND integration_id=%s AND provider=%s FOR UPDATE",
                    (context.workspace_id, context.integration_id, context.provider.value),
                ).fetchone()
                # A competing rotation may have committed between allocation and the row lock.
                if replayed_rotation(conn, self._keyring, context, plaintext, expected_generation):
                    return
                if not row or row[0] != expected_generation or row[1] != "connected":
                    raise RepositoryError("Credential operation rejected")
                envelope = _seal(self._keyring, context, plaintext, counter=counter)
                existing = conn.execute(
                    "SELECT 1 FROM b05_private.connection_credentials WHERE workspace_id=%s AND integration_id=%s",
                    (context.workspace_id, context.integration_id),
                ).fetchone()
                generation = row[0] + 1
                conn.execute(
                    "UPDATE b05_private.connections SET generation=%s, updated_at=now() "
                    "WHERE workspace_id=%s AND integration_id=%s",
                    (generation, context.workspace_id, context.integration_id),
                )
                conn.execute(
                    "INSERT INTO b05_private.connection_credentials "
                    "(workspace_id,integration_id,key_version,nonce,ciphertext) VALUES (%s,%s,%s,%s,%s) "
                    "ON CONFLICT (workspace_id,integration_id) DO UPDATE SET "
                    "key_version=EXCLUDED.key_version, nonce=EXCLUDED.nonce, ciphertext=EXCLUDED.ciphertext",
                    (context.workspace_id, context.integration_id, envelope.key_version, envelope.nonce,
                     envelope.ciphertext),
                )
                record_rotation(conn, self._keyring, context, plaintext, expected_generation, envelope.key_version)
                conn.execute(
                    "INSERT INTO b05_private.connection_audit "
                    "(workspace_id,integration_id,event_type,connection_generation) VALUES (%s,%s,%s,%s)",
                    (context.workspace_id, context.integration_id, "credential_rotated" if existing else "connected",
                     generation),
                )
                conn.commit()
        except Exception:
            raise RepositoryError("Credential operation failed") from None

    def read(self, context: CredentialContext) -> bytes:
        """Return authenticated bytes only for an existing connected identity."""
        try:
            with closing(psycopg.connect(self._dsn, connect_timeout=_CONNECT_TIMEOUT_SECONDS)) as conn:
                self._check_connection(conn)
                self._scope(conn, context)
                row = conn.execute(
                    "SELECT c.key_version,c.nonce,c.ciphertext FROM b05_private.connection_credentials c "
                    "JOIN b05_private.connections i ON i.workspace_id=c.workspace_id "
                    "AND i.integration_id=c.integration_id WHERE i.workspace_id=%s AND i.integration_id=%s "
                    "AND i.provider=%s AND i.status='connected'",
                    (context.workspace_id, context.integration_id, context.provider.value),
                ).fetchone()
                if not row:
                    raise RepositoryError("Credential operation rejected")
                return open_credential(self._keyring, context, CredentialEnvelope(*row))
        except Exception:
            raise RepositoryError("Credential operation failed") from None
