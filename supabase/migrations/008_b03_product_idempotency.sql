-- Store the original create response so a retry remains stable after edits.
CREATE TABLE public.product_create_receipts (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
  request_payload JSONB NOT NULL,
  response_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, idempotency_key)
);

ALTER TABLE public.product_create_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_create_receipts FROM PUBLIC, anon, authenticated;

-- Administrators may change the retry window without granting access to callers.
CREATE TABLE public.product_idempotency_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  retention INTERVAL NOT NULL CHECK (retention > interval '0')
);
INSERT INTO public.product_idempotency_settings (retention) VALUES (interval '30 days');
ALTER TABLE public.product_idempotency_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_idempotency_settings FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.create_product_idempotent(
  p_workspace_id UUID, p_key TEXT, p_payload JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  receipt public.product_create_receipts%ROWTYPE;
  product public.products%ROWTYPE;
  retry_window INTERVAL;
  normalized JSONB;
  normalized_price NUMERIC;
  normalized_name TEXT;
  normalized_description TEXT;
  normalized_currency TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = p_workspace_id AND user_id = auth.uid()
      AND role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'insufficient_workspace_role' USING ERRCODE = '42501';
  END IF;
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 128
    OR p_key ~ '[[:space:]]'
    OR EXISTS (
      SELECT 1
      FROM unnest(ARRAY[133, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197,
                        8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288]) AS whitespace(codepoint)
      WHERE strpos(p_key, chr(whitespace.codepoint)) > 0
    )
  THEN
    RAISE EXCEPTION 'invalid idempotency key' USING ERRCODE = '23514';
  END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR EXISTS (
      SELECT 1 FROM jsonb_object_keys(p_payload) AS field
      WHERE field NOT IN ('name', 'description', 'price', 'currency', 'is_active')
    )
    OR jsonb_typeof(p_payload->'name') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_payload->'price') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_payload->'currency') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_payload->'is_active') IS DISTINCT FROM 'boolean'
    OR COALESCE(jsonb_typeof(p_payload->'description'), 'null') NOT IN ('string', 'null')
  THEN
    RAISE EXCEPTION 'invalid product payload' USING ERRCODE = '23514';
  END IF;
  normalized_name := public.normalize_product_text(p_payload->>'name');
  normalized_description := NULLIF(public.normalize_product_text(p_payload->>'description'), '');
  normalized_currency := upper(public.normalize_product_text(p_payload->>'currency'));
  normalized_price := (p_payload->>'price')::NUMERIC;
  IF length(normalized_name) NOT BETWEEN 2 AND 120
    OR length(normalized_description) > 1000
    OR normalized_currency !~ '^[A-Z]{3}$'
    OR normalized_price < 0 OR normalized_price > 99999999.99
    OR normalized_price <> trunc(normalized_price, 2)
  THEN
    RAISE EXCEPTION 'invalid product payload' USING ERRCODE = '23514';
  END IF;
  normalized := jsonb_build_object(
    'name', normalized_name, 'description', normalized_description,
    'price', normalized_price, 'currency', normalized_currency,
    'is_active', p_payload->'is_active'
  );

  -- Serialize requests sharing a key before consulting the receipt.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_workspace_id::text || ':' || p_key, 0));
  SELECT retention INTO STRICT retry_window FROM public.product_idempotency_settings WHERE singleton;
  DELETE FROM public.product_create_receipts
    WHERE workspace_id = p_workspace_id AND idempotency_key = p_key
      AND created_at < now() - retry_window;
  SELECT * INTO receipt FROM public.product_create_receipts
    WHERE workspace_id = p_workspace_id AND idempotency_key = p_key;
  IF FOUND THEN
    IF receipt.request_payload IS DISTINCT FROM normalized THEN
      RAISE EXCEPTION 'product_idempotency_conflict' USING ERRCODE = 'P0001';
    END IF;
    RETURN receipt.response_payload;
  END IF;

  INSERT INTO public.products (workspace_id, name, description, price, currency, is_active)
  VALUES (
    p_workspace_id, normalized_name, normalized_description,
    normalized_price, normalized_currency, (normalized->>'is_active')::BOOLEAN
  ) RETURNING * INTO product;
  INSERT INTO public.product_create_receipts
    (workspace_id, idempotency_key, request_payload, response_payload)
  VALUES (p_workspace_id, p_key, normalized, to_jsonb(product));
  RETURN to_jsonb(product);
END;
$$;

-- Supabase defaults may grant anon EXECUTE directly; revoking PUBLIC is not enough.
REVOKE ALL ON FUNCTION public.create_product_idempotent(UUID, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_product_idempotent(UUID, TEXT, JSONB) TO authenticated;
