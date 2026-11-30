ALTER TABLE "inbox_mailboxes"
  ADD COLUMN "lastSuccessfulSyncAt" TIMESTAMP(3);

-- lastSyncedAt was updated for errors too. Backfill only confirmed successes.
UPDATE "inbox_mailboxes"
SET "lastSuccessfulSyncAt" = "lastSyncedAt"
WHERE "lastSyncedAt" IS NOT NULL AND "lastErrorCode" IS NULL;
