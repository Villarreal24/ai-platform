\set ON_ERROR_STOP on
DO $$
DECLARE role_name TEXT; privilege_name TEXT;
BEGIN
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'PostgreSQL 17 is required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_sequence s ON s.seqrelid = c.oid
    WHERE n.nspname = 'b05_private' AND c.relname = 'credential_nonce_counter'
      AND c.relkind = 'S' AND c.relpersistence = 'p' AND s.seqtypid = 'bigint'::regtype
      AND s.seqstart = 1 AND s.seqmin = 1 AND s.seqincrement = 1
      AND s.seqmax = 9223372036854775807 AND s.seqcache = 1 AND NOT s.seqcycle
  ) THEN
    RAISE EXCEPTION 'missing or unsafe nonce sequence';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_depend d
      WHERE d.objid = 'b05_private.credential_nonce_counter'::regclass
        AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')) THEN
    RAISE EXCEPTION 'nonce sequence must not belong to a table';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c, LATERAL aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) acl
      WHERE c.oid = 'b05_private.credential_nonce_counter'::regclass AND acl.grantee = 0) THEN
    RAISE EXCEPTION 'PUBLIC has sequence privileges';
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    FOREACH privilege_name IN ARRAY ARRAY['USAGE', 'SELECT', 'UPDATE'] LOOP
      IF has_sequence_privilege(role_name, 'b05_private.credential_nonce_counter', privilege_name) THEN
        RAISE EXCEPTION '% has sequence %', role_name, privilege_name;
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid = 'b05_private.credential_nonce_counter'::regclass
      AND (c.relowner = 'b05_backend'::regrole OR pg_has_role('b05_backend', c.relowner, 'MEMBER'))
  ) THEN
    RAISE EXCEPTION 'backend must not own or belong to sequence owner';
  END IF;
  IF NOT has_sequence_privilege('b05_backend', 'b05_private.credential_nonce_counter', 'USAGE') OR
     has_sequence_privilege('b05_backend', 'b05_private.credential_nonce_counter', 'SELECT') OR
     has_sequence_privilege('b05_backend', 'b05_private.credential_nonce_counter', 'UPDATE') THEN
    RAISE EXCEPTION 'backend must have USAGE only';
  END IF;
END $$;

-- Test effective denials, including a role with no grants other than PUBLIC.
CREATE ROLE b05_nonce_public_probe NOLOGIN;
DO $$
DECLARE role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['b05_nonce_public_probe', 'anon', 'authenticated', 'service_role'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', role_name);
    BEGIN
      PERFORM nextval('b05_private.credential_nonce_counter'::regclass);
      RAISE EXCEPTION '% must not allocate nonces', role_name;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;
  END LOOP;
END $$;

BEGIN;
SET LOCAL ROLE b05_backend;
SELECT nextval('b05_private.credential_nonce_counter'::regclass) AS first_value \gset
COMMIT;
\connect postgres
BEGIN;
SET LOCAL ROLE b05_backend;
SELECT nextval('b05_private.credential_nonce_counter'::regclass) AS rolled_back \gset
ROLLBACK;
\connect postgres
BEGIN;
SET LOCAL ROLE b05_backend;
SELECT nextval('b05_private.credential_nonce_counter'::regclass) AS after_rollback \gset
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    WHERE c.oid = 'b05_private.credential_nonce_counter'::regclass
      AND (c.relowner = current_user::regrole OR pg_has_role(current_user, c.relowner, 'MEMBER'))
  ) THEN
    RAISE EXCEPTION 'effective backend role must not own or belong to sequence owner';
  END IF;
  BEGIN
    PERFORM last_value FROM b05_private.credential_nonce_counter;
    RAISE EXCEPTION 'sequence SELECT must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM setval('b05_private.credential_nonce_counter'::regclass, 1);
    RAISE EXCEPTION 'setval must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    EXECUTE 'ALTER SEQUENCE b05_private.credential_nonce_counter RESTART WITH 1';
    RAISE EXCEPTION 'restart must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT nextval('b05_private.credential_nonce_counter'::regclass) AS after_denials \gset
COMMIT;
SELECT 1 / CASE WHEN :first_value = 1 AND :rolled_back > :first_value
  AND :after_rollback > :rolled_back AND :after_denials = :after_rollback + 1 THEN 1 ELSE 0 END;
SELECT 'ALL B05 NONCE ALLOCATOR ASSERTIONS PASSED';
