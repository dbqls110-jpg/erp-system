ALTER TABLE "project_amounts" ADD COLUMN "costCategory" TEXT, ADD COLUMN "usedOn" TEXT;
ALTER TABLE "company_finance_entries" ADD COLUMN "costCategory" TEXT, ADD COLUMN "usedOn" TEXT;

ALTER TABLE "project_amounts" ADD CONSTRAINT "project_amounts_purchase_metadata_check"
CHECK (("costCategory" IS NULL OR ("kind" = 'cost' AND "costCategory" IN ('rental', 'catering', 'print', 'labor', 'venue', 'other')))
  AND ("usedOn" IS NULL OR ("kind" = 'cost' AND "usedOn" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$')));
ALTER TABLE "company_finance_entries" ADD CONSTRAINT "company_entries_purchase_metadata_check"
CHECK (("costCategory" IS NULL OR ("type" = 'cost' AND "costCategory" IN ('rental', 'catering', 'print', 'labor', 'venue', 'other')))
  AND ("usedOn" IS NULL OR ("type" = 'cost' AND "usedOn" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$')));
