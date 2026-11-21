-- The RPC already qualifies application objects. Set the path in place so the
-- function identity, owner, grants, and existing idempotency receipts survive.
ALTER FUNCTION public.create_product_idempotent(UUID, TEXT, JSONB)
  SET search_path = '';
