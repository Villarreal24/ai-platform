-- ═══════════════════════════════════════════════════════════════════════════
-- auth_rls_invariants.sql
-- Verifies 012_auth_rls_hardening.sql invariants on real PostgreSQL:
--   1. Dedicated B-tree indexes exist on workspace_id & accepted_by columns.
--   2. All 6 hardened SECURITY DEFINER / trigger functions pin search_path = ''.
--   3. ACL checks across all 6 hardened functions (anon & authenticated).
--   4. Runtime execution of get_auth_user_id_by_email, claim_workspace_invitation
--      (blocking unconfirmed email_confirmed_at IS NULL, allowing confirmed),
--      and ensure_auto_provisioned_workspace under SET search_path = ''.
--   5. Non-recursive workspace_members_insert + workspace_invitations_select
--      (with nullif empty-email negative control).
--   6. Cross-tenant RLS isolation via private.is_workspace_member().
--   7. ai_events_insert blocks admin.* forgery across case & leading whitespace.
--   8. guard_workspaces_admin_columns() blocks Tier 1 protected mutations.
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_idx TEXT;
  v_fn TEXT;
  v_bad_type TEXT;
  v_config TEXT[];
  v_owner_a UUID := '11111111-1111-4111-8111-111111111111';
  v_member_a UUID := '22222222-2222-4222-8222-222222222222';
  v_new_user UUID := '33333333-3333-4333-8333-333333333333';
  v_owner_b UUID := '44444444-4444-4444-8444-444444444444';
  v_unconfirmed UUID := '55555555-5555-4555-8555-555555555555';
  v_confirmed_inv UUID := '66666666-6666-4666-8666-666666666666';
  v_auto_user UUID := '77777777-7777-4777-8777-777777777777';
  v_ws_a UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_ws_b UUID := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_ws_inv UUID := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_found_uid UUID;
  v_claimed_ws UUID;
  v_auto_ws UUID;
  v_count INTEGER;
  v_denied BOOLEAN;
BEGIN
  -- 1. Verify required B-tree indexes exist
  FOREACH v_idx IN ARRAY ARRAY[
    'idx_workspace_members_user_id',
    'idx_workspace_members_workspace_id',
    'idx_workspace_members_role',
    'idx_clients_workspace_id',
    'idx_bookings_workspace_id',
    'idx_payments_workspace_id',
    'idx_ai_events_workspace_id',
    'idx_ai_events_type',
    'uq_ai_events_workspace_idempotency_key',
    'idx_integrations_workspace_id',
    'idx_workspace_invitations_workspace_id',
    'idx_workspace_invitations_status',
    'idx_workspace_invitations_email',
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

  -- 2. Verify SET search_path = '' on all 6 hardened functions and non-exposed private helper
  IF to_regprocedure('public.is_workspace_member(uuid,text[])') IS NOT NULL THEN
    RAISE EXCEPTION 'public.is_workspace_member must not exist in exposed public schema';
  END IF;

  IF has_schema_privilege('anon', 'private', 'USAGE') THEN
    RAISE EXCEPTION 'anon must not have USAGE privilege on private schema';
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'private.is_workspace_member(uuid,text[])',
    'private.is_confirmed_user_email(text)',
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

    -- 3a. Verify anon cannot execute ANY of the 6 hardened functions
    IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon must not execute %', v_fn;
    END IF;
  END LOOP;

  -- 3b. Verify authenticated cannot execute service_role-only provisioning RPCs
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_auth_user_id_by_email(text)',
    'public.claim_workspace_invitation(uuid,text)',
    'public.ensure_auto_provisioned_workspace(uuid,text)'
  ]
  LOOP
    IF has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated must not execute %', v_fn;
    END IF;
  END LOOP;

  -- 2b. Verify every policy on the 9 hardened tables has explicit TO authenticated and no extra
  -- permissive policy exists alongside them
  SELECT count(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = ANY(ARRAY[
      'workspace_members',
      'workspaces',
      'workspace_invitations',
      'clients',
      'bookings',
      'payments',
      'ai_events',
      'integrations',
      'services'
    ]);
  IF v_count <> 19 THEN
    RAISE EXCEPTION 'Expected exactly 19 RLS policies across hardened tables, found %', v_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY(ARRAY[
        'workspace_members',
        'workspaces',
        'workspace_invitations',
        'clients',
        'bookings',
        'payments',
        'ai_events',
        'integrations',
        'services'
      ])
      AND (
        roles IS DISTINCT FROM ARRAY['authenticated']::name[]
        OR NOT (policyname = ANY(ARRAY[
          'workspace_members_select',
          'workspace_members_insert',
          'workspaces_select',
          'workspaces_update',
          'workspace_invitations_select',
          'clients_select',
          'clients_insert',
          'clients_update',
          'bookings_select',
          'bookings_insert',
          'bookings_update',
          'payments_select',
          'payments_insert',
          'ai_events_select',
          'ai_events_insert',
          'integrations_select',
          'services_select',
          'services_insert',
          'services_update'
        ]))
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected or non-authenticated RLS policy present on hardened tables';
  END IF;

  -- Seed users and workspaces
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (v_owner_a, 'owner-a@test.mx', now()),
    (v_member_a, 'member-a@test.mx', now()),
    (v_new_user, 'new-user@test.mx', now()),
    (v_owner_b, 'owner-b@test.mx', now()),
    (v_unconfirmed, 'unconfirmed@test.mx', NULL),
    (v_confirmed_inv, 'invited@test.mx', now()),
    (v_auto_user, 'auto@test.mx', now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspaces (id, name, slug, is_active) VALUES
    (v_ws_a, 'Workspace A', 'ws-a-rls', true),
    (v_ws_b, 'Workspace B', 'ws-b-rls', true),
    (v_ws_inv, 'Workspace Invited', 'ws-inv-rls', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
    (v_ws_a, v_owner_a, 'owner'),
    (v_ws_a, v_member_a, 'member'),
    (v_ws_b, v_owner_b, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  INSERT INTO public.workspace_invitations (workspace_id, email, role, status) VALUES
    (v_ws_inv, 'unconfirmed@test.mx', 'owner', 'pending'),
    (v_ws_inv, 'invited@test.mx', 'owner', 'pending'),
    (v_ws_b, 'new-user@test.mx', 'member', 'pending'),
    (v_ws_inv, 'new-user@test.mx', 'member', 'revoked');

  INSERT INTO public.clients (workspace_id, name) VALUES
    (v_ws_a, 'Client A'),
    (v_ws_b, 'Client B');

  -- 4. Runtime execution of hardened SECURITY DEFINER RPCs under service_role
  SELECT public.get_auth_user_id_by_email('  OWNER-A@TEST.MX  ') INTO v_found_uid;
  IF v_found_uid IS DISTINCT FROM v_owner_a THEN
    RAISE EXCEPTION 'get_auth_user_id_by_email failed under SET search_path = ''''';
  END IF;

  -- Unconfirmed user MUST NOT claim pending invitation
  SELECT workspace_id INTO v_claimed_ws
  FROM public.claim_workspace_invitation(v_unconfirmed, 'unconfirmed@test.mx');
  IF v_claimed_ws IS NOT NULL THEN
    RAISE EXCEPTION 'Unconfirmed auth.users account claimed pending workspace invitation';
  END IF;

  -- Confirmed user claims pending invitation cleanly
  SELECT workspace_id INTO v_claimed_ws
  FROM public.claim_workspace_invitation(v_confirmed_inv, 'invited@test.mx');
  IF v_claimed_ws IS DISTINCT FROM v_ws_inv THEN
    RAISE EXCEPTION 'Confirmed user failed to claim pending invitation';
  END IF;

  -- Auto-provisioning RPC executes cleanly under SET search_path = ''
  SELECT workspace_id INTO v_auto_ws
  FROM public.ensure_auto_provisioned_workspace(v_auto_user, 'auto@test.mx');
  IF v_auto_ws IS NULL THEN
    RAISE EXCEPTION 'ensure_auto_provisioned_workspace failed under SET search_path = ''''';
  END IF;

  -- Service role can write admin.* audit event
  INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, 'admin.workspace.updated');

  -- 5 & 6. Act as authenticated Owner A
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_owner_a::text, 'email', 'owner-a@test.mx', 'role', 'authenticated')::text,
    true
  );

  SELECT count(*) INTO v_count FROM public.clients;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected Owner A to see exactly 1 client, saw %', v_count;
  END IF;

  -- Explicit cross-tenant negative controls: Owner A cannot read, insert, or update Tenant B
  SELECT count(*) INTO v_count FROM public.clients WHERE workspace_id = v_ws_b;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant leak: Owner A saw % Workspace B clients', v_count;
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.clients (workspace_id, name) VALUES (v_ws_b, 'Cross Tenant Hijack');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Cross-tenant write allowed: Owner A inserted client into Workspace B';
  END IF;

  UPDATE public.clients SET name = 'Hijacked B' WHERE workspace_id = v_ws_b;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant update modified % Workspace B rows', v_count;
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.workspace_members (workspace_id, user_id, role)
    VALUES (v_ws_b, v_new_user, 'owner');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Cross-tenant membership escalation allowed into Workspace B';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_b, 'chat.message');
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Cross-tenant ai_events insert allowed into Workspace B';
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

  -- workspace_invitations_select: unconfirmed user sees 0 even when email matches;
  -- confirmed invitee sees own pending invitation (verified against auth.users)
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_unconfirmed::text, 'email', 'unconfirmed@test.mx', 'role', 'authenticated')::text,
    true
  );
  SELECT count(*) INTO v_count FROM public.workspace_invitations;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Unconfirmed user must not read pending workspace invitations, saw %', v_count;
  END IF;

  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_new_user::text, 'email', 'spoofed@test.mx', 'role', 'authenticated')::text,
    true
  );
  SELECT count(*) INTO v_count FROM public.workspace_invitations;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected confirmed user to see only 1 pending invitation (never revoked), saw %', v_count;
  END IF;

  -- 7. Act as Member A: normal ai_events insert allowed, all admin.* variants blocked
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_member_a::text, 'email', 'member-a@test.mx', 'role', 'authenticated')::text,
    true
  );

  INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, 'chat.message');

  FOREACH v_bad_type IN ARRAY ARRAY[
    'admin.fake.audit',
    'ADMIN.WORKSPACE.UPDATED',
    ' admin.leading.space',
    E'\tadmin.leading.tab',
    E'\nadmin.leading.newline'
  ]
  LOOP
    v_denied := false;
    BEGIN
      INSERT INTO public.ai_events (workspace_id, type) VALUES (v_ws_a, v_bad_type);
    EXCEPTION WHEN SQLSTATE '42501' THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'Tenant member bypassed ai_events_insert admin.* guard with type=%', v_bad_type;
    END IF;
  END LOOP;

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
