-- ═══════════════════════════════════════════════════════════════════════════
-- 003_b01_pilot_provisioning.sql
-- B01: Controlled pilot provisioning, email-bound invitations, RLS hardening,
--      activation/suspension metadata, and minimum downstream settings.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Evolve public.workspaces with slug, minimum settings, and suspension fields
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'America/Mexico_City',
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'es-MX',
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_slug_unique
  ON public.workspaces (slug)
  WHERE slug IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_workspaces_currency_iso'
      AND conrelid = 'public.workspaces'::regclass
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT chk_workspaces_currency_iso
      CHECK (currency ~ '^[A-Z]{3}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_workspaces_timezone_nonempty'
      AND conrelid = 'public.workspaces'::regclass
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT chk_workspaces_timezone_nonempty
      CHECK (char_length(trim(timezone)) > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_workspaces_locale_nonempty'
      AND conrelid = 'public.workspaces'::regclass
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT chk_workspaces_locale_nonempty
      CHECK (char_length(trim(locale)) > 0);
  END IF;
END $$;

-- 2. Create public.workspace_invitations for email-bound pilot onboarding
CREATE TABLE IF NOT EXISTS public.workspace_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner'
    CHECK (role IN ('owner', 'admin', 'member')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by UUID,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invitations_workspace_email
  ON public.workspace_invitations (workspace_id, lower(email));

-- Enforce at most one active pending invitation per email address
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invitations_pending_email
  ON public.workspace_invitations (lower(email))
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_workspace_id
  ON public.workspace_invitations (workspace_id);

ALTER TABLE public.workspace_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workspace_invitations_select" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_select" ON public.workspace_invitations
  FOR SELECT TO authenticated
  USING (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    OR EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_invitations.workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 3. Fix workspace_members_insert qualification bug from 001_multi_tenant_auth.sql
DROP POLICY IF EXISTS "workspace_members_insert" ON public.workspace_members;
CREATE POLICY "workspace_members_insert" ON public.workspace_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_members.workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 4. Protect admin-owned columns on public.workspaces from direct Tier 1 mutation
CREATE OR REPLACE FUNCTION public.guard_workspaces_admin_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND coalesce(auth.role(), '') <> 'service_role'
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

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_workspaces_admin_columns ON public.workspaces;
CREATE TRIGGER trg_guard_workspaces_admin_columns
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_workspaces_admin_columns();

-- 5. Atomic SECURITY DEFINER RPCs (service_role only)
CREATE OR REPLACE FUNCTION public.get_auth_user_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT id
  FROM auth.users
  WHERE lower(email) = lower(trim(p_email))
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
SET search_path = public
AS $$
DECLARE
  v_inv RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

  -- Return immediately if a concurrent request already attached a membership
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

  IF nullif(trim(p_email), '') IS NULL THEN
    RETURN;
  END IF;

  SELECT wi.id, wi.workspace_id, wi.role
  INTO v_inv
  FROM public.workspace_invitations wi
  WHERE lower(wi.email) = lower(trim(p_email))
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
      accepted_at = now(),
      updated_at = now()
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
SET search_path = public
AS $$
DECLARE
  v_ws_id UUID;
  v_ws_name TEXT;
  v_clean_email TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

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

  v_clean_email := nullif(trim(p_email), '');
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

REVOKE ALL ON FUNCTION public.get_auth_user_id_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_user_id_by_email(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.claim_workspace_invitation(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_workspace_invitation(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.ensure_auto_provisioned_workspace(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_auto_provisioned_workspace(UUID, TEXT) TO service_role;
