from dataclasses import replace
from uuid import UUID

import pytest

from ai_platform_api.security.b05_credentials import (
    CredentialContext,
    CredentialEnvelope,
    KeyRing,
    Provider,
    open_credential,
)
from ai_platform_api.security.b05_credentials import (
    _seal as seal,
)

KEY_OLD = bytes(range(32))
KEY_NEW = bytes(range(32, 64))
SECRET = b"synthetic credential payload"
CONTEXT = CredentialContext(
    workspace_id=UUID("00112233-4455-6677-8899-aabbccddeeff"),
    integration_id=UUID("ffeeddcc-bbaa-9988-7766-554433221100"),
    provider=Provider.WHATSAPP_CLOUD,
)


def test_round_trip_and_stable_envelope() -> None:
    ring = KeyRing({1: KEY_OLD}, active_version=1)
    envelope = seal(ring, CONTEXT, SECRET, counter=1)
    assert envelope.key_version == 1
    assert envelope.nonce == bytes.fromhex("000000000000000000000001")
    assert envelope == seal(ring, CONTEXT, SECRET, counter=1)
    assert len(envelope.ciphertext) == len(SECRET) + 16
    assert open_credential(ring, CONTEXT, envelope) == SECRET
    maximum = seal(ring, CONTEXT, b"", counter=2**63 - 1)
    assert maximum.nonce == bytes.fromhex("000000007fffffffffffffff")
    assert open_credential(ring, CONTEXT, maximum) == b""


@pytest.mark.parametrize("counter", [0, -1, 2**63, True, False, 1.0, "1", None])
def test_reject_invalid_counters(counter: object) -> None:
    with pytest.raises(ValueError, match="Invalid credential input"):
        seal(KeyRing({1: KEY_OLD}, active_version=1), CONTEXT, SECRET, counter=counter)


@pytest.mark.parametrize(
    "context",
    [
        replace(CONTEXT, workspace_id=UUID(int=1)),
        replace(CONTEXT, integration_id=UUID(int=2)),
        replace(CONTEXT, provider=Provider.GOOGLE_CALENDAR),
    ],
)
def test_wrong_authenticated_context_fails(context: CredentialContext) -> None:
    ring = KeyRing({1: KEY_OLD}, active_version=1)
    with pytest.raises(ValueError, match="Credential authentication failed"):
        open_credential(ring, context, seal(ring, CONTEXT, SECRET, counter=1))


def test_wrong_version_unknown_key_and_tamper_fail() -> None:
    ring = KeyRing({1: KEY_OLD, 2: KEY_NEW}, active_version=2)
    envelope = seal(ring, CONTEXT, SECRET, counter=1)
    for changed in (
        replace(envelope, key_version=1),
        replace(envelope, key_version=3),
        replace(envelope, nonce=bytes(11) + b"\x02"),
        replace(envelope, ciphertext=envelope.ciphertext[:-1] + bytes([envelope.ciphertext[-1] ^ 1])),
    ):
        with pytest.raises(ValueError, match=r"credential envelope|Credential authentication failed"):
            open_credential(ring, CONTEXT, changed)


@pytest.mark.parametrize(
    "nonce", [b"", bytes(11), bytes(13), bytes(12), bytes.fromhex("000000008000000000000000"), "invalid"]
)
def test_reject_malformed_nonce(nonce: object) -> None:
    ring = KeyRing({1: KEY_OLD}, active_version=1)
    envelope = replace(seal(ring, CONTEXT, SECRET, counter=1), nonce=nonce)
    with pytest.raises(ValueError, match="Invalid credential envelope"):
        open_credential(ring, CONTEXT, envelope)


@pytest.mark.parametrize("ciphertext", [b"", bytes(15), "invalid", None])
def test_reject_malformed_ciphertext(ciphertext: object) -> None:
    envelope = CredentialEnvelope(key_version=1, nonce=bytes(11) + b"\x01", ciphertext=ciphertext)
    with pytest.raises(ValueError, match="Invalid credential envelope"):
        open_credential(KeyRing({1: KEY_OLD}, active_version=1), CONTEXT, envelope)


def test_rotation_and_decrypt_only() -> None:
    old = KeyRing({1: KEY_OLD}, active_version=1)
    previous = seal(old, CONTEXT, SECRET, counter=1)
    rotated = KeyRing({1: KEY_OLD, 2: KEY_NEW}, active_version=2)
    assert open_credential(rotated, CONTEXT, previous) == SECRET
    assert seal(rotated, CONTEXT, SECRET, counter=1).key_version == 2
    read_only = KeyRing({1: KEY_OLD}, active_version=None)
    assert open_credential(read_only, CONTEXT, previous) == SECRET
    with pytest.raises(ValueError, match="Credential writes are disabled"):
        seal(read_only, CONTEXT, SECRET, counter=2)


@pytest.mark.parametrize(
    ("keys", "active"),
    [({}, 1), ({1: KEY_OLD, 2: KEY_OLD}, 1), ({1: b"short"}, 1), ({True: KEY_OLD}, 1),
     ({0: KEY_OLD}, 0), ({2**31: KEY_OLD}, 2**31), ({1: KEY_OLD}, 2), ({1: KEY_OLD}, True)],
)
def test_invalid_keyrings_fail(keys: dict[int, bytes], active: int) -> None:
    with pytest.raises(ValueError, match="Invalid credential keyring"):
        KeyRing(keys, active_version=active)


def test_sensitive_bytes_absent_from_reprs_and_errors() -> None:
    ring = KeyRing({1: KEY_OLD}, active_version=1)
    envelope = seal(ring, CONTEXT, SECRET, counter=1)
    assert repr(KEY_OLD) not in repr(ring)
    assert repr(SECRET) not in repr(envelope)
    with pytest.raises(ValueError, match="Credential authentication failed") as caught:
        open_credential(ring, replace(CONTEXT, provider=Provider.GOOGLE_CALENDAR), envelope)
    assert repr(KEY_OLD) not in str(caught.value)
    assert repr(SECRET) not in str(caught.value)
    with pytest.raises(ValueError, match="Invalid credential keyring") as caught:
        KeyRing({1: SECRET}, active_version=1)
    assert repr(SECRET) not in str(caught.value)


def test_reject_invalid_context_and_version() -> None:
    ring = KeyRing({1: KEY_OLD}, active_version=1)
    for context in (
        replace(CONTEXT, workspace_id="invalid"),
        replace(CONTEXT, integration_id="invalid"),
        replace(CONTEXT, provider="whatsapp_cloud"),
    ):
        with pytest.raises(ValueError, match="Invalid credential context"):
            seal(ring, context, SECRET, counter=1)
    envelope = seal(ring, CONTEXT, SECRET, counter=1)
    for version in (True, 0, 2**31, "1"):
        with pytest.raises(ValueError, match="Invalid credential envelope"):
            open_credential(ring, CONTEXT, replace(envelope, key_version=version))
    with pytest.raises(ValueError, match="Invalid credential input"):
        seal(ring, CONTEXT, "not bytes", counter=1)
