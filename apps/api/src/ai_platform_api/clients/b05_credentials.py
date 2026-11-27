"""Server-side credential custody using a dedicated backend login.

After a restore or allocator rewind, configure a distinct fresh active key and
retain prior versions for decryption only. Never share a write key across allocators.
"""

from contextlib import closing
from dataclasses import dataclass
from typing import Literal

import psycopg
from psycopg.pq import TransactionStatus

from ai_platform_api.clients.b05_rotation_receipts import record_rotation, replayed_rotation
from ai_platform_api.security.b05_credentials import (
    CredentialContext,
    CredentialEnvelope,
    KeyRing,
    Provider,
    _seal,
    open_credential,
)

_CONNECT_TIMEOUT_SECONDS = 5
_UnavailableStatus = Literal["reauth_required", "error", "disconnected"]


@dataclass(frozen=True)
class ProviderIdentity:
    external_account_id: str
    phone_number_id: str | None = None
    calendar_id: str | None = None

    def validate(self, provider: Provider) -> None:
        if provider == Provider.WHATSAPP_CLOUD and self.calendar_id is None:
            resource = self.phone_number_id
        elif provider == Provider.GOOGLE_CALENDAR and self.phone_number_id is None:
            resource = self.calendar_id
        else:
            raise RepositoryError("Credential operation rejected")
        for value in (self.external_account_id, resource):
            if not isinstance(value, str) or not value or value.strip() != value or not value.isprintable():
                raise RepositoryError("Credential operation rejected")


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

    @staticmethod
    def _reserve_nonce(conn: psycopg.Connection) -> int:
        counter = conn.execute("SELECT nextval('b05_private.credential_nonce_counter')").fetchone()[0]
        conn.commit()
        return counter

    @staticmethod
    def _store(conn: psycopg.Connection, context: CredentialContext, envelope: CredentialEnvelope) -> None:
        conn.execute(
            "INSERT INTO b05_private.connection_credentials "
            "(workspace_id,integration_id,key_version,nonce,ciphertext) VALUES (%s,%s,%s,%s,%s) "
            "ON CONFLICT (workspace_id,integration_id) DO UPDATE "
            "SET key_version=EXCLUDED.key_version, nonce=EXCLUDED.nonce, ciphertext=EXCLUDED.ciphertext",
            (context.workspace_id, context.integration_id, envelope.key_version, envelope.nonce, envelope.ciphertext),
        )

    @staticmethod
    def _audit(conn: psycopg.Connection, context: CredentialContext, event: str, generation: int) -> None:
        conn.execute(
            "INSERT INTO b05_private.connection_audit "
            "(workspace_id,integration_id,event_type,connection_generation) VALUES (%s,%s,%s,%s)",
            (context.workspace_id, context.integration_id, event, generation),
        )

    @staticmethod
    def _set_status(conn: psycopg.Connection, context: CredentialContext, status: str, generation: int) -> None:
        conn.execute(
            "UPDATE b05_private.connections SET status=%s,generation=%s,updated_at=now() "
            "WHERE workspace_id=%s AND integration_id=%s",
            (status, generation, context.workspace_id, context.integration_id),
        )
        legacy_status = {"connected": "active", "disconnected": "disconnected"}.get(status, "pending")
        conn.execute(
            "UPDATE public.integrations SET status=%s WHERE workspace_id=%s AND id=%s",
            (legacy_status, context.workspace_id, context.integration_id),
        )

    def connect(self, context: CredentialContext, identity: ProviderIdentity, plaintext: bytes) -> int:
        """Register an identity and seal its credential from a trusted server-side caller."""
        return self._activate(context, identity, plaintext, expected_generation=None)

    def reconnect(
        self, context: CredentialContext, identity: ProviderIdentity, plaintext: bytes, *, expected_generation: int
    ) -> int:
        """Restore the same provider identity; identity replacement is not reconnection."""
        if type(expected_generation) is not int or expected_generation < 1:
            raise RepositoryError("Credential operation failed")
        return self._activate(context, identity, plaintext, expected_generation=expected_generation)

    def _activate(
        self,
        context: CredentialContext,
        identity: ProviderIdentity,
        plaintext: bytes,
        *,
        expected_generation: int | None,
    ) -> int:
        try:
            identity.validate(context.provider)
            with closing(psycopg.connect(self._dsn, connect_timeout=_CONNECT_TIMEOUT_SECONDS)) as conn:
                self._check_connection(conn)
                envelope = _seal(self._keyring, context, plaintext, counter=self._reserve_nonce(conn))
                self._scope(conn, context)
                identifiers = (identity.external_account_id, identity.phone_number_id, identity.calendar_id)
                if expected_generation is None:
                    conn.execute(
                        "INSERT INTO public.integrations(id,workspace_id,type,status) VALUES (%s,%s,%s,'active')",
                        (context.integration_id, context.workspace_id, context.provider.value),
                    )
                    conn.execute(
                        "INSERT INTO b05_private.connections "
                        "(workspace_id,integration_id,provider,external_account_id,phone_number_id,calendar_id,status) "
                        "VALUES (%s,%s,%s,%s,%s,%s,'connected')",
                        (context.workspace_id, context.integration_id, context.provider.value, *identifiers),
                    )
                    generation = 1
                else:
                    row = conn.execute(
                        "SELECT generation,status,external_account_id,phone_number_id,calendar_id "
                        "FROM b05_private.connections WHERE workspace_id=%s AND integration_id=%s AND provider=%s "
                        "FOR UPDATE", (context.workspace_id, context.integration_id, context.provider.value),
                    ).fetchone()
                    if not row or row[0] != expected_generation or row[1] == "connected" or row[2:] != identifiers:
                        raise RepositoryError("Credential operation rejected")
                    generation = expected_generation + 1
                    self._set_status(conn, context, "connected", generation)
                self._store(conn, context, envelope)
                self._audit(conn, context, "connected", generation)
                conn.commit()
                return generation
        except Exception:
            raise RepositoryError("Credential operation failed") from None

    def report_failure(self, context: CredentialContext, *, expected_generation: int, reauth_required: bool) -> int:
        """Record a trusted caller's classification; stale reports cannot disable a newer connection."""
        if type(reauth_required) is not bool:
            raise RepositoryError("Credential operation failed")
        return self._deactivate(context, expected_generation, "reauth_required" if reauth_required else "error")

    def disconnect(self, context: CredentialContext, *, expected_generation: int) -> int:
        """Disable the connection and erase its local envelope without calling the provider."""
        return self._deactivate(context, expected_generation, "disconnected")

    def _deactivate(self, context: CredentialContext, expected_generation: int, status: _UnavailableStatus) -> int:
        try:
            if type(expected_generation) is not int or expected_generation < 1:
                raise RepositoryError("Credential operation rejected")
            with closing(psycopg.connect(self._dsn, connect_timeout=_CONNECT_TIMEOUT_SECONDS)) as conn:
                self._check_connection(conn)
                self._scope(conn, context)
                row = conn.execute(
                    "SELECT generation,status FROM b05_private.connections "
                    "WHERE workspace_id=%s AND integration_id=%s AND provider=%s FOR UPDATE",
                    (context.workspace_id, context.integration_id, context.provider.value),
                ).fetchone()
                if not row or row[0] != expected_generation or row[1] in {status, "disconnected"}:
                    raise RepositoryError("Credential operation rejected")
                if row[1] == "reauth_required" and status == "error":
                    raise RepositoryError("Credential operation rejected")
                generation = expected_generation + 1
                self._set_status(conn, context, status, generation)
                self._audit(conn, context, status, generation)
                if status == "disconnected":
                    deleted = conn.execute(
                        "DELETE FROM b05_private.connection_credentials WHERE workspace_id=%s AND integration_id=%s",
                        (context.workspace_id, context.integration_id),
                    )
                    if deleted.rowcount:
                        self._audit(conn, context, "credential_revoked", generation)
                conn.commit()
                return generation
        except Exception:
            raise RepositoryError("Credential operation failed") from None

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
                counter = self._reserve_nonce(conn)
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
                self._store(conn, context, envelope)
                record_rotation(conn, self._keyring, context, plaintext, expected_generation, envelope.key_version)
                self._audit(conn, context, "credential_rotated" if existing else "connected", generation)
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
