BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.project_revenue_receipts (
  "projectAmountId" TEXT PRIMARY KEY REFERENCES public.project_amounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  amount DOUBLE PRECISION NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT project_revenue_receipts_valid_amount CHECK (amount > 0 AND amount <= 9007199254740991 AND amount = trunc(amount))
);

ALTER TABLE public.project_revenue_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.project_revenue_receipts FROM PUBLIC;
DO $restrict$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.project_revenue_receipts FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.project_revenue_receipts FROM authenticated;
  END IF;
END;
$restrict$;
COMMIT;
