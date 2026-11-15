-- PostgreSQL integration invariants for B02 (migrations 001 through 006).
-- Executed against a fresh schema seeded with baseline auth/pre-001 tables
-- and every migration in supabase/migrations/001..006.

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'owner-a@example.com'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'admin-a@example.com'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'member-a@example.com'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'owner-b@example.com');

INSERT INTO public.workspaces (id, name, slug, timezone, currency, locale) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Barberia A', 'barberia-a', 'America/Mexico_City', 'MXN', 'es-MX'),
  ('22222222-2222-4222-8222-222222222222', 'Salon B', 'salon-b', 'America/Mexico_City', 'USD', 'en-US');

INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'owner'),
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'admin'),
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'member'),
  ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'owner');

INSERT INTO public.clients (id, workspace_id, name) VALUES
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', '11111111-1111-4111-8111-111111111111', 'Cliente A'),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', '22222222-2222-4222-8222-222222222222', 'Cliente B');

DO $$
DECLARE
  v_ws_a UUID := '11111111-1111-4111-8111-111111111111';
  v_ws_b UUID := '22222222-2222-4222-8222-222222222222';
  v_client_a UUID := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  v_client_b UUID := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  v_owner_a UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_admin_a UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  v_member_a UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  v_owner_b UUID := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_svc_free UUID;
  v_svc_paid UUID;
  v_svc_b UUID;
  v_svc_inactive UUID;
  v_svc_retired UUID;
  v_booking public.bookings;
  v_idem_1 public.bookings;
  v_idem_replay public.bookings;
  v_idem_b public.bookings;
  v_booking_direct_id UUID;
  v_count INTEGER;
  v_failed BOOLEAN;
  v_err_detail TEXT;
  v_updated_at_1 TIMESTAMPTZ;
  v_updated_at_2 TIMESTAMPTZ;
BEGIN
  -- 1. Owner A creates zero-price & paid services under RLS
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  INSERT INTO public.services (workspace_id, name, description, price, currency, duration_minutes)
  VALUES (v_ws_a, 'Evaluacion Gratis', 'Diagnostico', 0.00, 'MXN', 15)
  RETURNING id INTO v_svc_free;

  INSERT INTO public.services (workspace_id, name, description, price, currency, duration_minutes)
  VALUES (v_ws_a, 'Corte Premium', 'Corte + lavado', 350.00, 'MXN', 45)
  RETURNING id, updated_at INTO v_svc_paid, v_updated_at_1;

  INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes, is_active)
  VALUES (v_ws_a, 'Servicio Pausado', 120.00, 'MXN', 20, false)
  RETURNING id INTO v_svc_inactive;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'Precio Negativo', -0.01, 'MXN', 30);
    RAISE EXCEPTION 'Expected negative price check violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'Duracion Cero', 100.00, 'MXN', 0);
    RAISE EXCEPTION 'Expected duration_minutes=0 check violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'Duracion Excesiva', 100.00, 'MXN', 1441);
    RAISE EXCEPTION 'Expected duration_minutes=1441 check violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes, is_active, deleted_at)
    VALUES (v_ws_a, 'Estado Invalido', 100.00, 'MXN', 30, true, now());
    RAISE EXCEPTION 'Expected chk_services_retired_inactive violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'Corte Premium', 400.00, 'MXN', 60);
    RAISE EXCEPTION 'Expected uq_services_workspace_active_name violation';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  DELETE FROM public.services WHERE id = v_svc_free;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Owner DELETE affected % rows; expected 0 under RLS without DELETE policy', v_count;
  END IF;

  -- 2. Admin A updates & retires services
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_a::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  PERFORM pg_sleep(0.02);
  UPDATE public.services SET name = 'Barba Temp' WHERE id = v_svc_free RETURNING updated_at INTO v_updated_at_2;
  IF v_updated_at_2 IS NULL THEN
    RAISE EXCEPTION 'Admin A failed to update service';
  END IF;

  INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
  VALUES (v_ws_a, 'Promo Temporal', 99.00, 'MXN', 30)
  RETURNING id INTO v_svc_retired;

  UPDATE public.services SET is_active = false, deleted_at = now() WHERE id = v_svc_retired;

  INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
  VALUES (v_ws_a, 'Promo Temporal', 149.00, 'MXN', 30);

  -- 3. Member A reads services & books via RPC; cannot mutate catalog
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member_a::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.services WHERE workspace_id = v_ws_a;
  IF v_count < 4 THEN
    RAISE EXCEPTION 'Member A should read workspace services, got %', v_count;
  END IF;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'No Autorizado', 50.00, 'MXN', 15);
    RAISE EXCEPTION 'Expected RLS error when member inserts service';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.services SET price = 1.00 WHERE id = v_svc_paid;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Member A UPDATE affected % rows; expected 0', v_count;
  END IF;

  SELECT * INTO v_booking
  FROM public.create_booking_from_service(
    v_ws_a,
    v_client_a,
    v_svc_paid,
    NULL,
    now() + interval '1 day',
    'pending',
    'Reserva RPC'
  );

  IF v_booking.title <> 'Corte Premium'
     OR v_booking.service_name_snapshot <> 'Corte Premium'
     OR v_booking.service_price_snapshot <> 350.00
     OR v_booking.service_currency_snapshot <> 'MXN'
     OR v_booking.service_duration_minutes_snapshot <> 45 THEN
    RAISE EXCEPTION 'RPC captured unexpected snapshot: %', row_to_json(v_booking)::text;
  END IF;

  -- Direct INSERT attempting forged snapshot is overwritten by BEFORE INSERT trigger
  INSERT INTO public.bookings (
    workspace_id, client_id, service_id, title, date,
    service_name_snapshot, service_price_snapshot, service_currency_snapshot, service_duration_minutes_snapshot
  ) VALUES (
    v_ws_a, v_client_a, v_svc_paid, 'Fake Title', now() + interval '2 days',
    'Fake', 0.01, 'EUR', 1
  ) RETURNING id INTO v_booking_direct_id;

  PERFORM 1 FROM public.bookings
  WHERE id = v_booking_direct_id
    AND title = 'Fake Title'
    AND service_name_snapshot = 'Corte Premium'
    AND service_price_snapshot = 350.00
    AND service_currency_snapshot = 'MXN'
    AND service_duration_minutes_snapshot = 45;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BEFORE INSERT trigger failed to overwrite tampered snapshot values';
  END IF;

  -- Idempotency replay & conflict inside create_booking_from_service (migration 006)
  SELECT * INTO v_idem_1
  FROM public.create_booking_from_service(
    v_ws_a,
    v_client_a,
    v_svc_paid,
    NULL,
    now() + interval '3 days',
    'confirmed',
    'Idempotent RPC',
    'sql-key-1',
    repeat('a', 64)
  );

  SELECT * INTO v_idem_replay
  FROM public.create_booking_from_service(
    v_ws_a,
    v_client_a,
    v_svc_paid,
    NULL,
    now() + interval '3 days',
    'confirmed',
    'Idempotent RPC',
    'sql-key-1',
    repeat('a', 64)
  );

  IF v_idem_replay.id <> v_idem_1.id THEN
    RAISE EXCEPTION 'Idempotent replay created duplicate booking % != %', v_idem_replay.id, v_idem_1.id;
  END IF;

  BEGIN
    PERFORM * FROM public.create_booking_from_service(
      v_ws_a,
      v_client_a,
      v_svc_paid,
      NULL,
      now() + interval '3 days',
      'confirmed',
      'Changed Payload',
      'sql-key-1',
      repeat('b', 64)
    );
    RAISE EXCEPTION 'Expected 22023 idempotency_key_conflict on mismatched payload hash';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Inactive or retired services cannot be booked
  v_failed := false;
  v_err_detail := '';
  BEGIN
    PERFORM * FROM public.create_booking_from_service(v_ws_a, v_client_a, v_svc_inactive, NULL, now(), 'pending', NULL);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    GET STACKED DIAGNOSTICS v_err_detail = PG_EXCEPTION_DETAIL;
    v_failed := (v_err_detail = 'service_unavailable');
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Expected P0001 (service_unavailable) booking inactive service, got detail: %', v_err_detail;
  END IF;

  v_failed := false;
  v_err_detail := '';
  BEGIN
    PERFORM * FROM public.create_booking_from_service(v_ws_a, v_client_a, v_svc_retired, NULL, now(), 'pending', NULL);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    GET STACKED DIAGNOSTICS v_err_detail = PG_EXCEPTION_DETAIL;
    v_failed := (v_err_detail = 'service_unavailable');
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Expected P0001 (service_unavailable) booking retired service, got detail: %', v_err_detail;
  END IF;

  BEGIN
    INSERT INTO public.bookings (workspace_id, client_id, service_id, title, date, service_price_snapshot)
    VALUES (v_ws_a, v_client_a, NULL, 'Manual Legacy', now(), 100.00);
    RAISE EXCEPTION 'Expected violation for snapshot columns without service_id';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.bookings SET service_price_snapshot = 0.00 WHERE id = v_booking.id;
    RAISE EXCEPTION 'Expected insufficient_privilege on snapshot UPDATE by member';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 4. Cross-tenant Owner B rejected on Workspace A, but can reuse same Idempotency-Key in Workspace B
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_count FROM public.services WHERE workspace_id = v_ws_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant SELECT returned % rows', v_count;
  END IF;

  BEGIN
    INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
    VALUES (v_ws_a, 'Intruso B', 100.00, 'USD', 30);
    RAISE EXCEPTION 'Expected RLS violation on cross-tenant service INSERT';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.create_booking_from_service(v_ws_a, v_client_a, v_svc_paid, NULL, now(), 'pending', NULL);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Expected cross-tenant RLS insufficient_privilege (42501) on RPC call';
  END IF;

  INSERT INTO public.services (workspace_id, name, price, currency, duration_minutes)
  VALUES (v_ws_b, 'Wash & Style', 50.00, 'USD', 30)
  RETURNING id INTO v_svc_b;

  SELECT * INTO v_idem_b
  FROM public.create_booking_from_service(
    v_ws_b,
    v_client_b,
    v_svc_b,
    NULL,
    now() + interval '4 days',
    'pending',
    NULL,
    'sql-key-1',
    repeat('c', 64)
  );
  IF v_idem_b.id = v_idem_1.id THEN
    RAISE EXCEPTION 'Tenant B reused Tenant A booking ID!';
  END IF;

  -- 5. Owner A updates & retires service; existing booking snapshots stay intact
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  UPDATE public.services SET name = 'Corte Deluxe', price = 500.00, duration_minutes = 60 WHERE id = v_svc_paid;
  UPDATE public.services SET is_active = false, deleted_at = now() WHERE id = v_svc_paid;

  PERFORM 1 FROM public.bookings
  WHERE id = v_booking.id
    AND title = 'Corte Premium'
    AND service_name_snapshot = 'Corte Premium'
    AND service_price_snapshot = 350.00
    AND service_currency_snapshot = 'MXN'
    AND service_duration_minutes_snapshot = 45;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Existing booking snapshot mutated after service edit/retire!';
  END IF;

  -- 6. Even postgres superuser cannot mutate snapshots, idempotency metadata, or referenced service
  EXECUTE 'RESET ROLE';

  BEGIN
    UPDATE public.bookings SET service_price_snapshot = 999.00 WHERE id = v_booking.id;
    RAISE EXCEPTION 'Expected 42501 when postgres updates booking snapshot';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.bookings SET service_id = v_svc_free WHERE id = v_booking.id;
    RAISE EXCEPTION 'Expected 42501 when postgres updates booking service_id';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.bookings SET idempotency_key = 'tampered' WHERE id = v_idem_1.id;
    RAISE EXCEPTION 'Expected 42501 when postgres updates idempotency_key';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.bookings SET idempotency_request_hash = repeat('d', 64) WHERE id = v_idem_1.id;
    RAISE EXCEPTION 'Expected 42501 when postgres updates idempotency_request_hash';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.bookings (workspace_id, client_id, title, date, idempotency_key)
    VALUES (v_ws_a, v_client_a, 'Bad Pair', now(), 'missing-hash');
    RAISE EXCEPTION 'Expected bookings_idempotency_pair_check violation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE public.bookings SET status = 'confirmed', notes = 'Confirmada' WHERE id = v_booking.id;

  BEGIN
    DELETE FROM public.services WHERE id = v_svc_paid;
    RAISE EXCEPTION 'Expected foreign_key_violation (ON DELETE RESTRICT) when deleting referenced service';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  RAISE NOTICE 'ALL B02 POSTGRESQL INTEGRATION ASSERTIONS PASSED';
END $$;
