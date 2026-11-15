-- ═══════════════════════════════════════════════════════════════════════════
-- 006_b02_booking_idempotency.sql
-- B02 Resilience hardening:
--   1. Add tenant-scoped idempotency_key + idempotency_request_hash on bookings.
--   2. Preserve snapshot immutability and lock idempotency metadata on UPDATE.
--   3. Extend create_booking_from_service RPC with atomic idempotent replay
--      and payload mismatch detection (22023 / idempotency_key_conflict).
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_request_hash TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_idempotency_pair_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_idempotency_pair_check CHECK (
        (idempotency_key IS NULL AND idempotency_request_hash IS NULL)
        OR (
          idempotency_key IS NOT NULL
          AND idempotency_request_hash IS NOT NULL
          AND char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
          AND char_length(idempotency_request_hash) = 64
        )
      );
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_workspace_idempotency_key
  ON public.bookings (workspace_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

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
    IF NEW.idempotency_key IS NOT NULL THEN
      NEW.idempotency_key := btrim(NEW.idempotency_key);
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

      NEW.title := coalesce(nullif(trim(NEW.title), ''), v_service.name);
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

DROP FUNCTION IF EXISTS public.create_booking_from_service(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.create_booking_from_service(
  p_workspace_id UUID,
  p_client_id UUID,
  p_service_id UUID,
  p_title TEXT,
  p_date TIMESTAMPTZ,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_request_hash TEXT DEFAULT NULL
)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_key TEXT := nullif(btrim(coalesce(p_idempotency_key, '')), '');
BEGIN
  IF v_key IS NOT NULL THEN
    IF p_request_hash IS NULL OR char_length(p_request_hash) <> 64 THEN
      RAISE EXCEPTION 'p_request_hash must be a 64-char SHA-256 hex digest'
        USING ERRCODE = '22023', DETAIL = 'invalid_idempotency_hash';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext(p_workspace_id::text), hashtext(v_key));

    SELECT *
    INTO v_booking
    FROM public.bookings b
    WHERE b.workspace_id = p_workspace_id
      AND b.idempotency_key = v_key
    LIMIT 1;

    IF FOUND THEN
      IF v_booking.idempotency_request_hash IS DISTINCT FROM p_request_hash THEN
        RAISE EXCEPTION 'Idempotency-Key % reused with a different booking payload', v_key
          USING ERRCODE = '22023', DETAIL = 'idempotency_key_conflict';
      END IF;
      RETURN NEXT v_booking;
      RETURN;
    END IF;
  END IF;

  BEGIN
    INSERT INTO public.bookings (
      workspace_id,
      client_id,
      service_id,
      title,
      date,
      status,
      notes,
      idempotency_key,
      idempotency_request_hash
    )
    VALUES (
      p_workspace_id,
      p_client_id,
      p_service_id,
      nullif(trim(coalesce(p_title, '')), ''),
      p_date,
      p_status,
      p_notes,
      v_key,
      CASE WHEN v_key IS NOT NULL THEN p_request_hash ELSE NULL END
    )
    RETURNING *
    INTO v_booking;
  EXCEPTION
    WHEN unique_violation THEN
      IF v_key IS NULL THEN
        RAISE;
      END IF;

      SELECT *
      INTO v_booking
      FROM public.bookings b
      WHERE b.workspace_id = p_workspace_id
        AND b.idempotency_key = v_key
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE;
      END IF;

      IF v_booking.idempotency_request_hash IS DISTINCT FROM p_request_hash THEN
        RAISE EXCEPTION 'Idempotency-Key % reused with a different booking payload', v_key
          USING ERRCODE = '22023', DETAIL = 'idempotency_key_conflict';
      END IF;
  END;

  RETURN NEXT v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_from_service(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_from_service(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT
) TO authenticated, service_role;
