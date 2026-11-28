-- Test only synthetic rows, with the same effective roles used by the API.
BEGIN;
INSERT INTO auth.users(id, email) VALUES
  ('50000000-0000-0000-0000-000000000001', 'b05-owner@example.test');
INSERT INTO public.workspaces(id, name) VALUES
  ('50000000-0000-0000-0000-000000000011', 'B05 workspace A'),
  ('50000000-0000-0000-0000-000000000012', 'B05 workspace B');
INSERT INTO public.workspace_members(workspace_id, user_id, role) VALUES
  ('50000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000001', 'owner');
INSERT INTO public.integrations(id, workspace_id, type, status) VALUES
  ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000011', 'whatsapp', 'active'),
  ('50000000-0000-0000-0000-000000000022', '50000000-0000-0000-0000-000000000012', 'whatsapp', 'active');

-- Check both schema access and effective table ACLs, including inherited grants.
DO $$
DECLARE role_name TEXT; table_name TEXT; privilege_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF has_schema_privilege(role_name, 'b05_private', 'USAGE') OR
       has_schema_privilege(role_name, 'b05_private', 'CREATE') THEN
      RAISE EXCEPTION '% has private schema access', role_name;
    END IF;
    FOREACH table_name IN ARRAY ARRAY['connections', 'connection_credentials', 'connection_audit'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
        IF has_table_privilege(role_name, 'b05_private.' || table_name, privilege_name) THEN
          RAISE EXCEPTION '% has % on private %', role_name, privilege_name, table_name;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM id FROM public.integrations;
    RAISE EXCEPTION 'anonymous integration SELECT should be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"50000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
DO $$ BEGIN
  IF (SELECT array_agg(id ORDER BY id) FROM public.integrations)
      IS DISTINCT FROM ARRAY['50000000-0000-0000-0000-000000000021'::uuid] OR
      (SELECT status FROM public.integrations) IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'legacy integration list must retain its tenant scope and status';
  END IF;
  BEGIN
    UPDATE public.integrations SET status = 'disconnected';
    RAISE EXCEPTION 'authenticated integration writes must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM ciphertext FROM b05_private.connection_credentials;
    RAISE EXCEPTION 'tenant owners must not read encrypted credentials';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$ BEGIN
  BEGIN
    PERFORM ciphertext FROM b05_private.connection_credentials;
    RAISE EXCEPTION 'generic service_role must not read encrypted credentials';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SET LOCAL ROLE b05_backend;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.integrations) THEN
    RAISE EXCEPTION 'backend must see no integrations without transaction tenant scope';
  END IF;
END $$;
SELECT set_config('app.b05_workspace_id', '50000000-0000-0000-0000-000000000011', true);
INSERT INTO b05_private.connections(integration_id, workspace_id, provider, external_account_id, phone_number_id, status) VALUES
  ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000011',
   'whatsapp_cloud', 'synthetic-waba-a', 'synthetic-phone', 'connected');
INSERT INTO b05_private.connection_credentials(integration_id, workspace_id, key_version, nonce, ciphertext) VALUES
  ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000011',
   1, decode(repeat('01', 12), 'hex'), decode(repeat('02', 32), 'hex'));
INSERT INTO b05_private.connection_audit(integration_id, workspace_id, event_type, connection_generation) VALUES
  ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000011', 'connected', 1);
DO $$ BEGIN
  IF (SELECT count(*) FROM b05_private.connection_credentials) <> 1 THEN
    RAISE EXCEPTION 'scoped backend must be able to read its credential envelope';
  END IF;
  BEGIN
    UPDATE b05_private.connection_credentials SET key_version = 0;
    RAISE EXCEPTION 'zero key version must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE b05_private.connection_credentials SET nonce = decode(repeat('01', 11), 'hex');
    RAISE EXCEPTION 'short nonce must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE b05_private.connection_credentials SET ciphertext = decode(repeat('02', 15), 'hex');
    RAISE EXCEPTION 'short ciphertext must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM b05_private.connection_credentials
      WHERE key_version = 1 AND nonce = decode(repeat('01', 12), 'hex')
        AND ciphertext = decode(repeat('02', 32), 'hex')) OR
      (SELECT count(*) FROM b05_private.connection_credentials) <> 1 THEN
    RAISE EXCEPTION 'rejected envelopes must not change stored credentials';
  END IF;
  BEGIN
    UPDATE b05_private.connection_audit SET event_type = 'disconnected';
    RAISE EXCEPTION 'backend must not rewrite audit history';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM b05_private.connection_audit;
    RAISE EXCEPTION 'backend must not delete audit history';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM b05_private.connection_audit) <> 1 OR
     NOT EXISTS (SELECT 1 FROM b05_private.connection_audit WHERE event_type = 'connected') THEN
    RAISE EXCEPTION 'rejected audit rewrites must leave history unchanged';
  END IF;
END $$;

-- A distinct valid connection proves the unique nonce control, not its primary key.
INSERT INTO public.integrations(id, workspace_id, type, status) VALUES
  ('50000000-0000-0000-0000-000000000023', '50000000-0000-0000-0000-000000000011', 'calendar', 'active');
INSERT INTO b05_private.connections(integration_id, workspace_id, provider, external_account_id, status) VALUES
  ('50000000-0000-0000-0000-000000000023', '50000000-0000-0000-0000-000000000011',
   'google_calendar', 'synthetic-calendar-account', 'connected');
DO $$ BEGIN
  BEGIN
    INSERT INTO b05_private.connection_credentials(integration_id, workspace_id, key_version, nonce, ciphertext) VALUES
      ('50000000-0000-0000-0000-000000000023', '50000000-0000-0000-0000-000000000011',
       1, decode(repeat('01', 12), 'hex'), decode(repeat('03', 16), 'hex'));
    RAISE EXCEPTION 'reused key-version and nonce must be rejected';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM b05_private.connection_credentials) <> 1 OR
     NOT EXISTS (SELECT 1 FROM b05_private.connection_credentials
       WHERE integration_id = '50000000-0000-0000-0000-000000000021'
         AND key_version = 1 AND nonce = decode(repeat('01', 12), 'hex')
         AND ciphertext = decode(repeat('02', 32), 'hex')) THEN
    RAISE EXCEPTION 'duplicate nonce rejection must leave credentials unchanged';
  END IF;
END $$;

SELECT set_config('app.b05_workspace_id', '50000000-0000-0000-0000-000000000012', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM b05_private.connection_credentials) OR
     EXISTS (SELECT 1 FROM b05_private.connections) THEN
    RAISE EXCEPTION 'workspace B must not see workspace A connections or credentials';
  END IF;
  BEGIN
    INSERT INTO b05_private.connections(integration_id, workspace_id, provider, external_account_id, phone_number_id, status) VALUES
      ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000012',
       'whatsapp_cloud', 'synthetic-waba-b', 'wrong-workspace-phone', 'connected');
    RAISE EXCEPTION 'integration IDs must not be bound to a different workspace';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO b05_private.connections(integration_id, workspace_id, provider, external_account_id, phone_number_id, status) VALUES
      ('50000000-0000-0000-0000-000000000022', '50000000-0000-0000-0000-000000000012',
       'whatsapp_cloud', 'synthetic-waba-b', 'synthetic-phone', 'connected');
    RAISE EXCEPTION 'one enabled WhatsApp identity cannot route to two workspaces';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

SELECT set_config('app.b05_workspace_id', '50000000-0000-0000-0000-000000000011', true);
INSERT INTO b05_private.connection_audit(integration_id, workspace_id, event_type, connection_generation)
SELECT '50000000-0000-0000-0000-000000000021'::UUID,
       '50000000-0000-0000-0000-000000000011'::UUID, event_type, 1
FROM unnest(ARRAY['reauth_required', 'disconnected', 'error', 'credential_rotated', 'credential_revoked']) AS event_type;
DO $$ BEGIN
  BEGIN
    INSERT INTO b05_private.connection_audit(integration_id, workspace_id, event_type, connection_generation)
    VALUES ('50000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000011',
            'synthetic freeform payload', 1);
    RAISE EXCEPTION 'unknown freeform audit event must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM b05_private.connection_audit) <> 6 OR
     EXISTS (SELECT 1 FROM b05_private.connection_audit WHERE event_type = 'synthetic freeform payload') THEN
    RAISE EXCEPTION 'rejected audit event must not change history';
  END IF;
END $$;
RESET ROLE;
SELECT 'ALL B05 POSTGRESQL INTEGRATION ASSERTIONS PASSED';
ROLLBACK;
