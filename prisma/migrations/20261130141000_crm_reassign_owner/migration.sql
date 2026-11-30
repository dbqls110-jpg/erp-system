ALTER TYPE "CrmActivityKind" ADD VALUE 'reassign';
ALTER TABLE "crm_activities" ADD COLUMN "assignedOwnerId" TEXT;
