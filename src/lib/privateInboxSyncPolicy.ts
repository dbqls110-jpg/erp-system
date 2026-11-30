import type { Prisma } from "@prisma/client";

export const AUTO_INBOX_COOLDOWN_MS = 4 * 60_000;
const AUTOMATIC_OWNER = "dbqls110@gmail.com";
const AUTOMATIC_FOLDERS = [{ provider: "gmail", folder: "ERP문의" }, { provider: "naver", folder: "INBOX" }];
export const AUTO_INBOX_SCOPE = {
  owner: { email: { equals: AUTOMATIC_OWNER, mode: "insensitive" }, active: true, isAgent: false,
    role: { notIn: ["pending", "partner", "host", "dot"] }, partnerId: null, customerId: null, venueId: null },
  OR: AUTOMATIC_FOLDERS,
} satisfies Prisma.InboxMailboxWhereInput;

export function isAutomaticInboxMailbox(ownerEmail: string | null | undefined, account: { provider: string; folder: string }) {
  return ownerEmail?.toLowerCase() === AUTOMATIC_OWNER && AUTOMATIC_FOLDERS.some(({ provider, folder }) => account.provider === provider && account.folder === folder);
}

export function dueAutomaticMailboxes(now: Date): Prisma.InboxMailboxWhereInput {
  const normal = new Date(now.getTime() - AUTO_INBOX_COOLDOWN_MS), attention = new Date(now.getTime() - 60 * 60_000);
  return { AND: [AUTO_INBOX_SCOPE, { OR: [
    { lastSyncedAt: null },
    { lastSyncedAt: { lt: normal }, OR: [{ lastErrorCode: null }, { lastErrorCode: { in: ["connection_failed", "connection_timeout"] } }] },
    { lastSyncedAt: { lt: attention } },
  ] }] };
}
