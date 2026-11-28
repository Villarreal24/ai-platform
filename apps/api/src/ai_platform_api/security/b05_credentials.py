"""Versioned AEAD for synthetic or server-held integration credentials.

Each write requires a unique counter reservation committed before encryption.
Never reuse a reservation, even if the subsequent write fails. After restoring a
backup, use a fresh independent write key; retained keys are for reading only.
"""

import hmac
from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import StrEnum
from types import MappingProxyType
from uuid import UUID

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_MAX_VERSION = 2**31 - 1
_MAX_COUNTER = 2**63 - 1
_CONTEXT_PREFIX = b"b05-credential\x00\x01"
_ROTATION_TAG_DOMAIN = b"b05-rotation-receipt\x00\x01"


class Provider(StrEnum):
    WHATSAPP_CLOUD = "whatsapp_cloud"
    GOOGLE_CALENDAR = "google_calendar"


@dataclass(frozen=True, slots=True)
class CredentialContext:
    workspace_id: UUID
    integration_id: UUID
    provider: Provider


@dataclass(frozen=True, slots=True)
class CredentialEnvelope:
    key_version: int
    nonce: bytes
    ciphertext: bytes = field(repr=False)


class KeyRing:
    """An explicit keyring; active_version=None makes it decrypt-only."""

    __slots__ = ("_active_version", "_keys")

    def __init__(self, keys: Mapping[int, bytes], *, active_version: int | None) -> None:
        if not keys or any(
            not _valid_version(version) or type(key) is not bytes or len(key) != 32
            for version, key in keys.items()
        ):
            raise ValueError("Invalid credential keyring")
        if len(set(keys.values())) != len(keys):
            raise ValueError("Invalid credential keyring")
        if active_version is not None and (not _valid_version(active_version) or active_version not in keys):
            raise ValueError("Invalid credential keyring")
        self._keys = MappingProxyType(dict(keys))
        self._active_version = active_version

    def __repr__(self) -> str:
        return "KeyRing(<redacted>)"


def _valid_version(version: object) -> bool:
    return type(version) is int and 0 < version <= _MAX_VERSION


def _aad(context: CredentialContext, version: int) -> bytes:
    if (
        not isinstance(context, CredentialContext)
        or not isinstance(context.workspace_id, UUID)
        or not isinstance(context.integration_id, UUID)
        or not isinstance(context.provider, Provider)
        or not _valid_version(version)
    ):
        raise ValueError("Invalid credential context")
    # A versioned prefix and fixed-width UUIDs, provider discriminator and key version
    # make the authenticated context unambiguous across implementations.
    provider = {Provider.WHATSAPP_CLOUD: b"\x01", Provider.GOOGLE_CALENDAR: b"\x02"}[context.provider]
    return (
        _CONTEXT_PREFIX
        + context.workspace_id.bytes
        + context.integration_id.bytes
        + provider
        + version.to_bytes(4, "big")
    )


def _seal(ring: KeyRing, context: CredentialContext, plaintext: bytes, *, counter: int) -> CredentialEnvelope:
    """Encrypt once using a unique counter whose reservation is already committed."""
    if type(counter) is not int or not 0 < counter <= _MAX_COUNTER or type(plaintext) is not bytes:
        raise ValueError("Invalid credential input")
    version = ring._active_version
    if version is None:
        raise ValueError("Credential writes are disabled")
    nonce = counter.to_bytes(12, "big")
    ciphertext = AESGCM(ring._keys[version]).encrypt(nonce, plaintext, _aad(context, version))
    return CredentialEnvelope(version, nonce, ciphertext)


def _rotation_tag(
    ring: KeyRing, context: CredentialContext, plaintext: bytes, *, version: int, expected_generation: int
) -> bytes:
    """Authenticate a retry without storing a plain hash or the old credential."""
    if type(plaintext) is not bytes or type(expected_generation) is not int or not 0 < expected_generation < 2**31:
        raise ValueError("Invalid credential input")
    tag_key = hmac.digest(ring._keys[version], _ROTATION_TAG_DOMAIN, "sha256")
    return hmac.digest(tag_key, _aad(context, version) + expected_generation.to_bytes(4, "big") + plaintext, "sha256")


def open_credential(ring: KeyRing, context: CredentialContext, envelope: CredentialEnvelope) -> bytes:
    """Authenticate the complete context and decrypt a stored envelope."""
    if (
        not isinstance(envelope, CredentialEnvelope)
        or not _valid_version(envelope.key_version)
        or type(envelope.nonce) is not bytes
        or len(envelope.nonce) != 12
        or not 0 < int.from_bytes(envelope.nonce, "big") <= _MAX_COUNTER
        or type(envelope.ciphertext) is not bytes
        or len(envelope.ciphertext) < 16
    ):
        raise ValueError("Invalid credential envelope")
    key = ring._keys.get(envelope.key_version)
    if key is None:
        raise ValueError("Invalid credential envelope")
    aad = _aad(context, envelope.key_version)
    try:
        return AESGCM(key).decrypt(envelope.nonce, envelope.ciphertext, aad)
    except InvalidTag:
        raise ValueError("Credential authentication failed") from None
