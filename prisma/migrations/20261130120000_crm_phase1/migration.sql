CREATE TYPE "CrmSource" AS ENUM ('website', 'phone', 'referral');
CREATE TYPE "CrmStage" AS ENUM ('new', 'contacted', 'quote_sent', 'won', 'closed');
CREATE TYPE "CrmActivityKind" AS ENUM ('replied', 'called', 'quote_sent', 'schedule', 'won', 'closed');

CREATE TABLE "crm_leads" (
    "id" TEXT NOT NULL,
    "source" "CrmSource" NOT NULL,
    "sourceKey" TEXT,
    "title" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "stage" "CrmStage" NOT NULL DEFAULT 'new',
    "version" INTEGER NOT NULL DEFAULT 0,
    "nextContactOn" TEXT,
    "lastContactOn" TEXT,
    "quoteSentOn" TEXT,
    "lastNote" TEXT NOT NULL DEFAULT '',
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crm_leads_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crm_leads_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "crm_leads_source_identity" CHECK (("source" = 'website' AND "sourceKey" IS NOT NULL AND "sourceKey" ~ '^customer:[a-f0-9]{64}$') OR ("source" <> 'website' AND "sourceKey" IS NULL)),
    CONSTRAINT "crm_leads_closed_schedule" CHECK ("stage" NOT IN ('won', 'closed') OR "nextContactOn" IS NULL),
    CONSTRAINT "crm_leads_project_stage" CHECK ("projectId" IS NULL OR "stage" = 'won')
);

CREATE TABLE "crm_activities" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "kind" "CrmActivityKind" NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "happenedOn" TEXT,
    "nextContactOn" TEXT,
    "projectId" TEXT,
    "note" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crm_activities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crm_activities_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "crm_leads"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "crm_leads_sourceKey_key" ON "crm_leads"("sourceKey");
CREATE INDEX "crm_leads_ownerId_stage_nextContactOn_idx" ON "crm_leads"("ownerId", "stage", "nextContactOn");
CREATE INDEX "crm_leads_projectId_idx" ON "crm_leads"("projectId");
CREATE INDEX "crm_activities_leadId_recordedAt_idx" ON "crm_activities"("leadId", "recordedAt");

ALTER TABLE "crm_leads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "crm_activities" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "crm_leads", "crm_activities" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "crm_leads", "crm_activities" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "crm_leads", "crm_activities" FROM authenticated;
  END IF;
END $$;
