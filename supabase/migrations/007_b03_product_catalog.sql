-- Match Python str.strip exactly, independent of database locale. In particular,
-- Python includes C0 separators 28..31 but excludes zero-width space and BOM.
CREATE FUNCTION public.normalize_product_text(value TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog AS $$
  SELECT btrim(value, U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000');
$$;
REVOKE ALL ON FUNCTION public.normalize_product_text(TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.normalize_product_text(TEXT) TO authenticated, service_role;

-- Consultation-only product facts are scoped to their owning workspace.
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (
    char_length(name) BETWEEN 2 AND 120 AND name = public.normalize_product_text(name)
  ),
  description TEXT CHECK (description IS NULL OR (
    char_length(description) BETWEEN 1 AND 1000
    AND description = public.normalize_product_text(description)
  )),
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, workspace_id)
);

CREATE INDEX products_workspace_active ON public.products (workspace_id, is_active);

CREATE FUNCTION public.set_products_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN
    RAISE EXCEPTION 'Product workspace cannot be changed' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.set_products_updated_at();

-- Replace inherited Supabase default ACLs, including direct anon grants.
-- DELETE remains subject to RLS: without a DELETE policy callers retire rows.
REVOKE ALL ON public.products FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_products_updated_at() FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE POLICY products_select ON public.products FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.workspace_members wm
  WHERE wm.workspace_id = products.workspace_id AND wm.user_id = (SELECT auth.uid())
));

CREATE POLICY products_insert ON public.products FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.workspace_members wm
  WHERE wm.workspace_id = products.workspace_id AND wm.user_id = (SELECT auth.uid())
    AND wm.role IN ('owner', 'admin')
));

CREATE POLICY products_update ON public.products FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.workspace_members wm
  WHERE wm.workspace_id = products.workspace_id AND wm.user_id = (SELECT auth.uid())
    AND wm.role IN ('owner', 'admin')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.workspace_members wm
  WHERE wm.workspace_id = products.workspace_id AND wm.user_id = (SELECT auth.uid())
    AND wm.role IN ('owner', 'admin')
));
