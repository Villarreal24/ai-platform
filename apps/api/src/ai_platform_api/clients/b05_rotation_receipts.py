"""Scoped receipts for exact, secret-safe credential rotation retries."""

from hmac import compare_digest

import psycopg

from ai_platform_api.security.b05_credentials import CredentialContext, KeyRing, _rotation_tag


def replayed_rotation(
    conn: psycopg.Connection,
    ring: KeyRing,
    context: CredentialContext,
    plaintext: bytes,
    expected_generation: int,
) -> bool:
    receipt = conn.execute(
        "SELECT key_version,request_tag FROM b05_private.rotation_receipts "
        "WHERE workspace_id=%s AND integration_id=%s AND expected_generation=%s",
        (context.workspace_id, context.integration_id, expected_generation),
    ).fetchone()
    if receipt is None:
        return False
    version, stored_tag = receipt
    tag = _rotation_tag(ring, context, plaintext, version=version, expected_generation=expected_generation)
    if not compare_digest(tag, stored_tag):
        raise ValueError("Rotation receipt does not match request")
    return True


def record_rotation(
    conn: psycopg.Connection,
    ring: KeyRing,
    context: CredentialContext,
    plaintext: bytes,
    expected_generation: int,
    key_version: int,
) -> None:
    tag = _rotation_tag(ring, context, plaintext, version=key_version, expected_generation=expected_generation)
    conn.execute(
        "INSERT INTO b05_private.rotation_receipts "
        "(workspace_id,integration_id,expected_generation,key_version,request_tag) VALUES (%s,%s,%s,%s,%s)",
        (context.workspace_id, context.integration_id, expected_generation, key_version, tag),
    )
