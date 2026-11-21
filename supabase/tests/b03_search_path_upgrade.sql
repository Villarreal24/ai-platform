-- Disposable database only: capture a real receipt from 009 before applying 010.
INSERT INTO auth.users (id, email) VALUES
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'b03-upgrade@example.com');
INSERT INTO public.workspaces (id, name, slug, timezone, currency, locale) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'B03 Upgrade', 'b03-upgrade', 'UTC', 'MXN', 'es-MX');
INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'owner');

BEGIN;
SET LOCAL request.jwt.claims = '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}';
SET LOCAL ROLE authenticated;
SELECT public.create_product_idempotent(
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'before-010',
  '{"name":"Before 010","description":null,"price":9,"currency":"MXN","is_active":true}'
);
COMMIT;

-- The runner uses separate psql sessions; retain only this test's snapshot in the disposable database.
CREATE TABLE public.b03_upgrade_snapshot AS
SELECT proc.oid, proc.proowner, proc.proacl, proc.prorettype, proc.prosecdef,
       receipt.response_payload
FROM pg_catalog.pg_proc AS proc
CROSS JOIN public.product_create_receipts AS receipt
WHERE proc.oid = 'public.create_product_idempotent(uuid,text,jsonb)'::regprocedure
  AND receipt.idempotency_key = 'before-010';

-- AFTER 010
DO $$
DECLARE
  before_upgrade public.b03_upgrade_snapshot%ROWTYPE;
  after_upgrade pg_catalog.pg_proc%ROWTYPE;
  replay jsonb;
BEGIN
  SELECT * INTO STRICT before_upgrade FROM public.b03_upgrade_snapshot;
  SELECT * INTO STRICT after_upgrade FROM pg_catalog.pg_proc
    WHERE oid = 'public.create_product_idempotent(uuid,text,jsonb)'::regprocedure;
  IF NOT COALESCE('search_path=""' = ANY(after_upgrade.proconfig), false) THEN
    RAISE EXCEPTION 'create RPC does not pin an empty search_path: %', after_upgrade.proconfig;
  END IF;
  IF ROW(before_upgrade.oid, before_upgrade.proowner, before_upgrade.proacl,
         before_upgrade.prorettype, before_upgrade.prosecdef) IS DISTINCT FROM
     ROW(after_upgrade.oid, after_upgrade.proowner, after_upgrade.proacl,
         after_upgrade.prorettype, after_upgrade.prosecdef) THEN
    RAISE EXCEPTION 'create RPC identity, owner, ACL, or definer contract changed';
  END IF;

  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  replay := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'before-010',
    '{"name":"Before 010","description":null,"price":9,"currency":"MXN","is_active":true}'
  );
  EXECUTE 'RESET ROLE';
  IF replay IS DISTINCT FROM before_upgrade.response_payload OR replay->>'id' IS NULL THEN
    RAISE EXCEPTION 'replay no longer returns the product recorded before 010';
  END IF;
  IF (SELECT count(*) FROM public.products WHERE name = 'Before 010') <> 1 OR
     (SELECT count(*) FROM public.product_create_receipts WHERE idempotency_key = 'before-010') <> 1 THEN
    RAISE EXCEPTION 'upgrade replay did not preserve one product and one receipt';
  END IF;
END $$;
