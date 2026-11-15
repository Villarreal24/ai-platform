-- ═══════════════════════════════════════════════════════════════════════════
-- 004_b02_service_catalog.sql
-- B02: Per-business service catalog with soft-retirement (is_active + deleted_at),
--      strict owner/admin RLS policies, and immutable booking service snapshots.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Create public.services
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'MXN',
  duration_minutes INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_services_id_workspace UNIQUE (id, workspace_id),
  CONSTRAINT chk_services_name_length CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  CONSTRAINT chk_services_description_length CHECK (
    description IS NULL OR char_length(description) <= 1000
  ),
  CONSTRAINT chk_services_price_non_negative CHECK (price >= 0),
  CONSTRAINT chk_services_currency_iso CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_services_duration_positive CHECK (
    duration_minutes > 0 AND duration_minutes <= 1440
  ),
  CONSTRAINT chk_services_retired_inactive CHECK (
    deleted_at IS NULL OR is_active = false
  )
);

-- Unique service name per business among non-retired services
CREATE UNIQUE INDEX IF NOT EXISTS idx_services_workspace_active_name
  ON public.services (workspace_id, lower(trim(name)))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_services_workspace_active
  ON public.services (workspace_id, is_active)
  WHERE deleted_at IS NULL;

-- Updated-at trigger with locked search_path
CREATE OR REPLACE FUNCTION public.set_services_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_services_set_updated_at ON public.services;
CREATE TRIGGER trg_services_set_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.set_services_updated_at();

-- 2. Enable RLS on public.services (no DELETE policy -> soft-retire only)
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "services_select" ON public.services;
CREATE POLICY "services_select" ON public.services
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = services.workspace_id
        AND wm.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "services_insert" ON public.services;
CREATE POLICY "services_insert" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = services.workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  );

DROP POLICY IF EXISTS "services_update" ON public.services;
CREATE POLICY "services_update" ON public.services
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = services.workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = services.workspace_id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 3. Evolve public.bookings with service reference & immutable snapshots
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS service_id UUID,
  ADD COLUMN IF NOT EXISTS service_name_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS service_price_snapshot NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS service_currency_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS service_duration_minutes_snapshot INTEGER;

CREATE INDEX IF NOT EXISTS idx_bookings_service_id
  ON public.bookings (service_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_bookings_service_workspace'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT fk_bookings_service_workspace
      FOREIGN KEY (service_id, workspace_id)
      REFERENCES public.services(id, workspace_id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_snapshot_price'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_snapshot_price
      CHECK (service_price_snapshot IS NULL OR service_price_snapshot >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_snapshot_currency'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_snapshot_currency
      CHECK (
        service_currency_snapshot IS NULL OR service_currency_snapshot ~ '^[A-Z]{3}$'
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_snapshot_duration'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_snapshot_duration
      CHECK (
        service_duration_minutes_snapshot IS NULL
        OR (service_duration_minutes_snapshot > 0 AND service_duration_minutes_snapshot <= 1440)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bookings_service_requires_snapshot'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT chk_bookings_service_requires_snapshot
      CHECK (
        service_id IS NULL OR (
          service_name_snapshot IS NOT NULL
          AND char_length(trim(service_name_snapshot)) > 0
          AND service_price_snapshot IS NOT NULL
          AND service_currency_snapshot IS NOT NULL
          AND service_duration_minutes_snapshot IS NOT NULL
        )
      );
  END IF;
END $$;
