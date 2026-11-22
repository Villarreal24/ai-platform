-- The product RLS workspace predicate requires a dedicated B-tree index.
-- Keep the existing composite index for queries using both columns.
CREATE INDEX products_workspace_id_idx ON public.products USING btree (workspace_id);
