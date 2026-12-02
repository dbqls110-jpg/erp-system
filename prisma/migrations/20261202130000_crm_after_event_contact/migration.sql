ALTER TABLE "crm_leads" ADD COLUMN "afterEventContactOn" TEXT;
ALTER TABLE "crm_leads" ADD CONSTRAINT "crm_leads_after_event_schedule"
  CHECK ("afterEventContactOn" IS NULL OR ("stage" = 'won' AND "afterEventContactOn" ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'));
CREATE INDEX "crm_leads_ownerId_stage_afterEventContactOn_idx"
  ON "crm_leads" ("ownerId", "stage", "afterEventContactOn");
