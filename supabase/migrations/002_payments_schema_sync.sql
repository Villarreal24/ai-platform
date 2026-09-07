-- ═══════════════════════════════════════════════════
-- 002_payments_schema_sync.sql
-- ═══════════════════════════════════════════════════

-- 1. Permitir que booking_id sea opcional (pagos directos/facturas)
ALTER TABLE public.payments 
  ALTER COLUMN booking_id DROP NOT NULL;

-- 2. Agregar columnas currency y method
ALTER TABLE public.payments 
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS method TEXT DEFAULT 'Card';

-- 3. RLS policy para INSERT en payments (faltaba en 001)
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
