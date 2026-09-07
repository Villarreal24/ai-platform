-- ═══════════════════════════════════════════════════
-- 002_payments_schema_sync.sql
-- ═══════════════════════════════════════════════════

-- 1. Allow booking_id to be optional for direct payments/invoices
ALTER TABLE public.payments 
  ALTER COLUMN booking_id DROP NOT NULL;

-- 2. Add currency and method columns
ALTER TABLE public.payments 
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS method TEXT DEFAULT 'Card';

-- 3. RLS policy for INSERT on payments (missing in 001)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'payments' AND policyname = 'payments_insert'
  ) THEN
    CREATE POLICY "payments_insert" ON public.payments
      FOR INSERT TO authenticated
      WITH CHECK (
        workspace_id IN (
          SELECT workspace_id FROM public.workspace_members 
          WHERE user_id = (SELECT auth.uid())
        )
      );
  END IF;
END $$;
