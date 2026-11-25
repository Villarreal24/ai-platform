-- ═══════════════════════════════════════════════════════════════════════════
-- auth_rls_invariants.sql
-- Verifies 012_auth_rls_hardening.sql invariants on real PostgreSQL:
--   1. Dedicated B-tree indexes exist on workspace_id & accepted_by columns.
--   2. All hardened SECURITY DEFINER / trigger functions pin search_path = ''.
--   3. anon/PUBLIC cannot execute internal SECURITY DEFINER helpers/RPCs.
--   4. Non-recursive workspace_members_insert allows owner/admin, blocks member.
--   5. Cross-tenant RLS isolation holds via public.is_workspace_member().
--   6. Tenant members cannot forge admin.* audit records in public.ai_events,
--      while normal events succeed and service_role can still write admin.*.
--   7. guard_workspaces_admin_columns() still blocks Tier 1 protected mutations.
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_idx TEXT;
  v_fn TEXT;
  v_config TEXT[];
  v_owner_a UUID := '11111111-1111-4111-8111-111111111111';
  v_member_a UUID := '22222222-2222-4222-8222-222222222222';
  v_new_user UUID := '33333333-3333-4333-8333-333333333333';
  v_owner_b UUID := '44444444-4444-4444-8444-444444444444';
  v_ws_a UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_ws_b UUID := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_count INTEGER;
  v_denied BOOLEAN;
BEGIN
  -- 1. Verify required B-tree indexes exist
  FOREACH v_idx IN ARRAY ARRAY[
    'idx_clients_workspace_id',
    'idx_bookings_workspace_id',
    'idx_payments_workspace_id',
    'idx_ai_events_workspace_id',
    'idx_integrations_workspace_id',
    'idx_workspace_invitations_accepted_by'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = v_idx
    ) THEN
      RAISE EXCEPTION 'Missing expected index: %', v_idx;
    END IF;
  END LOOP;

  -- 2. Verify SET search_path = '' on all hardened functions
  FOREACH v_fn IN ARRAY ARRAY[
    'public.is_workspace_member(uuid,text[])',
    'public.guard_workspaces_admin_columns()',
    'public.get_auth_user_id_by_email(text)',
    'public.claim_workspace_invitation(uuid,text)',
    'public.ensure_auto_provisioned_workspace(uuid,text)',
    'public.guard_booking_service_snapshot()'
  ]
  LOOP
    SELECT proconfig INTO v_config
    FROM pg_proc
    WHERE oid = v_fn::regprocedure;

    IF v_config IS NULL OR NOT ('search_path=""' = ANY(v_config) OR 'search_path=' = ANY(v_config)) THEN
      RAISE EXCEPTION 'Function % does not pin SET search_path = '''' (proconfig=%)', v_fn, v_config;
    END IF;
  END LOOP;

  -- 3. Verify anon cannot execute SECURITY DEFINER helper or privileged RPCs
  IF has_function_privilege('anon', 'public.is_workspace_member(uuid,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute public.is_workspace_member';
  END IF;
  IF has_function_privilege('authenticated', 'public.claim_workspace_invitation(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute public.claim_workspace_invitation';
  END IF;
  IF has_function_privilege('anon', 'public.guard_booking_service_snapshot()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute public.guard_booking_service_snapshot';
  END IF;

  -- Seed two isolated workspaces and users
  INSERT INTO auth.users (id, email) VALUES
    (v_owner_a, 'owner-a@test.mx'),
    (v_member_a, 'member-a@test.mx'),
    (v_new_user, 'new-user@test.mx'),
    (v_owner_b, 'owner-b@test.mx')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspaces (id, name, slug, is_active) VALUES
    (v_ws_a, 'Workspace A', 'ws-a-rls', true),
    (v_ws_b, 'Workspace B', 'ws-b-rls', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
    (v_ws_a, v_owner_a, 'owner'),
    (v_ws_a, v_member_a, 'member'),
    (v_ws_b, v_owner_b, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  INSERT INTO public.clients (workspace_id, name) VALUES
    (v_ws_a, 'Client A'),
    (v_ws_b, 'Client B');

  -- Service role can write admin.* audit event
  INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, 'admin.workspace.updated');

  -- 4 & 5. Act as authenticated Owner A
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner_a::text, 'email', 'owner-a@test.mx', 'role', 'authenticated')::text,
    true
  );

  -- Cross-tenant isolation: Owner A sees only Workspace A client
  SELECT count(*) INTO v_count FROM public.clients;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected Owner A to see exactly 1 client, saw %', v_count;
  END IF;

  -- Non-recursive workspace_members_insert succeeds for Owner A on Workspace A
  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_ws_a, v_new_user, 'member');

  -- Protected workspace columns still blocked by guard_workspaces_admin_columns()
  v_denied := false;
  BEGIN
    UPDATE public.workspaces SET plan = 'pro' WHERE id = v_ws_a;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Owner A must not modify protected workspaces.plan column';
  END IF;

  -- 6. Act as Member A: normal ai_events insert allowed, admin.* audit forgery blocked
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_member_a::text, 'email', 'member-a@test.mx', 'role', 'authenticated')::text,
    true
  );

  INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, 'chat.message');

  v_denied := false;
  BEGIN
    INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, 'admin.fake.audit');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Tenant member must not insert admin.* audit rows into public.ai_events';
  END IF;

  -- Member A cannot insert into workspace_members
  v_denied := false;
  BEGIN
    INSERT INTO public.workspace_members (workspace_id, user_id, role)
    VALUES (v_ws_a, v_owner_b, 'admin');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Member role must not insert into workspace_members';
  END IF;

  EXECUTE 'RESET ROLE';
  RAISE NOTICE 'ALL AUTH RLS HARDENING INVARIANTS PASSED';
END $$;
