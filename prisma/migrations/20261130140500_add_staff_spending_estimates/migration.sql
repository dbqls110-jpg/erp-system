BEGIN;

CREATE TABLE "public"."staff_spending_estimates" (
    "month" TEXT NOT NULL,
    "staffKey" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "staff_spending_estimates_pkey" PRIMARY KEY ("month", "staffKey"),
    CONSTRAINT "staff_spending_estimates_month_valid" CHECK ("month" ~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$'),
    CONSTRAINT "staff_spending_estimates_staff_valid" CHECK ("staffKey" IN ('seokjun', 'yujin', 'seokhoon')),
    CONSTRAINT "staff_spending_estimates_amount_valid" CHECK ("amount" >= 0)
);

ALTER TABLE "public"."staff_spending_estimates" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."staff_spending_estimates" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "public"."staff_spending_estimates" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "public"."staff_spending_estimates" FROM authenticated;
  END IF;
END $$;

COMMIT;
