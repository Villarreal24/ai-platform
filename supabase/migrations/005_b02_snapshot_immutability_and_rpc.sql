-- ═══════════════════════════════════════════════════════════════════════════
-- 005_b02_snapshot_immutability_and_rpc.sql
-- B02 follow-up hardening:
--   1. Non-partial index on public.services(workspace_id) for FK cascades.
--   2. DB-level BEFORE INSERT OR UPDATE trigger enforcing authoritative service
--      availability validation, row-locked snapshot capture (for all tenant
--      roles including members), and strict snapshot immutability.
--   3. Atomic SECURITY INVOKER RPC for service-backed booking creation.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Ensure unpartial FK index exists for all rows including retired services
CREATE INDEX IF NOT EXISTS idx_services_workspace_id
  ON public.services (workspace_id);

-- 2. Enforce authoritative snapshot capture on INSERT and immutability on UPDATE
CREATE OR REPLACE FUNCTION public.guard_booking_service_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service public.services%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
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

      NEW.title := coalesce(nullif(trim(NEW.title), ''), v_service.name);
      NEW.service_name_snapshot := v_service.name;
      NEW.service_price_snapshot := v_service.price;
      NEW.service_currency_snapshot := v_service.currency;
      NEW.service_duration_minutes_snapshot := v_service.duration_minutes;
    ELSIF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
       AND coalesce(auth.role(), '') <> 'service_role'
       AND (
         NEW.service_name_snapshot IS NOT NULL
         OR NEW.service_price_snapshot IS NOT NULL
         OR NEW.service_currency_snapshot IS NOT NULL
         OR NEW.service_duration_minutes_snapshot IS NOT NULL
       )
    THEN
      RAISE EXCEPTION 'Booking service snapshots require a valid service_id'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE': preserve captured snapshots and prevent tampering
  IF OLD.service_id IS NOT NULL THEN
    IF NEW.service_id IS DISTINCT FROM OLD.service_id
       OR NEW.service_name_snapshot IS DISTINCT FROM OLD.service_name_snapshot
       OR NEW.service_price_snapshot IS DISTINCT FROM OLD.service_price_snapshot
       OR NEW.service_currency_snapshot IS DISTINCT FROM OLD.service_currency_snapshot
       OR NEW.service_duration_minutes_snapshot IS DISTINCT FROM OLD.service_duration_minutes_snapshot
    THEN
      RAISE EXCEPTION 'Booking service snapshots are immutable once recorded'
        USING ERRCODE = '42501';
    END IF;
  ELSIF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND coalesce(auth.role(), '') <> 'service_role'
     AND (
       NEW.service_id IS DISTINCT FROM OLD.service_id
       OR NEW.service_name_snapshot IS DISTINCT FROM OLD.service_name_snapshot
       OR NEW.service_price_snapshot IS DISTINCT FROM OLD.service_price_snapshot
       OR NEW.service_currency_snapshot IS DISTINCT FROM OLD.service_currency_snapshot
       OR NEW.service_duration_minutes_snapshot IS DISTINCT FROM OLD.service_duration_minutes_snapshot
     )
  THEN
    RAISE EXCEPTION 'Booking service snapshots cannot be modified after creation'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_immutable_service_snapshot ON public.bookings;
DROP TRIGGER IF EXISTS trg_bookings_guard_service_snapshot ON public.bookings;
CREATE TRIGGER trg_bookings_guard_service_snapshot
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_booking_service_snapshot();

-- 3. Atomically create a service-backed booking (RLS enforced via SECURITY INVOKER;
--    snapshot locking & population handled authoritatively by BEFORE INSERT trigger)
CREATE OR REPLACE FUNCTION public.create_booking_from_service(
  p_workspace_id UUID,
  p_client_id UUID,
  p_service_id UUID,
  p_title TEXT,
  p_date TIMESTAMPTZ,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
BEGIN
  INSERT INTO public.bookings (
    workspace_id,
    client_id,
    service_id,
    title,
    date,
    status,
    notes
  )
  VALUES (
    p_workspace_id,
    p_client_id,
    p_service_id,
    nullif(trim(coalesce(p_title, '')), ''),
    p_date,
    p_status,
    p_notes
  )
  RETURNING *
  INTO v_booking;

  RETURN NEXT v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_from_service(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_from_service(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT
) TO authenticated, service_role;
