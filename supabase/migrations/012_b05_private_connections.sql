BEGIN;

-- This group is not a login. Provisioning and TLS for its eventual member are separate work.
CREATE ROLE b05_backend NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA b05_private;
REVOKE ALL ON SCHEMA b05_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA b05_private, public TO b05_backend;

CREATE OR REPLACE FUNCTION public.b05_is_workspace_member(target_workspace UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members AS member
    WHERE member.workspace_id = target_workspace AND member.user_id = (SELECT auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.b05_is_workspace_member(UUID) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.b05_is_workspace_member(UUID) TO authenticated;
DROP POLICY integrations_select ON public.integrations;
CREATE POLICY integrations_select ON public.integrations FOR SELECT TO authenticated
  USING (public.b05_is_workspace_member(workspace_id));
REVOKE ALL ON public.integrations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.integrations TO authenticated;
GRANT SELECT, INSERT ON public.integrations TO b05_backend;
GRANT UPDATE (status) ON public.integrations TO b05_backend;
CREATE UNIQUE INDEX integrations_workspace_id_id_key ON public.integrations(workspace_id, id);

-- The transaction-local setting guards trusted application queries against accidental
-- omission of tenant scope; it is not a boundary against a malicious backend login.
CREATE POLICY b05_integrations_select ON public.integrations FOR SELECT TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);
CREATE POLICY b05_integrations_insert ON public.integrations FOR INSERT TO b05_backend
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);
CREATE POLICY b05_integrations_update ON public.integrations FOR UPDATE TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);

CREATE TABLE b05_private.connections (
  workspace_id UUID NOT NULL,
  integration_id UUID NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('whatsapp_cloud', 'google_calendar')),
  external_account_id TEXT NOT NULL,
  phone_number_id TEXT,
  calendar_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('connected', 'reauth_required', 'disconnected', 'error')),
  generation INTEGER NOT NULL DEFAULT 1 CHECK (generation > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, integration_id),
  FOREIGN KEY (workspace_id, integration_id) REFERENCES public.integrations(workspace_id, id) ON DELETE CASCADE,
  CHECK ((provider = 'whatsapp_cloud' AND calendar_id IS NULL) OR
         (provider = 'google_calendar' AND phone_number_id IS NULL))
);
CREATE UNIQUE INDEX b05_connections_active_phone ON b05_private.connections(phone_number_id)
  WHERE provider = 'whatsapp_cloud' AND status <> 'disconnected' AND phone_number_id IS NOT NULL;

CREATE TABLE b05_private.connection_credentials (
  integration_id UUID NOT NULL,
  workspace_id UUID NOT NULL,
  key_version INTEGER NOT NULL CHECK (key_version > 0),
  nonce BYTEA NOT NULL CHECK (octet_length(nonce) = 12),
  ciphertext BYTEA NOT NULL CHECK (octet_length(ciphertext) >= 16),
  PRIMARY KEY (workspace_id, integration_id),
  UNIQUE (key_version, nonce),
  FOREIGN KEY (workspace_id, integration_id) REFERENCES b05_private.connections(workspace_id, integration_id) ON DELETE CASCADE
);

CREATE TABLE b05_private.connection_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id UUID NOT NULL,
  workspace_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'connected', 'reauth_required', 'disconnected', 'error',
    'credential_rotated', 'credential_revoked'
  )),
  connection_generation INTEGER NOT NULL CHECK (connection_generation > 0),
  actor_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, integration_id) REFERENCES b05_private.connections(workspace_id, integration_id) ON DELETE CASCADE
);
CREATE INDEX b05_audit_workspace_integration ON b05_private.connection_audit(workspace_id, integration_id);

REVOKE ALL ON ALL TABLES IN SCHEMA b05_private FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON b05_private.connections TO b05_backend;
GRANT UPDATE (status, generation, calendar_id, updated_at) ON b05_private.connections TO b05_backend;
GRANT SELECT, INSERT, UPDATE, DELETE ON b05_private.connection_credentials TO b05_backend;
GRANT SELECT, INSERT ON b05_private.connection_audit TO b05_backend;

ALTER TABLE b05_private.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE b05_private.connection_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE b05_private.connection_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY b05_connections_scope ON b05_private.connections TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);
CREATE POLICY b05_credentials_scope ON b05_private.connection_credentials TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);
CREATE POLICY b05_audit_scope ON b05_private.connection_audit TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);

COMMIT;
