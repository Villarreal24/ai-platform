-- Product RLS, validation, tenant binding, and history on disposable PostgreSQL.
INSERT INTO auth.users (id, email) VALUES
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'b03-owner-a@example.com'),
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'b03-owner-b@example.com'),
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd3', 'b03-member@example.com');

INSERT INTO public.workspaces (id, name, slug, timezone, currency, locale) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'B03 A', 'b03-a', 'America/Mexico_City', 'MXN', 'es-MX'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'B03 B', 'b03-b', 'America/Mexico_City', 'MXN', 'es-MX');

INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'owner'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'owner'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'owner'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3', 'member');

CREATE TABLE public.b03_test_references (
  product_id UUID NOT NULL,
  workspace_id UUID NOT NULL,
  FOREIGN KEY (product_id, workspace_id) REFERENCES public.products(id, workspace_id) ON DELETE RESTRICT
);

DO $$
DECLARE
  product UUID;
  affected INTEGER;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO public.products (workspace_id, name, price, currency)
    VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'Shampoo', 10, 'MXN') RETURNING id INTO product;
  BEGIN
    INSERT INTO public.products (workspace_id, name, price, currency)
      VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'Invalid', -1, 'MXN');
    RAISE EXCEPTION 'negative product price accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'invalid-precision',
      '{"name":"Oil","description":null,"price":1.239,"currency":"MXN","is_active":true}'::JSONB
    );
    RAISE EXCEPTION 'invalid direct RPC precision accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.products SET workspace_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' WHERE id = product;
    RAISE EXCEPTION 'product moved between workspaces';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  INSERT INTO public.b03_test_references VALUES (product, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1');
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.products SET is_active = false WHERE id = product;
  DELETE FROM public.products WHERE id = product;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'authenticated delete succeeded'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = product AND is_active = false) THEN
    RAISE EXCEPTION 'retirement did not preserve product';
  END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd3","role":"authenticated"}', true);
  UPDATE public.products SET name = 'Unauthorized' WHERE id = product;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'member updated product'; END IF;
  BEGIN
    INSERT INTO public.products (workspace_id, name, price, currency)
      VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'Unauthorized', 1, 'MXN');
    RAISE EXCEPTION 'member created product';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd2","role":"authenticated"}', true);
  IF EXISTS (SELECT 1 FROM public.products WHERE id = product) THEN
    RAISE EXCEPTION 'cross-workspace product visible';
  END IF;
  UPDATE public.products SET name = 'Cross-tenant' WHERE id = product;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'cross-workspace product modified'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM public.b03_test_references WHERE product_id = product) THEN
    RAISE EXCEPTION 'product reference lost';
  END IF;
END $$;

DO $$
DECLARE original JSONB; replay JSONB; products_count BIGINT; receipts_count BIGINT;
  payload JSONB := '{"name":"Replay product","description":null,"price":12,"currency":"MXN","is_active":true}';
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  original := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'independent-replay', payload
  );
  UPDATE public.products SET name = 'Edited after create'
    WHERE id = (original->>'id')::UUID;
  replay := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'independent-replay', payload
  );
  IF replay IS DISTINCT FROM original OR replay->>'name' <> 'Replay product' THEN
    RAISE EXCEPTION 'retry did not return the original create effect';
  END IF;
  EXECUTE 'RESET ROLE';
  SELECT count(*) INTO products_count FROM public.products
    WHERE id = (original->>'id')::UUID;
  SELECT count(*) INTO receipts_count FROM public.product_create_receipts
    WHERE workspace_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
      AND idempotency_key = 'independent-replay';
  IF products_count <> 1 OR receipts_count <> 1 THEN
    RAISE EXCEPTION 'retry changed product or receipt count';
  END IF;
END $$;

DO $$
DECLARE
  before_hash TEXT;
  after_hash TEXT;
  error_state TEXT;
  error_message TEXT;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  SELECT md5(
    COALESCE((SELECT string_agg(to_jsonb(p)::TEXT, E'\n' ORDER BY p.id) FROM public.products p), '')
    || chr(31) ||
    COALESCE((SELECT string_agg(to_jsonb(r)::TEXT, E'\n' ORDER BY r.workspace_id, r.idempotency_key)
              FROM public.product_create_receipts r), '')
  ) INTO before_hash;
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'bad' || chr(160) || 'key',
      '{"name":"NBSP probe","description":null,"price":1,"currency":"MXN","is_active":true}'::JSONB
    );
    RAISE EXCEPTION 'nonbreaking space key accepted';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS error_state = RETURNED_SQLSTATE, error_message = MESSAGE_TEXT;
  END;
  IF error_state <> '23514' OR error_message <> 'invalid idempotency key' THEN
    RAISE EXCEPTION 'wrong NBSP rejection';
  END IF;
  EXECUTE 'RESET ROLE';
  SELECT md5(
    COALESCE((SELECT string_agg(to_jsonb(p)::TEXT, E'\n' ORDER BY p.id) FROM public.products p), '')
    || chr(31) ||
    COALESCE((SELECT string_agg(to_jsonb(r)::TEXT, E'\n' ORDER BY r.workspace_id, r.idempotency_key)
              FROM public.product_create_receipts r), '')
  ) INTO after_hash;
  IF before_hash IS DISTINCT FROM after_hash THEN
    RAISE EXCEPTION 'rejected NBSP key mutated products or receipts';
  END IF;
END $$;

DO $$
DECLARE original JSONB; replay JSONB;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  original := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'normalized-retry',
    '{"name":"  Olive Oil  ","description":"  hair care  ","price":12.30,"currency":" mxn ","is_active":true}'::JSONB
  );
  UPDATE public.products SET name = 'Edited after create'
    WHERE id = (original->>'id')::UUID;
  replay := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'normalized-retry',
    '{"name":"Olive Oil","description":"hair care","price":12.3,"currency":"MXN","is_active":true}'::JSONB
  );
  IF original IS DISTINCT FROM replay THEN
    RAISE EXCEPTION 'normalized retry did not return original response';
  END IF;
  EXECUTE 'RESET ROLE';
END $$;

DO $$
DECLARE
  result JSONB;
  before_count BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO before_count FROM public.products;
  BEGIN
    PERFORM public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'invalid-payload',
      '{"name":"  Oil  ","description":null,"price":1.239,"currency":"MXN","is_active":true,"extra":true}'::JSONB
    );
    RAISE EXCEPTION 'invalid direct RPC payload accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM public.products) <> before_count THEN
    RAISE EXCEPTION 'invalid direct RPC changed products';
  END IF;
  result := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'normalized-payload',
    '{"name":"  Oil  ","description":"  soft  ","price":1.25,"currency":"mxn","is_active":true}'::JSONB
  );
  IF result->>'name' <> 'Oil' OR result->>'description' <> 'soft' OR result->>'currency' <> 'MXN' THEN
    RAISE EXCEPTION 'direct RPC failed to normalize input';
  END IF;
  EXECUTE 'RESET ROLE';
END $$;

DO $$
DECLARE
  original JSONB;
  replay JSONB;
  payload JSONB := '{"name":"Oil","description":null,"price":12,"currency":"MXN","is_active":true}';
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  original := public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'b03-retry', payload);
  BEGIN
    PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', E'bad\tkey', payload);
    RAISE EXCEPTION 'whitespace key accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'bad' || chr(160) || 'key', payload
    );
    RAISE EXCEPTION 'nonbreaking space key accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE public.products SET name = 'Changed' WHERE id = (original->>'id')::UUID;
  replay := public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'b03-retry', payload);
  IF original IS DISTINCT FROM replay THEN RAISE EXCEPTION 'retry did not return original response'; END IF;
  replay := public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'b03-retry', payload);
  IF original->>'id' = replay->>'id' THEN RAISE EXCEPTION 'key leaked across workspaces'; END IF;
  BEGIN
    PERFORM public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'b03-retry', payload || '{"name":"Different"}'::JSONB
    );
    RAISE EXCEPTION 'conflicting payload accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'product_idempotency_conflict' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd3","role":"authenticated"}', true);
  BEGIN
    PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'b03-member', payload);
    RAISE EXCEPTION 'member created a product via RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  UPDATE public.product_create_receipts SET created_at = now() - interval '31 days'
    WHERE workspace_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' AND idempotency_key = 'b03-retry';
  PERFORM set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  replay := public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'b03-retry', payload);
  IF original->>'id' = replay->>'id' THEN RAISE EXCEPTION 'expired key did not create a new product'; END IF;
  EXECUTE 'RESET ROLE';
END $$;

-- The RLS workspace predicate requires a dedicated index, not a composite prefix.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS idx
    JOIN pg_catalog.pg_class AS index_relation ON index_relation.oid = idx.indexrelid
    JOIN pg_catalog.pg_am AS access_method ON access_method.oid = index_relation.relam
    JOIN pg_catalog.pg_attribute AS workspace_column
      ON workspace_column.attrelid = idx.indrelid AND workspace_column.attname = 'workspace_id'
    WHERE idx.indrelid = 'public.products'::regclass
      AND access_method.amname = 'btree'
      AND idx.indisvalid AND idx.indisready
      AND idx.indnatts = 1 AND idx.indkey[0] = workspace_column.attnum
      AND idx.indpred IS NULL
  ) THEN
    RAISE EXCEPTION 'products.workspace_id requires a dedicated B-tree index';
  END IF;
END $$;

-- B03 FOCUSED CASES
-- B03 CASE: whitespace
DO $$
DECLARE
  codepoint INTEGER;
  padding TEXT;
  candidate TEXT;
  result JSONB;
  replay JSONB;
  payload JSONB := '{"name":"Oil","description":null,"price":1,"currency":"MXN","is_active":true}';
  before_products BIGINT;
  before_receipts BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  -- Python str.strip/isspace's exact set, including the C0 separators 28..31.
  FOREACH codepoint IN ARRAY ARRAY[9,10,11,12,13,28,29,30,31,32,133,160,5760,
    8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288]
  LOOP
    padding := repeat(chr(codepoint), 2);
    SELECT count(*) INTO before_products FROM public.products;
    EXECUTE 'RESET ROLE';
    SELECT count(*) INTO before_receipts FROM public.product_create_receipts;
    EXECUTE 'SET LOCAL ROLE authenticated';
    FOREACH candidate IN ARRAY ARRAY['', padding, padding || 'Oil', 'Oil' || padding]
    LOOP
      BEGIN
        INSERT INTO public.products (workspace_id, name, price, currency)
          VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', candidate, 1, 'MXN');
        RAISE EXCEPTION 'direct table accepted blank/padded name: codepoint %', codepoint;
      EXCEPTION WHEN check_violation THEN NULL;
      END;
      BEGIN
        INSERT INTO public.products (workspace_id, name, description, price, currency)
          VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'Oil', candidate, 1, 'MXN');
        RAISE EXCEPTION 'direct table accepted blank/padded description: codepoint %', codepoint;
      EXCEPTION WHEN check_violation THEN NULL;
      END;
    END LOOP;
    BEGIN
      PERFORM public.create_product_idempotent(
        'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'blank-' || codepoint,
        payload || jsonb_build_object('name', padding));
      RAISE EXCEPTION 'RPC accepted blank name: codepoint %', codepoint;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    IF (SELECT count(*) FROM public.products) <> before_products THEN
      RAISE EXCEPTION 'invalid whitespace mutated products';
    END IF;
    EXECUTE 'RESET ROLE';
    IF (SELECT count(*) FROM public.product_create_receipts) <> before_receipts THEN
      RAISE EXCEPTION 'invalid whitespace mutated receipts';
    END IF;
    EXECUTE 'SET LOCAL ROLE authenticated';
    result := public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'strip-' || codepoint,
      payload || jsonb_build_object('name', padding || 'Oil' || padding,
                                    'description', padding));
    IF result->>'name' IS DISTINCT FROM 'Oil' OR result->>'description' IS NOT NULL THEN
      RAISE EXCEPTION 'RPC failed Python whitespace normalization: codepoint %', codepoint;
    END IF;
    replay := public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'strip-' || codepoint, payload);
    IF replay IS DISTINCT FROM result THEN
      RAISE EXCEPTION 'normalized whitespace replay differed';
    END IF;
    result := public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'description-' || codepoint,
      payload || jsonb_build_object('description', padding || 'soft' || padding));
    IF result->>'description' IS DISTINCT FROM 'soft' THEN
      RAISE EXCEPTION 'RPC failed padded description normalization: codepoint %', codepoint;
    END IF;
    BEGIN
      UPDATE public.products SET name = padding || 'Oil' WHERE id = (result->>'id')::UUID;
      RAISE EXCEPTION 'direct update accepted padded name: codepoint %', codepoint;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
      UPDATE public.products SET description = padding WHERE id = (result->>'id')::UUID;
      RAISE EXCEPTION 'direct update accepted blank description: codepoint %', codepoint;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  result := public.create_product_idempotent(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'normalized-length-boundary',
    payload || jsonb_build_object('name', ' ' || repeat('n', 120) || ' ',
                                 'description', ' ' || repeat('d', 1000) || ' ',
                                 'currency', ' MXN '));
  IF result->>'name' IS DISTINCT FROM repeat('n', 120)
     OR result->>'description' IS DISTINCT FROM repeat('d', 1000)
     OR result->>'currency' IS DISTINCT FROM 'MXN' THEN
    RAISE EXCEPTION 'RPC did not validate lengths after normalization';
  END IF;
  FOREACH codepoint IN ARRAY ARRAY[28,29,30,31] LOOP
    BEGIN
      PERFORM public.create_product_idempotent(
        'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
        'bad' || chr(codepoint) || 'key', payload);
      RAISE EXCEPTION 'C0 key accepted: %', codepoint;
    EXCEPTION WHEN check_violation THEN
      IF SQLERRM <> 'invalid idempotency key' THEN RAISE; END IF;
    END;
    EXECUTE 'RESET ROLE';
    IF EXISTS (
      SELECT 1 FROM public.product_create_receipts
      WHERE idempotency_key = 'bad' || chr(codepoint) || 'key'
    ) THEN
      RAISE EXCEPTION 'invalid C0 key left a receipt';
    END IF;
    EXECUTE 'SET LOCAL ROLE authenticated';
  END LOOP;
  -- These invisible characters are NOT Python whitespace; do not over-trim.
  FOREACH codepoint IN ARRAY ARRAY[6158,8203,65279] LOOP
    candidate := chr(codepoint) || 'Oil' || chr(codepoint);
    result := public.create_product_idempotent(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'not-space-' || codepoint,
      payload || jsonb_build_object('name', candidate, 'description', candidate));
    IF result->>'name' IS DISTINCT FROM candidate OR result->>'description' IS DISTINCT FROM candidate THEN
      RAISE EXCEPTION 'RPC trimmed non-Python whitespace';
    END IF;
  END LOOP;
  EXECUTE 'RESET ROLE';
END $$;

-- B03 CASE: acl
DO $$
DECLARE
  helper OID := to_regprocedure('public.b03_has_product_access(uuid,boolean)');
BEGIN
  IF helper IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = helper AND prosecdef AND proconfig = ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'B03 RLS requires a SECURITY DEFINER helper with an empty search path';
  END IF;
  IF has_function_privilege('anon', helper, 'EXECUTE')
     OR has_function_privilege('service_role', helper, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', helper, 'EXECUTE') THEN
    RAISE EXCEPTION 'B03 RLS helper has incorrect EXECUTE privileges';
  END IF;
  IF (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'products'
        AND concat_ws(' ', qual, with_check) LIKE '%b03_has_product_access%'
        AND concat_ws(' ', qual, with_check) NOT LIKE '%workspace_members%') <> 3 THEN
    RAISE EXCEPTION 'B03 product policies must delegate membership lookup';
  END IF;
END $$;

DO $$
DECLARE
  relation_name TEXT;
  privilege_name TEXT;
  caller TEXT;
  payload JSONB := '{"name":"ACL Oil","description":null,"price":1,"currency":"MXN","is_active":true}';
BEGIN
  IF has_function_privilege('anon', 'public.create_product_idempotent(uuid,text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon retains effective product RPC EXECUTE';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.create_product_idempotent(uuid,text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated lost product RPC EXECUTE';
  END IF;
  IF has_function_privilege('anon', 'public.normalize_product_text(text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.set_products_updated_at()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon retains product helper EXECUTE';
  END IF;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
    IF NOT has_table_privilege('authenticated', 'public.products', privilege_name) THEN
      RAISE EXCEPTION 'authenticated lost % on products', privilege_name;
    END IF;
  END LOOP;
  FOREACH privilege_name IN ARRAY ARRAY['TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('authenticated', 'public.products', privilege_name) THEN
      RAISE EXCEPTION 'authenticated retains excessive % on products', privilege_name;
    END IF;
  END LOOP;
  FOREACH caller IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH relation_name IN ARRAY ARRAY['product_create_receipts', 'product_idempotency_settings'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(caller, 'public.' || relation_name, privilege_name) THEN
          RAISE EXCEPTION '% retains % on %', caller, privilege_name, relation_name;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('anon', 'public.products', privilege_name) THEN
      RAISE EXCEPTION 'anon retains % on products', privilege_name;
    END IF;
  END LOOP;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.products'::regclass) THEN
    RAISE EXCEPTION 'product RLS disabled';
  END IF;
  -- Even forged owner claims must not cross the anon EXECUTE boundary.
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM * FROM public.products;
    RAISE EXCEPTION 'anon read products';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'anon-acl', payload);
    RAISE EXCEPTION 'anon invoked product RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'authenticated-acl', payload);
  FOREACH relation_name IN ARRAY ARRAY['product_create_receipts', 'product_idempotency_settings'] LOOP
    BEGIN
      EXECUTE format('SELECT * FROM public.%I', relation_name);
      RAISE EXCEPTION 'authenticated read private table %', relation_name;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '{}', true);
  BEGIN
    PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'no-user', payload);
    RAISE EXCEPTION 'RPC accepted missing user';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'insufficient_workspace_role' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"dddddddd-dddd-4ddd-8ddd-ddddddddddd2","role":"authenticated"}', true);
  BEGIN
    PERFORM public.create_product_idempotent('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'wrong-tenant', payload);
    RAISE EXCEPTION 'RPC accepted cross-tenant owner';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'insufficient_workspace_role' THEN RAISE; END IF;
  END;
  EXECUTE 'RESET ROLE';
END $$;
