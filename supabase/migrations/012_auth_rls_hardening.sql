-- ═══════════════════════════════════════════════════════════════════════════
-- 012_auth_rls_hardening.sql
-- Additive multi-tenant RLS & SECURITY DEFINER hardening:
--   1. Centralized SECURITY DEFINER membership helper (SET search_path = '').
--   2. Refactor RLS policies to eliminate recursive workspace_members queries,
--      wrap (SELECT auth.jwt()), and block tenant forgery of admin.* ai_events.
--   3. Pin SET search_path = '' and remove deprecated auth.role() across
--      auth/provisioning triggers and SECURITY DEFINER functions.
--   4. Add missing dedicated B-tree indexes on RLS workspace_id & FK columns.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Centralized SECURITY DEFINER membership helper in non-exposed private schema
--    (keeps helper off PostgREST /rpc/ while allowing PostgreSQL RLS execution)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_workspace_member(
  p_workspace_id UUID,
  p_roles TEXT[] DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members AS wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = (SELECT auth.uid())
      AND (p_roles IS NULL OR wm.role = ANY(p_roles))
  );
$$;

REVOKE ALL ON FUNCTION private.is_workspace_member(UUID, TEXT[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_workspace_member(UUID, TEXT[])
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_confirmed_user_email(
  p_email TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_confirmed BOOLEAN;
BEGIN
  IF nullif(pg_catalog.btrim(p_email), '') IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = (SELECT auth.uid())
      AND u.email_confirmed_at IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(u.email))
        = pg_catalog.lower(pg_catalog.btrim(p_email))
  )
  INTO v_confirmed;

  RETURN coalesce(v_confirmed, FALSE);
END;
$$;

-- PostgreSQL evaluates RLS predicates as the invoking `authenticated` role, so helper
-- execution must be granted to `authenticated`; placing this SECURITY DEFINER helper
-- in non-exposed `private` schema blocks PostgREST `/rpc/` invocation while binding
-- strictly to the caller's own confirmed `(SELECT auth.uid())` row.
REVOKE ALL ON FUNCTION private.is_confirmed_user_email(TEXT)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_confirmed_user_email(TEXT)
  TO authenticated, service_role;

-- 2. Ensure ai_events.type and idempotency_key exist across minimal test shims and harden RLS policies
ALTER TABLE public.ai_events
  ADD COLUMN IF NOT EXISTS type TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Sweep all pre-existing policies on the 9 hardened tables so no legacy permissive policy
-- (or PUBLIC-scoped policy) can persist alongside the hardened TO authenticated set
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  FOR v_pol IN
    SELECT tablename, policyname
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
  LOOP
    EXECUTE pg_catalog.format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      v_pol.policyname,
      v_pol.tablename
    );
  END LOOP;
END $$;

-- workspace_members: own memberships SELECT + non-recursive owner/admin INSERT, both TO authenticated
CREATE POLICY "workspace_members_select" ON public.workspace_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "workspace_members_insert" ON public.workspace_members
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));

-- workspaces
CREATE POLICY "workspaces_select" ON public.workspaces
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(id, NULL));

CREATE POLICY "workspaces_update" ON public.workspaces
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(id, ARRAY['owner', 'admin']))
  WITH CHECK (private.is_workspace_member(id, ARRAY['owner', 'admin']));

-- workspace_invitations: require server-authoritative confirmed auth.users email and pending
-- status (never trust unconfirmed JWT claims or expose revoked/accepted rows) or owner/admin
CREATE POLICY "workspace_invitations_select" ON public.workspace_invitations
  FOR SELECT TO authenticated
  USING (
    (status = 'pending' AND private.is_confirmed_user_email(email))
    OR private.is_workspace_member(workspace_id, ARRAY['owner', 'admin'])
  );

-- clients
CREATE POLICY "clients_select" ON public.clients
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "clients_insert" ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "clients_update" ON public.clients
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL))
  WITH CHECK (private.is_workspace_member(workspace_id, NULL));

-- bookings
CREATE POLICY "bookings_select" ON public.bookings
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "bookings_insert" ON public.bookings
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "bookings_update" ON public.bookings
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL))
  WITH CHECK (private.is_workspace_member(workspace_id, NULL));

-- payments
CREATE POLICY "payments_select" ON public.payments
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "payments_insert" ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(workspace_id, NULL));

-- ai_events: preserve the 001_multi_tenant_auth contract allowing members to log
-- non-privileged workspace events while blocking admin.* audit forgery
-- (case-insensitive and immune to leading whitespace/tabs/newlines)
CREATE POLICY "ai_events_select" ON public.ai_events
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "ai_events_insert" ON public.ai_events
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_workspace_member(workspace_id, NULL)
    AND coalesce(type, '') OPERATOR(pg_catalog.!~*) '^[[:space:]]*admin\.'
  );

-- integrations
CREATE POLICY "integrations_select" ON public.integrations
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));

-- services
CREATE POLICY "services_select" ON public.services
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(workspace_id, NULL));
CREATE POLICY "services_insert" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));
CREATE POLICY "services_update" ON public.services
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(workspace_id, ARRAY['owner', 'admin']))
  WITH CHECK (private.is_workspace_member(workspace_id, ARRAY['owner', 'admin']));

-- Remove any legacy public helper so membership probing stays off PostgREST /rpc/
DROP FUNCTION IF EXISTS public.is_workspace_member(UUID, TEXT[]);

-- 3. Harden guard_workspaces_admin_columns(): SET search_path = '' & replace deprecated auth.role()
CREATE OR REPLACE FUNCTION public.guard_workspaces_admin_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND coalesce((SELECT auth.jwt()) ->> 'role', '') <> 'service_role'
  THEN
    IF NEW.slug IS DISTINCT FROM OLD.slug
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.ai_interactions_used IS DISTINCT FROM OLD.ai_interactions_used
       OR NEW.ai_interactions_limit IS DISTINCT FROM OLD.ai_interactions_limit
       OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
       OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason
    THEN
      RAISE EXCEPTION 'Insufficient privileges to modify protected workspace columns'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_workspaces_admin_columns() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_workspaces_admin_columns() TO authenticated, service_role;

-- 4. Pin SET search_path = '' across SECURITY DEFINER RPCs & booking trigger
CREATE OR REPLACE FUNCTION public.get_auth_user_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id
  FROM auth.users
  WHERE pg_catalog.lower(email) = pg_catalog.lower(pg_catalog.btrim(p_email))
  ORDER BY created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.claim_workspace_invitation(
  p_user_id UUID,
  p_email TEXT
)
RETURNS TABLE (
  workspace_id UUID,
  workspace_name TEXT,
  role TEXT,
  is_active BOOLEAN,
  plan TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_inv RECORD;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));

  RETURN QUERY
  SELECT w.id, w.name, wm.role, coalesce(w.is_active, true), coalesce(w.plan, 'starter')
  FROM public.workspace_members wm
  JOIN public.workspaces w ON w.id = wm.workspace_id
  WHERE wm.user_id = p_user_id
  ORDER BY wm.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  IF nullif(pg_catalog.btrim(p_email), '') IS NULL THEN
    RETURN;
  END IF;

  -- Fail closed: require server-authoritative confirmed email in auth.users
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND pg_catalog.lower(pg_catalog.btrim(u.email)) = pg_catalog.lower(pg_catalog.btrim(p_email))
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN;
  END IF;

  SELECT wi.id, wi.workspace_id, wi.role
  INTO v_inv
  FROM public.workspace_invitations wi
  WHERE pg_catalog.lower(wi.email) = pg_catalog.lower(pg_catalog.btrim(p_email))
    AND wi.status = 'pending'
  ORDER BY wi.created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_inv.workspace_id, p_user_id, v_inv.role)
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  UPDATE public.workspace_invitations
  SET status = 'accepted',
      accepted_by = p_user_id,
      accepted_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_inv.id;

  RETURN QUERY
  SELECT w.id, w.name, v_inv.role, coalesce(w.is_active, true), coalesce(w.plan, 'starter')
  FROM public.workspaces w
  WHERE w.id = v_inv.workspace_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_auto_provisioned_workspace(
  p_user_id UUID,
  p_email TEXT
)
RETURNS TABLE (
  workspace_id UUID,
  workspace_name TEXT,
  role TEXT,
  is_active BOOLEAN,
  plan TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_ws_id UUID;
  v_ws_name TEXT;
  v_clean_email TEXT;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));

  RETURN QUERY
  SELECT w.id, w.name, wm.role, coalesce(w.is_active, true), coalesce(w.plan, 'starter')
  FROM public.workspace_members wm
  JOIN public.workspaces w ON w.id = wm.workspace_id
  WHERE wm.user_id = p_user_id
  ORDER BY wm.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  v_clean_email := nullif(pg_catalog.btrim(p_email), '');
  v_ws_name := CASE
    WHEN v_clean_email IS NOT NULL THEN v_clean_email || '''s workspace'
    ELSE 'My Workspace'
  END;

  INSERT INTO public.workspaces (name)
  VALUES (v_ws_name)
  RETURNING id INTO v_ws_id;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_ws_id, p_user_id, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  RETURN QUERY
  SELECT w.id, w.name, 'owner'::TEXT, coalesce(w.is_active, true), coalesce(w.plan, 'starter')
  FROM public.workspaces w
  WHERE w.id = v_ws_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_booking_service_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_service public.services%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.idempotency_key IS NOT NULL THEN
      NEW.idempotency_key := pg_catalog.btrim(NEW.idempotency_key);
    END IF;

    IF NEW.service_id IS NOT NULL THEN
      SELECT *
      INTO v_service
      FROM public.services s
      WHERE s.id = NEW.service_id
        AND s.workspace_id = NEW.workspace_id
      FOR SHARE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Service % not found in workspace', NEW.service_id
          USING ERRCODE = 'P0002', DETAIL = 'service_not_found';
      END IF;

      IF v_service.deleted_at IS NOT NULL OR NOT v_service.is_active THEN
        RAISE EXCEPTION 'Cannot create a booking for a retired or inactive service'
          USING ERRCODE = 'P0001', DETAIL = 'service_unavailable';
      END IF;

      NEW.title := coalesce(nullif(pg_catalog.btrim(NEW.title), ''), v_service.name);
      NEW.service_name_snapshot := v_service.name;
      NEW.service_price_snapshot := v_service.price;
      NEW.service_currency_snapshot := v_service.currency;
      NEW.service_duration_minutes_snapshot := v_service.duration_minutes;
    ELSIF NEW.service_name_snapshot IS NOT NULL
       OR NEW.service_price_snapshot IS NOT NULL
       OR NEW.service_currency_snapshot IS NOT NULL
       OR NEW.service_duration_minutes_snapshot IS NOT NULL
    THEN
      RAISE EXCEPTION 'Booking service snapshots require a valid service_id'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.service_name_snapshot IS DISTINCT FROM OLD.service_name_snapshot
     OR NEW.service_price_snapshot IS DISTINCT FROM OLD.service_price_snapshot
     OR NEW.service_currency_snapshot IS DISTINCT FROM OLD.service_currency_snapshot
     OR NEW.service_duration_minutes_snapshot IS DISTINCT FROM OLD.service_duration_minutes_snapshot
  THEN
    RAISE EXCEPTION 'Booking service references and snapshots are immutable'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.idempotency_request_hash IS DISTINCT FROM OLD.idempotency_request_hash
  THEN
    RAISE EXCEPTION 'Booking idempotency metadata is immutable'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.get_auth_user_id_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_user_id_by_email(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.claim_workspace_invitation(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_workspace_invitation(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.ensure_auto_provisioned_workspace(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_auto_provisioned_workspace(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.guard_booking_service_snapshot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_booking_service_snapshot() TO authenticated, service_role;

-- 5. Ensure dedicated B-tree indexes exist on every RLS predicate & FK column
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id
  ON public.workspace_members (user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_id
  ON public.workspace_members (workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_role
  ON public.workspace_members (role);
CREATE INDEX IF NOT EXISTS idx_clients_workspace_id
  ON public.clients (workspace_id);
CREATE INDEX IF NOT EXISTS idx_bookings_workspace_id
  ON public.bookings (workspace_id);
CREATE INDEX IF NOT EXISTS idx_payments_workspace_id
  ON public.payments (workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_events_workspace_id
  ON public.ai_events (workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_events_type
  ON public.ai_events (type);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_events_workspace_idempotency_key
  ON public.ai_events (workspace_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_integrations_workspace_id
  ON public.integrations (workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_workspace_id
  ON public.workspace_invitations (workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_status
  ON public.workspace_invitations (status);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_email
  ON public.workspace_invitations (email);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_accepted_by
  ON public.workspace_invitations (accepted_by);

COMMIT;
