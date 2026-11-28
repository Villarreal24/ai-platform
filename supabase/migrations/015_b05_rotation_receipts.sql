BEGIN;

-- A committed receipt identifies an exact rotation without retaining the old envelope.
CREATE TABLE b05_private.rotation_receipts (
  workspace_id UUID NOT NULL,
  integration_id UUID NOT NULL,
  expected_generation INTEGER NOT NULL CHECK (expected_generation > 0),
  key_version INTEGER NOT NULL CHECK (key_version > 0),
  request_tag BYTEA NOT NULL CHECK (octet_length(request_tag) = 32),
  PRIMARY KEY (workspace_id, integration_id, expected_generation),
  FOREIGN KEY (workspace_id, integration_id)
    REFERENCES b05_private.connections(workspace_id, integration_id) ON DELETE CASCADE
);

REVOKE ALL ON TABLE b05_private.rotation_receipts FROM PUBLIC, anon, authenticated, service_role, b05_backend;
GRANT SELECT, INSERT ON TABLE b05_private.rotation_receipts TO b05_backend;

ALTER TABLE b05_private.rotation_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY b05_rotation_receipts_scope ON b05_private.rotation_receipts TO b05_backend
  USING (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID)
  WITH CHECK (workspace_id = NULLIF(current_setting('app.b05_workspace_id', true), '')::UUID);

COMMIT;
