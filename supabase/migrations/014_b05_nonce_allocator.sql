BEGIN;

-- Lifetime allocation history must not depend on credential rows. Never reset,
-- restart, replace, or truncate this allocator while its write key is in use.
CREATE SEQUENCE b05_private.credential_nonce_counter
  AS BIGINT INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807
  START WITH 1 CACHE 1 NO CYCLE;
REVOKE ALL ON SEQUENCE b05_private.credential_nonce_counter
  FROM PUBLIC, anon, authenticated, service_role, b05_backend;
GRANT USAGE ON SEQUENCE b05_private.credential_nonce_counter TO b05_backend;

-- The repository must commit a dedicated allocation transaction before AES-GCM;
-- aborts and unknown commit outcomes must never cause reuse. Credential, state,
-- and audit writes remain a separate atomic transaction.
-- After restore, clone, or failover with possible rewind, use a fresh independent
-- write key, retain old keys for decryption only, and ensure exactly one
-- authoritative allocator per write key before allowing encryption writes.
COMMIT;
